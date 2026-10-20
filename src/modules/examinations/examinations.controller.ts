import {
  Controller,
  Get,
  Post,
  Body,
  Patch,
  Param,
  Delete,
  Query,
} from '@nestjs/common';
import { ExaminationsService } from './examinations.service';
import {
  CreateExaminationDto,
  QueryExaminationDto,
  UpdateExaminationDto,
} from './dto/create-examination.dto';
import { ChartQueryDto } from 'src/core/dto/chart-query.dto';
import { ApiResponse as AppResponse } from 'src/core/base/api-response';

@Controller('examinations')
export class ExaminationsController {
  constructor(private readonly examinationsService: ExaminationsService) {}

  @Post()
  create(@Body() createExaminationDto: CreateExaminationDto) {
    return this.examinationsService.create(createExaminationDto);
  }

  @Get()
  findAll(@Query() query: QueryExaminationDto) {
    return this.examinationsService.findAll(query);
  }

  @Get()
  findAllByPatient(@Query() query: QueryExaminationDto) {
    return this.examinationsService.findAll(query);
  }

  @Get('charts')
  async getChartData(@Query() query: ChartQueryDto) {
    return AppResponse.ok(await this.examinationsService.getChartData(query));
  }

  @Get(':id')
  findOne(@Param('id') id: string) {
    return this.examinationsService.findById(id);
  }

  @Get(':id/examination')
  findExamination(@Param('id') id: string) {
    return this.examinationsService.findByAppointmentId(id);
  }

  @Patch(':id')
  update(
    @Param('id') id: string,
    @Body() updateExaminationDto: UpdateExaminationDto,
  ) {
    return this.examinationsService.update(id, updateExaminationDto);
  }

  @Delete(':id')
  remove(@Param('id') id: string) {
    return this.examinationsService.remove(id);
  }
}
