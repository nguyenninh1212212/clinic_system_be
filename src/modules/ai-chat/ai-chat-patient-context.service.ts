import { Injectable } from '@nestjs/common';
import { DataSource, In } from 'typeorm';
import { UserPatientAccessService } from '../user_patient_access/user-patient-access.service';
import { Patient } from '../patients/entities/patient.entity';
import { Appointment } from '../appointments/entities/appointment.entity';
import { DoctorShift } from '../doctors/entities/doctor-shift.entity';
import { Doctor } from '../doctors/entities/doctor.entity';
import { Specialty } from '../specialties/entities/specialty.entity';

const RECORD_QUESTION = /(lần (khám|tái khám)|gần nhất|lần cuối|đơn thuốc|thuốc (nào|gì|tôi)|đã kê|kết quả (xét nghiệm|khám)|lịch sử khám|từng khám|hồ sơ bệnh án|chẩn đoán)/iu;
const RELATIVE_QUESTION = /(con|vợ|chồng|mẹ|bố|cha|người thân|em tôi|anh tôi|chị tôi)/iu;
const HISTORY_QUESTION = /(lịch sử|toàn bộ|đã từng|những lần|các lần)/iu;
const MEDICINE_QUESTION = /(đơn thuốc|thuốc|đã kê)/iu;
const LAB_QUESTION = /(xét nghiệm|kết quả máu|kết quả nước tiểu)/iu;
const AVAILABILITY_QUESTION = /(lịch.{0,70}(trống|còn|khả dụng|hôm nay|ngày mai|ngày\s+\d|có không)|còn (khung )?giờ|khung giờ trống|giờ khám nào|đặt lịch|(?:bác sĩ|bs\.?)\s+.{0,50}lịch)/iu;
const SHIFT_SCHEDULE_QUESTION = /(ca lam|ca truc|lich lam viec|lich truc|thoi gian lam viec|gio lam viec|gio kham|lich kham|lich cua (?:bac si|bs)|lich (?:bac si|bs)\b|(?:bac si|bs)\b.{0,60}\b(?:lam|truc|kham|lich)\b|\b(?:ai|bac si nao)\b.{0,50}\b(?:truc|lam|kham)\b|\b(?:truc|lam viec)\b.{0,50}\b(?:ngay nao|khi nao|may gio|luc nao)\b)/u;
const CLINIC_INFO_QUESTION = /(bệnh viện|phòng khám|dịch vụ|giờ làm việc|giờ mở cửa|mở cửa|đóng cửa|bao nhiêu bác sĩ|số lượng bác sĩ|danh sách bác sĩ|các bác sĩ|bác sĩ nào|bác sĩ của|đội ngũ bác sĩ|\bbs\.?\b|chuyên khoa|chi phí|giá khám|địa chỉ|hotline)/iu;

function normalizeVietnamese(value: string): string {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('vi').replace(/đ/g, 'd').replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
}

function isShiftScheduleQuestion(question: string): boolean {
  return SHIFT_SCHEDULE_QUESTION.test(normalizeVietnamese(question));
}

@Injectable()
export class AiChatPatientContextService {
  constructor(private readonly db: DataSource, private readonly access: UserPatientAccessService) {}

  async getAuthorizedContext(accountId: string, question: string, includePatientRecords = true): Promise<string | undefined> {
    const clinicInfoContext = CLINIC_INFO_QUESTION.test(question)
      ? await this.getClinicInfoContext()
      : undefined;
    const availabilityContext = (AVAILABILITY_QUESTION.test(question) || isShiftScheduleQuestion(question))
      ? await this.getAvailabilityContext(question)
      : undefined;
    if (!includePatientRecords || !RECORD_QUESTION.test(question)) return [clinicInfoContext, availabilityContext].filter(Boolean).join('\n\n') || undefined;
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
    return [clinicInfoContext, availabilityContext, lines.join('\n')].filter(Boolean).join('\n\n');
  }

