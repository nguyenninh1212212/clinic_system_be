import { PrescriptionStatus } from '../../core/enums/commom.enum';
import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { ILike, Repository } from 'typeorm';
import { PrescriptionItem } from './entities/prescription_item.entity';
import { Prescription } from '../prescriptions/entities/prescription.entity';
import {
  CreatePrescriptionItemDto,
  UpdatePrescriptionItemDto,
} from './dto/create-prescription_item.dto';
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

  async findByPrescriptionId(
    prescriptionId: string,
    query: { medicineId?: string; search?: string } = {},
  ) {
    return this.itemRepo.find({
      where: query.search
        ? [
            {
              prescriptionId,
              ...(query.medicineId && { medicineId: query.medicineId }),
              medicine: { name: ILike(`%${query.search}%`) },
            },
            {
              prescriptionId,
              ...(query.medicineId && { medicineId: query.medicineId }),
              medicine: { genericName: ILike(`%${query.search}%`) },
            },
          ]
        : {
            prescriptionId,
            ...(query.medicineId && { medicineId: query.medicineId }),
          },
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
    if (!item)
      throw new NotFoundException(`Không tìm thấy mục đơn thuốc ID: ${id}`);
    return item;
  }

  async create(dto: CreatePrescriptionItemDto) {
    return this.itemRepo.manager.transaction(async (manager) => {
      await this.lockDraft(manager, dto.prescriptionId);
      return manager
        .getRepository(PrescriptionItem)
        .save(manager.getRepository(PrescriptionItem).create(dto));
    });
  }
  private async lockDraft(
    manager: import('typeorm').EntityManager,
    id: string,
  ) {
    const prescription = await manager.getRepository(Prescription).findOne({
      where: { id },
      lock: { mode: 'pessimistic_write' },
    });
    if (!prescription || prescription.status !== PrescriptionStatus.DRAFT)
      throw new ConflictException('Chỉ sửa thuốc trên đơn nháp');
  }
  async update(id: string, dto: UpdatePrescriptionItemDto) {
    const existing = await this.findById(id);
    if (dto.prescriptionId && dto.prescriptionId !== existing.prescriptionId)
      throw new ConflictException('Không chuyển mục thuốc sang đơn khác');
    await this.itemRepo.manager.transaction(async (manager) => {
      await this.lockDraft(manager, existing.prescriptionId);
      await manager.getRepository(PrescriptionItem).update(id, dto);
    });
    return this.findById(id);
  }
  async remove(id: string) {
    const existing = await this.findById(id);
    await this.itemRepo.manager.transaction(async (manager) => {
      await this.lockDraft(manager, existing.prescriptionId);
      await manager.getRepository(PrescriptionItem).delete(id);
    });
  }
}
