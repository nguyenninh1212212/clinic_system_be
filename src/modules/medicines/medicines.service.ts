import { CommerceAccessService } from '../commerce/commerce-access/commerce-access.service';
import type { CommerceActor } from '../commerce/commerce-access/commerce-actor.interface';
import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Workbook, Row, CellValue } from 'exceljs';
import { InjectRepository } from '@nestjs/typeorm';
import { FindOptionsWhere, ILike, Repository } from 'typeorm';

import { Medicine } from './entities/medicine.entity';
import {
  CreateMedicineDto,
  MedicineQueryDto,
  UpdateMedicineDto,
} from './dto/create-medicine.dto';
import { MedicineCategory, ResourceType } from 'src/core/enums/commom.enum';

@Injectable()
export class MedicinesService {
  constructor(
    @InjectRepository(Medicine)
    private readonly medicineRepo: Repository<Medicine>,
    private readonly access: CommerceAccessService,
  ) {}

  async findAll(query: MedicineQueryDto) {
    const {
      page = 1,
      limit = 10,
      search,
      category,
      genericName,
      unit,
      manufacturer,
      registrationNumber,
      isActive,
    } = query;

    const pageNumber = Number(page);
    const limitNumber = Number(limit);

    const where: FindOptionsWhere<Medicine> = {
      ...(category && { category }),
      ...(genericName && { genericName: ILike(`%${genericName}%`) }),
      ...(unit && { unit: ILike(`%${unit}%`) }),
      ...(manufacturer && { manufacturer: ILike(`%${manufacturer}%`) }),
      ...(registrationNumber && {
        registrationNumber: ILike(`%${registrationNumber}%`),
      }),
      ...(isActive !== undefined && {
        isActive: String(isActive) === 'true',
      }),
    };

    const conditions: FindOptionsWhere<Medicine>[] = search
      ? [
          { ...where, name: ILike(`%${search}%`) },
          { ...where, genericName: ILike(`%${search}%`) },
          { ...where, manufacturer: ILike(`%${search}%`) },
        ]
      : [where];

    const [data, total] = await this.medicineRepo.findAndCount({
      where: conditions,
      select: {
        id: true,
        name: true,
        genericName: true,
        unit: true,
        category: true,
        description: true,
        sellingPrice: true,
        minStockLevel: true,
        manufacturer: true,
        registrationNumber: true,
        isActive: true,
      },
      order: {
        name: 'ASC',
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
    const medicine = await this.medicineRepo.findOne({
      where: { id },
      relations: {
        inventories: true,
      },
      select: {
        id: true,
        name: true,
        genericName: true,
        unit: true,
        category: true,
        description: true,
        sellingPrice: true,
        minStockLevel: true,
        manufacturer: true,
        registrationNumber: true,
        isActive: true,
        inventories: {
          id: true,
          batchNumber: true,
          expiryDate: true,
          quantity: true,
          reservedQuantity: true,
          unitCost: true,
          warehouseLocation: true,
        },
      },
    });

    if (!medicine) {
      throw new NotFoundException(`Không tìm thấy thuốc ID: ${id}`);
    }

    return medicine;
  }

  async create(dto: CreateMedicineDto, actor: CommerceActor) {
    this.assertSellingPrice(dto.sellingPrice);
    await this.access.require(actor, ResourceType.MEDICINE_PRICE, 'UPDATE');
    const existing = await this.medicineRepo.findOne({
      where: {
        name: dto.name,
      },
    });

    if (existing) {
      throw new BadRequestException(
        `Thuốc "${dto.name}" đã tồn tại trong hệ thống`,
      );
    }

    if (dto.registrationNumber) {
      const duplicate = await this.medicineRepo.findOne({
        where: {
          registrationNumber: dto.registrationNumber,
        },
      });

      if (duplicate) {
        throw new BadRequestException(
          `Số đăng ký "${dto.registrationNumber}" đã tồn tại`,
        );
      }
    }

    const medicine = this.medicineRepo.create(dto);

    const saved = await this.medicineRepo.save(medicine);

    return this.findById(saved.id);
  }

  async importFromExcel(
    buffer: ArrayBuffer,
    fileName: string,
    actor: CommerceActor,
  ) {
    await this.access.require(actor, ResourceType.MEDICINE_PRICE, 'UPDATE');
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
    const requiredHeaders = [
      'name',
      'genericName',
      'unit',
      'category',
      'description',
      'minStockLevel',
      'sellingPrice',
      'manufacturer',
      'registrationNumber',
    ];
    const missingHeaders = requiredHeaders.filter(
      (header) => !headers.has(header),
    );
    if (missingHeaders.length) {
      throw new BadRequestException(
        `Thiếu cột bắt buộc: ${missingHeaders.join(', ')}`,
      );
    }

    const medicines: CreateMedicineDto[] = [];
    const names = new Set<string>();
    const registrationNumbers = new Set<string>();

    worksheet.eachRow((row, rowNumber) => {
      if (rowNumber === 1 || this.isEmptyExcelRow(row)) return;

      const medicine = this.parseExcelMedicine(row, headers, rowNumber);
      const normalizedName = medicine.name.toLocaleLowerCase();
      if (names.has(normalizedName)) {
        throw new BadRequestException(
          `Dòng ${rowNumber}: tên thuốc bị trùng trong file`,
        );
      }
      names.add(normalizedName);

      if (medicine.registrationNumber) {
        if (registrationNumbers.has(medicine.registrationNumber)) {
          throw new BadRequestException(
            `Dòng ${rowNumber}: số đăng ký bị trùng trong file`,
          );
        }
        registrationNumbers.add(medicine.registrationNumber);
      }
      medicines.push(medicine);
    });

    if (!medicines.length) {
      throw new BadRequestException('File Excel không có dữ liệu thuốc');
    }

    await this.medicineRepo.manager.transaction(async (manager) => {
      const repo = manager.getRepository(Medicine);

      for (const medicineDto of medicines) {
        const existingMedicine = await repo.findOne({
          where: {
            name: medicineDto.name,
          },
        });

        if (existingMedicine) {
          const medicine = await repo.preload({
            id: existingMedicine.id,
            ...medicineDto,
          });

          await repo.save(medicine!);
        } else {
          await repo.save(repo.create(medicineDto));
        }
      }
    });

    return {
      imported: medicines.length,
      message: `Đã nhập ${medicines.length} thuốc từ file Excel`,
    };
  }

  private readExcelHeaders(row: Row): Map<string, number> {
    const aliases: Record<string, string> = {
      name: 'name',
      tenthuoc: 'name',

      genericname: 'genericName',
      tendoatchat: 'genericName',

      unit: 'unit',
      donvi: 'unit',

      category: 'category',
      nhomthuoc: 'category',

      description: 'description',
      mota: 'description',

      sellingprice: 'sellingPrice',
      giaban: 'sellingPrice',

      minstocklevel: 'minStockLevel',
      muctontoithieu: 'minStockLevel',

      manufacturer: 'manufacturer',
      nhasanxuat: 'manufacturer',

      registrationnumber: 'registrationNumber',
      sodangky: 'registrationNumber',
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
      const key = text
        .trim()
        .toLocaleLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[\s_-]+/g, '');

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

  private parseExcelMedicine(
    row: Row,
    headers: Map<string, number>,
    rowNumber: number,
  ): CreateMedicineDto {
    const value = (header: string) => {
      const column = headers.get(header);
      return column ? this.readExcelCellValue(row.getCell(column).value) : '';
    };
    const name = value('name');
    const unit = value('unit');
    const category = value('category').toUpperCase() as MedicineCategory;

    if (!name || !unit || !category) {
      throw new BadRequestException(
        `Dòng ${rowNumber}: name, unit và category không được để trống`,
      );
    }
    if (!Object.values(MedicineCategory).includes(category)) {
      throw new BadRequestException(
        `Dòng ${rowNumber}: category "${category}" không hợp lệ`,
      );
    }

    const sellingPriceValue = value('sellingPrice');
    if (!sellingPriceValue)
      throw new BadRequestException(
        `Dòng ${rowNumber}: sellingPrice không được để trống`,
      );
    const sellingPrice = Number(sellingPriceValue);
    this.assertSellingPrice(sellingPrice);

    const minStockLevelValue = value('minStockLevel');
    const minStockLevel = minStockLevelValue
      ? Number(minStockLevelValue)
      : undefined;
    if (
      minStockLevelValue &&
      (minStockLevel === undefined ||
        !Number.isInteger(minStockLevel) ||
        minStockLevel < 0)
    ) {
      throw new BadRequestException(
        `Dòng ${rowNumber}: minStockLevel phải là số nguyên không âm`,
      );
    }

    return {
      name,
      unit,
      category,
      genericName: value('genericName') || undefined,
      description: value('description') || undefined,
      minStockLevel,
      sellingPrice,
      manufacturer: value('manufacturer') || undefined,
      registrationNumber: value('registrationNumber') || undefined,
    };
  }

  private assertSellingPrice(value: unknown): asserts value is number {
    if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
      throw new BadRequestException('Giá bán bắt buộc và phải là số không âm');
    }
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
      if (this.normalizeExcelText(cell.value)) hasValue = true;
    });
    return !hasValue;
  }

  async update(id: string, dto: UpdateMedicineDto) {
    const existing = await this.medicineRepo.findOne({
      where: { id },
    });

    if (!existing) {
      throw new NotFoundException(`Không tìm thấy thuốc ID: ${id}`);
    }

    await this.medicineRepo.update(id, dto);

    return this.findById(id);
  }

  async remove(id: string) {
    const existing = await this.medicineRepo.findOne({
      where: { id },
      relations: {
        inventories: true,
      },
    });

    if (!existing) {
      throw new NotFoundException(`Không tìm thấy thuốc ID: ${id}`);
    }

    if (existing.inventories?.length) {
      throw new BadRequestException(
        `Không thể xóa thuốc đang có ${existing.inventories.length} lô tồn kho`,
      );
    }

    await this.medicineRepo.delete(id);
  }
}
