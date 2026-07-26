# SQLSprint

**Practice & Learn SQL** — an offline-first Expo app that teaches SQL through real, on-device query execution. Users write actual SQL, run it against bundled datasets via `expo-sqlite`, and get instant, teaching-oriented feedback. No accounts, no network required for the entire core loop.

By Seven Venture Labs · `com.sevenventurelabs.sqlsprint`

## How it works

### App flow

First launch shows a two-step onboarding (`src/app/onboarding.tsx`): a "how it works" intro (write real SQL → runs on-device → cell-level diff feedback → spaced review), then a skill-level pick (Beginner / Some experience / Interview prep) that sets the recommended starting pack. No account, no login — the choice is stored locally and Home's "Continue" CTA targets the first unfinished question in skill-recommended order.

The core loop: **Home** (streak, due-review count, pack progress) → **Practice** (SQL editor with 3-tier hints) → run → **Result** (pass, or per-cell diff + cause hint) → next question. Missed questions enter the SM-2 review queue and resurface on the **Review** screen when due.

### Under the hood

- **The judge** (`src/lib/judge.ts`): each question spins up a throwaway `:memory:` SQLite database, seeds it from the pack schema, runs the user's SQL, and compares the output against a generated expected result. Comparison is output-based (never query-text-based): order-insensitive by default, epsilon-tolerant for floats, NULL-aware, with per-cell diffs and cause hints ("did you forget GROUP BY?").
- **Error translation** (`src/lib/errors.ts`): raw SQLite errors become teaching messages with fuzzy-matched identifier suggestions.
- **Content is data, code is generic**: every topic pack is one JSON file in `src/content/packs/` plus one line in `src/content/registry.ts`. No screen or grading logic is topic-aware.
- **Spaced repetition** (`src/lib/srs.ts`): full SM-2; missed questions resurface right before you'd forget them.

## Content pipeline

Questions never ship with hand-typed expected results:

```bash
# Generate/refresh expectedResult from each referenceSolution + lint the pack
npx tsx scripts/validate-pack.ts src/content/packs/<pack>.json

# Judge unit tests (comparison, errors, timeout, equivalence)
npx tsx scripts/test-judge.ts

# Regression: every reference solution must pass the judge in every pack
npx tsx scripts/test-packs.ts
```

## Development

```bash
npm install
npx expo start        # dev server (web preview works; ads/IAP are no-op stubs)
npx tsc --noEmit      # typecheck
npx expo lint         # lint (React Compiler rules enabled)
```

Native features (`expo-sqlite` judge on device, AdMob, expo-iap) require a dev build:

```bash
npx eas build --profile development --platform android
```

## Monetization

Single $2.99 non-consumable Pro unlock (`expo-iap`), rewarded ads for temporary 24h pack unlocks, banner/interstitial via `react-native-google-mobile-ads` (pinned 15.8.0, `kotlinVersion=2.1.0`). Mock Interview mode and cross-topic review are Pro-only and intentionally never ad-unlockable (enforced in `src/lib/access.ts`).
