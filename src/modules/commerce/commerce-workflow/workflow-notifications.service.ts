import { Injectable } from '@nestjs/common';
import { EntityManager, In, IsNull, Not } from 'typeorm';
import { AccountType } from '../../../core/identity/account-type';
import {
  AppointmentStatus,
  AccessStatus,
  PatientAccessLevel,
  InvoiceStatus,
  PermissionAction,
  ResourceType,
} from '../../../core/enums/commom.enum';
import { Appointment } from '../../appointments/entities/appointment.entity';
import { Doctor } from '../../doctors/entities/doctor.entity';
import { Patient } from '../../patients/entities/patient.entity';
import { UserPatientAccess } from '../../user_patient_access/entities/user-patient-access.entity';
import { PatientAccount } from '../../patient_accounts/entities/patient-account.entity';
import { User } from '../../users/entities/user.entity';
import { Invoice } from '../../invoices/entities/invoice.entity';
import { NotificationDto } from '../../notifications/dto/notification.dto';
import type { CommercePacket } from './commerce-workflow-event.interface';

const statusLabels: Record<AppointmentStatus, string> = {
  PENDING: 'đang chờ xác nhận',
  CONFIRMED: 'đã được xác nhận',
  CANCELLED: 'đã bị hủy',
  WAITING_TRIAGE: 'đang chờ sàng lọc',
  TRIAGED: 'đã hoàn tất sàng lọc',
  IN_EXAMINATION: 'đang được khám',
  COMPLETED: 'đã hoàn thành',
  NO_SHOW: 'được đánh dấu vắng mặt',
};

