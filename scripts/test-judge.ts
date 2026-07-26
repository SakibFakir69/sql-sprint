/**
 * Judge proof-of-concept tests (build-order step 1).
 * Run: npx tsx scripts/test-judge.ts
 *
 * Covers: correct answer, syntactically-different-but-equivalent correct
 * answers, logical errors (fan-out, over-restrictive WHERE, wrong aggregate),
 * syntax errors, unknown column/table/ambiguous errors, ORDER BY handling,
 * NULL handling, float tolerance, timeout guard.
 */
import { compareResults, judgeQuery, seedScratchDb, type JudgeDb } from '../src/lib/judge';
import { translateError } from '../src/lib/errors';
import type { Question, TableSchema } from '../src/types/content';
import { openNodeScratchDb } from './node-judge-db';

const schema: TableSchema[] = [
  {
    name: 'employees',
    createSql: `CREATE TABLE employees (id INTEGER PRIMARY KEY, name TEXT NOT NULL, dept_id INTEGER, salary REAL, manager_id INTEGER)`,
    seedSql: [
      `INSERT INTO employees VALUES (1, 'Ava', 1, 95000, NULL)`,
      `INSERT INTO employees VALUES (2, 'Ben', 1, 72000, 1)`,
      `INSERT INTO employees VALUES (3, 'Cara', 2, 81000, 1)`,
      `INSERT INTO employees VALUES (4, 'Dan', 2, 64000, 3)`,
      `INSERT INTO employees VALUES (5, 'Eve', NULL, 58000, 3)`,
    ],
  },
  {
    name: 'departments',
    createSql: `CREATE TABLE departments (id INTEGER PRIMARY KEY, name TEXT NOT NULL)`,
    seedSql: [
      `INSERT INTO departments VALUES (1, 'Engineering')`,
      `INSERT INTO departments VALUES (2, 'Sales')`,
    ],
  },
];

async function freshDb(): Promise<JudgeDb> {
  const db = openNodeScratchDb();
  await seedScratchDb(db, schema);
  return db;
}

/** Generate expectedResult from a reference solution — same as the pipeline. */
async function expected(referenceSolution: string, orderMatters = false) {
  const db = await freshDb();
  const res = await db.query(referenceSolution);
  await db.close();
  return { columns: res.columns, rows: res.rows, orderMatters };
}

function q(id: string, referenceSolution: string, exp: Question['expectedResult']): Question {
  return {
    id,
    prompt: id,
    difficulty: 'easy',
    hints: ['h1', 'h2', 'h3'],
    referenceSolution,
    expectedResult: exp,
    explanation: '',
    tags: [],
  };
}

let passCount = 0;
let failCount = 0;
function check(name: string, cond: boolean, detail?: unknown) {
  if (cond) {
    passCount++;
    console.log(`  ok   ${name}`);
  } else {
    failCount++;
    console.error(`  FAIL ${name}`, detail !== undefined ? JSON.stringify(detail, null, 2) : '');
  }
}

