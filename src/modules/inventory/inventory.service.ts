import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Workbook, Row, CellValue } from 'exceljs';
import { Between, FindOptionsWhere, ILike, Repository } from 'typeorm';
import { Medicine } from '../medicines/entities/medicine.entity';
import { Inventory } from './entities/inventory.entity';
import {
  CreateInventoryDto,
  InventoryQueryDto,
  UpdateInventoryDto,
} from './dto/create-inventory.dto';

interface ImportInventoryRow {
  medicineId?: string;
  medicineName?: string;
  warehouseLocation?: string;
  batchNumber?: string;
  expiryDate?: string;
  quantity: number;
  unitCost?: number;
}

@Injectable()
export class InventoryService {
  constructor(
    @InjectRepository(Inventory)
    private readonly inventoryRepo: Repository<Inventory>,
    @InjectRepository(Medicine)
    private readonly medicineRepo: Repository<Medicine>,
  ) {}

  async getChartData() {
    const [summary, medicineRows] = await Promise.all([
      this.inventoryRepo
        .createQueryBuilder('inventory')
        .select('COUNT(*)', 'batches')
        .addSelect('COALESCE(SUM(inventory.quantity), 0)', 'quantity')
        .addSelect(
          'COALESCE(SUM(inventory.quantity * inventory.unit_cost), 0)',
          'stockValue',
        )
        .addSelect(
          'COUNT(*) FILTER (WHERE inventory.expiry_date < CURRENT_DATE)',
          'expiredBatches',
        )
        .addSelect(
          'COUNT(*) FILTER (WHERE inventory.expiry_date >= CURRENT_DATE AND inventory.expiry_date <= CURRENT_DATE + 30)',
          'expiringWithin30Days',
        )
        .getRawOne<{
          batches: string;
          quantity: string;
          stockValue: string;
          expiredBatches: string;
          expiringWithin30Days: string;
        }>(),
      this.inventoryRepo
        .createQueryBuilder('inventory')
        .innerJoin('inventory.medicine', 'medicine')
        .select('inventory.medicine_id', 'medicineId')
        .addSelect('medicine.name', 'medicineName')
        .addSelect('SUM(inventory.quantity)', 'quantity')
        .addSelect(
          'SUM(inventory.quantity * inventory.unit_cost)',
          'stockValue',
        )
        .groupBy('inventory.medicine_id')
        .addGroupBy('medicine.name')
        .orderBy('SUM(inventory.quantity)', 'ASC')
        .limit(10)
        .getRawMany<{
          medicineId: string;
          medicineName: string;
          quantity: string;
          stockValue: string;
        }>(),
    ]);

    return {
      summary: {
        batches: Number(summary?.batches ?? 0),
        quantity: Number(summary?.quantity ?? 0),
        stockValue: Number(summary?.stockValue ?? 0),
        expiredBatches: Number(summary?.expiredBatches ?? 0),
        expiringWithin30Days: Number(summary?.expiringWithin30Days ?? 0),
      },
      lowestStockByMedicine: medicineRows.map((row) => ({
        medicineId: row.medicineId,
        medicineName: row.medicineName,
        quantity: Number(row.quantity),
        stockValue: Number(row.stockValue),
      })),
    };
  }

  async findAll(query: InventoryQueryDto) {
    const {
      page = 1,
      limit = 10,
      medicineId,
      batchNumber,
      warehouseLocation,
      expiryFrom,
      expiryTo,
      quantity,
      expiringSoon,
      lowStock,
    } = query;

    const pageNumber = Number(page);
    const limitNumber = Number(limit);

    const where: FindOptionsWhere<Inventory> = {};

    if (medicineId) {
      where.medicineId = medicineId;
    }
    if (batchNumber) where.batchNumber = ILike(`%${batchNumber}%`);
    if (warehouseLocation)
      where.warehouseLocation = ILike(`%${warehouseLocation}%`);
    if (quantity !== undefined) where.quantity = quantity;

    if (expiringSoon === true || expiringSoon === ('true' as any)) {
      const now = new Date();
      const future = new Date();
      future.setDate(future.getDate() + 30);
      where.expiryDate = Between(now, future);
    }

    if (expiryFrom || expiryTo) {
      where.expiryDate = Between(
        expiryFrom ? new Date(expiryFrom) : new Date(0),
        expiryTo
          ? new Date(`${expiryTo}T23:59:59.999`)
          : new Date('9999-12-31'),
      );
    }

    if (lowStock === true || lowStock === ('true' as any)) {
      where.quantity = 0;
    }

    const [data, total] = await this.inventoryRepo.findAndCount({
      where,
      select: {
        id: true,
        batchNumber: true,
        expiryDate: true,
        quantity: true,
        unitCost: true,
        medicineId: true,
        medicine: {
          name: true,
          genericName: true,
          unit: true,
          minStockLevel: true,
          registrationNumber: true,
          manufacturer: true,
          sellingPrice: true,
        },
      },
      relations: {
        medicine: true,
      },
      order: {
        expiryDate: 'ASC',
      },
      skip: (pageNumber - 1) * limitNumber,
      take: limitNumber,
    });

    return {
      data,
      pagination: {
        page: pageNumber,
        limit: limitNumber,
        total,
        totalPages: Math.ceil(total / limitNumber),
      },
    };
  }

