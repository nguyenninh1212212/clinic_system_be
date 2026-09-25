import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Prescription } from './entities/prescription.entity';
import { CreatePrescriptionDto, UpdatePrescriptionDto } from './dto/create-prescription.dto';
import { PrescriptionItemsService } from '../prescription_items/prescription_items.service';
import { NotificationGatewayService } from '../../gateway/notifications/notifications.service';

@Injectable()
export class PrescriptionsService {
  constructor(
    @InjectRepository(Prescription)
    private readonly prescriptionRepo: Repository<Prescription>,
    private readonly prescriptionItemServ: PrescriptionItemsService,
    private readonly notificationGateway: NotificationGatewayService,
  ) { }

  async findAll(page = 1, limit = 10) {
    const [data, total] = await this.prescriptionRepo.findAndCount({
      relations: {
        examination: { appointment: { patient: true } },
        items: { medicine: true },
      },
      order: { issuedAt: 'DESC' },
      skip: (+page - 1) * +limit,
      take: +limit,
    });

    return { data, pagination: { page: +page, limit: +limit, total, totalPages: Math.ceil(total / +limit) } };
  }

  async findItem(id:string) {
    const data = await this.prescriptionItemServ.findByPrescriptionId(id);
    return data
  }

  async findById(id: string) {
    const prescription = await this.prescriptionRepo.findOne({
      where: { id },
      relations: {
        examination: { appointment: { patient: true } },
        items: { medicine: true },
      },
    });
    if (!prescription) throw new NotFoundException(`Không tìm thấy đơn thuốc ID: ${id}`);
    return prescription;
  }

  async findByExaminationId(examinationId: string) {
    return this.prescriptionRepo.findOne({
      where: { examinationId },
      relations: {
        examination: { appointment: { patient: true } },
        items: { medicine: true },
      },
    });
  }

  async create(dto: CreatePrescriptionDto) {
    const saved = await this.prescriptionRepo.save(
      this.prescriptionRepo.create({
        ...dto,
        issuedAt: dto.issuedAt ? new Date(dto.issuedAt) : new Date(),
        validUntil: dto.validUntil ? new Date(dto.validUntil) : undefined,
      }),
    );
    const prescription = await this.findById(saved.id);
    await this.notificationGateway.sendToRoom('pharmacy', 'prescription.created', {
      action: 'CREATED',
      prescription,
      message: 'Bác sĩ vừa tạo đơn thuốc mới',
    });
    return prescription;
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
