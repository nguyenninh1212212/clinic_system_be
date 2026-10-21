const VN_TZ = 'Asia/Ho_Chi_Minh';
const WORK_START_MIN = 8 * 60 + 30; // 08:30
const LUNCH_START_MIN = 12 * 60; // 12:00
const LUNCH_END_MIN = 13 * 60; // 13:00
const DAY_MS = 24 * 60 * 60 * 1000;

function getVnDateAndMinutes(date: Date): { dateKey: string; minutes: number } {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: VN_TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(date);

  const get = (type: string) =>
    parts.find((p) => p.type === type)?.value ?? '0';
  const hour = Number(get('hour') === '24' ? '0' : get('hour'));
  const minute = Number(get('minute'));

  return {
    dateKey: `${get('year')}-${get('month')}-${get('day')}`,
    minutes: hour * 60 + minute,
  };
}

function vnMidnightUtcMs(dateKey: string): number {
  return Date.parse(`${dateKey}T00:00:00+07:00`);
}

function effectiveStartAt(startAt: Date): Date {
  const { dateKey, minutes } = getVnDateAndMinutes(startAt);
  if (minutes >= WORK_START_MIN) {
    return startAt;
  }
  return new Date(vnMidnightUtcMs(dateKey) + WORK_START_MIN * 60 * 1000);
}

function getLunchOverlapMs(startAt: Date, endAt: Date): number {
  const startMs = startAt.getTime();
  const endMs = endAt.getTime();
  if (endMs <= startMs) return 0;

  const startKey = getVnDateAndMinutes(startAt).dateKey;
  const endKey = getVnDateAndMinutes(new Date(endMs - 1)).dateKey;

  let total = 0;
  let cursor = vnMidnightUtcMs(startKey);
  const last = vnMidnightUtcMs(endKey);

  while (cursor <= last) {
    const lunchStart = cursor + LUNCH_START_MIN * 60 * 1000;
    const lunchEnd = cursor + LUNCH_END_MIN * 60 * 1000;
    const overlapStart = Math.max(startMs, lunchStart);
    const overlapEnd = Math.min(endMs, lunchEnd);
    if (overlapEnd > overlapStart) {
      total += overlapEnd - overlapStart;
    }
    cursor += DAY_MS;
  }

  return total;
}

export function computeWorkHours(startAt: Date, endAt: Date): number {
  const effectiveStart = effectiveStartAt(startAt);
  const diffMs = endAt.getTime() - effectiveStart.getTime();
  if (diffMs <= 0) {
    return 0;
  }

  const rawHours = diffMs / (1000 * 60 * 60);
  const lunchHours =
    getLunchOverlapMs(effectiveStart, endAt) / (1000 * 60 * 60);
  const hours = Math.max(0, rawHours - lunchHours);
  return Math.round(hours * 100) / 100;
}
