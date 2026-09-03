import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Repository } from 'typeorm';
import { CreateWorkScheduleEntryDto, UpdateWorkScheduleEntryDto } from './dto/work-schedule.dto';
import { buildWorkScheduleExcel, buildWorkScheduleFileName, WorkScheduleExportPayload } from './timesheet-excel.helper';
import { computeWorkHours } from '../utils/work-hours.util';
import { resolveWorkerHourlyRate } from '../utils/worker.util';

export interface WorkScheduleWorkerLike {
  id: number;
  fullName: string;
  permanentAddress?: string | null;
  identityNumber?: string | null;
  phone?: string | null;
  defaultHourlyRate?: number | string | null;
  isActive?: boolean;
}

export interface WorkScheduleEntryLike {
  id: number;
  workerId: number;
  startAt: Date;
  endAt: Date;
  workDescription?: string | null;
  note?: string | null;
  worker?: WorkScheduleWorkerLike;
}

export async function getActiveWorkers<T extends WorkScheduleWorkerLike>(
  workerRepository: Repository<T>,
): Promise<T[]> {
  return workerRepository.find({
    where: { isActive: true } as object,
    order: { fullName: 'ASC' } as object,
  });
}

export async function deactivateWorker<T extends WorkScheduleWorkerLike>(
  workerRepository: Repository<T>,
  id: number,
): Promise<{ id: number }> {
  const worker = await workerRepository.findOne({ where: { id } as object });
  if (!worker) {
    throw new NotFoundException('Không tìm thấy nhân sự');
  }
  worker.isActive = false;
  await workerRepository.save(worker);
  return { id };
}

export async function getWorkScheduleCalendar<TEntry extends WorkScheduleEntryLike>(
  entryRepository: Repository<TEntry>,
  startDate: string,
  endDate: string,
) {
  const start = new Date(startDate);
  const end = new Date(endDate);
  end.setHours(23, 59, 59, 999);

  const entries = await entryRepository
    .createQueryBuilder('entry')
    .leftJoinAndSelect('entry.worker', 'worker')
    .where('entry.isActive = true')
    .andWhere('entry.startAt <= :end', { end })
    .andWhere('entry.endAt >= :start', { start })
    .orderBy('entry.startAt', 'ASC')
    .getMany();

  const resourcesMap = new Map<number, { id: string; title: string }>();

  const events = entries.map((entry) => {
    const hours = computeWorkHours(entry.startAt, entry.endAt);
    const rate = resolveWorkerHourlyRate(entry.worker ?? {});
    if (!resourcesMap.has(entry.workerId)) {
      resourcesMap.set(entry.workerId, {
        id: String(entry.workerId),
        title: entry.worker?.fullName ?? 'N/A',
      });
    }
    return {
      id: String(entry.id),
      resourceId: String(entry.workerId),
      title: entry.workDescription || 'Ca làm việc',
      start: entry.startAt,
      end: entry.endAt,
      extendedProps: {
        entryId: entry.id,
        workerId: entry.workerId,
        workDescription: entry.workDescription,
        hourlyRate: rate,
        workHours: hours,
        totalAmount: Math.round(hours * rate),
        note: entry.note,
        workerName: entry.worker?.fullName,
      },
    };
  });

  const resources = Array.from(resourcesMap.values()).sort((a, b) => a.title.localeCompare(b.title, 'vi'));

  return { resources, events };
}

export async function createWorkScheduleEntry<
  TWorker extends WorkScheduleWorkerLike,
  TEntry extends WorkScheduleEntryLike,
>(
  workerRepository: Repository<TWorker>,
  entryRepository: Repository<TEntry>,
  dto: CreateWorkScheduleEntryDto,
): Promise<TEntry> {
  const startAt = new Date(dto.startAt);
  const endAt = new Date(dto.endAt);
  if (endAt <= startAt) {
    throw new BadRequestException('Thời gian kết thúc phải sau thời gian bắt đầu');
  }

  const worker = await workerRepository.findOne({
    where: { id: dto.workerId, isActive: true } as object,
  });
  if (!worker) {
    throw new NotFoundException('Không tìm thấy nhân sự');
  }

  const entry = entryRepository.create({
    workerId: dto.workerId,
    startAt,
    endAt,
    workDescription: dto.workDescription,
    note: dto.note,
  } as TEntry);
  return entryRepository.save(entry);
}

