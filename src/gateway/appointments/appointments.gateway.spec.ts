import { Test, TestingModule } from '@nestjs/testing';
import { AppointmentsGateway } from './appointments.gateway';
import { AppointmentsService } from './appointments.service';

describe('AppointmentsGateway', () => {
  let gateway: AppointmentsGateway;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [AppointmentsGateway, AppointmentsService],
    }).compile();

    gateway = module.get<AppointmentsGateway>(AppointmentsGateway);
  });

  it('should be defined', () => {
    expect(gateway).toBeDefined();
  });
});
