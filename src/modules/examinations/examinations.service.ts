import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Examination } from './entities/examination.entity';
import {
  CreateExaminationDto,
  UpdateExaminationDto,
} from './dto/create-examination.dto';

@Injectable()
export class ExaminationsService {
  constructor(
    @InjectRepository(Examination)
    private readonly examinationRepo: Repository<Examination>,
  ) {}

  async findAll(page = 1, limit = 10, doctorId?: string) {
    const pageNumber = Number(page);
    const limitNumber = Number(limit);

    const [data, total] = await this.examinationRepo.findAndCount({
      where: doctorId ? { doctorId } : {},

      relations: {
        appointment: {
          patient: true,
        },
        doctor: {
          user: true,
        },
        prescription: true,
      },

      select: {
        id: true,
        appointmentId: true,
        doctorId: true,
        diagnosis: true,
        clinicalNotes: true,
        icd10Code: true,
        followUpDate: true,
        examinedAt: true,

        appointment: {
          id: true,
          appointmentDate: true,
          status: true,
          notes: true,
          queueNumber: true,

          patient: {
            id: true,
            fullName: true,
            dateOfBirth: true,
            gender: true,
            phone: true,
            address: true,
          },
        },

        doctor: {
          id: true,
          licenseNumber: true,
          degree: true,
          yearsOfExperience: true,

          user: {
            id: true,
            fullName: true,
            avatar: true,
          },
        },

        prescription: {
          id: true,
          notes: true,
          issuedAt: true,
          validUntil: true,
          pharmacyStatus: true,
        },
      },

      order: {
        examinedAt: 'DESC',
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
    const exam = await this.examinationRepo.findOne({
      where: { id },

      relations: {
        appointment: {
          patient: true,
        },
        doctor: {
          user: true,
        },
        prescription: {
          items:true
        }
      },

      select: {
        id: true,
        appointmentId: true,
        doctorId: true,
        diagnosis: true,
        clinicalNotes: true,
        icd10Code: true,
        followUpDate: true,
        examinedAt: true,

        appointment: {
          id: true,
          appointmentDate: true,
          status: true,
          notes: true,
          queueNumber: true,

          patient: {
            id: true,
            fullName: true,
            dateOfBirth: true,
            gender: true,
            phone: true,
            address: true,
          },
        },

        doctor: {
          id: true,
          licenseNumber: true,
          degree: true,
          yearsOfExperience: true,

          user: {
            id: true,
            fullName: true,
            avatar: true,
          },
        },

        prescription: {
          id: true,
          notes: true,
          issuedAt: true,
          validUntil: true,
          pharmacyStatus: true,
          items:true
        },
      },
    });

    if (!exam) {
      throw new NotFoundException(`Không tìm thấy phiếu khám ID: ${id}`);
    }

    return exam;
  }

  async findByAppointmentId(appointmentId: string) {
    return this.examinationRepo.findOne({
      where: { appointmentId },
      relations: {
        appointment: { patient: true },
        doctor: { user: true },
        prescription: true,
      },
    });
  }

  async create(dto: CreateExaminationDto) {
    const existing = await this.examinationRepo.findOne({
      where: { appointmentId: dto.appointmentId },
    });
    if (existing) throw new ConflictException('Cuộc hẹn này đã có phiếu khám');
    const saved = await this.examinationRepo.save(
      this.examinationRepo.create({
        ...dto,
        examinedAt: dto.examinedAt ? new Date(dto.examinedAt) : new Date(),
      }),
    );
    return this.findById(saved.id);
  }

  async update(id: string, dto: UpdateExaminationDto) {
    const existing = await this.examinationRepo.findOne({ where: { id } });
    if (!existing)
      throw new NotFoundException(`Không tìm thấy phiếu khám ID: ${id}`);
    await this.examinationRepo.update(id, dto as any);
    return this.findById(id);
  }

  async remove(id: string) {
    const existing = await this.examinationRepo.findOne({ where: { id } });
    if (!existing)
      throw new NotFoundException(`Không tìm thấy phiếu khám ID: ${id}`);
    await this.examinationRepo.delete(id);
  }
}
