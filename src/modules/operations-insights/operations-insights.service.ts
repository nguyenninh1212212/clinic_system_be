import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import dayjs from 'dayjs';
import { Between, Repository } from 'typeorm';
import { Appointment } from '../appointments/entities/appointment.entity';
import { AppointmentStatus, StockTransactionType } from 'src/core/enums/commom.enum';
import { DoctorShift } from '../doctors/entities/doctor-shift.entity';
import { Inventory } from '../inventory/entities/inventory.entity';
import { Medicine } from '../medicines/entities/medicine.entity';
import { StockTransaction } from '../stock_transactions/entities/stock_transaction.entity';

@Injectable()
export class OperationsInsightsService {
  constructor(
    @InjectRepository(Appointment) private readonly appointments: Repository<Appointment>,
    @InjectRepository(DoctorShift) private readonly shifts: Repository<DoctorShift>,
    @InjectRepository(Inventory) private readonly inventories: Repository<Inventory>,
    @InjectRepository(Medicine) private readonly medicines: Repository<Medicine>,
    @InjectRepository(StockTransaction) private readonly transactions: Repository<StockTransaction>,
  ) {}

  async getInsights() {
    const now = new Date();
    const historyFrom = dayjs(now).subtract(365, 'day').toDate();
    const forecastFrom = dayjs(now).add(1, 'day').format('YYYY-MM-DD');
    const forecastTo = dayjs(now).add(14, 'day').format('YYYY-MM-DD');
    const [weekdayCounts, hourCounts, shifts, medicines, inventoryRows, outflows, historicalCount] = await Promise.all([
      this.appointments.createQueryBuilder('a')
        .select("EXTRACT(DOW FROM a.appointment_date AT TIME ZONE 'Asia/Ho_Chi_Minh')::int", 'weekday')
        .addSelect('COUNT(*)', 'count')
        .where('a.appointment_date >= :from AND a.appointment_date < :to', { from: historyFrom, to: now })
        .andWhere('a.status NOT IN (:...excluded)', { excluded: [AppointmentStatus.CANCELLED, AppointmentStatus.NO_SHOW] })
        .groupBy('weekday').getRawMany<{ weekday: string; count: string }>(),
      this.appointments.createQueryBuilder('a')
        .select("EXTRACT(HOUR FROM a.appointment_date AT TIME ZONE 'Asia/Ho_Chi_Minh')::int", 'hour')
        .addSelect('COUNT(*)', 'count')
        .where('a.appointment_date >= :from AND a.appointment_date < :to', { from: historyFrom, to: now })
        .andWhere('a.status NOT IN (:...excluded)', { excluded: [AppointmentStatus.CANCELLED, AppointmentStatus.NO_SHOW] })
        .groupBy('hour').orderBy('COUNT(*)', 'DESC').getRawMany<{ hour: string; count: string }>(),
      this.shifts.createQueryBuilder('s').select('s.work_date', 'date').addSelect('COUNT(DISTINCT s.doctor_id)', 'doctors')
        .where('s.work_date BETWEEN :from AND :to', { from: forecastFrom, to: forecastTo })
        .groupBy('s.work_date').getRawMany<{ date: string; doctors: string }>(),
      this.medicines.find({ select: { id: true, name: true, unit: true, minStockLevel: true } }),
      this.inventories.find({ relations: { medicine: true }, select: { id: true, medicineId: true, quantity: true, reservedQuantity: true, expiryDate: true, medicine: { id: true, name: true } } }),
      this.transactions.createQueryBuilder('t').innerJoin('t.inventory', 'i')
        .select('i.medicine_id', 'medicineId').addSelect('SUM(t.quantity)', 'quantity')
        .where('t.transacted_at >= :from AND t.transacted_at < :to', { from: dayjs(now).subtract(90, 'day').toDate(), to: now })
        .andWhere('t.transaction_type = :type', { type: StockTransactionType.OUT })
        .groupBy('i.medicine_id').getRawMany<{ medicineId: string; quantity: string }>(),
      this.appointments.createQueryBuilder('a').where('a.appointment_date >= :from AND a.appointment_date < :to', { from: historyFrom, to: now })
        .andWhere('a.status NOT IN (:...excluded)', { excluded: [AppointmentStatus.CANCELLED, AppointmentStatus.NO_SHOW] }).getCount(),
    ]);

    const daysInHistory = Math.max(1, dayjs(now).diff(dayjs(historyFrom), 'day'));
    const weekdayAverages = new Map(weekdayCounts.map((row) => [Number(row.weekday), Number(row.count) / Math.max(1, Math.floor(daysInHistory / 7))]));
    const shiftMap = new Map(shifts.map((row) => [String(row.date).slice(0, 10), Number(row.doctors)]));
    const trafficForecast = Array.from({ length: 14 }, (_, index) => {
      const date = dayjs(now).add(index + 1, 'day');
      return {
        date: date.format('YYYY-MM-DD'),
        expectedAppointments: Math.round((weekdayAverages.get(date.day()) ?? 0) * 10) / 10,
        scheduledDoctors: shiftMap.get(date.format('YYYY-MM-DD')) ?? 0,
      };
    });
    const totalHourlyCount = hourCounts.reduce((sum, row) => sum + Number(row.count), 0);
    const peakHours = hourCounts.slice(0, 5).map((row) => ({
      hour: Number(row.hour),
      appointments: Number(row.count),
      sharePercent: totalHourlyCount ? Math.round(Number(row.count) * 1000 / totalHourlyCount) / 10 : 0,
    }));

    const outflowMap = new Map(outflows.map((row) => [row.medicineId, Number(row.quantity)]));
    const medicineStock = new Map<string, number>();
    const expiring = [] as { medicineName: string; batchId: string; expiryDate: string; usableQuantity: number }[];
    const soon = dayjs().add(30, 'day');
    for (const lot of inventoryRows) {
      const expiry = lot.expiryDate ? dayjs(lot.expiryDate) : null;
      const usable = expiry && expiry.isBefore(dayjs(), 'day') ? 0 : Math.max(0, Number(lot.quantity) - Number(lot.reservedQuantity));
      medicineStock.set(lot.medicineId, (medicineStock.get(lot.medicineId) ?? 0) + usable);
      if (expiry && !expiry.isBefore(dayjs(), 'day') && !expiry.isAfter(soon, 'day') && Number(lot.quantity) > 0) {
        expiring.push({ medicineName: lot.medicine?.name ?? 'Thuốc', batchId: lot.id, expiryDate: expiry.format('YYYY-MM-DD'), usableQuantity: usable });
      }
    }
    const inventoryForecast = medicines.map((medicine) => {
      const consumed90d = outflowMap.get(medicine.id) ?? 0;
      const dailyUse = consumed90d / 90;
      const available = medicineStock.get(medicine.id) ?? 0;
      const daysRemaining = dailyUse > 0 ? Math.floor(available / dailyUse) : null;
      const reorderPoint = Math.max(Number(medicine.minStockLevel ?? 0), Math.ceil(dailyUse * 14));
      const targetStock = Math.max(reorderPoint, Math.ceil(dailyUse * 30));
      const status = available <= reorderPoint ? 'REORDER' : daysRemaining !== null && daysRemaining <= 30 ? 'WATCH' : 'OK';
      return {
        medicineId: medicine.id,
        medicineName: medicine.name,
        unit: medicine.unit,
        availableQuantity: available,
        consumedLast90Days: consumed90d,
        averageDailyUse: Math.round(dailyUse * 100) / 100,
        daysRemaining,
        reorderPoint,
        suggestedOrderQuantity: status === 'REORDER' ? Math.max(0, targetStock - available) : 0,
        status,
      };
    }).sort((a, b) => (a.daysRemaining ?? Infinity) - (b.daysRemaining ?? Infinity));

    return {
      generatedAt: now.toISOString(),
      traffic: { historyDays: 365, historicalAppointments: historicalCount, forecast: trafficForecast, peakHours },
      inventory: { consumptionDays: 90, items: inventoryForecast, expiringWithin30Days: expiring.sort((a, b) => a.expiryDate.localeCompare(b.expiryDate)) },
      notes: [
        'Dự báo lượng khách dùng trung bình lịch hẹn theo thứ trong 365 ngày gần đây; đã loại lịch hủy và không đến.',
        'Số ca bác sĩ là dữ liệu đã phân công trong lịch ca, không tự đề xuất định biên điều dưỡng.',
        'Tồn kho khả dụng loại trừ lô hết hạn và số lượng đã giữ chỗ; tiêu thụ chỉ tính giao dịch xuất kho trong 90 ngày.',
        'Gợi ý nhập hàng là ước tính tham khảo dựa trên mức tồn tối thiểu và tốc độ xuất kho; cần quản lý duyệt.',
      ],
    };
  }
}
