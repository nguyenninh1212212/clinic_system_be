import { Injectable } from '@nestjs/common';
import { DataSource, In } from 'typeorm';
import { UserPatientAccessService } from '../user_patient_access/user-patient-access.service';
import { Patient } from '../patients/entities/patient.entity';
import { Appointment } from '../appointments/entities/appointment.entity';

const RECORD_QUESTION = /(lần (khám|tái khám)|gần nhất|lần cuối|đơn thuốc|thuốc (nào|gì|tôi)|đã kê|kết quả (xét nghiệm|khám)|lịch sử khám|từng khám|hồ sơ bệnh án|chẩn đoán)/iu;
const RELATIVE_QUESTION = /(con|vợ|chồng|mẹ|bố|cha|người thân|em tôi|anh tôi|chị tôi)/iu;
const HISTORY_QUESTION = /(lịch sử|toàn bộ|đã từng|những lần|các lần)/iu;
const MEDICINE_QUESTION = /(đơn thuốc|thuốc|đã kê)/iu;
const LAB_QUESTION = /(xét nghiệm|kết quả máu|kết quả nước tiểu)/iu;

@Injectable()
export class AiChatPatientContextService {
  constructor(private readonly db: DataSource, private readonly access: UserPatientAccessService) {}

  async getAuthorizedContext(accountId: string, question: string): Promise<string | undefined> {
    if (!RECORD_QUESTION.test(question)) return undefined;
    const allowedIds = await this.access.profileIds(accountId);
    if (!allowedIds.length) return 'Không tìm thấy hồ sơ bệnh nhân đã được xác minh và liên kết với tài khoản này.';

    const profiles = await this.db.getRepository(Patient).find({
      where: { id: In(allowedIds), isActive: true },
      select: { id: true, fullName: true, patientAccountId: true },
    });
    const own = profiles.filter((profile) => profile.patientAccountId === accountId);
    const relatives = profiles.filter((profile) => profile.patientAccountId !== accountId);
    let target: Patient | undefined;
    const namedProfile = profiles.find((profile) => question.toLocaleLowerCase('vi').includes(profile.fullName.toLocaleLowerCase('vi')));
    if (namedProfile) target = namedProfile;
    else if (RELATIVE_QUESTION.test(question)) {
      if (relatives.length !== 1) return relatives.length
        ? 'Tài khoản có nhiều hồ sơ người thân được cấp quyền. Hãy cho biết tên người cần tra cứu.'
        : 'Không có hồ sơ người thân nào được liên kết và cấp quyền xem bệnh án cho tài khoản này.';
      target = relatives[0];
    } else if (own.length === 1) target = own[0];
    else if (own.length > 1) return 'Tài khoản liên kết nhiều hồ sơ chính chủ. Hãy cho biết mã hồ sơ cần tra cứu.';
    else if (profiles.length === 1) target = profiles[0];
    else return 'Hãy cho biết hồ sơ người thân đã được liên kết mà bạn muốn tra cứu.';

    // Every patient ID in this query was obtained from verified ownership or an active FULL_ACCESS grant.
    const visits = await this.db.getRepository(Appointment).createQueryBuilder('appointment')
      .innerJoinAndSelect('appointment.examination', 'examination')
      .leftJoinAndSelect('examination.prescription', 'prescription')
      .leftJoinAndSelect('prescription.items', 'items')
      .leftJoinAndSelect('items.medicine', 'medicine')
      .leftJoinAndSelect('appointment.doctor', 'doctor')
      .leftJoinAndSelect('doctor.user', 'doctorUser')
      .leftJoinAndSelect('doctor.specialty', 'specialty')
      .where('appointment.patientId = :patientId', { patientId: target.id })
      .orderBy('examination.examinedAt', 'DESC')
      .addOrderBy('appointment.appointmentDate', 'DESC')
      .take(30)
      .getMany();

    const formatDate = (value?: Date | null) => value
      ? new Intl.DateTimeFormat('vi-VN', { dateStyle: 'long', timeStyle: 'short', timeZone: 'Asia/Ho_Chi_Minh' }).format(new Date(value))
      : 'không có ngày khám được ghi nhận';
    const examined = visits.filter((visit) => visit.examination?.examinedAt || visit.examination?.diagnosis || visit.examination?.clinicalNotes);
    const lines = [`Hồ sơ đã xác minh của ${target.fullName}.`];
    if (LAB_QUESTION.test(question)) lines.push('Không tìm thấy kết quả xét nghiệm có cấu trúc trong các dữ liệu bệnh án mà hệ thống hiện truy xuất được; không suy diễn kết quả từ ghi chú khám.');
    if (!examined.length) lines.push('Hệ thống chưa ghi nhận lần khám hoàn tất nào cho hồ sơ này.');
    else {
      const recent = examined[0];
      lines.push(`Lần khám gần nhất: ${formatDate(recent.examination.examinedAt ?? recent.appointmentDate)}.`);
      if (recent.doctor?.user?.fullName) lines.push(`Bác sĩ: ${recent.doctor.user.fullName}.`);
      if (recent.doctor?.specialty?.name) lines.push(`Chuyên khoa: ${recent.doctor.specialty.name}.`);
      if (recent.examination.diagnosis) lines.push(`Chẩn đoán ghi nhận: ${recent.examination.diagnosis}.`);
      if (recent.examination.clinicalNotes && !LAB_QUESTION.test(question)) lines.push(`Ghi chú khám: ${recent.examination.clinicalNotes.slice(0, 1800)}.`);
      if (HISTORY_QUESTION.test(question)) {
        lines.push('Các lần khám đã ghi nhận:');
        for (const visit of examined.slice(0, 15)) lines.push(`- ${formatDate(visit.examination.examinedAt ?? visit.appointmentDate)}${visit.examination.diagnosis ? `: ${visit.examination.diagnosis}` : ''}${visit.doctor?.specialty?.name ? ` (${visit.doctor.specialty.name})` : ''}`);
      }
    }

    if (MEDICINE_QUESTION.test(question)) {
      const prescriptionVisit = visits.find((visit) => visit.examination?.prescription?.status === 'ISSUED');
      const prescription = prescriptionVisit?.examination?.prescription;
      if (!prescription) lines.push('Chưa tìm thấy đơn thuốc trong các lần khám được ghi nhận.');
      else {
        lines.push(`Đơn thuốc gần nhất (${formatDate(prescription.issuedAt ?? prescriptionVisit?.examination?.examinedAt)}):`);
        if (prescription.items?.length) for (const item of prescription.items) lines.push(`- ${item.medicine?.name ?? 'Thuốc không có tên trong danh mục'}: liều ${item.dosage || 'không ghi'}, ${item.frequency || 'chưa ghi tần suất'}, ${item.duration || 'chưa ghi thời gian dùng'}${item.note ? `; lưu ý: ${item.note}` : ''}.`);
        else lines.push('Đơn thuốc không có chi tiết thuốc được ghi nhận.');
        if (prescription.notes) lines.push(`Ghi chú đơn thuốc: ${prescription.notes.slice(0, 800)}.`);
      }
    }
    lines.push('Chỉ dùng các dữ kiện trên; nếu thông tin không có trong hồ sơ thì nói rõ là hệ thống chưa ghi nhận.');
    return lines.join('\n');
  }
}
