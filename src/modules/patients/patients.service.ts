import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { CacheHelper } from 'src/core/cache/cache.helper';
import { FindOptionsWhere, ILike, Not, IsNull, Repository } from 'typeorm';
import {
  CreatePatientDto,
  PatientQueryDto,
  UpdatePatientDto,
} from './dto/create-patient.dto';
import { Patient } from './entities/patient.entity';
import { PatientProfileRequest } from './entities/patient-profile-request.entity';
import { secretDigest } from 'src/core/identity/session.service';
import { AccountActor } from 'src/core/identity/account-type';
import { PatientRelationship } from 'src/core/enums/commom.enum';
import { UserPatientAccessService } from '../user_patient_access/user-patient-access.service';
import { JwtPayloadDto } from '../auth/dto/jwt.dto';

const NS = 'patients:v2';

@Injectable()
export class PatientsService {
  constructor(
    @InjectRepository(Patient)
    private readonly patientRepo: Repository<Patient>,
    private readonly cache: CacheHelper,
    private readonly access: UserPatientAccessService,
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
            patientAccountId: true,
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

  async findMe(patientAccountId: string): Promise<Patient | null> {
    return this.patientRepo.findOne({
      where: {
        patientAccountId,
        isActive: true,
        ownershipVerifiedAt: Not(IsNull()),
      },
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
        patientAccountId: true,
      },
    });
  }

  async create(dto: CreatePatientDto, req: JwtPayloadDto) {
    const { email, fullName, id, role } = req;
    await this.assertNoDuplicate(dto);
    const patientCode = await this.generatePatientCode();
    const saved = await this.patientRepo.save(
      this.patientRepo.create({ ...dto, patientCode }),
    );
    await this.cache.invalidateNamespace(NS);
    return this.findById(saved.id);
  }

  async createMySelfProfile(dto: CreatePatientDto, patientAccountId: string) {
    if (await this.patientRepo.existsBy({ patientAccountId }))
      throw new ConflictException('Tài khoản đã có hồ sơ chính chủ');

    await this.assertNoDuplicate(dto);
    const patientCode = await this.generatePatientCode();
    const saved = await this.patientRepo.save(
      this.patientRepo.create({
        ...dto,
        patientCode,
        patientAccountId,
        ownershipVerifiedAt: new Date(),
      }),
    );
    await this.cache.invalidateNamespace(NS);
    return this.findById(saved.id);
  }

  async requestProfile(
    dto: CreatePatientDto,
    patientAccountId: string,
    relationship = PatientRelationship.SELF,
  ) {
    if (
      relationship === PatientRelationship.SELF &&
      (await this.patientRepo.existsBy({ patientAccountId }))
    )
      throw new ConflictException('Tài khoản đã có hồ sơ chính chủ');
    const repository = this.patientRepo.manager.getRepository(
      PatientProfileRequest,
    );
    const requestKey = secretDigest(
      JSON.stringify({
        relationship,
        data: Object.fromEntries(
          Object.entries(dto).sort(([a], [b]) => a.localeCompare(b)),
        ),
      }),
    );
    const pending = await repository.findOneBy({
      patientAccountId,
      requestKey,
      status: 'PENDING_APPROVAL',
    });
    if (pending) return pending;
    await repository
      .createQueryBuilder()
      .insert()
      .values({ patientAccountId, requestKey, relationship, profileData: dto })
      .orIgnore()
      .execute();
    return repository.findOneByOrFail({
      patientAccountId,
      requestKey,
      status: 'PENDING_APPROVAL',
    });
  }

  profileRequests(patientAccountId?: string) {
    return this.patientRepo.manager.getRepository(PatientProfileRequest).find({
      where: patientAccountId
        ? { patientAccountId }
        : { status: 'PENDING_APPROVAL' },
      order: { createdAt: 'DESC' },
      take: 100,
    });
  }

  async verifyProfileRequest(
    id: string,
    patientId: string,
    reference: string,
    actor: AccountActor,
  ) {
    return this.patientRepo.manager.transaction(async (manager) => {
      const repository = manager.getRepository(PatientProfileRequest);
      const request = await repository.findOne({
        where: { id },
        lock: { mode: 'pessimistic_write' },
      });
      if (!request || request.status !== 'PENDING_APPROVAL')
        throw new ConflictException('Yêu cầu không còn chờ xác minh');
      const verification = await this.access.issueVerification(
        patientId,
        {
          patientAccountId: request.patientAccountId,
          relationship: request.relationship,
          verificationReference: reference,
        },
        actor,
        manager,
      );
      await repository.update(id, {
        status: 'VERIFIED',
        patientId,
        reviewedByStaffId: actor.id,
      });
      return verification;
    });
  }

  async update(id: string, dto: UpdatePatientDto) {
    const existing = await this.patientRepo.findOne({ where: { id } });
    if (!existing)
      throw new NotFoundException(`Không tìm thấy bệnh nhân ID: ${id}`);

    await this.assertNoDuplicate(dto, id);

    await this.patientRepo.update(id, dto);
    await this.cache.invalidateNamespace(NS);
    return this.findById(id);
  }

  async updateMySelf(patientAccountId: string, dto: UpdatePatientDto) {
    const existing = await this.patientRepo.findOne({
      where: { patientAccountId },
    });
    if (!existing) throw new NotFoundException(`Không tìm thấy bệnh nhân `);

    await this.assertNoDuplicate(dto, existing.id);

    await this.patientRepo.update(existing.id, dto);
    await this.cache.invalidateNamespace(NS);
    return this.findById(existing.id);
  }

  async remove(id: string) {
    const existing = await this.patientRepo.findOne({ where: { id } });
    if (!existing)
      throw new NotFoundException(`Không tìm thấy bệnh nhân ID: ${id}`);
    await this.patientRepo.update(id, { isActive: false });
    await this.cache.invalidateNamespace(NS);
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
    if (dto.insuranceCode) {
      const dup = await this.patientRepo.findOne({
        where: { insuranceCode: dto.insuranceCode },
        select: { id: true },
      });
      if (dup && dup.id !== excludeId) {
        throw new BadRequestException(
          `Mã BHYT "${dto.insuranceCode}" đã tồn tại trong hệ thống`,
        );
      }
    }
  }
}
