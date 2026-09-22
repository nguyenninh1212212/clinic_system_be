import { Injectable } from '@nestjs/common';
import { CreateTriageResultDto } from './dto/create-triage_result.dto';
import { UpdateTriageResultDto } from './dto/update-triage_result.dto';

@Injectable()
export class TriageResultsService {
  create(createTriageResultDto: CreateTriageResultDto) {
    return 'This action adds a new triageResult';
  }

  findAll() {
    return `This action returns all triageResults`;
  }

  findOne(id: number) {
    return `This action returns a #${id} triageResult`;
  }

  update(id: number, updateTriageResultDto: UpdateTriageResultDto) {
    return `This action updates a #${id} triageResult`;
  }

  remove(id: number) {
    return `This action removes a #${id} triageResult`;
  }
}
