import {
  Body,
  Controller,
  Delete,
  Get,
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
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { ApiResponse } from 'src/core/base/api-response';
import { Roles } from 'src/core/decorators/roles.decorator';
import { PatientRelationship, UserRole } from 'src/core/enums/commom.enum';
import {
  AnyAccountJwtGuard,
  JwtGuard,
  PatientJwtGuard,
} from 'src/core/guards/jwt.guard';
import { RolesGuard } from 'src/core/guards/roles.guard';
import { AccountType } from 'src/core/identity/account-type';
import { UserPatientAccessService } from '../user_patient_access/user-patient-access.service';
import {
  CreatePatientDto,
  PatientQueryDto,
  RequestFamilyProfileDto,
  UpdatePatientDto,
} from './dto/create-patient.dto';
import { PatientsService } from './patients.service';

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
  @UseGuards(PatientJwtGuard)
  async createFamilyProfile(
    @Req() req: Request,
    @Body() dto: RequestFamilyProfileDto,
  ) {
    const { relationship = PatientRelationship.OTHER, ...profile } = dto;
    return ApiResponse.created(
      await this.patients.createFamilyProfile(
        profile,
        req.user!.id,
        relationship,
      ),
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
  async create(@Body() dto: CreatePatientDto) {
    return ApiResponse.created(await this.patients.create(dto));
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
