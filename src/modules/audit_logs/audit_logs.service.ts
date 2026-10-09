import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Between, LessThanOrEqual, MoreThanOrEqual, Repository } from 'typeorm';
import { AuditLog } from './entities/audit_log.entity';
import { AuditLogQueryDto, CreateAuditLogDto } from './dto/create-audit_log.dto';

@Injectable()
export class AuditLogsService {
  constructor(
    @InjectRepository(AuditLog)
    private readonly auditRepo: Repository<AuditLog>,
  ) {}

  async findAll(query: AuditLogQueryDto) {
    const { page = 1, limit = 20, userId, action, entityName, entityId, dateFrom, dateTo } = query;

    const where: Record<string, any> = {};
    if (userId) where.userId = userId;
    if (action) where.action = action;
    if (entityName) where.entityName = entityName;
    if (entityId) where.entityId = entityId;
    if (dateFrom && dateTo) {
      where.createdAt = Between(new Date(dateFrom), new Date(dateTo + 'T23:59:59Z'));
    } else if (dateFrom) {
      where.createdAt = MoreThanOrEqual(new Date(dateFrom));
    } else if (dateTo) {
      where.createdAt = LessThanOrEqual(new Date(dateTo + 'T23:59:59Z'));
    }

    const [data, total] = await this.auditRepo.findAndCount({
      where,
      select: {
        id: true,
        action: true,
        entityName: true,
        oldValue: true,
        newValue: true,
        ipAddress: true,
        userAgent: true,
        createdAt: true,
      },
      order: { createdAt: 'DESC' },
      skip: (+page - 1) * +limit,
      take: +limit,
    });

    return { data, pagination: { page: +page, limit: +limit, total, totalPages: Math.ceil(total / +limit) } };
  }

  async log(dto: CreateAuditLogDto): Promise<AuditLog> {
    return this.auditRepo.save(this.auditRepo.create(dto));
  }
}
