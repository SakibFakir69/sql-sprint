/**
 * App-data schema (§4) — versioned migrations, mirrors Driver Prep's pattern.
 * This is the app's OWN database (progress, SRS, streaks, unlocks); the
 * per-question judge tables live in throwaway :memory: databases instead.
 */
import type { SQLiteDatabase } from 'expo-sqlite';

export const SCHEMA_VERSION = 1;

export async function migrateDbIfNeeded(db: SQLiteDatabase): Promise<void> {
  const row = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
  const current = row?.user_version ?? 0;
  if (current >= SCHEMA_VERSION) return;

  if (current < 1) {
    await db.execAsync(`
    PRAGMA journal_mode = WAL;

    -- Which bundled pack versions have been registered (reseed detection).
    CREATE TABLE IF NOT EXISTS packs (
      id TEXT PRIMARY KEY,
      version INTEGER NOT NULL,
      seeded_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS attempts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      question_id TEXT NOT NULL,
      pack_id TEXT NOT NULL,
      submitted_sql TEXT NOT NULL,
      passed INTEGER NOT NULL,
      attempted_at INTEGER NOT NULL,
      hint_level_used INTEGER NOT NULL DEFAULT 0
    );
    CREATE INDEX IF NOT EXISTS idx_attempts_question ON attempts (question_id);
    CREATE INDEX IF NOT EXISTS idx_attempts_pack_time ON attempts (pack_id, attempted_at);

    -- SM-2 review scheduling (§10).
    CREATE TABLE IF NOT EXISTS srs_state (
      question_id TEXT PRIMARY KEY,
      pack_id TEXT NOT NULL,
      ease_factor REAL NOT NULL DEFAULT 2.5,
      interval_days INTEGER NOT NULL DEFAULT 1,
      due_at INTEGER NOT NULL,
      repetitions INTEGER NOT NULL DEFAULT 0
    );
    CREATE INDEX IF NOT EXISTS idx_srs_due ON srs_state (due_at);

    -- One row per local day the user completed at least one question.
    CREATE TABLE IF NOT EXISTS streaks (
      date TEXT PRIMARY KEY,          -- YYYY-MM-DD (local)
      completed INTEGER NOT NULL DEFAULT 1
    );

    -- Rewarded-ad temporary pack unlocks (§8). Absent row = not unlocked.
    CREATE TABLE IF NOT EXISTS unlocks (
      pack_id TEXT PRIMARY KEY,
      unlocked_until INTEGER NOT NULL  -- epoch ms
    );

    CREATE TABLE IF NOT EXISTS bookmarks (
      question_id TEXT PRIMARY KEY,
      bookmarked_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );
  `);
  }

  await db.execAsync(`PRAGMA user_version = ${SCHEMA_VERSION}`);
}

export async function getSetting(db: SQLiteDatabase, key: string): Promise<string | null> {
  const row = await db.getFirstAsync<{ value: string }>(
    'SELECT value FROM settings WHERE key = ?',
    key
  );
  return row?.value ?? null;
}

export async function setSetting(db: SQLiteDatabase, key: string, value: string): Promise<void> {
  await db.runAsync(
    `INSERT INTO settings (key, value) VALUES (?, ?)
     ON CONFLICT (key) DO UPDATE SET value = excluded.value`,
    key,
    value
  );
}
