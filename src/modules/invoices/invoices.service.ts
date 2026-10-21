import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Row, Workbook } from 'exceljs';
import { ChartQueryDto } from 'src/core/dto/chart-query.dto';
import { InvoiceItemType } from 'src/core/enums/commom.enum';
import {
  fillDailyChart,
  resolveChartDateRange,
} from 'src/core/utils/chart.utils';
import { Between, ILike, In, Repository } from 'typeorm';
import { Medicine } from '../medicines/entities/medicine.entity';
import { Patient } from '../patients/entities/patient.entity';
import { CreateInvoiceDto, InvoiceQueryDto } from './dto/invoice.dto';
import { InvoiceItem } from './entities/invoice-item.entity';
import { Invoice } from './entities/invoice.entity';

interface ImportInvoiceRow {
  invoiceNumber: string;
  buyerName: string;
  buyerPhone?: string;
  buyerEmail?: string;
  buyerAddress?: string;
  buyerTaxCode?: string;
  patientId?: string;
  notes?: string;
  itemType: InvoiceItemType;
  medicineName?: string;
  description?: string;
  quantity: number;
  unitPrice: number;
}

@Injectable()
export class InvoicesService {
  constructor(
    @InjectRepository(Invoice)
    private readonly invoiceRepo: Repository<Invoice>,
    @InjectRepository(InvoiceItem)
    private readonly itemRepo: Repository<InvoiceItem>,
    @InjectRepository(Medicine)
    private readonly medicineRepo: Repository<Medicine>,
    @InjectRepository(Patient)
    private readonly patientRepo: Repository<Patient>,
  ) {}

  async getChartData(query: ChartQueryDto) {
    const { dateFrom, dateTo } = resolveChartDateRange(query);
    const baseQuery = this.invoiceRepo
      .createQueryBuilder('invoice')
      .where(
        "DATE(invoice.created_at AT TIME ZONE 'Asia/Ho_Chi_Minh') >= CAST(:dateFrom AS date)",
        { dateFrom },
      )
      .andWhere(
        "DATE(invoice.created_at AT TIME ZONE 'Asia/Ho_Chi_Minh') <= CAST(:dateTo AS date)",
        { dateTo },
      );
    const [dailyCounts, totals] = await Promise.all([
      baseQuery
        .clone()
        .select(
          "TO_CHAR(DATE(invoice.created_at AT TIME ZONE 'Asia/Ho_Chi_Minh'), 'YYYY-MM-DD')",
          'date',
        )
        .addSelect('COUNT(*)', 'count')
        .addSelect('COALESCE(SUM(invoice.total_amount), 0)', 'amount')
        .groupBy('date')
        .orderBy('date', 'ASC')
        .getRawMany<{ date: string; count: string; amount: string }>(),
      baseQuery
        .clone()
        .select('COUNT(*)', 'count')
        .addSelect('COALESCE(SUM(invoice.total_amount), 0)', 'amount')
        .getRawOne<{ count: string; amount: string }>(),
    ]);
    const dailyMap = new Map(
      dailyCounts.map(({ date, count }) => [date, Number(count)]),
    );
    const amountMap = new Map(
      dailyCounts.map(({ date, amount }) => [date, Number(amount)]),
    );

    return {
      period: { dateFrom, dateTo },
      totalInvoices: Number(totals?.count ?? 0),
      totalAmount: Number(totals?.amount ?? 0),
      byDate: fillDailyChart(dateFrom, dateTo, dailyMap).map((item) => ({
        ...item,
        amount: amountMap.get(item.date) ?? 0,
      })),
    };
  }

  async create(dto: CreateInvoiceDto) {
    const invoice = await this.buildInvoice(dto);
    const saved = await this.invoiceRepo.save(invoice);
    return this.findById(saved.id);
  }

  async findAll(query: InvoiceQueryDto = new InvoiceQueryDto()) {
    const { page = 1, limit = 10, search, patientId, dateFrom, dateTo } = query;
    const pageNumber = Number(page);
    const limitNumber = Number(limit);
    const filters = {
      ...(patientId && { patientId }),
      ...(dateFrom || dateTo
        ? {
            createdAt: Between(
              dateFrom ? new Date(dateFrom) : new Date(0),
              dateTo
                ? new Date(`${dateTo}T23:59:59.999`)
                : new Date('9999-12-31'),
            ),
          }
        : {}),
    };

    const [data, total] = await this.invoiceRepo.findAndCount({
      where: search
        ? [
            { ...filters, invoiceNumber: ILike(`%${search}%`) },
            { ...filters, buyerName: ILike(`%${search}%`) },
          ]
        : filters,
      select: {
        id: true,
        invoiceNumber: true,
        buyerName: true,
        buyerPhone: true,
        buyerEmail: true,
        buyerAddress: true,
        buyerTaxCode: true,
        patientId: true,
        totalAmount: true,
        notes: true,
        createdAt: true,
        patient: { id: true, patientCode: true, fullName: true },
        items: {
          id: true,
          medicineId: true,
          itemType: true,
          description: true,
          quantity: true,
          unitPrice: true,
          lineTotal: true,
          medicine: { id: true, name: true, unit: true },
        },
      },
      relations: { items: { medicine: true }, patient: true },
      order: { createdAt: 'DESC' },
      skip: (pageNumber - 1) * limitNumber,
      take: limitNumber,
    });
    return {
      data,
      pagination: {
        page: pageNumber,
        limit: limitNumber,
        total,
        totalPages: Math.ceil(total / limitNumber),
      },
    };
  }

