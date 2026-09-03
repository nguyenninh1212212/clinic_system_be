import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import * as bcrypt from 'bcrypt';
import { RedisService } from 'src/core/cache/redis-cache.service';
import { FindOptionsWhere, Repository } from 'typeorm';
import { Permission } from '../permissions/entities/permission.entity';
import { StorageService } from '../storage/storage.service';
import { CreateUserDto, UpdateUserDto, UpdateUserPermissionDto } from './dto/user.dto';
import { User } from './entities/user.entity';
import { IUser, IUserPaginationFilter, IUserPaginationResult } from './interfaces/user.interface';

@Injectable()
export class UsersService {
  constructor(
    @InjectRepository(User)
    private readonly usersRepository: Repository<User>,
    @InjectRepository(Permission)
    private readonly permissionRepository: Repository<Permission>,
    private readonly redisService: RedisService,
    private readonly storageService: StorageService,
  ) {}
  async findByEmail(email: string) {
    return this.usersRepository.findOne({
      where: { email },
      relations: ['department', 'position'],
    });
  }
  async create(user: CreateUserDto): Promise<IUser> {
    const existingUser = await this.findByEmail(user.email);
    if (existingUser) {
      throw new BadRequestException('Email đã tồn tại');
    }
    const hashedPassword = await this.hashPassword(user.password);
    const newUser = this.usersRepository.create({
      ...user,
      password: hashedPassword,
      departmentId: user.departmentId,
      positionId: user.positionId,
    });
    const savedUser = await this.usersRepository.save(newUser);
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
      await this.redisService.set(`user_active:${existingUser.id}`, user.isActive.toString());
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
    const existingUser = await this.usersRepository.findOne({
      where: { id },
    });
    if (!existingUser) {
      throw new BadRequestException('Không tìm thấy người dùng');
    }
    const permissionEntities = await this.permissionRepository.findByIds(permission.permissions);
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
      relations: ['department', 'position', 'permissions'],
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
      departmentId: user.departmentId,
      department: user.department
        ? {
            departmentCode: user.department.departmentCode,
            departmentName: user.department.departmentName,
            description: user.department.description,
          }
        : undefined,
      positionId: user.positionId,
      position: user.position
        ? {
            positionCode: user.position.positionCode,
            positionTitle: user.position.positionTitle,
            description: user.position.description,
            level: user.position.level,
          }
        : undefined,
      isActive: user.isActive,
      createdAt: user.createdAt,
    };
  }
  async getUserWithPermissions(userId: string) {
    return this.usersRepository.findOne({
      where: { id: userId, isActive: true },
      relations: ['permissions'],
      select: ['id', 'role', 'permissions'],
    });
  }
  async find(query: FindOptionsWhere<User>): Promise<User[]> {
    return this.usersRepository.find({
      where: query,
      relations: ['department', 'position'],
    });
  }

  async findWithPagination(filter: IUserPaginationFilter): Promise<IUserPaginationResult> {
    const { page, limit } = filter;
    const offset = (Number(page) - 1) * Number(limit);
    const queryBuilder = this.usersRepository
      .createQueryBuilder('user')
      .leftJoinAndSelect('user.department', 'department')
      .leftJoinAndSelect('user.position', 'position');
    const total = await queryBuilder.getCount();
    const users = await queryBuilder.orderBy('user.createdAt', 'DESC').skip(offset).take(limit).getMany();
    const data: IUser[] = users.map((user) => ({
      id: user.id,
      fullName: user.fullName,
      email: user.email,
      role: user.role,
      departmentId: user.departmentId,
      isActive: user.isActive,
      createdAt: user.createdAt,
      department: user.department
        ? {
            departmentCode: user.department.departmentCode,
            departmentName: user.department.departmentName,
            description: user.department.description,
          }
        : undefined,
      positionId: user.positionId,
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
  async changePasswordByUser(id: string, changePasswordDto) {
    const user = await this.usersRepository.findOne({
      where: { id },
    });
    if (!user) {
      throw new BadRequestException('User not found');
    }
    const isPasswordValid = await bcrypt.compare(changePasswordDto.oldPassword, user.password);
    if (!isPasswordValid) {
      throw new BadRequestException('Old password is incorrect');
    }
    const hashedPassword = await bcrypt.hash(changePasswordDto.password, 10);
    await this.usersRepository.update(id, { password: hashedPassword });
    return true;
  }
  async uploadAvatar(avatar: Express.Multer.File, userId: string) {
    const uploadedAvatar = await this.storageService.uploadFile(avatar, 'users', true, true);
    await this.usersRepository.update(userId, {
      avatar: uploadedAvatar.url,
    });
    return uploadedAvatar.url;
  }
  private async hashPassword(password: string): Promise<string> {
    const salt = await bcrypt.genSalt();
    return bcrypt.hash(password, salt);
  }
}
