/// <reference types="jest" />
jest.mock('@nestjs/typeorm', () => ({
  InjectRepository: () => () => undefined,
}));
jest.mock('../examinations/examinations.service', () => ({
  ExaminationsService: class {},
}));
jest.mock(
  '../commerce/commerce-workflow/commerce-workflow-outbox.util',
  () => ({ enqueue: jest.fn() }),
);
import type { EntityManager, Repository } from 'typeorm';
import { AccountType } from '../../core/identity/account-type';
import { Patient } from '../patients/entities/patient.entity';
import { AppointmentStatus } from '../../core/enums/commom.enum';
import { AppointmentsService } from './appointments.service';
import { Appointment } from './entities/appointment.entity';
import type { DoctorShift } from '../doctors/entities/doctor-shift.entity';
import type { ExaminationsService } from '../examinations/examinations.service';
import type { AppointmentsService as AppointmentGateway } from '../../gateway/appointments/appointments.service';
import type { RabbitMQService } from '../../core/rabbitmq/rabbitmq.service';
import type { UserPatientAccessService } from '../user_patient_access/user-patient-access.service';
import type { SessionService } from '../../core/identity/session.service';
import { enqueue } from '../commerce/commerce-workflow/commerce-workflow-outbox.util';

describe('Appointment status notification outbox', () => {
  let service: AppointmentsService;
  let update: jest.Mock;
  let manager: EntityManager;
  beforeEach(() => {
    jest.mocked(enqueue).mockReset().mockResolvedValue(undefined);
    const appointment = {
      id: 'visit-1',
      patientId: 'profile-1',
      doctorId: 'doctor-1',
      appointmentDate: new Date('2026-11-01T01:00:00Z'),
      status: AppointmentStatus.PENDING,
    };
    update = jest.fn().mockResolvedValue({ affected: 1 });
    manager = {
      getRepository: (entity: unknown) =>
        entity === Patient
          ? {
              findOneByOrFail: () =>
                Promise.resolve({
                  id: 'profile-1',
                  patientAccountId: 'patient-login',
                }),
            }
          : {
              update,
              create: (value: Partial<Appointment>) => ({
                ...appointment,
                ...value,
              }),
              save: (value: Partial<Appointment>) => Promise.resolve(value),
            },
      transaction: (run: (em: EntityManager) => Promise<unknown>) =>
        run(manager),
    } as unknown as EntityManager;
    const repository = {
      manager,
      findOne: jest.fn().mockResolvedValue(appointment),
    } as unknown as Repository<Appointment>;
    service = new AppointmentsService(
      repository,
      {} as Repository<DoctorShift>,
      {} as ExaminationsService,
      { notifyBookingConfirmed: jest.fn() } as unknown as AppointmentGateway,
      { emitWithDelay: jest.fn() } as unknown as RabbitMQService,
      {} as UserPatientAccessService,
      {} as SessionService,
    );
    jest.spyOn(service, 'findById').mockResolvedValue(appointment);
  });

  it('enqueues a new booking with patient and doctor IDs after saving in the same transaction', async () => {
    jest.spyOn(service, 'assertCanBook').mockResolvedValue(undefined);
    jest
      .spyOn(
        service as unknown as { validateSchedule(): Promise<void> },
        'validateSchedule',
      )
      .mockResolvedValue(undefined);
    await service.create(
      {
        patientId: 'profile-1',
        doctorId: 'doctor-1',
        appointmentDate: '2026-11-01T01:00:00Z',
      },
      { id: 'patient-login', accountType: AccountType.PATIENT },
    );
    expect(enqueue).toHaveBeenCalledWith(
      manager,
      'APPOINTMENT.CREATED',
      'visit-1',
      expect.objectContaining({
        patientId: 'profile-1',
        doctorId: 'doctor-1',
        appointmentStatus: 'PENDING',
      }),
      expect.any(String),
    );
  });

  it('writes the state and outbox event in the same transaction', async () => {
    await service.updateStatus('visit-1', {
      status: AppointmentStatus.CONFIRMED,
    });
    expect(update).toHaveBeenCalledWith(
      { id: 'visit-1', status: AppointmentStatus.PENDING },
      expect.objectContaining({ status: AppointmentStatus.CONFIRMED }),
    );
    expect(enqueue).toHaveBeenCalledWith(
      manager,
      'APPOINTMENT.UPDATED',
      'visit-1',
      expect.objectContaining({
        patientId: 'profile-1',
        appointmentStatus: 'CONFIRMED',
        previousStatus: 'PENDING',
      }),
      expect.stringContaining('APPOINTMENT.UPDATED:visit-1:'),
    );
  });

  it('does not notify if another request already changed the appointment', async () => {
    update.mockResolvedValue({ affected: 0 });
    await expect(
      service.updateStatus('visit-1', { status: AppointmentStatus.CONFIRMED }),
    ).rejects.toThrow('Trạng thái lịch hẹn đã thay đổi');
    expect(enqueue).not.toHaveBeenCalled();
  });

  it('does not notify for an invalid transition', async () => {
    await expect(
      service.updateStatus('visit-1', { status: AppointmentStatus.COMPLETED }),
    ).rejects.toThrow();
    expect(update).not.toHaveBeenCalled();
    expect(enqueue).not.toHaveBeenCalled();
  });
});
