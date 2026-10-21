import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  DataSource,
  FindOptionsSelect,
  FindOptionsWhere,
  ILike,
  In,
  IsNull,
  Not,
} from 'typeorm';
import { AccountType } from '../../core/identity/account-type';
import { SessionService } from '../../core/identity/session.service';
import { AuthProvider } from '../../core/enums/commom.enum';
import { AuditAction, AuditLog } from '../audit_logs/entities/audit_log.entity';
import { PatientProfileAccess } from '../user_patient_access/entities/user-patient-access.entity';
import { PatientAccount } from './entities/patient-account.entity';
import { PatientAuthProvider } from './entities/patient-auth-provider.entity';
import {
  AdminPatientAccountQueryDto,
  AdminUpdatePatientAccountDto,
} from './dto/admin-patient-account.dto';

const PUBLIC_ACCOUNT_SELECT: FindOptionsSelect<PatientAccount> = {
  id: true,
  fullName: true,
  email: true,
  phone: true,
  avatar: true,
  isActive: true,
  emailVerifiedAt: true,
  phoneVerifiedAt: true,
  createdAt: true,
  updatedAt: true,
};

@Injectable()
export class AdminPatientAccountsService {
  constructor(
    private readonly db: DataSource,
    private readonly sessions: SessionService,
  ) {}
  private async present(accounts: PatientAccount[]) {
    if (!accounts.length) return [];
    const ids = accounts.map((account) => account.id);
    // Read only IDs for password presence; administrative responses never load hashes.
    const [localAccounts, providers] = await Promise.all([
      this.db.getRepository(PatientAccount).find({
        where: { id: In(ids), password: Not(IsNull()) },
        select: { id: true },
      }),
      this.db.getRepository(PatientAuthProvider).find({
        where: { patientAccountId: In(ids) },
        select: { patientAccountId: true, provider: true },
      }),
    ]);
    const localIds = new Set(localAccounts.map((account) => account.id));
    return accounts.map((account) => ({
      ...account,
      accountType: AccountType.PATIENT,
      loginMethods: [
        ...(localIds.has(account.id) ? [AuthProvider.LOCAL] : []),
        ...providers
          .filter((link) => link.patientAccountId === account.id)
          .map((link) => link.provider),
      ],
    }));
  }
  async list(query: AdminPatientAccountQueryDto) {
    const { page = 1, limit = 10, search, isActive, provider } = query;
    const filters: FindOptionsWhere<PatientAccount> = {
      ...(isActive !== undefined ? { isActive } : {}),
      ...(provider === AuthProvider.LOCAL
        ? { password: Not(IsNull()) }
        : provider
          ? { authProviders: { provider } }
          : {}),
    };
    const pattern = search
      ? ILike(`%${search.replace(/[\\%_]/g, '\\$&')}%`)
      : undefined;
    const where:
      FindOptionsWhere<PatientAccount> | FindOptionsWhere<PatientAccount>[] =
      pattern
        ? [
            { ...filters, fullName: pattern },
            { ...filters, email: pattern },
            { ...filters, phone: pattern },
          ]
        : filters;
    const [accounts, total] = await this.db
      .getRepository(PatientAccount)
      .findAndCount({
        where,
        select: PUBLIC_ACCOUNT_SELECT,
        order: { createdAt: 'DESC', id: 'ASC' },
        skip: (page - 1) * limit,
        take: limit,
      });
    return {
      data: await this.present(accounts),
      pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
    };
  }
  async detail(id: string) {
    const entity = await this.db
      .getRepository(PatientAccount)
      .findOne({ where: { id }, select: PUBLIC_ACCOUNT_SELECT });
    if (!entity)
      throw new NotFoundException('Không tìm thấy tài khoản bệnh nhân');
    const [account] = await this.present([entity]);
    const providers = await this.db.getRepository(PatientAuthProvider).find({
      where: { patientAccountId: id },
      select: { id: true, provider: true, createdAt: true },
      order: { createdAt: 'ASC' },
    });
    const profiles = await this.db.getRepository(PatientProfileAccess).find({
      where: { patientAccountId: id },
      relations: { patient: true },
      select: {
        id: true,
        patientId: true,
        relationship: true,
        accessLevel: true,
        status: true,
        isActive: true,
        verifiedAt: true,
        patient: {
          id: true,
          fullName: true,
          patientCode: true,
          isActive: true,
        },
      },
      order: { createdAt: 'ASC' },
    });
    return { ...account, providers, profiles };
  }
  async update(id: string, dto: AdminUpdatePatientAccountDto, staffId: string) {
    if (dto.fullName == null && dto.isActive == null)
      throw new BadRequestException('Chưa có thông tin cần cập nhật');
    const revoke = await this.db.transaction(async (manager) => {
      const repository = manager.getRepository(PatientAccount);
      const account = await repository.findOne({
        where: { id },
        lock: { mode: 'pessimistic_write' },
      });
      if (!account)
        throw new NotFoundException('Không tìm thấy tài khoản bệnh nhân');
      const statusChanged =
        dto.isActive != null && dto.isActive !== account.isActive;
      const before = { fullName: account.fullName, isActive: account.isActive };
      if (dto.fullName != null) account.fullName = dto.fullName;
      if (dto.isActive != null) account.isActive = dto.isActive;
      if (statusChanged) account.authVersion += 1;
      await repository.save(account);
      await manager.getRepository(AuditLog).save({
        userId: staffId,
        action: AuditAction.UPDATE,
        entityName: 'PatientAccount',
        entityId: id,
        oldValue: before,
        newValue: { fullName: account.fullName, isActive: account.isActive },
      });
      return statusChanged;
    });
    if (revoke) await this.sessions.revoke(AccountType.PATIENT, id);
    return this.detail(id);
  }
  async revokeSessions(id: string, staffId: string) {
    await this.db.transaction(async (manager) => {
      const repository = manager.getRepository(PatientAccount);
      const account = await repository.findOne({
        where: { id },
        lock: { mode: 'pessimistic_write' },
      });
      if (!account)
        throw new NotFoundException('Không tìm thấy tài khoản bệnh nhân');
      await repository.update(id, { authVersion: account.authVersion + 1 });
      await manager.getRepository(AuditLog).save({
        userId: staffId,
        action: AuditAction.LOGOUT,
        entityName: 'PatientAccount',
        entityId: id,
        newValue: { reason: 'ADMIN_REVOKE_SESSIONS' },
      });
    });
    await this.sessions.revoke(AccountType.PATIENT, id);
    return { message: 'Đã thu hồi phiên đăng nhập của tài khoản bệnh nhân' };
  }
}