  async findById(id: string) {
    const inventory = await this.inventoryRepo.findOne({
      where: { id },
      relations: { medicine: true, transactions: true },
    });
    if (!inventory)
      throw new NotFoundException(`Không tìm thấy lô hàng ID: ${id}`);
    return inventory;
  }

  async create(dto: CreateInventoryDto) {
    if ('reservedQuantity' in dto)
      throw new BadRequestException('Không được thay đổi số lượng giữ hàng');
    const saved = await this.inventoryRepo.save(
      this.inventoryRepo.create({
        ...dto,
        expiryDate: dto.expiryDate ? new Date(dto.expiryDate) : undefined,
      }),
    );
    return this.findById(saved.id);
  }

  async update(id: string, dto: UpdateInventoryDto) {
    if ('reservedQuantity' in dto)
      throw new BadRequestException('Không được thay đổi số lượng giữ hàng');
    const existing = await this.inventoryRepo.findOne({ where: { id } });
    if (!existing)
      throw new NotFoundException(`Không tìm thấy lô hàng ID: ${id}`);
    await this.inventoryRepo.update(id, dto);
    return this.findById(id);
  }

  async adjustStock(id: string, delta: number) {
    if (!Number.isSafeInteger(delta)) {
      throw new BadRequestException('Số lượng điều chỉnh không hợp lệ');
    }

    const result = await this.inventoryRepo
      .createQueryBuilder()
      .update()
      .set({
        quantity: () => 'quantity + :delta',
        updatedAt: () => 'CURRENT_TIMESTAMP',
      })
      .where('id = :id', { id })
      .andWhere('quantity + :delta >= reserved_quantity')
      .setParameter('delta', delta)
      .execute();

    if (!result.affected) {
      throw new BadRequestException(
        'Lô không tồn tại hoặc không đủ tồn kho chưa giữ',
      );
    }

    return this.findById(id);
  }

  async remove(id: string) {
    const existing = await this.inventoryRepo.findOne({
      where: { id },
      relations: { transactions: true },
    });
    if (!existing)
      throw new NotFoundException(`Không tìm thấy lô hàng ID: ${id}`);
    if (existing.transactions?.length) {
      throw new BadRequestException(
        `Không thể xóa lô hàng đã có ${existing.transactions.length} giao dịch`,
      );
    }
    await this.inventoryRepo.delete(id);
  }

  async exportToExcel(id?: string) {
    const inventories = id
      ? [await this.findById(id)]
      : (await this.findAll({ page: 1, limit: Number.MAX_SAFE_INTEGER })).data;

    if (!inventories.length) {
      throw new NotFoundException('Không có dữ liệu tồn kho để xuất');
    }

    const workbook = new Workbook();
    const worksheet = workbook.addWorksheet('Inventory');
    worksheet.columns = [
      { header: 'medicineId', key: 'medicineId', width: 38 },
      { header: 'medicineName', key: 'medicineName', width: 26 },
      { header: 'warehouseLocation', key: 'warehouseLocation', width: 18 },
      { header: 'batchNumber', key: 'batchNumber', width: 18 },
      { header: 'expiryDate', key: 'expiryDate', width: 16 },
      { header: 'quantity', key: 'quantity', width: 12 },
      { header: 'unitCost', key: 'unitCost', width: 16 },
      { header: 'manufacturer', key: 'manufacturer', width: 24 },
      { header: 'registrationNumber', key: 'registrationNumber', width: 22 },
    ];

    for (const inventory of inventories) {
      worksheet.addRow({
        medicineId: inventory.medicineId,
        medicineName: inventory.medicine?.name ?? '',
        warehouseLocation: inventory.warehouseLocation ?? '',
        batchNumber: inventory.batchNumber ?? '',
        expiryDate: inventory.expiryDate
          ? new Date(inventory.expiryDate).toISOString().slice(0, 10)
          : '',
        quantity: Number(inventory.quantity ?? 0),
        unitCost: Number(inventory.unitCost ?? 0),
        manufacturer: inventory.medicine?.manufacturer ?? '',
        registrationNumber: inventory.medicine?.registrationNumber ?? '',
      });
    }

    worksheet.getRow(1).font = { bold: true };
    return Buffer.from(await workbook.xlsx.writeBuffer());
  }

