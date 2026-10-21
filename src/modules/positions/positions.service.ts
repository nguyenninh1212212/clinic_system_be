import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { ILike, Not, Repository } from 'typeorm';
import { Position } from './entities/position.entity';
import {
  CreatePositionDto,
  PositionQueryDto,
  UpdatePositionDto,
} from './dto/position.dto';
import {
  IPosition,
  IPositionPaginationResult,
} from './interfaces/position.interface';

@Injectable()
export class PositionsService {
  constructor(
    @InjectRepository(Position)
    private readonly positionRepository: Repository<Position>,
  ) {}

  /** Map entity → IPosition response object */
  private toResponse(position: Position): IPosition {
    return {
      id: position.id,
      positionCode: position.positionCode,
      positionTitle: position.positionTitle,
      description: position.description,
      departmentId: position.departmentId,
      level: position.level,
      isActive: position.isActive,
      createdAt: position.createdAt,
      updatedAt: position.updatedAt,
      userCount: position.users?.length ?? 0,
    };
  }

  // ──────────────────────────────────────────────
  // Queries
  // ──────────────────────────────────────────────

  /**
   * Lấy danh sách vị trí có phân trang, filter, search.
   */
  async findAll(query: PositionQueryDto): Promise<IPositionPaginationResult> {
    const {
      page = 1,
      limit = 10,
      search,
      level,
      departmentId,
      isActive,
    } = query;

    const where: Record<string, any> = {};
    if (level !== undefined) where.level = level;
    if (departmentId !== undefined) where.departmentId = departmentId;
    if (isActive !== undefined)
      where.isActive = isActive === true || isActive === ('true' as any);

    // Search theo positionCode hoặc positionTitle: tạo mảng OR conditions
    const whereConditions = search
      ? [
          { ...where, positionCode: ILike(`%${search}%`) },
          { ...where, positionTitle: ILike(`%${search}%`) },
        ]
      : [where];

    const [positions, total] = await this.positionRepository.findAndCount({
      where: whereConditions,
      select: {
        id: true,
        positionCode: true,
        positionTitle: true,
        description: true,
        departmentId: true,
        level: true,
        isActive: true,
      },
      order: { level: 'ASC', positionTitle: 'ASC' },
      skip: (Number(page) - 1) * Number(limit),
      take: Number(limit),
    });

    return {
      data: positions.map((p) => this.toResponse(p)),
      pagination: {
        page: Number(page),
        limit: Number(limit),
        total,
        totalPages: Math.ceil(total / Number(limit)),
      },
    };
  }

  /**
   * Lấy tất cả vị trí đang hoạt động (dùng cho dropdown/select).
   */
  async findAllActive(query: PositionQueryDto = {}): Promise<IPosition[]> {
    const { search, level, departmentId } = query;
    const where = {
      isActive: true,
      ...(level !== undefined && { level }),
      ...(departmentId !== undefined && { departmentId }),
    };
    const positions = await this.positionRepository.find({
      where: search
        ? [
            { ...where, positionCode: ILike(`%${search}%`) },
            { ...where, positionTitle: ILike(`%${search}%`) },
            { ...where, description: ILike(`%${search}%`) },
          ]
        : where,
      select: {
        id: true,
        positionCode: true,
        positionTitle: true,
        description: true,
        departmentId: true,
        level: true,
        isActive: true,
      },
      order: { level: 'ASC', positionTitle: 'ASC' },
    });

    return positions.map((p) => this.toResponse(p));
  }

  /**
   * Lấy chi tiết một vị trí theo ID.
   * Throws NotFoundException nếu không tìm thấy.
   */
  async findById(id: number): Promise<IPosition> {
    const position = await this.positionRepository.findOne({ where: { id } });
    if (!position) {
      throw new NotFoundException(`Không tìm thấy vị trí với ID: ${id}`);
    }
    return this.toResponse(position);
  }

