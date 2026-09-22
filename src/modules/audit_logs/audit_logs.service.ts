import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { AuditLog } from './entities/audit_log.entity';
import { AuditLogQueryDto, CreateAuditLogDto } from './dto/create-audit_log.dto';

@Injectable()
export class AuditLogsService {
  constructor(
    @InjectRepository(AuditLog)
    private readonly auditRepo: Repository<AuditLog>,
  ) {}

  private baseQuery() {
    return this.auditRepo.createQueryBuilder('log');
  }

  async findAll(query: AuditLogQueryDto) {
    const { page = 1, limit = 20, userId, action, entityName, dateFrom, dateTo } = query;
    const qb = this.baseQuery();
    if (userId) qb.andWhere('log.userId = :userId', { userId });
    if (action) qb.andWhere('log.action = :action', { action });
    if (entityName) qb.andWhere('log.entityName = :entityName', { entityName });
    if (dateFrom) qb.andWhere('log.createdAt >= :dateFrom', { dateFrom: new Date(dateFrom) });
    if (dateTo) qb.andWhere('log.createdAt <= :dateTo', { dateTo: new Date(dateTo + 'T23:59:59Z') });
    const total = await qb.getCount();
    const data = await qb.orderBy('log.createdAt', 'DESC').skip((+page - 1) * +limit).take(+limit).getMany();
    return { data, pagination: { page: +page, limit: +limit, total, totalPages: Math.ceil(total / +limit) } };
  }

  async log(dto: CreateAuditLogDto): Promise<AuditLog> {
    return this.auditRepo.save(this.auditRepo.create(dto));
  }
}
