import { DEFAULT_APP_STATE_VALUES } from '@/constants/settings';
import { db } from '@/db/client';

export type AppStateKey = keyof typeof DEFAULT_APP_STATE_VALUES;

export async function getAppStateValue(key: AppStateKey): Promise<string> {
  const row = await db.getFirstAsync<{ value: string }>('SELECT value FROM app_state WHERE key = ?', key);
  if (row) return row.value;

  const fallback = DEFAULT_APP_STATE_VALUES[key];
  await db.runAsync('INSERT OR IGNORE INTO app_state (key, value) VALUES (?, ?)', key, fallback);
  return fallback;
}

export async function setAppStateValue(key: AppStateKey, value: string): Promise<void> {
  await db.runAsync(
    `INSERT INTO app_state (key, value)
     VALUES (?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
    key,
    value
  );
}
