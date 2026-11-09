import { AccountType } from 'src/core/identity/account-type';
import { Doctor } from '../doctors/entities/doctor.entity';
import { Examination } from '../examinations/entities/examination.entity';
import { Invoice } from '../invoices/entities/invoice.entity';
import { PrescriptionItem } from '../prescription_items/entities/prescription_item.entity';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Workbook } from 'exceljs';
import { Between, FindOptionsWhere, Not, Repository } from 'typeorm';
import { Prescription } from './entities/prescription.entity';
import {
  CreatePrescriptionDto,
  QueryPrescriptionDto,
  UpdatePrescriptionDto,
} from './dto/create-prescription.dto';
import { PrescriptionItemsService } from '../prescription_items/prescription_items.service';
import { NotificationGatewayService } from '../../gateway/notifications/notifications.service';
import {
  PharmacyPrescriptionStatus,
  ResourceType,
} from 'src/core/enums/commom.enum';
import { ChartQueryDto } from 'src/core/dto/chart-query.dto';
import { enqueue } from '../commerce/commerce-workflow/commerce-workflow-outbox.util';
import {
  InvoiceStatus,
  PrescriptionStatus,
} from '../../core/enums/commom.enum';
import type { CommerceActor } from '../commerce/commerce-access/commerce-actor.interface';
import {
  fillDailyChart,
  resolveChartDateRange,
} from 'src/core/utils/chart.utils';
import { CommerceAccessService } from '../commerce/commerce-access/commerce-access.service';

@Injectable()
export class PrescriptionsService {
  constructor(
    @InjectRepository(Prescription)
    private readonly prescriptionRepo: Repository<Prescription>,
    private readonly prescriptionItemServ: PrescriptionItemsService,
    private readonly notificationGateway: NotificationGatewayService,
    private readonly access: CommerceAccessService,
  ) {}

