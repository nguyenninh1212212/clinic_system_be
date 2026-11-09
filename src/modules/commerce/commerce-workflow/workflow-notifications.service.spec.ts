/// <reference types="jest" />
import type { EntityManager } from 'typeorm';
import { AppointmentStatus } from '../../../core/enums/commom.enum';
import { Appointment } from '../../appointments/entities/appointment.entity';
import { Doctor } from '../../doctors/entities/doctor.entity';
import { Patient } from '../../patients/entities/patient.entity';
import { UserPatientAccess } from '../../user_patient_access/entities/user-patient-access.entity';
import { PatientAccount } from '../../patient_accounts/entities/patient-account.entity';
import { User } from '../../users/entities/user.entity';
import { Invoice } from '../../invoices/entities/invoice.entity';
import { NotificationDto } from '../../notifications/dto/notification.dto';
import { WorkflowNotificationsService } from './workflow-notifications.service';
import type { CommercePacket } from './commerce-workflow-event.interface';

// Pure repository tests: no network, DB or third party messages.
describe('Workflow notification recipients', () => {
  const service = new WorkflowNotificationsService();
  let manager: EntityManager;
  let saved: NotificationDto[];
  let patient: jest.Mock;
  let grant: jest.Mock;
  let booker: jest.Mock;
  let doctor: jest.Mock;
  let staff: jest.Mock;
  let invoice: jest.Mock;
  let appointment: jest.Mock;
  const packet = (
    type: CommercePacket['type'],
    extra: Partial<CommercePacket['payload']> = {},
  ): CommercePacket => ({
    id: 'event-1',
    type,
    payload: {
      patientId: 'profile-1',
      appointmentId: 'visit-1',
      invoiceId: 'invoice-1',
      ...extra,
    },
  });
  beforeEach(() => {
    saved = [];
    grant = jest.fn().mockResolvedValue(true);
    patient = jest.fn().mockResolvedValue({
      id: 'profile-1',
      patientAccountId: 'primary-account',
    });
    booker = jest.fn().mockResolvedValue({ id: 'booking-delegate' });
    doctor = jest
      .fn()
      .mockResolvedValue({ id: 'doctor-record', userId: 'doctor-login' });
    staff = jest.fn().mockResolvedValue([{ id: 'pharmacist-login' }]);
    invoice = jest.fn().mockResolvedValue({
      id: 'invoice-1',
      patientId: 'profile-1',
      status: 'PAID',
      prescriptionId: 'rx-1',
      invoiceNumber: 'INV-001',
    });
    appointment = jest.fn().mockResolvedValue({
      id: 'visit-1',
      patientId: 'profile-1',
      doctorId: 'doctor-record',
      bookedByPatientAccountId: 'booking-delegate',
      status: AppointmentStatus.CONFIRMED,
      appointmentDate: new Date('2026-11-01T01:00:00Z'),
    });
    const repositories = new Map<unknown, unknown>([
      [UserPatientAccess, { existsBy: grant }],
      [Patient, { findOne: patient }],
      [PatientAccount, { findOneBy: booker }],
      [Doctor, { findOne: doctor }],
      [User, { find: staff }],
      [Invoice, { findOneBy: invoice }],
      [Appointment, { findOneBy: appointment }],
    ]);
    manager = {
      getRepository: (entity: unknown) => repositories.get(entity),
    } as unknown as EntityManager;
  });

  it('sends a new booking to the assigned doctor login, not the doctor entity ID', async () => {
    saved = await service.create(manager, packet('APPOINTMENT.CREATED'));
    expect(saved).toHaveLength(3);
    expect(saved[0]).toMatchObject({
      recipientId: 'doctor-login',
      recipientType: 'STAFF',
      type: 'APPOINTMENT',
      link: '/appointments/visit-1',
    });
    expect(saved[0].message).toContain('08:00');
    expect(saved[0].message).not.toContain('đã được xác nhận');
  });

  it('sends a confirmation to the primary patient account and the booking account', async () => {
    saved = await service.create(
      manager,
      packet('APPOINTMENT.UPDATED', {
        appointmentStatus: AppointmentStatus.CONFIRMED,
      }),
    );
    expect(saved.map((item) => item.recipientId)).toEqual([
      'primary-account',
      'booking-delegate',
    ]);
    expect(saved.every((item) => item.recipientType === 'PATIENT')).toBe(true);
    expect(saved[0].message).toContain('đã được xác nhận');
  });

  it('notifies the newly assigned doctor when the appointment doctor changes', async () => {
    saved = await service.create(
      manager,
      packet('APPOINTMENT.UPDATED', {
        appointmentStatus: AppointmentStatus.PENDING,
        doctorId: 'doctor-record',
        previousDoctorId: 'previous-doctor-record',
      }),
    );
    expect(saved.some((item) => item.recipientId === 'doctor-login')).toBe(
      true,
    );
    expect(
      saved.some((item) => item.title === 'Bạn được phân công lịch khám'),
    ).toBe(true);
  });

  it('deduplicates the primary account when it also booked the visit', async () => {
    booker.mockResolvedValue({ id: 'primary-account' });
    saved = await service.create(manager, packet('APPOINTMENT.UPDATED'));
    expect(saved).toHaveLength(1);
  });

  it('notifies both the doctor and patient accounts about a cancellation', async () => {
    saved = await service.create(
      manager,
      packet('APPOINTMENT.UPDATED', {
        appointmentStatus: AppointmentStatus.CANCELLED,
      }),
    );
    expect(saved).toHaveLength(3);
    expect(saved.some((item) => item.recipientId === 'doctor-login')).toBe(
      true,
    );
  });

  it('stops sending schedule updates to a delegate whose access was revoked', async () => {
    grant.mockResolvedValue(false);
    saved = await service.create(manager, packet('APPOINTMENT.UPDATED'));
    expect(saved.map((item) => item.recipientId)).toEqual(['primary-account']);
  });

  it('sends issued prescriptions only to the verified primary account, never to a booking-only delegate', async () => {
    saved = await service.create(manager, packet('PRESCRIPTION.ISSUED'));
    expect(saved).toHaveLength(1);
    expect(saved[0]).toMatchObject({
      recipientType: 'PATIENT',
      recipientId: 'primary-account',
      type: 'PRESCRIPTION',
    });
    expect(booker).not.toHaveBeenCalled();
    expect(staff).not.toHaveBeenCalled();
    expect(patient).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          id: 'profile-1',
          account: { isActive: true },
          ownershipVerifiedAt: expect.anything(),
        }),
      }),
    );
  });

  it('does not guess an account if patient ownership is not verified', async () => {
    patient.mockResolvedValue(null);
    saved = await service.create(manager, packet('PRESCRIPTION.ISSUED'));
    expect(saved).toEqual([]);
  });

  it('notifies pharmacy staff only after the medicine invoice is paid', async () => {
    saved = await service.create(manager, packet('INVOICE.PAID'));
    expect(saved).toHaveLength(2);
    expect(saved).toContainEqual(
      expect.objectContaining({
        recipientId: 'primary-account',
        type: 'INVOICE',
        link: '/invoices/invoice-1',
      }),
    );
    expect(saved).toContainEqual(
      expect.objectContaining({
        recipientId: 'pharmacist-login',
        recipientType: 'STAFF',
        type: 'PHARMACY',
        link: '/pharmacy',
      }),
    );
    expect(staff).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          isActive: true,
          permissions: expect.objectContaining({
            resource: 'PHARMACY',
            isActive: true,
          }),
        }),
      }),
    );
    expect(saved.some((item) => item.message?.includes('INV-001'))).toBe(true);
  });

  it.each(['PENDING_PAYMENT', 'CANCELLED', 'REFUND_PENDING'])(
    'does not report %s as a successful payment',
    async (status) => {
      invoice.mockResolvedValue({ status, prescriptionId: 'rx-1' });
      saved = await service.create(manager, packet('INVOICE.PAID'));
      expect(saved).toEqual([]);
      expect(staff).not.toHaveBeenCalled();
    },
  );

  it('does not send medicine payment alerts for invoices without a prescription', async () => {
    invoice.mockResolvedValue({ status: 'PAID', prescriptionId: null });
    saved = await service.create(manager, packet('INVOICE.PAID'));
    expect(saved).toEqual([]);
  });

  it('does not choose an arbitrary doctor when a visit has none assigned', async () => {
    appointment.mockResolvedValue({
      id: 'visit-1',
      doctorId: null,
      appointmentDate: new Date(),
    });
    saved = await service.create(manager, packet('APPOINTMENT.CREATED'));
    expect(doctor).not.toHaveBeenCalled();
    expect(saved).toEqual([
      expect.objectContaining({
        recipientId: 'primary-account',
        type: 'APPOINTMENT',
      }),
    ]);
  });
});
