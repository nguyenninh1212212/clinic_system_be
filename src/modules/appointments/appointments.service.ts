import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import dayjs from 'dayjs';
import { randomUUID } from 'node:crypto';
import { enqueue } from '../commerce/commerce-workflow/commerce-workflow-outbox.util';
import type { EntityManager } from 'typeorm';
import { AppointmentStatus, BookingType } from 'src/core/enums/commom.enum';
import { RABBITMQ_PATTERNS } from 'src/core/rabbitmq/rabbitmq.patterns';
import { RabbitMQService } from 'src/core/rabbitmq/rabbitmq.service';
import { AppointmentsService as AppointmentsServiceGateway } from 'src/gateway/appointments/appointments.service';
import { Between, FindOptionsWhere, ILike, In, Repository } from 'typeorm';
import { DoctorShift } from '../doctors/entities/doctor-shift.entity';
import { ExaminationsService } from '../examinations/examinations.service';
import { AppointmentChartQueryDto } from './dto/appointment-chart-query.dto';
import {
  AppointmentQueryDto,
  CreateAppointmentDto,
  UpdateAppointmentDto,
  UpdateAppointmentStatusDto,
} from './dto/create-appointment.dto';
import { Appointment } from './entities/appointment.entity';
import { Patient } from '../patients/entities/patient.entity';
import { UserPatientAccessService } from '../user_patient_access/user-patient-access.service';
import { AccountActor, AccountType } from 'src/core/identity/account-type';
import { SessionService } from 'src/core/identity/session.service';
import { PatientAccessLevel } from 'src/core/enums/commom.enum';
import { RedisService } from 'src/core/cache/redis-cache.service';
import { NotificationProducerService } from '../notifications/notification.producer';

const VALID_TRANSITIONS: Record<AppointmentStatus, AppointmentStatus[]> = {
  [AppointmentStatus.PENDING]: [
    AppointmentStatus.CONFIRMED,
    AppointmentStatus.CANCELLED,
  ],
  [AppointmentStatus.CONFIRMED]: [
    AppointmentStatus.WAITING_TRIAGE,
    AppointmentStatus.CANCELLED,
    AppointmentStatus.NO_SHOW,
  ],
  [AppointmentStatus.WAITING_TRIAGE]: [
    AppointmentStatus.TRIAGED,
    AppointmentStatus.CANCELLED,
  ],
  [AppointmentStatus.TRIAGED]: [AppointmentStatus.IN_EXAMINATION],
  [AppointmentStatus.IN_EXAMINATION]: [AppointmentStatus.COMPLETED],
  [AppointmentStatus.COMPLETED]: [],
  [AppointmentStatus.CANCELLED]: [],
  [AppointmentStatus.NO_SHOW]: [],
};

