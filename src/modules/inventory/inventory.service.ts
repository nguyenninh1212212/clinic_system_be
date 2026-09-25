import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import {
  Between,
  FindOptionsWhere,
  LessThanOrEqual,
  MoreThanOrEqual,
  Repository,
} from 'typeorm';
import { Inventory } from './entities/inventory.entity';
import {
  CreateInventoryDto,
  InventoryQueryDto,
  UpdateInventoryDto,
} from './dto/create-inventory.dto';

@Injectable()
export class InventoryService {
  constructor(
    @InjectRepository(Inventory)
    private readonly inventoryRepo: Repository<Inventory>,
  ) {}

  async findAll(query: InventoryQueryDto) {
    const { page = 1, limit = 10, medicineId, expiringSoon, lowStock } = query;

    const pageNumber = Number(page);
    const limitNumber = Number(limit);

    const where: FindOptionsWhere<Inventory> = {};

    if (medicineId) {
      where.medicineId = medicineId;
    }

    if (expiringSoon) {
      const now = new Date();

      const future = new Date();
      future.setDate(future.getDate() + 30);

      where.expiryDate = Between(now, future);
    }

    const [data, total] = await this.inventoryRepo.findAndCount({
      where,
      select: {
        id: true,
        batchNumber: true,
        expiryDate: true,
        quantity: true,
        unitCost: true,
        medicineId: true,
        medicine: {
          name: true,
          genericName: true,
          unit: true,
          minStockLevel: true,
          registrationNumber: true,
          manufacturer: true,
        },
      },
      relations: {
        medicine: true,
      },
      order: {
        expiryDate: 'ASC',
      },
      skip: (pageNumber - 1) * limitNumber,
      take: limitNumber,
    });

    return {
      data,
      pagination: {
        page: pageNumber,
        limit: limitNumber,
        total,
        totalPages: Math.ceil(total / limitNumber),
      },
    };
  }

  async findById(id: string) {
    const inventory = await this.inventoryRepo.findOne({
      where: { id },
      relations: { medicine: true, transactions: true },
    });
    if (!inventory)
      throw new NotFoundException(`Không tìm thấy lô hàng ID: ${id}`);
    return inventory;
  }

  async create(dto: CreateInventoryDto) {
    const saved = await this.inventoryRepo.save(
      this.inventoryRepo.create({
        ...dto,
        expiryDate: dto.expiryDate ? new Date(dto.expiryDate) : undefined,
      }),
    );
    return this.findById(saved.id);
  }

  async update(id: string, dto: UpdateInventoryDto) {
    const existing = await this.inventoryRepo.findOne({ where: { id } });
    if (!existing)
      throw new NotFoundException(`Không tìm thấy lô hàng ID: ${id}`);
    await this.inventoryRepo.update(id, dto as any);
    return this.findById(id);
  }

  async adjustStock(id: string, delta: number) {
    const existing = await this.inventoryRepo.findOne({ where: { id } });
    if (!existing)
      throw new NotFoundException(`Không tìm thấy lô hàng ID: ${id}`);
    const newQty = existing.quantity + delta;
    if (newQty < 0)
      throw new BadRequestException(
        `Tồn kho không đủ. Hiện có: ${existing.quantity}`,
      );
    await this.inventoryRepo.update(id, { quantity: newQty });
    return this.findById(id);
  }

  async remove(id: string) {
    const existing = await this.inventoryRepo.findOne({
      where: { id },
      relations: { transactions: true },
    });
    if (!existing)
      throw new NotFoundException(`Không tìm thấy lô hàng ID: ${id}`);
    if (existing.transactions?.length) {
      throw new BadRequestException(
        `Không thể xóa lô hàng đã có ${existing.transactions.length} giao dịch`,
      );
    }
    await this.inventoryRepo.delete(id);
  }
}
