import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Between, LessThanOrEqual, MoreThanOrEqual, Repository } from 'typeorm';
import { Inventory } from './entities/inventory.entity';
import { CreateInventoryDto, InventoryQueryDto, UpdateInventoryDto } from './dto/create-inventory.dto';

@Injectable()
export class InventoryService {
  constructor(
    @InjectRepository(Inventory)
    private readonly inventoryRepo: Repository<Inventory>,
  ) {}

  async findAll(query: InventoryQueryDto) {
    const { page = 1, limit = 10, medicineId, expiringSoon, lowStock } = query;

    // lowStock cần so sánh cross-column (inventory.quantity <= medicine.minStockLevel) -> dùng QB
    if (lowStock) {
      const qb = this.inventoryRepo
        .createQueryBuilder('inventory')
        .leftJoinAndSelect('inventory.medicine', 'medicine')
        .andWhere('inventory.quantity <= medicine.minStockLevel');
      if (medicineId) qb.andWhere('inventory.medicineId = :medicineId', { medicineId });
      const total = await qb.getCount();
      const data = await qb.orderBy('inventory.expiryDate', 'ASC').skip((+page - 1) * +limit).take(+limit).getMany();
      return { data, pagination: { page: +page, limit: +limit, total, totalPages: Math.ceil(total / +limit) } };
    }

    const where: Record<string, any> = {};
    if (medicineId) where.medicineId = medicineId;
    if (expiringSoon) {
      const now = new Date();
      const future = new Date();
      future.setDate(future.getDate() + 30);
      where.expiryDate = Between(now, future);
    }

    const [data, total] = await this.inventoryRepo.findAndCount({
      where,
      relations: { medicine: true },
      order: { expiryDate: 'ASC' },
      skip: (+page - 1) * +limit,
      take: +limit,
    });

    return { data, pagination: { page: +page, limit: +limit, total, totalPages: Math.ceil(total / +limit) } };
  }

  async findById(id: string) {
    const inventory = await this.inventoryRepo.findOne({
      where: { id },
      relations: { medicine: true, transactions: true },
    });
    if (!inventory) throw new NotFoundException(`Không tìm thấy lô hàng ID: ${id}`);
    return inventory;
  }

  async create(dto: CreateInventoryDto) {
    const saved = await this.inventoryRepo.save(
      this.inventoryRepo.create({ ...dto, expiryDate: dto.expiryDate ? new Date(dto.expiryDate) : undefined }),
    );
    return this.findById(saved.id);
  }

  async update(id: string, dto: UpdateInventoryDto) {
    const existing = await this.inventoryRepo.findOne({ where: { id } });
    if (!existing) throw new NotFoundException(`Không tìm thấy lô hàng ID: ${id}`);
    await this.inventoryRepo.update(id, dto as any);
    return this.findById(id);
  }

  async adjustStock(id: string, delta: number) {
    const existing = await this.inventoryRepo.findOne({ where: { id } });
    if (!existing) throw new NotFoundException(`Không tìm thấy lô hàng ID: ${id}`);
    const newQty = existing.quantity + delta;
    if (newQty < 0) throw new BadRequestException(`Tồn kho không đủ. Hiện có: ${existing.quantity}`);
    await this.inventoryRepo.update(id, { quantity: newQty });
    return this.findById(id);
  }

  async remove(id: string) {
    const existing = await this.inventoryRepo.findOne({ where: { id }, relations: { transactions: true } });
    if (!existing) throw new NotFoundException(`Không tìm thấy lô hàng ID: ${id}`);
    if (existing.transactions?.length) {
      throw new BadRequestException(`Không thể xóa lô hàng đã có ${existing.transactions.length} giao dịch`);
    }
    await this.inventoryRepo.delete(id);
  }
}
