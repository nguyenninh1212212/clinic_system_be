import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { TriageResult } from './entities/triage_result.entity';
import { CreateTriageResultDto, UpdateTriageResultDto } from './dto/create-triage_result.dto';

@Injectable()
export class TriageResultsService {
  constructor(
    @InjectRepository(TriageResult)
    private readonly triageRepo: Repository<TriageResult>,
  ) {}

  private baseQuery() {
    return this.triageRepo
      .createQueryBuilder('triage')
      .leftJoinAndSelect('triage.appointment', 'appointment')
      .leftJoinAndSelect('appointment.patient', 'patient');
  }

  async findAll(page = 1, limit = 10) {
    const qb = this.baseQuery();
    const total = await qb.getCount();
    const data = await qb.orderBy('triage.triagedAt', 'DESC').skip((+page - 1) * +limit).take(+limit).getMany();
    return { data, pagination: { page: +page, limit: +limit, total, totalPages: Math.ceil(total / +limit) } };
  }

  async findById(id: string) {
    const triage = await this.baseQuery().where('triage.id = :id', { id }).getOne();
    if (!triage) throw new NotFoundException(`Không tìm thấy kết quả phân loại ID: ${id}`);
    return triage;
  }

  async findByAppointmentId(appointmentId: string) {
    return this.baseQuery().where('triage.appointmentId = :appointmentId', { appointmentId }).getOne();
  }

  async create(dto: CreateTriageResultDto) {
    const existing = await this.triageRepo.findOne({ where: { appointmentId: dto.appointmentId } });
    if (existing) {
      // Update nếu đã có
      await this.triageRepo.update(existing.id, { ...dto, triagedAt: new Date() } as any);
      return this.findById(existing.id);
    }
    const saved = await this.triageRepo.save(
      this.triageRepo.create({ ...dto, triagedAt: new Date() }),
    );
    return this.findById(saved.id);
  }

  async update(id: string, dto: UpdateTriageResultDto) {
    const existing = await this.triageRepo.findOne({ where: { id } });
    if (!existing) throw new NotFoundException(`Không tìm thấy kết quả phân loại ID: ${id}`);
    await this.triageRepo.update(id, dto as any);
    return this.findById(id);
  }

  async remove(id: string) {
    const existing = await this.triageRepo.findOne({ where: { id } });
    if (!existing) throw new NotFoundException(`Không tìm thấy kết quả phân loại ID: ${id}`);
    await this.triageRepo.delete(id);
  }
}
