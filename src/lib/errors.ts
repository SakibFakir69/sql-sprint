/**
 * SQLite error translation layer: maps raw engine error strings to friendly,
 * teaching-oriented messages. Table-driven; falls back to the raw message
 * prefixed with "SQLite says:" so nothing is ever swallowed.
 */
import type { TableSchema } from '@/types/content';

export type TranslatedErrorType =
  | 'syntax'
  | 'unknown_column'
  | 'unknown_table'
  | 'ambiguous_column'
  | 'column_count'
  | 'unknown';

export interface TranslatedError {
  type: TranslatedErrorType;
  friendlyMessage: string;
  /** e.g. fuzzy-matched column name. */
  suggestion?: string;
}

/** Levenshtein distance, used to fuzzy-match misspelled identifiers. */
export function levenshtein(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;
  let prev = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    const curr = [i];
    for (let j = 1; j <= n; j++) {
      curr[j] = Math.min(
        prev[j] + 1,
        curr[j - 1] + 1,
        prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)
      );
    }
    prev = curr;
  }
  return prev[n];
}

/** Column names declared in a CREATE TABLE statement (best-effort parse). */
function columnsOf(table: TableSchema): string[] {
  const open = table.createSql.indexOf('(');
  const close = table.createSql.lastIndexOf(')');
  if (open < 0 || close <= open) return [];
  const body = table.createSql.slice(open + 1, close);
  // Split on top-level commas only (ignore commas inside CHECK(...) etc.).
  const parts: string[] = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < body.length; i++) {
    const ch = body[i];
    if (ch === '(') depth++;
    else if (ch === ')') depth--;
    else if (ch === ',' && depth === 0) {
      parts.push(body.slice(start, i));
      start = i + 1;
    }
  }
  parts.push(body.slice(start));
  const constraintStart = /^\s*(PRIMARY|FOREIGN|UNIQUE|CHECK|CONSTRAINT)\b/i;
  return parts
    .filter((p) => !constraintStart.test(p))
    .map((p) => p.trim().split(/\s+/)[0]?.replace(/["'`[\]]/g, ''))
    .filter((c): c is string => !!c);
}

function closestMatch(needle: string, candidates: string[]): string | undefined {
  let best: string | undefined;
  let bestDist = 3; // only suggest when distance <= 2
  for (const c of candidates) {
    const d = levenshtein(needle.toLowerCase(), c.toLowerCase());
    if (d < bestDist) {
      bestDist = d;
      best = c;
    }
  }
  return best;
}

export function translateError(rawError: string, schema: TableSchema[]): TranslatedError {
  const raw = rawError.replace(/^(Error|SqliteError|ERR_SQLITE_ERROR):?\s*/i, '').trim();

  let m = raw.match(/near "(.+?)": syntax error/i);
  if (m) {
    return {
      type: 'syntax',
      friendlyMessage: `There's a typo near \`${m[1]}\` — check keyword spelling and clause order.`,
    };
  }

  m = raw.match(/no such column:?\s*([\w.]+)/i);
  if (m) {
    const colRef = m[1];
    const bare = colRef.includes('.') ? colRef.split('.').pop()! : colRef;
    const allColumns = schema.flatMap(columnsOf);
    const suggestion = closestMatch(bare, allColumns);
    return {
      type: 'unknown_column',
      friendlyMessage: suggestion
        ? `There's no column called \`${colRef}\`. Did you mean \`${suggestion}\`?`
        : `There's no column called \`${colRef}\` in this exercise's tables. Open the schema viewer to see available columns.`,
      suggestion,
    };
  }

  m = raw.match(/no such table:?\s*([\w.]+)/i);
  if (m) {
    const tables = schema.map((t) => t.name);
    const suggestion = closestMatch(m[1], tables);
    return {
      type: 'unknown_table',
      friendlyMessage: `There's no table called \`${m[1]}\`. Available table${tables.length === 1 ? '' : 's'}: ${tables.map((t) => `\`${t}\``).join(', ')}.`,
      suggestion,
    };
  }

  m = raw.match(/ambiguous column name:?\s*([\w.]+)/i);
  if (m) {
    const col = m[1];
    return {
      type: 'ambiguous_column',
      friendlyMessage: `Column \`${col}\` exists in multiple joined tables — prefix it with the table name, e.g. \`orders.${col}\`.`,
    };
  }

  if (/SELECTs to the left and right of|has \d+ values? for \d+ columns?/i.test(raw)) {
    return {
      type: 'column_count',
      friendlyMessage:
        'The number of columns doesn\'t line up — check that both sides of your UNION (or your INSERT) list the same number of columns.',
    };
  }

  return {
    type: 'unknown',
    friendlyMessage: `SQLite says: ${raw}`,
  };
}
