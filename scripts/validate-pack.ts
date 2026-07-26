/**
 * Content validation pipeline (§7). Run: npx tsx scripts/validate-pack.ts <draft.json> [out.json]
 *
 * Reads a draft pack JSON (referenceSolution filled in, expectedResult blank or
 * stale), executes every referenceSolution against a real SQLite instance
 * seeded from the pack's schema, and writes the captured output back into
 * expectedResult — the generated result is the source of truth; expected
 * results are never hand-typed. Also runs a lint pass for content-quality
 * warnings. Exits non-zero on any error (warnings alone don't fail the build).
 *
 * If [out.json] is omitted, the draft file is updated in place.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import type { ContentPack, Question, TableSchema } from '../src/types/content';
import { seedScratchDb, type JudgeDb } from '../src/lib/judge';
import { openNodeScratchDb } from './node-judge-db';

/** Draft packs may omit or carry a stale expectedResult. */
type DraftQuestion = Omit<Question, 'expectedResult'> & {
  expectedResult?: Question['expectedResult'] | null;
  /** Authors may set this on the draft; defaults to false (§3). */
  orderMatters?: boolean;
};
type DraftPack = Omit<ContentPack, 'questions'> & { questions: DraftQuestion[] };

const errors: string[] = [];
const warnings: string[] = [];

function fail(msg: string) {
  errors.push(msg);
  console.error(`  ERROR ${msg}`);
}
function warn(msg: string) {
  warnings.push(msg);
  console.warn(`  warn  ${msg}`);
}

function checkPackShape(pack: DraftPack) {
  if (!pack.id || typeof pack.id !== 'string') fail('pack.id missing');
  if (!pack.title) fail('pack.title missing');
  if (typeof pack.version !== 'number') fail('pack.version must be a number');
  if (pack.tier !== 'free' && pack.tier !== 'pro') fail(`pack.tier must be "free" | "pro", got ${JSON.stringify(pack.tier)}`);
  if (!pack.schema?.tables?.length) fail('pack.schema.tables is empty');
  if (!pack.questions?.length) fail('pack.questions is empty');

  const ids = new Set<string>();
  for (const q of pack.questions ?? []) {
    if (!q.id) fail('question with missing id');
    else if (ids.has(q.id)) fail(`duplicate question id: ${q.id}`);
    else ids.add(q.id);
    if (!q.prompt) fail(`${q.id}: prompt missing`);
    if (!['easy', 'medium', 'hard'].includes(q.difficulty)) fail(`${q.id}: bad difficulty ${JSON.stringify(q.difficulty)}`);
    if (!Array.isArray(q.hints) || q.hints.length !== 3 || q.hints.some((h) => !h)) fail(`${q.id}: hints must be exactly 3 non-empty strings`);
    if (!q.referenceSolution?.trim()) fail(`${q.id}: referenceSolution missing`);
    if (!q.explanation) fail(`${q.id}: explanation missing`);
    if (!Array.isArray(q.tags) || q.tags.length === 0) fail(`${q.id}: tags missing`);
  }
}

function lintSeedData(tables: TableSchema[]) {
  let anyNull = false;
  for (const t of tables) {
    if (t.seedSql.length < 3) {
      warn(`table \`${t.name}\` has only ${t.seedSql.length} seed row${t.seedSql.length === 1 ? '' : 's'} — likely insufficient to test aggregation/grouping meaningfully`);
    }
    if (t.seedSql.some((s) => /\bNULL\b/i.test(s))) anyNull = true;
  }
  if (!anyNull) {
    warn('no NULLs anywhere in seed data across the pack — edge-case coverage (NULL handling) is untested');
  }
}

async function generateExpected(db: JudgeDb, q: DraftQuestion): Promise<Question['expectedResult'] | undefined> {
  const orderMatters = q.orderMatters ?? q.expectedResult?.orderMatters ?? false;
  const hasOrderBy = /\bORDER\s+BY\b/i.test(q.referenceSolution);
  if (orderMatters && !hasOrderBy) {
    warn(`${q.id}: orderMatters=true but referenceSolution has no ORDER BY — contradiction`);
  }
  if (!orderMatters && hasOrderBy) {
    warn(`${q.id}: referenceSolution has ORDER BY but orderMatters=false — ORDER BY won't be enforced on user answers`);
  }
  try {
    const res = await db.query(q.referenceSolution);
    if (res.rows.length === 0) {
      warn(`${q.id}: referenceSolution returns 0 rows — an empty result is a weak exercise and trivially matched`);
    }
    if (res.columns.some((c, i) => res.columns.indexOf(c) !== i)) {
      warn(`${q.id}: result has duplicate column names (${res.columns.join(', ')}) — alias with AS for an unambiguous diff view`);
    }
    return { columns: res.columns, rows: res.rows, orderMatters };
  } catch (e) {
    fail(`${q.id}: referenceSolution failed to execute: ${e instanceof Error ? e.message : String(e)}`);
    return undefined;
  }
}

async function main() {
  const [draftPath, outPath] = process.argv.slice(2);
  if (!draftPath) {
    console.error('Usage: npx tsx scripts/validate-pack.ts <draft.json> [out.json]');
    process.exit(2);
  }

  const pack = JSON.parse(readFileSync(draftPath, 'utf-8')) as DraftPack;
  console.log(`Validating pack \`${pack.id}\` (${pack.questions?.length ?? 0} questions)…`);

  checkPackShape(pack);
  if (errors.length > 0) {
    console.error(`\n${errors.length} error(s) in pack shape — aborting before execution.`);
    process.exit(1);
  }

  lintSeedData(pack.schema.tables);

  // One seeded scratch DB is enough: reference solutions are read-only SELECTs.
  // Guard that assumption anyway — a mutating "solution" is a content bug.
  const db = openNodeScratchDb();
  try {
    await seedScratchDb(db, pack.schema.tables);
  } catch (e) {
    fail(`schema/seed SQL failed: ${e instanceof Error ? e.message : String(e)}`);
    console.error('\nAborting — fix createSql/seedSql first.');
    process.exit(1);
  }

  const validated: Question[] = [];
  for (const q of pack.questions) {
    if (/^\s*(INSERT|UPDATE|DELETE|DROP|ALTER|CREATE|REPLACE)\b/i.test(q.referenceSolution)) {
      fail(`${q.id}: referenceSolution is not a SELECT — mutating statements would corrupt the shared scratch DB`);
      continue;
    }
    const expectedResult = await generateExpected(db, q);
    if (!expectedResult) continue;
    const { orderMatters: _dropped, ...rest } = q;
    validated.push({ ...rest, expectedResult });
  }
  await db.close();

  if (errors.length > 0) {
    console.error(`\n${errors.length} error(s), ${warnings.length} warning(s) — pack NOT written.`);
    process.exit(1);
  }

  const out: ContentPack = { ...pack, questions: validated };
  const target = outPath ?? draftPath;
  writeFileSync(target, JSON.stringify(out, null, 2) + '\n');
  console.log(`\nOK — ${validated.length} questions validated, ${warnings.length} warning(s). Wrote ${target}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
