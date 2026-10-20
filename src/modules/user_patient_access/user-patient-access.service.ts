import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { ILike } from 'typeorm';
import { UserPatientAccess } from './entities/user-patient-access.entity';
import { Patient } from '../patients/entities/patient.entity';
import { PatientRelationship, UserRole } from 'src/core/enums/commom.enum';
import {
  GrantAccessDto,
  MyPatientsQueryDto,
  UpdateAccessDto,
} from './dto/user-patient-access.dto';

@Injectable()
export class UserPatientAccessService {
  constructor(
    @InjectRepository(UserPatientAccess)
    private readonly accessRepo: Repository<UserPatientAccess>,
    @InjectRepository(Patient)
    private readonly patientRepo: Repository<Patient>,
  ) {}

  async findMyPatients(userId: string, query: MyPatientsQueryDto = {}) {
    const data = await this.accessRepo.find({
      where: query.search
        ? [
            {
              userId,
              isActive: true,
              patient: { fullName: ILike(`%${query.search}%`) },
            },
            {
              userId: userId,
              isActive: true,
              ...(query.relationship && { relationship: query.relationship }),
              ...(query.isLegalGuardian !== undefined && {
                isLegalGuardian:
                  query.isLegalGuardian === true ||
                  query.isLegalGuardian === ('true' as any),
              }),
              patient: { patientCode: ILike(`%${query.search}%`) },
            },
          ]
        : {
            userId: userId,
            isActive: true,
            ...(query.relationship && { relationship: query.relationship }),
            ...(query.isLegalGuardian !== undefined && {
              isLegalGuardian:
                query.isLegalGuardian === true ||
                query.isLegalGuardian === ('true' as any),
            }),
          },
      select: {
        id: true,
        patientId: true,
        userId: true,
        createdAt: true,
        patient: {
          id: true,
          patientCode: true,
          fullName: true,
          dateOfBirth: true,
          gender: true,
          phone: true,
        },
      },
      relations: { patient: true },
      order: { createdAt: 'DESC' },
    });
    return data;
  }

  async findAccessorsOfPatient(
    patientId: string,
    query: MyPatientsQueryDto = {},
  ) {
    return this.accessRepo.find({
      where: query.search
        ? [
            {
              patientId,
              ...(query.relationship && { relationship: query.relationship }),
              ...(query.isLegalGuardian !== undefined && {
                isLegalGuardian:
                  query.isLegalGuardian === true ||
                  query.isLegalGuardian === ('true' as any),
              }),
              user: { fullName: ILike(`%${query.search}%`) },
            },
            {
              patientId,
              ...(query.relationship && { relationship: query.relationship }),
              ...(query.isLegalGuardian !== undefined && {
                isLegalGuardian:
                  query.isLegalGuardian === true ||
                  query.isLegalGuardian === ('true' as any),
              }),
              user: { email: ILike(`%${query.search}%`) },
            },
          ]
        : {
            patientId,
            ...(query.relationship && { relationship: query.relationship }),
            ...(query.isLegalGuardian !== undefined && {
              isLegalGuardian:
                query.isLegalGuardian === true ||
                query.isLegalGuardian === ('true' as any),
            }),
          },
      select: {
        id: true,
        patientId: true,
        userId: true,
        createdAt: true,
        user: { id: true, fullName: true, email: true, avatar: true },
      },
      relations: { user: true },
      order: { createdAt: 'DESC' },
    });
  }

  /**
   * Kiểm tra User có quyền truy cập vào một hồ sơ Patient không.
   * Trả về bản ghi access nếu có, null nếu không có.
   */
  async checkAccess(
    userId: string,
    patientId: string,
  ): Promise<UserPatientAccess | null> {
    return this.accessRepo.findOne({
      where: { userId: userId, patientId, isActive: true },
    });
  }

  // ---------------------------------------------------------------------------
  // Cấp quyền
  // ---------------------------------------------------------------------------

