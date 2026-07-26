/**
 * Progress data access: attempts, streaks, bookmarks, temp unlocks.
 * All timestamps epoch ms; streak dates are local-timezone YYYY-MM-DD.
 */
import type { SQLiteDatabase } from 'expo-sqlite';

export interface AttemptRecord {
  questionId: string;
  packId: string;
  submittedSql: string;
  passed: boolean;
  attemptedAt: number;
  hintLevelUsed: number;
}

export async function recordAttempt(db: SQLiteDatabase, a: AttemptRecord): Promise<void> {
  await db.runAsync(
    `INSERT INTO attempts (question_id, pack_id, submitted_sql, passed, attempted_at, hint_level_used)
     VALUES (?, ?, ?, ?, ?, ?)`,
    a.questionId,
    a.packId,
    a.submittedSql,
    a.passed ? 1 : 0,
    a.attemptedAt,
    a.hintLevelUsed
  );
}

export interface QuestionStats {
  attempted: number;
  passed: number;
  /** Whether the FIRST attempt on this question passed (SRS quality signal). */
  passedFirstTry: boolean;
}

export async function getQuestionStats(
  db: SQLiteDatabase,
  questionId: string
): Promise<QuestionStats> {
  const row = await db.getFirstAsync<{ attempted: number; passed: number; first_passed: number }>(
    `SELECT COUNT(*) AS attempted,
            SUM(passed) AS passed,
            (SELECT passed FROM attempts WHERE question_id = ? ORDER BY attempted_at ASC LIMIT 1) AS first_passed
     FROM attempts WHERE question_id = ?`,
    questionId,
    questionId
  );
  return {
    attempted: row?.attempted ?? 0,
    passed: row?.passed ?? 0,
    passedFirstTry: row?.first_passed === 1,
  };
}

/** Set of question ids passed at least once, for pack progress bars. */
export async function getPassedQuestionIds(db: SQLiteDatabase, packId: string): Promise<Set<string>> {
  const rows = await db.getAllAsync<{ question_id: string }>(
    'SELECT DISTINCT question_id FROM attempts WHERE pack_id = ? AND passed = 1',
    packId
  );
  return new Set(rows.map((r) => r.question_id));
}

/**
 * Per-tag accuracy across all attempts (weak-area detection, §6.7).
 * Tags aren't stored in the DB — callers join attempts against pack data.
 */
export async function getAttemptOutcomes(
  db: SQLiteDatabase
): Promise<{ questionId: string; passed: boolean }[]> {
  const rows = await db.getAllAsync<{ question_id: string; passed: number }>(
    'SELECT question_id, passed FROM attempts'
  );
  return rows.map((r) => ({ questionId: r.question_id, passed: r.passed === 1 }));
}

// ---- Streaks ----

