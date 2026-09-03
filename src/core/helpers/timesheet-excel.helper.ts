import dayjs from 'dayjs';
import * as ExcelJS from 'exceljs';

export interface WorkScheduleExportPayload {
  worker: {
    fullName: string;
    permanentAddress?: string;
    identityNumber?: string;
    phone?: string;
  };
  period: { startDate: string; endDate: string };
  rows: Array<{
    index: number;
    date: Date;
    startTime: Date;
    endTime: Date;
    workHours: number;
    workDescription?: string;
    hourlyRate: number;
    totalAmount: number;
    note?: string;
  }>;
  totalPayment: number;
}

const FONT = 'Times New Roman';
const FONT_SIZE = 14;
const THIN_BORDER: Partial<ExcelJS.Borders> = {
  top: { style: 'thin' },
  left: { style: 'thin' },
  bottom: { style: 'thin' },
  right: { style: 'thin' },
};

const formatVnd = (value: number) => new Intl.NumberFormat('vi-VN').format(Math.round(value));

const formatHours = (hours: number) => {
  const rounded = Math.round(hours * 100) / 100;
  if (Number.isInteger(rounded)) {
    return String(rounded).padStart(2, '0');
  }
  return String(rounded);
};

const styleCell = (
  cell: ExcelJS.Cell,
  opts: {
    bold?: boolean;
    size?: number;
    horizontal?: ExcelJS.Alignment['horizontal'];
    vertical?: ExcelJS.Alignment['vertical'];
    wrap?: boolean;
    border?: boolean;
  } = {},
) => {
  cell.font = {
    name: FONT,
    size: opts.size ?? FONT_SIZE,
    bold: opts.bold ?? false,
  };
  cell.alignment = {
    horizontal: opts.horizontal ?? 'left',
    vertical: opts.vertical ?? 'middle',
    wrapText: opts.wrap ?? false,
  };
  if (opts.border) {
    cell.border = THIN_BORDER;
  } else {
    cell.border = {};
  }
};

export async function buildWorkScheduleExcel(data: WorkScheduleExportPayload): Promise<Buffer> {
  const start = dayjs(data.period.startDate);
  const end = dayjs(data.period.endDate);
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet('Phieu cham cong', {
    pageSetup: {
      paperSize: 9,
      orientation: 'portrait',
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
      margins: {
        left: 0.5,
        right: 0.5,
        top: 0.6,
        bottom: 0.6,
        header: 0.2,
        footer: 0.2,
      },
    },
  });

  sheet.columns = [
    { width: 4 },
    { width: 19 },
    { width: 23 },
    { width: 30 },
    { width: 29 },
    { width: 33 },
    { width: 34 },
    { width: 18 },
    { width: 22 },
  ];

  let row = 1;

  sheet.mergeCells(row, 1, row, 9);
  const titleCell = sheet.getCell(row, 1);
  titleCell.value = 'PHIẾU CHẤM CÔNG';
  styleCell(titleCell, { bold: true, horizontal: 'center', border: false });
  row++;

  sheet.mergeCells(row, 1, row, 9);
  const periodCell = sheet.getCell(row, 1);
  periodCell.value = `Làm việc từ ngày ${start.format('DD')} đến ${end.format('DD')} tháng ${start.format('MM')} năm ${start.format('YYYY')}`;
  styleCell(periodCell, { horizontal: 'center', border: false });
  row++;

  const infoLines = [
    `1. Họ và tên: ${data.worker.fullName || ''}`,
    `2. Nơi đăng ký HKTT: ${data.worker.permanentAddress || ''}`,
    `3. Số CCCD: ${data.worker.identityNumber || ''}`,
    `4. Số điện thoại liên hệ: ${data.worker.phone || ''}`,
  ];
  infoLines.forEach((text) => {
    sheet.mergeCells(row, 1, row, 9);
    const cell = sheet.getCell(row, 1);
    cell.value = text;
    styleCell(cell, { border: false });
    row++;
  });

  const headers = [
    'TT',
    'Ngày',
    'TG BẮT ĐẦU',
    'TG KẾT THÚC',
    'SỐ GIỜ CÔNG',
    'NỘI DUNG CÔNG VIỆC',
    'ĐƠN GIÁ GIỜ CÔNG VND',
    'TỔNG TIỀN',
    'GHI CHÚ',
  ];
  const headerRowIndex = row;
  headers.forEach((header, colIndex) => {
    const cell = sheet.getCell(headerRowIndex, colIndex + 1);
    cell.value = header;
    styleCell(cell, {
      bold: true,
      horizontal: 'center',
      wrap: true,
      border: true,
    });
  });
  sheet.getRow(headerRowIndex).height = 34.5;
  row++;

  const minDataRows = Math.max(data.rows.length, 12);
  for (let i = 0; i < minDataRows; i++) {
    const item = data.rows[i];
    const values = item
      ? [
          item.index,
          dayjs(item.date).format('DD/MM/YYYY'),
          dayjs(item.startTime).format('HH:mm'),
          dayjs(item.endTime).format('HH:mm'),
          formatHours(item.workHours),
          item.workDescription || '',
          formatVnd(item.hourlyRate),
          formatVnd(item.totalAmount),
          item.note || '',
        ]
      : ['', '', '', '', '', '', '', '', ''];

    values.forEach((value, colIndex) => {
      const cell = sheet.getCell(row, colIndex + 1);
      cell.value = value;
      styleCell(cell, {
        horizontal: 'center',
        wrap: colIndex === 5 || colIndex === 8,
        border: true,
      });
    });
    sheet.getRow(row).height = 32.5;
    row++;
  }

  sheet.mergeCells(row, 1, row, 6);
  const summaryLabel = sheet.getCell(row, 1);
  summaryLabel.value = 'Tổng giá trị thanh toán';
  styleCell(summaryLabel, { bold: true, horizontal: 'center', border: true });

  const summaryValue = sheet.getCell(row, 8);
  summaryValue.value = formatVnd(data.totalPayment);
  styleCell(summaryValue, { bold: true, horizontal: 'center', border: true });

  const summaryNote = sheet.getCell(row, 9);
  styleCell(summaryNote, { border: true });

  styleCell(sheet.getCell(row, 7), { border: true });
  sheet.getRow(row).height = 25.5;
  row += 2;
  const signatures: Array<{ text: string; from: number; to: number }> = [
    { text: 'GIÁM ĐỐC', from: 2, to: 3 },
    { text: 'KẾ TOÁN', from: 4, to: 5 },
    { text: 'TRƯỞNG BỘ PHẬN', from: 6, to: 7 },
    { text: 'NGƯỜI LAO ĐỘNG', from: 8, to: 9 },
  ];
  signatures.forEach(({ text, from, to }) => {
    sheet.mergeCells(row, from, row, to);
    const cell = sheet.getCell(row, from);
    cell.value = text;
    styleCell(cell, { bold: true, horizontal: 'center', border: false });
  });
  for (let c = 1; c <= 9; c++) {
    sheet.getCell(row, c).border = {};
  }
  sheet.getRow(row).height = 18;

  const buffer = await workbook.xlsx.writeBuffer();
  return Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer as ArrayBuffer);
}

export function buildWorkScheduleFileName(fullName: string, periodStart: string): string {
  const start = dayjs(periodStart);
  const safeName = (fullName || 'nhan-su').replace(/\s+/g, '_');
  return `Phieu_cham_cong_${safeName}_${start.format('MM-YYYY')}.xlsx`;
}
