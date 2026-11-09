import { Body, Controller, Get, Post, Query, UseGuards } from '@nestjs/common';
import { AuditLogsService } from './audit_logs.service';
import {
  AuditLogQueryDto,
  CreateAuditLogDto,
} from './dto/create-audit_log.dto';
import { JwtGuard } from 'src/core/guards/jwt.guard';
import { RolesGuard } from 'src/core/guards/roles.guard';
import { Roles } from 'src/core/decorators/roles.decorator';
import { UserRole } from 'src/core/enums/commom.enum';

@UseGuards(JwtGuard, RolesGuard)
@Roles(UserRole.SUPER_ADMIN)
@Controller('audit-logs')
export class AuditLogsController {
  constructor(private readonly auditLogsService: AuditLogsService) {}

  @Post()
  create(@Body() createAuditLogDto: CreateAuditLogDto) {
    return this.auditLogsService.log(createAuditLogDto);
  }

  @Get()
  findAll(@Query() query: AuditLogQueryDto) {
    return this.auditLogsService.findAll(query);
  }
}
