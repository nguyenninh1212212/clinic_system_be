import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { FindOptionsWhere, ILike, Repository } from 'typeorm';

import { Medicine } from './entities/medicine.entity';
import {
  CreateMedicineDto,
  MedicineQueryDto,
  UpdateMedicineDto,
} from './dto/create-medicine.dto';

@Injectable()
export class MedicinesService {
  constructor(
    @InjectRepository(Medicine)
    private readonly medicineRepo: Repository<Medicine>,
  ) { }

  async findAll(query: MedicineQueryDto) {
    const {
      page = 1,
      limit = 10,
      search,
      category,
    } = query;

    const pageNumber = +page;
    const limitNumber = +limit;

    const where: FindOptionsWhere<Medicine>[] = [];

    if (search) {
      where.push(
        {
          name: ILike(`%${search}%`),
        },
        {
          genericName: ILike(`%${search}%`),
        },
        {
          manufacturer: ILike(`%${search}%`),
        },
      );
    }

    if (category) {
      if (where.length) {
        where.forEach((item) => {
          item.category = category;
        });
      } else {
        where.push({
          category,
        });
      }
    }

    const [data, total] = await this.medicineRepo.findAndCount({
      where: where.length ? where : undefined,
      relations: {
        inventories: true,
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
    });

    if (!medicine) {
      throw new NotFoundException(
        `Không tìm thấy thuốc ID: ${id}`,
      );
    }

    return medicine;
  }

  async create(dto: CreateMedicineDto) {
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

  async update(id: string, dto: UpdateMedicineDto) {
    const existing = await this.medicineRepo.findOne({
      where: { id },
    });

    if (!existing) {
      throw new NotFoundException(
        `Không tìm thấy thuốc ID: ${id}`,
      );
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
      throw new NotFoundException(
        `Không tìm thấy thuốc ID: ${id}`,
      );
    }

    if (existing.inventories?.length) {
      throw new BadRequestException(
        `Không thể xóa thuốc đang có ${existing.inventories.length} lô tồn kho`,
      );
    }

    await this.medicineRepo.delete(id);
  }
}