import { Injectable } from '@nestjs/common';
import { CreateStockTransactionDto } from './dto/create-stock_transaction.dto';
import { UpdateStockTransactionDto } from './dto/update-stock_transaction.dto';

@Injectable()
export class StockTransactionsService {
  create(createStockTransactionDto: CreateStockTransactionDto) {
    return 'This action adds a new stockTransaction';
  }

  findAll() {
    return `This action returns all stockTransactions`;
  }

  findOne(id: number) {
    return `This action returns a #${id} stockTransaction`;
  }

  update(id: number, updateStockTransactionDto: UpdateStockTransactionDto) {
    return `This action updates a #${id} stockTransaction`;
  }

  remove(id: number) {
    return `This action removes a #${id} stockTransaction`;
  }
}
