import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { ILike, Repository } from 'typeorm';
import { Patient } from './entities/patient.entity';
import { CreatePatientDto, PatientQueryDto, UpdatePatientDto } from './dto/create-patient.dto';
import { Appointment } from '../appointments/entities/appointment.entity';

@Injectable()
export class PatientsService {
  constructor(
    @InjectRepository(Patient)
    private readonly patientRepo: Repository<Patient>,
    @InjectRepository(Appointment)
    private readonly appointmentRepo:Repository<Appointment>
  ) {}

async findAll(query: PatientQueryDto) {
  const {
    page = 1,
    limit = 10,
    search,
    gender,
  } = query;

  const where = search
    ? [
        {
          fullName: ILike(`%${search}%`),
          ...(gender ? { gender } : {}),
        },
        {
          phone: ILike(`%${search}%`),
          ...(gender ? { gender } : {}),
        },
        {
          identityNumber: ILike(`%${search}%`),
          ...(gender ? { gender } : {}),
        },
      ]
    : gender
      ? { gender }
      : {};

  const [patients, total] = await this.patientRepo.findAndCount({
    where,
    order: {
      createdAt: 'DESC',
    },
    skip: (+page - 1) * +limit,
    take: +limit,
  });

  const data = await Promise.all(
    patients.map(async (patient) => ({
      ...patient,
      appointmentCount: await this.appointmentRepo.count({
        where: {
          patient: {
            id: patient.id,
          },
        },
      }),
    })),
  );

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
  const patient = await this.patientRepo.findOne({
    where: { id },
  });

  if (!patient) {
    throw new NotFoundException(
      `Không tìm thấy bệnh nhân ID: ${id}`,
    );
  }

  const appointmentCount = await this.appointmentRepo.count({
    where: {
      patient: {
        id: patient.id,
      },
    },
  });

  return {
    ...patient,
    appointmentCount,
  };
}

  async create(dto: CreatePatientDto) {
    if (dto.phone) {
      const dup = await this.patientRepo.findOne({ where: { phone: dto.phone } });
      if (dup) throw new BadRequestException(`Số điện thoại "${dto.phone}" đã được đăng ký`);
    }
    if (dto.identityNumber) {
      const dup = await this.patientRepo.findOne({ where: { identityNumber: dto.identityNumber } });
      if (dup) throw new BadRequestException(`CCCD/CMND "${dto.identityNumber}" đã tồn tại`);
    }
    const saved = await this.patientRepo.save(this.patientRepo.create(dto));
    return this.findById(saved.id);
  }

  async update(id: string, dto: UpdatePatientDto) {
    const existing = await this.patientRepo.findOne({ where: { id } });
    if (!existing) throw new NotFoundException(`Không tìm thấy bệnh nhân ID: ${id}`);
    if (dto.phone && dto.phone !== existing.phone) {
      const dup = await this.patientRepo.findOne({ where: { phone: dto.phone } });
      if (dup) throw new BadRequestException(`Số điện thoại "${dto.phone}" đã được đăng ký`);
    }
    await this.patientRepo.update(id, dto as any);
    return this.findById(id);
  }

  async remove(id: string) {
    const existing = await this.patientRepo.findOne({ where: { id } });
    if (!existing) throw new NotFoundException(`Không tìm thấy bệnh nhân ID: ${id}`);
    await this.patientRepo.delete(id);
  }
}
