import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { PrescriptionItem } from './entities/prescription_item.entity';
import { CreatePrescriptionItemDto, UpdatePrescriptionItemDto } from './dto/create-prescription_item.dto';

@Injectable()
export class PrescriptionItemsService {
  constructor(
    @InjectRepository(PrescriptionItem)
    private readonly itemRepo: Repository<PrescriptionItem>,
  ) {}

  async findByPrescriptionId(prescriptionId: string) {
    return this.itemRepo.find({
      where: { prescriptionId },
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
    return this.findById(saved.id);
  }

  async update(id: string, dto: UpdatePrescriptionItemDto) {
    const existing = await this.itemRepo.findOne({ where: { id } });
    if (!existing) throw new NotFoundException(`Không tìm thấy mục đơn thuốc ID: ${id}`);
    await this.itemRepo.update(id, dto as any);
    return this.findById(id);
  }

  async remove(id: string) {
    const existing = await this.itemRepo.findOne({ where: { id } });
    if (!existing) throw new NotFoundException(`Không tìm thấy mục đơn thuốc ID: ${id}`);
    await this.itemRepo.delete(id);
  }
}