  async findById(id: string) {
    const invoice = await this.invoiceRepo.findOne({
      where: { id },
      relations: { items: { medicine: true }, patient: true },
    });
    if (!invoice)
      throw new NotFoundException(`Không tìm thấy hóa đơn ID: ${id}`);
    return invoice;
  }

  async exportToExcel(id?: string) {
    const invoices = id
      ? [await this.findById(id)]
      : (await this.findAll()).data;
    if (!invoices.length)
      throw new NotFoundException('Không có hóa đơn để xuất');

    const workbook = new Workbook();
    const worksheet = workbook.addWorksheet('Invoices');
    worksheet.columns = [
      { header: 'invoiceNumber', key: 'invoiceNumber', width: 22 },
      { header: 'buyerName', key: 'buyerName', width: 24 },
      { header: 'buyerPhone', key: 'buyerPhone', width: 16 },
      { header: 'buyerEmail', key: 'buyerEmail', width: 28 },
      { header: 'buyerAddress', key: 'buyerAddress', width: 32 },
      { header: 'buyerTaxCode', key: 'buyerTaxCode', width: 18 },
      { header: 'patientId', key: 'patientId', width: 38 },
      { header: 'notes', key: 'notes', width: 28 },
      { header: 'itemType', key: 'itemType', width: 14 },
      { header: 'medicineName', key: 'medicineName', width: 24 },
      { header: 'description', key: 'description', width: 28 },
      { header: 'quantity', key: 'quantity', width: 12 },
      { header: 'unitPrice', key: 'unitPrice', width: 16 },
      { header: 'lineTotal', key: 'lineTotal', width: 16 },
      { header: 'totalAmount', key: 'totalAmount', width: 16 },
      { header: 'createdAt', key: 'createdAt', width: 24 },
    ];

    for (const invoice of invoices) {
      for (const item of invoice.items) {
        worksheet.addRow({
          invoiceNumber: invoice.invoiceNumber,
          buyerName: invoice.buyerName,
          buyerPhone: invoice.buyerPhone,
          buyerEmail: invoice.buyerEmail,
          buyerAddress: invoice.buyerAddress,
          buyerTaxCode: invoice.buyerTaxCode,
          patientId: invoice.patientId,
          notes: invoice.notes,
          itemType: item.itemType,
          medicineName: item.medicine?.name,
          description: item.description,
          quantity: Number(item.quantity),
          unitPrice: Number(item.unitPrice),
          lineTotal: Number(item.lineTotal),
          totalAmount: Number(invoice.totalAmount),
          createdAt: invoice.createdAt?.toISOString(),
        });
      }
    }

    worksheet.getRow(1).font = { bold: true };
    return Buffer.from(await workbook.xlsx.writeBuffer());
  }

