import { CurrentUser } from 'src/core/decorators/current-user.decorator';
import type { CommerceActor } from '../commerce/commerce-access/commerce-actor.interface';
import { Roles } from 'src/core/decorators/roles.decorator';
import { UserRole } from 'src/core/enums/commom.enum';
import { RolesGuard } from 'src/core/guards/roles.guard';
import { JwtGuard } from 'src/core/guards/jwt.guard';
import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  UploadedFile,
  UseInterceptors,
  UseGuards,
  UsePipes,
  ValidationPipe,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBody, ApiConsumes } from '@nestjs/swagger';
import { MedicinesService } from './medicines.service';
import { CreateMedicineDto, MedicineQueryDto } from './dto/create-medicine.dto';
import { UpdateMedicineDto } from './dto/update-medicine.dto';
import { File } from 'buffer';
@UseGuards(JwtGuard, RolesGuard)
@Roles(
  UserRole.ADMIN,
  UserRole.SUPER_ADMIN,
  UserRole.MANAGER,
  UserRole.STAFF,
  UserRole.DOCTOR,
)
@Controller('medicines')
export class MedicinesController {
  constructor(private readonly medicinesService: MedicinesService) {}

  @Post()
  @UsePipes(
    new ValidationPipe({
      transform: true,
      whitelist: true,
      forbidNonWhitelisted: true,
    }),
  )
  create(
    @Body() createMedicineDto: CreateMedicineDto,
    @CurrentUser() actor: CommerceActor,
  ) {
    return this.medicinesService.create(createMedicineDto, actor);
  }

  @Post('import')
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      properties: { file: { type: 'string', format: 'binary' } },
      required: ['file'],
    },
  })
  @UseInterceptors(FileInterceptor('file'))
  import(
    @UploadedFile() file: { buffer: ArrayBuffer; originalname: string },
    @CurrentUser() actor: CommerceActor,
  ) {
    if (!file) {
      throw new BadRequestException('Vui lòng tải lên file Excel');
    }

    return this.medicinesService.importFromExcel(
      file.buffer,
      file.originalname,
      actor,
    );
  }

  @Get()
  findAll(@Query() query: MedicineQueryDto) {
    return this.medicinesService.findAll(query);
  }

  @Get(':id')
  findOne(@Param('id') id: string) {
    return this.medicinesService.findById(id);
  }

  @Patch(':id')
  update(
    @Param('id') id: string,
    @Body() updateMedicineDto: UpdateMedicineDto,
  ) {
    return this.medicinesService.update(id, updateMedicineDto);
  }

  @Delete(':id')
  @Roles(UserRole.SUPER_ADMIN)
  remove(@Param('id') id: string) {
    return this.medicinesService.remove(id);
  }
}
