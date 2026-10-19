import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { CacheHelper } from 'src/core/cache/cache.helper';
import { FindOptionsWhere, ILike, IsNull, Repository } from 'typeorm';
import {
  CreatePatientDto,
  PatientQueryDto,
  UpdatePatientDto,
} from './dto/create-patient.dto';
import { Patient } from './entities/patient.entity';

const NS = 'patients';

@Injectable()
export class PatientsService {
  constructor(
    @InjectRepository(Patient)
    private readonly patientRepo: Repository<Patient>,
    private readonly cache: CacheHelper,
  ) {}

  async findAll(query: PatientQueryDto) {
    const {
      page = 1,
      limit = 10,
      search,
      gender,
      isActive,
      patientCode,
      identityNumber,
      phoneNumber,
    } = query;

    const cacheKey = `list:${JSON.stringify({
      page,
      limit,
      search,
      gender,
      isActive,
      patientCode,
      phoneNumber,
      identityNumber,
    })}`;

    return this.cache.getOrSet(
      cacheKey,
      async () => {
        const filters: FindOptionsWhere<Patient> = {
          ...(gender && { gender }),
          ...(isActive !== undefined && {
            isActive: isActive === true || isActive === ('true' as any),
          }),
          ...(patientCode && { patientCode: ILike(`%${patientCode}%`) }),
          ...(phoneNumber && { phone: ILike(`%${phoneNumber}%`) }),
          ...(identityNumber && {
            identityNumber: ILike(`%${identityNumber}%`),
          }),
        };
        const where: FindOptionsWhere<Patient>[] = search
          ? [
              { ...filters, fullName: ILike(`%${search}%`) },
              { ...filters, phone: ILike(`%${search}%`) },
              { ...filters, identityNumber: ILike(`%${search}%`) },
              { ...filters, patientCode: ILike(`%${search}%`) },
              { ...filters, insuranceCode: ILike(`%${search}%`) },
            ]
          : [filters];
        const [data, total] = await this.patientRepo.findAndCount({
          where,
          select: {
            id: true,
            patientCode: true,
            fullName: true,
            dateOfBirth: true,
            gender: true,
            phone: true,
            isActive: true,
            createdAt: true,
          },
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
        const patient = await this.patientRepo.findOne({
          where: { id },
          select: {
            id: true,
            patientCode: true,
            fullName: true,
            dateOfBirth: true,
            gender: true,
            phone: true,
            address: true,
            medicalHistory: true,
            identityNumber: true,
            insuranceCode: true,
            email: true,
            userId: true,
            isActive: true,
            createdAt: true,
            updatedAt: true,
          },
        });
        if (!patient)
          throw new NotFoundException(`Không tìm thấy bệnh nhân ID: ${id}`);
        return patient;
      },
      { ttl: 120, namespace: NS },
    );
  }

  async findMe(userId: string): Promise<Patient | null> {
    return this.patientRepo.findOne({
      where: { userId },
      select: {
        id: true,
        patientCode: true,
        fullName: true,
        dateOfBirth: true,
        gender: true,
        phone: true,
        address: true,
        medicalHistory: true,
        identityNumber: true,
        insuranceCode: true,
        email: true,
        userId: true,
      },
    });
  }

  async create(dto: CreatePatientDto) {
    await this.assertNoDuplicate(dto);
    const patientCode = await this.generatePatientCode();
    const saved = await this.patientRepo.save(
      this.patientRepo.create({ ...dto, patientCode }),
    );
    await this.cache.invalidateNamespace(NS);
    return this.findById(saved.id);
  }

  async createMySelft(dto: CreatePatientDto, userId: string) {
    console.log('🚀 ~ PatientsService ~ create ~ userId:', userId);
    if (!userId) throw new BadRequestException('Khong thay userId');
    await this.assertNoDuplicate(dto);
    const patientCode = await this.generatePatientCode();
    const saved = await this.patientRepo.save(
      this.patientRepo.create({ ...dto, patientCode, userId }),
    );
    await this.cache.invalidateNamespace(NS);
    return this.findById(saved.id);
  }

  async update(id: string, dto: UpdatePatientDto) {
    const existing = await this.patientRepo.findOne({ where: { id } });
    if (!existing)
      throw new NotFoundException(`Không tìm thấy bệnh nhân ID: ${id}`);

    await this.assertNoDuplicate(dto, id);

    await this.patientRepo.update(id, dto as any);
    await this.cache.invalidateNamespace(NS);
    return this.findById(id);
  }

  async updateMySelf(userId: string, dto: UpdatePatientDto) {
    const existing = await this.patientRepo.findOne({ where: { userId } });
    if (!existing) throw new NotFoundException(`Không tìm thấy bệnh nhân `);

    await this.assertNoDuplicate(dto, existing.id);

    await this.patientRepo.update(existing.id, dto as any);
    await this.cache.invalidateNamespace(NS);
    return this.findById(existing.id);
  }

  async remove(id: string) {
    const existing = await this.patientRepo.findOne({ where: { id } });
    if (!existing)
      throw new NotFoundException(`Không tìm thấy bệnh nhân ID: ${id}`);
    await this.patientRepo.delete(id);
    await this.cache.invalidateNamespace(NS);
  }

  // ---------------------------------------------------------------------------
  // Linking — Liên kết hồ sơ bệnh nhân với tài khoản người dùng
  // ---------------------------------------------------------------------------

  /**
   * Thuật toán matching đa cấp — tìm hồ sơ bệnh nhân chưa có tài khoản
   * phù hợp với thông tin người dùng vừa đăng ký.
   *
   * Ưu tiên:
   *  1. Hard match: identity_number + date_of_birth (tin cậy 100%)
   *  2. Hard match: insurance_code (tin cậy 100%)
   *  3. Soft match: email (tin cậy trung bình — dùng cho backward compat)
   *
   * Trả về Patient nếu tìm thấy, null nếu không.
   */
  async findMatchingPatientForUser(
    email: string,
    phone?: string,
    dateOfBirth?: Date,
    insuranceCode?: string,
  ): Promise<Patient | null> {
    // 1. Hard match bằng CCCD + ngày sinh
    if (phone && dateOfBirth) {
      const byId = await this.patientRepo.findOne({
        where: { phone, userId: IsNull() },
        select: { id: true, dateOfBirth: true },
      });
      if (byId && byId.dateOfBirth) {
        const patDob = new Date(byId.dateOfBirth).toISOString().split('T')[0];
        const userDob = new Date(dateOfBirth).toISOString().split('T')[0];
        if (patDob === userDob) return byId;
      }
    }

    // 2. Hard match bằng mã BHYT
    if (insuranceCode) {
      const byInsurance = await this.patientRepo.findOne({
        where: { insuranceCode, userId: IsNull() },
        select: { id: true },
      });
      if (byInsurance) return byInsurance;
    }

    // 3. Soft match bằng email (chỉ khi email hồ sơ được gán duy nhất)
    if (email) {
      const byEmail = await this.patientRepo.findOne({
        where: { email: email.toLowerCase(), userId: IsNull() },
        select: { id: true },
      });
      if (byEmail) return byEmail;
    }

    return null;
  }
  async linkUserToPatient(patientId: string, userId: string): Promise<void> {
    await this.patientRepo.update(patientId, { userId });
    await this.cache.invalidateNamespace(NS);
  }

  async linkUserToPatientByPhone(userId: string, phone: string): Promise<void> {
    const patient = await this.patientRepo.findOne({
      where: { phone },
      select: { id: true, userId: true },
    });
    if (patient && !patient.userId) {
      await this.patientRepo.update(patient.id, { userId });
      await this.cache.invalidateNamespace(NS);
    }
  }
  async generatePatientCode(): Promise<string> {
    const year = new Date().getFullYear();
    const prefix = `BN-${year}-`;

    const last = await this.patientRepo
      .createQueryBuilder('p')
      .select('p.patientCode')
      .where('p.patient_code LIKE :prefix', { prefix: `${prefix}%` })
      .orderBy('p.patient_code', 'DESC')
      .getOne();

    const lastNum = last
      ? parseInt(last.patientCode.replace(prefix, ''), 10)
      : 0;

    return `${prefix}${String(lastNum + 1).padStart(6, '0')}`;
  }

  private async assertNoDuplicate(
    dto: Partial<CreatePatientDto>,
    excludeId?: string,
  ): Promise<void> {
    if (dto.identityNumber) {
      const dup = await this.patientRepo.findOne({
        where: { identityNumber: dto.identityNumber },
        select: { id: true },
      });
      if (dup && dup.id !== excludeId) {
        throw new BadRequestException(
          `CCCD/CMND "${dto.identityNumber}" đã tồn tại trong hệ thống`,
        );
      }
    }
    if ((dto as any).insuranceCode) {
      const dup = await this.patientRepo.findOne({
        where: { insuranceCode: (dto as any).insuranceCode },
        select: { id: true },
      });
      if (dup && dup.id !== excludeId) {
        throw new BadRequestException(
          `Mã BHYT "${(dto as any).insuranceCode}" đã tồn tại trong hệ thống`,
        );
      }
    }
  }
}
