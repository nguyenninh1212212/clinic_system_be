import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Between, FindOptionsWhere, Repository } from 'typeorm';
import { Prescription } from './entities/prescription.entity';
import { CreatePrescriptionDto, QueryPrescriptionDto, UpdatePrescriptionDto } from './dto/create-prescription.dto';
import { PrescriptionItemsService } from '../prescription_items/prescription_items.service';
import { NotificationGatewayService } from '../../gateway/notifications/notifications.service';
import { PharmacyPrescriptionStatus } from 'src/core/enums/commom.enum';
import { ChartQueryDto } from 'src/core/dto/chart-query.dto';
import { fillDailyChart, resolveChartDateRange } from 'src/core/utils/chart.utils';

@Injectable()
export class PrescriptionsService {
  constructor(
    @InjectRepository(Prescription)
    private readonly prescriptionRepo: Repository<Prescription>,
    private readonly prescriptionItemServ: PrescriptionItemsService,
    private readonly notificationGateway: NotificationGatewayService,
  ) { }

  async findAll(query: QueryPrescriptionDto) {
    const { limit, page, issuedAt, pharmacyStatus, examinationId, validUntil, patientId } = query
    const pageNumber = Number(page);
    const limitNumber = Number(limit);
    const startOfDay = new Date(`${issuedAt}T00:00:00`);
    const endOfDay = new Date(`${issuedAt}T23:59:59.999`);
    const where: FindOptionsWhere<Prescription> = {
      ...(pharmacyStatus ? { pharmacyStatus } : {}),
      ...(examinationId ? { examinationId } : {}),
      ...(patientId ? {
        examination: {
          appointment: { patientId:patientId }
        }
      } : {}),
      ...(issuedAt
        ? {
          issuedAt: Between(startOfDay, endOfDay),
        }
        : {}),
      ...(validUntil
        ? {
          validUntil: Between(new Date(`${validUntil}T00:00:00`), new Date(`${validUntil}T23:59:59.999`)),
        }
        : {}),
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

        examination: {
          doctorId: true,
          diagnosis: true,
          icd10Code: true,
          examinedAt: true,
          appointment: {
            id:true,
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
        "DATE(prescription.issued_at AT TIME ZONE 'Asia/Ho_Chi_Minh') >= CAST(:dateFrom AS date)",
        { dateFrom },
      )
      .andWhere(
        "DATE(prescription.issued_at AT TIME ZONE 'Asia/Ho_Chi_Minh') <= CAST(:dateTo AS date)",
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
          "TO_CHAR(DATE(prescription.issued_at AT TIME ZONE 'Asia/Ho_Chi_Minh'), 'YYYY-MM-DD')",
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
      byPharmacyStatus: Object.values(PharmacyPrescriptionStatus).map((status) => ({
        status,
        count: statusMap.get(status) ?? 0,
      })),
      byDate: fillDailyChart(dateFrom, dateTo, dailyMap),
    };
  }

  async create(dto: CreatePrescriptionDto) {
    const saved = await this.prescriptionRepo.save(
      this.prescriptionRepo.create({
        ...dto,
        issuedAt: dto.issuedAt ? new Date(dto.issuedAt) : new Date(),
        validUntil: dto.validUntil ? new Date(dto.validUntil) : undefined,
      }),
    );
    const prescription = await this.findById(saved.id);
    await this.notificationGateway.sendToRoom('pharmacy', 'prescription.created', {
      action: 'CREATED',
      prescription,
      message: 'Bác sĩ vừa tạo đơn thuốc mới',
    });
    return prescription;
  }

  async findItem(id: string) {
    const data = await this.prescriptionItemServ.findByPrescriptionId(id);
    return data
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
      throw new NotFoundException(
        `Không tìm thấy đơn thuốc ID: ${id}`,
      );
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
    const existing = await this.prescriptionRepo.findOne({ where: { id } });
    if (!existing) throw new NotFoundException(`Không tìm thấy đơn thuốc ID: ${id}`);
    await this.prescriptionRepo.update(id, dto as any);
    return this.findById(id);
  }

  async remove(id: string) {
    const existing = await this.prescriptionRepo.findOne({ where: { id } });
    if (!existing) throw new NotFoundException(`Không tìm thấy đơn thuốc ID: ${id}`);
    await this.prescriptionRepo.delete(id);
  }
}
