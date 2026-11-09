import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Between, ILike, Repository } from 'typeorm';
import { TriageResult } from './entities/triage_result.entity';
import {
  CreateTriageResultDto,
  TriageQueryDto,
  UpdateTriageResultDto,
} from './dto/create-triage_result.dto';
import { TriageLevel } from 'src/core/enums/commom.enum';
import { ChartQueryDto } from 'src/core/dto/chart-query.dto';
import {
  fillDailyChart,
  resolveChartDateRange,
} from 'src/core/utils/chart.utils';

@Injectable()
export class TriageResultsService {
  constructor(
    @InjectRepository(TriageResult)
    private readonly triageRepo: Repository<TriageResult>,
  ) {}

  async getChartData(query: ChartQueryDto) {
    const { dateFrom, dateTo } = resolveChartDateRange(query);
    const baseQuery = this.triageRepo
      .createQueryBuilder('triage')
      .where(
        "DATE(triage.triaged_at AT TIME ZONE 'Asia/Ho_Chi_Minh') >= CAST(:dateFrom AS date)",
        { dateFrom },
      )
      .andWhere(
        "DATE(triage.triaged_at AT TIME ZONE 'Asia/Ho_Chi_Minh') <= CAST(:dateTo AS date)",
        { dateTo },
      );
    const [levelCounts, dailyCounts, total] = await Promise.all([
      baseQuery
        .clone()
        .select('triage.triage_level', 'level')
        .addSelect('COUNT(*)', 'count')
        .groupBy('triage.triage_level')
        .getRawMany<{ level: TriageLevel; count: string }>(),
      baseQuery
        .clone()
        .select(
          "TO_CHAR(DATE(triage.triaged_at AT TIME ZONE 'Asia/Ho_Chi_Minh'), 'YYYY-MM-DD')",
          'date',
        )
        .addSelect('COUNT(*)', 'count')
        .groupBy('date')
        .orderBy('date', 'ASC')
        .getRawMany<{ date: string; count: string }>(),
      baseQuery.clone().getCount(),
    ]);
    const levelMap = new Map(
      levelCounts.map(({ level, count }) => [level, Number(count)]),
    );
    const dailyMap = new Map(
      dailyCounts.map(({ date, count }) => [date, Number(count)]),
    );

    return {
      period: { dateFrom, dateTo },
      total,
      byTriageLevel: Object.values(TriageLevel).map((level) => ({
        level,
        count: levelMap.get(level) ?? 0,
      })),
      byDate: fillDailyChart(dateFrom, dateTo, dailyMap),
    };
  }

  async findAll(query: TriageQueryDto = new TriageQueryDto()) {
    const {
      page = 1,
      limit = 10,
      appointmentId,
      triageLevel,
      chiefComplaint,
      dateFrom,
      dateTo,
    } = query;
    const [data, total] = await this.triageRepo.findAndCount({
      where: {
        ...(appointmentId && { appointmentId }),
        ...(triageLevel && { triageLevel }),
        ...(chiefComplaint && { chiefComplaint: ILike(`%${chiefComplaint}%`) }),
        ...(dateFrom || dateTo
          ? {
              triagedAt: Between(
                dateFrom ? new Date(dateFrom) : new Date(0),
                dateTo
                  ? new Date(`${dateTo}T23:59:59.999`)
                  : new Date('9999-12-31'),
              ),
            }
          : {}),
      },
      select: {
        id: true,
        appointmentId: true,
        bloodPressure: true,
        heartRate: true,
        temperature: true,
        weight: true,
        height: true,
        spo2: true,
        chiefComplaint: true,
        triageLevel: true,
        notes: true,
        triagedAt: true,
        appointment: {
          id: true,
          patient: { id: true, patientCode: true, fullName: true },
        },
      },
      relations: { appointment: { patient: true } },
      order: { triagedAt: 'DESC' },
      skip: (+page - 1) * +limit,
      take: +limit,
    });

    return {
      data,
      pagination: {
        page: +page,
        limit: +limit,
        total,
        totalPages: Math.ceil(total / +limit),
      },
    };
  }

  async findById(id: number) {
    const triage = await this.triageRepo.findOne({
      where: { id },
      relations: { appointment: { patient: true } },
    });
    if (!triage)
      throw new NotFoundException(`Không tìm thấy kết quả phân loại ID: ${id}`);
    return triage;
  }

  async findByAppointmentId(appointmentId: string) {
    return this.triageRepo.findOne({
      where: { appointmentId },
      relations: { appointment: { patient: true } },
    });
  }

  async create(dto: CreateTriageResultDto) {
    const existing = await this.triageRepo.findOne({
      where: { appointmentId: dto.appointmentId },
    });
    if (existing) {
      await this.triageRepo.update(existing.id, {
        ...dto,
        triagedAt: new Date(),
      });
      return this.triageRepo.findOne({
        where: { appointmentId: dto.appointmentId },
      });
    }
    await this.triageRepo.save(
      this.triageRepo.create({ ...dto, triagedAt: new Date() }),
    );
    return this.triageRepo.findOne({
      where: { appointmentId: dto.appointmentId },
    });
  }

  async update(id: number, dto: UpdateTriageResultDto) {
    const existing = await this.triageRepo.findOne({ where: { id } });
    if (!existing)
      throw new NotFoundException(`Không tìm thấy kết quả phân loại ID: ${id}`);
    await this.triageRepo.update(id, dto);
    return this.findById(id);
  }

  async remove(id: number) {
    const existing = await this.triageRepo.findOne({ where: { id } });
    if (!existing)
      throw new NotFoundException(`Không tìm thấy kết quả phân loại ID: ${id}`);
    await this.triageRepo.delete(id);
  }
}
