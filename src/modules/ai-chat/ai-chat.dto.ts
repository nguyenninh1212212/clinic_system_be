import type { DoctorDegree } from '../../core/enums/commom.enum';
import { Transform } from 'class-transformer';
import {
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  MinLength,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class AiChatDto {
  @ApiProperty({ maxLength: 2000 })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @MinLength(1)
  @MaxLength(2000)
  message: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID('4')
  conversation_id?: string;
}

export interface BookingRecommendation {
  status: 'suggested' | 'no_specialty' | 'no_doctors' | 'unavailable';
  message: string;
  specialty: { id: number; name: string; iconUrl: string | null } | null;
  doctors: {
    id: string;
    userId: string;
    specialtyId: number;
    degree: DoctorDegree;
    yearsOfExperience: number;
    user: { id: string; fullName: string; avatar?: string | null };
    specialty: { id: number; name: string; iconUrl: string | null };
  }[];
}

export interface AiChatResponse {
  booking_recommendation?: BookingRecommendation | null;
  conversation_id: string;
  status: string;
  message: string;
  symptoms: string[];
  finished: boolean;
  llm_used: boolean;
  warning: string | null;
  department_triage: {
    suggested_department: string | null;
    score: number;
    departments: { department: string; score: number; diseases: string[] }[];
    status: string;
  } | null;
}
