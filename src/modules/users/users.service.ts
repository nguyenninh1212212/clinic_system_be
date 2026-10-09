import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import * as bcrypt from 'bcrypt';
import { RedisService } from 'src/core/cache/redis-cache.service';
import { AuthProvider, UserRole } from 'src/core/enums/commom.enum';
import { FindOptionsWhere, ILike, In, Repository } from 'typeorm';
import { Permission } from '../permissions/entities/permission.entity';
import {
  ChangePasswordByUserDto,
  CreateUserDto,
  UpdateUserDto,
  UpdateUserPermissionDto,
} from './dto/user.dto';
import { UserProvider } from './entities/user-provider.entity';
import { User } from './entities/user.entity';
import {
  IUser,
  IUserPaginationFilter,
  IUserPaginationResult,
} from './interfaces/user.interface';
import { RegisterDto } from '../auth/dto/social-login.dto';
import { SocialProfile } from '../auth/social-auth.service';
import { Patient } from '../patients/entities/patient.entity';
import { PatientsService } from '../patients/patients.service';
import { UserPatientAccessService } from '../user_patient_access/user-patient-access.service';
import { PatientRelationship } from 'src/core/enums/commom.enum';
import { RabbitMQService } from 'src/core/rabbitmq/rabbitmq.service';
import { RABBITMQ_PATTERNS } from 'src/core/rabbitmq/rabbitmq.patterns';

@Injectable()
export class UsersService {
  constructor(
    @InjectRepository(User)
    private readonly usersRepository: Repository<User>,
    @InjectRepository(UserProvider)
    private readonly userProviderRepository: Repository<UserProvider>,
    @InjectRepository(Permission)
    private readonly permissionRepository: Repository<Permission>,
    @InjectRepository(Patient)
    private readonly patientRepository: Repository<Patient>,
    private readonly rabbitMQService: RabbitMQService,
    private readonly redisService: RedisService,
    private readonly patientsService: PatientsService,
    private readonly userPatientAccessService: UserPatientAccessService,
    // private readonly storageService: StorageService,
  ) {}

  async findByEmail(email: string) {
    return this.usersRepository
      .createQueryBuilder('user')
      .addSelect('user.password')
      .where('user.email = :email', { email })
      .getOne();
  }

  async create(user: CreateUserDto): Promise<IUser> {
    const existingUser = await this.findByEmail(user.email);
    if (existingUser) {
      throw new BadRequestException('Email đã tồn tại');
    }
    const hashedPassword = await this.hashPassword(user.password);
    const newUser: User = this.usersRepository.create({
      ...user,
      password: hashedPassword,
      departmentId: user.departmentId,
      positionId: user.positionId,
    });
    const savedUser = await this.usersRepository.save(newUser);

    // Record local provider
    await this.userProviderRepository.save(
      this.userProviderRepository.create({
        userId: savedUser.id,
        provider: AuthProvider.LOCAL,
        providerId: savedUser.id,
        providerEmail: savedUser.email,
      }),
    );

    const userData = await this.findById(savedUser.id);
    if (!userData) {
      throw new BadRequestException('Không tìm thấy người dùng');
    }
    return userData;
  }

  async update(id: string, user: UpdateUserDto): Promise<IUser> {
    const existingUser = await this.findById(id);
    if (!existingUser) {
      throw new BadRequestException('Không tìm thấy người dùng');
    }
    if (user.isActive === false) {
      await this.redisService.set(
        `user_active:${existingUser.id}`,
        user.isActive.toString(),
      );
    }

    await this.usersRepository.update(id, {
      ...user,
      departmentId: user.departmentId as number,
      positionId: user.positionId as number,
    });

    const userData = await this.findById(id);
    if (!userData) {
      throw new BadRequestException('Không tìm thấy người dùng');
    }
    return userData;
  }

  async updatePermission(id: string, permission: UpdateUserPermissionDto) {
    const existingUser = await this.usersRepository.findOne({ where: { id } });
    if (!existingUser) {
      throw new BadRequestException('Không tìm thấy người dùng');
    }
    const permissionEntities = await this.permissionRepository.findBy({
      id: In(permission.permissions),
    });
    existingUser.permissions = permissionEntities;
    await this.usersRepository.save(existingUser);
    const userData = await this.getUserWithPermissions(id);
    if (!userData) {
      throw new BadRequestException('Không tìm thấy người dùng');
    }
    return userData;
  }

  async updatePassword(userId: string, hashedPassword: string): Promise<void> {
    await this.usersRepository.update(userId, { password: hashedPassword });
  }

