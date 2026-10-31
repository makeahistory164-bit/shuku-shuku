import { DEFAULT_SETTING_VALUES, type SettingKey } from '@/constants/settings';
import { db } from '@/db/client';

export async function getSettingValue(key: SettingKey): Promise<string> {
  const row = await db.getFirstAsync<{ value: string }>('SELECT value FROM settings WHERE key = ?', key);
  if (row) return row.value;

  const fallback = DEFAULT_SETTING_VALUES[key];
  await db.runAsync('INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)', key, fallback);
  return fallback;
}

export async function setSettingValue(key: SettingKey, value: string): Promise<void> {
  await db.runAsync(
    `INSERT INTO settings (key, value)
     VALUES (?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
    key,
    value
  );
}

export async function getNumberSetting(key: SettingKey): Promise<number> {
  const value = await getSettingValue(key);
  const parsed = Number(value);
  if (Number.isFinite(parsed)) return parsed;
  return Number(DEFAULT_SETTING_VALUES[key]);
}

export async function getBooleanSetting(key: SettingKey): Promise<boolean> {
  const value = await getSettingValue(key);
  return value === 'true' || value === '1';
}
