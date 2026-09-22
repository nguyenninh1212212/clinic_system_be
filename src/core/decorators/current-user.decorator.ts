import { createParamDecorator, ExecutionContext } from '@nestjs/common';

/**
 * Param decorator lấy thông tin user hiện tại từ JWT payload.
 *
 * @example
 * // Lấy toàn bộ user payload
 * @CurrentUser() user: JwtPayload
 *
 * // Lấy một field cụ thể
 * @CurrentUser('id') userId: string
 * @CurrentUser('role') role: UserRole
 */
export const CurrentUser = createParamDecorator(
  (field: string | undefined, ctx: ExecutionContext) => {
    const request = ctx.switchToHttp().getRequest();
    const user = request.user;
    return field ? user?.[field] : user;
  },
);
