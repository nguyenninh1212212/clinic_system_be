import * as fs from 'fs';
import * as path from 'path';
import puppeteer from 'puppeteer';
import { generateShortName } from 'src/core/utils/generateShortName.util';

export interface PurchaseOrderPdfItem {
  projectName?: string | null;
  projectCode?: string | null;
  internalCode?: string | null;
  partNumber?: string | null;
  manufacturer?: string | null;
  description?: string | null;
  leadTime?: string | null;
  dateCode?: string | null;
  customerRequestedDeliveryDate?: Date | string | null;
  cw?: string | null;
  packageType?: string | null;
  unit?: string | null;
  quantity: number;
  unitPrice: number;
  totalPrice: number;
  vatRate: number;
  requestBy: string;
}

export interface PurchaseOrderPdfData {
  poCode: string;
  currency?: string | null;
  subtotal: number;
  vatAmount: number;
  grandTotal: number;
  paymentTerm?: string | null;
  deliveryTerm?: string | null;
  expectedDeliveryDate?: Date | string | null;
  note?: string | null;
  createdAt: Date | string;
  createdByUser?: { fullName?: string; email?: string };
  branch?: {
    name?: string;
    address?: string;
    taxCode?: string;
    representativeName?: string;
    representativePositionName?: string;
  };
  supplier?: {
    name?: string;
    address?: string;
    taxCode?: string;
    representativeName?: string;
    representativePositionName?: string;
    accountNumber?: string;
    sellerBankName?: string;
    beneficiaryName?: string;
  };
  supplierQuotation: { shippingAmount?: number };
  items: PurchaseOrderPdfItem[];
}

const COLGROUP = `
  <colgroup>
    <col style="width:2.7%" />
    <col style="width:5.3%" />
    <col style="width:6.6%" />
    <col style="width:8.8%" />
    <col style="width:5.3%" />
    <col style="width:19.9%" />
    <col style="width:4.4%" />
    <col style="width:5.3%" />
    <col style="width:7.1%" />
    <col style="width:3.5%" />
    <col style="width:8.0%" />
    <col style="width:3.1%" />
    <col style="width:5.3%" />
    <col style="width:6.6%" />
    <col style="width:8.0%" />
  </colgroup>`;

