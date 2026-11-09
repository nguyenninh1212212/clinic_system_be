import { ValidationPipe } from '@nestjs/common';

export const commerceValidation = new ValidationPipe({
  transform: true,
  whitelist: true,
  forbidNonWhitelisted: true,
});
