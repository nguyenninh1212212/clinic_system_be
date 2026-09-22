import { PartialType } from '@nestjs/mapped-types';
import { CreateTriageResultDto } from './create-triage_result.dto';

export class UpdateTriageResultDto extends PartialType(CreateTriageResultDto) {}