  async findAll(query: QueryPrescriptionDto, actor: CommerceActor) {
    const {
      limit,
      page,
      issuedAt,
      pharmacyStatus,
      examinationId,
      validUntil,
      patientId,
    } = query;
    const pageNumber = Number(page);
    const limitNumber = Number(limit);
    const startOfDay = new Date(`${issuedAt}T00:00:00`);
    const endOfDay = new Date(`${issuedAt}T23:59:59.999`);
    const where: FindOptionsWhere<Prescription> = {
      ...(query.status ? { status: query.status } : {}),
      ...(pharmacyStatus ? { pharmacyStatus } : {}),
      ...(examinationId ? { examinationId } : {}),
      ...(patientId
        ? {
            examination: {
              appointment: { patientId: patientId },
            },
          }
        : {}),
      ...(issuedAt
        ? {
            issuedAt: Between(startOfDay, endOfDay),
          }
        : {}),
      ...(validUntil
        ? {
            validUntil: Between(
              new Date(`${validUntil}T00:00:00`),
              new Date(`${validUntil}T23:59:59.999`),
            ),
          }
        : {}),
    };
    if (actor.accountType === AccountType.PATIENT) {
      if (!patientId) throw new BadRequestException('Cần patientId');
      await this.access.patient(actor, patientId);
    }
    if (
      actor.accountType === AccountType.STAFF &&
      !(await this.access.allowed(actor, ResourceType.PHARMACY, 'READ'))
    ) {
      const doctor = await this.prescriptionRepo.manager
        .getRepository(Doctor)
        .findOne({ where: { userId: actor.id }, select: { id: true } });
      if (doctor)
        where.examination = {
          ...(where.examination as object),
          doctorId: doctor.id,
        };
    }
    const [data, total] = await this.prescriptionRepo.findAndCount({
      where,
      relations: {
        examination: {
          appointment: {
            patient: true,
          },
        },
        items: {
          medicine: true,
        },
      },

      select: {
        id: true,
        examinationId: true,
        notes: true,
        issuedAt: true,
        validUntil: true,
        pharmacyStatus: true,
        status: true,

        examination: {
          doctorId: true,
          diagnosis: true,
          icd10Code: true,
          examinedAt: true,
          appointment: {
            id: true,
            patient: {
              id: true,
              fullName: true,
              dateOfBirth: true,
              gender: true,
              phone: true,
            },
          },
        },

        items: {
          id: true,
          medicineId: true,
          quantity: true,
          dosage: true,
          frequency: true,
          duration: true,
          note: true,
          medicine: {
            id: true,
            name: true,
            genericName: true,
            unit: true,
            category: true,
            sellingPrice: true,
          },
        },
      },

      order: {
        issuedAt: 'DESC',
      },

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

  async getChartData(query: ChartQueryDto) {
    const { dateFrom, dateTo } = resolveChartDateRange(query);
    const baseQuery = this.prescriptionRepo
      .createQueryBuilder('prescription')
      .where(
        "DATE(prescription.issuedAt AT TIME ZONE 'Asia/Ho_Chi_Minh') >= CAST(:dateFrom AS date)",
        { dateFrom },
      )
      .andWhere(
        "DATE(prescription.issuedAt AT TIME ZONE 'Asia/Ho_Chi_Minh') <= CAST(:dateTo AS date)",
        { dateTo },
      );
    const [statusCounts, dailyCounts, totalRaw] = await Promise.all([
      baseQuery
        .clone()
        .select('prescription.pharmacy_status', 'status')
        .addSelect('COUNT(*)', 'count')
        .groupBy('prescription.pharmacy_status')
        .getRawMany<{ status: PharmacyPrescriptionStatus; count: string }>(),
      baseQuery
        .clone()
        .select(
          "TO_CHAR(DATE(prescription.issuedAt AT TIME ZONE 'Asia/Ho_Chi_Minh'), 'YYYY-MM-DD')",
          'date',
        )
        .addSelect('COUNT(*)', 'count')
        .groupBy('date')
        .orderBy('date', 'ASC')
        .getRawMany<{ date: string; count: string }>(),
      baseQuery.clone().getCount(),
    ]);
    const statusMap = new Map(
      statusCounts.map(({ status, count }) => [status, Number(count)]),
    );
    const dailyMap = new Map(
      dailyCounts.map(({ date, count }) => [date, Number(count)]),
    );

    return {
      period: { dateFrom, dateTo },
      total: totalRaw,
      byPharmacyStatus: Object.values(PharmacyPrescriptionStatus).map(
        (status) => ({
          status,
          count: statusMap.get(status) ?? 0,
        }),
      ),
      byDate: fillDailyChart(dateFrom, dateTo, dailyMap),
    };
  }

  async create(dto: CreatePrescriptionDto) {
    if (dto.pharmacyStatus || dto.issuedAt)
      throw new BadRequestException('Dùng lệnh issue để phát hành đơn');
    return this.prescriptionRepo.manager.transaction(async (manager) => {
      const repository = manager.getRepository(Prescription);
      return repository.save(
        repository.create({
          examinationId: dto.examinationId,
          notes: dto.notes,
          validUntil: dto.validUntil ? new Date(dto.validUntil) : undefined,
          status: PrescriptionStatus.DRAFT,
          items: dto.items?.map((item) => ({ ...item })),
        }),
      );
    });
  }

  async issue(id: string) {
    await this.prescriptionRepo.manager.transaction(async (manager) => {
      const prescription = await manager
        .getRepository(Prescription)
        .findOne({ where: { id }, lock: { mode: 'pessimistic_write' } });
      if (!prescription)
        throw new NotFoundException('Không tìm thấy đơn thuốc');
      if (prescription.status === PrescriptionStatus.ISSUED) return;
      if (prescription.issuedAt)
        throw new ConflictException(
          'Đơn thuốc cũ cần đối soát trước khi mở luồng mua mới',
        );
      if (prescription.status !== PrescriptionStatus.DRAFT)
        throw new ConflictException('Không thể phát hành đơn đã hủy');
      const items = await manager
        .getRepository(PrescriptionItem)
        .countBy({ prescriptionId: id });
      if (!items) throw new BadRequestException('Đơn thuốc chưa có thuốc');
      const examination = await manager.getRepository(Examination).findOne({
        where: { id: prescription.examinationId },
        relations: { appointment: true },
        select: { id: true, appointment: { id: true, patientId: true } },
      });
      if (!examination?.appointment)
        throw new NotFoundException('Không tìm thấy lịch hẹn');
      await manager.getRepository(Prescription).update(id, {
        status: PrescriptionStatus.ISSUED,
        issuedAt: new Date(),
      });
      await enqueue(manager, 'PRESCRIPTION.ISSUED', id, {
        prescriptionId: id,
        patientId: examination.appointment.patientId,
      });
    });
    return this.findById(id);
  }

  async findItem(id: string) {
    const data = await this.prescriptionItemServ.findByPrescriptionId(id);
    return data;
  }

  async findById(id: string) {
    const prescription = await this.prescriptionRepo.findOne({
      where: { id },

      relations: {
        examination: {
          doctor: {
            user: true,
          },
          appointment: {
            patient: true,
          },
        },
        items: {
          medicine: true,
        },
      },

      select: {
        id: true,
        examinationId: true,
        notes: true,
        issuedAt: true,
        createdAt: true,
        validUntil: true,
        pharmacyStatus: true,
        status: true,

        examination: {
          doctorId: true,
          diagnosis: true,
          icd10Code: true,
          examinedAt: true,
          followUpDate: true,
          doctor: {
            licenseNumber: true,
            user: { fullName: true },
          },

          appointment: {
            id: true,
            patient: {
              id: true,
              fullName: true,
              dateOfBirth: true,
              gender: true,
              phone: true,
              address: true,
              identityNumber: true,
            },
          },
        },

        items: {
          id: true,
          medicineId: true,
          quantity: true,
          dosage: true,
          frequency: true,
          duration: true,
          note: true,

          medicine: {
            id: true,
            name: true,
            genericName: true,
            unit: true,
          },
        },
      },
    });

    if (!prescription) {
      throw new NotFoundException(`Không tìm thấy đơn thuốc ID: ${id}`);
    }

    return prescription;
  }

  async exportToExcel(id: string): Promise<Buffer> {
    const prescription = await this.findById(id);
    return this.renderPrescriptionTemplate(prescription);
  }

  private async renderPrescriptionTemplate(
    prescription: Prescription,
  ): Promise<Buffer> {
    const patient = prescription.examination?.appointment?.patient;
    const examination = prescription.examination;
    const doctor = examination?.doctor;
    const workbook = new Workbook();
    workbook.creator = 'Medi Clinic';
    const sheet = workbook.addWorksheet('Đơn thuốc', {
      pageSetup: {
        orientation: 'portrait',
        paperSize: 9,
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
    });
    sheet.columns = [{ width: 6 }, { width: 35 }, { width: 16 }, { width: 48 }];
    const navy = 'FF0F3557';
    const blue = 'FF0789CF';
    const muted = 'FF60758A';
    const line = { style: 'thin' as const, color: { argb: 'FFD5DEE8' } };
    const thinBottom = { bottom: line };
    const validDate = (value: unknown): Date | null => {
      if (!(value instanceof Date) && typeof value !== 'string') return null;
      if (typeof value === 'string' && !value.trim()) return null;
      const parsed = new Date(value);
      return Number.isFinite(parsed.getTime()) ? parsed : null;
    };
    const prescriptionDate =
      validDate(prescription.issuedAt) ?? validDate(prescription.createdAt);
    const date = prescriptionDate
      ? new Intl.DateTimeFormat('vi-VN', {
          timeZone: 'Asia/Ho_Chi_Minh',
        }).format(prescriptionDate)
      : '—';
    const birthDate = validDate(patient?.dateOfBirth);
    const age = birthDate
      ? new Date().getFullYear() - birthDate.getFullYear()
      : '—';
    const text = (
      cell: string,
      value: string,
      options: { bold?: boolean; size?: number; color?: string } = {},
    ) => {
      const target = sheet.getCell(cell);
      target.value = value;
      target.font = {
        name: 'Arial',
        size: options.size ?? 9,
        bold: options.bold,
        color: { argb: options.color ?? navy },
      };
      return target;
    };

    sheet.mergeCells('A1:A3');
    const logo = sheet.getCell('A1');
    logo.value = '+';
    logo.font = {
      name: 'Arial',
      size: 26,
      bold: true,
      color: { argb: 'FFFFFFFF' },
    };
    logo.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: blue } };
    logo.alignment = { horizontal: 'center', vertical: 'middle' };
    sheet.mergeCells('B1:C1');
    text('B1', 'PHÒNG KHÁM ĐA KHOA QUỐC TẾ MEDI CLINIC', {
      bold: true,
      size: 13,
    }).font = {
      name: 'Times New Roman',
      size: 13,
      bold: true,
      color: { argb: navy },
    };
    sheet.mergeCells('B2:C2');
    text(
      'B2',
      'Địa chỉ: ........................................................................',
      { color: muted },
    );
    sheet.mergeCells('B3:C3');
    text(
      'B3',
      'Hotline cấp cứu: ............... · Giấy phép hoạt động: ...............',
      { color: muted },
    );
    text('D1', `Mã đơn: #${prescription.id}`, { color: navy }).alignment = {
      horizontal: 'right',
    };
    text('D2', `Ngày: ${date}`, { color: navy }).alignment = {
      horizontal: 'right',
    };
    sheet.mergeCells('A4:D4');
    sheet.getCell('A4').border = thinBottom;

    sheet.mergeCells('A6:D6');
    text('A6', 'ĐƠN THUỐC', { bold: true, size: 16 }).font = {
      name: 'Times New Roman',
      size: 16,
      bold: true,
      color: { argb: navy },
    };
    sheet.getCell('A6').alignment = { horizontal: 'center' };
    sheet.mergeCells('A7:D7');
    text('A7', '(Dùng cho bệnh nhân điều trị ngoại trú)', { color: muted });
    sheet.getCell('A7').alignment = { horizontal: 'center' };

    for (let row = 9; row <= 12; row += 1) {
      for (let col = 1; col <= 4; col += 1) {
        sheet.getRow(row).getCell(col).fill = {
          type: 'pattern',
          pattern: 'solid',
          fgColor: { argb: 'FFF5F8FC' },
        };
      }
    }
    text('A9', 'Họ và tên:', { color: muted });
    text('B9', 'Giới tính / Tuổi:', { color: muted });
    text('C9', 'Điện thoại:', { color: muted });
    text('D9', 'Số CCCD/BHYT:', { color: muted });
    text('A10', patient?.fullName ?? '—', { bold: true, size: 10 });
    text('B10', `${patient?.gender ?? '—'} · ${age} tuổi`, {
      bold: true,
      size: 10,
    });
    text('C10', patient?.phone ?? '—', { bold: true, size: 10 });
    text('D10', patient?.identityNumber ?? '—', { bold: true, size: 10 });
    sheet.mergeCells('A11:D11');
    text('A11', `Địa chỉ:  ${patient?.address ?? '—'}`, { color: muted });
    sheet.mergeCells('A12:D12');
    text(
      'A12',
      `Chẩn đoán:  ${examination?.diagnosis ?? '—'}${examination?.icd10Code ? ` (Mã ICD-10: ${examination.icd10Code})` : ''}`,
      { bold: true },
    );
    sheet.getCell('A12').border = thinBottom;

    const header = sheet.getRow(15);
    header.values = [
      'STT',
      'Tên thuốc / Biệt dược & Hàm lượng',
      'Số lượng',
      'Hướng dẫn sử dụng & Liều dùng',
    ];
    header.height = 24;
    header.eachCell((cell) => {
      cell.font = { name: 'Arial', size: 9, bold: true, color: { argb: navy } };
      cell.border = thinBottom;
      cell.alignment = {
        horizontal: 'left',
        vertical: 'middle',
        wrapText: true,
      };
    });

    let rowNumber = 16;
    prescription.items.forEach((item: PrescriptionItem, index: number) => {
      const row = sheet.getRow(rowNumber++);
      row.values = [
        index + 1,
        item.medicine?.name ?? '—',
        `${item.quantity} ${item.medicine?.unit ?? ''}`.trim(),
        [item.dosage, item.frequency, item.duration, item.note]
          .filter(Boolean)
          .join(' · '),
      ];
      row.height = 46;
      row.eachCell((cell, column) => {
        cell.font = {
          name: 'Arial',
          size: 9,
          color: { argb: navy },
          bold: column === 2 || column === 3,
        };
        cell.border = thinBottom;
        cell.alignment = {
          vertical: 'top',
          wrapText: true,
          horizontal: column === 1 || column === 3 ? 'center' : 'left',
        };
      });
      if (item.medicine?.genericName) {
        row.getCell(2).value = {
          richText: [
            {
              text: item.medicine.name,
              font: {
                name: 'Arial',
                size: 10,
                bold: true,
                color: { argb: navy },
              },
            },
            {
              text: `\nHoạt chất: ${item.medicine.genericName}`,
              font: { name: 'Arial', size: 8, color: { argb: muted } },
            },
          ],
        };
      }
    });

    const signatureRow = Math.max(rowNumber + 4, 28);
    sheet.mergeCells(`A${signatureRow}:B${signatureRow}`);
    sheet.mergeCells(`C${signatureRow}:D${signatureRow}`);
    text(`A${signatureRow}`, 'Bệnh nhân / Người nhà', {
      color: muted,
    }).alignment = { horizontal: 'center' };
    text(`C${signatureRow}`, `Ngày ${date}\nBác sĩ khám bệnh`, {
      color: muted,
    }).alignment = { horizontal: 'center', wrapText: true };
    sheet.mergeCells(`A${signatureRow + 1}:B${signatureRow + 1}`);
    sheet.mergeCells(`C${signatureRow + 1}:D${signatureRow + 1}`);
    text(`A${signatureRow + 1}`, '(Ký và ghi rõ họ tên)', {
      color: muted,
    }).alignment = { horizontal: 'center' };
    text(`C${signatureRow + 1}`, '(Ký và ghi rõ họ tên)', {
      color: muted,
    }).alignment = { horizontal: 'center' };
    sheet.mergeCells(`C${signatureRow + 6}:D${signatureRow + 6}`);
    text(`C${signatureRow + 6}`, doctor?.user?.fullName ?? '—', {
      bold: true,
    }).alignment = { horizontal: 'center' };
    sheet.mergeCells(`C${signatureRow + 7}:D${signatureRow + 7}`);
    text(`C${signatureRow + 7}`, `CCHN: ${doctor?.licenseNumber ?? '—'}`, {
      color: muted,
      size: 8,
    }).alignment = { horizontal: 'center' };

    return Buffer.from(await workbook.xlsx.writeBuffer());
  }

  async findByExaminationId(examinationId: string) {
    return this.prescriptionRepo.findOne({
      where: { examinationId },
      relations: {
        examination: { appointment: { patient: true } },
        items: { medicine: true },
      },
    });
  }

  async update(id: string, dto: UpdatePrescriptionDto) {
    if (dto.pharmacyStatus || dto.issuedAt || dto.examinationId)
      throw new BadRequestException(
        'Không được thay đổi trạng thái cấp phát hoặc phiếu khám',
      );
    await this.prescriptionRepo.manager.transaction(async (manager) => {
      const existing = await manager
        .getRepository(Prescription)
        .findOne({ where: { id }, lock: { mode: 'pessimistic_write' } });
      if (!existing) throw new NotFoundException('Không tìm thấy đơn thuốc');
      if (existing.status !== PrescriptionStatus.DRAFT)
        throw new ConflictException('Chỉ sửa đơn nháp');
      await manager.getRepository(Prescription).update(id, {
        ...(dto.notes !== undefined ? { notes: dto.notes } : {}),
        ...(dto.validUntil !== undefined
          ? { validUntil: new Date(dto.validUntil) }
          : {}),
      });
    });
    return this.findById(id);
  }

  async remove(id: string) {
    await this.prescriptionRepo.manager.transaction(async (manager) => {
      const existing = await manager
        .getRepository(Prescription)
        .findOne({ where: { id }, lock: { mode: 'pessimistic_write' } });
      if (!existing) throw new NotFoundException('Không tìm thấy đơn thuốc');
      const invoice = await manager
        .getRepository(Invoice)
        .existsBy({ prescriptionId: id, status: Not(InvoiceStatus.CANCELLED) });
      if (invoice)
        throw new ConflictException(
          'Cần xử lý hóa đơn trước khi hủy đơn thuốc',
        );
      await manager
        .getRepository(Prescription)
        .update(id, { status: PrescriptionStatus.CANCELLED });
    });
    return { id, status: PrescriptionStatus.CANCELLED };
  }
}
