/**
 * Progress/Readiness (§6.7): per-topic mastery bars + weak-tag callouts.
 * Tag accuracy joins attempt outcomes against pack question tags — the DB
 * stays topic-agnostic (§2).
 */
import { router, useFocusEffect } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useState } from 'react';
import { Text, View } from 'react-native';

import { Button, Card, ProgressBar, Row, Screen, ScreenTitle } from '@/components/ui';
import { getAllPacks } from '@/content/registry';
import { getAttemptOutcomes, getPassedQuestionIds } from '@/db/progress';
import { useIsPro } from '@/lib/access';

interface TagStat {
  tag: string;
  attempted: number;
  passRate: number;
}
interface PackStat {
  id: string;
  title: string;
  done: number;
  total: number;
}

const WEAK_THRESHOLD = 0.6;
const MIN_ATTEMPTS = 3;

export default function ProgressScreen() {
  const db = useSQLiteContext();
  const isPro = useIsPro();
  const [packStats, setPackStats] = useState<PackStat[]>([]);
  const [weakTags, setWeakTags] = useState<TagStat[]>([]);

  useFocusEffect(
    useCallback(() => {
      let cancelled = false;
      (async () => {
        // §8: weak-pattern detection is Pro-only and never ad-unlockable, so
        // the tag aggregation is skipped entirely for free users.
        const packs: PackStat[] = [];
        const tagByQuestion = new Map<string, string[]>();
        for (const pack of getAllPacks()) {
          const passed = await getPassedQuestionIds(db, pack.id);
          packs.push({
            id: pack.id,
            title: pack.title,
            done: passed.size,
            total: pack.questions.length,
          });
          for (const q of pack.questions) tagByQuestion.set(q.id, q.tags);
        }

        if (!isPro) {
          if (!cancelled) {
            setPackStats(packs);
            setWeakTags([]);
          }
          return;
        }

        const outcomes = await getAttemptOutcomes(db);
        const agg = new Map<string, { attempted: number; passed: number }>();
        for (const o of outcomes) {
          for (const tag of tagByQuestion.get(o.questionId) ?? []) {
            const s = agg.get(tag) ?? { attempted: 0, passed: 0 };
            s.attempted++;
            if (o.passed) s.passed++;
            agg.set(tag, s);
          }
        }
        const weak = [...agg.entries()]
          .map(([tag, s]) => ({ tag, attempted: s.attempted, passRate: s.passed / s.attempted }))
          .filter((t) => t.attempted >= MIN_ATTEMPTS && t.passRate < WEAK_THRESHOLD)
          .sort((a, b) => a.passRate - b.passRate)
          .slice(0, 5);

        if (!cancelled) {
          setPackStats(packs);
          setWeakTags(weak);
        }
      })();
      return () => {
        cancelled = true;
      };
    }, [db, isPro])
  );

  return (
    <Screen>
      <ScreenTitle back title="Progress" subtitle="Mastery per topic, weak areas to target." />
      <View className="gap-3 pb-6">
        {!isPro && (
          <Card className="border-primary/40">
            <Text className="text-sm font-bold text-ink">Weak-pattern detection</Text>
            <Text className="mt-1 text-sm text-slate">
              Pro tracks accuracy per SQL pattern — self-joins, GROUP BY, window frames — and tells
              you exactly which ones to drill.
            </Text>
            <View className="mt-3">
              <Button label="Unlock with Pro" onPress={() => router.push('/paywall')} />
            </View>
          </Card>
        )}
        {isPro && weakTags.length > 0 && (
          <Card className="border-amber/40">
            <Text className="text-sm font-bold text-amber">Weak areas</Text>
            {weakTags.map((t) => (
              <Row key={t.tag} className="mt-2 justify-between">
                <Text className="text-sm text-ink">{t.tag}</Text>
                <Text className="text-xs text-slate">
                  {Math.round(t.passRate * 100)}% accuracy — practice more
                </Text>
              </Row>
            ))}
          </Card>
        )}
        {isPro && weakTags.length === 0 && (
          <Card>
            <Text className="text-sm font-bold text-ink">Weak areas</Text>
            <Text className="mt-1 text-sm text-slate">
              Nothing flagged yet — a pattern needs {MIN_ATTEMPTS} attempts before it can be called
              weak.
            </Text>
          </Card>
        )}
        {packStats.map((p) => (
          <Card key={p.id} className="py-3">
            <Row className="justify-between">
              <Text className="text-sm font-semibold text-ink">{p.title}</Text>
              <Text className="text-xs text-slate">
                {p.total === 0 ? '—' : `${Math.round((p.done / p.total) * 100)}%`}
              </Text>
            </Row>
            <ProgressBar ratio={p.total ? p.done / p.total : 0} style={{ marginTop: 8 }} />
          </Card>
        ))}
      </View>
    </Screen>
  );
}
