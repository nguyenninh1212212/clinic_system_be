import { Controller, Get, Post, Body, Patch, Param, Delete, Query } from '@nestjs/common';
import { PrescriptionItemsService } from './prescription_items.service';
import { CreatePrescriptionItemDto, UpdatePrescriptionItemDto } from './dto/create-prescription_item.dto';

@Controller('prescription-items')
export class PrescriptionItemsController {
  constructor(private readonly prescriptionItemsService: PrescriptionItemsService) { }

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
    return this.prescriptionItemsService.findByPrescriptionId(prescriptionId, { medicineId, search });
  }

  @Get(':id')
  findOne(@Param('id') id: string) {
    return this.prescriptionItemsService.findById(id);
  }

  @Patch(':id')
  update(@Param('id') id: string, @Body() updatePrescriptionItemDto: UpdatePrescriptionItemDto) {
    return this.prescriptionItemsService.update(id, updatePrescriptionItemDto);
  }

  @Delete(':id')
  remove(@Param('id') id: string) {
    return this.prescriptionItemsService.remove(id);
  }
}
