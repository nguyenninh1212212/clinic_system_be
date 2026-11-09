import { Roles } from 'src/core/decorators/roles.decorator';
import { UserRole } from 'src/core/enums/commom.enum';
import { RolesGuard } from 'src/core/guards/roles.guard';
import { JwtGuard } from 'src/core/guards/jwt.guard';
import {
  Controller,
  Get,
  Post,
  Body,
  Patch,
  Param,
  Delete,
  Query,
  UseGuards,
} from '@nestjs/common';
import { TriageResultsService } from './triage_results.service';
import {
  CreateTriageResultDto,
  TriageQueryDto,
} from './dto/create-triage_result.dto';
import { UpdateTriageResultDto } from './dto/update-triage_result.dto';
import { ChartQueryDto } from 'src/core/dto/chart-query.dto';
import { ApiResponse as AppResponse } from 'src/core/base/api-response';

@UseGuards(JwtGuard, RolesGuard)
@Roles(UserRole.ADMIN, UserRole.SUPER_ADMIN, UserRole.MANAGER, UserRole.STAFF,UserRole.DOCTOR)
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
  @Roles(UserRole.SUPER_ADMIN)
  remove(@Param('id') id: string) {
    return this.triageResultsService.remove(+id);
  }
}
