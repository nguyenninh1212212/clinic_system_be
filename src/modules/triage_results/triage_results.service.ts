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
  ) { }

  async findAll(page = 1, limit = 10) {
    const [data, total] = await this.triageRepo.findAndCount({
      select: {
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
        appointment: {
          id: true,
          patient: { id: true, patientCode: true, fullName: true },
        },
      },
      relations: { appointment: { patient: true } },
      order: { triagedAt: 'DESC' },
      skip: (+page - 1) * +limit,
      take: +limit,
    });

    return { data, pagination: { page: +page, limit: +limit, total, totalPages: Math.ceil(total / +limit) } };
  }

  async findById(id: number) {
    const triage = await this.triageRepo.findOne({
      where: { id },
      relations: { appointment: { patient: true } },
    });
    if (!triage) throw new NotFoundException(`Không tìm thấy kết quả phân loại ID: ${id}`);
    return triage;
  }

  async findByAppointmentId(appointmentId: string) {
    return this.triageRepo.findOne({
      where: { appointmentId },
      relations: { appointment: { patient: true } },
    });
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

  async update(id: number, dto: UpdateTriageResultDto) {
    const existing = await this.triageRepo.findOne({ where: { id } });
    if (!existing) throw new NotFoundException(`Không tìm thấy kết quả phân loại ID: ${id}`);
    await this.triageRepo.update(id, dto as any);
    return this.findById(id);
  }

  async remove(id: number) {
    const existing = await this.triageRepo.findOne({ where: { id } });
    if (!existing) throw new NotFoundException(`Không tìm thấy kết quả phân loại ID: ${id}`);
    await this.triageRepo.delete(id);
  }
}
