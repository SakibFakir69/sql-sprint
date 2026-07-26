/**
 * Pack registry — the ONLY file touched when adding a topic (§2).
 * Metro requires static `require` paths, so each bundled pack is one line here.
 * Loader, screens, judge, grading and scoring are fully generic.
 */
import type { ContentPack, Question } from '@/types/content';

const packModules: Record<string, ContentPack> = {
  'select-filtering': require('./packs/select-filtering.json'),
  joins: require('./packs/joins.json'),
  aggregations: require('./packs/aggregations.json'),
  subqueries: require('./packs/subqueries.json'),
  'window-functions': require('./packs/window-functions.json'),
  'interview-sets': require('./packs/interview-sets.json'),
};

/** Display order = authoring order here (free pack first). */
export function getAllPacks(): ContentPack[] {
  return Object.values(packModules);
}

export function getPack(packId: string): ContentPack {
  const pack = packModules[packId];
  if (!pack) throw new Error(`Unknown content pack: ${packId}`);
  return pack;
}

export function getQuestion(packId: string, questionId: string): Question {
  const q = getPack(packId).questions.find((x) => x.id === questionId);
  if (!q) throw new Error(`Unknown question: ${packId}/${questionId}`);
  return q;
}

/** Reverse lookup across packs, for SRS/bookmark lists that store bare ids. */
export function findQuestion(questionId: string): { pack: ContentPack; question: Question } | null {
  for (const pack of getAllPacks()) {
    const question = pack.questions.find((q) => q.id === questionId);
    if (question) return { pack, question };
  }
  return null;
}
