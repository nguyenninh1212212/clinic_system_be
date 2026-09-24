import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Prescription } from './entities/prescription.entity';
import { CreatePrescriptionDto, UpdatePrescriptionDto } from './dto/create-prescription.dto';
import { PrescriptionItemsService } from '../prescription_items/prescription_items.service';

@Injectable()
export class PrescriptionsService {
  constructor(
    @InjectRepository(Prescription)
    private readonly prescriptionRepo: Repository<Prescription>,
    private readonly prescriptionItemServ: PrescriptionItemsService,
  ) { }

  private baseQuery() {
    return this.prescriptionRepo
      .createQueryBuilder('prescription')
      .leftJoinAndSelect('prescription.examination', 'examination')
      .leftJoinAndSelect('examination.appointment', 'appointment')
      .leftJoinAndSelect('appointment.patient', 'patient')
      .leftJoinAndSelect('prescription.items', 'items')
      .leftJoinAndSelect('items.medicine', 'medicine');
  }

  async findAll(page = 1, limit = 10) {
    const total = await this.prescriptionRepo.count();
    const data = await this.baseQuery()
      .orderBy('prescription.issuedAt', 'DESC')
      .skip((+page - 1) * +limit).take(+limit).getMany();
    return { data, pagination: { page: +page, limit: +limit, total, totalPages: Math.ceil(total / +limit) } };
  }

  async findItem(id:string) {
    const data = await this.prescriptionItemServ.findByPrescriptionId(id);
    return data
  }

  async findById(id: string) {
    const prescription = await this.baseQuery().where('prescription.id = :id', { id }).getOne();
    if (!prescription) throw new NotFoundException(`Không tìm thấy đơn thuốc ID: ${id}`);
    return prescription;
  }

  async findByExaminationId(examinationId: string) {
    return this.baseQuery().where('prescription.examinationId = :examinationId', { examinationId }).getOne();
  }

  async create(dto: CreatePrescriptionDto) {
    const saved = await this.prescriptionRepo.save(
      this.prescriptionRepo.create({
        ...dto,
        issuedAt: dto.issuedAt ? new Date(dto.issuedAt) : new Date(),
        validUntil: dto.validUntil ? new Date(dto.validUntil) : undefined,
      }),
    );
    return this.findById(saved.id);
  }

  async update(id: string, dto: UpdatePrescriptionDto) {
    const existing = await this.prescriptionRepo.findOne({ where: { id } });
    if (!existing) throw new NotFoundException(`Không tìm thấy đơn thuốc ID: ${id}`);
    await this.prescriptionRepo.update(id, dto as any);
    return this.findById(id);
  }

  async remove(id: string) {
    const existing = await this.prescriptionRepo.findOne({ where: { id } });
    if (!existing) throw new NotFoundException(`Không tìm thấy đơn thuốc ID: ${id}`);
    await this.prescriptionRepo.delete(id);
  }
}