  /**
   * Lấy chi tiết một vị trí theo positionCode.
   */
  async findByCode(positionCode: string): Promise<IPosition | null> {
    const position = await this.positionRepository.findOne({
      where: { positionCode: ILike(positionCode) },
    });
    return position ? this.toResponse(position) : null;
  }

  // ──────────────────────────────────────────────
  // Commands
  // ──────────────────────────────────────────────

  /**
   * Tạo vị trí mới.
   * Throws ConflictException nếu positionCode đã tồn tại.
   */
  async create(dto: CreatePositionDto): Promise<IPosition> {
    const existingByCode = await this.positionRepository.findOne({
      where: { positionCode: ILike(dto.positionCode) },
    });

    if (existingByCode) {
      throw new ConflictException(
        `Mã vị trí "${dto.positionCode}" đã tồn tại trong hệ thống`,
      );
    }

    const position = this.positionRepository.create({
      ...dto,
      isActive: dto.isActive ?? true,
    });

    const saved = await this.positionRepository.save(position);
    return this.findById(saved.id);
  }

  /**
   * Cập nhật vị trí.
   * Throws NotFoundException nếu không tìm thấy.
   * Throws ConflictException nếu đổi positionCode sang mã đã tồn tại.
   */
  async update(id: number, dto: UpdatePositionDto): Promise<IPosition> {
    const existing = await this.positionRepository.findOne({ where: { id } });
    if (!existing) {
      throw new NotFoundException(`Không tìm thấy vị trí với ID: ${id}`);
    }

    // Nếu đổi positionCode, kiểm tra trùng (loại trừ chính nó)
    if (
      dto.positionCode &&
      dto.positionCode.toUpperCase() !== existing.positionCode.toUpperCase()
    ) {
      const duplicateCode = await this.positionRepository.findOne({
        where: { positionCode: ILike(dto.positionCode), id: Not(id) },
      });
      if (duplicateCode) {
        throw new ConflictException(
          `Mã vị trí "${dto.positionCode}" đã tồn tại trong hệ thống`,
        );
      }
    }

    await this.positionRepository.update(id, { ...dto });
    return this.findById(id);
  }

  /**
   * Xóa vị trí (soft delete thông qua isActive = false).
   * Throws NotFoundException nếu không tìm thấy.
   * Throws BadRequestException nếu có nhân viên đang thuộc vị trí này.
   */
  async remove(id: number): Promise<void> {
    const existing = await this.positionRepository.findOne({
      where: { id },
      relations: { users: true },
    });

    if (!existing) {
      throw new NotFoundException(`Không tìm thấy vị trí với ID: ${id}`);
    }

    // Nghiệp vụ: không cho xóa nếu có nhân viên đang thuộc vị trí
    if (existing.users && existing.users.length > 0) {
      throw new BadRequestException(
        `Không thể xóa vị trí đang có ${existing.users.length} nhân viên. Vui lòng chuyển nhân viên sang vị trí khác trước.`,
      );
    }

    // Soft delete: deactivate thay vì xóa thật
    await this.positionRepository.update(id, { isActive: false });
  }

  /**
   * Xóa cứng (hard delete) – chỉ dành cho SUPER_ADMIN, không có nhân viên nào.
   */
  async hardRemove(id: number): Promise<void> {
    const existing = await this.positionRepository.findOne({
      where: { id },
      relations: { users: true },
    });

    if (!existing) {
      throw new NotFoundException(`Không tìm thấy vị trí với ID: ${id}`);
    }

    if (existing.users && existing.users.length > 0) {
      throw new BadRequestException(
        `Không thể xóa vĩnh viễn vị trí đang có ${existing.users.length} nhân viên.`,
      );
    }

    await this.positionRepository.delete(id);
  }

  /**
   * Kích hoạt / vô hiệu hóa vị trí.
   */
  async toggleActive(id: number): Promise<IPosition> {
    const existing = await this.positionRepository.findOne({ where: { id } });
    if (!existing) {
      throw new NotFoundException(`Không tìm thấy vị trí với ID: ${id}`);
    }
    await this.positionRepository.update(id, { isActive: !existing.isActive });
    return this.findById(id);
  }
}
