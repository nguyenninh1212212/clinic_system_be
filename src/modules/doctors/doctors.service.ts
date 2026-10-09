import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { ILike, Repository } from 'typeorm';
import { Doctor } from './entities/doctor.entity';
import { DoctorShift } from './entities/doctor-shift.entity';
import {
  CreateDoctorDto,
  DoctorQueryDto,
  UpdateDoctorDto,
} from './dto/create-doctor.dto';
import { CreateDoctorShiftDto } from './dto/doctor-shift.dto';

@Injectable()
export class DoctorsService {
  constructor(
    @InjectRepository(Doctor)
    private readonly doctorRepo: Repository<Doctor>,
    @InjectRepository(DoctorShift)
    private readonly shiftRepo: Repository<DoctorShift>,
  ) {}

  async findAll(query: DoctorQueryDto) {
    const { page = 1, limit = 10, search, specialtyId, degree, licenseNumber, yearsOfExperience, isActive } = query;

    // search theo user.fullName hoặc licenseNumber cần join -> dùng QueryBuilder tối thiểu
    if (search) {
      const qb = this.doctorRepo
        .createQueryBuilder('doctor')
        .leftJoin('doctor.user', 'user')
        .leftJoin('doctor.specialty', 'specialty')
        .addSelect([
          'doctor.id',
          'doctor.userId',
          'doctor.specialtyId',
          'doctor.licenseNumber',
          'doctor.bio',
          'doctor.degree',
          'doctor.yearsOfExperience',
          'user.id',
          'user.fullName',
          'user.avatar',
          'specialty.id',
          'specialty.name',
          'specialty.iconUrl',
        ])
        .andWhere(
          '(LOWER(user.fullName) LIKE :s OR LOWER(doctor.licenseNumber) LIKE :s)',
          { s: `%${search.toLowerCase()}%` },
        );
      if (specialtyId)
        qb.andWhere('doctor.specialtyId = :specialtyId', { specialtyId });
      if (degree) qb.andWhere('doctor.degree = :degree', { degree });
      if (licenseNumber) qb.andWhere('doctor.licenseNumber ILIKE :licenseNumber', { licenseNumber: `%${licenseNumber}%` });
      if (yearsOfExperience !== undefined) qb.andWhere('doctor.yearsOfExperience = :yearsOfExperience', { yearsOfExperience });
      if (isActive !== undefined) qb.andWhere('user.isActive = :isActive', { isActive: isActive === true || isActive === 'true' as any });
      const total = await qb.getCount();
      const data = await qb
        .orderBy('user.fullName', 'ASC')
        .skip((+page - 1) * +limit)
        .take(+limit)
        .getMany();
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

    const where: Record<string, any> = {};
    if (specialtyId) where.specialtyId = specialtyId;
    if (degree) where.degree = degree;
    if (licenseNumber) where.licenseNumber = ILike(`%${licenseNumber}%`);
    if (yearsOfExperience !== undefined) where.yearsOfExperience = yearsOfExperience;
    if (isActive !== undefined) where.user = { isActive: isActive === true || isActive === 'true' as any };

    const [data, total] = await this.doctorRepo.findAndCount({
      where,
      select: {
        id: true,
        userId: true,
        specialtyId: true,
        licenseNumber: true,
        bio: true,
        degree: true,
        yearsOfExperience: true,
        user: { id: true, fullName: true, avatar: true },
        specialty: { id: true, name: true, iconUrl: true },
      },
      relations: { user: true, specialty: true },
      order: { user: { fullName: 'ASC' } },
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
    const existingUser = await this.doctorRepo.findOne({
      where: { userId: dto.userId },
    });
    if (existingUser)
      throw new ConflictException('Người dùng này đã được đăng ký là bác sĩ');
    const dupLicense = await this.doctorRepo.findOne({
      where: { licenseNumber: dto.licenseNumber },
    });
    if (dupLicense)
      throw new ConflictException(
        `Số chứng chỉ hành nghề "${dto.licenseNumber}" đã tồn tại`,
      );
    const saved = await this.doctorRepo.save(this.doctorRepo.create(dto));
    return this.findById(saved.id);
  }

  async update(id: string, dto: UpdateDoctorDto) {
    const existing = await this.doctorRepo.findOne({ where: { id } });
    if (!existing)
      throw new NotFoundException(`Không tìm thấy bác sĩ ID: ${id}`);
    if (dto.licenseNumber && dto.licenseNumber !== existing.licenseNumber) {
      const dup = await this.doctorRepo.findOne({
        where: { licenseNumber: dto.licenseNumber },
      });
      if (dup)
        throw new ConflictException(
          `Số chứng chỉ hành nghề "${dto.licenseNumber}" đã tồn tại`,
        );
    }
    await this.doctorRepo.update(id, dto as any);
    return this.findById(id);
  }

  async remove(id: string) {
    const existing = await this.doctorRepo.findOne({
      where: { id },
      relations: { appointments: true },
    });
    if (!existing)
      throw new NotFoundException(`Không tìm thấy bác sĩ ID: ${id}`);
    if (existing.appointments?.length) {
      throw new BadRequestException(
        `Không thể xóa bác sĩ đang có ${existing.appointments.length} cuộc hẹn`,
      );
    }
    await this.doctorRepo.delete(id);
  }

  async createShift(doctorId: string, dto: CreateDoctorShiftDto) {
    await this.findById(doctorId);
    if (dto.startTime >= dto.endTime) {
      throw new BadRequestException(
        'Giờ bắt đầu ca phải trước giờ kết thúc ca',
      );
    }

    const overlappingShift = await this.shiftRepo
      .createQueryBuilder('shift')
      .where('shift.doctor_id = :doctorId', { doctorId })
      .andWhere('shift.work_date = :workDate', {
        workDate: dto.workDate,
      })
      .andWhere('shift.start_time < :endTime', {
        endTime: dto.endTime,
      })
      .andWhere('shift.end_time > :startTime', {
        startTime: dto.startTime,
      })
      .getOne();
    if (overlappingShift) {
      throw new BadRequestException(
        'Ca làm bị trùng với ca đã phân công cho bác sĩ',
      );
    }

    return this.shiftRepo.save(this.shiftRepo.create({ doctorId, ...dto }));
  }

  async findShifts(doctorId: string, date?: string) {
    await this.findById(doctorId);
    const where: { doctorId: string; workDate?: string } = { doctorId };
    if (date) where.workDate = date;
    return this.shiftRepo.find({
      where,
      select: {
        id: true,
        doctorId: true,
        workDate: true,
        startTime: true,
        endTime: true,
      },
      order: { workDate: 'ASC', startTime: 'ASC' },
    });
  }

  async removeShift(shiftId: string) {
    const shift = await this.shiftRepo.findOne({ where: { id: shiftId } });
    if (!shift)
      throw new NotFoundException(`Không tìm thấy ca làm ID: ${shiftId}`);
    await this.shiftRepo.delete(shiftId);
  }
}
