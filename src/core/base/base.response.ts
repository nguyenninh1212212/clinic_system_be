export class BaseResponse<T> {
  code: number;
  message: string;
  data?: T;
  errors?: any;

  constructor(partial: Partial<BaseResponse<T>>) {
    Object.assign(this, partial);
  }

  // method OK
  static ok<T>(data: T, message = 'Success', code = 200): BaseResponse<T> {
    return new BaseResponse<T>({
      code,
      message,
      data,
    });
  }

  // method FAIL
  static fail<T>(
    message = 'Failed',
    errors?: any,
    code = 400,
  ): BaseResponse<T> {
    return new BaseResponse<T>({
      code,
      message,
      errors,
    });
  }
}
