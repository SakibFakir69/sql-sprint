# SQLSprint — Master Build Prompt

**Use this document as a single, complete instruction set for building the app end-to-end.** It consolidates product, UX, data, and engineering decisions into one reference so nothing has to be re-derived mid-build.

---

## 0. Project Summary

Build **SQLSprint**, an offline-first Expo (SDK 57) mobile app that teaches and tests SQL through real, on-device query execution — not multiple choice. Users write actual SQL, run it against bundled datasets via `expo-sqlite`, and get instant, teaching-oriented feedback. The app is habit-driven (streaks, spaced repetition) and works with zero network connection for its entire core loop.

**Positioning**: "Duolingo for SQL." Marketed to the user as "SQL," not "SQLite" — the dialect differences are irrelevant to the learning experience.

**Package**: `com.sevenventurelabs.sqlsprint`
**Brand**: Seven Venture Labs

---

## 1. Tech Stack (fixed — do not deviate)

- **Framework**: Expo SDK 57, `expo-router` (file-based routing)
- **Local DB / execution engine**: `expo-sqlite` — used for both app data storage AND as the actual query-judge for user-submitted SQL
- **State**: `zustand` (ephemeral UI state, settings, temporary unlock flags)
- **Styling**: NativeWind / Tailwind
- **IAP**: `expo-iap` — single non-consumable Pro product, defensive-loaded (null in Expo Go/web, falls back to local dev flag), matching the existing pattern already used in the SignaturePractice codebase
- **Ads**: `react-native-google-mobile-ads`, pinned to **15.8.0**, with `kotlinVersion=2.1.0` in `android/gradle.properties` (recurring fix required across all Seven Venture Labs apps — apply from day one)
- **Notifications**: `expo-notifications` for streak-break nudges
- **Language**: TypeScript throughout, strict mode

---

## 2. Architecture Principle

**Content is data, code is generic.** No screen, exam, grading, or scoring logic may be topic-aware. Every topic pack is one JSON file in `src/content/packs/` plus one `require` line in `src/content/registry.ts`. Adding a new topic must never require touching app logic.

### Directory structure
```
src/app/           screens (see §6)
src/content/       packs + registry + loader (validates & seeds into SQLite)
src/db/            schema (versioned migrations), progress, spaced-repetition, attempts
src/lib/
  ads.ts (+ .web no-op shim)
  iap.ts            (Pro entitlement gate — see §8)
  judge.ts          (query execution + result comparison — see §5)
  errors.ts         (SQLite error translation layer — see §5.3)
  srs.ts            (SM-2 spaced repetition — ported logic from Driver Prep)
  notifications.ts
  theme.ts
src/components/     query-editor.tsx, schema-viewer.tsx, result-diff.tsx, ui.tsx, ad-banner.tsx
```

---

## 3. Content Pack Schema

Each pack is a single JSON file conforming to this shape:

```typescript
interface ContentPack {
  id: string;               // e.g. "select-filtering"
  title: string;
  version: number;          // bump to trigger reseed on app update
  tier: "free" | "pro";
  schema: {
    tables: {
      name: string;
      createSql: string;    // CREATE TABLE statement
      seedSql: string[];    // INSERT statements
    }[];
  };
  questions: Question[];
}

interface Question {
  id: string;
  prompt: string;
  difficulty: "easy" | "medium" | "hard";
  hints: [string, string, string];   // 3-step ladder, easy -> near-solution
  referenceSolution: string;          // the canonical correct query
  expectedResult: {                   // GENERATED, never hand-typed — see §7
    columns: string[];
    rows: unknown[][];
    orderMatters: boolean;            // false unless prompt requires ORDER BY
  };
  explanation: string;                // shown on the Result/Diff screen
  tags: string[];                     // e.g. ["join", "self-join"] for weak-area tracking
}
```

### v1 pack list and target volumes (~215-225 questions total)

