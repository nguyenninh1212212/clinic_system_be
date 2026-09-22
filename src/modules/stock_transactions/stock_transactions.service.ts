import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { StockTransaction } from './entities/stock_transaction.entity';
import { CreateStockTransactionDto, StockTransactionQueryDto } from './dto/create-stock_transaction.dto';

@Injectable()
export class StockTransactionsService {
  constructor(
    @InjectRepository(StockTransaction)
    private readonly txRepo: Repository<StockTransaction>,
  ) {}

  private baseQuery() {
    return this.txRepo
      .createQueryBuilder('tx')
      .leftJoinAndSelect('tx.inventory', 'inventory')
      .leftJoinAndSelect('inventory.medicine', 'medicine');
  }

  async findAll(query: StockTransactionQueryDto) {
    const { page = 1, limit = 10, inventoryId, transactionType, dateFrom, dateTo } = query;
    const qb = this.baseQuery();
    if (inventoryId) qb.andWhere('tx.inventoryId = :inventoryId', { inventoryId });
    if (transactionType) qb.andWhere('tx.transactionType = :transactionType', { transactionType });
    if (dateFrom) qb.andWhere('tx.transactedAt >= :dateFrom', { dateFrom: new Date(dateFrom) });
    if (dateTo) qb.andWhere('tx.transactedAt <= :dateTo', { dateTo: new Date(dateTo + 'T23:59:59Z') });
    const total = await qb.getCount();
    const data = await qb.orderBy('tx.transactedAt', 'DESC').skip((+page - 1) * +limit).take(+limit).getMany();
    return { data, pagination: { page: +page, limit: +limit, total, totalPages: Math.ceil(total / +limit) } };
  }

  async findById(id: string) {
    const tx = await this.baseQuery().where('tx.id = :id', { id }).getOne();
    if (!tx) throw new NotFoundException(`Không tìm thấy giao dịch ID: ${id}`);
    return tx;
  }

  async create(dto: CreateStockTransactionDto) {
    const saved = await this.txRepo.save(
      this.txRepo.create({ ...dto, transactedAt: new Date() }),
    );
    return this.findById(saved.id);
  }

  async remove(id: string) {
    const existing = await this.txRepo.findOne({ where: { id } });
    if (!existing) throw new NotFoundException(`Không tìm thấy giao dịch ID: ${id}`);
    await this.txRepo.delete(id);
  }
}
