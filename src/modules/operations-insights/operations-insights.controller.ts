import { Controller, Get, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Roles } from 'src/core/decorators/roles.decorator';
import { UserRole } from 'src/core/enums/commom.enum';
import { JwtGuard } from 'src/core/guards/jwt.guard';
import { RolesGuard } from 'src/core/guards/roles.guard';
import { OperationsInsightsService } from './operations-insights.service';

@ApiTags('Operations insights')
@ApiBearerAuth()
@UseGuards(JwtGuard, RolesGuard)
@Roles(UserRole.ADMIN, UserRole.SUPER_ADMIN, UserRole.MANAGER)
@Controller('operations-insights')
export class OperationsInsightsController {
  constructor(private readonly service: OperationsInsightsService) {}

  @Get()
  getInsights() {
    return this.service.getInsights();
  }
}
