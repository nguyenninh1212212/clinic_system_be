import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
  Req,
  UseGuards,
  UsePipes,
  ValidationPipe,
} from '@nestjs/common';
import type { Request } from 'express';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { ApiResponse } from 'src/core/base/api-response';
import {
  JwtGuard,
  PatientJwtGuard,
  AnyAccountJwtGuard,
} from 'src/core/guards/jwt.guard';
import { RolesGuard } from 'src/core/guards/roles.guard';
import { Roles } from 'src/core/decorators/roles.decorator';
import { AccountType } from 'src/core/identity/account-type';
import { UserRole, PatientRelationship } from 'src/core/enums/commom.enum';
import { UserPatientAccessService } from '../user_patient_access/user-patient-access.service';
import {
  CreatePatientDto,
  PatientQueryDto,
  UpdatePatientDto,
  RequestFamilyProfileDto,
  VerifyProfileRequestDto,
} from './dto/create-patient.dto';
import { PatientsService } from './patients.service';
import { JwtPayloadDto } from '../auth/dto/jwt.dto';

@ApiTags('Patients')
@ApiBearerAuth()
@Controller('patients')
@UsePipes(
  new ValidationPipe({
    transform: true,
    whitelist: true,
    forbidNonWhitelisted: true,
  }),
)
export class PatientsController {
  constructor(
    private readonly patients: PatientsService,
    private readonly access: UserPatientAccessService,
  ) {}
  @Get()
  @UseGuards(JwtGuard)
  list(@Query() query: PatientQueryDto) {
    return this.patients.findAll(query);
  }
  @Get('me')
  @UseGuards(PatientJwtGuard)
  async me(@Req() req: Request) {
    return ApiResponse.ok(await this.patients.findMe(req.user!.id));
  }
  @Post('me')
  @UseGuards(PatientJwtGuard)
  async createMyProfile(@Req() req: Request, @Body() dto: CreatePatientDto) {
    return ApiResponse.created(
      await this.patients.createMySelfProfile(dto, req.user!.id),
    );
  }
  @Put('me')
  @UseGuards(PatientJwtGuard)
  async updateMe(@Req() req: Request, @Body() dto: UpdatePatientDto) {
    return ApiResponse.ok(await this.patients.updateMySelf(req.user!.id, dto));
  }
  @Post('profile-requests')
  @HttpCode(202)
  @UseGuards(PatientJwtGuard)
  async requestFamily(
    @Req() req: Request,
    @Body() dto: RequestFamilyProfileDto,
  ) {
    const { relationship = PatientRelationship.OTHER, ...profile } = dto;
    if (relationship === PatientRelationship.SELF)
      throw new BadRequestException('Dùng /patients/me cho hồ sơ chính chủ');
    return ApiResponse.ok(
      await this.patients.requestProfile(profile, req.user!.id, relationship),
      'Yêu cầu hồ sơ người thân đang chờ xác minh',
    );
  }
  @Get('profile-requests/me')
  @UseGuards(PatientJwtGuard)
  myRequests(@Req() req: Request) {
    return this.patients.profileRequests(req.user!.id);
  }
  @Get('profile-requests')
  @UseGuards(JwtGuard)
  requests() {
    return this.patients.profileRequests();
  }
  @Post('profile-requests/:id/verify')
  @UseGuards(JwtGuard)
  verify(
    @Req() req: Request,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: VerifyProfileRequestDto,
  ) {
    return this.patients.verifyProfileRequest(
      id,
      dto.patientId,
      dto.verificationReference,
      req.user!,
    );
  }
  @Get(':id')
  @UseGuards(AnyAccountJwtGuard)
  async detail(@Req() req: Request, @Param('id', ParseUUIDPipe) id: string) {
    if (req.user!.accountType === AccountType.PATIENT)
      await this.access.assertPatientAccess(req.user!, id);
    return ApiResponse.ok(await this.patients.findById(id));
  }
  @Post()
  @UseGuards(JwtGuard)
  async create(
    @Body() dto: CreatePatientDto,
    @Req() req: { user: JwtPayloadDto },
  ) {
    return ApiResponse.created(await this.patients.create(dto, req.user));
  }
  @Put(':id')
  @UseGuards(AnyAccountJwtGuard)
  async update(
    @Req() req: Request,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdatePatientDto,
  ) {
    if (req.user!.accountType === AccountType.PATIENT)
      await this.access.assertPatientAccess(req.user!, id);
    return ApiResponse.ok(await this.patients.update(id, dto));
  }
  @Delete(':id')
  @UseGuards(JwtGuard, RolesGuard)
  @Roles(UserRole.SUPER_ADMIN)
  async remove(@Param('id', ParseUUIDPipe) id: string) {
    await this.patients.remove(id);
    return ApiResponse.message('Đã vô hiệu hóa hồ sơ');
  }
}
