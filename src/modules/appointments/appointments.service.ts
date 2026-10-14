import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Between, FindOptionsWhere, ILike, Repository } from 'typeorm';
import { Appointment } from './entities/appointment.entity';
import {
  AppointmentQueryDto,
  CreateAppointmentDto,
  UpdateAppointmentDto,
  UpdateAppointmentStatusDto,
} from './dto/create-appointment.dto';
import { AppointmentStatus, BookingType } from 'src/core/enums/commom.enum';
import { ExaminationsService } from '../examinations/examinations.service';
import { DoctorShift } from '../doctors/entities/doctor-shift.entity';
import dayjs from 'dayjs';
import { AppointmentsService as AppointmentsServiceGateway } from 'src/gateway/appointments/appointments.service';
import { RabbitMQService } from 'src/core/rabbitmq/rabbitmq.service';
import { RABBITMQ_PATTERNS } from 'src/core/rabbitmq/rabbitmq.patterns';
import { AppointmentChartQueryDto } from './dto/appointment-chart-query.dto';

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
export class AppointmentsService {
  constructor(
    @InjectRepository(Appointment)
    private readonly appointmentRepo: Repository<Appointment>,
    @InjectRepository(DoctorShift)
    private readonly shiftRepo: Repository<DoctorShift>,
    private readonly examinationServ: ExaminationsService,
    private readonly appointmentServiceGateway: AppointmentsServiceGateway,
    private readonly rabbitMQService: RabbitMQService,
  ) {}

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
      ...(licenseNumber ? {doctor :{licenseNumber}}:{}),
      ...(yearsOfExperience ? {doctor :{yearsOfExperience}}:{}),
    };

    if (fullName) where.patient = { fullName:ILike(`${fullName}`) };
    if (doctorName) where.doctor = { user: { fullName: ILike(`${doctorName}`) } };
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

        triageResult: true,
        examination: true,
      },

      relations: {
        patient: true,
        doctor: {
          user: true,
        },
        triageResult: true,
        examination: true,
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

  async create(dto: CreateAppointmentDto, bookedByUserId: string) {
    const appointmentDate = new Date(dto.appointmentDate);
    await this.validateSchedule(dto.doctorId, appointmentDate);
    let bookingType: BookingType = BookingType.RECEPTION_WALK_IN;
    if (bookedByUserId) {
      bookingType =
        dto.bookedByUserId === undefined
          ? BookingType.PROXY_FAMILY
          : BookingType.SELF;
      bookingType = dto.bookingType ?? BookingType.PROXY_FAMILY;
    }

    const saved = await this.appointmentRepo.save(
      this.appointmentRepo.create({
        ...dto,
        appointmentDate,
        bookedByUserId: bookedByUserId ?? undefined,
        bookingType,
      }),
    );

    this.scheduleAutoCancel(saved.id, saved.appointmentDate);

    if (bookedByUserId) {
      this.appointmentServiceGateway.notifyBookingConfirmed(
        bookedByUserId,
        saved,
      );
    }
    return saved;
  }

  async findByBookerUserId(bookedByUserId: string, query: AppointmentQueryDto) {
    const {
      page = 1,
      limit = 10,
      status,
      date,
      dateFrom,
      doctorName,
      fullName,
      licenseNumber,
      yearsOfExperience,
      dateTo,
    } = query;
    const where: FindOptionsWhere<Appointment> = {
      bookedByUserId,
      ...(doctorName ? { doctor: { user: { fullName: ILike(`%${doctorName}%`)} } } : {}),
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
        bookingType: true,
        appointmentDate: true,
        status: true,
        notes: true,
        queueNumber: true,
        patient: { id: true, fullName: true, dateOfBirth: true, gender: true },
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
      ...dto,
      ...(dto.appointmentDate ? { appointmentDate } : {}),
    };
    await this.appointmentRepo.update(id, updateData as any);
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

    const result = await this.appointmentRepo
      .createQueryBuilder()
      .update(Appointment)
      .set({ status: AppointmentStatus.CANCELLED })
      .where('id = :appointmentId', { appointmentId })
      .andWhere('appointment_date = :expectedDate', { expectedDate })
      .andWhere('status IN (:...statuses)', {
        statuses: [AppointmentStatus.PENDING, AppointmentStatus.CONFIRMED],
      })
      .execute();

    return (result.affected ?? 0) > 0;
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
    await this.appointmentRepo.update(id, {
      status: dto.status,
      notes: dto.notes ?? existing.notes,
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
