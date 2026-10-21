export function resolveWorkerHourlyRate(worker: {
  defaultHourlyRate?: number | string | null;
}): number {
  const raw = worker.defaultHourlyRate;
  if (raw == null || raw === '') {
    return 0;
  }
  const rate = Number(raw);
  return Number.isFinite(rate) ? rate : 0;
}

export function resolveWorkerIdentityNumber(worker: {
  identityNumber?: string | null;
}): string | undefined {
  return worker.identityNumber ?? undefined;
}
