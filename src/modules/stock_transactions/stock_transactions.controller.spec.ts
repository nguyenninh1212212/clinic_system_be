import { Test, TestingModule } from '@nestjs/testing';
import { StockTransactionsController } from './stock_transactions.controller';
import { StockTransactionsService } from './stock_transactions.service';

describe('StockTransactionsController', () => {
  let controller: StockTransactionsController;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [StockTransactionsController],
      providers: [StockTransactionsService],
    }).compile();

    controller = module.get<StockTransactionsController>(
      StockTransactionsController,
    );
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });
});