/** Local-timezone YYYY-MM-DD. */
export function localDateKey(ms: number): string {
  const d = new Date(ms);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export async function markTodayCompleted(db: SQLiteDatabase, nowMs: number): Promise<void> {
  await db.runAsync(
    'INSERT INTO streaks (date, completed) VALUES (?, 1) ON CONFLICT (date) DO NOTHING',
    localDateKey(nowMs)
  );
}

/** Consecutive completed days ending today or yesterday (yesterday keeps a live streak). */
export async function getCurrentStreak(db: SQLiteDatabase, nowMs: number): Promise<number> {
  const rows = await db.getAllAsync<{ date: string }>(
    'SELECT date FROM streaks WHERE completed = 1 ORDER BY date DESC LIMIT 366'
  );
  const done = new Set(rows.map((r) => r.date));
  const today = localDateKey(nowMs);
  const dayMs = 86_400_000;
  // Streak anchors on today if practiced, else on yesterday (not yet broken).
  let anchor = nowMs;
  if (!done.has(today)) {
    if (!done.has(localDateKey(nowMs - dayMs))) return 0;
    anchor = nowMs - dayMs;
  }
  let streak = 0;
  while (done.has(localDateKey(anchor - streak * dayMs))) streak++;
  return streak;
}

export async function hasPracticedToday(db: SQLiteDatabase, nowMs: number): Promise<boolean> {
  const row = await db.getFirstAsync<{ n: number }>(
    'SELECT COUNT(*) AS n FROM streaks WHERE date = ? AND completed = 1',
    localDateKey(nowMs)
  );
  return (row?.n ?? 0) > 0;
}

// ---- Streak freeze (§8) ----

/**
 * Streak length that a freeze would restore: yesterday was missed but the
 * day before ended a run. 0 = nothing to freeze (streak alive or long gone).
 */
export async function getFreezableStreak(db: SQLiteDatabase, nowMs: number): Promise<number> {
  const dayMs = 86_400_000;
  const rows = await db.getAllAsync<{ date: string }>(
    'SELECT date FROM streaks WHERE completed = 1 ORDER BY date DESC LIMIT 366'
  );
  const done = new Set(rows.map((r) => r.date));
  if (done.has(localDateKey(nowMs - dayMs))) return 0; // yesterday done — nothing broke
  const anchor = nowMs - 2 * dayMs;
  if (!done.has(localDateKey(anchor))) return 0; // no run to restore
  let streak = 0;
  while (done.has(localDateKey(anchor - streak * dayMs))) streak++;
  return streak;
}

/** Fill in yesterday so the streak survives. Caller enforces §8 gating. */
export async function applyStreakFreeze(db: SQLiteDatabase, nowMs: number): Promise<void> {
  await db.runAsync(
    'INSERT INTO streaks (date, completed) VALUES (?, 1) ON CONFLICT (date) DO NOTHING',
    localDateKey(nowMs - 86_400_000)
  );
}

// ---- Bookmarks ----

export async function toggleBookmark(
  db: SQLiteDatabase,
  questionId: string,
  nowMs: number
): Promise<boolean> {
  const existing = await db.getFirstAsync<{ question_id: string }>(
    'SELECT question_id FROM bookmarks WHERE question_id = ?',
    questionId
  );
  if (existing) {
    await db.runAsync('DELETE FROM bookmarks WHERE question_id = ?', questionId);
    return false;
  }
  await db.runAsync(
    'INSERT INTO bookmarks (question_id, bookmarked_at) VALUES (?, ?)',
    questionId,
    nowMs
  );
  return true;
}

export async function getBookmarkedIds(db: SQLiteDatabase): Promise<string[]> {
  const rows = await db.getAllAsync<{ question_id: string }>(
    'SELECT question_id FROM bookmarks ORDER BY bookmarked_at DESC'
  );
  return rows.map((r) => r.question_id);
}

export async function isBookmarked(db: SQLiteDatabase, questionId: string): Promise<boolean> {
  const row = await db.getFirstAsync<{ question_id: string }>(
    'SELECT question_id FROM bookmarks WHERE question_id = ?',
    questionId
  );
  return !!row;
}

// ---- Temp unlocks (rewarded ads, §8) ----

export async function grantTempUnlock(
  db: SQLiteDatabase,
  packId: string,
  untilMs: number
): Promise<void> {
  await db.runAsync(
    `INSERT INTO unlocks (pack_id, unlocked_until) VALUES (?, ?)
     ON CONFLICT (pack_id) DO UPDATE SET unlocked_until = excluded.unlocked_until`,
    packId,
    untilMs
  );
}

export async function getTempUnlockUntil(
  db: SQLiteDatabase,
  packId: string
): Promise<number | null> {
  const row = await db.getFirstAsync<{ unlocked_until: number }>(
    'SELECT unlocked_until FROM unlocks WHERE pack_id = ?',
    packId
  );
  return row?.unlocked_until ?? null;
}

/** Any pack temp-unlocked right now? (Enforces the 1-pack-per-24h rewarded rule.) */
export async function getActiveTempUnlock(
  db: SQLiteDatabase,
  nowMs: number
): Promise<string | null> {
  const row = await db.getFirstAsync<{ pack_id: string }>(
    'SELECT pack_id FROM unlocks WHERE unlocked_until > ? LIMIT 1',
    nowMs
  );
  return row?.pack_id ?? null;
}

// ---- Danger zone ----

export async function resetAllProgress(db: SQLiteDatabase): Promise<void> {
  await db.execAsync(`
    DELETE FROM attempts;
    DELETE FROM srs_state;
    DELETE FROM streaks;
    DELETE FROM bookmarks;
  `);
}
