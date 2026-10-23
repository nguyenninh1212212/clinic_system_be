import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  Put,
  Query,
  Req,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Roles } from 'src/core/decorators/roles.decorator';
import { UserRole } from 'src/core/enums/commom.enum';
import { JwtGuard } from 'src/core/guards/jwt.guard';
import { RolesGuard } from 'src/core/guards/roles.guard';
import {
  ChangePasswordByUserDto,
  ChangePasswordDto,
  CreateUserDto,
  UpdateUserDto,
  UpdateUserPermissionDto,
} from './dto/user.dto';
import { UsersService } from './users.service';
import { JwtPayloadDto } from '../auth/dto/jwt.dto';
import { FileInterceptor } from '@nestjs/platform-express';

@ApiTags('Users')
@Controller('users')
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Get('me')
  @UseGuards(JwtGuard)
  async getCurrentUser(@Req() req: { user: JwtPayloadDto }) {
    return this.usersService.findById(req.user.id);
  }

  @Get('')
  @UseGuards(JwtGuard, RolesGuard)
  @Roles(UserRole.SUPER_ADMIN)
  async getUsers(
    @Query('page') page: number = 1,
    @Query('limit') limit: number = 10,
    @Query('search') search?: string,
    @Query('role') role?: UserRole,
    @Query('departmentId') departmentId?: number,
    @Query('positionId') positionId?: number,
    @Query('isActive') isActive?: boolean,
  ) {
    return this.usersService.findWithPagination({
      page,
      limit,
      search,
      role,
      departmentId,
      positionId,
      isActive,
    });
  }
  @Post('')
  @UseGuards(JwtGuard, RolesGuard)
  @Roles(UserRole.SUPER_ADMIN)
  async createUser(@Body() createUserDto: CreateUserDto) {
    return this.usersService.create(createUserDto);
  }
  @Put(':id')
  @UseGuards(JwtGuard, RolesGuard)
  @Roles(UserRole.SUPER_ADMIN)
  async updateUser(
    @Param('id') id: string,
    @Body() updateUserDto: UpdateUserDto,
  ) {
    return this.usersService.update(id, updateUserDto);
  }
  @Put(':id/permission')
  @UseGuards(JwtGuard, RolesGuard)
  @Roles(UserRole.SUPER_ADMIN)
  async updateUserPermission(
    @Param('id') id: string,
    @Body() updateUserPermissionDto: UpdateUserPermissionDto,
  ) {
    return this.usersService.updatePermission(id, updateUserPermissionDto);
  }
  @Get(':id/permission')
  @UseGuards(JwtGuard, RolesGuard)
  @Roles(UserRole.SUPER_ADMIN)
  async getUserPermission(@Param('id') id: string) {
    return this.usersService.getUserWithPermissions(id);
  }
  @Put(':id/change-password')
  @UseGuards(JwtGuard, RolesGuard)
  @Roles(UserRole.SUPER_ADMIN)
  async changePassword(
    @Param('id') id: string,
    @Body() changePasswordDto: ChangePasswordDto,
  ) {
    return this.usersService.changePassword(id, changePasswordDto.password);
  }
  @Post('change-password')
  @UseGuards(JwtGuard)
  async changePasswordByUser(
    @Body() changePasswordDto: ChangePasswordByUserDto,
    @Req() req: { user: JwtPayloadDto },
  ) {
    return this.usersService.changePasswordByUser(
      req.user.id,
      changePasswordDto,
    );
  }
  @Post('upload-avatar/:id')
  @UseGuards(JwtGuard)
  @UseInterceptors(FileInterceptor('file'))
  async uploadAvatar(
    @UploadedFile() file: Express.Multer.File,
    @Param('id') id: string,
    @Req()
    req: { user: JwtPayloadDto },
  ) {
    return await this.usersService.uploadAvatar(file, id ? id : req.user.id);
  }
}
