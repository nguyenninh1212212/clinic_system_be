import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import type { Request } from 'express';
import { AnyAccountJwtGuard, JwtGuard } from 'src/core/guards/jwt.guard';
import { AccountType } from 'src/core/identity/account-type';
import { RolesGuard } from 'src/core/guards/roles.guard';
import { Roles } from 'src/core/decorators/roles.decorator';
import { UserRole } from 'src/core/enums/commom.enum';
import { UserPatientAccessService } from '../user_patient_access/user-patient-access.service';
import { ExaminationsService } from './examinations.service';
import {
  CreateExaminationDto,
  QueryExaminationDto,
  UpdateExaminationDto,
} from './dto/create-examination.dto';
import { ChartQueryDto } from 'src/core/dto/chart-query.dto';
import { ApiResponse } from 'src/core/base/api-response';

@Controller('examinations')
@UseGuards(AnyAccountJwtGuard)
export class ExaminationsController {
  constructor(
    private readonly exams: ExaminationsService,
    private readonly access: UserPatientAccessService,
  ) {}
  @Post()
  @UseGuards(JwtGuard)
  create(@Body() dto: CreateExaminationDto) {
    return this.exams.create(dto);
  }
  @Get()
  async list(@Req() req: Request, @Query() query: QueryExaminationDto) {
    if (req.user!.accountType === AccountType.PATIENT) {
      if (!query.patientId) throw new BadRequestException('Cần patientId');
      await this.access.assertPatientAccess(req.user!, query.patientId);
    }
    return this.exams.findAll(query);
  }
  @Get('charts')
  @UseGuards(JwtGuard)
  async charts(@Query() query: ChartQueryDto) {
    return ApiResponse.ok(await this.exams.getChartData(query));
  }
  @Get(':id')
  async detail(@Req() req: Request, @Param('id', ParseUUIDPipe) id: string) {
    const exam = await this.exams.findById(id);
    if (req.user!.accountType === AccountType.PATIENT)
      await this.access.assertPatientAccess(
        req.user!,
        exam.appointment.patientId || exam.appointment.patient.id,
      );
    return exam;
  }
  @Get(':id/examination')
  async byAppointment(
    @Req() req: Request,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    const exam = await this.exams.findByAppointmentId(id);
    if (req.user!.accountType === AccountType.PATIENT) {
      if (!exam?.appointment)
        throw new BadRequestException('Không tìm thấy kết quả khám');
      await this.access.assertPatientAccess(
        req.user!,
        exam.appointment.patientId,
      );
    }
    return exam;
  }
  @Patch(':id')
  @UseGuards(JwtGuard)
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateExaminationDto,
  ) {
    return this.exams.update(id, dto);
  }
  @Delete(':id')
  @UseGuards(JwtGuard, RolesGuard)
  @Roles(UserRole.SUPER_ADMIN)
  remove(@Param('id', ParseUUIDPipe) id: string) {
    return this.exams.remove(id);
  }
}
