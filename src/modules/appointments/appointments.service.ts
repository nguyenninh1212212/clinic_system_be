import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Appointment } from './entities/appointment.entity';
import { AppointmentQueryDto, CreateAppointmentDto, UpdateAppointmentDto, UpdateAppointmentStatusDto } from './dto/create-appointment.dto';
import { AppointmentStatus } from 'src/core/enums/commom.enum';
import { ExaminationsService } from '../examinations/examinations.service';

const VALID_TRANSITIONS: Record<AppointmentStatus, AppointmentStatus[]> = {
  [AppointmentStatus.PENDING]: [AppointmentStatus.CONFIRMED, AppointmentStatus.CANCELLED],
  [AppointmentStatus.CONFIRMED]: [AppointmentStatus.WAITING_TRIAGE, AppointmentStatus.CANCELLED, AppointmentStatus.NO_SHOW],
  [AppointmentStatus.WAITING_TRIAGE]: [AppointmentStatus.TRIAGED, AppointmentStatus.CANCELLED],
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
    private readonly examinationServ:ExaminationsService
  ) {}

  async findAll(query: AppointmentQueryDto) {
    const { page = 1, limit = 10, patientId, doctorId, status, date } = query;

    const where: Record<string, any> = {};
    if (patientId) where.patientId = patientId;
    if (doctorId) where.doctorId = doctorId;
    if (status) where.status = status;

    // Nếu có filter date thì dùng QueryBuilder (DATE() function không hỗ trợ trong find options)
    if (date) {
      const qb = this.appointmentRepo
        .createQueryBuilder('appointment')
        .leftJoinAndSelect('appointment.patient', 'patient')
        .leftJoinAndSelect('appointment.doctor', 'doctor')
        .leftJoinAndSelect('doctor.user', 'doctorUser')
        .andWhere('DATE(appointment.appointmentDate) = :date', { date });
      if (patientId) qb.andWhere('appointment.patientId = :patientId', { patientId });
      if (doctorId) qb.andWhere('appointment.doctorId = :doctorId', { doctorId });
      if (status) qb.andWhere('appointment.status = :status', { status });
      const total = await qb.getCount();
      const data = await qb.orderBy('appointment.appointmentDate', 'DESC').skip((+page - 1) * +limit).take(+limit).getMany();
      return { data, pagination: { page: +page, limit: +limit, total, totalPages: Math.ceil(total / +limit) } };
    }

    const [data, total] = await this.appointmentRepo.findAndCount({
      where,
      relations: { patient: true, doctor: { user: true } },
      order: { appointmentDate: 'DESC' },
      skip: (+page - 1) * +limit,
      take: +limit,
    });

    return { data, pagination: { page: +page, limit: +limit, total, totalPages: Math.ceil(total / +limit) } };
  }

  async findById(id: string) {
    const appointment = await this.appointmentRepo.findOne({
      where: { id },
      relations: {
        patient: true,
        doctor: { user: true },
        triageResult: true,
        examination: true,
      },
    });
    if (!appointment) throw new NotFoundException(`Không tìm thấy cuộc hẹn ID: ${id}`);
    return appointment;
  }

  async findExamination(id: string) {
    return await this.examinationServ.findByAppointmentId(id);
  }

  async create(dto: CreateAppointmentDto) {
    const saved = await this.appointmentRepo.save(
      this.appointmentRepo.create({ ...dto, appointmentDate: new Date(dto.appointmentDate) }),
    );
    return this.findById(saved.id);
  }

  async update(id: string, dto: UpdateAppointmentDto) {
    const existing = await this.appointmentRepo.findOne({ where: { id } });
    if (!existing) throw new NotFoundException(`Không tìm thấy cuộc hẹn ID: ${id}`);
    if ([AppointmentStatus.COMPLETED, AppointmentStatus.CANCELLED].includes(existing.status)) {
      throw new BadRequestException('Không thể chỉnh sửa cuộc hẹn đã hoàn thành hoặc đã hủy');
    }
    await this.appointmentRepo.update(id, dto as any);
    return this.findById(id);
  }

  async updateStatus(id: string, dto: UpdateAppointmentStatusDto) {
    const existing = await this.appointmentRepo.findOne({ where: { id } });
    if (!existing) throw new NotFoundException(`Không tìm thấy cuộc hẹn ID: ${id}`);
    const allowed = VALID_TRANSITIONS[existing.status];
    if (!allowed.includes(dto.status)) {
      throw new BadRequestException(
        `Không thể chuyển trạng thái từ "${existing.status}" sang "${dto.status}"`,
      );
    }
    await this.appointmentRepo.update(id, { status: dto.status, notes: dto.notes ?? existing.notes });
    return this.findById(id);
  }

  async remove(id: string) {
    const existing = await this.appointmentRepo.findOne({ where: { id } });
    if (!existing) throw new NotFoundException(`Không tìm thấy cuộc hẹn ID: ${id}`);
    if (existing.status !== AppointmentStatus.PENDING) {
      throw new BadRequestException('Chỉ có thể xóa cuộc hẹn ở trạng thái PENDING');
    }
    await this.appointmentRepo.delete(id);
  }
}
