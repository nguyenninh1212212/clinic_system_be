import {
  IApiResponse,
  IPaginatedResult,
  IPaginationMeta,
} from './api-response.interface';

/**
 * Lớp chuẩn hóa JSON response dùng chung toàn project.
 *
 * Sử dụng:
 *   return ApiResponse.ok(data, 'Lấy dữ liệu thành công');
 *   return ApiResponse.paginated(data, pagination, 'Danh sách vị trí');
 *   throw new BadRequestException('...');  // lỗi vẫn throw trực tiếp
 */
export class ApiResponse<T = unknown> implements IApiResponse<T> {
  code: number;
  message: string;
  data?: T;
  pagination?: IPaginationMeta;
  timestamp: string;

  constructor(
    partial: Omit<IApiResponse<T>, 'timestamp'> & { timestamp?: string },
  ) {
    this.code = partial.code;
    this.message = partial.message;
    this.data = partial.data;
    this.pagination = partial.pagination;
    this.timestamp = partial.timestamp ?? new Date().toISOString();
  }

  // ──────────────────────────────────────────────
  // Success: dữ liệu đơn
  // ──────────────────────────────────────────────
  static ok<T>(data: T, message = 'Thành công', code = 200): ApiResponse<T> {
    return new ApiResponse<T>({ code, message, data });
  }

  // ──────────────────────────────────────────────
  // Success: danh sách có phân trang
  // ──────────────────────────────────────────────
  static paginated<T>(
    result: IPaginatedResult<T>,
    message = 'Thành công',
    code = 200,
  ): ApiResponse<T[]> {
    return new ApiResponse<T[]>({
      code,
      message,
      data: result.data,
      pagination: result.pagination,
    });
  }

  // ──────────────────────────────────────────────
  // Success: không có data (VD: xóa)
  // ──────────────────────────────────────────────
  static message(message: string, code = 200): ApiResponse<null> {
    return new ApiResponse<null>({ code, message });
  }

  // ──────────────────────────────────────────────
  // Created (201)
  // ──────────────────────────────────────────────
  static created<T>(data: T, message = 'Tạo thành công'): ApiResponse<T> {
    return new ApiResponse<T>({ code: 201, message, data });
  }
}
