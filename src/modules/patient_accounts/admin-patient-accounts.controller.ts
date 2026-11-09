import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
  UsePipes,
  ValidationPipe,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { ApiResponse } from '../../core/base/api-response';
import { Roles } from '../../core/decorators/roles.decorator';
import { UserRole } from '../../core/enums/commom.enum';
import { JwtGuard } from '../../core/guards/jwt.guard';
import { RolesGuard } from '../../core/guards/roles.guard';
import { AdminPatientAccountsService } from './admin-patient-accounts.service';
import {
  AdminPatientAccountQueryDto,
  AdminUpdatePatientAccountDto,
} from './dto/admin-patient-account.dto';

@ApiTags('Patient Account Administration')
@ApiBearerAuth()
@Controller('patient-accounts')
@UseGuards(JwtGuard, RolesGuard)
@Roles(UserRole.ADMIN, UserRole.SUPER_ADMIN)
@UsePipes(
  new ValidationPipe({
    transform: true,
    whitelist: true,
    forbidNonWhitelisted: true,
  }),
)
export class AdminPatientAccountsController {
  constructor(private readonly accounts: AdminPatientAccountsService) {}
  @Get()
  async list(@Query() query: AdminPatientAccountQueryDto) {
    return ApiResponse.paginated(await this.accounts.list(query));
  }
  @Get(':id')
  async detail(@Param('id', ParseUUIDPipe) id: string) {
    return ApiResponse.ok(await this.accounts.detail(id));
  }
  @Patch(':id')
  async update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AdminUpdatePatientAccountDto,
    @Req() req: Request,
  ) {
    return ApiResponse.ok(await this.accounts.update(id, dto, req.user!.id));
  }
  @Post(':id/revoke-sessions')
  @HttpCode(200)
  async revoke(@Param('id', ParseUUIDPipe) id: string, @Req() req: Request) {
    return ApiResponse.ok(await this.accounts.revokeSessions(id, req.user!.id));
  }
}
