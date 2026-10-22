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
import { Between, FindOptionsWhere, Not, Repository } from 'typeorm';
import { Prescription } from './entities/prescription.entity';
import {
  CreatePrescriptionDto,
  QueryPrescriptionDto,
  UpdatePrescriptionDto,
} from './dto/create-prescription.dto';
import { PrescriptionItemsService } from '../prescription_items/prescription_items.service';
import { NotificationGatewayService } from '../../gateway/notifications/notifications.service';
import { PharmacyPrescriptionStatus } from 'src/core/enums/commom.enum';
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
      !(await this.access.allowed(actor, 'PRESCRIPTION', 'READ'))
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
          },
        },
      },
    });

    if (!prescription) {
      throw new NotFoundException(`Không tìm thấy đơn thuốc ID: ${id}`);
    }

    return prescription;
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