  async importFromExcel(buffer: ArrayBuffer, fileName: string) {
    if (!/\.xlsx$/i.test(fileName)) {
      throw new BadRequestException('Chỉ hỗ trợ file Excel có định dạng .xlsx');
    }

    const workbook = new Workbook();
    try {
      await workbook.xlsx.load(buffer);
    } catch {
      throw new BadRequestException(
        'File Excel không hợp lệ hoặc không thể đọc được',
      );
    }

    const worksheet = workbook.worksheets[0];
    if (!worksheet) {
      throw new BadRequestException('File Excel không có worksheet');
    }

    const headers = this.readExcelHeaders(worksheet.getRow(1));
    const requiredHeaders = ['medicineId', 'quantity'];
    const missingHeaders = requiredHeaders.filter(
      (header) => !headers.has(header),
    );
    if (missingHeaders.length) {
      throw new BadRequestException(
        `Thiếu cột bắt buộc: ${missingHeaders.join(', ')}`,
      );
    }

    const rows: ImportInventoryRow[] = [];
    worksheet.eachRow((row, rowNumber) => {
      if (rowNumber === 1 || this.isEmptyExcelRow(row)) return;
      rows.push(this.parseExcelInventoryRow(row, headers, rowNumber));
    });

    if (!rows.length) {
      throw new BadRequestException('File Excel không có dữ liệu tồn kho');
    }

    const medicines = await this.medicineRepo.find({
      where: rows
        .filter((row) => row.medicineName)
        .map((row) => ({ name: row.medicineName as string })),
    });
    const medicineByName = new Map(
      medicines.map((medicine) => [
        medicine.name.toLocaleLowerCase(),
        medicine,
      ]),
    );

    const created = await this.inventoryRepo.manager.transaction(
      async (manager) => {
        const repo = manager.getRepository(Inventory);
        const saved: Inventory[] = [];

        for (const [index, row] of rows.entries()) {
          let medicineId = row.medicineId;

          if (!medicineId && row.medicineName) {
            const medicine = medicineByName.get(
              row.medicineName.toLocaleLowerCase(),
            );
            if (!medicine) {
              throw new BadRequestException(
                `Dòng ${index + 2}: không tìm thấy thuốc "${row.medicineName}"`,
              );
            }
            medicineId = medicine.id;
          }

          if (!medicineId) {
            throw new BadRequestException(
              `Dòng ${index + 2}: phải có medicineId hoặc medicineName`,
            );
          }

          const medicine = await this.medicineRepo.findOne({
            where: { id: medicineId },
          });
          if (!medicine) {
            throw new BadRequestException(
              `Dòng ${index + 2}: không tìm thấy thuốc ID "${medicineId}"`,
            );
          }

          const inventory = repo.create({
            medicineId,
            warehouseLocation: row.warehouseLocation || undefined,
            batchNumber: row.batchNumber || undefined,
            expiryDate: row.expiryDate ? new Date(row.expiryDate) : undefined,
            quantity: row.quantity,
            unitCost: row.unitCost ?? 0,
          });

          saved.push(await repo.save(inventory));
        }

        return saved;
      },
    );

    return {
      imported: created.length,
      message: `Đã nhập ${created.length} lô tồn kho từ file Excel`,
    };
  }

