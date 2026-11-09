import { PositionLevel } from '../entities/position.entity';
import { IPaginationMeta } from 'src/core/base/api-response.interface';

export interface IPosition {
  id: number;
  positionCode: string;
  positionTitle: string;
  description?: string;
  departmentId?: number;
  level: PositionLevel;
  isActive: boolean;
  createdAt?: Date;
  updatedAt?: Date;
  /** Số lượng nhân viên đang giữ vị trí này */
  userCount?: number;
}

export interface IPositionPaginationResult {
  data: IPosition[];
  pagination: IPaginationMeta;
}
