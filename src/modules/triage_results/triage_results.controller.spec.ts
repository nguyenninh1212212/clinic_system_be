import { Test, TestingModule } from '@nestjs/testing';
import { TriageResultsController } from './triage_results.controller';
import { TriageResultsService } from './triage_results.service';

describe('TriageResultsController', () => {
  let controller: TriageResultsController;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [TriageResultsController],
      providers: [TriageResultsService],
    }).compile();

    controller = module.get<TriageResultsController>(TriageResultsController);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });
});
