import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { InventoryService } from './inventory.service';
import { Inventory } from './entities/inventory.entity';
import { Medicine } from '../medicines/entities/medicine.entity';

describe('InventoryService', () => {
  let service: InventoryService;

  const inventoryRepo = {
    findAndCount: jest.fn(),
    findOne: jest.fn(),
    create: jest.fn(),
    save: jest.fn(),
    update: jest.fn(),
    delete: jest.fn(),
    manager: {
      transaction: jest.fn(),
    },
  };

  const medicineRepo = {
    findOne: jest.fn(),
    find: jest.fn(),
  };

  beforeEach(async () => {
    jest.clearAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        InventoryService,
        { provide: getRepositoryToken(Inventory), useValue: inventoryRepo },
        { provide: getRepositoryToken(Medicine), useValue: medicineRepo },
      ],
    }).compile();

    service = module.get<InventoryService>(InventoryService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  it('should export inventory data to excel buffer', async () => {
    inventoryRepo.findAndCount.mockResolvedValue([
      [
        {
          id: 'inventory-1',
          medicineId: 'medicine-1',
          warehouseLocation: 'KHO-A1',
          batchNumber: 'LOT-001',
          expiryDate: new Date('2026-12-31'),
          quantity: 20,
          unitCost: 10000,
          medicine: {
            name: 'Paracetamol',
            genericName: 'Paracetamol',
            unit: 'viên',
            minStockLevel: 10,
            registrationNumber: 'REG-001',
            manufacturer: 'ABC',
          },
        },
      ],
      1,
    ]);

    const buffer = await service.exportToExcel();

    expect(Buffer.isBuffer(buffer)).toBe(true);
    expect(buffer.length).toBeGreaterThan(0);
  });

  it('should reject empty excel file import', async () => {
    await expect(
      service.importFromExcel(
        new TextEncoder().encode('not-a-valid-xlsx').buffer,
        'test.txt',
      ),
    ).rejects.toThrow('Chỉ hỗ trợ file Excel có định dạng .xlsx');
  });
});