export async function updateWorkScheduleEntry<
  TWorker extends WorkScheduleWorkerLike,
  TEntry extends WorkScheduleEntryLike,
>(
  workerRepository: Repository<TWorker>,
  entryRepository: Repository<TEntry>,
  id: number,
  dto: UpdateWorkScheduleEntryDto,
): Promise<TEntry> {
  const entry = await entryRepository.findOne({ where: { id } as object });
  if (!entry) {
    throw new NotFoundException('Không tìm thấy ca làm việc');
  }

  if (dto.workerId !== undefined) {
    const worker = await workerRepository.findOne({
      where: { id: dto.workerId, isActive: true } as object,
    });
    if (!worker) {
      throw new NotFoundException('Không tìm thấy nhân sự');
    }
    entry.workerId = dto.workerId;
  }

  if (dto.startAt) {
    entry.startAt = new Date(dto.startAt);
  }
  if (dto.endAt) {
    entry.endAt = new Date(dto.endAt);
  }
  if (entry.endAt <= entry.startAt) {
    throw new BadRequestException('Thời gian kết thúc phải sau thời gian bắt đầu');
  }

  if (dto.workDescription !== undefined) {
    entry.workDescription = dto.workDescription;
  }
  if (dto.note !== undefined) {
    entry.note = dto.note;
  }

  return entryRepository.save(entry);
}

export async function deleteWorkScheduleEntry<TEntry extends WorkScheduleEntryLike>(
  entryRepository: Repository<TEntry>,
  id: number,
): Promise<{ id: number }> {
  const entry = await entryRepository.findOne({ where: { id } as object });
  if (!entry) {
    throw new NotFoundException('Không tìm thấy ca làm việc');
  }
  await entryRepository.remove(entry);
  return { id };
}

export async function getWorkScheduleExportData<
  TWorker extends WorkScheduleWorkerLike,
  TEntry extends WorkScheduleEntryLike,
>(
  workerRepository: Repository<TWorker>,
  entryRepository: Repository<TEntry>,
  workerId: number,
  startDate: string,
  endDate: string,
  mapWorker: (worker: TWorker) => WorkScheduleExportPayload['worker'],
): Promise<WorkScheduleExportPayload> {
  const worker = await workerRepository.findOne({
    where: { id: workerId, isActive: true } as object,
  });
  if (!worker) {
    throw new NotFoundException('Không tìm thấy nhân sự');
  }

  const start = new Date(startDate);
  const end = new Date(endDate);
  end.setHours(23, 59, 59, 999);

  const entries = await entryRepository
    .createQueryBuilder('entry')
    .where('entry.workerId = :workerId', { workerId })
    .andWhere('entry.isActive = true')
    .andWhere('entry.startAt <= :end', { end })
    .andWhere('entry.endAt >= :start', { start })
    .orderBy('entry.startAt', 'ASC')
    .getMany();

  const rate = resolveWorkerHourlyRate(worker);

  const rows = entries.map((entry, index) => {
    const hours = computeWorkHours(entry.startAt, entry.endAt);
    return {
      index: index + 1,
      date: entry.startAt,
      startTime: entry.startAt,
      endTime: entry.endAt,
      workHours: hours,
      workDescription: entry.workDescription ?? undefined,
      hourlyRate: rate,
      totalAmount: Math.round(hours * rate),
      note: entry.note ?? undefined,
    };
  });

  const totalPayment = rows.reduce((sum, row) => sum + row.totalAmount, 0);

  return {
    worker: mapWorker(worker),
    period: { startDate, endDate },
    rows,
    totalPayment,
  };
}

export async function exportWorkScheduleTimesheetExcel(
  data: WorkScheduleExportPayload,
): Promise<{ buffer: Buffer; fileName: string }> {
  if (!data.rows.length) {
    throw new BadRequestException('Không có dữ liệu trong khoảng thời gian đã chọn');
  }

  const buffer = await buildWorkScheduleExcel(data);
  const fileName = buildWorkScheduleFileName(data.worker.fullName, data.period.startDate);
  return { buffer, fileName };
}
