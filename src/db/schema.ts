import type { SQLiteDatabase } from 'expo-sqlite';
import { DEFAULT_APP_STATE_VALUES, DEFAULT_SETTING_VALUES } from '@/constants/settings';

export const DATABASE_NAME = 'shuku_shuku.db';

const DATABASE_VERSION = 1;

export async function migrateDbIfNeeded(db: SQLiteDatabase): Promise<void> {
  const row = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
  let currentVersion = row?.user_version ?? 0;

  if (currentVersion === 0) {
    await db.execAsync(`
      PRAGMA journal_mode = 'wal';

      CREATE TABLE IF NOT EXISTS tasks (
        id TEXT PRIMARY KEY NOT NULL,
        title TEXT NOT NULL CHECK (length(title) >= 1 AND length(title) <= 60),
        weight INTEGER NOT NULL CHECK (weight IN (1, 2, 3)),
        status TEXT NOT NULL CHECK (status IN ('pending', 'done')),
        assigned_date TEXT NOT NULL,
        completed_at INTEGER,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL,
        sort_order INTEGER NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_tasks_assigned_date
        ON tasks(assigned_date, sort_order, created_at);

      CREATE INDEX IF NOT EXISTS idx_tasks_status_date
        ON tasks(status, assigned_date);

      CREATE TABLE IF NOT EXISTS daily_logs (
        date TEXT PRIMARY KEY NOT NULL,
        heat INTEGER NOT NULL CHECK (heat >= 0 AND heat <= 9),
        fire_state TEXT NOT NULL CHECK (fire_state IN ('ember', 'weak', 'normal', 'strong')),
        completed_count INTEGER NOT NULL CHECK (completed_count >= 0),
        focus_seconds INTEGER NOT NULL DEFAULT 0,
        relit INTEGER NOT NULL DEFAULT 0 CHECK (relit IN (0, 1)),
        created_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS settings (
        key TEXT PRIMARY KEY NOT NULL,
        value TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS app_state (
        key TEXT PRIMARY KEY NOT NULL,
        value TEXT NOT NULL
      );
    `);

    await db.execAsync('PRAGMA user_version = 1');
    currentVersion = 1;
  }

  if (currentVersion !== DATABASE_VERSION) {
    return;
  }

  await seedDefaultRows(db);
}

async function seedDefaultRows(db: SQLiteDatabase): Promise<void> {
  for (const [key, value] of Object.entries(DEFAULT_SETTING_VALUES)) {
    await db.runAsync('INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)', key, value);
  }

  for (const [key, value] of Object.entries(DEFAULT_APP_STATE_VALUES)) {
    await db.runAsync('INSERT OR IGNORE INTO app_state (key, value) VALUES (?, ?)', key, value);
  }
}