  private async getClinicInfoContext(): Promise<string> {
    const doctors = await this.db.getRepository(Doctor).createQueryBuilder('doctor')
      .innerJoinAndSelect('doctor.user', 'user')
      .leftJoinAndSelect('doctor.specialty', 'specialty')
      .where('doctor.isActive = :active AND user.isActive = :active', { active: true })
      .orderBy('user.fullName', 'ASC')
      .getMany();
    const specialties = await this.db.getRepository(Specialty).find({
      where: { isActive: true }, select: { id: true, name: true, description: true }, order: { name: 'ASC' },
    });
    const lines = [
      'Đây là dữ liệu trực tiếp của phòng khám trong ứng dụng bệnh nhân hiện tại; khi người dùng hỏi “bệnh viện/phòng khám” thì hiểu là phòng khám này, không hỏi họ muốn tìm cơ sở ở địa phương nào.',
      `Danh sách bác sĩ đang hoạt động (${doctors.length}):`,
      ...(doctors.length ? doctors.map((doctor) => `- ${doctor.user.fullName}${doctor.specialty?.name ? ` — ${doctor.specialty.name}` : ''}${doctor.degree ? ` — ${doctor.degree}` : ''}${doctor.yearsOfExperience ? ` — ${doctor.yearsOfExperience} năm kinh nghiệm` : ''}`) : ['- Hiện chưa có bác sĩ đang hoạt động trong danh mục.']),
      'Các chuyên khoa/dịch vụ khám được cấu hình:',
      ...(specialties.length ? specialties.map((specialty) => `- ${specialty.name}${specialty.description ? `: ${specialty.description}` : ''}`) : ['- Chưa có chuyên khoa được cấu hình.']),
      'Giờ mở cửa toàn phòng khám, hotline, địa chỉ, bảng giá và danh mục dịch vụ ngoài chuyên khoa chỉ được trả lời nếu có trong tài liệu nội bộ truy xuất được; nếu không có thì nói rõ dữ liệu hiện chưa được cấu hình/tìm thấy. Không suy diễn giờ hoạt động từ ca trực bác sĩ.',
    ];
    return lines.join('\n');
  }