@Injectable()
export class AppointmentsService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(AppointmentsService.name);
  private engagementTimer?: NodeJS.Timeout;
  private engagementRunning = false;

  constructor(
    @InjectRepository(Appointment)
    private readonly appointmentRepo: Repository<Appointment>,
    @InjectRepository(DoctorShift)
    private readonly shiftRepo: Repository<DoctorShift>,
    private readonly examinationServ: ExaminationsService,
    private readonly appointmentServiceGateway: AppointmentsServiceGateway,
    private readonly rabbitMQService: RabbitMQService,
    private readonly access: UserPatientAccessService,
    private readonly sessions: SessionService,
    private readonly redis: RedisService,
    private readonly notificationProducer: NotificationProducerService,
  ) {}

  onModuleInit() {
    this.engagementTimer = setInterval(() => void this.processPatientEngagement(), 60_000);
    this.engagementTimer.unref();
    void this.processPatientEngagement();
  }

  onModuleDestroy() {
    clearInterval(this.engagementTimer);
  }

  private async processPatientEngagement() {
    if (this.engagementRunning || !this.rabbitMQService.connected) return;
    this.engagementRunning = true;
    try {
      const now = new Date();
      const reminderHorizon = new Date(now.getTime() + 24 * 60 * 60 * 1000);
      const upcoming = await this.appointmentRepo.find({
        where: {
          status: In([AppointmentStatus.PENDING, AppointmentStatus.CONFIRMED, AppointmentStatus.WAITING_TRIAGE, AppointmentStatus.TRIAGED]),
          appointmentDate: Between(now, reminderHorizon),
        },
        relations: { patient: true, doctor: { user: true } },
        order: { appointmentDate: 'ASC' },
        take: 500,
      });
      for (const appointment of upcoming) {
        const accountId = appointment.patient?.patientAccountId;
        if (!accountId) continue;
        const doctorName = appointment.doctor?.user?.fullName || 'bác sĩ';
        const date = new Intl.DateTimeFormat('vi-VN', {
          dateStyle: 'full', timeStyle: 'short', timeZone: 'Asia/Ho_Chi_Minh',
        }).format(appointment.appointmentDate);
        await this.sendPatientNotificationOnce(
          `appointment:reminder:24h:${appointment.id}`,
          accountId,
          'Nhắc lịch khám',
          `Bạn có lịch khám với ${doctorName} lúc ${date}. Hãy chuẩn bị giấy tờ và danh sách thuốc đang dùng. Nếu có chỉ định xét nghiệm máu, làm theo hướng dẫn nhịn ăn của phòng khám; không tự nhịn ăn khi chưa được dặn.`,
          `/appointments`,
        );
      }

      const completed = await this.appointmentRepo.find({
        where: {
          status: AppointmentStatus.COMPLETED,
          updatedAt: Between(new Date(now.getTime() - 30 * 86400000), new Date(now.getTime() - 24 * 60 * 60 * 1000)),
        },
        relations: { patient: true, examination: true },
        order: { updatedAt: 'DESC' },
        take: 500,
      });
      for (const appointment of completed) {
        const accountId = appointment.patient?.patientAccountId;
        if (!accountId) continue;
        await this.sendPatientNotificationOnce(
          `appointment:follow-up:24h:${appointment.id}`,
          accountId,
          'Theo dõi sau khám',
          'Sau buổi khám, tình trạng của bạn thế nào? Hãy dùng mục Trợ lý AI để ghi lại diễn biến hoặc liên hệ phòng khám nếu cần. Nếu được kê thuốc, dùng đúng liều và giờ ghi trong đơn; không tự ý thay đổi thuốc.',
          `/appointments`,
        );
      }

      const followUpStart = dayjs(now).startOf('day').toDate();
      const followUpDue = dayjs(now).add(1, 'day').endOf('day').toDate();
      const appointmentsWithFollowUp = await this.appointmentRepo.find({
        where: {
          status: AppointmentStatus.COMPLETED,
          examination: { followUpDate: Between(now, followUpDue) },
        },
        relations: { patient: true, examination: true },
        take: 250,
      });
      for (const appointment of appointmentsWithFollowUp) {
        const accountId = appointment.patient?.patientAccountId;
        if (!accountId || !appointment.examination?.followUpDate) continue;
        await this.sendPatientNotificationOnce(
          `appointment:follow-up-date:${appointment.id}:${String(appointment.examination.followUpDate).slice(0, 10)}`,
          accountId,
          'Nhắc lịch tái khám',
          `Bạn có lịch tái khám vào ${dayjs(appointment.examination.followUpDate).format('DD/MM/YYYY')}. Vui lòng xem chi tiết và đặt lịch trong ứng dụng hoặc liên hệ phòng khám.`,
          `/appointments`,
        );
      }
    } catch (error) {
      this.logger.error('Không xử lý được nhắc lịch/chăm sóc sau khám', error instanceof Error ? error.stack : String(error));
    } finally {
      this.engagementRunning = false;
    }
  }

  private async sendPatientNotificationOnce(key: string, accountId: string, title: string, message: string, link: string) {
    const claimed = await this.redis.setIfAbsentStrict(key, 'sent', 90 * 86400);
    if (!claimed) return;
    this.notificationProducer.sendNotificationToUser({
      accountId,
      accountType: AccountType.PATIENT,
      title,
      message,
      type: 'APPOINTMENT_FOLLOW_UP',
      link,
    });
  }

  async findAll(query: AppointmentQueryDto) {
    const {
      page = 1,
      limit = 10,
      doctorName,
      fullName,
      licenseNumber,
      yearsOfExperience,
      status,
      date,
      bookedByUserId,
      dateFrom,
      dateTo,
    } = query;

    const where: FindOptionsWhere<Appointment> = {
      ...(licenseNumber ? { doctor: { licenseNumber } } : {}),
      ...(yearsOfExperience ? { doctor: { yearsOfExperience } } : {}),
    };

    if (fullName) where.patient = { fullName: ILike(`${fullName}`) };
    if (doctorName)
      where.doctor = { user: { fullName: ILike(`${doctorName}`) } };
    if (status) where.status = status;
    if (bookedByUserId) where.bookedByUserId = bookedByUserId;

    if (date) {
      where.appointmentDate = Between(
        dayjs(date).startOf('day').toDate(),
        dayjs(date).endOf('day').toDate(),
      );
    } else if (dateFrom || dateTo) {
      where.appointmentDate = Between(
        dateFrom ? dayjs(dateFrom).startOf('day').toDate() : new Date(0),
        dateTo ? dayjs(dateTo).endOf('day').toDate() : new Date('9999-12-31'),
      );
    }

    const [data, total] = await this.appointmentRepo.findAndCount({
      where,

      select: {
        id: true,
        patientId: true,
        doctorId: true,
        appointmentDate: true,
        status: true,
        notes: true,
        queueNumber: true,
        patient: {
          id: true,
          fullName: true,
          dateOfBirth: true,
          gender: true,
          phone: true,
        },
        doctor: {
          id: true,
          licenseNumber: true,
          degree: true,
          yearsOfExperience: true,
          user: {
            id: true,
            fullName: true,
            avatar: true,
          },
        },
      },
      relations: {
        patient: true,
        doctor: {
          user: true,
        },
      },

      order: {
        appointmentDate: 'DESC',
      },

      skip: (+page - 1) * +limit,
      take: +limit,
    });

    return {
      data,
      pagination: {
        page: +page,
        limit: +limit,
        total,
        totalPages: Math.ceil(total / +limit),
      },
    };
  }

  async findById(id: string) {
    const appointment = await this.appointmentRepo.findOne({
      where: { id },

      select: {
        id: true,
        patientId: true,
        doctorId: true,
        appointmentDate: true,
        status: true,
        notes: true,
        queueNumber: true,

        patient: {
          id: true,
          fullName: true,
          dateOfBirth: true,
          gender: true,
          phone: true,
          address: true,
          email: true,
        },

        doctor: {
          id: true,
          licenseNumber: true,
          degree: true,
          yearsOfExperience: true,

          user: {
            id: true,
            fullName: true,
            avatar: true,
          },
        },

        triageResult: {
          id: true,
          appointmentId: true,
          bloodPressure: true,
          heartRate: true,
          temperature: true,
          weight: true,
          height: true,
          spo2: true,
          chiefComplaint: true,
          triageLevel: true,
          notes: true,
          triagedAt: true,
        },
        examination: {
          id: true,
          appointmentId: true,
          doctorId: true,
          diagnosis: true,
          clinicalNotes: true,
          icd10Code: true,
          followUpDate: true,
          examinedAt: true,
          prescription: {
            examinationId: true,
            id: true,
            pharmacyStatus: true,
            notes: true,
            status: true,
            validUntil: true,
            items: {
              id: true,
              prescriptionId: true,
              medicineId: true,
              quantity: true,
              dosage: true,
              frequency: true,
              duration: true,
              note: true,
            },
          },
        },
      },

      relations: {
        patient: true,
        doctor: {
          user: true,
        },

        triageResult: true,
        examination: { prescription: { items: true } },
      },
    });

    if (!appointment) {
      throw new NotFoundException(`Không tìm thấy cuộc hẹn ID: ${id}`);
    }

    return appointment;
  }

  async findExamination(id: string) {
    return await this.examinationServ.findByAppointmentId(id);
  }

  async getChartData(query: AppointmentChartQueryDto) {
    const today = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Ho_Chi_Minh',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date());
    const dateFrom = query.dateFrom ?? `${today.slice(0, 7)}-01`;
    const dateTo = query.dateTo ?? today;

    if (dateFrom > dateTo) {
      throw new BadRequestException('dateFrom phải nhỏ hơn hoặc bằng dateTo');
    }

    const baseQuery = this.appointmentRepo
      .createQueryBuilder('appointment')
      .where(
        "DATE(appointment.appointment_date AT TIME ZONE 'Asia/Ho_Chi_Minh') >= CAST(:dateFrom AS date)",
        { dateFrom },
      )
      .andWhere(
        "DATE(appointment.appointment_date AT TIME ZONE 'Asia/Ho_Chi_Minh') <= CAST(:dateTo AS date)",
        { dateTo },
      );
    if (query.doctorId) {
      baseQuery.andWhere('appointment.doctor_id = :doctorId', {
        doctorId: query.doctorId,
      });
    }

    const statusCounts = await baseQuery
      .clone()
      .select('appointment.status', 'status')
      .addSelect('COUNT(*)', 'count')
      .groupBy('appointment.status')
      .getRawMany<{ status: AppointmentStatus; count: string }>();
    const dailyCounts = await baseQuery
      .clone()
      .select(
        "TO_CHAR(DATE(appointment.appointment_date AT TIME ZONE 'Asia/Ho_Chi_Minh'), 'YYYY-MM-DD')",
        'date',
      )
      .addSelect('COUNT(*)', 'count')
      .groupBy('date')
      .orderBy('date', 'ASC')
      .getRawMany<{ date: string; count: string }>();

    const statusMap = new Map(
      statusCounts.map(({ status, count }) => [status, Number(count)]),
    );
    const dailyMap = new Map(
      dailyCounts.map(({ date, count }) => [date, Number(count)]),
    );
    const byDate: Array<{ date: string; count: number }> = [];
    let cursor = dayjs(dateFrom);
    while (cursor.format('YYYY-MM-DD') <= dateTo) {
      const date = cursor.format('YYYY-MM-DD');
      byDate.push({ date, count: dailyMap.get(date) ?? 0 });
      cursor = cursor.add(1, 'day');
    }

    const byStatus = Object.values(AppointmentStatus).map((status) => ({
      status,
      count: statusMap.get(status) ?? 0,
    }));

    return {
      period: { dateFrom, dateTo },
      total: byStatus.reduce((sum, item) => sum + item.count, 0),
      byStatus,
      byDate,
    };
  }

  async assertCanBook(
    dto: CreateAppointmentDto,
    actor: Pick<AccountActor, 'id' | 'accountType'>,
  ) {
    await this.sessions.account(actor.accountType, actor.id);
    if (
      !(await this.appointmentRepo.manager
        .getRepository(Patient)
        .existsBy({ id: dto.patientId, isActive: true }))
    )
      throw new NotFoundException('Hồ sơ bệnh nhân không hoạt động');
    if (actor.accountType === AccountType.PATIENT)
      await this.access.assertPatientAccess(
        actor,
        dto.patientId,
        PatientAccessLevel.BOOKING_ONLY,
      );
    else if (actor.accountType !== AccountType.STAFF)
      throw new ForbiddenException();
  }
  async create(
    dto: CreateAppointmentDto,
    actor: Pick<AccountActor, 'id' | 'accountType'>,
  ) {
    await this.assertCanBook(dto, actor);
    const appointmentDate = new Date(dto.appointmentDate);
    await this.validateSchedule(dto.doctorId, appointmentDate);
    const patient = await this.appointmentRepo.manager
      .getRepository(Patient)
      .findOneByOrFail({ id: dto.patientId });
    const bookingType =
      actor.accountType === AccountType.STAFF
        ? BookingType.RECEPTION_WALK_IN
        : patient.patientAccountId === actor.id
          ? BookingType.SELF
          : BookingType.PROXY_FAMILY;
    const saved = await this.appointmentRepo.manager.transaction(
      async (manager) => {
        const repository = manager.getRepository(Appointment);
        const appointment = await repository.save(
          repository.create({
            patientId: dto.patientId,
            doctorId: dto.doctorId,
            appointmentDate,
            notes: dto.notes,
            bookingType,
            ...(actor.accountType === AccountType.STAFF
              ? {
                  bookedByUserId: actor.id,
                  createdBy: actor.id,
                  updatedBy: actor.id,
                }
              : {
                  bookedByPatientAccountId: actor.id,
                  createdByPatientAccountId: actor.id,
                  updatedByPatientAccountId: actor.id,
                }),
          }),
        );
        await this.enqueueNotification(
          manager,
          appointment,
          'APPOINTMENT.CREATED',
        );
        return appointment;
      },
    );
    this.scheduleAutoCancel(saved.id, saved.appointmentDate);
    this.appointmentServiceGateway.notifyBookingConfirmed(
      actor.id,
      saved,
      actor.accountType,
    );
    return saved;
  }

  async findMyBookings(
    actor: Pick<AccountActor, 'id' | 'accountType'>,
    query: AppointmentQueryDto,
  ) {
    const {
      page = 1,
      limit = 10,
      status,
      date,
      dateFrom,
      doctorName,
      fullName,
      dateTo,
    } = query;
    const where: FindOptionsWhere<Appointment> = {
      ...(actor.accountType === AccountType.STAFF
        ? { bookedByUserId: actor.id }
        : {
            bookedByPatientAccountId: actor.id,
            patientId: In(
              await this.access.profileIds(
                actor.id,
                PatientAccessLevel.BOOKING_ONLY,
              ),
            ),
          }),
      ...(doctorName
        ? { doctor: { user: { fullName: ILike(`%${doctorName}%`) } } }
        : {}),
      ...(fullName ? { patient: { fullName: ILike(`%${fullName}%`) } } : {}),
    };
    if (status) where.status = status;
    if (date) {
      where.appointmentDate = Between(
        dayjs(date).startOf('day').toDate(),
        dayjs(date).endOf('day').toDate(),
      );
    } else if (dateFrom || dateTo) {
      where.appointmentDate = Between(
        dateFrom ? dayjs(dateFrom).startOf('day').toDate() : new Date(0),
        dateTo ? dayjs(dateTo).endOf('day').toDate() : new Date('9999-12-31'),
      );
    }

    const [data, total] = await this.appointmentRepo.findAndCount({
      where,
      relations: { patient: true, doctor: { user: true } },
      select: {
        id: true,
        patientId: true,
        bookedByUserId: true,
        bookedByPatientAccountId: true,
        bookingType: true,
        appointmentDate: true,
        status: true,
        notes: true,
        queueNumber: true,
        patient: { id: true, fullName: true },
        doctor: { id: true, user: { id: true, fullName: true, avatar: true } },
      },
      order: { appointmentDate: 'DESC' },
      skip: (+page - 1) * +limit,
      take: +limit,
    });

    return {
      data,
      pagination: {
        page: +page,
        limit: +limit,
        total,
        totalPages: Math.ceil(total / +limit),
      },
    };
  }

  async assertCanRead(
    id: string,
    actor: Pick<AccountActor, 'id' | 'accountType'>,
    level = PatientAccessLevel.FULL_ACCESS,
  ) {
    const appointment = await this.appointmentRepo.findOneBy({ id });
    if (!appointment) throw new NotFoundException('Không tìm thấy lịch hẹn');
    if (actor.accountType === AccountType.PATIENT)
      await this.access.assertPatientAccess(
        actor,
        appointment.patientId,
        level,
      );
    return appointment;
  }
  async cancelForPatient(id: string, actor: AccountActor) {
    const appointment = await this.assertCanRead(
      id,
      actor,
      PatientAccessLevel.BOOKING_ONLY,
    );
    if (
      appointment.bookedByPatientAccountId !== actor.id ||
      ![AppointmentStatus.PENDING, AppointmentStatus.CONFIRMED].includes(
        appointment.status,
      )
    )
      throw new ForbiddenException(
        'Chỉ hủy lịch đã đặt của mình trước khi tiếp nhận',
      );
    await this.appointmentRepo.manager.transaction(async (manager) => {
      const result = await manager.getRepository(Appointment).update(
        {
          id,
          bookedByPatientAccountId: actor.id,
          status: appointment.status,
        },
        { status: AppointmentStatus.CANCELLED },
      );
      if (!result.affected)
        throw new BadRequestException('Trạng thái lịch hẹn đã thay đổi');
      await this.enqueueNotification(
        manager,
        { ...appointment, status: AppointmentStatus.CANCELLED } as Appointment,
        'APPOINTMENT.UPDATED',
        appointment.status,
      );
    });
    return { id, status: AppointmentStatus.CANCELLED };
  }

  async update(id: string, dto: UpdateAppointmentDto) {
    const existing = await this.appointmentRepo.findOne({ where: { id } });
    if (!existing)
      throw new NotFoundException(`Không tìm thấy cuộc hẹn ID: ${id}`);
    if (
      [AppointmentStatus.COMPLETED, AppointmentStatus.CANCELLED].includes(
        existing.status,
      )
    ) {
      throw new BadRequestException(
        'Không thể chỉnh sửa cuộc hẹn đã hoàn thành hoặc đã hủy',
      );
    }
    const doctorId = dto.doctorId ?? existing.doctorId;
    const appointmentDate = dto.appointmentDate
      ? new Date(dto.appointmentDate)
      : existing.appointmentDate;
    await this.validateSchedule(doctorId, appointmentDate, id);
    const updateData = {
      ...(dto.patientId !== undefined ? { patientId: dto.patientId } : {}),
      ...(dto.doctorId !== undefined ? { doctorId: dto.doctorId } : {}),
      ...(dto.notes !== undefined ? { notes: dto.notes } : {}),
      ...(dto.status !== undefined ? { status: dto.status } : {}),
      ...(dto.appointmentDate ? { appointmentDate } : {}),
    };
    if (
      dto.status !== undefined &&
      dto.status !== existing.status &&
      !VALID_TRANSITIONS[existing.status].includes(dto.status)
    )
      throw new BadRequestException(
        'Không thể chuyển sang trạng thái lịch hẹn này',
      );
    await this.appointmentRepo.manager.transaction(async (manager) => {
      const result = await manager
        .getRepository(Appointment)
        .update({ id, status: existing.status }, updateData);
      if (!result.affected)
        throw new BadRequestException('Trạng thái lịch hẹn đã thay đổi');
      if (
        Object.entries(updateData).some(([key, value]) =>
          key === 'appointmentDate'
            ? new Date(value).getTime() !== existing.appointmentDate.getTime()
            : existing[key] !== value,
        )
      ) {
        await this.enqueueNotification(
          manager,
          { ...existing, ...updateData } as Appointment,
          'APPOINTMENT.UPDATED',
          existing.status,
          dto.doctorId !== undefined && dto.doctorId !== existing.doctorId
            ? existing.doctorId
            : undefined,
        );
      }
    });
    if (dto.appointmentDate) {
      this.scheduleAutoCancel(id, appointmentDate);
    }
    return this.findById(id);
  }

  /** Runs from a delayed RabbitMQ message when the 30-minute slot has elapsed. */
  async autoCancelExpired(
    appointmentId: string,
    expectedAppointmentDate: string,
  ): Promise<boolean> {
    const expectedDate = new Date(expectedAppointmentDate);
    if (Number.isNaN(expectedDate.getTime())) return false;

    return this.appointmentRepo.manager.transaction(async (manager) => {
      const repository = manager.getRepository(Appointment);
      const result = await repository
        .createQueryBuilder()
        .update(Appointment)
        .set({ status: AppointmentStatus.CANCELLED })
        .where('id = :appointmentId', { appointmentId })
        .andWhere('appointment_date = :expectedDate', { expectedDate })
        .andWhere('status IN (:...statuses)', {
          statuses: [AppointmentStatus.PENDING, AppointmentStatus.CONFIRMED],
        })
        .execute();

      if (!(result.affected ?? 0)) return false;
      const appointment = await repository.findOneByOrFail({
        id: appointmentId,
      });
      await this.enqueueNotification(
        manager,
        appointment,
        'APPOINTMENT.UPDATED',
      );
      return true;
    });
  }

  private async enqueueNotification(
    manager: EntityManager,
    appointment: Appointment,
    type: 'APPOINTMENT.CREATED' | 'APPOINTMENT.UPDATED',
    previousStatus?: AppointmentStatus,
    previousDoctorId?: string,
  ) {
    await enqueue(
      manager,
      type,
      appointment.id,
      {
        patientId: appointment.patientId,
        appointmentId: appointment.id,
        doctorId: appointment.doctorId,
        appointmentStatus: appointment.status,
        previousStatus,
        previousDoctorId,
        appointmentDate: appointment.appointmentDate.toISOString(),
      },
      `${type}:${appointment.id}:${randomUUID()}`,
    );
  }

  private scheduleAutoCancel(appointmentId: string, appointmentDate: Date) {
    const expiresAt = appointmentDate.getTime() + 30 * 60 * 1000;
    const delayMs = Math.max(0, expiresAt - Date.now());
    this.rabbitMQService.emitWithDelay(
      RABBITMQ_PATTERNS.APPOINTMENT.AUTO_CANCEL_EXPIRED,
      { appointmentId, expectedAppointmentDate: appointmentDate.toISOString() },
      delayMs,
    );
  }

  async updateStatus(id: string, dto: UpdateAppointmentStatusDto) {
    const existing = await this.appointmentRepo.findOne({ where: { id } });
    if (!existing)
      throw new NotFoundException(`Không tìm thấy cuộc hẹn ID: ${id}`);
    const allowed = VALID_TRANSITIONS[existing.status];
    if (!allowed.includes(dto.status)) {
      throw new BadRequestException(
        `Không thể chuyển trạng thái từ "${existing.status}" sang "${dto.status}"`,
      );
    }
    await this.appointmentRepo.manager.transaction(async (manager) => {
      const result = await manager.getRepository(Appointment).update(
        { id, status: existing.status },
        {
          status: dto.status,
          notes: dto.notes ?? existing.notes,
        },
      );
      if (!result.affected)
        throw new BadRequestException('Trạng thái lịch hẹn đã thay đổi');
      await this.enqueueNotification(
        manager,
        { ...existing, status: dto.status } as Appointment,
        'APPOINTMENT.UPDATED',
        existing.status,
      );
    });
    return this.findById(id);
  }

  async remove(id: string) {
    const existing = await this.appointmentRepo.findOne({ where: { id } });
    if (!existing)
      throw new NotFoundException(`Không tìm thấy cuộc hẹn ID: ${id}`);
    if (existing.status !== AppointmentStatus.PENDING) {
      throw new BadRequestException(
        'Chỉ có thể xóa cuộc hẹn ở trạng thái PENDING',
      );
    }
    await this.appointmentRepo.delete(id);
  }

  private async validateSchedule(
    doctorId: string,
    appointmentDate: Date,
    excludeId?: string,
  ) {
    if (!doctorId) {
      throw new BadRequestException(
        'Cuộc hẹn phải được phân công cho một bác sĩ',
      );
    }
    if (Number.isNaN(appointmentDate.getTime())) {
      throw new BadRequestException('appointmentDate không hợp lệ');
    }

    const { dateKey, minutes } = this.getVnDateAndMinutes(appointmentDate);
    if (minutes % 30 !== 0) {
      throw new BadRequestException(
        'Thời gian khám phải bắt đầu theo mốc 30 phút (ví dụ 08:00 hoặc 08:30)',
      );
    }
    if (minutes + 30 > 24 * 60) {
      throw new BadRequestException(
        'Khung giờ khám không được kéo sang ngày kế tiếp',
      );
    }

    const startTime = this.toTime(minutes);
    const endTime = this.toTime(minutes + 30);
    const shift = await this.shiftRepo
      .createQueryBuilder('shift')
      .where('shift.doctor_id = :doctorId', { doctorId })
      .andWhere('shift.work_date = :dateKey', { dateKey })
      .andWhere('shift.start_time <= :startTime', { startTime })
      .andWhere('shift.end_time >= :endTime', { endTime })
      .getOne();
    if (!shift) {
      throw new BadRequestException(
        'Bác sĩ chưa được phân công ca hoặc thời gian khám nằm ngoài ca làm',
      );
    }

    const slotStart = appointmentDate;
    const slotEnd = new Date(slotStart.getTime() + 30 * 60 * 1000);
    const conflictQuery = this.appointmentRepo
      .createQueryBuilder('appointment')
      .where('appointment.doctor_id = :doctorId', { doctorId })
      .andWhere('appointment.appointment_date < :slotEnd', { slotEnd })
      .andWhere(
        "appointment.appointment_date + interval '30 minutes' > :slotStart",
        { slotStart },
      )
      .andWhere('appointment.status NOT IN (:...blockedStatuses)', {
        blockedStatuses: [
          AppointmentStatus.CANCELLED,
          AppointmentStatus.NO_SHOW,
        ],
      });
    if (excludeId)
      conflictQuery.andWhere('appointment.id <> :excludeId', { excludeId });

    if (await conflictQuery.getOne()) {
      throw new BadRequestException(
        'Bác sĩ đã có lịch khám trùng trong khung giờ này',
      );
    }
  }

  private getVnDateAndMinutes(date: Date) {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Ho_Chi_Minh',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).formatToParts(date);
    const get = (type: string) =>
      parts.find((part) => part.type === type)?.value ?? '0';
    const hour = Number(get('hour') === '24' ? '0' : get('hour'));
    return {
      dateKey: `${get('year')}-${get('month')}-${get('day')}`,
      minutes: hour * 60 + Number(get('minute')),
    };
  }

  private toTime(minutes: number) {
    const hour = Math.floor(minutes / 60)
      .toString()
      .padStart(2, '0');
    const minute = (minutes % 60).toString().padStart(2, '0');
    return `${hour}:${minute}:00`;
  }
}
