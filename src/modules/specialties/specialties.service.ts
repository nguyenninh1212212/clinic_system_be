import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Specialty } from './entities/specialty.entity';
import { CreateSpecialtyDto, SpecialtyQueryDto, UpdateSpecialtyDto } from './dto/create-specialty.dto';
import { ApiResponse } from 'src/core/base/api-response';

@Injectable()
export class SpecialtiesService {
  constructor(
    @InjectRepository(Specialty)
    private readonly specialtyRepo: Repository<Specialty>,
  ) {}

 private baseQuery() {
  return this.specialtyRepo
    .createQueryBuilder('specialty')
    .leftJoin('specialty.doctors', 'doctor')
    .addSelect('COUNT(doctor.id)', 'doctorCount')
    .groupBy('specialty.id');
}

  async findAll(query: SpecialtyQueryDto) {
    const { page = 1, limit = 10, search } = query;
    const qb = this.baseQuery();
    if (search) {
      qb.andWhere('LOWER(specialty.name) LIKE :search', { search: `%${search.toLowerCase()}%` });
    }
    const total = await qb.getCount();
    const data = await qb.orderBy('specialty.name', 'ASC').skip((+page - 1) * +limit).take(+limit).getMany();
    return { data, pagination: { page: +page, limit: +limit, total, totalPages: Math.ceil(total / +limit) } };
  }

  async findAllSimple() {
    return this.specialtyRepo.find({ order: { name: 'ASC' } });
  }

  async findById(id: number) {
    const specialty = await this.baseQuery().where('specialty.id = :id', { id }).getOne();
    if (!specialty) throw new NotFoundException(`Không tìm thấy chuyên khoa ID: ${id}`);
    return specialty;
  }

  async create(dto: CreateSpecialtyDto) {
    const existing = await this.specialtyRepo.findOne({ where: { name: dto.name } });
    if (existing) throw new ConflictException(`Chuyên khoa "${dto.name}" đã tồn tại`);
    const saved = await this.specialtyRepo.save(this.specialtyRepo.create(dto));
    return this.findById(saved.id);
  }

  async update(id: number, dto: UpdateSpecialtyDto) {
    const existing = await this.specialtyRepo.findOne({ where: { id } });
    if (!existing) throw new NotFoundException(`Không tìm thấy chuyên khoa ID: ${id}`);
    if (dto.name && dto.name !== existing.name) {
      const dup = await this.specialtyRepo.findOne({ where: { name: dto.name } });
      if (dup) throw new ConflictException(`Tên chuyên khoa "${dto.name}" đã tồn tại`);
    }
    await this.specialtyRepo.update(id, dto);
    return this.findById(id);
  }

  async remove(id: number) {
    const existing = await this.specialtyRepo.findOne({ where: { id }, relations: { doctors: true } });
    if (!existing) throw new NotFoundException(`Không tìm thấy chuyên khoa ID: ${id}`);
    if (existing.doctors?.length) {
      throw new BadRequestException(`Không thể xóa chuyên khoa đang có ${existing.doctors.length} bác sĩ`);
    }
    await this.specialtyRepo.delete(id);
  }
}
