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
  UseGuards,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBody, ApiConsumes, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { CreateInvoiceDto, InvoiceQueryDto } from './dto/invoice.dto';
import { InvoicesService } from './invoices.service';
import { ChartQueryDto } from 'src/core/dto/chart-query.dto';
import { ApiResponse as AppResponse } from 'src/core/base/api-response';
import { JwtGuard } from 'src/core/guards/jwt.guard';
import type { CommerceActor } from '../commerce/commerce-access/commerce-actor.interface';
import { CurrentUser } from 'src/core/decorators/current-user.decorator';
import { CommerceAccessService } from '../commerce/commerce-access/commerce-access.service';
import { ResourceType } from 'src/core/enums/commom.enum';

@ApiTags('Invoices')
@Controller('legacy/invoices')
@UseGuards(JwtGuard)
export class InvoicesController {
  constructor(
    private readonly invoicesService: InvoicesService,
    private readonly access: CommerceAccessService,
  ) {}

  @Post()
  @ApiOperation({ summary: 'Tạo hóa đơn thuốc và chi phí' })
  async create(
    @Body() dto: CreateInvoiceDto,
    @CurrentUser() actor: CommerceActor,
  ) {
    await this.access.require(actor, ResourceType.INVOICE, 'IMPORT');
    return this.invoicesService.create(dto);
  }

  @Get()
  async findAll(
    @Query() query: InvoiceQueryDto,
    @CurrentUser() actor: CommerceActor,
  ) {
    await this.access.require(actor, ResourceType.INVOICE, 'READ');
    return this.invoicesService.findAll(query);
  }

  @Get('charts')
  async getChartData(
    @Query() query: ChartQueryDto,
    @CurrentUser() actor: CommerceActor,
  ) {
    await this.access.require(actor, ResourceType.INVOICE, 'READ');
    return AppResponse.ok(await this.invoicesService.getChartData(query));
  }

  @Get('export')
  @ApiOperation({ summary: 'Xuất toàn bộ hóa đơn ra Excel' })
  async export(
    @Res() response: Response,
    @CurrentUser() actor: CommerceActor,
    @Query('id') id?: string,
  ) {
    await this.access.require(actor, ResourceType.INVOICE, 'EXPORT');
    const buffer = await this.invoicesService.exportToExcel(id);
    response.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );
    response.setHeader(
      'Content-Disposition',
      `attachment; filename="invoices-${Date.now()}.xlsx"`,
    );
    response.end(buffer);
  }

  @Get(':id')
  async findOne(@Param('id') id: string, @CurrentUser() actor: CommerceActor) {
    await this.access.require(actor, ResourceType.INVOICE, 'READ');
    return this.invoicesService.findById(id);
  }

  @Post('import')
  @ApiOperation({ summary: 'Import hóa đơn từ Excel' })
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      properties: { file: { type: 'string', format: 'binary' } },
      required: ['file'],
    },
  })
  @UseInterceptors(FileInterceptor('file'))
  async import(
    @UploadedFile() file: { buffer: ArrayBuffer; originalname: string },
    @CurrentUser() actor: CommerceActor,
  ) {
    await this.access.require(actor, ResourceType.INVOICE, 'IMPORT');
    if (!file) throw new BadRequestException('Vui lòng tải lên file Excel');
    return this.invoicesService.importFromExcel(file.buffer, file.originalname);
  }
}