  /**
   * Cấp quyền truy cập hồ sơ bệnh nhân cho một User.
   * Người gọi API phải là:
   *   - Chính chủ của hồ sơ (patient.userId === requesterId), HOẶC
   *   - Nhân viên y tế (STAFF/ADMIN)
   */
  async grantAccess(
    dto: GrantAccessDto,
    requesterId: string,
    requesterRole: UserRole,
  ): Promise<UserPatientAccess> {
    const patient = await this.patientRepo.findOne({
      where: { id: dto.patientId },
    });
    if (!patient) {
      throw new NotFoundException(
        `Không tìm thấy hồ sơ bệnh nhân ID: ${dto.patientId}`,
      );
    }

    // Kiểm tra quyền cấp phát
    const isMedicalStaff = [
      UserRole.ADMIN,
      UserRole.SUPER_ADMIN,
      UserRole.STAFF,
      UserRole.MANAGER,
    ].includes(requesterRole);
    const isOwner = patient.userId === requesterId;

    if (!isMedicalStaff && !isOwner) {
      throw new ForbiddenException(
        'Chỉ chính chủ hồ sơ hoặc nhân viên y tế mới có thể cấp quyền truy cập',
      );
    }

    // Kiểm tra trùng lặp
    const existing = await this.accessRepo.findOne({
      where: { userId: dto.userId, patientId: dto.patientId },
    });
    if (existing) {
      existing.isActive = true;
      existing.relationship = dto.relationship;
      existing.isLegalGuardian =
        dto.isLegalGuardian ?? existing.isLegalGuardian;
      existing.note = dto.note ?? existing.note;
      return this.accessRepo.save(existing);
    }

    const newAccess = this.accessRepo.create({
      userId: dto.userId,
      patientId: dto.patientId,
      relationship: dto.relationship,
      isLegalGuardian: dto.isLegalGuardian ?? false,
      note: dto.note,
    });

    return this.accessRepo.save(newAccess);
  }

  /**
   * Người dùng tự cấp quyền cho mình khi đặt lịch lần đầu cho người thân.
   * Status sẽ là ACTIVE (đặt lịch hộ không cần chờ phê duyệt từ người thân).
   * Nhưng access_level mặc định là BOOKING_ONLY — không tự động xem bệnh án.
   */
  async grantSelfAccess(
    userId: string,
    patientId: string,
    relationship: PatientRelationship,
    isLegalGuardian: boolean = false,
  ): Promise<UserPatientAccess> {
    const existing = await this.accessRepo.findOne({
      where: { userId, patientId },
    });
    if (existing) {
      if (!existing.isActive)
        throw new ForbiddenException('Quyền truy cập đã bị thu hồi');
      return existing;
    }

    return this.accessRepo.save(
      this.accessRepo.create({
        userId: userId,
        patientId,
        relationship,

        isLegalGuardian,
      }),
    );
  }

  // ---------------------------------------------------------------------------
  // Cập nhật & Thu hồi quyền
  // ---------------------------------------------------------------------------

  async updateAccess(
    accessId: string,
    dto: UpdateAccessDto,
    requesterId: string,
    requesterRole: UserRole,
  ): Promise<UserPatientAccess> {
    const access = await this.accessRepo.findOne({
      where: { id: accessId },
      relations: { patient: true },
    });
    if (!access)
      throw new NotFoundException('Không tìm thấy bản ghi quyền truy cập');

    const isMedicalStaff = [
      UserRole.ADMIN,
      UserRole.SUPER_ADMIN,
      UserRole.STAFF,
    ].includes(requesterRole);
    const isOwner = access.patient?.userId === requesterId;

    if (!isMedicalStaff && !isOwner) {
      throw new ForbiddenException(
        'Không có quyền thay đổi cấu hình truy cập này',
      );
    }

    Object.assign(access, dto);
    return this.accessRepo.save(access);
  }

  /**
   * Thu hồi quyền truy cập (chính chủ thu hồi quyền của người đặt hộ).
   */
  async revokeAccess(
    accessId: string,
    requesterId: string,
    requesterRole: UserRole,
  ): Promise<void> {
    const access = await this.accessRepo.findOne({
      where: { id: accessId },
      relations: { patient: true },
    });
    if (!access)
      throw new NotFoundException('Không tìm thấy bản ghi quyền truy cập');

    const isMedicalStaff = [
      UserRole.ADMIN,
      UserRole.SUPER_ADMIN,
      UserRole.STAFF,
    ].includes(requesterRole);
    const isOwner = access.patient?.userId === requesterId;

    if (!isMedicalStaff && !isOwner) {
      throw new ForbiddenException('Không có quyền thu hồi truy cập này');
    }

    access.isActive = false;
    await this.accessRepo.save(access);
  }

  async createSelfAccessAfterLink(
    userId: string,
    patientId: string,
  ): Promise<void> {
    const existing = await this.accessRepo.findOne({
      where: { userId, patientId, relationship: PatientRelationship.SELF },
    });
    if (existing) return;

    await this.accessRepo.save(
      this.accessRepo.create({
        userId,
        patientId,
        relationship: PatientRelationship.SELF,
      }),
    );
  }
}
