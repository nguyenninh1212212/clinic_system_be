import { TypeOrmModule } from '@nestjs/typeorm';
import { Doctor } from '../doctors/entities/doctor.entity';
import { Specialty } from '../specialties/entities/specialty.entity';
import { AiChatRecommendationsService } from './ai-chat-recommendations.service';
import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { AiChatController } from './ai-chat.controller';
import { AiChatService } from './ai-chat.service';

@Module({
  imports: [ConfigModule, TypeOrmModule.forFeature([Doctor, Specialty])],
  controllers: [AiChatController],
  providers: [AiChatService, AiChatRecommendationsService],
})
export class AiChatModule {}