  private async getAvailabilityContext(question: string): Promise<string> {
    const dateKey = (date: Date) => new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit', day: '2-digit',
    }).format(date);
    const addDays = (date: string, amount: number) => {
      const [year, month, day] = date.split('-').map(Number);
      const value = new Date(Date.UTC(year, month - 1, day + amount));
      return `${value.getUTCFullYear()}-${String(value.getUTCMonth() + 1).padStart(2, '0')}-${String(value.getUTCDate()).padStart(2, '0')}`;
    };
    const today = dateKey(new Date());
    const normalizedQuestion = normalizeVietnamese(question);
    const explicitDate = question.match(/\b(\d{1,2})[/-](\d{1,2})(?:[/-](\d{4}))?\b/);
    const isoDate = question.match(/\b(20\d{2})-(\d{2})-(\d{2})\b/);
    let requestedDate = normalizedQuestion.includes('hom nay') ? today
      : normalizedQuestion.includes('ngay mai') ? addDays(today, 1)
        : isoDate ? `${isoDate[1]}-${isoDate[2]}-${isoDate[3]}`
          : explicitDate ? `${explicitDate[3] ?? today.slice(0, 4)}-${explicitDate[2].padStart(2, '0')}-${explicitDate[1].padStart(2, '0')}`
            : undefined;
    const specificDate = Boolean(requestedDate);
    requestedDate ??= today;
    const fromDate = requestedDate;
    const toDate = addDays(requestedDate, specificDate ? 1 : 15);
    const dayLabel = (value: string) => {
      const [year, month, day] = value.split('-');
      return `${day}/${month}/${year}`;
    };
    const makeAnswer = (answer: string, details = '') => `SYSTEM_FAQ_ANSWER_BEGIN\n${answer}\nSYSTEM_FAQ_ANSWER_END${details ? `\n${details}` : ''}`;

    if (specificDate && requestedDate < today) {
      return makeAnswer(`Ngày ${dayLabel(requestedDate)} đã qua. Vui lòng chọn ngày khám trong tương lai.`);
    }
    const doctors = await this.db.getRepository(Doctor).createQueryBuilder('doctor')
      .innerJoinAndSelect('doctor.user', 'user')
      .leftJoinAndSelect('doctor.specialty', 'specialty')
      .where('doctor.isActive = :active AND user.isActive = :active', { active: true })
      .orderBy('user.fullName', 'ASC')
      .getMany();
    const normalizeName = normalizeVietnamese;
    const specialties = await this.db.getRepository(Specialty).find({
      where: { isActive: true }, select: { id: true, name: true },
    });
    const requestedSpecialty = specialties
      .filter((specialty) => normalizedQuestion.includes(normalizeName(specialty.name)))
      .sort((left, right) => normalizeName(right.name).length - normalizeName(left.name).length)[0];
    const groupDoctorQuestion = /\b(cac|nhung|toan bo|moi)\s+(?:bac si|bs)\b/u.test(normalizedQuestion)
      || /\b(?:bac si|bs)\s+(?:thuoc|trong)\s+(?:khoa|chuyen khoa)\b/u.test(normalizedQuestion)
      || /\bbac si nao\b/u.test(normalizedQuestion)
      || /\bai\b.{0,30}\b(?:truc|lam|kham)\b/u.test(normalizedQuestion);
    const doctorRequested = /\b(bac si|bs\.?)\b/u.test(normalizedQuestion);
    let requestedDoctor = doctors.find((doctor) => normalizedQuestion.includes(normalizeName(doctor.user.fullName)));
    if (doctorRequested && !requestedDoctor && !requestedSpecialty && !groupDoctorQuestion) {
      const mention = question.match(/(?:bác sĩ|bs\.?)\s+([^,?]+)/iu)?.[1]?.trim();
      const tokens = mention ? normalizeName(mention).split(' ').filter((token) => !['hom', 'nay', 'ngay', 'mai', 'co', 'khong', 'lich', 'kham'].includes(token)) : [];
      const partialMatch = tokens.length ? doctors.find((doctor) => tokens.every((token) => normalizeName(doctor.user.fullName).includes(token))) : undefined;
      if (partialMatch) requestedDoctor = partialMatch;
    }
    if (doctorRequested && !requestedDoctor && !requestedSpecialty && !groupDoctorQuestion) {
      const mention = question.match(/(?:bác sĩ|bs\.?)\s+([^,?]+)/iu)?.[1]?.trim() ?? 'được hỏi';
      return makeAnswer(`Không tìm thấy bác sĩ “${mention}” trong danh sách đang hoạt động của phòng khám. Mình chưa thể tra cứu lịch của bác sĩ này.`);
    }

    const shiftQuery = this.db.getRepository(DoctorShift).createQueryBuilder('shift')
      .innerJoinAndSelect('shift.doctor', 'doctor')
      .innerJoinAndSelect('doctor.user', 'user')
      .leftJoinAndSelect('doctor.specialty', 'specialty')
      .where('shift.workDate >= :fromDate AND shift.workDate < :toDate', {
        fromDate, toDate,
      })
      .andWhere('user.isActive = :active', { active: true })
      .andWhere('doctor.isActive = :active', { active: true })
      .orderBy('shift.workDate', 'ASC').addOrderBy('shift.startTime', 'ASC');
    if (requestedDoctor) shiftQuery.andWhere('shift.doctorId = :doctorId', { doctorId: requestedDoctor.id });
    if (requestedSpecialty) shiftQuery.andWhere('doctor.specialtyId = :specialtyId', { specialtyId: requestedSpecialty.id });
    const relevantShifts = await shiftQuery.getMany() as Array<{ doctorId: string; workDate: string; startTime: string; endTime: string; doctor: { user: { fullName: string }; specialty?: { name: string } } }>;
    const doctorName = requestedDoctor ? ` của BS. ${requestedDoctor.user.fullName}`
      : requestedSpecialty ? ` thuộc khoa ${requestedSpecialty.name}` : '';
    if (isShiftScheduleQuestion(question)) {
      const scheduledShifts = relevantShifts.slice(0, 30).map((shift) =>
        `- ${shift.startTime.slice(0, 5)}–${shift.endTime.slice(0, 5)} ngày ${dayLabel(shift.workDate.slice(0, 10))} — BS. ${shift.doctor.user.fullName}${shift.doctor.specialty?.name ? ` (${shift.doctor.specialty.name})` : ''}`);
      const period = specificDate ? `ngày ${dayLabel(requestedDate)}` : `14 ngày từ ${dayLabel(fromDate)}`;
      const answer = scheduledShifts.length
        ? `Các ca làm việc đã được phân công${doctorName} trong ${period}:\n${scheduledShifts.join('\n')}`
        : `Không có ca làm việc nào được phân công${doctorName} trong ${period} theo dữ liệu hiện tại.`;
      return makeAnswer(answer, 'Đây là ca làm được lưu trong hệ thống, không đồng nghĩa toàn bộ khung giờ đều còn trống để đặt hẹn.');
    }
    const dayStart = new Date(`${fromDate}T00:00:00+07:00`);
    const dayEnd = new Date(`${toDate}T00:00:00+07:00`);
    const appointments = await this.db.getRepository(Appointment).createQueryBuilder('appointment')
      .where('appointment.appointmentDate >= :fromDate AND appointment.appointmentDate < :toDate', {
        fromDate: dayStart, toDate: dayEnd,
      })
      .andWhere('appointment.status NOT IN (:...statuses)', { statuses: ['CANCELLED', 'NO_SHOW'] })
      .getMany();
    const slots: string[] = [];
    const minutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
    const now = new Date();
    for (const shift of relevantShifts) {
      for (let minute = Math.ceil(minutes(shift.startTime) / 30) * 30; minute + 30 <= minutes(shift.endTime); minute += 30) {
        const time = `${String(Math.floor(minute / 60)).padStart(2, '0')}:${String(minute % 60).padStart(2, '0')}`;
        const instant = new Date(`${shift.workDate.slice(0, 10)}T${time}:00+07:00`);
        if (instant <= now) continue;
        const booked = appointments.some((appointment) => appointment.doctorId === shift.doctorId
          && new Date(appointment.appointmentDate).getTime() < instant.getTime() + 30 * 60000
          && new Date(appointment.appointmentDate).getTime() + 30 * 60000 > instant.getTime());
        if (booked) continue;
        const date = dayLabel(shift.workDate.slice(0, 10));
        slots.push(`${time} ngày ${date} — BS. ${shift.doctor.user.fullName}${shift.doctor.specialty?.name ? ` (${shift.doctor.specialty.name})` : ''}`);
        if (slots.length >= 20) break;
      }
      if (slots.length >= 20) break;
    }
    const period = specificDate ? `ngày ${dayLabel(requestedDate)}` : `14 ngày từ ${dayLabel(fromDate)}`;
    if (requestedDoctor && relevantShifts.length === 0) {
      return makeAnswer(`Không có ca trực được phân công cho BS. ${requestedDoctor.user.fullName} vào ${period}, nên hiện chưa thể xác nhận khung giờ khám trống của bác sĩ này.`, 'Dữ liệu được tra từ ca trực bác sĩ trong hệ thống.');
    }
    if (!slots.length) {
      return makeAnswer(`Không tìm thấy khung giờ khám còn trống${doctorName} vào ${period}. Kết quả dựa trên ca trực và các lịch hẹn hiện có tại thời điểm tra cứu.`, 'Không được đề xuất lịch của bác sĩ khác thay cho bác sĩ được hỏi.');
    }
    const answer = `Đây là các khung giờ còn trống${doctorName} trong ${period}, theo ca trực và lịch hẹn hiện có (múi giờ Việt Nam):\n${slots.map((slot) => `- ${slot}`).join('\n')}\nLịch có thể thay đổi khi có người đặt trước.`;
    return makeAnswer(answer, 'Chỉ sử dụng các khung giờ bên trên; không thêm ngày, giờ hoặc bác sĩ khác.');
  }
}
