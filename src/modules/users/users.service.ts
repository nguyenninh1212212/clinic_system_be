import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { AuthProvider, UserRole } from 'src/core/enums/commom.enum';
import { AccountType, STAFF_ROLES } from 'src/core/identity/account-type';
import { PasswordService } from 'src/core/identity/password.service';
import { SessionService } from 'src/core/identity/session.service';
import { FindOptionsWhere, ILike, In, Repository } from 'typeorm';
import { MedicalRegisterDto } from '../auth/dto/medical-register.dto';
import { Doctor } from '../doctors/entities/doctor.entity';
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

@Injectable()
export class UsersService {
  constructor(
    @InjectRepository(User)
    private readonly usersRepository: Repository<User>,
    @InjectRepository(UserProvider)
    private readonly userProviderRepository: Repository<UserProvider>,
    @InjectRepository(Permission)
    private readonly permissionRepository: Repository<Permission>,
    private readonly sessions: SessionService,
    private readonly passwords: PasswordService,
    // private readonly storageService: StorageService,
  ) {}

  async findByEmail(email: string) {
    const user = await this.usersRepository.findOne({
      where: { email: email },
      select: {
        id: true,
        email: true,
        password: true,
        role: true,
        avatar: true,
        fullName: true,
        phone: true,
        isActive: true,
      },
    });
    return user;
  }

  async findByUsername(username: string) {
    return await this.usersRepository.findOne({
      where: { username },
      select: {
        id: true,
        username: true,
        password: true,
        role: true,
        avatar: true,
        fullName: true,
        isActive: true,
        phone: true,
      },
    });
  }

  async findByPhone(phone: string) {
    return await this.usersRepository.findOne({
      where: { phone },
      select: {
        id: true,
        phone: true,
        password: true,
        role: true,
        avatar: true,
        isActive: true,
        fullName: true,
      },
    });
  }

  async create(user: CreateUserDto): Promise<IUser> {
    if (!STAFF_ROLES.some((role) => role === user.role))
      throw new BadRequestException('users chỉ dành cho tài khoản nhân sự');
    user.email = user.email.trim().toLowerCase();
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
    if (!STAFF_ROLES.some((role) => role === user.role))
      throw new BadRequestException('Role nhân sự không hợp lệ');
    const existingUser = await this.findById(id);
    if (!existingUser) {
      throw new BadRequestException('Không tìm thấy người dùng');
    }
    await this.usersRepository.update(id, {
      ...user,
      departmentId: user.departmentId,
      positionId: user.positionId,
    });

    await this.sessions.revoke(AccountType.STAFF, id);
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
    await this.usersRepository.update(userId, {
      password: hashedPassword,
      authVersion: () => '"auth_version" + 1',
    });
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
    const { page, limit, search, role, departmentId, positionId, isActive } =
      filter;
    const offset = (Number(page) - 1) * Number(limit);
    const baseFilter = {
      ...(role && { role: role as UserRole }),
      ...(departmentId !== undefined && { departmentId }),
      ...(positionId !== undefined && { positionId }),
      ...(isActive !== undefined && {
        isActive: isActive === true || isActive === ('true' as any),
      }),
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
    const hashedPassword = await this.passwords.hash(password);
    await this.usersRepository.update(id, {
      password: hashedPassword,
      authVersion: () => '"auth_version" + 1',
    });
    await this.sessions.revoke(AccountType.STAFF, id);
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
    const isPasswordValid = await this.passwords.compare(
      changePasswordDto.oldPassword,
      user.password!,
    );
    if (!isPasswordValid) {
      throw new BadRequestException('Old password is incorrect');
    }
    const hashedPassword = await this.passwords.hash(
      changePasswordDto.password,
    );
    await this.usersRepository.update(id, {
      password: hashedPassword,
      authVersion: () => '"auth_version" + 1',
    });
    await this.sessions.revoke(AccountType.STAFF, id);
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
    return this.passwords.hash(password);
  }

  private async findByIdWithPassword(id: string): Promise<User | null> {
    return this.usersRepository
      .createQueryBuilder('user')
      .addSelect('user.password')
      .where('user.id = :id', { id })
      .getOne();
  }

  async registerMedical(dto: MedicalRegisterDto): Promise<User> {
    const email = dto.email.trim().toLowerCase();
    const password = await this.hashPassword(dto.password);
    try {
      return await this.usersRepository.manager.transaction(async (manager) => {
        const users = manager.getRepository(User);
        if (await users.existsBy({ email })) {
          throw new ConflictException('Email đã tồn tại');
        }
        if (dto.phone && (await users.existsBy({ phone: dto.phone }))) {
          throw new ConflictException('Số điện thoại đã tồn tại');
        }
        if (
          dto.doctor &&
          (await manager
            .getRepository(Doctor)
            .existsBy({ licenseNumber: dto.doctor.licenseNumber }))
        ) {
          throw new ConflictException('Số chứng chỉ hành nghề đã tồn tại');
        }
        const user = await users.save(
          users.create({
            email,
            username: dto.username?.trim().toLowerCase(),
            password,
            fullName: dto.fullName,
            phone: dto.phone,
            departmentId: dto.departmentId,
            positionId: dto.positionId,
            role: dto.doctor ? UserRole.DOCTOR : UserRole.STAFF,
            isActive: true,
          }),
        );
        const providers = manager.getRepository(UserProvider);
        await providers.save(
          providers.create({
            userId: user.id,
            provider: AuthProvider.LOCAL,
            providerId: user.id,
            providerEmail: email,
          }),
        );
        if (dto.doctor) {
          const doctors = manager.getRepository(Doctor);
          await doctors.save(
            doctors.create({
              userId: user.id,
              specialtyId: dto.doctor.specialtyId,
              licenseNumber: dto.doctor.licenseNumber,
              degree: dto.doctor.degree,
              bio: dto.doctor.bio,
              yearsOfExperience: dto.doctor.yearsOfExperience,
            }),
          );
        }
        return user;
      });
    } catch (error) {
      const code = (error as { driverError?: { code?: string } }).driverError
        ?.code;
      if (code === '23505') {
        throw new ConflictException(
          'Email, số điện thoại hoặc chứng chỉ hành nghề đã tồn tại',
        );
      }
      if (code === '23503') {
        throw new BadRequestException('Vị trí hoặc chuyên khoa không tồn tại');
      }
      throw error;
    }
  }
}
