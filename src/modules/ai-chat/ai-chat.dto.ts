import type { DoctorDegree } from '../../core/enums/commom.enum';
import { Transform } from 'class-transformer';
import {
  IsOptional,
  IsArray,
  IsBoolean,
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

  @ApiPropertyOptional({ type: [String], maxItems: 5 })
  @IsOptional()
  @IsArray()
  @IsUUID('4', { each: true })
  document_ids?: string[];

  @ApiPropertyOptional({ default: true, description: 'Generate a synthesized answer with the LLM.' })
  @IsOptional()
  @IsBoolean()
  use_llm?: boolean;

  @ApiPropertyOptional({ default: true, description: 'Search clinic knowledge sources for relevant documents.' })
  @IsOptional()
  @IsBoolean()
  use_rag?: boolean;

  @ApiPropertyOptional({ default: false, description: 'Enable local model reasoning mode.' })
  @IsOptional()
  @IsBoolean()
  thinking_mode?: boolean;
}

export class EmrDraftDto {
  @ApiProperty({ maxLength: 12000 })
  @IsString()
  @MinLength(1)
  @MaxLength(12000)
  notes: string;

  @ApiPropertyOptional({ maxLength: 12000 })
  @IsOptional()
  @IsString()
  @MaxLength(12000)
  medical_history?: string;
}

export class ClinicalAnalysisDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID('4')
  patient_id: string;

  @ApiProperty({ maxLength: 4000 })
  @Transform(({ value }: { value: unknown }) => typeof value === 'string' ? value.trim() : value)
  @IsString()
  @MinLength(1)
  @MaxLength(4000)
  question: string;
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
  agents?: string[];
  sources?: { document_id: string; filename: string; score?: number; verified?: boolean | null; source_status?: string }[];
  warning: string | null;
  triage?: {
    intent: 'medical_question' | 'hospital_info' | 'patient_record' | 'symptoms' | 'appointment' | 'other';
    urgency: 'emergency' | 'urgent' | 'routine' | 'unknown';
    symptoms: string[];
    reason: string;
    recommended_action: string;
    suggested_department: string | null;
    triage_source: string;
  } | null;
  department_triage: {
    suggested_department: string | null;
    score: number;
    departments: { department: string; score: number; diseases: string[] }[];
    status: string;
  } | null;
}
