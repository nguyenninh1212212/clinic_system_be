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
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { ApiResponse as AppResponse } from 'src/core/base/api-response';
import { CurrentUser } from 'src/core/decorators/current-user.decorator';
import { Roles } from 'src/core/decorators/roles.decorator';
import { UserRole } from 'src/core/enums/commom.enum';
import { JwtGuard } from 'src/core/guards/jwt.guard';
import { RolesGuard } from 'src/core/guards/roles.guard';
import { CreatePositionDto, PositionQueryDto, UpdatePositionDto } from './dto/position.dto';
import { PositionsService } from './positions.service';

@ApiTags('Positions')
@ApiBearerAuth()
@UseGuards(JwtGuard, RolesGuard)
@Controller('positions')
export class PositionsController {
  constructor(private readonly positionsService: PositionsService) {}

  // ──────────────────────────────────────────────
  // GET /positions  — Danh sách có phân trang
  // ──────────────────────────────────────────────
  @Get()
  @Roles(UserRole.ADMIN, UserRole.SUPER_ADMIN, UserRole.MANAGER)
  @ApiOperation({ summary: 'Lấy danh sách vị trí (phân trang, filter, search)' })
  @ApiResponse({ status: 200, description: 'Danh sách vị trí' })
  async findAll(@Query() query: PositionQueryDto) {
    const result = await this.positionsService.findAll(query);
    return AppResponse.paginated(result, 'Lấy danh sách vị trí thành công');
  }

  // ──────────────────────────────────────────────
  // GET /positions/all  — Tất cả đang hoạt động (cho dropdown)
  // ──────────────────────────────────────────────
  @Get('all')
  @ApiOperation({ summary: 'Lấy tất cả vị trí đang hoạt động (dùng cho dropdown)' })
  @ApiResponse({ status: 200, description: 'Danh sách tất cả vị trí active' })
  async findAllActive(@Query() query: PositionQueryDto) {
    const data = await this.positionsService.findAllActive(query);
    return AppResponse.ok(data, 'Lấy danh sách vị trí thành công');
  }

  // ──────────────────────────────────────────────
  // GET /positions/:id  — Chi tiết
  // ──────────────────────────────────────────────
  @Get(':id')
  @ApiOperation({ summary: 'Lấy chi tiết vị trí theo ID' })
  @ApiParam({ name: 'id', type: Number })
  @ApiResponse({ status: 200, description: 'Chi tiết vị trí' })
  @ApiResponse({ status: 404, description: 'Không tìm thấy vị trí' })
  async findOne(@Param('id', ParseIntPipe) id: number) {
    const data = await this.positionsService.findById(id);
    return AppResponse.ok(data, 'Lấy chi tiết vị trí thành công');
  }

  // ──────────────────────────────────────────────
  // POST /positions  — Tạo mới
  // ──────────────────────────────────────────────
  @Post()
  @Roles(UserRole.SUPER_ADMIN, UserRole.ADMIN)
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Tạo vị trí mới' })
  @ApiResponse({ status: 201, description: 'Tạo vị trí thành công' })
  @ApiResponse({ status: 409, description: 'Mã vị trí đã tồn tại' })
  async create(
    @Body() dto: CreatePositionDto,
    @CurrentUser('id') userId: string,
  ) {
    const data = await this.positionsService.create(dto);
    return AppResponse.created(data, 'Tạo vị trí thành công');
  }

  // ──────────────────────────────────────────────
  // PUT /positions/:id  — Cập nhật
  // ──────────────────────────────────────────────
  @Put(':id')
  @Roles(UserRole.SUPER_ADMIN, UserRole.ADMIN)
  @ApiOperation({ summary: 'Cập nhật thông tin vị trí' })
  @ApiParam({ name: 'id', type: Number })
  @ApiResponse({ status: 200, description: 'Cập nhật thành công' })
  @ApiResponse({ status: 404, description: 'Không tìm thấy vị trí' })
  @ApiResponse({ status: 409, description: 'Mã vị trí đã tồn tại' })
  async update(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdatePositionDto,
  ) {
    const data = await this.positionsService.update(id, dto);
    return AppResponse.ok(data, 'Cập nhật vị trí thành công');
  }

  // ──────────────────────────────────────────────
  // PUT /positions/:id/toggle-active  — Đổi trạng thái
  // ──────────────────────────────────────────────
  @Put(':id/toggle-active')
  @Roles(UserRole.SUPER_ADMIN, UserRole.ADMIN)
  @ApiOperation({ summary: 'Kích hoạt / vô hiệu hóa vị trí' })
  @ApiParam({ name: 'id', type: Number })
  async toggleActive(@Param('id', ParseIntPipe) id: number) {
    const data = await this.positionsService.toggleActive(id);
    return AppResponse.ok(data, 'Cập nhật trạng thái vị trí thành công');
  }

  // ──────────────────────────────────────────────
  // DELETE /positions/:id  — Xóa mềm (deactivate)
  // ──────────────────────────────────────────────
  @Delete(':id')
  @Roles(UserRole.SUPER_ADMIN, UserRole.ADMIN)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Vô hiệu hóa vị trí (soft delete)' })
  @ApiParam({ name: 'id', type: Number })
  @ApiResponse({ status: 200, description: 'Vô hiệu hóa thành công' })
  @ApiResponse({ status: 400, description: 'Vị trí đang có nhân viên' })
  @ApiResponse({ status: 404, description: 'Không tìm thấy vị trí' })
  async remove(@Param('id', ParseIntPipe) id: number) {
    await this.positionsService.remove(id);
    return AppResponse.message('Vô hiệu hóa vị trí thành công');
  }

  // ──────────────────────────────────────────────
  // DELETE /positions/:id/hard  — Xóa cứng
  // ──────────────────────────────────────────────
  @Delete(':id/hard')
  @Roles(UserRole.SUPER_ADMIN)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Xóa vĩnh viễn vị trí (chỉ SUPER_ADMIN)' })
  @ApiParam({ name: 'id', type: Number })
  async hardRemove(@Param('id', ParseIntPipe) id: number) {
    await this.positionsService.hardRemove(id);
    return AppResponse.message('Xóa vị trí thành công');
  }
}
