/**
 * SM-2 spaced repetition (§10), state persisted in srs_state (§4).
 * Correct on first try → interval grows with ease progression;
 * incorrect → repetitions reset to 0, interval back to 1 day.
 */
import type { SQLiteDatabase } from 'expo-sqlite';

export interface SrsState {
  questionId: string;
  packId: string;
  easeFactor: number;
  intervalDays: number;
  dueAt: number;
  repetitions: number;
}

const DAY_MS = 86_400_000;
const MIN_EASE = 1.3;

/**
 * Pure SM-2 step. `quality` maps app outcomes onto the 0-5 SM-2 scale:
 * fail → 2, passed-with-hints → 3, clean first-try pass → 5.
 */
export function sm2Step(
  prev: Pick<SrsState, 'easeFactor' | 'intervalDays' | 'repetitions'>,
  quality: number,
  nowMs: number
): Pick<SrsState, 'easeFactor' | 'intervalDays' | 'repetitions' | 'dueAt'> {
  const q = Math.max(0, Math.min(5, quality));
  const ease = Math.max(MIN_EASE, prev.easeFactor + (0.1 - (5 - q) * (0.08 + (5 - q) * 0.02)));
  if (q < 3) {
    return { easeFactor: ease, intervalDays: 1, repetitions: 0, dueAt: nowMs + DAY_MS };
  }
  const repetitions = prev.repetitions + 1;
  const intervalDays =
    repetitions === 1 ? 1 : repetitions === 2 ? 6 : Math.round(prev.intervalDays * ease);
  return { easeFactor: ease, intervalDays, repetitions, dueAt: nowMs + intervalDays * DAY_MS };
}

export function outcomeQuality(passed: boolean, hintLevelUsed: number, firstTry: boolean): number {
  if (!passed) return 2;
  if (firstTry && hintLevelUsed === 0) return 5;
  return hintLevelUsed > 0 ? 3 : 4;
}

export async function updateSrs(
  db: SQLiteDatabase,
  params: { questionId: string; packId: string; quality: number; nowMs: number }
): Promise<void> {
  const { questionId, packId, quality, nowMs } = params;
  const prev = await db.getFirstAsync<{
    ease_factor: number;
    interval_days: number;
    repetitions: number;
  }>('SELECT ease_factor, interval_days, repetitions FROM srs_state WHERE question_id = ?', questionId);
  const next = sm2Step(
    {
      easeFactor: prev?.ease_factor ?? 2.5,
      intervalDays: prev?.interval_days ?? 1,
      repetitions: prev?.repetitions ?? 0,
    },
    quality,
    nowMs
  );
  await db.runAsync(
    `INSERT INTO srs_state (question_id, pack_id, ease_factor, interval_days, due_at, repetitions)
     VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT (question_id) DO UPDATE SET
       ease_factor = excluded.ease_factor,
       interval_days = excluded.interval_days,
       due_at = excluded.due_at,
       repetitions = excluded.repetitions`,
    questionId,
    packId,
    next.easeFactor,
    next.intervalDays,
    next.dueAt,
    next.repetitions
  );
}

/**
 * Due questions, most overdue first, restricted to the given packs — the
 * caller passes only accessible packs so cross-pack review stays Pro-gated
 * (§8) without this module knowing about entitlements.
 */
export async function getDueQuestions(
  db: SQLiteDatabase,
  packIds: string[],
  nowMs: number,
  limit = 50
): Promise<{ questionId: string; packId: string; dueAt: number }[]> {
  if (packIds.length === 0) return [];
  const placeholders = packIds.map(() => '?').join(', ');
  const rows = await db.getAllAsync<{ question_id: string; pack_id: string; due_at: number }>(
    `SELECT question_id, pack_id, due_at FROM srs_state
     WHERE due_at <= ? AND pack_id IN (${placeholders})
     ORDER BY due_at ASC LIMIT ?`,
    nowMs,
    ...packIds,
    limit
  );
  return rows.map((r) => ({ questionId: r.question_id, packId: r.pack_id, dueAt: r.due_at }));
}

export async function getDueCount(
  db: SQLiteDatabase,
  packIds: string[],
  nowMs: number
): Promise<number> {
  if (packIds.length === 0) return 0;
  const placeholders = packIds.map(() => '?').join(', ');
  const row = await db.getFirstAsync<{ n: number }>(
    `SELECT COUNT(*) AS n FROM srs_state WHERE due_at <= ? AND pack_id IN (${placeholders})`,
    nowMs,
    ...packIds
  );
  return row?.n ?? 0;
}
