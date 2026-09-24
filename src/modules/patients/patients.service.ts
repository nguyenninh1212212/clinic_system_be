import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { ILike, Repository } from 'typeorm';
import { Patient } from './entities/patient.entity';
import { CreatePatientDto, PatientQueryDto, UpdatePatientDto } from './dto/create-patient.dto';
import { CacheHelper } from 'src/core/cache/cache.helper';

const NS = 'patients';

@Injectable()
export class PatientsService {
  constructor(
    @InjectRepository(Patient)
    private readonly patientRepo: Repository<Patient>,
    private readonly cache: CacheHelper,
  ) { }

  async findAll(query: PatientQueryDto) {
    const { page = 1, limit = 10, search, gender } = query;

    const cacheKey = `list:${JSON.stringify({ page, limit, search, gender })}`;

    return this.cache.getOrSet(
      cacheKey,
      async () => {
        const where: any[] = search
          ? [
            { fullName: ILike(`%${search}%`), ...(gender && { gender }) },
            { phone: ILike(`%${search}%`), ...(gender && { gender }) },
            { identityNumber: ILike(`%${search}%`), ...(gender && { gender }) },
          ]
          : gender
            ? [{ gender }]
            : [{}];

        const [data, total] = await this.patientRepo.findAndCount({
          where,
          order: { createdAt: 'DESC' },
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
      },
      { ttl: 60, namespace: NS },
    );
  }

  async findById(id: string) {
    return this.cache.getOrSet(
      `detail:${id}`,
      async () => {
        const patient = await this.patientRepo.findOne({ where: { id } });
        if (!patient) throw new NotFoundException(`Không tìm thấy bệnh nhân ID: ${id}`);
        return patient;
      },
      { ttl: 120, namespace: NS },
    );
  }

  /**
   * Trả về hồ sơ bệnh nhân của user đang đăng nhập.
   * Dùng cho bệnh nhân tự xem hồ sơ của mình (/patients/me).
   */
  async findMe(userId: string): Promise<Patient | null> {
    return this.patientRepo.findOne({ where: { userId } });
  }


  async linkUserToPatient(userId: string, phone: string): Promise<void> {
    const patient = await this.patientRepo.findOne({
      where: { phone: phone },
    });
    if (patient && !patient.userId) {
      await this.patientRepo.update(patient.id, { userId });
      await this.cache.invalidateNamespace(NS);
    }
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

    // Flush toàn bộ cache của namespace 'patients' sau khi tạo mới
    await this.cache.invalidateNamespace(NS);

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

    // Flush cache sau khi update
    await this.cache.invalidateNamespace(NS);

    return this.findById(id);
  }

  async remove(id: string) {
    const existing = await this.patientRepo.findOne({ where: { id } });
    if (!existing) throw new NotFoundException(`Không tìm thấy bệnh nhân ID: ${id}`);
    await this.patientRepo.delete(id);

    // Flush cache sau khi xóa
    await this.cache.invalidateNamespace(NS);
  }
}
