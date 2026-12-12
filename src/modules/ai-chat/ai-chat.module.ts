import { TypeOrmModule } from '@nestjs/typeorm';
import { Doctor } from '../doctors/entities/doctor.entity';
import { Specialty } from '../specialties/entities/specialty.entity';
import { AiChatRecommendationsService } from './ai-chat-recommendations.service';
import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { AiChatController } from './ai-chat.controller';
import { DoctorAiChatController } from './doctor-ai-chat.controller';
import { AiChatService } from './ai-chat.service';
import { AiChatPatientContextService } from './ai-chat-patient-context.service';
import { UserPatientAccessModule } from '../user_patient_access/user-patient-access.module';
import { Appointment } from '../appointments/entities/appointment.entity';
import { Patient } from '../patients/entities/patient.entity';
import { RabbitMQModule } from '../../core/rabbitmq/rabbitmq.module';
import { WebSocketModule } from '../../gateway/websocket/websocket.module';
import { AiChatAsyncService } from './ai-chat-async.service';
import { AiWorkflowProgressController } from './ai-workflow-progress.controller';

@Module({
  imports: [ConfigModule, RabbitMQModule, WebSocketModule, UserPatientAccessModule, TypeOrmModule.forFeature([Doctor, Specialty, Appointment, Patient])],
  controllers: [AiChatController, DoctorAiChatController, AiWorkflowProgressController],
  providers: [AiChatService, AiChatAsyncService, AiChatRecommendationsService, AiChatPatientContextService],
})
export class AiChatModule {}