  async importFromExcel(buffer: ArrayBuffer, fileName: string) {
    if (!/\.xlsx$/i.test(fileName)) {
      throw new BadRequestException('Chỉ hỗ trợ file Excel có định dạng .xlsx');
    }

    const workbook = new Workbook();
    try {
      await workbook.xlsx.load(buffer);
    } catch {
      throw new BadRequestException(
        'File Excel không hợp lệ hoặc không thể đọc được',
      );
    }

    const worksheet = workbook.worksheets[0];
    if (!worksheet)
      throw new BadRequestException('File Excel không có worksheet');
    const headers = this.readHeaders(worksheet.getRow(1));
    const required = [
      'invoiceNumber',
      'buyerName',
      'itemType',
      'quantity',
      'unitPrice',
    ];
    const missing = required.filter((header) => !headers.has(header));
    if (missing.length)
      throw new BadRequestException(
        `Thiếu cột bắt buộc: ${missing.join(', ')}`,
      );

    const rows: ImportInvoiceRow[] = [];
    worksheet.eachRow((row, rowNumber) => {
      if (rowNumber === 1 || this.isEmptyRow(row)) return;
      rows.push(this.parseRow(row, headers, rowNumber));
    });
    if (!rows.length)
      throw new BadRequestException('File Excel không có dữ liệu hóa đơn');

    const grouped = new Map<string, ImportInvoiceRow[]>();
    for (const row of rows) {
      const current = grouped.get(row.invoiceNumber) ?? [];
      current.push(row);
      grouped.set(row.invoiceNumber, current);
    }

    const created = await this.invoiceRepo.manager.transaction(
      async (manager) => {
        const invoiceRepository = manager.getRepository(Invoice);
        const medicineRepository = manager.getRepository(Medicine);
        const patientRepository = manager.getRepository(Patient);
        const numbers = [...grouped.keys()];
        const duplicates = await invoiceRepository.find({
          where: { invoiceNumber: In(numbers) },
        });
        if (duplicates.length) {
          throw new BadRequestException(
            `Mã hóa đơn đã tồn tại: ${duplicates.map((item) => item.invoiceNumber).join(', ')}`,
          );
        }

        let count = 0;
        for (const [invoiceNumber, invoiceRows] of grouped) {
          const dto: CreateInvoiceDto = {
            invoiceNumber,
            buyerName: invoiceRows[0].buyerName,
            buyerPhone: invoiceRows[0].buyerPhone,
            buyerEmail: invoiceRows[0].buyerEmail,
            buyerAddress: invoiceRows[0].buyerAddress,
            buyerTaxCode: invoiceRows[0].buyerTaxCode,
            patientId: invoiceRows[0].patientId,
            notes: invoiceRows[0].notes,
            items: invoiceRows.map((row) => ({
              itemType: row.itemType,
              medicineId: undefined,
              description: row.description,
              quantity: row.quantity,
              unitPrice: row.unitPrice,
            })),
          };
          const invoice = await this.buildInvoice(
            dto,
            invoiceRows,
            medicineRepository,
            patientRepository,
          );
          const saved = await invoiceRepository.save(invoice);
          count += saved.items.length;
        }
        return { invoices: grouped.size, items: count };
      },
    );

    return {
      ...created,
      message: `Đã nhập ${created.invoices} hóa đơn từ file Excel`,
    };
  }

  private async buildInvoice(
    dto: CreateInvoiceDto,
    importRows?: ImportInvoiceRow[],
    medicineRepository = this.medicineRepo,
    patientRepository = this.patientRepo,
  ) {
    if (!dto.items?.length)
      throw new BadRequestException('Hóa đơn phải có ít nhất một dòng hàng');
    if (
      dto.patientId &&
      !(await patientRepository.findOne({ where: { id: dto.patientId } }))
    ) {
      throw new BadRequestException(
        `Không tìm thấy bệnh nhân ID: ${dto.patientId}`,
      );
    }

    const medicineIds = dto.items
      .filter(
        (item) => item.itemType === InvoiceItemType.MEDICINE && item.medicineId,
      )
      .map((item) => item.medicineId as string);
    const medicines = medicineIds.length
      ? await medicineRepository.find({ where: { id: In(medicineIds) } })
      : importRows?.some((row) => row.medicineName)
        ? await medicineRepository.find()
        : [];
    const medicineById = new Map(
      medicines.map((medicine) => [medicine.id, medicine]),
    );
    const medicineByName = new Map(
      medicines.map((medicine) => [
        medicine.name.toLocaleLowerCase(),
        medicine,
      ]),
    );
    const items = dto.items.map((item, index) => {
      const imported = importRows?.[index];
      const medicine =
        item.itemType === InvoiceItemType.MEDICINE
          ? item.medicineId
            ? medicineById.get(item.medicineId)
            : imported?.medicineName
              ? medicineByName.get(imported.medicineName.toLocaleLowerCase())
              : undefined
          : undefined;
      if (item.itemType === InvoiceItemType.MEDICINE && !medicine) {
        const label =
          item.medicineId ?? imported?.medicineName ?? 'không xác định';
        throw new BadRequestException(`Không tìm thấy thuốc: ${label}`);
      }
      if (item.itemType === InvoiceItemType.COST && !item.description?.trim()) {
        throw new BadRequestException(
          `Dòng ${index + 1}: khoản chi phí phải có mô tả`,
        );
      }
      const lineTotal = this.money(item.quantity * item.unitPrice);
      return {
        itemType: item.itemType,
        medicineId: medicine?.id,
        medicine,
        description: item.description ?? medicine?.name,
        quantity: item.quantity.toFixed(2),
        unitPrice: item.unitPrice.toFixed(2),
        lineTotal: lineTotal.toFixed(2),
      };
    });
    const totalAmount = items.reduce(
      (sum, item) => sum + Number(item.lineTotal),
      0,
    );
    return this.invoiceRepo.create({
      invoiceNumber: dto.invoiceNumber?.trim() || this.generateInvoiceNumber(),
      buyerName: dto.buyerName.trim(),
      buyerPhone: dto.buyerPhone,
      buyerEmail: dto.buyerEmail,
      buyerAddress: dto.buyerAddress,
      buyerTaxCode: dto.buyerTaxCode,
      patientId: dto.patientId,
      notes: dto.notes,
      totalAmount: this.money(totalAmount).toFixed(2),
      items: items as InvoiceItem[],
    });
  }

