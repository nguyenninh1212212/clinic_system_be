import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { ILike, Repository } from 'typeorm';
import { PrescriptionItem } from './entities/prescription_item.entity';
import { Prescription } from '../prescriptions/entities/prescription.entity';
import { CreatePrescriptionItemDto, UpdatePrescriptionItemDto } from './dto/create-prescription_item.dto';
import { NotificationGatewayService } from '../../gateway/notifications/notifications.service';

@Injectable()
export class PrescriptionItemsService {
  constructor(
    @InjectRepository(PrescriptionItem)
    private readonly itemRepo: Repository<PrescriptionItem>,
    @InjectRepository(Prescription)
    private readonly prescriptionRepo: Repository<Prescription>,
    private readonly notificationGateway: NotificationGatewayService,
  ) {}

  async findByPrescriptionId(prescriptionId: string, query: { medicineId?: string; search?: string } = {}) {
    return this.itemRepo.find({
      where: query.search
        ? [
            { prescriptionId, ...(query.medicineId && { medicineId: query.medicineId }), medicine: { name: ILike(`%${query.search}%`) } },
            { prescriptionId, ...(query.medicineId && { medicineId: query.medicineId }), medicine: { genericName: ILike(`%${query.search}%`) } },
          ]
        : { prescriptionId, ...(query.medicineId && { medicineId: query.medicineId }) },
      select: {
        id: true,
        prescriptionId: true,
        medicineId: true,
        quantity: true,
        dosage: true,
        frequency: true,
        duration: true,
        note: true,
        medicine: { id: true, name: true, genericName: true, unit: true },
      },
      relations: { medicine: true, prescription: true },
      order: { medicine: { name: 'ASC' } },
    });
  }

  async findById(id: string) {
    const item = await this.itemRepo.findOne({
      where: { id },
      relations: { medicine: true, prescription: true },
    });
    if (!item) throw new NotFoundException(`Không tìm thấy mục đơn thuốc ID: ${id}`);
    return item;
  }

  async create(dto: CreatePrescriptionItemDto) {
    const saved = await this.itemRepo.save(this.itemRepo.create(dto));
    const item = await this.findById(saved.id);
    await this.notifyPharmacy('ITEM_ADDED', item.prescriptionId);
    return item;
  }

  async update(id: string, dto: UpdatePrescriptionItemDto) {
    const existing = await this.itemRepo.findOne({ where: { id } });
    if (!existing) throw new NotFoundException(`Không tìm thấy mục đơn thuốc ID: ${id}`);
    await this.itemRepo.update(id, dto as any);
    const item = await this.findById(id);
    await this.notifyPharmacy('ITEM_UPDATED', item.prescriptionId);
    return item;
  }

  async remove(id: string) {
    const existing = await this.itemRepo.findOne({ where: { id } });
    if (!existing) throw new NotFoundException(`Không tìm thấy mục đơn thuốc ID: ${id}`);
    await this.itemRepo.delete(id);
    await this.notifyPharmacy('ITEM_REMOVED', existing.prescriptionId);
  }

  private async notifyPharmacy(action: string, prescriptionId: string) {
    const prescription = await this.prescriptionRepo.findOne({
      where: { id: prescriptionId },
      relations: {
        examination: { appointment: { patient: true } },
        items: { medicine: true },
      },
    });

    return this.notificationGateway.sendToRoom('pharmacy', 'prescription.updated', {
      action,
      prescriptionId,
      prescription,
      message: 'Đơn thuốc vừa được cập nhật',
    });
  }
}
