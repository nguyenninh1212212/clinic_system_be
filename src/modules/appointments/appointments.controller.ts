import {
  Controller,
  Get,
  Post,
  Body,
  Patch,
  Param,
  Delete,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiParam,
  ApiTags,
} from '@nestjs/swagger';
import { AppointmentsService } from './appointments.service';
import {
  AppointmentQueryDto,
  CreateAppointmentDto,
  UpdateAppointmentDto,
  UpdateAppointmentStatusDto,
} from './dto/create-appointment.dto';
import { BookingType, UserRole } from 'src/core/enums/commom.enum';
import { JwtGuard } from 'src/core/guards/jwt.guard';
import { RolesGuard } from 'src/core/guards/roles.guard';
import { CurrentUser } from 'src/core/decorators/current-user.decorator';
import { Roles } from 'src/core/decorators/roles.decorator';
import { ApiResponse as AppResponse } from 'src/core/base/api-response';
import { EventPattern, Payload, Ctx, RmqContext } from '@nestjs/microservices';
import { RABBITMQ_PATTERNS } from 'src/core/rabbitmq/rabbitmq.patterns';
import { RabbitMQService } from 'src/core/rabbitmq/rabbitmq.service';

@ApiTags('Appointments')
@ApiBearerAuth()
@UseGuards(JwtGuard, RolesGuard)
@Controller('appointments')
export class AppointmentsController {
  constructor(
    private readonly appointmentsService: AppointmentsService,
    private readonly rabbitMQService: RabbitMQService,
  ) {}

  @Post()
  @Roles(
    UserRole.USER,
    UserRole.ADMIN,
    UserRole.SUPER_ADMIN,
    UserRole.STAFF,
    UserRole.MANAGER,
  )
  @ApiOperation({ summary: 'Tạo lịch hẹn (tự đặt hoặc đặt hộ cho người thân)' })
  async create(
    @Body() createAppointmentDto: CreateAppointmentDto,
    @CurrentUser('id') currentUserId: string,
    @CurrentUser('role') currentUserRole: UserRole,
  ) {
    const isStaff = [
      UserRole.STAFF,
      UserRole.ADMIN,
      UserRole.SUPER_ADMIN,
      UserRole.MANAGER,
    ].includes(currentUserRole);

    const bookingType = isStaff
      ? (createAppointmentDto.bookingType ?? BookingType.RECEPTION_WALK_IN)
      : BookingType.PROXY_FAMILY; 

    this.rabbitMQService.emit(RABBITMQ_PATTERNS.APPOINTMENT.CREATE, {
      appointmentDto: {
        ...createAppointmentDto,
        bookingType,
      },
      bookedByUserId: isStaff ? null : currentUserId,
    });
  }
  @EventPattern(RABBITMQ_PATTERNS.APPOINTMENT.CREATE)
  async handleAppointment(
    @Payload()
    payload: {
      appointmentDto: CreateAppointmentDto;
      bookingType: BookingType;
      bookedByUserId?: string | null;
    },
    @Ctx() context: RmqContext,
  ) {
    const channel = context.getChannelRef();
    const message = context.getMessage();

    try {
      const data = await this.appointmentsService.create(
        {
          ...payload.appointmentDto,
          bookingType: payload.bookingType,
        },
        payload.bookedByUserId ?? undefined,
      );

      channel.ack(message);

      return data;
    } catch (e) {
      channel.nack(message, false, true);
      throw e;
    }
  }

  @Get()
  @Roles(
    UserRole.ADMIN,
    UserRole.SUPER_ADMIN,
    UserRole.STAFF,
    UserRole.MANAGER,
    UserRole.USER,
  )
  @ApiOperation({ summary: 'Danh sách lịch hẹn' })
  async findAll(@Query() query: AppointmentQueryDto) {
    return await this.appointmentsService.findAll(query);
  }

  @Get('my-bookings')
  @Roles(
    UserRole.USER,
    UserRole.ADMIN,
    UserRole.SUPER_ADMIN,
    UserRole.STAFF,
    UserRole.MANAGER,
  )
  @ApiOperation({ summary: 'Lịch hẹn tôi đã đặt hộ cho người thân' })
  async myBookings(
    @CurrentUser('id') userId: string,
    @Query() query: AppointmentQueryDto,
  ) {
    return AppResponse.ok(
      await this.appointmentsService.findByBookerUserId(userId, query),
    );
  }

  @Get(':id')
  @ApiParam({ name: 'id' })
  @ApiOperation({ summary: 'Chi tiết lịch hẹn' })
  async findOne(@Param('id') id: string) {
    return AppResponse.ok(await this.appointmentsService.findById(id));
  }

  @Get(':id/examination')
  @ApiParam({ name: 'id' })
  @ApiOperation({ summary: 'Kết quả khám của lịch hẹn' })
  async findExamination(@Param('id') id: string) {
    return AppResponse.ok(await this.appointmentsService.findExamination(id));
  }

  @Patch(':id')
  @ApiParam({ name: 'id' })
  @ApiOperation({ summary: 'Cập nhật lịch hẹn' })
  async update(
    @Param('id') id: string,
    @Body() updateAppointmentDto: UpdateAppointmentDto,
  ) {
    return AppResponse.ok(
      await this.appointmentsService.update(id, updateAppointmentDto),
    );
  }

  @Patch(':id/status')
  @ApiParam({ name: 'id' })
  @ApiOperation({ summary: 'Cập nhật trạng thái lịch hẹn' })
  async updateStatus(
    @Param('id') id: string,
    @Body() dto: UpdateAppointmentStatusDto,
  ) {
    return AppResponse.ok(await this.appointmentsService.updateStatus(id, dto));
  }

  @Delete(':id')
  @ApiParam({ name: 'id' })
  @ApiOperation({ summary: 'Xóa lịch hẹn (chỉ ở trạng thái PENDING)' })
  async remove(@Param('id') id: string) {
    await this.appointmentsService.remove(id);
    return AppResponse.message('Xóa lịch hẹn thành công');
  }
}
