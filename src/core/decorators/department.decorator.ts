import { SetMetadata } from '@nestjs/common';
import { DepartmentCode } from '../enums/commom.enum';

export const DEPARTMENT_KEY = 'departments';

export const RequireDepartment = (
  departmentCode: DepartmentCode | DepartmentCode[],
) => SetMetadata(DEPARTMENT_KEY, departmentCode);

export const RequireOwnDepartment = () =>
  SetMetadata(DEPARTMENT_KEY, 'OWN_DEPARTMENT');

export const RequireDepartmentFromParam = () =>
  SetMetadata(DEPARTMENT_KEY, 'FROM_PARAM');
