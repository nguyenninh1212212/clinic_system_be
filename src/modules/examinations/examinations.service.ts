import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import {
  Between,
  FindOptionsWhere,
  ILike,
  IsNull,
  Not,
  Repository,
} from 'typeorm';
import { Examination } from './entities/examination.entity';
import {
  CreateExaminationDto,
  QueryExaminationDto,
  UpdateExaminationDto,
} from './dto/create-examination.dto';
import { ChartQueryDto } from 'src/core/dto/chart-query.dto';
import {
  fillDailyChart,
  resolveChartDateRange,
} from 'src/core/utils/chart.utils';

@Injectable()
export class ExaminationsService {
  constructor(
    @InjectRepository(Examination)
    private readonly examinationRepo: Repository<Examination>,
  ) {}

  async findAll(query: QueryExaminationDto) {
    const {
      doctorId,
      appointmentId,
      icd10Code,
      diagnosis,
      dateFrom,
      dateTo,
      limit = 10,
      page = 1,
      isExist,
    } = query;
    const pageNumber = Number(page);
    const limitNumber = Number(limit);
    const where: FindOptionsWhere<Examination> = {
      ...(query.patientId
        ? { appointment: { patientId: query.patientId } }
        : {}),
      ...(doctorId ? { doctorId } : {}),
      ...(appointmentId ? { appointmentId } : {}),
      ...(icd10Code ? { icd10Code: ILike(`%${icd10Code}%`) } : {}),
      ...(diagnosis ? { diagnosis: ILike(`%${diagnosis}%`) } : {}),
      ...(dateFrom || dateTo
        ? {
            examinedAt: Between(
              dateFrom ? new Date(dateFrom) : new Date(0),
              dateTo
                ? new Date(`${dateTo}T23:59:59.999`)
                : new Date('9999-12-31'),
            ),
          }
        : {}),
      ...(isExist !== undefined
        ? {
            prescription: {
              examinationId: isExist == 'true' ? Not(IsNull()) : IsNull(),
            },
          }
        : {}),
    };
    const [data, total] = await this.examinationRepo.findAndCount({
      where,
      relations: {
        appointment: {
          patient: true,
        },
        doctor: {
          user: true,
        },
        prescription: true,
      },

      select: {
        id: true,
        appointmentId: true,
        icd10Code: true,
        followUpDate: true,
        examinedAt: true,
        appointment: {
          id: true,
          appointmentDate: true,
          patient: {
            id: true,
            fullName: true,
            dateOfBirth: true,
            gender: true,
            phone: true,
          },
        },

        doctor: {
          id: true,
          user: {
            id: true,
            fullName: true,
          },
        },

        prescription: {
          id: true,
        },
      },

      order: {
        examinedAt: 'DESC',
      },

      ...(page && { skip: (pageNumber - 1) * limitNumber }),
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
    const baseQuery = this.examinationRepo
      .createQueryBuilder('examination')
      .where(
        "DATE(examination.examined_at AT TIME ZONE 'Asia/Ho_Chi_Minh') >= CAST(:dateFrom AS date)",
        { dateFrom },
      )
      .andWhere(
        "DATE(examination.examined_at AT TIME ZONE 'Asia/Ho_Chi_Minh') <= CAST(:dateTo AS date)",
        { dateTo },
      );
    const [dailyCounts, doctorCounts, total] = await Promise.all([
      baseQuery
        .clone()
        .select(
          "TO_CHAR(DATE(examination.examined_at AT TIME ZONE 'Asia/Ho_Chi_Minh'), 'YYYY-MM-DD')",
          'date',
        )
        .addSelect('COUNT(*)', 'count')
        .groupBy('date')
        .orderBy('date', 'ASC')
        .getRawMany<{ date: string; count: string }>(),
      baseQuery
        .clone()
        .leftJoin('examination.doctor', 'doctor')
        .leftJoin('doctor.user', 'user')
        .select('examination.doctor_id', 'doctorId')
        .addSelect('user.full_name', 'doctorName')
        .addSelect('COUNT(*)', 'count')
        .groupBy('examination.doctor_id')
        .addGroupBy('user.full_name')
        .orderBy('COUNT(*)', 'DESC')
        .getRawMany<{ doctorId: string; doctorName: string; count: string }>(),
      baseQuery.clone().getCount(),
    ]);
    const dailyMap = new Map(
      dailyCounts.map(({ date, count }) => [date, Number(count)]),
    );

    return {
      period: { dateFrom, dateTo },
      total,
      byDate: fillDailyChart(dateFrom, dateTo, dailyMap),
      byDoctor: doctorCounts.map(({ doctorId, doctorName, count }) => ({
        doctorId,
        doctorName,
        count: Number(count),
      })),
    };
  }

  async findById(id: string) {
    const exam = await this.examinationRepo.findOne({
      where: { id },

      relations: {
        appointment: {
          patient: true,
        },
        doctor: {
          user: true,
        },
        prescription: {
          items: true,
        },
      },

      select: {
        id: true,
        appointmentId: true,
        doctorId: true,
        diagnosis: true,
        clinicalNotes: true,
        icd10Code: true,
        followUpDate: true,
        examinedAt: true,

        appointment: {
          id: true,
          appointmentDate: true,
          status: true,
          notes: true,
          queueNumber: true,

          patient: {
            id: true,
            fullName: true,
            dateOfBirth: true,
            gender: true,
            phone: true,
            address: true,
          },
        },

        doctor: {
          id: true,
          licenseNumber: true,
          degree: true,
          yearsOfExperience: true,

          user: {
            id: true,
            fullName: true,
            avatar: true,
          },
        },

        prescription: {
          id: true,
          notes: true,
          issuedAt: true,
          validUntil: true,
          pharmacyStatus: true,
          items: true,
        },
      },
    });

    if (!exam) {
      throw new NotFoundException(`Không tìm thấy phiếu khám ID: ${id}`);
    }

    return exam;
  }

  async findByAppointmentId(appointmentId: string) {
    return this.examinationRepo.findOne({
      where: { appointmentId },
      relations: {
        appointment: { patient: true },
        doctor: { user: true },
        prescription: true,
      },
    });
  }

  async create(dto: CreateExaminationDto) {
    const existing = await this.examinationRepo.findOne({
      where: { appointmentId: dto.appointmentId },
    });
    if (existing) throw new ConflictException('Cuộc hẹn này đã có phiếu khám');
    const saved = await this.examinationRepo.save(
      this.examinationRepo.create({
        ...dto,
        examinedAt: dto.examinedAt ? new Date(dto.examinedAt) : new Date(),
      }),
    );
    return this.findById(saved.id);
  }

  async update(id: string, dto: UpdateExaminationDto) {
    const existing = await this.examinationRepo.findOne({ where: { id } });
    if (!existing)
      throw new NotFoundException(`Không tìm thấy phiếu khám ID: ${id}`);
    await this.examinationRepo.update(id, dto);
    return this.findById(id);
  }

  async remove(id: string) {
    const existing = await this.examinationRepo.findOne({ where: { id } });
    if (!existing)
      throw new NotFoundException(`Không tìm thấy phiếu khám ID: ${id}`);
    await this.examinationRepo.delete(id);
  }
}
