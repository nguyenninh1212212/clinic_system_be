export const Error = {
  EMAIL_OR_PASSWORD_ERROR: 'Email hoặc mật khẩu không hợp lệ',
  USER_NOT_FOUND: 'Không tìm thấy tài khoản',
  UNAUTHORIZED: 'Không có quyền truy cập',
  FORBIDDEN: 'Truy cập bị từ chối',
  EMAIL_ALREADY_EXISTS: 'Email đã tồn tại',
  INVALID_TOKEN: 'Token không hợp lệ',
  SOMETHING_WENT_WRONG: 'Lỗi không xác định',
  VALIDATE_PASSWORD:
    'Mật khẩu phải có ít nhất 8 ký tự và bao gồm chữ cái in hoa, chữ cái thường, số và ký tự đặc biệt',
  TOO_MANY_REQUESTS: 'Quá nhiều lần đăng nhập, vui lòng thử lại sau',
};
export const MessageConstants = {
  USER_CREATED: 'User tạo thành công',
  USER_UPDATED: 'User cập nhật thành công',
  USER_DELETED: 'User xóa thành công',
  PASSWORD_CHANGED: 'Mật khẩy thay đổi thành công',
  PASSWORD_FAILED: 'Mật khẩy thay đổi thất bại',
  LOGIN_SUCCESS: 'Đăng nhập thành công',
  LOGIN_FAILED: 'Đăng nhập thất bại',
  LOGOUT_SUCCESS: 'Đăng xuất thành công',
  TOKEN_REFRESH: 'Token được refresh thành công',
  REGISTER_SUCCESS: 'Đăng ký thành công',
  REGISTER_FAILED: 'Đăng ký thất bại',
  LOGOUT_FAILED: 'Đăng xuất thất bại',
};
export const Constants = {
  MAX_FAILED_LOGIN_ATTEMPTS: 5,
  FAILED_LOGIN_ATTEMPTS_TIMEOUT: 10 * 60,
  THIRTY_DAYS: 30 * 24 * 60 * 60 * 1000,
  SEVEN_DAYS: 7 * 24 * 60 * 60 * 1000,
};
export const EXCHANGE_RATE = 24700;
