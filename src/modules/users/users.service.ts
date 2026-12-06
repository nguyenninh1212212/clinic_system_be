import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { AuthProvider, StaffCategory, UserRole } from 'src/core/enums/commom.enum';
import { AccountType, STAFF_ROLES } from 'src/core/identity/account-type';
import { PasswordService } from 'src/core/identity/password.service';
import { SessionService } from 'src/core/identity/session.service';
import { Brackets, FindOptionsWhere, In, Repository } from 'typeorm';
import { CloudinaryService } from '../cloudinary/cloudinary.service';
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
    private readonly cloudinaryService: CloudinaryService,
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
        staffCategory: true,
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
        staffCategory: true,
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
        staffCategory: true,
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
    const { permissions, ...userDetails } = user;
    const permissionEntities =
      permissions === undefined
        ? undefined
        : await this.resolvePermissions(permissions);
    const hashedPassword = await this.hashPassword(user.password);
    const newUser: User = this.usersRepository.create({
      ...userDetails,
      password: hashedPassword,
      positionId: user.positionId,
      staffCategory: user.role === UserRole.STAFF ? (user.staffCategory ?? StaffCategory.MEDICAL_STAFF) : StaffCategory.MEDICAL_STAFF,
    });
    if (permissionEntities) newUser.permissions = permissionEntities;
    const savedUser = await this.usersRepository.save(newUser);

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
    const hasDoctorProfile = await this.usersRepository.manager.getRepository(Doctor).existsBy({ userId: id });
    if (hasDoctorProfile && (user.role !== UserRole.STAFF || (user.staffCategory && user.staffCategory !== StaffCategory.DOCTOR))) {
      throw new BadRequestException('Remove the doctor profile through doctor management before changing this category.');
    }
    const { permissions, staffCategory, ...userDetails } = user;
    await this.usersRepository.update(id, {
      ...userDetails,
      positionId: user.positionId,
      staffCategory: user.role === UserRole.STAFF ? (staffCategory ?? existingUser.staffCategory ?? StaffCategory.MEDICAL_STAFF) : StaffCategory.MEDICAL_STAFF,
    });
    if (permissions !== undefined) {
      const userEntity = await this.usersRepository.findOne({
        where: { id },
        relations: { permissions: true },
      });
      if (!userEntity)
        throw new BadRequestException('Không tìm thấy người dùng');
      userEntity.permissions = await this.resolvePermissions(permissions);
      await this.usersRepository.save(userEntity);
    }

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
    const permissionEntities = await this.resolvePermissions(
      permission.permissions,
    );
    existingUser.permissions = permissionEntities;
    await this.usersRepository.save(existingUser);
    await this.sessions.revoke(AccountType.STAFF, id);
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

  async findById(id: string): Promise<IUser> {
    const user = await this.usersRepository.findOne({
      where: { id },
      select: {
        id: true,
        fullName: true,
        email: true,
        role: true,
        staffCategory: true,
        avatar: true,
        isActive: true,
        createdAt: true,
      },
      relations: { permissions: true, position: true },
    });
    if (!user) {
      throw new NotFoundException('Không tìm thấy người dùng');
    }
    return user;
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
    const { page, limit, search, role, isDoctor, positionId, isActive } =
      filter;
    const offset = (Number(page) - 1) * Number(limit);
    const query = this.usersRepository
      .createQueryBuilder('user')
      .leftJoin(Doctor, 'doctor', 'doctor.user_id = user.id')
      .select([
        'user.id',
        'user.fullName',
        'user.email',
        'user.role',
        'user.staffCategory',
        'user.positionId',
        'user.avatar',
        'user.isActive',
        'user.createdAt',
      ]);

    if (role) query.andWhere('user.role = :role', { role: role as UserRole });
    if (positionId !== undefined)
      query.andWhere('user.position_id = :positionId', { positionId });
    if (isActive !== undefined) {
      query.andWhere('user.is_active = :isActive', {
        isActive: isActive === true || isActive === ('true' as any),
      });
    }

    if (isDoctor !== undefined) {
      const doctorValue = String(isDoctor).toLowerCase();
      const hasDoctor = doctorValue === '1' || doctorValue === 'true';
      query.andWhere(hasDoctor ? 'doctor.id IS NOT NULL' : 'doctor.id IS NULL');
    }

    if (search) {
      query.andWhere(
        new Brackets((searchQuery) => {
          searchQuery
            .where('user.full_name ILIKE :search', { search: `%${search}%` })
            .orWhere('user.email ILIKE :search', { search: `%${search}%` });
        }),
      );
    }

    const [users, total] = await query
      .orderBy('user.created_at', 'DESC')
      .skip(offset)
      .take(limit)
      .getManyAndCount();

    const data: IUser[] = users.map((user) => ({
      id: user.id,
      fullName: user.fullName,
      email: user.email,
      role: user.role,
      staffCategory: user.staffCategory,
      positionId: user.positionId,
      isActive: user.isActive,
      createdAt: user.createdAt,
      avatar: `${process.env.CLOUDINARY_ASSET_BASE_URL || process.env.CLOUDINARY_URL}/${process.env.CLOUDINARY_NAME}/${user.avatar}`,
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

  async uploadAvatar(avatar: Express.Multer.File, userId: string) {
    const user = await this.findById(userId);
    if (!user) throw new NotFoundException('Không tìm thấy người dùng');
    if (user.avatar) await this.cloudinaryService.deleteAvatar(user.avatar);
    const uploadedAvatar = await this.cloudinaryService.uploadAvatar(avatar);
    await this.usersRepository.update(userId, {
      avatar: uploadedAvatar.publicId,
    });
    return uploadedAvatar;
  }

  private async hashPassword(password: string): Promise<string> {
    return this.passwords.hash(password);
  }

  private async resolvePermissions(
    permissionIds: unknown,
  ): Promise<Permission[]> {
    if (
      !Array.isArray(permissionIds) ||
      !permissionIds.every(
        (permissionId): permissionId is number =>
          typeof permissionId === 'number' && Number.isInteger(permissionId),
      )
    )
      throw new BadRequestException('Danh sách quyền không hợp lệ');

    const ids = [...new Set(permissionIds)];
    const permissions = ids.length
      ? await this.permissionRepository.findBy({
          id: In(ids),
          isActive: true,
        })
      : [];
    if (permissions.length !== ids.length)
      throw new BadRequestException('Danh sÃ¡ch quyá»n khÃ´ng há»£p lá»‡');
    return permissions;
  }

  private async findByIdWithPassword(id: string): Promise<User | null> {
    return this.usersRepository
      .createQueryBuilder('user')
      .addSelect('user.password')
      .where('user.id = :id', { id })
      .getOne();
  }
}
