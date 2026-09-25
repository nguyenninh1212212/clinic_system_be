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
import { ApiBearerAuth, ApiOperation, ApiParam, ApiTags } from '@nestjs/swagger';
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

@ApiTags('Appointments')
@ApiBearerAuth()
@UseGuards(JwtGuard, RolesGuard)
@Controller('appointments')
export class AppointmentsController {
  constructor(private readonly appointmentsService: AppointmentsService) { }

  /**
   * Tạo lịch hẹn.
   * - bookedByUserId được inject tự động từ JWT token
   * - bookingType tự động xác định: SELF nếu patientId khớp hồ sơ chính chủ,
   *   PROXY_FAMILY nếu đặt cho người khác, RECEPTION_WALK_IN nếu STAFF tạo tại quầy
   */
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
    // Lễ tân/bác sĩ tạo tại quầy → bookingType = RECEPTION_WALK_IN
    // Người dùng thường đặt qua app → inject bookedByUserId từ JWT
    const isStaff = [
      UserRole.STAFF,
      UserRole.ADMIN,
      UserRole.SUPER_ADMIN,
      UserRole.MANAGER,
    ].includes(currentUserRole);

    const bookingType = isStaff
      ? (createAppointmentDto.bookingType ?? BookingType.RECEPTION_WALK_IN)
      : BookingType.PROXY_FAMILY; // Sẽ được service xác định lại dựa trên patientId vs userId

    const data = await this.appointmentsService.create(
      { ...createAppointmentDto, bookingType },
      isStaff ? undefined : currentUserId,
    );
    return AppResponse.created(data, 'Tạo lịch hẹn thành công');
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
    return await this.appointmentsService.findAll(query)
  }

  /**
   * Lịch hẹn tôi đã đặt hộ cho người thân (bookedByUserId = me).
   */
  @Get('my-bookings')
  @Roles(UserRole.USER, UserRole.ADMIN, UserRole.SUPER_ADMIN, UserRole.STAFF, UserRole.MANAGER)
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
