import { BadRequestException } from '@nestjs/common';
import dayjs from 'dayjs';
import { ChartQueryDto } from '../dto/chart-query.dto';

export function resolveChartDateRange(query: ChartQueryDto) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Ho_Chi_Minh',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());
  const get = (type: string) =>
    parts.find((part) => part.type === type)?.value ?? '';
  const today = `${get('year')}-${get('month')}-${get('day')}`;
  const dateFrom = query.dateFrom ?? `${today.slice(0, 7)}-01`;
  const dateTo = query.dateTo ?? today;

  if (dateFrom > dateTo) {
    throw new BadRequestException('dateFrom phải nhỏ hơn hoặc bằng dateTo');
  }

  return { dateFrom, dateTo };
}

export function fillDailyChart(
  dateFrom: string,
  dateTo: string,
  values: Map<string, number>,
) {
  const result: Array<{ date: string; count: number }> = [];
  let cursor = dayjs(dateFrom);
  while (cursor.format('YYYY-MM-DD') <= dateTo) {
    const date = cursor.format('YYYY-MM-DD');
    result.push({ date, count: values.get(date) ?? 0 });
    cursor = cursor.add(1, 'day');
  }
  return result;
}
