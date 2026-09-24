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

  async findAll(page = 1, limit = 10, doctorId?: string) {
    const [data, total] = await this.examinationRepo.findAndCount({
      where: doctorId ? { doctorId } : {},
      relations: {
        appointment: { patient: true },
        doctor: { user: true },
        prescription: true,
      },
      order: { examinedAt: 'DESC' },
      skip: (+page - 1) * +limit,
      take: +limit,
    });

    return { data, pagination: { page: +page, limit: +limit, total, totalPages: Math.ceil(total / +limit) } };
  }

  async findById(id: string) {
    const exam = await this.examinationRepo.findOne({
      where: { id },
      relations: {
        appointment: { patient: true },
        doctor: { user: true },
        prescription: true,
      },
    });
    if (!exam) throw new NotFoundException(`Không tìm thấy phiếu khám ID: ${id}`);
    return exam;
  }

  async findByAppointmentId(appointmentId: string) {
    return this.examinationRepo.findOne({
      where: { appointmentId },
      relations: {
        appointment: { patient: true },
        doctor: { user: true },
        prescription: true,
      },
    });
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
