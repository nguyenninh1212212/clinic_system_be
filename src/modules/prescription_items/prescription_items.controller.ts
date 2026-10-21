import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
  UsePipes,
  ValidationPipe,
} from '@nestjs/common';
import { AnyAccountJwtGuard } from 'src/core/guards/jwt.guard';
import { ClinicalAccessGuard } from '../../core/guards/clinical-access.guard';
import {
  CreatePrescriptionItemDto,
  UpdatePrescriptionItemDto,
} from './dto/create-prescription_item.dto';
import { PrescriptionItemsService } from './prescription_items.service';

@Controller('prescription-items')
@UseGuards(AnyAccountJwtGuard, ClinicalAccessGuard)
@UsePipes(
  new ValidationPipe({
    transform: true,
    whitelist: true,
    forbidNonWhitelisted: true,
  }),
)
export class PrescriptionItemsController {
  constructor(
    private readonly prescriptionItemsService: PrescriptionItemsService,
  ) {}

  @Post()
  create(@Body() createPrescriptionItemDto: CreatePrescriptionItemDto) {
    return this.prescriptionItemsService.create(createPrescriptionItemDto);
  }

  @Get()
  findByPrescription(
    @Query('prescriptionId') prescriptionId: string,
    @Query('medicineId') medicineId?: string,
    @Query('search') search?: string,
  ) {
    return this.prescriptionItemsService.findByPrescriptionId(prescriptionId, {
      medicineId,
      search,
    });
  }

  @Get(':id')
  findOne(@Param('id') id: string) {
    return this.prescriptionItemsService.findById(id);
  }

  @Patch(':id')
  update(
    @Param('id') id: string,
    @Body() updatePrescriptionItemDto: UpdatePrescriptionItemDto,
  ) {
    return this.prescriptionItemsService.update(id, updatePrescriptionItemDto);
  }

  @Delete(':id')
  remove(@Param('id') id: string) {
    return this.prescriptionItemsService.remove(id);
  }
}
