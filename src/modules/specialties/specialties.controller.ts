import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseIntPipe,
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
import { Roles } from 'src/core/decorators/roles.decorator';
import { UserRole } from 'src/core/enums/commom.enum';
import { AnyAccountJwtGuard, JwtGuard } from 'src/core/guards/jwt.guard';
import { RolesGuard } from 'src/core/guards/roles.guard';
import {
  CreateSpecialtyDto,
  SpecialtyQueryDto,
  UpdateSpecialtyDto,
} from './dto/create-specialty.dto';
import { SpecialtiesService } from './specialties.service';

@ApiTags('Specialties')
@ApiBearerAuth()
@UseGuards(AnyAccountJwtGuard, RolesGuard)
@Controller('specialties')
export class SpecialtiesController {
  constructor(private readonly specialtiesService: SpecialtiesService) {}

  @Get()
  @ApiOperation({ summary: 'Danh sách chuyên khoa (phân trang)' })
  async findAll(@Query() query: SpecialtyQueryDto) {
    const result = await this.specialtiesService.findAll(query);
    return AppResponse.paginated(
      result,
      'Lấy danh sách chuyên khoa thành công',
    );
  }

  @Get('all')
  @ApiOperation({ summary: 'Tất cả chuyên khoa (dùng cho dropdown)' })
  async findAllSimple() {
    const data = await this.specialtiesService.findAllSimple();
    return AppResponse.ok(data, 'Lấy danh sách chuyên khoa thành công');
  }

  @Get(':id')
  @ApiParam({ name: 'id', type: Number })
  @ApiOperation({ summary: 'Chi tiết chuyên khoa' })
  async findOne(@Param('id', ParseIntPipe) id: number) {
    const data = await this.specialtiesService.findById(id);
    return AppResponse.ok(data);
  }

  @Post()
  @Roles(UserRole.ADMIN, UserRole.SUPER_ADMIN)
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Tạo chuyên khoa mới' })
  async create(@Body() dto: CreateSpecialtyDto) {
    const data = await this.specialtiesService.create(dto);
    return AppResponse.created(data, 'Tạo chuyên khoa thành công');
  }

  @Put(':id')
  @Roles(UserRole.ADMIN, UserRole.SUPER_ADMIN)
  @ApiParam({ name: 'id', type: Number })
  @ApiOperation({ summary: 'Cập nhật chuyên khoa' })
  async update(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateSpecialtyDto,
  ) {
    const data = await this.specialtiesService.update(id, dto);
    return AppResponse.ok(data, 'Cập nhật chuyên khoa thành công');
  }

  @Delete(':id')
  @Roles(UserRole.SUPER_ADMIN)
  @ApiParam({ name: 'id', type: Number })
  @ApiOperation({ summary: 'Xóa chuyên khoa' })
  async remove(@Param('id', ParseIntPipe) id: number) {
    await this.specialtiesService.remove(id);
    return AppResponse.message('Xóa chuyên khoa thành công');
  }
}
