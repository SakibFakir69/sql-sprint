/**
 * Collapsible schema viewer: table names, columns (parsed from createSql) and
 * the first few seed rows so users can see real data shapes. NULLs render as
 * an explicit "NULL" chip, never as empty string (§5.4).
 */
import { useMemo, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import type { TableSchema } from '@/types/content';

interface ParsedColumn {
  name: string;
  type: string;
}

function parseColumns(createSql: string): ParsedColumn[] {
  const open = createSql.indexOf('(');
  const close = createSql.lastIndexOf(')');
  if (open < 0 || close <= open) return [];
  const body = createSql.slice(open + 1, close);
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
    .map((p) => {
      const words = p.trim().split(/\s+/);
      return { name: words[0]?.replace(/["'`[\]]/g, '') ?? '', type: words[1] ?? '' };
    })
    .filter((c) => c.name);
}

/** Values from one INSERT INTO t VALUES (…) statement (seed data preview). */
function parseInsertValues(insertSql: string): string[] | null {
  const m = insertSql.match(/VALUES\s*\((.*)\)\s*$/is);
  if (!m) return null;
  const body = m[1];
  const vals: string[] = [];
  let cur = '';
  let inStr = false;
  for (let i = 0; i < body.length; i++) {
    const ch = body[i];
    if (inStr) {
      if (ch === "'" && body[i + 1] === "'") {
        cur += "'";
        i++;
      } else if (ch === "'") inStr = false;
      else cur += ch;
    } else if (ch === "'") inStr = true;
    else if (ch === ',') {
      vals.push(cur.trim());
      cur = '';
    } else cur += ch;
  }
  vals.push(cur.trim());
  return vals;
}

function CellText({ value }: { value: string }) {
  if (/^NULL$/i.test(value)) {
    return <Text className="text-xs italic text-slate">NULL</Text>;
  }
  return (
    <Text className="text-xs text-ink" numberOfLines={1}>
      {value}
    </Text>
  );
}

const PREVIEW_ROWS = 3;

function TableCard({ table }: { table: TableSchema }) {
  const [open, setOpen] = useState(false);
  const columns = useMemo(() => parseColumns(table.createSql), [table.createSql]);
  const sampleRows = useMemo(
    () =>
      table.seedSql
        .slice(0, PREVIEW_ROWS)
        .map(parseInsertValues)
        .filter((r): r is string[] => !!r),
    [table.seedSql]
  );

  return (
    <View className="mb-2 rounded-xl border border-line bg-card">
      <Pressable
        onPress={() => setOpen((v) => !v)}
        className="flex-row items-center justify-between px-3 py-2.5 active:opacity-70"
      >
        <View className="flex-row items-center gap-2">
          <Text className="text-sm font-bold text-ink">{table.name}</Text>
          <Text className="text-xs text-slate">
            {columns.length} col{columns.length === 1 ? '' : 's'} · {table.seedSql.length} rows
          </Text>
        </View>
        <Text className="text-slate">{open ? '▾' : '▸'}</Text>
      </Pressable>
      {open && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} className="px-3 pb-3">
          <View>
            <View className="flex-row border-b border-line pb-1">
              {columns.map((c) => (
                <View key={c.name} style={{ width: 110 }}>
                  <Text className="text-xs font-bold text-primary">{c.name}</Text>
                  <Text className="text-[10px] uppercase text-slate">{c.type}</Text>
                </View>
              ))}
            </View>
            {sampleRows.map((row, ri) => (
              <View key={ri} className="flex-row border-b border-line/50 py-1">
                {row.map((v, ci) => (
                  <View key={ci} style={{ width: 110 }} className="pr-2">
                    <CellText value={v} />
                  </View>
                ))}
              </View>
            ))}
            <Text className="pt-1 text-[10px] text-slate">
              first {Math.min(PREVIEW_ROWS, table.seedSql.length)} of {table.seedSql.length} rows
            </Text>
          </View>
        </ScrollView>
      )}
    </View>
  );
}

export function SchemaViewer({ tables }: { tables: TableSchema[] }) {
  return (
    <View>
      {tables.map((t) => (
        <TableCard key={t.name} table={t} />
      ))}
    </View>
  );
}
