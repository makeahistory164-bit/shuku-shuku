import {
  DEFAULT_DAY_BOUNDARY_HOUR,
  MAX_DAY_BOUNDARY_HOUR,
  MIN_DAY_BOUNDARY_HOUR,
} from '@/constants/fire';

function pad2(value: number): string {
  return String(value).padStart(2, '0');
}

export function clampDayBoundaryHour(hour: number): number {
  if (!Number.isFinite(hour)) return DEFAULT_DAY_BOUNDARY_HOUR;
  return Math.min(MAX_DAY_BOUNDARY_HOUR, Math.max(MIN_DAY_BOUNDARY_HOUR, Math.trunc(hour)));
}

export function toLocalDateKey(date: Date): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

export function getBoundaryDateKey(
  date: Date = new Date(),
  boundaryHour: number = DEFAULT_DAY_BOUNDARY_HOUR
): string {
  const hour = clampDayBoundaryHour(boundaryHour);
  const shifted = new Date(date.getTime());
  shifted.setHours(shifted.getHours() - hour);
  return toLocalDateKey(shifted);
}