function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatDateDDMMYYYY(value?: Date | string | null): string {
  if (!value) return '';

  const date = value instanceof Date ? value : new Date(value);
  if (isNaN(date.getTime())) return '';

  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(date.getDate())}/${pad(date.getMonth() + 1)}/${date.getFullYear()}`;
}

function formatMoney(value: number, currency: string): string {
  const isVND = currency.toUpperCase() === 'VND';
  return new Intl.NumberFormat(isVND ? 'vi-VN' : 'en-US', {
    minimumFractionDigits: isVND ? 0 : 2,
    maximumFractionDigits: isVND ? 0 : 2,
  }).format(value ?? 0);
}

function formatQuantity(value: number): string {
  return new Intl.NumberFormat('vi-VN', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 3,
  }).format(value ?? 0);
}

function getLogoBase64(): string {
  const logoPath = path.join(process.cwd(), 'public/images/logoTT.png');
  if (!fs.existsSync(logoPath)) return '';

  try {
    return fs.readFileSync(logoPath).toString('base64');
  } catch {
    return '';
  }
}

export function buildPurchaseOrderPdfFileName(po: PurchaseOrderPdfData): string {
  const poCode = String(po.poCode ?? 'PO')
    .replace(/[\\/:*?"<>|]/g, '_')
    .trim();

  const supplierName = String(po.supplier?.name ?? 'NCC')
    .replace(/[\\/:*?"<>|]/g, '_')
    .trim();

  return `${poCode}_${supplierName}.pdf`;
}

export function buildPurchaseOrderHtml(po: PurchaseOrderPdfData): string {
  const currency = (po.currency || 'VND').toUpperCase();
  const branch = po.branch ?? {};
  const supplier = po.supplier ?? {};
  const createdBy = po.createdByUser ?? {};

  const buyerName = String(branch.name ?? '').toUpperCase();
  const sellerName = String(supplier.name ?? '').toUpperCase();

  const buyerRepresentative = [
    branch.representativeName,
    branch.representativePositionName ? `Chức vụ: ${branch.representativePositionName}` : null,
  ]
    .filter(Boolean)
    .join(' – ');

  const sellerRepresentative = [
    supplier.representativeName,
    supplier.representativePositionName ? `Chức vụ: ${supplier.representativePositionName}` : null,
  ]
    .filter(Boolean)
    .join(' – ');

  const defaultDeliveryTerm =
    'Tại địa điểm chỉ định của bên Mua tại Hà Nội, Bên Bán chịu mọi chi phí vận chuyển, xếp dỡ tới kho của Bên Mua.';

  const defaultPaymentTerm = 'Thanh toán 100% trước khi giao hàng';

  const terms = [
    '1. Chất lượng hàng hóa: Bên Bán đảm bảo hàng hóa cung cấp cho Bên Mua mới 100%, chưa qua sử dụng, đúng yêu cầu kỹ thuật Bên Mua cung cấp',
    `2. Địa điểm giao hàng: ${po.deliveryTerm || defaultDeliveryTerm}`,
    `3. Điều khoản thanh toán: ${po.paymentTerm || defaultPaymentTerm}`,
    '4. Giấy tờ kèm hàng:',
    '   - Đơn đặt hàng bản gốc.',
    '   - Hóa đơn GTGT hợp lệ.',
    '   - Biên bản giao hàng: Bản gốc có đóng dấu treo.',
  ];

  if (po.note) {
    terms.push(`Ghi chú: ${po.note}`);
  }

  const requestByShortName =
    po.items.length > 0 && po.items[0].requestBy ? `#${generateShortName(po.items[0].requestBy)}` : '';

  const logoBase64 = getLogoBase64();
  const logoHtml = logoBase64 ? `<img src="data:image/png;base64,${logoBase64}" alt="Logo" class="logo" />` : '';

  const itemRows =
    po.items.length === 0
      ? `<tr><td colspan="15" class="cell border">&nbsp;</td></tr>`
      : po.items
          .map((item, index) => {
            const deliveryDate = item.customerRequestedDeliveryDate ?? po.expectedDeliveryDate;
            return `
        <tr>
          <td class="cell border center">${index + 1}</td>
          <td class="cell border center">${escapeHtml(item.projectName ?? item.projectCode)}</td>
          <td class="cell border center">${escapeHtml(item.internalCode)}</td>
          <td class="cell border center">${escapeHtml(item.partNumber)}</td>
          <td class="cell border center">${escapeHtml(item.manufacturer)}</td>
          <td class="cell border center">${escapeHtml(item.description)}</td>
          <td class="cell border center">${escapeHtml(item.leadTime)}</td>
          <td class="cell border center">${escapeHtml(item.dateCode)}</td>
          <td class="cell border center">${escapeHtml(formatDateDDMMYYYY(deliveryDate))}</td>
          <td class="cell border center">${escapeHtml(item.cw)}</td>
          <td class="cell border center">${escapeHtml(item.packageType)}</td>
          <td class="cell border center">${escapeHtml(item.unit)}</td>
          <td class="cell border right">${formatQuantity(item.quantity)}</td>
          <td class="cell border right">${formatMoney(item.unitPrice, currency)}</td>
          <td class="cell border right">${formatMoney(item.totalPrice, currency)}</td>
        </tr>`;
          })
          .join('');

  const termsHtml = terms.map((term) => `<p class="term">${escapeHtml(term)}</p>`).join('');

  const PARTY_COLGROUP = `
      <colgroup>
        <col style="width:47.5%" />
        <col style="width:5%" />
        <col style="width:47.5%" />
      </colgroup>`;

  const PARTY_INNER_COLGROUP = `
            <colgroup>
              <col style="width:20%" />
              <col style="width:80%" />
            </colgroup>`;

  const SELLER_INNER_COLGROUP = `
            <colgroup>
              <col style="width:38%" />
              <col style="width:62%" />
            </colgroup>`;

  const buyerInnerRow = (label: string, value: string) => `
          <table class="party-inner">
            ${PARTY_INNER_COLGROUP}
            <tr>
              <td class="party-label">${escapeHtml(label)}</td>
              <td class="party-value">${escapeHtml(value)}</td>
            </tr>
          </table>`;

  const sellerInnerRow = (label: string, value: string) => `
          <table class="party-inner">
            ${SELLER_INNER_COLGROUP}
            <tr>
              <td class="party-label party-label-seller">${escapeHtml(label)}</td>
              <td class="party-value">${escapeHtml(value)}</td>
            </tr>
          </table>`;

  const partyInfoRow = (leftLabel: string, leftValue: string, rightLabel: string, rightValue: string) => `
      <tr>
        <td class="party-side">${buyerInnerRow(leftLabel, leftValue)}</td>
        <td class="party-gap">&nbsp;</td>
        <td class="party-side">${sellerInnerRow(rightLabel, rightValue)}</td>
      </tr>`;

  return `<!DOCTYPE html>
<html lang="vi">
<head>
  <meta charset="UTF-8" />
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      font-family: 'Times New Roman', Times, serif;
      font-size: 10pt;
      color: #000;
      line-height: 1.25;
    }
    .page { width: 100%; }
    table.doc-grid {
      width: 100%;
      border-collapse: collapse;
      table-layout: fixed;
    }
    .logo-cell { vertical-align: top; padding: 0; line-height: 0; }
    .logo { width: 280px; max-width: 100%; height: auto; display: block; }
    .title {
      font-size: 12pt;
      font-weight: bold;
      text-align: center;
      vertical-align: middle;
    }
    .party-label { text-align: left; vertical-align: top; white-space: normal; word-wrap: break-word; padding-right: 4px; }
    .party-label-seller { white-space: nowrap; }
    .party-value { text-align: left; vertical-align: top; word-wrap: break-word; padding-left: 0; }
    .meta-label { text-align: left; vertical-align: top; white-space: nowrap; padding-right: 4px; }
    .meta-value { text-align: left; vertical-align: top; word-break: break-word; }
    table.parties-table {
      width: 100%;
      border-collapse: collapse;
      table-layout: fixed;
      margin: 4px 0 6px;
    }
    table.party-inner {
      width: 100%;
      border-collapse: collapse;
      table-layout: fixed;
    }
    .party-side { padding: 1px 0; vertical-align: top; }
    .party-gap { padding: 0; border: none; }
    .cell { padding: 2px 3px; vertical-align: top; word-wrap: break-word; }
    .plain { border: none; }
    .border { border: 1px solid #000; }
    .center { text-align: center; vertical-align: middle; }
    .right { text-align: right; vertical-align: middle; }
    .bold { font-weight: bold; }
    .header-bg { background: #d9e1f2; font-weight: bold; }
    .summary-row td { font-weight: bold; }
    .summary-label { text-align: center; vertical-align: middle; }
    .spacer-row td { height: 10px; padding: 0; border: none; }
    .term { margin: 2px 0; font-size: 10pt; }
    .terms { margin-top: 10px; padding: 0 3px; }
    .signature-title { font-weight: bold; margin-bottom: 55px; text-align: center; }
    .signature-note { font-size: 10pt; text-align: center; }
  </style>
</head>
<body>
  <div class="page">
    <table class="doc-grid">
      ${COLGROUP}
      <tr>
        <td class="cell plain" colspan="1">&nbsp;</td>
        <td class="cell plain logo-cell" colspan="3" rowspan="7">${logoHtml}</td>
        <td class="cell plain" colspan="1">&nbsp;</td>
        <td class="cell plain title" colspan="10" style="padding-left: 80px;">ĐƠN ĐẶT HÀNG</td>
      </tr>
      <tr>
        <td class="cell plain" colspan="1">&nbsp;</td>
        <td class="cell plain" colspan="1">&nbsp;</td>
        <td class="cell plain" colspan="3">&nbsp;</td>
        <td class="cell plain" colspan="7" style="padding-top: 10px; padding-left: 20px;">
          <table style="display: inline-table; width: auto; border-collapse: separate; border-spacing: 0 3px; text-align: left;">
            <tr>
              <td style="font-size: 10pt; padding-right: 12px; white-space: nowrap; line-height: 1.3;">Số đơn hàng:</td>
              <td style="font-size: 10pt; white-space: nowrap; line-height: 1.3;">${escapeHtml(po.poCode)}</td>
            </tr>
            <tr>
              <td style="font-size: 10pt; padding-right: 12px; white-space: nowrap; line-height: 1.3;">Ngày đặt hàng:</td>
              <td style="font-size: 10pt; white-space: nowrap; line-height: 1.3;">${escapeHtml(formatDateDDMMYYYY(po.createdAt))}</td>
            </tr>
          </table>
        </td>
      </tr>
      ${Array.from({ length: 1 })
        .map(
          () => `
      <tr class="spacer-row">
        <td class="cell plain" colspan="1">&nbsp;</td>
        <td class="cell plain" colspan="1">&nbsp;</td>
        <td class="cell plain" colspan="10">&nbsp;</td>
      </tr>`,
        )
        .join('')}
    </table>

    <table class="parties-table">
      ${PARTY_COLGROUP}
      <tr>
        <td class="party-side bold">BÊN MUA</td>
        <td class="party-gap">&nbsp;</td>
        <td class="party-side bold">BÊN BÁN</td>
      </tr>
      <tr>
        <td class="party-side">${escapeHtml(buyerName)}</td>
        <td class="party-gap">&nbsp;</td>
        <td class="party-side">${escapeHtml(sellerName)}</td>
      </tr>
      ${partyInfoRow('Địa chỉ:', branch.address ?? '', 'Địa chỉ:', supplier.address ?? '')}
      ${partyInfoRow('Mã số thuế:', branch.taxCode ?? '', 'Mã số thuế:', supplier.taxCode ?? '')}
      ${partyInfoRow('Đại diện:', buyerRepresentative, 'Đại diện:', sellerRepresentative)}
      ${partyInfoRow('Attn:', createdBy.fullName ?? createdBy.email ?? '', 'Tài khoản ngân hàng số:', supplier.accountNumber ?? '')}
      ${partyInfoRow('Email:', createdBy.email ?? '', 'Tại:', supplier.sellerBankName ?? '')}
      ${partyInfoRow(requestByShortName, '', 'Tên tài khoản:', supplier.beneficiaryName ?? supplier.name ?? '')}
    </table>

    <table class="doc-grid">
      ${COLGROUP}
      <tr class="spacer-row"><td class="cell plain" colspan="15">&nbsp;</td></tr>
      <tr>
        <th class="cell border header-bg center">No</th>
        <th class="cell border header-bg center">Dự án</th>
        <th class="cell border header-bg center">Mã nội bộ</th>
        <th class="cell border header-bg center">Mã hàng</th>
        <th class="cell border header-bg center">NSX</th>
        <th class="cell border header-bg center">Mô tả</th>
        <th class="cell border header-bg center">Lead time</th>
        <th class="cell border header-bg center">Date code</th>
        <th class="cell border header-bg center">Thời gian giao hàng</th>
        <th class="cell border header-bg center">CW*</th>
        <th class="cell border header-bg center">Đóng gói</th>
        <th class="cell border header-bg center">Đvt</th>
        <th class="cell border header-bg center">Số lượng</th>
        <th class="cell border header-bg center">Đơn giá<br/>(${escapeHtml(currency)})</th>
        <th class="cell border header-bg center">Thành tiền<br/>(${escapeHtml(currency)})</th>
      </tr>
      ${itemRows}
      <tr class="summary-row">
        <td class="cell border summary-label" colspan="14">Tổng cộng tiền hàng</td>
        <td class="cell border right">${formatMoney(po.subtotal, currency)}</td>
      </tr>
      <tr class="summary-row">
        <td class="cell border summary-label" colspan="14">Tiền thuế GTGT</td>
        <td class="cell border right">${formatMoney(po.vatAmount, currency)}</td>
      </tr>
      <tr class="summary-row">
        <td class="cell border summary-label" colspan="14">Chi phí vận chuyển</td>
        <td class="cell border right">${formatMoney(Number(po.supplierQuotation?.shippingAmount ?? 0), currency)}</td>
      </tr>
      <tr class="summary-row">
        <td class="cell border summary-label" colspan="14">Tổng cộng tiền thanh toán</td>
        <td class="cell border right">${formatMoney(po.grandTotal, currency)}</td>
      </tr>
    </table>

    <div class="terms">${termsHtml}</div>

    <table class="parties-table" style="margin-top:20px">
      ${PARTY_COLGROUP}
      <tr>
        <td class="party-side signature-title">BÊN MUA</td>
        <td class="party-gap">&nbsp;</td>
        <td class="party-side signature-title">BÊN BÁN</td>
      </tr>
      <tr>
        <td class="party-side signature-note">(Ký, ghi rõ họ tên, đóng dấu)</td>
        <td class="party-gap">&nbsp;</td>
        <td class="party-side signature-note">(Ký, ghi rõ họ tên, đóng dấu)</td>
      </tr>
    </table>
  </div>
</body>
</html>`;
}

export async function generatePdfFromHtml(html: string): Promise<Buffer> {
  const launchOptions: Parameters<typeof puppeteer.launch>[0] = {
    headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage', '--disable-gpu'],
    timeout: 30000,
  };

  if (process.env.PUPPETEER_EXECUTABLE_PATH) {
    launchOptions.executablePath = process.env.PUPPETEER_EXECUTABLE_PATH;
  }

  const browser = await puppeteer.launch(launchOptions);

  try {
    const page = await browser.newPage();
    await page.setContent(html, { waitUntil: 'networkidle0' });

    const pdfBuffer = await page.pdf({
      format: 'A4',
      printBackground: true,
      landscape: false,
      scale: 0.72,
      margin: {
        top: '12mm',
        right: '7mm',
        bottom: '12mm',
        left: '7mm',
      },
    });

    return Buffer.from(pdfBuffer);
  } finally {
    await browser.close();
  }
}
