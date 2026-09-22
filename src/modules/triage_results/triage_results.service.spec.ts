import { Test, TestingModule } from '@nestjs/testing';
import { TriageResultsService } from './triage_results.service';

describe('TriageResultsService', () => {
  let service: TriageResultsService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [TriageResultsService],
    }).compile();

    service = module.get<TriageResultsService>(TriageResultsService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });
});