@Injectable()
export class WorkflowNotificationsService {
  // Called inside the same transaction as the consumer's deduplication marker.
  // An event retried by RabbitMQ cannot create a second inbox notification.
  async create(
    manager: EntityManager,
    event: CommercePacket,
  ): Promise<NotificationDto[]> {
    const saved: NotificationDto[] = [];
    const recipients = new Set<string>();
    const send = (
      type: AccountType,
      id: string,
      title: string,
      message: string,
      category: string,
      link: string,
    ) => {
      const key = `${type}:${id}`;
      if (recipients.has(key)) return;
      recipients.add(key);
      saved.push({
        recipientId: id,
        recipientType: type,
        title,
        message,
        type: category,
        link,
      });
    };
    const owner = async () => {
      const patient = await manager.getRepository(Patient).findOne({
        where: {
          id: event.payload.patientId,
          isActive: true,
          ownershipVerifiedAt: Not(IsNull()),
          patientAccountId: Not(IsNull()),
          account: { isActive: true },
        },
        select: { id: true, patientAccountId: true },
      });
      return patient?.patientAccountId;
    };

    if (event.type.startsWith('APPOINTMENT.') && event.payload.appointmentId) {
      const appointment = await manager.getRepository(Appointment).findOneBy({
        id: event.payload.appointmentId,
        patientId: event.payload.patientId,
      });
      if (!appointment) return saved;
      const status = event.payload.appointmentStatus ?? appointment.status;
      const when = new Date(
        event.payload.appointmentDate ?? appointment.appointmentDate,
      ).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' });
      const doctorId = event.payload.doctorId ?? appointment.doctorId;
      const doctor = doctorId
        ? await manager.getRepository(Doctor).findOne({
            where: { id: doctorId, isActive: true, user: { isActive: true } },
            select: { id: true, userId: true },
          })
        : null;
      if (event.type === 'APPOINTMENT.CREATED') {
        if (doctor)
          send(
            AccountType.STAFF,
            doctor.userId,
            'Có lịch khám mới',
            `Bạn có lịch khám mới lúc ${when}. Vui lòng kiểm tra và xác nhận.`,
            'APPOINTMENT',
            `/appointments/${appointment.id}`,
          );
        const patientRecipients = new Set<string>();
        const primary = await owner();
        if (primary) patientRecipients.add(primary);
        if (appointment.bookedByPatientAccountId)
          patientRecipients.add(appointment.bookedByPatientAccountId);
        for (const id of patientRecipients)
          send(
            AccountType.PATIENT,
            id,
            'Đặt lịch khám thành công',
            `Lịch khám của bạn đã được ghi nhận lúc ${when}. Chúng tôi sẽ thông báo khi lịch được xác nhận.`,
            'APPOINTMENT',
            '/patient/appointments',
          );
      } else {
        const message =
          event.payload.previousStatus === status
            ? `Lịch khám của bạn đã được cập nhật. Thời gian khám: ${when}.`
            : `Lịch khám của bạn ${statusLabels[status] ?? 'đã được cập nhật'}. Thời gian khám: ${when}.`;
        const patientRecipients = new Set<string>();
        const primary = await owner();
        if (primary) patientRecipients.add(primary);
        // Booking delegates receive scheduling notices, never prescription contents.
        if (appointment.bookedByPatientAccountId) {
          const booker = await manager.getRepository(PatientAccount).findOneBy({
            id: appointment.bookedByPatientAccountId,
            isActive: true,
          });
          if (
            booker &&
            (booker.id === primary ||
              (await manager.getRepository(UserPatientAccess).existsBy({
                patientId: event.payload.patientId,
                patientAccountId: booker.id,
                isActive: true,
                status: AccessStatus.ACTIVE,
                verifiedAt: Not(IsNull()),
                accessLevel: In([
                  PatientAccessLevel.BOOKING_ONLY,
                  PatientAccessLevel.FULL_ACCESS,
                ]),
                patient: { isActive: true },
              })))
          )
            patientRecipients.add(booker.id);
        }
        for (const id of patientRecipients)
          send(
            AccountType.PATIENT,
            id,
            'Cập nhật lịch khám',
            message,
            'APPOINTMENT',
            '/patient/appointments',
          );
        if (doctor && status === AppointmentStatus.CANCELLED)
          send(
            AccountType.STAFF,
            doctor.userId,
            'Lịch khám đã hủy',
            `Lịch khám lúc ${when} đã bị hủy.`,
            'APPOINTMENT',
            `/appointments/${appointment.id}`,
          );
        if (
          doctor &&
          event.payload.previousDoctorId !== undefined &&
          event.payload.previousDoctorId !== doctorId
        )
          send(
            AccountType.STAFF,
            doctor.userId,
            'Bạn được phân công lịch khám',
            `Bạn được phân công lịch khám lúc ${when}. Vui lòng kiểm tra lịch làm việc.`,
            'APPOINTMENT',
            `/appointments/${appointment.id}`,
          );
      }
    } else if (event.type === 'PRESCRIPTION.ISSUED') {
      const id = await owner();
      if (id)
        send(
          AccountType.PATIENT,
          id,
          'Đơn thuốc đã được phát hành',
          'Bác sĩ đã phát hành đơn thuốc của bạn. Vui lòng xem đơn thuốc và hướng dẫn sử dụng trong hồ sơ.',
          'PRESCRIPTION',
          '/patient/prescriptions',
        );
    } else if (event.type === 'INVOICE.PAID' && event.payload.invoiceId) {
      const invoice = await manager.getRepository(Invoice).findOneBy({
        id: event.payload.invoiceId,
        patientId: event.payload.patientId,
      });
      if (invoice?.status !== InvoiceStatus.PAID || !invoice.prescriptionId)
        return saved;
      const patientAccountId = await owner();
      if (patientAccountId)
        send(
          AccountType.PATIENT,
          patientAccountId,
          'Thanh toán hóa đơn thành công',
          `Hóa đơn ${invoice.invoiceNumber} đã được thanh toán thành công.`,
          'INVOICE',
          `/invoices/${invoice.id}`,
        );
      const pharmacy = await manager.getRepository(User).find({
        where: {
          isActive: true,
          permissions: {
            isActive: true,
            resource: ResourceType.PHARMACY,
            action: In([PermissionAction.READ, PermissionAction.UPDATE]),
          },
        },
        select: { id: true },
      });
      for (const staff of pharmacy)
        send(
          AccountType.STAFF,
          staff.id,
          'Hóa đơn thuốc đã thanh toán',
          `Hóa đơn ${invoice.invoiceNumber} đã thanh toán thành công. Vui lòng kiểm tra danh sách cấp phát thuốc.`,
          'PHARMACY',
          '/pharmacy',
        );
    }
    return saved;
  }
}
