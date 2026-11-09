import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { JwtService } from '@nestjs/jwt';
import { TriageResultsService } from './triage_results.service';
import { TriageResultsController } from './triage_results.controller';
import { TriageResult } from './entities/triage_result.entity';

@Module({
  imports: [TypeOrmModule.forFeature([TriageResult])],
  controllers: [TriageResultsController],
  providers: [TriageResultsService, JwtService],
  exports: [TriageResultsService],
})
export class TriageResultsModule {}
