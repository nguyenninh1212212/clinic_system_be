import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { ClinicalAccessGuard } from '../../../core/guards/clinical-access.guard';
import { CommerceAccessController } from './commerce-access.controller';
import { CommerceAccessService } from './commerce-access.service';

@Module({
  imports: [JwtModule.register({})],
  controllers: [CommerceAccessController],
  providers: [CommerceAccessService, ClinicalAccessGuard],
  exports: [CommerceAccessService, ClinicalAccessGuard, JwtModule],
})
export class CommerceAccessModule {}
