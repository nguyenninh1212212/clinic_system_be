import {
  BadRequestException,
  ForbiddenException,
  ValidationPipe,
} from '@nestjs/common';
import { validate } from 'class-validator';
import { Workbook } from 'exceljs';
import { Repository } from 'typeorm';
import { MedicineCategory, UserRole } from 'src/core/enums/commom.enum';
import { AccountType } from 'src/core/identity/account-type';
import { CommerceAccessService } from '../commerce/commerce-access/commerce-access.service';
import type { CommerceActor } from '../commerce/commerce-access/commerce-actor.interface';
import { CreateMedicineDto } from './dto/create-medicine.dto';
import { Medicine } from './entities/medicine.entity';
import { MedicinesService } from './medicines.service';

jest.mock('@nestjs/typeorm', () => ({
  InjectRepository: () => () => undefined,
}));

const actor: CommerceActor = {
  id: 'staff-id',
  role: UserRole.ADMIN,
  accountType: AccountType.STAFF,
};
const metadata = {
  name: 'Medicine',
  unit: 'viên',
  category: MedicineCategory.OTHER,
};

describe('Required medicine selling price', () => {
  let service: MedicinesService;
  let repository: {
    findOne: jest.Mock;
    create: jest.Mock;
    save: jest.Mock;
    manager: { transaction: jest.Mock };
  };
  let access: { require: jest.Mock };
  beforeEach(() => {
    access = { require: jest.fn().mockResolvedValue(undefined) };
    repository = {
      findOne: jest.fn().mockResolvedValue(null),
      create: jest.fn((dto) => ({ ...dto, id: 'medicine-id' })),
      save: jest.fn(async (entity) => entity),
      manager: { transaction: jest.fn() },
    };
    repository.manager.transaction.mockImplementation(async (callback) =>
      callback({ getRepository: () => repository }),
    );
    service = new MedicinesService(
      repository as unknown as Repository<Medicine>,
      access as unknown as CommerceAccessService,
    );
  });
  it.each([undefined, null, '', ' ', -1, '1000', NaN, Infinity])(
    'rejects missing, empty or invalid price %s',
    async (value) => {
      const dto = Object.assign(new CreateMedicineDto(), metadata, {
        sellingPrice: value,
      });
      expect(
        (await validate(dto)).some(
          (error) => error.property === 'sellingPrice',
        ),
      ).toBe(true);
      await expect(service.create(dto, actor)).rejects.toBeInstanceOf(
        BadRequestException,
      );
      expect(repository.save).not.toHaveBeenCalled();
    },
  );
  it.each([0, 10000])(
    'accepts and persists the initial selling price %s',
    async (sellingPrice) => {
      const dto: CreateMedicineDto = { ...metadata, sellingPrice };
      expect(
        await validate(Object.assign(new CreateMedicineDto(), dto)),
      ).toHaveLength(0);
      repository.findOne
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce({ ...dto, id: 'medicine-id' });
      const result = await service.create(dto, actor);
      expect(access.require).toHaveBeenCalledWith(
        actor,
        'MEDICINE_PRICE',
        'UPDATE',
      );
      expect(repository.save).toHaveBeenCalledWith(
        expect.objectContaining({ sellingPrice }),
      );
      expect(result.sellingPrice).toBe(sellingPrice);
    },
  );
  it('enforces the required price through the controller validation pipe', async () => {
    const pipe = new ValidationPipe({
      transform: true,
      whitelist: true,
      forbidNonWhitelisted: true,
    });
    await expect(
      pipe.transform(metadata, { type: 'body', metatype: CreateMedicineDto }),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      pipe.transform(
        { ...metadata, sellingPrice: 0 },
        { type: 'body', metatype: CreateMedicineDto },
      ),
    ).resolves.toMatchObject({ sellingPrice: 0 });
  });
  it('does not allow initial pricing to bypass medicine price permissions', async () => {
    access.require.mockRejectedValue(new ForbiddenException());
    await expect(
      service.create({ ...metadata, sellingPrice: 1000 }, actor),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(repository.save).not.toHaveBeenCalled();
  });
  async function workbook(
    price: unknown,
    includeColumn = true,
  ): Promise<ArrayBuffer> {
    const file = new Workbook();
    const sheet = file.addWorksheet('Medicines');
    const headers = [
      'name',
      'genericName',
      'unit',
      'category',
      'description',
      'minStockLevel',
      'manufacturer',
      'registrationNumber',
    ];
    const row = [
      'Medicine',
      'Generic',
      'viên',
      'OTHER',
      'Description',
      10,
      'Manufacturer',
      'VN-123',
    ];
    sheet.addRow(includeColumn ? [...headers, 'sellingPrice'] : headers);
    sheet.addRow(includeColumn ? [...row, price] : row);
    return new Uint8Array(await file.xlsx.writeBuffer()).buffer;
  }
  it('requires the sellingPrice column when importing medicines', async () => {
    await expect(
      service.importFromExcel(
        await workbook(undefined, false),
        'medicines.xlsx',
        actor,
      ),
    ).rejects.toThrow('sellingPrice');
    expect(repository.manager.transaction).not.toHaveBeenCalled();
  });
  it('rejects an empty price cell instead of treating it as zero', async () => {
    await expect(
      service.importFromExcel(await workbook(''), 'medicines.xlsx', actor),
    ).rejects.toThrow('sellingPrice không được để trống');
    expect(repository.save).not.toHaveBeenCalled();
  });
  it('accepts a zero price from Excel and retains the pricing permission check', async () => {
    await expect(
      service.importFromExcel(await workbook(0), 'medicines.xlsx', actor),
    ).resolves.toMatchObject({ imported: 1 });
    expect(access.require).toHaveBeenCalledWith(
      actor,
      'MEDICINE_PRICE',
      'UPDATE',
    );
    expect(repository.save).toHaveBeenCalledWith(
      expect.objectContaining({ sellingPrice: 0 }),
    );
  });
});