  async findById(id: string): Promise<IUser | null> {
    const user = await this.usersRepository.findOne({
      where: { id },
      relations: { permissions: true, position: true },
    });
    if (!user) {
      return null;
    }
    return {
      id: user.id,
      fullName: user.fullName,
      email: user.email,
      role: user.role,
      avatar: user.avatar,
      isActive: user.isActive,
      createdAt: user.createdAt,
      departmentId: user.departmentId,
      positionId: user.positionId,
      position: user.position
        ? {
            positionCode: user.position.positionCode,
            positionTitle: user.position.positionTitle,
            description: user.position.description,
            level: user.position.level,
          }
        : undefined,
    };
  }

  async getUserWithPermissions(userId: string) {
    return this.usersRepository.findOne({
      where: { id: userId, isActive: true },
      relations: { permissions: true },
      select: { id: true, role: true, permissions: true },
    });
  }

  async find(query: FindOptionsWhere<User>): Promise<User[]> {
    return this.usersRepository.find({ where: query });
  }

  async findWithPagination(
    filter: IUserPaginationFilter,
  ): Promise<IUserPaginationResult> {
    const { page, limit, search, role, departmentId, positionId, isActive } = filter;
    const offset = (Number(page) - 1) * Number(limit);
    const baseFilter = {
      ...(role && { role: role as UserRole }),
      ...(departmentId !== undefined && { departmentId }),
      ...(positionId !== undefined && { positionId }),
      ...(isActive !== undefined && { isActive: isActive === true || isActive === 'true' as any }),
    };

    const [users, total] = await this.usersRepository.findAndCount({
      where: search
        ? [
            { ...baseFilter, fullName: ILike(`%${search}%`) },
            { ...baseFilter, email: ILike(`%${search}%`) },
          ]
        : baseFilter,
      select: {
        id: true,
        fullName: true,
        email: true,
        role: true,
        avatar: true,
        departmentId: true,
        positionId: true,
        isActive: true,
        createdAt: true,
        position: {
          positionCode: true,
          positionTitle: true,
          description: true,
          level: true,
        },
      },
      relations: { position: true },
      order: { createdAt: 'DESC' },
      skip: offset,
      take: limit,
    });

    const data: IUser[] = users.map((user) => ({
      id: user.id,
      fullName: user.fullName,
      email: user.email,
      role: user.role,
      departmentId: user.departmentId,
      positionId: user.positionId,
      isActive: user.isActive,
      createdAt: user.createdAt,
      position: user.position
        ? {
            positionCode: user.position.positionCode,
            positionTitle: user.position.positionTitle,
            description: user.position.description,
            level: user.position.level,
          }
        : undefined,
    }));

    return {
      data,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  async changePassword(id: string, password: string) {
    const hashedPassword = await bcrypt.hash(password, 10);
    await this.usersRepository.update(id, { password: hashedPassword });
    return true;
  }

  async changePasswordByUser(
    id: string,
    changePasswordDto: ChangePasswordByUserDto,
  ) {
    const user = await this.findByIdWithPassword(id);
    if (!user) {
      throw new BadRequestException('User not found');
    }
    const isPasswordValid = await bcrypt.compare(
      changePasswordDto.oldPassword,
      user.password!,
    );
    if (!isPasswordValid) {
      throw new BadRequestException('Old password is incorrect');
    }
    const hashedPassword = await bcrypt.hash(changePasswordDto.password, 10);
    await this.usersRepository.update(id, { password: hashedPassword });
    return true;
  }

  // async uploadAvatar(avatar: Express.Multer.File, userId: string) {
  //   // const uploadedAvatar = await this.storageService.uploadFile(avatar, 'users', true, true);
  //   await this.usersRepository.update(userId, {
  //     avatar: uploadedAvatar.url,
  //   });
  //   return uploadedAvatar.url;
  // }

  private async hashPassword(password: string): Promise<string> {
    const salt = await bcrypt.genSalt();
    return bcrypt.hash(password, salt);
  }

  private async findByIdWithPassword(id: string): Promise<User | null> {
    return this.usersRepository
      .createQueryBuilder('user')
      .addSelect('user.password')
      .where('user.id = :id', { id })
      .getOne();
  }

  /**
   * Register a new user with standard email/password, or set password if created via social provider
   */
  async register(registerDto: RegisterDto): Promise<User> {
    const email = registerDto.email.toLowerCase();
    const existingUser = await this.findByEmail(email);

    if (existingUser) {
      if (existingUser.password) {
        throw new BadRequestException(
          'Email đã tồn tại. Vui lòng đăng nhập bằng mật khẩu.',
        );
      }
      // User was registered via Google / Facebook earlier and didn't have password yet:
      const hashedPassword = await this.hashPassword(registerDto.password);
      existingUser.password = hashedPassword;
      if (!existingUser.fullName && registerDto.fullName) {
        existingUser.fullName = registerDto.fullName;
      }
      await this.usersRepository.save(existingUser);

      // Add LOCAL provider if not exists
      const hasLocal = await this.userProviderRepository.findOne({
        where: { userId: existingUser.id, provider: AuthProvider.LOCAL },
      });
      if (!hasLocal) {
        await this.userProviderRepository.save(
          this.userProviderRepository.create({
            userId: existingUser.id,
            provider: AuthProvider.LOCAL,
            providerId: existingUser.id,
            providerEmail: existingUser.email,
          }),
        );
      }

      await this.linkPatientProfile(existingUser.id, existingUser.email);

      return existingUser;
    }

    // Brand new user
    const hashedPassword = await this.hashPassword(registerDto.password);
    const newUser = this.usersRepository.create({
      email,
      password: hashedPassword,
      fullName: registerDto.fullName,
      role: UserRole.USER,
      isActive: true,
    });
    const savedUser = await this.usersRepository.save(newUser);

    // Save LOCAL provider link
    await this.userProviderRepository.save(
      this.userProviderRepository.create({
        userId: savedUser.id,
        provider: AuthProvider.LOCAL,
        providerId: savedUser.id,
        providerEmail: savedUser.email,
      }),
    );

    // Auto-link hồ sơ bệnh nhân nếu bác sĩ đã tạo trước
    await this.linkPatientProfile(savedUser.id, savedUser.email);

    return savedUser;
  }

  /**
   * Link hồ sơ bệnh nhân vào tài khoản vừa đăng ký bằng thuật toán matching đa cấp.
   * Thứ tự ưu tiên:
   *   1. CCCD + Ngày sinh (hard match, độ tin cậy 100%)
   *   2. Mã BHYT         (hard match, độ tin cậy 100%)
   *   3. Email            (soft match, cần thận vì có thể trùng email giữa người thân)
   *
   * Sau khi link thành công:
   *   - Tạo UserPatientAccess với SELF + FULL_ACCESS
   *   - Hạ cấp quyền của những người đặt hộ trước xuống BOOKING_ONLY
   */
  private async linkPatientProfile(
    userId: string,
    email: string,
    identityNumber?: string,
    dateOfBirth?: Date,
    insuranceCode?: string,
  ): Promise<void> {
    const patient = await this.patientsService.findMatchingPatientForUser(
      email,
      identityNumber,
      dateOfBirth,
      insuranceCode,
    );

    if (patient && !patient.userId) {
      Promise.all([
        this.rabbitMQService.emit(
          RABBITMQ_PATTERNS.ACCOUNT.LINK_ACCOUNT_PATIENT,
          {
            patientId: patient.id,
            userId: userId,
          },
        ),
        this.rabbitMQService.emit(RABBITMQ_PATTERNS.ACCOUNT.LINK_ACCOUNT, {
          patientId: patient.id,
          userId: userId,
        }),
      ]);
    }
  }

  async findOrCreateSocialUser(profile: SocialProfile): Promise<User> {
    const existingProvider = await this.userProviderRepository.findOne({
      where: { provider: profile.provider, providerId: profile.providerId },
    });

    if (existingProvider && existingProvider.user) {
      return existingProvider.user;
    }

    // 2. If provider link doesn't exist, we MUST have an email to resolve/link identity
    if (!profile.email) {
      throw new BadRequestException(
        `Tài khoản ${profile.provider} không cung cấp địa chỉ email. Vui lòng cấp quyền email hoặc liên kết tài khoản sau khi đăng nhập.`,
      );
    }

    const email = profile.email.toLowerCase();
    let user = await this.findByEmail(email);

    if (user) {
      // ACCOUNT LINKING: User already exists (via Local or another 3rd-party provider).
      // Link this provider to the SAME existing user entity!
      const newProvider = this.userProviderRepository.create({
        userId: user.id,
        provider: profile.provider,
        providerId: profile.providerId,
        providerEmail: email,
        metadata: profile.raw,
      });
      await this.userProviderRepository.save(newProvider);

      // Optionally backfill missing avatar or fullName
      let shouldUpdate = false;
      if (!user.avatar && profile.avatar) {
        user.avatar = profile.avatar;
        shouldUpdate = true;
      }
      if (!user.fullName && profile.fullName) {
        user.fullName = profile.fullName;
        shouldUpdate = true;
      }
      if (shouldUpdate) {
        await this.usersRepository.save(user);
      }

      return user;
    }

    // 3. User does not exist at all -> Register new user with this 3rd-party provider
    const newUser = this.usersRepository.create({
      email,
      fullName: profile.fullName || email,
      avatar: profile.avatar,
      role: UserRole.USER,
      isActive: true,
    });
    const savedUser = await this.usersRepository.save(newUser);

    const newProvider = this.userProviderRepository.create({
      userId: savedUser.id,
      provider: profile.provider,
      providerId: profile.providerId,
      providerEmail: email,
      metadata: profile.raw,
    });
    await this.userProviderRepository.save(newProvider);

    return savedUser;
  }

  /**
   * Link an additional social provider to an authenticated user
   */
  async linkSocialProvider(
    userId: string,
    profile: SocialProfile,
  ): Promise<UserProvider> {
    const existingLink = await this.userProviderRepository.findOne({
      where: { provider: profile.provider, providerId: profile.providerId },
    });

    if (existingLink) {
      if (existingLink.userId === userId) {
        throw new BadRequestException(
          `Tài khoản ${profile.provider} này đã được liên kết với bạn.`,
        );
      }
      throw new BadRequestException(
        `Tài khoản ${profile.provider} này đã được liên kết với một người dùng khác.`,
      );
    }

    const user = await this.usersRepository.findOne({ where: { id: userId } });
    if (!user) {
      throw new NotFoundException('Không tìm thấy người dùng');
    }

    const newProvider = this.userProviderRepository.create({
      userId,
      provider: profile.provider,
      providerId: profile.providerId,
      providerEmail: profile.email || user.email,
      metadata: profile.raw,
    });
    return this.userProviderRepository.save(newProvider);
  }

  /**
   * Unlink a social provider from an authenticated user
   */
  async unlinkSocialProvider(
    userId: string,
    provider: AuthProvider,
  ): Promise<boolean> {
    const user = await this.findByIdWithPassword(userId);
    if (!user) {
      throw new NotFoundException('Không tìm thấy người dùng');
    }

    const linkedProviders = await this.userProviderRepository.find({
      where: { userId },
    });

    const targetProvider = linkedProviders.find((p) => p.provider === provider);
    if (!targetProvider) {
      throw new BadRequestException(
        `Tài khoản chưa được liên kết với ${provider}`,
      );
    }

    // Guard: User must have at least one valid authentication method left
    const hasPassword = Boolean(user.password);
    const otherProviders = linkedProviders.filter(
      (p) => p.provider !== provider,
    );

    if (!hasPassword && otherProviders.length === 0) {
      throw new BadRequestException(
        'Không thể hủy liên kết phương thức đăng nhập duy nhất. Vui lòng thiết lập mật khẩu hoặc liên kết phương thức khác trước.',
      );
    }

    await this.userProviderRepository.remove(targetProvider);
    return true;
  }

  /**
   * Get all linked auth providers for a user
   */
  async getUserProviders(userId: string): Promise<string[]> {
    const user = await this.findByIdWithPassword(userId);
    if (!user) {
      throw new NotFoundException('Không tìm thấy người dùng');
    }

    const providers = await this.userProviderRepository.find({
      where: { userId },
    });

    const providerList = providers.map((p) => p.provider as string);
    if (user.password && !providerList.includes(AuthProvider.LOCAL)) {
      providerList.push(AuthProvider.LOCAL);
    }

    return providerList;
  }

  /**
   * Set password for user who doesn't have a password yet (e.g. social signup)
   */
  async setPasswordForSocialUser(
    userId: string,
    newPassword: string,
  ): Promise<boolean> {
    const user = await this.usersRepository.findOne({ where: { id: userId } });
    if (!user) {
      throw new NotFoundException('Không tìm thấy người dùng');
    }
    const hashedPassword = await this.hashPassword(newPassword);
    await this.usersRepository.update(userId, { password: hashedPassword });

    const hasLocal = await this.userProviderRepository.findOne({
      where: { userId, provider: AuthProvider.LOCAL },
    });
    if (!hasLocal) {
      await this.userProviderRepository.save(
        this.userProviderRepository.create({
          userId,
          provider: AuthProvider.LOCAL,
          providerId: userId,
          providerEmail: user.email,
        }),
      );
    }
    return true;
  }
}
