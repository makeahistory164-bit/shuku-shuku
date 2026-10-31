import { db } from '@/db/client';
import { calculateFireState, clampHeat } from '@/lib/fire';
import { nowMs } from '@/lib/id';
import type { DailyLog, FireState } from '@/types/models';

interface DailyLogRow {
  date: string;
  heat: number;
  fire_state: FireState;
  completed_count: number;
  focus_seconds: number;
  relit: number;
  created_at: number;
}

export interface DailyLogDeltaResult {
  previousHeat: number;
  nextHeat: number;
  previousFireState: FireState;
  nextFireState: FireState;
  relit: boolean;
}

function toDailyLog(row: DailyLogRow): DailyLog {
  return {
    date: row.date,
    heat: row.heat,
    fireState: row.fire_state,
    completedCount: row.completed_count,
    focusSeconds: row.focus_seconds,
    relit: row.relit === 1,
    createdAt: row.created_at,
  };
}

export async function getDailyLog(date: string): Promise<DailyLog | null> {
  const row = await db.getFirstAsync<DailyLogRow>('SELECT * FROM daily_logs WHERE date = ?', date);
  return row ? toDailyLog(row) : null;
}

export async function ensureDailyLog(date: string): Promise<DailyLog> {
  const existing = await getDailyLog(date);
  if (existing) return existing;

  const timestamp = nowMs();
  await db.runAsync(
    `INSERT INTO daily_logs
      (date, heat, fire_state, completed_count, focus_seconds, relit, created_at)
     VALUES (?, 0, 'ember', 0, 0, 0, ?)`,
    date,
    timestamp
  );

  return {
    date,
    heat: 0,
    fireState: 'ember',
    completedCount: 0,
    focusSeconds: 0,
    relit: false,
    createdAt: timestamp,
  };
}

export async function applyDailyLogDelta(
  date: string,
  heatDelta: number,
  completedCountDelta: number
): Promise<DailyLogDeltaResult> {
  const log = await ensureDailyLog(date);
  const nextHeat = clampHeat(log.heat + heatDelta);
  const nextFireState = calculateFireState(nextHeat);
  const relit = log.relit || (log.heat === 0 && heatDelta > 0);
  const nextCompletedCount = Math.max(0, log.completedCount + completedCountDelta);

  await db.runAsync(
    `UPDATE daily_logs
     SET heat = ?, fire_state = ?, completed_count = ?, relit = ?
     WHERE date = ?`,
    nextHeat,
    nextFireState,
    nextCompletedCount,
    relit ? 1 : 0,
    date
  );

  return {
    previousHeat: log.heat,
    nextHeat,
    previousFireState: log.fireState,
    nextFireState,
    relit,
  };
}
