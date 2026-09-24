import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { ILike, Repository } from 'typeorm';
import { Doctor } from './entities/doctor.entity';
import { CreateDoctorDto, DoctorQueryDto, UpdateDoctorDto } from './dto/create-doctor.dto';

@Injectable()
export class DoctorsService {
  constructor(
    @InjectRepository(Doctor)
    private readonly doctorRepo: Repository<Doctor>,
  ) {}

  async findAll(query: DoctorQueryDto) {
    const { page = 1, limit = 10, search, specialtyId, degree } = query;

    // search theo user.fullName hoặc licenseNumber cần join -> dùng QueryBuilder tối thiểu
    if (search) {
      const qb = this.doctorRepo
        .createQueryBuilder('doctor')
        .leftJoinAndSelect('doctor.user', 'user')
        .leftJoinAndSelect('doctor.specialty', 'specialty')
        .andWhere(
          '(LOWER(user.fullName) LIKE :s OR LOWER(doctor.licenseNumber) LIKE :s)',
          { s: `%${search.toLowerCase()}%` },
        );
      if (specialtyId) qb.andWhere('doctor.specialtyId = :specialtyId', { specialtyId });
      if (degree) qb.andWhere('doctor.degree = :degree', { degree });
      const total = await qb.getCount();
      const data = await qb.orderBy('user.fullName', 'ASC').skip((+page - 1) * +limit).take(+limit).getMany();
      return { data, pagination: { page: +page, limit: +limit, total, totalPages: Math.ceil(total / +limit) } };
    }

    const where: Record<string, any> = {};
    if (specialtyId) where.specialtyId = specialtyId;
    if (degree) where.degree = degree;

    const [data, total] = await this.doctorRepo.findAndCount({
      where,
      relations: { user: true, specialty: true },
      order: { user: { fullName: 'ASC' } },
      skip: (+page - 1) * +limit,
      take: +limit,
    });

    return { data, pagination: { page: +page, limit: +limit, total, totalPages: Math.ceil(total / +limit) } };
  }

  async findById(id: string) {
    const doctor = await this.doctorRepo.findOne({
      where: { id },
      relations: { user: true, specialty: true },
    });
    if (!doctor) throw new NotFoundException(`Không tìm thấy bác sĩ ID: ${id}`);
    return doctor;
  }

  async findByUserId(userId: string) {
    return this.doctorRepo.findOne({
      where: { userId },
      relations: { user: true, specialty: true },
    });
  }

  async create(dto: CreateDoctorDto) {
    const existingUser = await this.doctorRepo.findOne({ where: { userId: dto.userId } });
    if (existingUser) throw new ConflictException('Người dùng này đã được đăng ký là bác sĩ');
    const dupLicense = await this.doctorRepo.findOne({ where: { licenseNumber: dto.licenseNumber } });
    if (dupLicense) throw new ConflictException(`Số chứng chỉ hành nghề "${dto.licenseNumber}" đã tồn tại`);
    const saved = await this.doctorRepo.save(this.doctorRepo.create(dto));
    return this.findById(saved.id);
  }

  async update(id: string, dto: UpdateDoctorDto) {
    const existing = await this.doctorRepo.findOne({ where: { id } });
    if (!existing) throw new NotFoundException(`Không tìm thấy bác sĩ ID: ${id}`);
    if (dto.licenseNumber && dto.licenseNumber !== existing.licenseNumber) {
      const dup = await this.doctorRepo.findOne({ where: { licenseNumber: dto.licenseNumber } });
      if (dup) throw new ConflictException(`Số chứng chỉ hành nghề "${dto.licenseNumber}" đã tồn tại`);
    }
    await this.doctorRepo.update(id, dto as any);
    return this.findById(id);
  }

  async remove(id: string) {
    const existing = await this.doctorRepo.findOne({ where: { id }, relations: { appointments: true } });
    if (!existing) throw new NotFoundException(`Không tìm thấy bác sĩ ID: ${id}`);
    if (existing.appointments?.length) {
      throw new BadRequestException(`Không thể xóa bác sĩ đang có ${existing.appointments.length} cuộc hẹn`);
    }
    await this.doctorRepo.delete(id);
  }
}
