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
    worksheet.views = [{ state: 'frozen', ySplit: 4 }];
    worksheet.pageSetup = {
      paperSize: 9,
      orientation: 'landscape',
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
    };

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

    // Leave the detail rows machine-readable while presenting the file as a
    // printable invoice report.
    worksheet.spliceRows(1, 0, [], [], []);
    worksheet.mergeCells('A1:P1');
    worksheet.getCell('A1').value = 'BẢNG KÊ HÓA ĐƠN';
    worksheet.getCell('A1').font = {
      bold: true,
      size: 16,
      color: { argb: 'FFFFFFFF' },
    };
    worksheet.getCell('A1').fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FF1F4E78' },
    };
    worksheet.getCell('A1').alignment = {
      horizontal: 'center',
      vertical: 'middle',
    };
    worksheet.getRow(1).height = 30;

    worksheet.mergeCells('A2:P2');
    worksheet.getCell('A2').value = `Xuất ngày ${new Date().toLocaleString(
      'vi-VN',
      {
        timeZone: 'Asia/Ho_Chi_Minh',
      },
    )} • ${invoices.length} hóa đơn`;
    worksheet.getCell('A2').font = {
      italic: true,
      color: { argb: 'FF666666' },
    };
    worksheet.getCell('A2').alignment = { horizontal: 'center' };

    const border = {
      top: { style: 'thin' as const, color: { argb: 'FFD9E2F3' } },
      left: { style: 'thin' as const, color: { argb: 'FFD9E2F3' } },
      bottom: { style: 'thin' as const, color: { argb: 'FFD9E2F3' } },
      right: { style: 'thin' as const, color: { argb: 'FFD9E2F3' } },
    };
    const headerRow = worksheet.getRow(4);
    headerRow.values = [
      'Mã hóa đơn',
      'Người mua',
      'Số điện thoại',
      'Email',
      'Địa chỉ',
      'Mã số thuế',
      'Mã bệnh nhân',
      'Ghi chú',
      'Loại',
      'Thuốc / dịch vụ',
      'Mô tả',
      'Số lượng',
      'Đơn giá',
      'Thành tiền',
      'Tổng hóa đơn',
      'Ngày lập',
    ];
    headerRow.height = 28;
    headerRow.eachCell((cell) => {
      cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
      cell.fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: 'FF2F75B5' },
      };
      cell.alignment = {
        horizontal: 'center',
        vertical: 'middle',
        wrapText: true,
      };
      cell.border = border;
    });

    const currencyColumns = [13, 14, 15];
    worksheet.eachRow((row, rowNumber) => {
      if (rowNumber <= 4) return;
      row.height = 22;
      row.eachCell((cell, columnNumber) => {
        cell.border = border;
        cell.alignment = {
          vertical: 'middle',
          wrapText: true,
          horizontal: currencyColumns.includes(columnNumber) ? 'right' : 'left',
        };
        if (rowNumber % 2 === 1) {
          cell.fill = {
            type: 'pattern',
            pattern: 'solid',
            fgColor: { argb: 'FFF7FBFF' },
          };
        }
      });
      currencyColumns.forEach((columnNumber) => {
        row.getCell(columnNumber).numFmt = '#,##0 "₫"';
      });
      row.getCell(16).numFmt = 'dd/mm/yyyy HH:mm';
    });

    const totalRow = worksheet.addRow([]);
    worksheet.mergeCells(`A${totalRow.number}:N${totalRow.number}`);
    totalRow.getCell(1).value = 'TỔNG GIÁ TRỊ HÓA ĐƠN';
    totalRow.getCell(15).value = invoices.reduce(
      (total, invoice) => total + Number(invoice.totalAmount),
      0,
    );
    totalRow.getCell(15).numFmt = '#,##0 "₫"';
    totalRow.eachCell((cell) => {
      cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
      cell.fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: 'FF1F4E78' },
      };
      cell.border = border;
    });
    totalRow.getCell(1).alignment = { horizontal: 'right', vertical: 'middle' };
    totalRow.height = 24;
    worksheet.autoFilter = { from: 'A4', to: 'P4' };
    return Buffer.from(await workbook.xlsx.writeBuffer());
  }

  private addInvoiceDetailSheet(
    workbook: Workbook,
    invoice: Invoice,
    index: number,
  ) {
    const sheetName = `HĐ ${invoice.invoiceNumber}`.slice(0, 31);
    const worksheet = workbook.addWorksheet(
      sheetName || `Hóa đơn ${index + 1}`,
      {
        pageSetup: {
          paperSize: 9,
          orientation: 'portrait',
          fitToPage: true,
          fitToWidth: 1,
          fitToHeight: 1,
          margins: {
            left: 0.3,
            right: 0.3,
            top: 0.35,
            bottom: 0.35,
            header: 0.2,
            footer: 0.2,
          },
        },
        views: [{ showGridLines: false }],
      },
    );
    worksheet.columns = [
      { width: 7 },
      { width: 28 },
      { width: 14 },
      { width: 18 },
      { width: 19 },
    ];
    const navy = 'FF0F3557';
    const blue = 'FF1389CC';
    const light = 'FFF4F8FC';
    const border = {
      bottom: { style: 'thin' as const, color: { argb: 'FFD2DCE8' } },
    };
    const setText = (cell: string, value: string, bold = false) => {
      const target = worksheet.getCell(cell);
      target.value = value;
      target.font = { name: 'Arial', size: 10, color: { argb: navy }, bold };
      return target;
    };

    worksheet.mergeCells('A1:A3');
    const logo = worksheet.getCell('A1');
    logo.value = '+';
    logo.font = {
      name: 'Arial',
      size: 26,
      bold: true,
      color: { argb: 'FFFFFFFF' },
    };
    logo.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: blue } };
    logo.alignment = { horizontal: 'center', vertical: 'middle' };

    worksheet.mergeCells('B1:C1');
    setText('B1', 'PHÒNG KHÁM ĐA KHOA QUỐC TẾ MEDI CLINIC', true).font = {
      name: 'Times New Roman',
      size: 13,
      bold: true,
      color: { argb: navy },
    };
    worksheet.mergeCells('B2:C2');
    setText(
      'B2',
      `Địa chỉ: ${invoice.patient?.address ?? invoice.buyerAddress ?? '................................'}`,
    );
    worksheet.mergeCells('B3:C3');
    setText(
      'B3',
      `Hotline: ${invoice.buyerPhone ?? invoice.patient?.phone ?? '........................'}`,
    );
    worksheet.mergeCells('D1:E1');
    setText('D1', `Mã hóa đơn: ${invoice.invoiceNumber}`).alignment = {
      horizontal: 'right',
    };
    worksheet.mergeCells('D2:E2');
    setText(
      'D2',
      `Ngày: ${(invoice.createdAt ?? new Date()).toLocaleDateString('vi-VN')}`,
    ).alignment = { horizontal: 'right' };
    worksheet.mergeCells('A4:E4');
    worksheet.getCell('A4').border = border;

    worksheet.mergeCells('A6:E6');
    const title = worksheet.getCell('A6');
    title.value = 'HÓA ĐƠN';
    title.font = {
      name: 'Times New Roman',
      size: 16,
      bold: true,
      color: { argb: navy },
    };
    title.alignment = { horizontal: 'center', vertical: 'middle' };
    worksheet.mergeCells('A7:E7');
    setText('A7', 'Thông tin thanh toán và hàng hóa / dịch vụ').alignment = {
      horizontal: 'center',
    };

    ['A9', 'B9', 'C9', 'D9', 'E9', 'A10', 'B10', 'C10', 'D10', 'E10'].forEach(
      (cell) => {
        worksheet.getCell(cell).fill = {
          type: 'pattern',
          pattern: 'solid',
          fgColor: { argb: light },
        };
      },
    );
    setText('A9', 'Họ và tên:');
    setText('A10', invoice.patient?.fullName ?? invoice.buyerName, true);
    setText('B9', 'Mã bệnh nhân:');
    setText(
      'B10',
      invoice.patient?.patientCode ?? invoice.patientId ?? '—',
      true,
    );
    setText('C9', 'Điện thoại:');
    setText('C10', invoice.patient?.phone ?? invoice.buyerPhone ?? '—', true);
    setText('D9', 'Email:');
    worksheet.mergeCells('D10:E10');
    setText('D10', invoice.buyerEmail ?? invoice.patient?.email ?? '—', true);
    worksheet.mergeCells('A11:E11');
    setText('A11', `Ghi chú: ${invoice.notes ?? 'Không có'}`);
    worksheet.getCell('A11').border = border;

    const header = worksheet.getRow(13);
    header.values = [
      'STT',
      'Hàng hóa / dịch vụ',
      'Số lượng',
      'Đơn giá',
      'Thành tiền',
    ];
    header.height = 24;
    header.eachCell((cell) => {
      cell.font = {
        name: 'Arial',
        size: 10,
        bold: true,
        color: { argb: navy },
      };
      cell.border = border;
      cell.alignment = { horizontal: 'center', vertical: 'middle' };
    });

    const currency = '#,##0 "₫"';
    let rowNumber = 14;
    invoice.items.forEach((item, itemIndex) => {
      const row = worksheet.getRow(rowNumber++);
      row.values = [
        itemIndex + 1,
        item.medicine?.name ?? item.description ?? 'Dịch vụ khác',
        Number(item.quantity),
        Number(item.unitPrice),
        Number(item.lineTotal),
      ];
      row.height = 28;
      row.eachCell((cell, columnNumber) => {
        cell.font = { name: 'Arial', size: 10, color: { argb: navy } };
        cell.border = border;
        cell.alignment = {
          vertical: 'middle',
          wrapText: true,
          horizontal: columnNumber === 2 ? 'left' : 'center',
        };
      });
      row.getCell(4).numFmt = currency;
      row.getCell(5).numFmt = currency;
    });

    const totalRow = worksheet.getRow(rowNumber + 1);
    worksheet.mergeCells(`A${totalRow.number}:D${totalRow.number}`);
    totalRow.getCell(1).value = 'TỔNG THANH TOÁN';
    totalRow.getCell(5).value = Number(invoice.totalAmount);
    totalRow.getCell(5).numFmt = currency;
    totalRow.height = 26;
    totalRow.eachCell((cell) => {
      cell.font = {
        name: 'Arial',
        size: 11,
        bold: true,
        color: { argb: navy },
      };
      cell.fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: 'FFE3F1FB' },
      };
      cell.border = border;
      cell.alignment = { horizontal: 'right', vertical: 'middle' };
    });

    const signatureRow = totalRow.number + 4;
    worksheet.mergeCells(`A${signatureRow}:B${signatureRow}`);
    worksheet.mergeCells(`D${signatureRow}:E${signatureRow}`);
    setText(`A${signatureRow}`, 'NGƯỜI MUA HÀNG', true).alignment = {
      horizontal: 'center',
    };
    setText(`D${signatureRow}`, 'NHÂN VIÊN THU NGÂN', true).alignment = {
      horizontal: 'center',
    };
    worksheet.mergeCells(`A${signatureRow + 1}:B${signatureRow + 1}`);
    worksheet.mergeCells(`D${signatureRow + 1}:E${signatureRow + 1}`);
    setText(`A${signatureRow + 1}`, '(Ký và ghi rõ họ tên)').alignment = {
      horizontal: 'center',
    };
    setText(`D${signatureRow + 1}`, '(Ký và ghi rõ họ tên)').alignment = {
      horizontal: 'center',
    };
    worksheet.mergeCells(`A${signatureRow + 5}:B${signatureRow + 5}`);
    setText(`A${signatureRow + 5}`, invoice.buyerName, true).alignment = {
      horizontal: 'center',
    };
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
