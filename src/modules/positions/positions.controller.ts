import { Body, Controller, Delete, Param, Post, Put, UseGuards } from '@nestjs/common';
import { Roles } from 'src/core/decorators/roles.decorator';
import { UserRole } from 'src/core/enums/commom.enum';
import { JwtGuard } from 'src/core/guards/jwt.guard';
import { RolesGuard } from 'src/core/guards/roles.guard';
import { CreatePositionDto, UpdatePositionDto } from './dto/position.dto';
import { PositionsService } from './positions.service';

@Controller('positions')
export class PositionsController {
  constructor(private readonly positionsService: PositionsService) {}
  @Put('/:id')
  @UseGuards(JwtGuard, RolesGuard)
  @Roles(UserRole.SUPER_ADMIN)
  async updatePosition(@Param('id') id: number, @Body() updatePositionDto: UpdatePositionDto) {
    return this.positionsService.updatePosition(id, updatePositionDto);
  }
  @Delete('/:id')
  @UseGuards(JwtGuard, RolesGuard)
  @Roles(UserRole.SUPER_ADMIN)
  async deletePosition(@Param('id') id: number) {
    return this.positionsService.deletePosition(id);
  }
  @Post('/')
  @UseGuards(JwtGuard, RolesGuard)
  @Roles(UserRole.SUPER_ADMIN)
  async createPosition(@Body() createPositionDto: CreatePositionDto) {
    return this.positionsService.createPosition(createPositionDto);
  }
}
