/**
 * expo-sqlite adapter implementing the judge's `JudgeDb` interface, one
 * throwaway :memory: database per question (§5.1) so scratch tables can never
 * collide across questions or leak into the app database.
 */
import * as SQLite from 'expo-sqlite';
import type { JudgeDb } from '@/lib/judge';

export async function openScratchDb(): Promise<JudgeDb> {
  const db = await SQLite.openDatabaseAsync(':memory:');
  return {
    async exec(sql: string): Promise<void> {
      await db.execAsync(sql);
    },
    async query(sql: string): Promise<{ columns: string[]; rows: unknown[][] }> {
      const stmt = await db.prepareAsync(sql);
      try {
        // Raw-result mode keeps rows as value arrays in column order, so
        // duplicate/aliased columns survive exactly as SQLite emits them
        // (object rows would silently collapse duplicate names).
        const exec = await stmt.executeForRawResultAsync();
        const rows = (await exec.getAllAsync()) as unknown[][];
        const columns = await stmt.getColumnNamesAsync();
        return { columns, rows };
      } finally {
        await stmt.finalizeAsync();
      }
    },
    async close(): Promise<void> {
      await db.closeAsync();
    },
  };
}
