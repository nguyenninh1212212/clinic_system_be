import { Controller, Get, Post, Body, Patch, Param, Delete } from '@nestjs/common';
import { TriageResultsService } from './triage_results.service';
import { CreateTriageResultDto } from './dto/create-triage_result.dto';
import { UpdateTriageResultDto } from './dto/update-triage_result.dto';

@Controller('triage-results')
export class TriageResultsController {
  constructor(private readonly triageResultsService: TriageResultsService) { }

  @Post()
  create(@Body() createTriageResultDto: CreateTriageResultDto) {
    return this.triageResultsService.create(createTriageResultDto);
  }

  @Get()
  findAll() {
    return this.triageResultsService.findAll();
  }

  @Get(':id')
  findOne(@Param('id') id: string) {
    return this.triageResultsService.findById(+id);
  }

  @Patch(':id')
  update(@Param('id') id: string, @Body() updateTriageResultDto: UpdateTriageResultDto) {
    return this.triageResultsService.update(+id, updateTriageResultDto);
  }

  @Delete(':id')
  remove(@Param('id') id: string) {
    return this.triageResultsService.remove(+id);
  }
}