  private readExcelHeaders(row: Row): Map<string, number> {
    const aliases: Record<string, string> = {
      medicineid: 'medicineId',
      medicine: 'medicineId',
      madonthuoc: 'medicineId',
      medicinename: 'medicineName',
      tenthuoc: 'medicineName',
      warehouselocation: 'warehouseLocation',
      kho: 'warehouseLocation',
      batchnumber: 'batchNumber',
      lot: 'batchNumber',
      batch: 'batchNumber',
      expirydate: 'expiryDate',
      handung: 'expiryDate',
      quantity: 'quantity',
      soluong: 'quantity',
      unitcost: 'unitCost',
      dongia: 'unitCost',
      gia: 'unitCost',
    };

    const headers = new Map<string, number>();
    row.eachCell((cell, colNumber) => {
      const value = cell.value;

      const text =
        value == null
          ? ''
          : typeof value === 'object'
            ? JSON.stringify(value)
            : String(value);
      const key = this.normalizeExcelText(String(text));
      const normalizedHeader = aliases[key];
      if (!normalizedHeader) {
        return;
      }
      if (headers.has(normalizedHeader)) {
        throw new BadRequestException(
          `File Excel có nhiều cột ánh xạ tới "${normalizedHeader}"`,
        );
      }
      headers.set(normalizedHeader, colNumber);
    });

    return headers;
  }

  private parseExcelInventoryRow(
    row: Row,
    headers: Map<string, number>,
    rowNumber: number,
  ): ImportInventoryRow {
    const value = (header: string) => {
      const column = headers.get(header);
      return column ? this.readExcelCellValue(row.getCell(column).value) : '';
    };

    const medicineId = value('medicineId');
    const medicineName = value('medicineName');
    const quantityText = value('quantity');
    const quantity = Number(quantityText);

    if (!medicineId && !medicineName) {
      throw new BadRequestException(
        `Dòng ${rowNumber}: phải có medicineId hoặc medicineName`,
      );
    }
    if (
      !quantityText ||
      Number.isNaN(quantity) ||
      !Number.isInteger(quantity) ||
      quantity < 0
    ) {
      throw new BadRequestException(
        `Dòng ${rowNumber}: quantity phải là số nguyên không âm`,
      );
    }

    const unitCostText = value('unitCost');
    const unitCost = unitCostText ? Number(unitCostText) : undefined;
    if (
      unitCostText &&
      (unitCost === undefined || Number.isNaN(unitCost) || unitCost < 0)
    ) {
      throw new BadRequestException(
        `Dòng ${rowNumber}: unitCost phải là số >= 0`,
      );
    }

    const expiryDate = value('expiryDate');
    if (expiryDate && Number.isNaN(new Date(expiryDate).getTime())) {
      throw new BadRequestException(
        `Dòng ${rowNumber}: expiryDate không hợp lệ`,
      );
    }

    return {
      medicineId: medicineId || undefined,
      medicineName: medicineName || undefined,
      warehouseLocation: value('warehouseLocation') || undefined,
      batchNumber: value('batchNumber') || undefined,
      expiryDate: expiryDate || undefined,
      quantity,
      unitCost,
    };
  }

  private normalizeExcelText(value: unknown): string {
    if (value === null || value === undefined) return '';
    const result =
      typeof value === 'object' && value !== null && 'result' in value
        ? value.result
        : value;

    const text =
      result == null
        ? ''
        : typeof result === 'string'
          ? result
          : typeof result === 'number' || typeof result === 'boolean'
            ? String(result)
            : (JSON.stringify(result) ?? '');
    return text
      .trim()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/đ/g, 'd')
      .replace(/Đ/g, 'D')
      .replace(/[\s_-]+/g, '')
      .toLowerCase();
  }

  private readExcelCellValue(value: CellValue): string {
    if (value == null) return '';

    if (typeof value === 'string') return value.trim();

    if (typeof value === 'number' || typeof value === 'boolean') {
      return String(value);
    }

    if (value instanceof Date) {
      return value.toISOString();
    }

    if ('result' in value) {
      return this.readExcelCellValue(value.result);
    }

    if ('richText' in value) {
      return value.richText
        .map(({ text }) => text)
        .join('')
        .trim();
    }

    if ('text' in value) {
      return value.text.trim();
    }

    if ('error' in value) {
      return value.error;
    }

    return '';
  }

  private isEmptyExcelRow(row: Row): boolean {
    let hasValue = false;
    row.eachCell((cell) => {
      if (this.normalizeExcelText(cell.value)) {
        hasValue = true;
      }
    });
    return !hasValue;
  }
}
