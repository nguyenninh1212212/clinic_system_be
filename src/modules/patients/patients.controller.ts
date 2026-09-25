import { Body, Controller, Delete, Get, HttpCode, HttpStatus, NotFoundException, Param, ParseUUIDPipe, Post, Put, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiParam, ApiTags } from '@nestjs/swagger';
import { ApiResponse as AppResponse } from 'src/core/base/api-response';
import { CurrentUser } from 'src/core/decorators/current-user.decorator';
import { Roles } from 'src/core/decorators/roles.decorator';
import { UserRole } from 'src/core/enums/commom.enum';
import { JwtGuard } from 'src/core/guards/jwt.guard';
import { RolesGuard } from 'src/core/guards/roles.guard';
import { CreatePatientDto, PatientQueryDto, UpdatePatientDto } from './dto/create-patient.dto';
import { PatientsService } from './patients.service';

@ApiTags('Patients')
@ApiBearerAuth()
@UseGuards(JwtGuard, RolesGuard)
@Controller('patients')
export class PatientsController {
  constructor(private readonly patientsService: PatientsService) {}

  @Get()
  @Roles(UserRole.ADMIN, UserRole.SUPER_ADMIN, UserRole.STAFF, UserRole.MANAGER)
  @ApiOperation({ summary: 'Danh sách bệnh nhân' })
  async findAll(@Query() query: PatientQueryDto) {
    const result = await this.patientsService.findAll(query);
    return AppResponse.paginated(result, 'Lấy danh sách bệnh nhân thành công');
  }

  @Get('me')
  @Roles(UserRole.USER, UserRole.ADMIN, UserRole.SUPER_ADMIN, UserRole.STAFF, UserRole.MANAGER)
  @ApiOperation({ summary: 'Hồ sơ bệnh nhân của tôi' })
  async findMe(@CurrentUser('id') userId: string) {
    const data = await this.patientsService.findMe(userId);
    if (!data) throw new NotFoundException('Chưa có hồ sơ bệnh nhân gắn với tài khoản này');
    return AppResponse.ok(data, 'Lấy hồ sơ bệnh nhân thành công');
  }

  @Get(':id')
  @ApiParam({ name: 'id' })
  @ApiOperation({ summary: 'Chi tiết bệnh nhân' })
  async findOne(@Param('id', ParseUUIDPipe) id: string) {
    const data = await this.patientsService.findById(id);
    return AppResponse.ok(data);
  }

  @Post()
  @Roles(UserRole.ADMIN, UserRole.SUPER_ADMIN, UserRole.STAFF)
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Đăng ký bệnh nhân mới' })
  async create(@Body() dto: CreatePatientDto) {
    const data = await this.patientsService.create(dto);
    return AppResponse.created(data, 'Đăng ký bệnh nhân thành công');
  }

  @Put(':id')
  @Roles(UserRole.ADMIN, UserRole.SUPER_ADMIN, UserRole.STAFF)
  @ApiParam({ name: 'id' })
  @ApiOperation({ summary: 'Cập nhật thông tin bệnh nhân' })
  async update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdatePatientDto) {
    const data = await this.patientsService.update(id, dto);
    return AppResponse.ok(data, 'Cập nhật bệnh nhân thành công');
  }

  @Delete(':id')
  @Roles(UserRole.SUPER_ADMIN)
  @ApiParam({ name: 'id' })
  @ApiOperation({ summary: 'Xóa hồ sơ bệnh nhân (SUPER_ADMIN)' })
  async remove(@Param('id') id: string) {
    await this.patientsService.remove(id);
    return AppResponse.message('Xóa bệnh nhân thành công');
  }
}
