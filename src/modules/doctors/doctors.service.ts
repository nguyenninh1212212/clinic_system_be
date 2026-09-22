import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Doctor } from './entities/doctor.entity';
import { CreateDoctorDto, DoctorQueryDto, UpdateDoctorDto } from './dto/create-doctor.dto';

@Injectable()
export class DoctorsService {
  constructor(
    @InjectRepository(Doctor)
    private readonly doctorRepo: Repository<Doctor>,
  ) {}

  private baseQuery() {
    return this.doctorRepo
      .createQueryBuilder('doctor')
      .leftJoinAndSelect('doctor.user', 'user')
      .leftJoinAndSelect('doctor.specialty', 'specialty')
      .loadRelationIdAndMap('doctor.appointmentCount', 'doctor.appointments');
  }

  async findAll(query: DoctorQueryDto) {
    const { page = 1, limit = 10, search, specialtyId, degree } = query;
    const qb = this.baseQuery();
    if (search) {
      qb.andWhere(
        '(LOWER(user.fullName) LIKE :s OR LOWER(doctor.licenseNumber) LIKE :s)',
        { s: `%${search.toLowerCase()}%` },
      );
    }
    if (specialtyId) qb.andWhere('doctor.specialtyId = :specialtyId', { specialtyId });
    if (degree) qb.andWhere('doctor.degree = :degree', { degree });
    const total = await qb.getCount();
    const data = await qb.orderBy('user.fullName', 'ASC').skip((+page - 1) * +limit).take(+limit).getMany();
    return { data, pagination: { page: +page, limit: +limit, total, totalPages: Math.ceil(total / +limit) } };
  }

  async findById(id: string) {
    const doctor = await this.baseQuery().where('doctor.id = :id', { id }).getOne();
    if (!doctor) throw new NotFoundException(`Không tìm thấy bác sĩ ID: ${id}`);
    return doctor;
  }

  async findByUserId(userId: string) {
    return this.baseQuery().where('doctor.userId = :userId', { userId }).getOne();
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
