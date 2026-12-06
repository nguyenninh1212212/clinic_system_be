import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import {
  And,
  FindManyOptions,
  FindOptionsWhere,
  ILike,
  Repository,
} from 'typeorm';
import {
  CreateDoctorDto,
  DoctorQueryDto,
  UpdateDoctorDto,
} from './dto/create-doctor.dto';
import { CreateDoctorShiftDto } from './dto/doctor-shift.dto';
import { DoctorShift } from './entities/doctor-shift.entity';
import { Doctor } from './entities/doctor.entity';
import { User } from '../users/entities/user.entity';
import { StaffCategory, UserRole } from 'src/core/enums/commom.enum';

@Injectable()
export class DoctorsService {
  constructor(
    @InjectRepository(Doctor)
    private readonly doctorRepo: Repository<Doctor>,
    @InjectRepository(DoctorShift)
    private readonly shiftRepo: Repository<DoctorShift>,
  ) {}

  async findAll(query: DoctorQueryDto) {
    const {
      page = 1,
      limit = 10,
      search,
      specialtyId,
      degree,
      licenseNumber,
      yearsOfExperience,
      isActive,
    } = query;

    const currentPage = +page;
    const pageSize = +limit;

    const userWhere = {
      ...(isActive !== undefined && {
        isActive: isActive === true || String(isActive) === 'true',
      }),
    };

    const filters: FindOptionsWhere<Doctor> = {};

    if (specialtyId) {
      filters.specialty = { id: specialtyId };
    }

    if (degree) {
      filters.degree = degree;
    }

    if (licenseNumber) {
      filters.licenseNumber = ILike(`%${licenseNumber}%`);
    }

    if (yearsOfExperience !== undefined) {
      filters.yearsOfExperience = yearsOfExperience;
    }

    if (isActive !== undefined) {
      filters.user = userWhere;
    }

    const options: FindManyOptions<Doctor> = {
      relations: {
        user: true,
        specialty: true,
      },

      where: search
        ? [
            {
              ...filters,
              user: {
                ...userWhere,
                fullName: ILike(`%${search}%`),
              },
            },
            {
              ...filters,
              licenseNumber: licenseNumber
                ? And(ILike(`%${licenseNumber}%`), ILike(`%${search}%`))
                : ILike(`%${search}%`),
            },
          ]
        : filters,

      order: {
        user: {
          fullName: 'ASC',
        },
        id: 'ASC',
      },

      skip: (currentPage - 1) * pageSize,
      take: pageSize,
    };

    const [data, total] = await this.doctorRepo.findAndCount(options);

    const avatarBaseUrl = [
      (process.env.CLOUDINARY_ASSET_BASE_URL || process.env.CLOUDINARY_URL)?.replace(/\/+$/, ''),
      process.env.CLOUDINARY_NAME?.replace(/^\/+|\/+$/g, ''),
    ]
      .filter(Boolean)
      .join('/');

    data.forEach((doctor) => {
      const avatar = doctor.user?.avatar;

      if (!avatar || !avatarBaseUrl || /^https?:\/\//i.test(avatar)) {
        return;
      }

      doctor.user.avatar = `${avatarBaseUrl}/${avatar.replace(/^\/+/, '')}`;
    });

    return {
      data,
      pagination: {
        page: currentPage,
        limit: pageSize,
        total,
        totalPages: Math.ceil(total / pageSize),
      },
    };
  }
  async findById(id: string) {
    const doctor = await this.doctorRepo.findOne({
      where: { id },
      relations: { user: true, specialty: true },
    });
    if (!doctor) throw new NotFoundException(`Không tìm thấy bác sĩ ID: ${id}`);
    const avatarBaseUrl = [
      (process.env.CLOUDINARY_ASSET_BASE_URL || process.env.CLOUDINARY_URL)?.replace(/\/+$/, ''),
      process.env.CLOUDINARY_NAME?.replace(/^\/+|\/+$/g, ''),
    ]
      .filter(Boolean)
      .join('/');
    doctor.user.avatar = `${avatarBaseUrl}/${doctor.user.avatar.replace(/^\/+/, '')}`;

    return doctor;
  }

  async findByUserId(userId: string) {
    return this.doctorRepo.findOne({
      where: { userId },
      relations: { user: true, specialty: true },
    });
  }

  async create(dto: CreateDoctorDto) {
    const user = await this.doctorRepo.manager.getRepository(User).findOne({ where: { id: dto.userId } });
    if (!user) throw new NotFoundException('Tài khoản nhân sự không tồn tại');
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
    await this.doctorRepo.manager.getRepository(User).update(dto.userId, { role: UserRole.STAFF, staffCategory: StaffCategory.DOCTOR });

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
    const nextUserId = dto.userId ?? existing.userId;
    if (nextUserId !== existing.userId) {
      const nextUser = await this.doctorRepo.manager.getRepository(User).findOne({ where: { id: nextUserId } });
      if (!nextUser) throw new NotFoundException('Tài khoản nhân sự không tồn tại');
      const assignedDoctor = await this.doctorRepo.findOne({ where: { userId: nextUserId } });
      if (assignedDoctor && assignedDoctor.id !== id) throw new ConflictException('Tài khoản này đã thuộc về một bác sĩ khác');
      await this.doctorRepo.manager.getRepository(User).update(existing.userId, { staffCategory: StaffCategory.MEDICAL_STAFF });
      await this.doctorRepo.manager.getRepository(User).update(nextUserId, { role: UserRole.STAFF, staffCategory: StaffCategory.DOCTOR });
    }
    await this.doctorRepo.update(id, dto);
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
    await this.doctorRepo.manager.getRepository(User).update(existing.userId, { staffCategory: StaffCategory.MEDICAL_STAFF });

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
