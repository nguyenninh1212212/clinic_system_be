import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DataSource, EntityManager, ILike, In, Not, IsNull } from 'typeorm';
import { randomBytes } from 'node:crypto';
import {
  AccessStatus,
  PatientAccessLevel,
  PatientRelationship,
} from 'src/core/enums/commom.enum';
import { AccountActor, AccountType } from 'src/core/identity/account-type';
import { secretDigest } from 'src/core/identity/session.service';
import { Patient } from '../patients/entities/patient.entity';
import { PatientAccount } from '../patient_accounts/entities/patient-account.entity';
import { PatientProfileAccess } from './entities/user-patient-access.entity';
import { ProfileLinkVerification } from './entities/profile-link-verification.entity';
import {
  GrantAccessDto,
  IssueProfileVerificationDto,
  MyPatientsQueryDto,
  UpdateAccessDto,
} from './dto/user-patient-access.dto';

@Injectable()
export class UserPatientAccessService {
  constructor(private readonly db: DataSource) {}
  private levels(level: PatientAccessLevel) {
    return level === PatientAccessLevel.BOOKING_ONLY
      ? Object.values(PatientAccessLevel)
      : level === PatientAccessLevel.ADMINISTRATIVE
        ? [PatientAccessLevel.ADMINISTRATIVE, PatientAccessLevel.FULL_ACCESS]
        : [PatientAccessLevel.FULL_ACCESS];
  }
  async profileIds(
    accountId: string,
    level = PatientAccessLevel.FULL_ACCESS,
    manager = this.db.manager,
  ): Promise<string[]> {
    const owned = await manager
      .getRepository(Patient)
      .find({
        where: {
          patientAccountId: accountId,
          isActive: true,
          ownershipVerifiedAt: Not(IsNull()),
        },
        select: { id: true },
      });
    const grants = await manager
      .getRepository(PatientProfileAccess)
      .find({
        where: {
          patientAccountId: accountId,
          isActive: true,
          status: AccessStatus.ACTIVE,
          verifiedAt: Not(IsNull()),
          accessLevel: In(this.levels(level)),
          patient: { isActive: true },
        },
        select: { patientId: true },
      });
    return [
      ...new Set([
        ...owned.map((p) => p.id),
        ...grants.map((a) => a.patientId),
      ]),
    ];
  }
  async assertPatientAccess(
    actor: Pick<AccountActor, 'id' | 'accountType'>,
    patientId: string,
    level = PatientAccessLevel.FULL_ACCESS,
    manager = this.db.manager,
  ): Promise<void> {
    if (
      !actor ||
      actor.accountType !== AccountType.PATIENT ||
      !patientId ||
      !(await this.profileIds(actor.id, level, manager)).includes(patientId)
    )
      throw new ForbiddenException('Không có quyền truy cập hồ sơ bệnh nhân');
  }
  async checkAccess(accountId: string, patientId: string) {
    return this.db
      .getRepository(PatientProfileAccess)
      .findOneBy({
        patientAccountId: accountId,
        patientId,
        isActive: true,
        status: AccessStatus.ACTIVE,
        verifiedAt: Not(IsNull()),
      });
  }
  async findMyPatients(accountId: string, query: MyPatientsQueryDto = {}) {
    const repository = this.db.getRepository(PatientProfileAccess);
    const common = {
      patientAccountId: accountId,
      isActive: true,
      status: AccessStatus.ACTIVE,
      verifiedAt: Not(IsNull()),
      ...(query.relationship ? { relationship: query.relationship } : {}),
      ...(query.isLegalGuardian !== undefined
        ? { isLegalGuardian: query.isLegalGuardian }
        : {}),
    };
    const data = await repository.find({
      where: query.search
        ? [
            {
              ...common,
              patient: { isActive: true, fullName: ILike(`%${query.search}%`) },
            },
            {
              ...common,
              patient: {
                isActive: true,
                patientCode: ILike(`%${query.search}%`),
              },
            },
          ]
        : { ...common, patient: { isActive: true } },
      relations: { patient: true },
      select: {
        id: true,
        patientId: true,
        patientAccountId: true,
        relationship: true,
        accessLevel: true,
        status: true,
        isLegalGuardian: true,
        createdAt: true,
        patient: {
          id: true,
          patientCode: true,
          fullName: true,
          dateOfBirth: true,
          gender: true,
        },
      },
      order: { createdAt: 'DESC' },
    });
    return data;
  }
  private async assertCanManage(
    actor: AccountActor,
    patientId: string,
    manager = this.db.manager,
  ) {
    if (actor.accountType === AccountType.STAFF) return;
    if (
      actor.accountType !== AccountType.PATIENT ||
      !(await manager
        .getRepository(Patient)
        .existsBy({
          id: patientId,
          patientAccountId: actor.id,
          ownershipVerifiedAt: Not(IsNull()),
          isActive: true,
        }))
    )
      throw new ForbiddenException(
        'Chỉ chính chủ đã xác minh hoặc nhân sự y tế được quản lý truy cập',
      );
  }
  async findAccessorsOfPatient(patientId: string, actor: AccountActor) {
    await this.assertCanManage(actor, patientId);
    return this.db
      .getRepository(PatientProfileAccess)
      .find({
        where: { patientId },
        relations: { account: true },
        select: {
          id: true,
          patientId: true,
          patientAccountId: true,
          relationship: true,
          accessLevel: true,
          status: true,
          isActive: true,
          account: { id: true, fullName: true },
        },
      });
  }
  async grantAccess(dto: GrantAccessDto, actor: AccountActor) {
    return this.db.transaction(async (manager) => {
      if (actor.accountType === AccountType.STAFF)
        throw new BadRequestException(
          'Nhân sự cấp quyền qua token xác minh có tham chiếu chứng cứ',
        );
      await this.assertCanManage(actor, dto.patientId, manager);
      if (dto.relationship === PatientRelationship.SELF)
        throw new BadRequestException('Liên kết chính chủ cần token xác minh');
      if (
        !(await manager
          .getRepository(PatientAccount)
          .existsBy({ id: dto.patientAccountId, isActive: true }))
      )
        throw new NotFoundException('Không tìm thấy tài khoản bệnh nhân');
      const repository = manager.getRepository(PatientProfileAccess);
      const existing = await repository.findOneBy({
        patientAccountId: dto.patientAccountId,
        patientId: dto.patientId,
      });
      if (existing?.relationship === PatientRelationship.SELF)
        throw new ConflictException(
          'Không thay đổi quyền chính chủ qua cấp quyền người thân',
        );
      return repository.save(
        repository.create({
          ...existing,
          patientAccountId: dto.patientAccountId,
          patientId: dto.patientId,
          relationship: dto.relationship,
          accessLevel: dto.accessLevel ?? PatientAccessLevel.BOOKING_ONLY,
          isLegalGuardian: false,
          note: dto.note,
          status: AccessStatus.ACTIVE,
          verifiedAt: new Date(),
          verifiedByStaffId: null,
          isActive: true,
        }),
      );
    });
  }
  async updateAccess(id: string, dto: UpdateAccessDto, actor: AccountActor) {
    return this.db.transaction(async (manager) => {
      const repository = manager.getRepository(PatientProfileAccess);
      const access = await repository.findOne({
        where: { id },
        lock: { mode: 'pessimistic_write' },
      });
      if (!access) throw new NotFoundException('Không tìm thấy quyền');
      await this.assertCanManage(actor, access.patientId, manager);
      if (
        access.relationship === PatientRelationship.SELF ||
        dto.relationship === PatientRelationship.SELF
      )
        throw new BadRequestException(
          'Không cập nhật liên kết chính chủ bằng API này',
        );
      Object.assign(access, {
        ...(dto.relationship ? { relationship: dto.relationship } : {}),
        ...(dto.accessLevel ? { accessLevel: dto.accessLevel } : {}),
        ...(dto.note !== undefined ? { note: dto.note } : {}),
      });
      if (
        actor.accountType === AccountType.STAFF &&
        dto.isLegalGuardian !== undefined
      )
        access.isLegalGuardian = dto.isLegalGuardian;
      return repository.save(access);
    });
  }
  async revokeAccess(id: string, actor: AccountActor) {
    const repository = this.db.getRepository(PatientProfileAccess);
    const access = await repository.findOneBy({ id });
    if (!access) throw new NotFoundException('Không tìm thấy quyền');
    await this.assertCanManage(actor, access.patientId);
    if (access.relationship === PatientRelationship.SELF)
      throw new BadRequestException(
        'Không thu hồi liên kết chính chủ bằng API người thân',
      );
    await repository.update(id, {
      isActive: false,
      status: AccessStatus.REVOKED,
    });
  }
  async issueVerification(
    patientId: string,
    dto: IssueProfileVerificationDto,
    actor: AccountActor,
    manager = this.db.manager,
  ) {
    if (actor.accountType !== AccountType.STAFF)
      throw new ForbiddenException('Chỉ nhân sự được xác minh hồ sơ');
    if (
      !(await manager
        .getRepository(Patient)
        .existsBy({ id: patientId, isActive: true })) ||
      !(await manager
        .getRepository(PatientAccount)
        .existsBy({ id: dto.patientAccountId, isActive: true }))
    )
      throw new NotFoundException('Hồ sơ hoặc tài khoản không tồn tại');
    const token = randomBytes(32).toString('hex');
    const expiresAt = new Date(Date.now() + 10 * 60_000);
    await manager
      .getRepository(ProfileLinkVerification)
      .save({
        patientId,
        patientAccountId: dto.patientAccountId,
        relationship: dto.relationship,
        accessLevel:
          dto.relationship === PatientRelationship.SELF
            ? PatientAccessLevel.FULL_ACCESS
            : (dto.accessLevel ?? PatientAccessLevel.BOOKING_ONLY),
        verifiedByStaffId: actor.id,
        verificationReference: dto.verificationReference,
        tokenDigest: secretDigest(token),
        expiresAt,
      });
    return { verificationToken: token, expiresAt };
  }
  async redeemVerification(token: string, actor: AccountActor) {
    if (actor.accountType !== AccountType.PATIENT)
      throw new ForbiddenException();
    return this.db.transaction(async (manager) => {
      // Serialize all ownership operations for one account before locking patient/grant rows.
      await manager
        .getRepository(PatientAccount)
        .findOneOrFail({
          where: { id: actor.id, isActive: true },
          lock: { mode: 'pessimistic_write' },
        });
      const verifications = manager.getRepository(ProfileLinkVerification);
      const verification = await verifications.findOne({
        where: { tokenDigest: secretDigest(token) },
        lock: { mode: 'pessimistic_write' },
      });
      if (
        !verification ||
        verification.patientAccountId !== actor.id ||
        verification.usedAt ||
        verification.expiresAt.getTime() <= Date.now()
      )
        throw new BadRequestException(
          'Token xác minh không hợp lệ hoặc đã hết hạn',
        );
      const patients = manager.getRepository(Patient);
      const patient = await patients.findOne({
        where: { id: verification.patientId, isActive: true },
        lock: { mode: 'pessimistic_write' },
      });
      if (!patient) throw new NotFoundException('Hồ sơ không hoạt động');
      if (verification.relationship === PatientRelationship.SELF) {
        if (patient.patientAccountId && patient.patientAccountId !== actor.id)
          throw new ConflictException('Hồ sơ đã có chính chủ');
        const other = await patients.exists({
          where: { patientAccountId: actor.id, id: Not(patient.id) },
        });
        if (other)
          throw new ConflictException('Tài khoản đã có hồ sơ chính chủ');
        await patients.update(patient.id, {
          patientAccountId: actor.id,
          ownershipVerifiedAt: new Date(),
        });
      }
      const grants = manager.getRepository(PatientProfileAccess);
      const existing = await grants.findOneBy({
        patientAccountId: actor.id,
        patientId: patient.id,
      });
      if (
        existing?.relationship === PatientRelationship.SELF &&
        verification.relationship !== PatientRelationship.SELF
      )
        throw new ConflictException(
          'Không ghi đè liên kết chính chủ bằng quan hệ người thân',
        );
      const access = await grants.save(
        grants.create({
          ...existing,
          patientAccountId: actor.id,
          patientId: patient.id,
          relationship: verification.relationship,
          accessLevel: verification.accessLevel,
          status: AccessStatus.ACTIVE,
          isActive: true,
          verifiedAt: new Date(),
          verifiedByStaffId: verification.verifiedByStaffId,
        }),
      );
      await verifications.update(verification.id, { usedAt: new Date() });
      return access;
    });
  }
}
