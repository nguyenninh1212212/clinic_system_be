import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Workbook, Row, CellValue } from 'exceljs';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import { Medicine } from './entities/medicine.entity';
import {
  CreateMedicineDto,
  MedicineQueryDto,
  UpdateMedicineDto,
} from './dto/create-medicine.dto';
import { MedicineCategory } from 'src/core/enums/commom.enum';

@Injectable()
export class MedicinesService {
  constructor(
    @InjectRepository(Medicine)
    private readonly medicineRepo: Repository<Medicine>,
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
      lowStock,
    } = query;

    const pageNumber = +page;
    const limitNumber = +limit;

    const qb = this.medicineRepo
      .createQueryBuilder('medicine')
      .leftJoin('medicine.inventories', 'inventory');

    if (search) {
      qb.andWhere(
        `(
        medicine.name ILIKE :search
        OR medicine.genericName ILIKE :search
        OR medicine.manufacturer ILIKE :search
      )`,
        {
          search: `%${search}%`,
        },
      );
    }

    if (category) {
      qb.andWhere('medicine.category = :category', {
        category,
      });
    }

    for (const [field, value] of Object.entries({
      genericName,
      unit,
      manufacturer,
      registrationNumber,
    })) {
      if (value) {
        qb.andWhere(`medicine.${field} ILIKE :${field}`, {
          [field]: `%${value}%`,
        });
      }
    }

    if (isActive !== undefined) {
      qb.andWhere('medicine.isActive = :isActive', {
        isActive: isActive === true || isActive === ('true' as any),
      });
    }

    if (lowStock !== undefined) {
      const lowStockFilter = lowStock === true || lowStock === ('true' as any);
      qb.having(
        lowStockFilter
          ? 'COALESCE(SUM(inventory.quantity), 0) <= medicine.minStockLevel'
          : 'COALESCE(SUM(inventory.quantity), 0) > medicine.minStockLevel',
      );
    }

    const count = await qb
      .clone()
      .select('medicine.id')
      .groupBy('medicine.id')
      .getRawMany();

    const result = await qb
      .select([
        'medicine.id AS id',
        'medicine.name AS name',
        'medicine.genericName AS genericName',
        'medicine.unit AS unit',
        'medicine.sellingPrice AS sellingPrice',
        'medicine.category AS category',
        'medicine.description AS description',
        'medicine.minStockLevel AS minStockLevel',
        'medicine.manufacturer AS manufacturer',
        'medicine.registrationNumber AS registrationNumber',
        'medicine.isActive AS isActive',
        'medicine.createdAt AS createdAt',
        'medicine.updatedAt AS updatedAt',
        'medicine.createdBy AS createdBy',
        'medicine.updatedBy AS updatedBy',
      ])
      .addSelect('COUNT(inventory.id)', 'totalStock')
      .groupBy('medicine.id')
      .orderBy('medicine.name', 'ASC')
      .skip((pageNumber - 1) * limitNumber)
      .take(limitNumber)
      .getRawMany();

    const total = count.length;

    return {
      data: result,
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
    });

    if (!medicine) {
      throw new NotFoundException(`Không tìm thấy thuốc ID: ${id}`);
    }

    return medicine;
  }

  async create(dto: CreateMedicineDto) {
    if ('sellingPrice' in dto)
      throw new BadRequestException('Dùng API quản lý giá bán');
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
    const requiredHeaders = [
      'name',
      'genericName',
      'unit',
      'category',
      'description',
      'minStockLevel',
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
      manufacturer: value('manufacturer') || undefined,
      registrationNumber: value('registrationNumber') || undefined,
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
      if (this.normalizeExcelText(cell.value)) hasValue = true;
    });
    return !hasValue;
  }

  async update(id: string, dto: UpdateMedicineDto) {
    if ('sellingPrice' in dto)
      throw new BadRequestException('Dùng API quản lý giá bán');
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
