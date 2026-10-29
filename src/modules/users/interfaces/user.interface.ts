export interface IUser {
  id: string;
  fullName: string;
  email: string;
  role: string;
  avatar?: string;
  phone?: string;
  departmentId?: number;
  positionId?: number;
  isActive?: boolean;
  createdAt?: Date;
  department?: {
    departmentCode: string;
    departmentName: string;
    description: string;
  };
  position?: {
    positionCode: string;
    positionTitle: string;
    description: string;
    level: string;
  };
  permissions?: Array<{
    id: number;
    permissionCode: string;
    action: string;
    resource: string;
    isActive: boolean;
  }>;
}

export interface IUserPaginationFilter {
  page: number;
  limit: number;
  search?: string;
  role?: string;
  isDoctor?: number;
  positionId?: number;
  isActive?: boolean;
}

export interface IUserPaginationResult {
  data: IUser[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}