| Pack id | Title | Questions | Tier |
|---|---|---|---|
| `select-filtering` | SELECT & Filtering | 35-40 | free |
| `joins` | Joins | 40-45 | pro |
| `aggregations` | Aggregations | 35-40 | pro |
| `subqueries` | Subqueries | 30-35 | pro |
| `window-functions` | Window Functions | 25-30 | pro |
| `interview-sets` | Interview Sets | 30-35 | pro |

---

## 4. Data Model (app's own SQLite schema, separate from per-question judge tables)

```sql
-- versioned migrations, mirror Driver Prep's src/db pattern
CREATE TABLE packs (id TEXT PRIMARY KEY, version INTEGER, seeded_at INTEGER);
CREATE TABLE attempts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  question_id TEXT,
  pack_id TEXT,
  submitted_sql TEXT,
  passed BOOLEAN,
  attempted_at INTEGER,
  hint_level_used INTEGER DEFAULT 0
);
CREATE TABLE srs_state (
  question_id TEXT PRIMARY KEY,
  ease_factor REAL DEFAULT 2.5,
  interval_days INTEGER DEFAULT 1,
  due_at INTEGER,
  repetitions INTEGER DEFAULT 0
);
CREATE TABLE streaks (
  date TEXT PRIMARY KEY,   -- YYYY-MM-DD
  completed BOOLEAN
);
CREATE TABLE unlocks (
  pack_id TEXT PRIMARY KEY,
  unlocked_until INTEGER   -- epoch ms; null/absent = not unlocked; used for rewarded-ad temp access
);
CREATE TABLE bookmarks (question_id TEXT PRIMARY KEY, bookmarked_at INTEGER);
```

---

## 5. The Judge (core technical risk — build and validate this FIRST, before any content)

### 5.1 Execution flow
1. On entering a Practice screen, spin up an isolated in-memory or scratch SQLite database (`expo-sqlite` supports `:memory:` — use it per question to guarantee no cross-question table collisions).
2. Run the question's `schema.tables[].createSql` and `seedSql` against that scratch DB.
3. User writes a query in the editor. On "Run": execute the user's SQL against the same scratch DB.
4. Catch and branch on success/failure (see §5.2 and §5.3).
5. On success, pass the result set to the comparison logic (§5.4).

### 5.2 Timeout / safety guard
Wrap execution with a timeout (e.g. 3-5 seconds) to prevent a pathological query (huge cross join) from freezing the UI thread. If `expo-sqlite`'s async API doesn't natively support cancellation, run on a debounced worker or show a "still running…" state and offer a manual cancel after the timeout.

### 5.3 Error translation layer (`src/lib/errors.ts`)
Build a table-driven mapper from raw SQLite error strings to friendly messages:

```typescript
interface TranslatedError {
  type: "syntax" | "unknown_column" | "unknown_table" | "ambiguous_column" | "column_count" | "unknown";
  friendlyMessage: string;
  suggestion?: string;   // e.g. fuzzy-matched column name
}

function translateError(rawError: string, schema: TableSchema[]): TranslatedError
```

Minimum pattern set to implement for v1:
- `near "X": syntax error` → "There's a typo near `X` — check keyword spelling and clause order"
- `no such column: X` → fuzzy-match (Levenshtein distance ≤2) against known columns in the question's schema, suggest closest match
- `no such table: X` → list the actual tables available in this exercise
- `ambiguous column name: X` → "Column `X` exists in multiple joined tables — try prefixing it, e.g. `orders.X`"
- Fallback: show the raw SQLite message verbatim, prefixed with "SQLite says:"

### 5.4 Result comparison logic
- Compare `columns` (name + count) between user result and `expectedResult.columns` first — report column mismatches separately from value mismatches.
- If `expectedResult.orderMatters === false`, sort both row sets by all columns before comparing (canonicalize) so row order doesn't cause false failures.
- Row/cell diffing: for each expected row, attempt to match against a user row; highlight missing rows, extra rows, and mismatched cells (per-column) separately in the UI.
- Numeric comparison: use an epsilon tolerance (e.g. 1e-9) for floating point aggregate results, never strict equality.
- NULL handling: treat NULL as a distinct, explicitly-rendered value ("NULL") in both the schema viewer and diff view, never as empty string.

