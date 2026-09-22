/**
 * Interface chuẩn hóa JSON response cho toàn bộ project.
 * Tất cả API đều trả về cấu trúc này.
 */

export interface IApiResponse<T = unknown> {
  /** HTTP status code */
  code: number;
  /** Thông báo kết quả */
  message: string;
  /** Dữ liệu trả về */
  data?: T;
  /** Metadata phân trang (chỉ có khi là list) */
  pagination?: IPaginationMeta;
  /** Thời điểm response */
  timestamp: string;
}

export interface IPaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface IPaginatedResult<T> {
  data: T[];
  pagination: IPaginationMeta;
}
