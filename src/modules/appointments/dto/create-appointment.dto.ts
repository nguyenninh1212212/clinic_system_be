import {
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { AppointmentStatus, BookingType } from 'src/core/enums/commom.enum';
import { PartialType } from '@nestjs/swagger';

export class CreateAppointmentDto {
  @ApiProperty({
    example: 'uuid-patient',
    description: 'ID hồ sơ bệnh nhân đến khám',
  })
  @IsNotEmpty()
  @IsUUID()
  patientId: string;

  @ApiProperty({ example: 'uuid-doctor' })
  @IsNotEmpty()
  @IsUUID()
  doctorId: string;

  @ApiProperty({ example: '2026-09-25T08:00:00Z' })
  @IsNotEmpty()
  @IsString()
  appointmentDate: string;

  @ApiPropertyOptional({ example: 'Khám tổng quát' })
  @IsOptional()
  @IsString()
  notes?: string;

  /**
   * Tài khoản thực hiện đặt lịch (nếu đặt qua app).
   * Nullable khi tạo tại quầy tiếp nhận.
   * Thông thường được inject tự động từ JWT token tại Controller.
   */
  @ApiPropertyOptional({
    description: 'ID User đặt lịch hộ (tự động từ JWT, không cần gửi)',
  })
  @IsOptional()
  @IsUUID()
  bookedByUserId?: string;

  /**
   * Loại đặt lịch — thường được tự động xác định từ context.
   */
  @ApiPropertyOptional({ enum: BookingType, default: BookingType.SELF })
  @IsOptional()
  @IsEnum(BookingType)
  bookingType?: BookingType;
}

export class UpdateAppointmentDto extends PartialType(CreateAppointmentDto) {
  @ApiPropertyOptional({ enum: AppointmentStatus })
  @IsOptional()
  @IsEnum(AppointmentStatus)
  status?: AppointmentStatus;
}

export class UpdateAppointmentStatusDto {
  @ApiProperty({ enum: AppointmentStatus })
  @IsNotEmpty()
  @IsEnum(AppointmentStatus)
  status: AppointmentStatus;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  notes?: string;
}

export class AppointmentQueryDto {
  @ApiPropertyOptional({ default: 1 }) page?: number = 1;
  @ApiPropertyOptional({ default: 10 }) limit?: number = 10;
  @ApiPropertyOptional() fullName?: string;
  @ApiPropertyOptional() doctorName?: string;
  @ApiPropertyOptional() yearsOfExperience?: number;
  @ApiPropertyOptional() licenseNumber?: string;
  @ApiPropertyOptional({ enum: AppointmentStatus }) status?: AppointmentStatus;
  @ApiPropertyOptional({ example: '2026-09-25' }) date?: string;
  @ApiPropertyOptional({ description: 'Lọc theo người đặt lịch hộ' })
  bookedByUserId?: string;
  @ApiPropertyOptional({ example: '2026-09-01' }) dateFrom?: string;
  @ApiPropertyOptional({ example: '2026-09-30' }) dateTo?: string;
}
