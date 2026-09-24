import { Body, Controller, Delete, Get, Param, Post, Put, UseGuards } from '@nestjs/common';
import { PermissionService } from './permission.service';
import { JwtGuard } from 'src/core/guards/jwt.guard';
import { RolesGuard } from 'src/core/guards/roles.guard';
import { UserRole } from 'src/core/enums/commom.enum';
import { Roles } from 'src/core/decorators/roles.decorator';
import { CreatePermissionDto } from './dto/permission.dto';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';

@ApiTags('Permissions')
@ApiBearerAuth()
@Controller('permissions')
export class PermissionsController {
  constructor(private readonly permissionService: PermissionService) {}

  @ApiOperation({ summary: 'Lấy danh sách quyền để chuyển giao' })
  @Get('')
  @UseGuards(JwtGuard, RolesGuard)
  @Roles(UserRole.SUPER_ADMIN)
  async getPermissionsForTransfer() {
    return this.permissionService.findAllForTransferComponent();
  }
  @ApiOperation({ summary: 'Cập nhật quyền' })
  @Put('/:id')
  @UseGuards(JwtGuard, RolesGuard)
  @Roles(UserRole.SUPER_ADMIN)
  async updatePermissions(@Body() body: CreatePermissionDto, @Param('id') id: number) {
    return this.permissionService.updatePermission(id, body);
  }
  @ApiOperation({ summary: 'Tạo quyền mới' })
  @Post('')
  @UseGuards(JwtGuard, RolesGuard)
  @Roles(UserRole.SUPER_ADMIN)
  async createPermission(@Body() body: CreatePermissionDto) {
    return this.permissionService.createPermission(body);
  }
  @ApiOperation({ summary: 'Xóa quyền' })
  @Delete('/:id')
  @UseGuards(JwtGuard, RolesGuard)
  @Roles(UserRole.SUPER_ADMIN)
  async deletePermission(@Param('id') id: number) {
    return this.permissionService.deletePermission(id);
  }
}
