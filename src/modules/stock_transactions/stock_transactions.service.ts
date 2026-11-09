import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import {
  Between,
  ILike,
  LessThanOrEqual,
  MoreThanOrEqual,
  Repository,
} from 'typeorm';
import { StockTransaction } from './entities/stock_transaction.entity';
import {
  CreateStockTransactionDto,
  StockTransactionQueryDto,
} from './dto/create-stock_transaction.dto';
import { StockTransactionType } from 'src/core/enums/commom.enum';
import { ChartQueryDto } from 'src/core/dto/chart-query.dto';
import {
  fillDailyChart,
  resolveChartDateRange,
} from 'src/core/utils/chart.utils';

@Injectable()
export class StockTransactionsService {
  constructor(
    @InjectRepository(StockTransaction)
    private readonly txRepo: Repository<StockTransaction>,
  ) {}

  async getChartData(query: ChartQueryDto) {
    const { dateFrom, dateTo } = resolveChartDateRange(query);
    const baseQuery = this.txRepo
      .createQueryBuilder('transaction')
      .where(
        "DATE(transaction.transacted_at AT TIME ZONE 'Asia/Ho_Chi_Minh') >= CAST(:dateFrom AS date)",
        { dateFrom },
      )
      .andWhere(
        "DATE(transaction.transacted_at AT TIME ZONE 'Asia/Ho_Chi_Minh') <= CAST(:dateTo AS date)",
        { dateTo },
      );
    const [typeCounts, dailyCounts, total] = await Promise.all([
      baseQuery
        .clone()
        .select('transaction.transaction_type', 'type')
        .addSelect('COUNT(*)', 'count')
        .addSelect('COALESCE(SUM(transaction.quantity), 0)', 'quantity')
        .groupBy('transaction.transaction_type')
        .getRawMany<{
          type: StockTransactionType;
          count: string;
          quantity: string;
        }>(),
      baseQuery
        .clone()
        .select(
          "TO_CHAR(DATE(transaction.transacted_at AT TIME ZONE 'Asia/Ho_Chi_Minh'), 'YYYY-MM-DD')",
          'date',
        )
        .addSelect('COUNT(*)', 'count')
        .addSelect('COALESCE(SUM(transaction.quantity), 0)', 'quantity')
        .groupBy('date')
        .orderBy('date', 'ASC')
        .getRawMany<{ date: string; count: string; quantity: string }>(),
      baseQuery.clone().getCount(),
    ]);
    const typeMap = new Map(typeCounts.map((row) => [row.type, row]));
    const dailyMap = new Map(
      dailyCounts.map((row) => [row.date, Number(row.count)]),
    );
    const quantityMap = new Map(
      dailyCounts.map((row) => [row.date, Number(row.quantity)]),
    );

    return {
      period: { dateFrom, dateTo },
      totalTransactions: total,
      byType: Object.values(StockTransactionType).map((type) => ({
        type,
        count: Number(typeMap.get(type)?.count ?? 0),
        quantity: Number(typeMap.get(type)?.quantity ?? 0),
      })),
      byDate: fillDailyChart(dateFrom, dateTo, dailyMap).map((item) => ({
        ...item,
        quantity: quantityMap.get(item.date) ?? 0,
      })),
    };
  }

  async findAll(query: StockTransactionQueryDto) {
    const {
      page = 1,
      limit = 10,
      inventoryId,
      transactionType,
      referenceId,
      quantity,
      note,
      dateFrom,
      dateTo,
    } = query;

    const where: Record<string, any> = {};
    if (inventoryId) where.inventoryId = inventoryId;
    if (transactionType) where.transactionType = transactionType;
    if (referenceId) where.referenceId = referenceId;
    if (quantity !== undefined) where.quantity = quantity;
    if (note) where.note = ILike(`%${note}%`);
    if (dateFrom && dateTo) {
      where.transactedAt = Between(
        new Date(dateFrom),
        new Date(dateTo + 'T23:59:59Z'),
      );
    } else if (dateFrom) {
      where.transactedAt = MoreThanOrEqual(new Date(dateFrom));
    } else if (dateTo) {
      where.transactedAt = LessThanOrEqual(new Date(dateTo + 'T23:59:59Z'));
    }

    const [data, total] = await this.txRepo.findAndCount({
      where,
      select: {
        id: true,
        inventoryId: true,
        transactionType: true,
        quantity: true,
        quantityBefore: true,
        quantityAfter: true,
        referenceId: true,
        note: true,
        transactedAt: true,
        inventory: {
          id: true,
          medicineId: true,
          batchNumber: true,
          medicine: { id: true, name: true, unit: true },
        },
      },
      relations: { inventory: { medicine: true } },
      order: { transactedAt: 'DESC' },
      skip: (+page - 1) * +limit,
      take: +limit,
    });

    return {
      data,
      pagination: {
        page: +page,
        limit: +limit,
        total,
        totalPages: Math.ceil(total / +limit),
      },
    };
  }

  async findById(id: number) {
    const tx = await this.txRepo.findOne({
      where: { id },
      relations: { inventory: { medicine: true } },
    });
    if (!tx) throw new NotFoundException(`Không tìm thấy giao dịch ID: ${id}`);
    return tx;
  }

  async create(dto: CreateStockTransactionDto) {
    const saved = await this.txRepo.save(
      this.txRepo.create({ ...dto, transactedAt: new Date() }),
    );
    return this.findById(saved.id);
  }

  async remove(id: number) {
    const existing = await this.txRepo.findOne({ where: { id } });
    if (!existing)
      throw new NotFoundException(`Không tìm thấy giao dịch ID: ${id}`);
    await this.txRepo.delete(id);
  }
}