async function run() {
  // ---- 1. Correct answer, unordered
  {
    const exp = await expected(`SELECT name FROM employees WHERE salary > 70000`);
    const question = q('correct-basic', 'ref', exp);
    const db = await freshDb();
    const out = await judgeQuery(db, question, schema, `SELECT name FROM employees WHERE salary > 70000`);
    check('correct query passes', out.status === 'ran' && out.comparison.passed, out);
    // Different row order must still pass (orderMatters=false)
    const out2 = await judgeQuery(db, question, schema, `SELECT name FROM employees WHERE salary > 70000 ORDER BY name DESC`);
    check('row order ignored when orderMatters=false', out2.status === 'ran' && out2.comparison.passed, out2);
    await db.close();
  }

  // ---- 2. Three syntactically different but equivalent queries (§14 criterion)
  {
    const exp = await expected(
      `SELECT e.name FROM employees e JOIN departments d ON e.dept_id = d.id WHERE d.name = 'Engineering'`
    );
    const question = q('equivalents', 'ref', exp);
    const variants = [
      `SELECT e.name FROM employees e INNER JOIN departments d ON d.id = e.dept_id WHERE d.name = 'Engineering'`,
      `SELECT name FROM employees WHERE dept_id = (SELECT id FROM departments WHERE name = 'Engineering')`,
      `SELECT name FROM employees WHERE dept_id IN (SELECT id FROM departments WHERE name = 'Engineering')`,
      `SELECT employees.name FROM departments, employees WHERE employees.dept_id = departments.id AND departments.name = 'Engineering'`,
    ];
    for (const v of variants) {
      const db = await freshDb();
      const out = await judgeQuery(db, question, schema, v);
      check(`equivalent variant passes: ${v.slice(0, 50)}…`, out.status === 'ran' && out.comparison.passed, out);
      await db.close();
    }
  }

  // ---- 3. Logical error: fan-out join (too many rows)
  {
    const exp = await expected(`SELECT d.name, COUNT(e.id) AS headcount FROM departments d JOIN employees e ON e.dept_id = d.id GROUP BY d.id, d.name`);
    const question = q('fanout', 'ref', exp);
    const db = await freshDb();
    const out = await judgeQuery(db, question, schema, `SELECT d.name, e.id AS headcount FROM departments d JOIN employees e ON e.dept_id = d.id`);
    check(
      'fan-out produces GROUP BY cause hint',
      out.status === 'ran' &&
        !out.comparison.passed &&
        out.comparison.causeHint === 'Did you forget to GROUP BY, or is your JOIN creating a fan-out?',
      out
    );
    await db.close();
  }

  // ---- 4. Logical error: too-restrictive WHERE (too few rows)
  {
    const exp = await expected(`SELECT name FROM employees WHERE salary >= 64000`);
    const question = q('restrictive', 'ref', exp);
    const db = await freshDb();
    const out = await judgeQuery(db, question, schema, `SELECT name FROM employees WHERE salary > 90000`);
    check(
      'missing rows produce restrictive-WHERE hint',
      out.status === 'ran' &&
        !out.comparison.passed &&
        out.comparison.causeHint === 'Check if your WHERE or JOIN condition is too restrictive.' &&
        out.comparison.missingRows.length === 3,
      out
    );
    await db.close();
  }

  // ---- 5. Logical error: right count, wrong values (wrong aggregate)
  {
    const exp = await expected(`SELECT dept_id, AVG(salary) AS avg_salary FROM employees WHERE dept_id IS NOT NULL GROUP BY dept_id`);
    const question = q('wrong-agg', 'ref', exp);
    const db = await freshDb();
    const out = await judgeQuery(db, question, schema, `SELECT dept_id, MAX(salary) AS avg_salary FROM employees WHERE dept_id IS NOT NULL GROUP BY dept_id`);
    check(
      'wrong aggregate produces value-check hint',
      out.status === 'ran' &&
        !out.comparison.passed &&
        !!out.comparison.causeHint?.includes('aggregating'),
      out
    );
    await db.close();
  }

  // ---- 6. Column mismatches reported separately from value mismatches
  {
    const exp = await expected(`SELECT name, salary FROM employees`);
    const question = q('cols', 'ref', exp);
    const db = await freshDb();
    const wrongCount = await judgeQuery(db, question, schema, `SELECT name FROM employees`);
    check(
      'column-count mismatch reported',
      wrongCount.status === 'ran' && !wrongCount.comparison.columnsMatch && !!wrongCount.comparison.columnProblem,
      wrongCount
    );
    const wrongName = await judgeQuery(db, question, schema, `SELECT name, salary AS pay FROM employees`);
    check(
      'column-name mismatch reported with AS suggestion',
      wrongName.status === 'ran' &&
        !wrongName.comparison.columnsMatch &&
        !!wrongName.comparison.columnProblem?.includes('AS'),
      wrongName
    );
    await db.close();
  }

  // ---- 7. Syntax error translation
  {
    const exp = await expected(`SELECT name FROM employees`);
    const question = q('syntax', 'ref', exp);
    const db = await freshDb();
    const out = await judgeQuery(db, question, schema, `SELCT name FROM employees`);
    check(
      'syntax error translated',
      out.status === 'error' && out.error.type === 'syntax' && out.error.friendlyMessage.includes('typo'),
      out
    );
    await db.close();
  }

  // ---- 8. Unknown column with fuzzy suggestion
  {
    const exp = await expected(`SELECT name FROM employees`);
    const question = q('unknown-col', 'ref', exp);
    const db = await freshDb();
    const out = await judgeQuery(db, question, schema, `SELECT nmae FROM employees`);
    check(
      'unknown column fuzzy-matched to `name`',
      out.status === 'error' && out.error.type === 'unknown_column' && out.error.suggestion === 'name',
      out
    );
    const out2 = await judgeQuery(db, question, schema, `SELECT salray FROM employees`);
    check(
      'unknown column fuzzy-matched to `salary`',
      out2.status === 'error' && out2.error.type === 'unknown_column' && out2.error.suggestion === 'salary',
      out2
    );
    await db.close();
  }

  // ---- 9. Unknown table lists available tables
  {
    const exp = await expected(`SELECT name FROM employees`);
    const question = q('unknown-table', 'ref', exp);
    const db = await freshDb();
    const out = await judgeQuery(db, question, schema, `SELECT * FROM employes`);
    check(
      'unknown table lists available tables',
      out.status === 'error' &&
        out.error.type === 'unknown_table' &&
        out.error.friendlyMessage.includes('employees') &&
        out.error.friendlyMessage.includes('departments'),
      out
    );
    await db.close();
  }

  // ---- 10. Ambiguous column
  {
    const exp = await expected(`SELECT employees.id FROM employees JOIN departments ON employees.dept_id = departments.id`);
    const question = q('ambiguous', 'ref', exp);
    const db = await freshDb();
    const out = await judgeQuery(db, question, schema, `SELECT id FROM employees JOIN departments ON employees.dept_id = departments.id`);
    check(
      'ambiguous column suggests prefixing',
      out.status === 'error' && out.error.type === 'ambiguous_column' && out.error.friendlyMessage.includes('prefix'),
      out
    );
    await db.close();
  }

  // ---- 11. ORDER BY enforced when orderMatters=true
  {
    const exp = await expected(`SELECT name FROM employees ORDER BY salary DESC`, true);
    const question = q('ordered', 'ref', exp);
    const db = await freshDb();
    const right = await judgeQuery(db, question, schema, `SELECT name FROM employees ORDER BY salary DESC`);
    check('correct ORDER BY passes', right.status === 'ran' && right.comparison.passed, right);
    const wrong = await judgeQuery(db, question, schema, `SELECT name FROM employees ORDER BY salary ASC`);
    check('wrong ORDER BY fails with cell diffs', wrong.status === 'ran' && !wrong.comparison.passed && wrong.comparison.cellDiffs.length > 0, wrong);
    await db.close();
  }

  // ---- 12. NULL is distinct from empty string / 0
  {
    const exp = await expected(`SELECT name, dept_id FROM employees WHERE dept_id IS NULL`);
    const question = q('nulls', 'ref', exp);
    const db = await freshDb();
    const right = await judgeQuery(db, question, schema, `SELECT name, dept_id FROM employees WHERE dept_id IS NULL`);
    check('NULL row matches NULL', right.status === 'ran' && right.comparison.passed, right);
    const compEmpty = compareResults(question.expectedResult, { columns: exp.columns, rows: [['Eve', '']] });
    check('NULL ≠ empty string', !compEmpty.passed, compEmpty);
    const compZero = compareResults(question.expectedResult, { columns: exp.columns, rows: [['Eve', 0]] });
    check('NULL ≠ 0', !compZero.passed, compZero);
    await db.close();
  }

  // ---- 12b. Unordered cellDiff rowIndex points at the user's ORIGINAL row,
  // not its position in the judge's internal canonical sort.
  {
    // Expected (canonical sort puts Ben before Cara): user returns Cara first
    // with a wrong salary. The bad cell lives at original row 0.
    const comp = compareResults(
      { columns: ['name', 'salary'], rows: [['Ben', 72000], ['Cara', 81000]], orderMatters: false },
      { columns: ['name', 'salary'], rows: [['Cara', 99999], ['Ben', 72000]] }
    );
    check(
      'unordered cellDiff rowIndex maps to original user row',
      !comp.passed &&
        comp.cellDiffs.length === 1 &&
        comp.cellDiffs[0].rowIndex === 0 &&
        comp.cellDiffs[0].columnIndex === 1 &&
        comp.cellDiffs[0].actual === 99999,
      comp
    );
  }

  // ---- 13. Float epsilon tolerance
  {
    const comp = compareResults(
      { columns: ['x'], rows: [[0.3]], orderMatters: false },
      { columns: ['x'], rows: [[0.1 + 0.2]] }
    );
    check('float epsilon tolerance (0.1+0.2 ≈ 0.3)', comp.passed, comp);
  }

  // ---- 14. Timeout guard on pathological query
  {
    const exp = await expected(`SELECT COUNT(*) AS n FROM employees`);
    const question = q('timeout', 'ref', exp);
    const db = await freshDb();
    // Recursive CTE spinning ~50M iterations — must be cut off by the guard.
    const out = await judgeQuery(
      db,
      question,
      schema,
      `WITH RECURSIVE c(x) AS (SELECT 1 UNION ALL SELECT x+1 FROM c WHERE x < 50000000) SELECT COUNT(*) AS n FROM c`,
      500
    );
    check('pathological query hits timeout', out.status === 'timeout', out);
    await db.close();
  }

  // ---- 15. translateError column_count branch (UNION arms differ)
  {
    const t = translateError('SELECTs to the left and right of UNION do not have the same number of result columns', schema);
    check('UNION column-count error translated', t.type === 'column_count', t);
  }

  console.log(`\n${passCount} passed, ${failCount} failed`);
  if (failCount > 0) process.exit(1);
}

run().catch((e) => {
  console.error(e);
  process.exit(1);
});