### 5.5 Logical-error UX (beyond raw pass/fail)
When the query runs but is wrong, generate a cause hint from the mismatch pattern:
- User row count > expected → "Did you forget to GROUP BY, or is your JOIN creating a fan-out?"
- User row count < expected → "Check if your WHERE or JOIN condition is too restrictive"
- Correct row count, wrong aggregate values → "Check which column you're aggregating, or whether you need DISTINCT"

---

## 6. Screens (11)

1. **Onboarding** — skill-level pick (Beginner / Some experience / Interview prep) → sets recommended starting pack. No account creation, no login, ever.
2. **Home** — today's streak counter, "continue" CTA to next lesson, due-for-review count (from SRS queue), quick pack progress bars.
3. **Pack selector** — grid/list of packs with progress %, lock icon + "Watch ad" or "Unlock with Pro" CTA on locked packs.
4. **Practice screen** — question prompt (top), schema viewer (collapsible, shows table names/columns/sample rows), query editor (syntax-highlighted textarea, monospace), Run button, hint button (shows ladder progressively).
5. **Result/Diff screen** — pass/fail banner, side-by-side or stacked diff table (your output vs expected, mismatched cells highlighted), explanation text, "Try again" / "Next question" actions.
6. **Mock Interview mode** — pre-session summary (# questions, time limit) → sequential questions, no hints available, running timer, final score screen. Pro-only, never ad-unlockable.
7. **Progress/Readiness** — per-topic mastery bars, weak-tag callouts (e.g. "Self-joins: 40% accuracy — practice more").
8. **Review queue** — SM-2-driven list of due questions across unlocked packs.
9. **Bookmarks** — user-flagged questions for manual revisit.
10. **Settings** — theme (light/dark), notification toggle, restore purchase, reset progress, about/privacy link.
11. **Pro paywall** — triggered from locked-pack taps; shows full feature comparison table (mirrors §8 tier table), price, purchase + restore buttons.

---

## 7. Content Validation Pipeline (build before authoring any real questions)

Write a standalone Node script (`scripts/validate-pack.ts`, run outside the app, not shipped):

1. Reads a draft pack JSON (with `referenceSolution` filled in, `expectedResult` left blank or stale).
2. Spins up a real SQLite instance (use `better-sqlite3` or similar in Node — behaviorally equivalent to `expo-sqlite`'s engine).
3. Runs `createSql` + `seedSql`, then runs `referenceSolution`.
4. Captures the actual output and **writes it into `expectedResult`** — this becomes the source of truth. Never hand-type expected results.
5. Runs a lint pass: warns if a table has <3 seed rows (likely insufficient to test aggregation/grouping meaningfully), warns if no NULLs exist anywhere in seed data across the whole pack (edge-case coverage check), warns if `orderMatters: true` but `referenceSolution` lacks an `ORDER BY` clause (contradiction).
6. Outputs a validated pack JSON ready to drop into `src/content/packs/`.

**Rule: no question ships without having been run through this script.**

---

## 8. Monetization — Three-Tier Feature Matrix

| Feature | Free | Rewarded Ad | Pro ($2.99 one-time) |
|---|---|---|---|
| `select-filtering` pack | Full | Full | Full |
| Joins / Aggregations / Subqueries / Window Fn / Interview Sets | Locked | 1 pack unlocked per 24h (user picks which) | Permanent, all |
| Mock Interview mode | Locked | **Never ad-unlockable** | Only here |
| Spaced repetition / review queue | Free pack only | Free pack only | All topics |
| Weak-pattern detection | Locked | Locked | Full |
| Streak-freeze | Locked | Ad-gated, 1/day | Unlimited, free |
| 4th hint (near-solution) | Locked | Ad-gated per question | Unlimited |
| Bookmarks | — | — | Unlocked (or allow free, low cost) |
| Ads shown | Yes | Yes | None |

**Hard rule**: Mock Interview mode and cross-pack spaced repetition are purchase-only. Never expose them via rewarded ads — they are the two features closest to a purchase decision and must not be given away.

Implementation: temporary unlocks are tracked in the `unlocks` table (`unlocked_until` epoch timestamp) and checked alongside the permanent `isPro` flag from `expo-iap` in a single `useAccessLevel()` hook that resolves to `"locked" | "temp-unlocked" | "pro"` per pack.

---

## 9. IAP Implementation

Reuse the existing pattern verbatim (already validated in the SignaturePractice codebase):
- `PRO_PRODUCT_ID = 'com.sevenventurelabs.sqlsprint.pro'`
- Single non-consumable, `expo-iap` defensive-loaded with `__DEV__` local-grant fallback
- `purchasePro()`, `restorePro()`, `useIsPro()` hook — mirror the exact function signatures already in production for SignaturePractice's `iap.ts`.

---

## 10. Spaced Repetition (SM-2)

Port directly from Driver Prep's `src/lib` implementation. On each attempt:
- Correct on first try → increase `interval_days` per standard SM-2 ease progression
- Incorrect → reset `repetitions` to 0, `interval_days` to 1, surface again next session
- `due_at = now + interval_days * 86400000`
- Home screen "due for review" count = `SELECT COUNT(*) FROM srs_state WHERE due_at <= now`

---

## 11. Notifications

- If a streak is active and the user hasn't opened the app by ~7-8pm local time, fire a local notification: "Don't lose your streak — 5 min keeps it alive."
- No cloud push needed; all local, offline-compatible.

---

## 12. ASO / Store Listing

- **Title**: SQLSprint: Practice & Learn SQL
- **Keywords to target**: SQL practice, learn SQL, SQL interview, SQL query practice, SQL for beginners
- Screenshots must show: the query editor + result diff (core loop), Mock Interview mode, streak/progress screen

---

## 13. Build Order (do not reorder — later steps depend on earlier ones being validated)

1. **Judge proof-of-concept**: scratch-DB execution + result comparison + error translation, tested against 3-4 hardcoded questions covering a syntax error, a logical error, and a correct answer.
2. **Content validation script** (§7) — build and test against the same 3-4 questions.
3. Content pack loader + registry + SQLite seeding (mirrors Driver Prep's `_layout.tsx` boot flow: migrate → reseed on version bump → hide splash).
4. Author `select-filtering` pack fully (~35-40 Qs) through the validation pipeline — first complete vertical slice.
5. Build all 11 screens against that one pack, no monetization yet.
6. Port SM-2 (§10) and wire into Home + Review queue screens.
7. Add `expo-iap` Pro gate (§9) and the access-level hook (§8).
8. Integrate AdMob: banner (Practice screen), interstitial (frequency-capped, only between sessions, never mid-query), rewarded (temp pack unlock, streak-freeze, 4th hint).
9. Author remaining 5 packs (~180 more questions) through the validation pipeline.
10. Notifications (§11), Settings screen, restore-purchase flow, final polish.
11. Set `android.package` / `ios.bundleIdentifier` in `app.json`, produce first EAS dev build, verify real ads and judge execution on a physical device before any store submission.

---

## 14. Acceptance Criteria (definition of done for v1)

- [ ] All 6 packs present, every question passed through the validation script (no hand-typed `expectedResult`)
- [ ] A user can complete the entire `select-filtering` pack with zero network connectivity, airplane mode on
- [ ] Judge correctly passes at least 3 syntactically different-but-equivalent correct queries per question (e.g. JOIN vs. subquery producing same result) — proves comparison is output-based, not query-text-based
- [ ] Error translation layer produces a non-raw, friendly message for every error type in §5.3's minimum set
- [ ] Rewarded-ad unlock never grants access to Mock Interview mode or cross-pack review queue, verified by code review of the access-level hook
- [ ] `expo-iap` purchase and restore both function correctly in a real dev build (not just `__DEV__` fallback)
- [ ] AdMob mediation NOT configured for v1 (per prior decision — revisit only once daily impressions exceed ~500-1,000)
- [ ] `react-native-google-mobile-ads` pinned to 15.8.0, `kotlinVersion=2.1.0` confirmed in a clean build