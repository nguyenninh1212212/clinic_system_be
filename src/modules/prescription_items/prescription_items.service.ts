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

  private baseQuery() {
    return this.itemRepo
      .createQueryBuilder('item')
      .leftJoinAndSelect('item.medicine', 'medicine')
      .leftJoinAndSelect('item.prescription', 'prescription');
  }

  async findByPrescriptionId(prescriptionId: string) {
    return this.baseQuery()
      .where('item.prescriptionId = :prescriptionId', { prescriptionId })
      .orderBy('medicine.name', 'ASC')
      .getMany();
  }

  async findById(id: string) {
    const item = await this.baseQuery().where('item.id = :id', { id }).getOne();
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
