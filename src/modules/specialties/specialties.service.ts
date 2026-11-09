import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { ILike, Repository } from 'typeorm';
import { Specialty } from './entities/specialty.entity';
import {
  CreateSpecialtyDto,
  SpecialtyQueryDto,
  UpdateSpecialtyDto,
} from './dto/create-specialty.dto';

@Injectable()
export class SpecialtiesService {
  constructor(
    @InjectRepository(Specialty)
    private readonly specialtyRepo: Repository<Specialty>,
  ) {}

  async findAll(query: SpecialtyQueryDto) {
    const { page = 1, limit = 10, search, isActive } = query;

    const activeFilter =
      isActive === undefined
        ? {}
        : { isActive: isActive === true || isActive === ('true' as any) };

    const [data, total] = await this.specialtyRepo.findAndCount({
      where: search
        ? [
            { name: ILike(`%${search}%`), ...activeFilter },
            { description: ILike(`%${search}%`), ...activeFilter },
          ]
        : activeFilter,
      select: {
        id: true,
        name: true,
        description: true,
        iconUrl: true,
        isActive: true,
      },
      order: { name: 'ASC' },
      skip: (+page - 1) * +limit,
      take: +limit,
    });

    return {
      data,
      pagination: {
        page: +page,
        limit: +limit,
        total,
        totalPages: Math.ceil(total / +limit),
      },
    };
  }

  async findAllSimple() {
    return this.specialtyRepo.find({
      select: { id: true, name: true, iconUrl: true },
      order: { name: 'ASC' },
    });
  }

  async findById(id: number) {
    const specialty = await this.specialtyRepo.findOne({ where: { id } });
    if (!specialty)
      throw new NotFoundException(`Không tìm thấy chuyên khoa ID: ${id}`);
    return specialty;
  }

  async create(dto: CreateSpecialtyDto) {
    const existing = await this.specialtyRepo.findOne({
      where: { name: dto.name },
    });
    if (existing)
      throw new ConflictException(`Chuyên khoa "${dto.name}" đã tồn tại`);
    return this.specialtyRepo.save(this.specialtyRepo.create(dto));
  }

  async update(id: number, dto: UpdateSpecialtyDto) {
    const existing = await this.specialtyRepo.findOne({ where: { id } });
    if (!existing)
      throw new NotFoundException(`Không tìm thấy chuyên khoa ID: ${id}`);
    if (dto.name && dto.name !== existing.name) {
      const dup = await this.specialtyRepo.findOne({
        where: { name: dto.name },
      });
      if (dup)
        throw new ConflictException(`Tên chuyên khoa "${dto.name}" đã tồn tại`);
    }
    await this.specialtyRepo.update(id, dto);
    return this.findById(id);
  }

  async remove(id: number) {
    const existing = await this.specialtyRepo.findOne({
      where: { id },
      relations: { doctors: true },
    });
    if (!existing)
      throw new NotFoundException(`Không tìm thấy chuyên khoa ID: ${id}`);
    if (existing.doctors?.length) {
      throw new BadRequestException(
        `Không thể xóa chuyên khoa đang có ${existing.doctors.length} bác sĩ`,
      );
    }
    await this.specialtyRepo.delete(id);
  }
}
