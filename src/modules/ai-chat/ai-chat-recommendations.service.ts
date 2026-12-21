import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Doctor } from '../doctors/entities/doctor.entity';
import { Specialty } from '../specialties/entities/specialty.entity';
import { BookingRecommendation } from './ai-chat.dto';

// Match formatting variants only. Do not infer a different medical specialty.
export function normalizeSpecialtyName(name: string): string {
  return name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .trim()
    .replace(/\s+/g, ' ')
    .replace(/^(?:chuyen khoa|khoa)\s+/, '');
}

@Injectable()
export class AiChatRecommendationsService {
  constructor(
    @InjectRepository(Specialty)
    private readonly specialties: Repository<Specialty>,
    @InjectRepository(Doctor) private readonly doctors: Repository<Doctor>,
  ) {}

  async listNames(): Promise<string[]> {
    const rows = await this.specialties.find({
      where: { isActive: true },
      select: { name: true },
      order: { name: 'ASC' },
    });
    return rows.map(({ name }) => name);
  }

  async suggest(department: string): Promise<BookingRecommendation> {
    const specialties = await this.specialties.find({
      where: { isActive: true },
      select: { id: true, name: true, iconUrl: true },
    });
    const matches = specialties.filter(
      (item) =>
        normalizeSpecialtyName(item.name) ===
        normalizeSpecialtyName(department),
    );
    if (matches.length !== 1)
      return {
        status: 'no_specialty',
        specialty: null,
        doctors: [],
        message:
          'Chưa tìm được khoa tương ứng trong phòng khám. Vui lòng liên hệ nhân viên y tế để được hướng dẫn.',
      };
    const specialty = matches[0];
    const doctors = await this.doctors.find({
      where: {
        specialtyId: specialty.id,
        isActive: true,
        user: { isActive: true },
      },
      relations: { user: true, specialty: true },
      select: {
        id: true,
        userId: true,
        specialtyId: true,
        degree: true,
        yearsOfExperience: true,
        user: { id: true, fullName: true, avatar: true },
        specialty: { id: true, name: true, iconUrl: true },
      },
      order: {
        yearsOfExperience: 'DESC',
        user: { fullName: 'ASC' },
        id: 'ASC',
      },
      take: 3,
    });
    return {
      status: doctors.length ? 'suggested' : 'no_doctors',
      specialty,
      doctors: doctors.slice(0, 3).map((doctor) => ({
        id: doctor.id,
        userId: doctor.userId,
        specialtyId: specialty.id,
        degree: doctor.degree,
        yearsOfExperience: doctor.yearsOfExperience,
        user: {
          id: doctor.user.id,
          fullName: doctor.user.fullName,
          avatar: doctor.user.avatar,
        },
        specialty,
      })),
      message: doctors.length
        ? `Đã tìm thấy ${Math.min(doctors.length, 3)} bác sĩ thuộc ${specialty.name}. Chọn một bác sĩ để tiếp tục đặt lịch.`
        : `Hiện chưa có bác sĩ đang hoạt động thuộc ${specialty.name}. Vui lòng liên hệ phòng khám.`,
    };
  }
}
