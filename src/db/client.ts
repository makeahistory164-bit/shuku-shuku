import * as SQLite from 'expo-sqlite';
import { DATABASE_NAME, migrateDbIfNeeded } from '@/db/schema';

export const db = SQLite.openDatabaseSync(DATABASE_NAME);

let readyPromise: Promise<void> | null = null;

export function ensureDbReady(): Promise<void> {
  if (!readyPromise) {
    readyPromise = migrateDbIfNeeded(db);
  }
  return readyPromise;
}
