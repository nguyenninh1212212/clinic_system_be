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
  Res,
  UploadedFile,
  UseInterceptors,
  UseGuards,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBody, ApiConsumes, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { InventoryService } from './inventory.service';
import {
  CreateInventoryDto,
  InventoryQueryDto,
} from './dto/create-inventory.dto';
import { UpdateInventoryDto } from './dto/update-inventory.dto';

@ApiTags('Inventory')
@UseGuards(JwtGuard, RolesGuard)
@Roles(UserRole.ADMIN, UserRole.SUPER_ADMIN, UserRole.MANAGER, UserRole.STAFF)
@Controller('inventory')
export class InventoryController {
  constructor(private readonly inventoryService: InventoryService) {}

  @Get('charts')
  async getChartData() {
    return this.inventoryService.getChartData();
  }

  @Post()
  create(@Body() createInventoryDto: CreateInventoryDto) {
    return this.inventoryService.create(createInventoryDto);
  }

  @Get('export')
  @ApiOperation({ summary: 'Xuất tồn kho ra Excel' })
  async export(@Res() response: Response, @Query('id') id?: string) {
    const buffer = await this.inventoryService.exportToExcel(id);
    response.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );
    response.setHeader(
      'Content-Disposition',
      `attachment; filename="inventory-${Date.now()}.xlsx"`,
    );
    response.end(buffer);
  }

  @Post('import')
  @ApiOperation({ summary: 'Nhập tồn kho từ Excel' })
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
    @UploadedFile()
    file: {
      readonly buffer: ArrayBuffer;
      readonly originalname: string;
    },
  ) {
    if (!file) {
      throw new BadRequestException('Vui lòng tải lên file Excel');
    }

    return this.inventoryService.importFromExcel(
      file.buffer,
      file.originalname,
    );
  }

  @Get()
  findAll(@Query() query: InventoryQueryDto) {
    return this.inventoryService.findAll(query);
  }

  @Get(':id')
  findOne(@Param('id') id: string) {
    return this.inventoryService.findById(id);
  }

  @Patch(':id')
  update(
    @Param('id') id: string,
    @Body() updateInventoryDto: UpdateInventoryDto,
  ) {
    return this.inventoryService.update(id, updateInventoryDto);
  }

  @Delete(':id')
  @Roles(UserRole.SUPER_ADMIN)
  remove(@Param('id') id: string) {
    return this.inventoryService.remove(id);
  }
}
