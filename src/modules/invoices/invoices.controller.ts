import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Param,
  Post,
  Query,
  Res,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBody, ApiConsumes, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { CreateInvoiceDto } from './dto/invoice.dto';
import { InvoicesService } from './invoices.service';

@ApiTags('Invoices')
@Controller('invoices')
export class InvoicesController {
  constructor(private readonly invoicesService: InvoicesService) { }

  @Post()
  @ApiOperation({ summary: 'Tạo hóa đơn thuốc và chi phí' })
  create(@Body() dto: CreateInvoiceDto) {
    return this.invoicesService.create(dto);
  }

  @Get()
  findAll(@Query('page') page?: number,
    @Query('limit') limit?: number,) {
    return this.invoicesService.findAll(page,limit);
  }

  @Get('export')
  @ApiOperation({ summary: 'Xuất toàn bộ hóa đơn ra Excel' })
  async export(@Res() response: Response, @Query('id') id?: string) {
    const buffer = await this.invoicesService.exportToExcel(id);
    response.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    response.setHeader('Content-Disposition', `attachment; filename="invoices-${Date.now()}.xlsx"`);
    response.end(buffer);
  }

  @Get(':id')
  findOne(@Param('id') id: string) {
    return this.invoicesService.findById(id);
  }

  @Post('import')
  @ApiOperation({ summary: 'Import hóa đơn từ Excel' })
  @ApiConsumes('multipart/form-data')
  @ApiBody({ schema: { type: 'object', properties: { file: { type: 'string', format: 'binary' } }, required: ['file'] } })
  @UseInterceptors(FileInterceptor('file'))
  import(@UploadedFile() file: { buffer: Buffer; originalname: string }) {
    if (!file) throw new BadRequestException('Vui lòng tải lên file Excel');
    return this.invoicesService.importFromExcel(file.buffer, file.originalname);
  }
}