  private parseRow(
    row: Row,
    headers: Map<string, number>,
    rowNumber: number,
  ): ImportInvoiceRow {
    const value = (name: string) => {
      const column = headers.get(name);
      return column ? this.cellValue(row.getCell(column).value) : '';
    };
    const itemType = value('itemType').toUpperCase() as InvoiceItemType;
    const quantity = Number(value('quantity'));
    const unitPrice = Number(value('unitPrice'));
    if (!value('invoiceNumber') || !value('buyerName'))
      throw new BadRequestException(
        `Dòng ${rowNumber}: thiếu invoiceNumber hoặc buyerName`,
      );
    if (!Object.values(InvoiceItemType).includes(itemType))
      throw new BadRequestException(`Dòng ${rowNumber}: itemType không hợp lệ`);
    if (
      !Number.isFinite(quantity) ||
      quantity <= 0 ||
      !Number.isFinite(unitPrice) ||
      unitPrice < 0
    ) {
      throw new BadRequestException(
        `Dòng ${rowNumber}: quantity phải > 0 và unitPrice phải >= 0`,
      );
    }
    return {
      invoiceNumber: value('invoiceNumber'),
      buyerName: value('buyerName'),
      buyerPhone: value('buyerPhone') || undefined,
      buyerEmail: value('buyerEmail') || undefined,
      buyerAddress: value('buyerAddress') || undefined,
      buyerTaxCode: value('buyerTaxCode') || undefined,
      patientId: value('patientId') || undefined,
      notes: value('notes') || undefined,
      itemType,
      medicineName: value('medicineName') || undefined,
      description: value('description') || undefined,
      quantity,
      unitPrice,
    };
  }

  private readHeaders(row: Row) {
    const aliases: Record<string, string> = {
      invoicenumber: 'invoiceNumber',
      mahoadon: 'invoiceNumber',
      buyername: 'buyerName',
      tennguoimua: 'buyerName',
      buyerphone: 'buyerPhone',
      sodienthoai: 'buyerPhone',
      buyeremail: 'buyerEmail',
      email: 'buyerEmail',
      buyeraddress: 'buyerAddress',
      diachi: 'buyerAddress',
      buyertaxcode: 'buyerTaxCode',
      masothue: 'buyerTaxCode',
      patientid: 'patientId',
      mabenhnhan: 'patientId',
      notes: 'notes',
      ghichu: 'notes',
      itemtype: 'itemType',
      loai: 'itemType',
      medicinename: 'medicineName',
      tenthuoc: 'medicineName',
      description: 'description',
      mota: 'description',
      quantity: 'quantity',
      soluong: 'quantity',
      unitprice: 'unitPrice',
      dongia: 'unitPrice',
    };
    const headers = new Map<string, number>();
    row.eachCell((cell, column) => {
      const key = this.normalize(cell.value);
      if (aliases[key]) headers.set(aliases[key], column);
    });
    return headers;
  }

  private normalize(value: unknown) {
    return this.cellValue(value)
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/đ/g, 'd')
      .replace(/Đ/g, 'D')
      .replace(/[\s_-]+/g, '')
      .toLowerCase();
  }

  private cellValue(value: unknown): string {
    if (value === null || value === undefined) return '';
    if (typeof value === 'object' && value !== null && 'richText' in value)
      return ((value as { richText: Array<{ text: string }> }).richText ?? [])
        .map((part) => part.text)
        .join('')
        .trim();
    if (typeof value === 'object' && value !== null && 'result' in value)
      return String(value.result).trim();
    return String(value as any).trim();
  }

  private isEmptyRow(row: Row) {
    let empty = true;
    row.eachCell((cell) => {
      if (this.normalize(cell.value)) empty = false;
    });
    return empty;
  }

  private money(value: number) {
    return Math.round((value + Number.EPSILON) * 100) / 100;
  }

  private generateInvoiceNumber() {
    return `INV-${Date.now()}-${Math.floor(Math.random() * 1000)
      .toString()
      .padStart(3, '0')}`;
  }
}
