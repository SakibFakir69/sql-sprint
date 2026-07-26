/**
 * Result diff renderer (§5.4 UI): user output vs expected, with missing rows,
 * extra rows and mismatched cells highlighted distinctly. NULL renders as an
 * explicit italic "NULL".
 */
import { ScrollView, Text, View } from 'react-native';
import type { ResultComparison } from '@/lib/judge';
import type { ExpectedResult } from '@/types/content';

const CELL_W = 110;

function Cell({
  value,
  tone = 'plain',
}: {
  value: unknown;
  tone?: 'plain' | 'wrong' | 'missing' | 'extra';
}) {
  const bg =
    tone === 'wrong'
      ? 'bg-wrongSoft'
      : tone === 'missing'
        ? 'bg-amberSoft'
        : tone === 'extra'
          ? 'bg-wrongSoft'
          : '';
  const isNull = value === null || value === undefined;
  const text = isNull ? 'NULL' : typeof value === 'number' ? formatNumber(value) : String(value);
  return (
    <View style={{ width: CELL_W }} className={`justify-center px-2 py-1.5 ${bg}`}>
      <Text
        numberOfLines={1}
        className={`text-xs ${isNull ? 'italic text-slate' : 'text-ink'}`}
      >
        {text}
      </Text>
    </View>
  );
}

function formatNumber(n: number): string {
  if (Number.isInteger(n)) return String(n);
  return String(Math.round(n * 1e6) / 1e6);
}

function HeaderRow({ columns }: { columns: string[] }) {
  return (
    <View className="flex-row border-b-2 border-line bg-mist">
      {columns.map((c, i) => (
        <View key={`${c}-${i}`} style={{ width: CELL_W }} className="px-2 py-1.5">
          <Text numberOfLines={1} className="text-xs font-bold text-slate">
            {c}
          </Text>
        </View>
      ))}
    </View>
  );
}

function ResultTable({
  columns,
  rows,
  badCells,
  rowTone,
}: {
  columns: string[];
  rows: unknown[][];
  /** "rowIndex:columnIndex" keys of cells to flag red. */
  badCells?: Set<string>;
  rowTone?: (rowIndex: number) => 'plain' | 'missing' | 'extra';
}) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false}>
      <View className="overflow-hidden rounded-lg border border-line">
        <HeaderRow columns={columns} />
        {rows.length === 0 ? (
          <View className="px-3 py-2">
            <Text className="text-xs italic text-slate">no rows</Text>
          </View>
        ) : (
          rows.map((row, ri) => (
            <View key={ri} className="flex-row border-b border-line/50 bg-card">
              {row.map((v, ci) => (
                <Cell
                  key={ci}
                  value={v}
                  tone={badCells?.has(`${ri}:${ci}`) ? 'wrong' : (rowTone?.(ri) ?? 'plain')}
                />
              ))}
            </View>
          ))
        )}
      </View>
    </ScrollView>
  );
}

export function ResultDiff({
  expected,
  actual,
  comparison,
}: {
  expected: ExpectedResult;
  actual: { columns: string[]; rows: unknown[][] };
  comparison: ResultComparison;
}) {
  if (!comparison.columnsMatch) {
    return (
      <View className="gap-3">
        <View className="rounded-xl bg-wrongSoft p-3">
          <Text className="text-sm text-wrong">{comparison.columnProblem}</Text>
        </View>
        <Text className="text-xs font-semibold uppercase text-slate">Your output</Text>
        <ResultTable columns={actual.columns} rows={actual.rows} />
        <Text className="text-xs font-semibold uppercase text-slate">Expected</Text>
        <ResultTable columns={expected.columns} rows={expected.rows} />
      </View>
    );
  }

  if (comparison.passed) {
    return (
      <View className="gap-2">
        <Text className="text-xs font-semibold uppercase text-slate">
          Your output · {actual.rows.length} row{actual.rows.length === 1 ? '' : 's'}
        </Text>
        <ResultTable columns={actual.columns} rows={actual.rows} />
      </View>
    );
  }

  // Failed with matching columns: flag per-cell diffs in the user's table and
  // list missing/extra rows below.
  const badCells = new Set(comparison.cellDiffs.map((d) => `${d.rowIndex}:${d.columnIndex}`));
  return (
    <View className="gap-3">
      <View className="gap-2">
        <Text className="text-xs font-semibold uppercase text-slate">
          Your output · {actual.rows.length} row{actual.rows.length === 1 ? '' : 's'}
        </Text>
        <ResultTable columns={actual.columns} rows={actual.rows} badCells={badCells} />
      </View>
      {comparison.missingRows.length > 0 && (
        <View className="gap-2">
          <Text className="text-xs font-semibold uppercase text-amber">
            Missing rows ({comparison.missingRows.length}) — expected but not in your output
          </Text>
          <ResultTable
            columns={expected.columns}
            rows={comparison.missingRows}
            rowTone={() => 'missing'}
          />
        </View>
      )}
      {comparison.extraRows.length > 0 && (
        <View className="gap-2">
          <Text className="text-xs font-semibold uppercase text-wrong">
            Extra rows ({comparison.extraRows.length}) — in your output but not expected
          </Text>
          <ResultTable
            columns={expected.columns}
            rows={comparison.extraRows}
            rowTone={() => 'extra'}
          />
        </View>
      )}
      <View className="gap-2">
        <Text className="text-xs font-semibold uppercase text-slate">
          Expected · {expected.rows.length} row{expected.rows.length === 1 ? '' : 's'}
        </Text>
        <ResultTable columns={expected.columns} rows={expected.rows} />
      </View>
    </View>
  );
}
