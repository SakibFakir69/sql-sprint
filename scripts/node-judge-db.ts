/**
 * node:sqlite adapter implementing the judge's `JudgeDb` interface.
 * Used by the validation pipeline and judge tests — behaviorally equivalent
 * to the expo-sqlite engine (both are stock SQLite).
 *
 * Uses setReturnArrays so duplicate/aliased result columns are preserved
 * exactly as SQLite emits them (object mode silently collapses duplicates).
 */
import { DatabaseSync } from 'node:sqlite';
import type { JudgeDb } from '../src/lib/judge';

export function openNodeScratchDb(): JudgeDb {
  const db = new DatabaseSync(':memory:');
  return {
    async exec(sql: string): Promise<void> {
      db.exec(sql);
    },
    async query(sql: string): Promise<{ columns: string[]; rows: unknown[][] }> {
      const stmt = db.prepare(sql);
      stmt.setReturnArrays(true);
      const rows = stmt.all() as unknown as unknown[][];
      const columns = stmt.columns().map((c) => c.name);
      return { columns, rows: rows.map((r) => [...r]) };
    },
    async close(): Promise<void> {
      db.close();
    },
  };
}
