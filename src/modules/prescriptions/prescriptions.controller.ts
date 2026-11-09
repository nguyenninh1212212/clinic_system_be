import {
  Controller,
  Get,
  Post,
  Body,
  Patch,
  Param,
  Delete,
  Query,
  Res,
  UseGuards,
  UsePipes,
  ValidationPipe,
} from '@nestjs/common';
import type { Response } from 'express';
import { AnyAccountJwtGuard } from 'src/core/guards/jwt.guard';
import { ClinicalAccessGuard } from '../../core/guards/clinical-access.guard';
import { CurrentUser } from 'src/core/decorators/current-user.decorator';
import type { CommerceActor } from '../commerce/commerce-access/commerce-actor.interface';
import { PrescriptionsService } from './prescriptions.service';
import {
  CreatePrescriptionDto,
  QueryPrescriptionDto,
  UpdatePrescriptionDto,
} from './dto/create-prescription.dto';
import { ChartQueryDto } from 'src/core/dto/chart-query.dto';
import { ApiResponse as AppResponse } from 'src/core/base/api-response';

@Controller('prescriptions')
@UseGuards(AnyAccountJwtGuard, ClinicalAccessGuard)
@UsePipes(
  new ValidationPipe({
    transform: true,
    whitelist: true,
    forbidNonWhitelisted: true,
  }),
)
export class PrescriptionsController {
  constructor(private readonly prescriptionsService: PrescriptionsService) {}

  @Post()
  create(@Body() createPrescriptionDto: CreatePrescriptionDto) {
    return this.prescriptionsService.create(createPrescriptionDto);
  }

  @Post(':id/issue')
  issue(@Param('id') id: string) {
    return this.prescriptionsService.issue(id);
  }

  @Get()
  findAll(
    @Query() query: QueryPrescriptionDto,
    @CurrentUser() actor: CommerceActor,
  ) {
    return this.prescriptionsService.findAll(query, actor);
  }

  @Get('charts')
  getChartData(@Query() query: ChartQueryDto) {
    return this.prescriptionsService
      .getChartData(query)
      .then((data) => AppResponse.ok(data));
  }

  @Get(':id/export')
  async exportToExcel(@Param('id') id: string, @Res() response: Response) {
    const buffer = await this.prescriptionsService.exportToExcel(id);
    response.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );
    response.setHeader(
      'Content-Disposition',
      `attachment; filename="prescription-${id}.xlsx"`,
    );
    response.end(buffer);
  }

  @Get(':id')
  findOne(@Param('id') id: string) {
    return this.prescriptionsService.findById(id);
  }

  @Get(':id/items')
  findPrescription(@Param('id') id: string) {
    return this.prescriptionsService.findItem(id);
  }

  @Patch(':id')
  update(
    @Param('id') id: string,
    @Body() updatePrescriptionDto: UpdatePrescriptionDto,
  ) {
    return this.prescriptionsService.update(id, updatePrescriptionDto);
  }

  @Delete(':id')
  remove(@Param('id') id: string) {
    return this.prescriptionsService.remove(id);
  }
}
