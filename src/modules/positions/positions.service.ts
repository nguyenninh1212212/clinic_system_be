import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Position } from './entities/position.entity';
import { CreatePositionDto, UpdatePositionDto } from './dto/position.dto';

@Injectable()
export class PositionsService {
  constructor(
    @InjectRepository(Position)
    private readonly positionRepository: Repository<Position>,
  ) {}
  async updatePosition(id: number, updatePositionDto: UpdatePositionDto): Promise<Position> {
    const position = await this.positionRepository.findOne({ where: { id } });
    if (!position) {
      throw new Error('Vị trí không tồn tại');
    }
    Object.assign(position, updatePositionDto);
    return this.positionRepository.save(position);
  }
  async deletePosition(id: number): Promise<number> {
    const position = await this.positionRepository.findOne({ where: { id } });
    if (!position) {
      throw new Error('Vị trí không tồn tại');
    }
    await this.positionRepository.remove(position);
    return position.departmentId;
  }
  async createPosition(createPositionDto: CreatePositionDto): Promise<Position> {
    const position = this.positionRepository.create(createPositionDto as Position);
    return this.positionRepository.save(position);
  }
}
