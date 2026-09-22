import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Patient } from './entities/patient.entity';
import { CreatePatientDto, PatientQueryDto, UpdatePatientDto } from './dto/create-patient.dto';

@Injectable()
export class PatientsService {
  constructor(
    @InjectRepository(Patient)
    private readonly patientRepo: Repository<Patient>,
  ) {}

  private baseQuery() {
    return this.patientRepo
      .createQueryBuilder('patient')
      .loadRelationCountAndMap('patient.appointmentCount', 'patient.appointments');
  }

  async findAll(query: PatientQueryDto) {
    const { page = 1, limit = 10, search, gender } = query;
    const qb = this.baseQuery();
    if (search) {
      qb.andWhere(
        '(LOWER(patient.fullName) LIKE :s OR patient.phone LIKE :s OR patient.identityNumber LIKE :s)',
        { s: `%${search.toLowerCase()}%` },
      );
    }
    if (gender) qb.andWhere('patient.gender = :gender', { gender });
    const total = await qb.getCount();
    const data = await qb.orderBy('patient.createdAt', 'DESC').skip((+page - 1) * +limit).take(+limit).getMany();
    return { data, pagination: { page: +page, limit: +limit, total, totalPages: Math.ceil(total / +limit) } };
  }

  async findById(id: string) {
    const patient = await this.baseQuery().where('patient.id = :id', { id }).getOne();
    if (!patient) throw new NotFoundException(`Không tìm thấy bệnh nhân ID: ${id}`);
    return patient;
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
