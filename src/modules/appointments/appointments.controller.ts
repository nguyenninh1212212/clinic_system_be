import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { ApiResponse } from 'src/core/base/api-response';
import { AccountType } from 'src/core/identity/account-type';
import { Roles } from 'src/core/decorators/roles.decorator';
import { UserRole, AppointmentStatus } from 'src/core/enums/commom.enum';
import { AnyAccountJwtGuard, JwtGuard } from 'src/core/guards/jwt.guard';
import { RolesGuard } from 'src/core/guards/roles.guard';
import { RABBITMQ_PATTERNS } from 'src/core/rabbitmq/rabbitmq.patterns';
import { RabbitMQService } from 'src/core/rabbitmq/rabbitmq.service';
import { AppointmentsService } from './appointments.service';
import { AppointmentChartQueryDto } from './dto/appointment-chart-query.dto';
import {
  AppointmentQueryDto,
  CreateAppointmentDto,
  UpdateAppointmentDto,
  UpdateAppointmentStatusDto,
} from './dto/create-appointment.dto';

@ApiTags('Appointments')
@ApiBearerAuth()
@UseGuards(AnyAccountJwtGuard)
@Controller('appointments')
export class AppointmentsController {
  constructor(
    private readonly appointments: AppointmentsService,
    private readonly rabbit: RabbitMQService,
  ) {}
  @Post()
  async create(@Body() dto: CreateAppointmentDto, @Req() req: Request) {
    await this.appointments.assertCanBook(dto, req.user!);
    this.rabbit.emit(RABBITMQ_PATTERNS.APPOINTMENT.CREATE, {
      appointmentDto: dto,
      actor: { id: req.user!.id, accountType: req.user!.accountType },
    });
    return { message: 'Appointment event submitted' };
  }
  @Get()
  list(@Req() req: Request, @Query() query: AppointmentQueryDto) {
    return req.user!.accountType === AccountType.PATIENT
      ? this.appointments.findMyBookings(req.user!, query)
      : this.appointments.findAll(query);
  }
  @Get('charts')
  @UseGuards(JwtGuard)
  async charts(@Query() query: AppointmentChartQueryDto) {
    return ApiResponse.ok(await this.appointments.getChartData(query));
  }
  @Get('my-bookings')
  async mine(@Req() req: Request, @Query() query: AppointmentQueryDto) {
    return ApiResponse.ok(
      await this.appointments.findMyBookings(req.user!, query),
    );
  }
  @Get(':id')
  async detail(@Req() req: Request, @Param('id', ParseUUIDPipe) id: string) {
    await this.appointments.assertCanRead(id, req.user!);
    return ApiResponse.ok(await this.appointments.findById(id));
  }
  @Get(':id/examination')
  async examination(
    @Req() req: Request,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    await this.appointments.assertCanRead(id, req.user!);
    return ApiResponse.ok(await this.appointments.findExamination(id));
  }
  @Patch(':id')
  @UseGuards(JwtGuard)
  async update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateAppointmentDto,
  ) {
    return ApiResponse.ok(await this.appointments.update(id, dto));
  }
  @Patch(':id/status')
  async status(
    @Req() req: Request,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateAppointmentStatusDto,
  ) {
    if (req.user!.accountType === AccountType.PATIENT) {
      if (dto.status !== AppointmentStatus.CANCELLED)
        throw new BadRequestException('Bệnh nhân chỉ được hủy lịch');
      return ApiResponse.ok(
        await this.appointments.cancelForPatient(id, req.user!),
      );
    }
    return ApiResponse.ok(await this.appointments.updateStatus(id, dto));
  }
  @Delete(':id')
  @UseGuards(JwtGuard, RolesGuard)
  @Roles(UserRole.SUPER_ADMIN)
  async remove(@Param('id', ParseUUIDPipe) id: string) {
    await this.appointments.remove(id);
    return ApiResponse.message('Xóa lịch hẹn thành công');
  }
}
