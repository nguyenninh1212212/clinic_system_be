import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiParam,
  ApiTags,
} from '@nestjs/swagger';
import { ApiResponse as AppResponse } from 'src/core/base/api-response';
import { CurrentUser } from 'src/core/decorators/current-user.decorator';
import { Roles } from 'src/core/decorators/roles.decorator';
import { UserRole } from 'src/core/enums/commom.enum';
import { AnyAccountJwtGuard, JwtGuard } from 'src/core/guards/jwt.guard';
import { RolesGuard } from 'src/core/guards/roles.guard';
import {
  CreateDoctorDto,
  DoctorQueryDto,
  UpdateDoctorDto,
} from './dto/create-doctor.dto';
import {
  CreateDoctorShiftDto,
  DoctorShiftQueryDto,
} from './dto/doctor-shift.dto';
import { DoctorsService } from './doctors.service';

@ApiTags('Doctors')
@ApiBearerAuth()
@UseGuards(AnyAccountJwtGuard, RolesGuard)
@Controller('doctors')
export class DoctorsController {
  constructor(private readonly doctorsService: DoctorsService) {}

  @Get()
  @ApiOperation({ summary: 'Danh sách bác sĩ' })
  async findAll(@Query() query: DoctorQueryDto) {
    const result = await this.doctorsService.findAll(query);
    return AppResponse.paginated(result, 'Lấy danh sách bác sĩ thành công');
  }

  @Get('me')
  @UseGuards(JwtGuard)
  @ApiOperation({ summary: 'Lấy hồ sơ bác sĩ của user hiện tại' })
  async getMyProfile(@CurrentUser('id') userId: string) {
    const data = await this.doctorsService.findByUserId(userId);
    return AppResponse.ok(data, 'Lấy hồ sơ bác sĩ thành công');
  }

  @Get(':id')
  @ApiParam({ name: 'id' })
  @ApiOperation({ summary: 'Chi tiết bác sĩ' })
  async findOne(@Param('id', ParseUUIDPipe) id: string) {
    const data = await this.doctorsService.findById(id);
    return AppResponse.ok(data);
  }

  @Post()
  @Roles(UserRole.ADMIN, UserRole.SUPER_ADMIN)
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Tạo hồ sơ bác sĩ' })
  async create(@Body() dto: CreateDoctorDto) {
    const data = await this.doctorsService.create(dto);
    return AppResponse.created(data, 'Tạo hồ sơ bác sĩ thành công');
  }

  @Put(':id')
  @Roles(UserRole.ADMIN, UserRole.SUPER_ADMIN)
  @ApiParam({ name: 'id' })
  @ApiOperation({ summary: 'Cập nhật hồ sơ bác sĩ' })
  async update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateDoctorDto,
  ) {
    const data = await this.doctorsService.update(id, dto);
    return AppResponse.ok(data, 'Cập nhật hồ sơ bác sĩ thành công');
  }

  @Delete(':id')
  @Roles(UserRole.SUPER_ADMIN)
  @ApiParam({ name: 'id' })
  @ApiOperation({ summary: 'Xóa hồ sơ bác sĩ' })
  async remove(@Param('id', ParseUUIDPipe) id: string) {
    await this.doctorsService.remove(id);
    return AppResponse.message('Xóa hồ sơ bác sĩ thành công');
  }

  @Post(':id/shifts')
  @Roles(UserRole.ADMIN, UserRole.SUPER_ADMIN, UserRole.MANAGER)
  async createShift(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CreateDoctorShiftDto,
  ) {
    const data = await this.doctorsService.createShift(id, dto);
    return AppResponse.created(data, 'Phân công ca làm cho bác sĩ thành công');
  }

  @Get(':id/shifts')
  async findShifts(
    @Param('id', ParseUUIDPipe) id: string,
    @Query() query: DoctorShiftQueryDto,
  ) {
    const data = await this.doctorsService.findShifts(id, query.date);
    return AppResponse.ok(data, 'Lấy ca làm của bác sĩ thành công');
  }

  @Delete('shifts/:shiftId')
  @Roles(UserRole.ADMIN, UserRole.SUPER_ADMIN, UserRole.MANAGER)
  async removeShift(@Param('shiftId', ParseUUIDPipe) shiftId: string) {
    await this.doctorsService.removeShift(shiftId);
    return AppResponse.message('Xóa ca làm thành công');
  }
}
