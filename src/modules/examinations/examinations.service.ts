import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Examination } from './entities/examination.entity';
import { CreateExaminationDto, UpdateExaminationDto } from './dto/create-examination.dto';

@Injectable()
export class ExaminationsService {
  constructor(
    @InjectRepository(Examination)
    private readonly examinationRepo: Repository<Examination>,
  ) {}

  private baseQuery() {
    return this.examinationRepo
      .createQueryBuilder('examination')
      .leftJoinAndSelect('examination.appointment', 'appointment')
      .leftJoinAndSelect('appointment.patient', 'patient')
      .leftJoinAndSelect('examination.doctor', 'doctor')
      .leftJoinAndSelect('doctor.user', 'doctorUser')
      .leftJoinAndSelect('examination.prescription', 'prescription');
  }

  async findAll(page = 1, limit = 10, doctorId?: string) {
    const qb = this.baseQuery();
    if (doctorId) qb.andWhere('examination.doctorId = :doctorId', { doctorId });
    const total = await qb.getCount();
    const data = await qb.orderBy('examination.examinedAt', 'DESC').skip((+page - 1) * +limit).take(+limit).getMany();
    return { data, pagination: { page: +page, limit: +limit, total, totalPages: Math.ceil(total / +limit) } };
  }

  async findById(id: string) {
    const exam = await this.baseQuery().where('examination.id = :id', { id }).getOne();
    if (!exam) throw new NotFoundException(`Không tìm thấy phiếu khám ID: ${id}`);
    return exam;
  }

  async findByAppointmentId(appointmentId: string) {
    return this.baseQuery().where('examination.appointmentId = :appointmentId', { appointmentId }).getOne();
  }

  async create(dto: CreateExaminationDto) {
    const existing = await this.examinationRepo.findOne({ where: { appointmentId: dto.appointmentId } });
    if (existing) throw new ConflictException('Cuộc hẹn này đã có phiếu khám');
    const saved = await this.examinationRepo.save(
      this.examinationRepo.create({ ...dto, examinedAt: dto.examinedAt ? new Date(dto.examinedAt) : new Date() }),
    );
    return this.findById(saved.id);
  }

  async update(id: string, dto: UpdateExaminationDto) {
    const existing = await this.examinationRepo.findOne({ where: { id } });
    if (!existing) throw new NotFoundException(`Không tìm thấy phiếu khám ID: ${id}`);
    await this.examinationRepo.update(id, dto as any);
    return this.findById(id);
  }

  async remove(id: string) {
    const existing = await this.examinationRepo.findOne({ where: { id } });
    if (!existing) throw new NotFoundException(`Không tìm thấy phiếu khám ID: ${id}`);
    await this.examinationRepo.delete(id);
  }
}
