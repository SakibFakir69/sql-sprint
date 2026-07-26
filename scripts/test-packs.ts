/**
 * Pack regression suite. Run: npx tsx scripts/test-packs.ts
 *
 * For every bundled pack: seeds a scratch DB and asserts each question's
 * referenceSolution passes the judge against its generated expectedResult.
 * Catches drift between pack JSON edits and stale expected results, wrong
 * orderMatters flags, and seed/schema breakage — the §14 "no question ships
 * unvalidated" criterion, enforced continuously.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { ContentPack } from '../src/types/content';
import { judgeQuery, seedScratchDb } from '../src/lib/judge';
import { openNodeScratchDb } from './node-judge-db';

const PACKS_DIR = join(__dirname, '..', 'src', 'content', 'packs');

async function main() {
  const files = readdirSync(PACKS_DIR).filter((f) => f.endsWith('.json'));
  let failures = 0;
  let total = 0;

  for (const file of files) {
    const pack = JSON.parse(readFileSync(join(PACKS_DIR, file), 'utf-8')) as ContentPack;
    process.stdout.write(`${pack.id} (${pack.questions.length} questions)… `);
    let packFailures = 0;

    for (const q of pack.questions) {
      total++;
      const db = openNodeScratchDb();
      try {
        await seedScratchDb(db, pack.schema.tables);
        const out = await judgeQuery(db, q, pack.schema.tables, q.referenceSolution);
        if (out.status !== 'ran' || !out.comparison.passed) {
          failures++;
          packFailures++;
          console.error(`\n  FAIL ${pack.id}/${q.id}: reference solution does not pass its own expectedResult`);
          if (out.status === 'error') console.error(`       error: ${out.rawError}`);
          else if (out.status === 'ran')
            console.error(
              `       missing=${out.comparison.missingRows.length} extra=${out.comparison.extraRows.length} cellDiffs=${out.comparison.cellDiffs.length} colsMatch=${out.comparison.columnsMatch}`
            );
        }
      } finally {
        await db.close();
      }
    }
    if (packFailures === 0) console.log('ok');
  }

  console.log(`\n${total - failures}/${total} reference solutions pass`);
  if (failures > 0) process.exit(1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
