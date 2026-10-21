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
import { TriageResultsService } from './triage_results.service';
import {
  CreateTriageResultDto,
  TriageQueryDto,
} from './dto/create-triage_result.dto';
import { UpdateTriageResultDto } from './dto/update-triage_result.dto';
import { ChartQueryDto } from 'src/core/dto/chart-query.dto';
import { ApiResponse as AppResponse } from 'src/core/base/api-response';

@Controller('triage-results')
export class TriageResultsController {
  constructor(private readonly triageResultsService: TriageResultsService) {}

  @Post()
  create(@Body() createTriageResultDto: CreateTriageResultDto) {
    return this.triageResultsService.create(createTriageResultDto);
  }

  @Get()
  findAll(@Query() query: TriageQueryDto) {
    return this.triageResultsService.findAll(query);
  }

  @Get('charts')
  async getChartData(@Query() query: ChartQueryDto) {
    return AppResponse.ok(await this.triageResultsService.getChartData(query));
  }

  @Get(':id')
  findOne(@Param('id') id: string) {
    return this.triageResultsService.findById(+id);
  }

  @Patch(':id')
  update(
    @Param('id') id: string,
    @Body() updateTriageResultDto: UpdateTriageResultDto,
  ) {
    return this.triageResultsService.update(+id, updateTriageResultDto);
  }

  @Delete(':id')
  remove(@Param('id') id: string) {
    return this.triageResultsService.remove(+id);
  }
}
