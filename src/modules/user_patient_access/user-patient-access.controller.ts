import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { Ctx, EventPattern, Payload, RmqContext } from '@nestjs/microservices';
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
import { JwtGuard } from 'src/core/guards/jwt.guard';
import { RolesGuard } from 'src/core/guards/roles.guard';
import { RABBITMQ_PATTERNS } from 'src/core/rabbitmq/rabbitmq.patterns';
import {
  GrantAccessDto,
  MyPatientsQueryDto,
  UpdateAccessDto,
} from './dto/user-patient-access.dto';
import { UserPatientAccessService } from './user-patient-access.service';
import type { Channel, ConsumeMessage } from 'amqplib';
@ApiTags('User Patient Access')
@ApiBearerAuth()
@UseGuards(JwtGuard, RolesGuard)
@Controller('user-patient-access')
export class UserPatientAccessController {
  constructor(private readonly accessService: UserPatientAccessService) {}

  @Get('my-patients')
  @Roles(
    UserRole.USER,
    UserRole.ADMIN,
    UserRole.SUPER_ADMIN,
    UserRole.STAFF,
    UserRole.MANAGER,
  )
  @ApiOperation({ summary: 'Danh sách hồ sơ bệnh nhân tôi đang quản lý' })
  async getMyPatients(
    @CurrentUser('id') userId: string,
    @Query() query: MyPatientsQueryDto,
  ) {
    const data = await this.accessService.findMyPatients(userId, query);
    return AppResponse.ok(data, 'Lấy danh sách hồ sơ quản lý thành công');
  }

  @Get('patient/:patientId/accessors')
  @Roles(
    UserRole.USER,
    UserRole.ADMIN,
    UserRole.SUPER_ADMIN,
    UserRole.STAFF,
    UserRole.MANAGER,
  )
  @ApiParam({ name: 'patientId' })
  @ApiOperation({
    summary: 'Danh sách người có quyền truy cập hồ sơ bệnh nhân',
  })
  async getAccessorsOfPatient(
    @Param('patientId', ParseUUIDPipe) patientId: string,
    @Query() query: MyPatientsQueryDto,
  ) {
    const data = await this.accessService.findAccessorsOfPatient(
      patientId,
      query,
    );
    return AppResponse.ok(data);
  }

  @Get('check/:patientId')
  @Roles(
    UserRole.USER,
    UserRole.ADMIN,
    UserRole.SUPER_ADMIN,
    UserRole.STAFF,
    UserRole.MANAGER,
  )
  @ApiParam({ name: 'patientId' })
  @ApiOperation({
    summary: 'Kiểm tra quyền truy cập của tôi với hồ sơ bệnh nhân',
  })
  async checkMyAccess(
    @CurrentUser('id') userId: string,
    @Param('patientId', ParseUUIDPipe) patientId: string,
  ) {
    const access = await this.accessService.checkAccess(userId, patientId);
    return AppResponse.ok(access ?? null);
  }

  @Post('grant')
  @Roles(
    UserRole.USER,
    UserRole.ADMIN,
    UserRole.SUPER_ADMIN,
    UserRole.STAFF,
    UserRole.MANAGER,
  )
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Cấp quyền truy cập hồ sơ bệnh nhân cho User khác' })
  async grantAccess(
    @Body() dto: GrantAccessDto,
    @CurrentUser('id') userId: string,
    @CurrentUser('role') role: UserRole,
  ) {
    const data = await this.accessService.grantAccess(dto, userId, role);
    return AppResponse.created(data, 'Cấp quyền truy cập thành công');
  }

  @Patch(':id')
  @Roles(UserRole.USER, UserRole.ADMIN, UserRole.SUPER_ADMIN, UserRole.STAFF)
  @ApiParam({ name: 'id' })
  @ApiOperation({
    summary: 'Cập nhật quyền truy cập (nâng/hạ cấp hoặc thu hồi)',
  })
  async updateAccess(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateAccessDto,
    @CurrentUser('id') userId: string,
    @CurrentUser('role') role: UserRole,
  ) {
    const data = await this.accessService.updateAccess(id, dto, userId, role);
    return AppResponse.ok(data, 'Cập nhật quyền truy cập thành công');
  }

  @Delete(':id/revoke')
  @Roles(UserRole.USER, UserRole.ADMIN, UserRole.SUPER_ADMIN, UserRole.STAFF)
  @ApiParam({ name: 'id' })
  @ApiOperation({ summary: 'Thu hồi quyền truy cập hồ sơ bệnh nhân' })
  async revokeAccess(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser('id') userId: string,
    @CurrentUser('role') role: UserRole,
  ) {
    await this.accessService.revokeAccess(id, userId, role);
    return AppResponse.message('Thu hồi quyền truy cập thành công');
  }

  @EventPattern(RABBITMQ_PATTERNS.ACCOUNT.LINK_ACCOUNT)
  async handlePostAttendance(
    @Payload()
    payload: {
      patientId: string;
      userId: string;
    },
    @Ctx() context: RmqContext,
  ) {
    const channel = context.getChannelRef() as Channel;
    const message = context.getMessage() as ConsumeMessage;
    try {
      await this.accessService.createSelfAccessAfterLink(
        payload.patientId,
        payload.userId,
      );
      channel.ack(message);
    } catch (e) {
      channel.nack(message, false, true);
      throw e;
    }
  }
}
