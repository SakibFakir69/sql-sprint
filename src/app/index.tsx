/**
 * Home (§6.2): streak counter (with §8 streak-freeze), continue CTA aimed at
 * the skill-level's recommended pack, due-for-review count, pack progress
 * bars. Re-queries on focus so returning from practice refreshes.
 */
import { router, useFocusEffect } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useState } from 'react';
import { Alert, Pressable, Text, View } from 'react-native';

import { Badge, Button, Card, ProgressBar, Row, Screen } from '@/components/ui';
import { getAllPacks } from '@/content/registry';
import {
  applyStreakFreeze,
  getCurrentStreak,
  getFreezableStreak,
  getPassedQuestionIds,
  getTempUnlockUntil,
  hasPracticedToday,
  localDateKey,
} from '@/db/progress';
import { getSetting, setSetting } from '@/db/schema';
import { useIsPro, useReviewablePackIds } from '@/lib/access';
import { showRewardedAd } from '@/lib/ads';
import { getDueCount } from '@/lib/srs';
import { useAppStore, type SkillLevel } from '@/store/app-store';

interface HomeData {
  streak: number;
  practicedToday: boolean;
  freezable: number;
  freezeUsedToday: boolean;
  dueCount: number;
  packs: { id: string; title: string; done: number; total: number }[];
  next: { packId: string; questionId: string } | null;
}

/** Recommended starting order per onboarding skill level (§6.1). */
function packOrderFor(skill: SkillLevel | null): string[] {
  const all = getAllPacks().map((p) => p.id);
  const preferred =
    skill === 'interview-prep'
      ? ['interview-sets', 'joins', 'aggregations']
      : skill === 'some-experience'
        ? ['joins', 'aggregations', 'select-filtering']
        : ['select-filtering'];
  return [...preferred.filter((id) => all.includes(id)), ...all.filter((id) => !preferred.includes(id))];
}

export default function HomeScreen() {
  const db = useSQLiteContext();
  const isPro = useIsPro();
  const skillLevel = useAppStore((s) => s.skillLevel);
  const reviewablePackIds = useReviewablePackIds();
  const [data, setData] = useState<HomeData | null>(null);
  const [freezing, setFreezing] = useState(false);

  const reload = useCallback(() => {
    let cancelled = false;
    (async () => {
      const now = Date.now();
      const [streak, practicedToday, freezable, lastFreeze, dueCount] = await Promise.all([
        getCurrentStreak(db, now),
        hasPracticedToday(db, now),
        getFreezableStreak(db, now),
        getSetting(db, 'lastFreezeDate'),
        getDueCount(db, reviewablePackIds, now),
      ]);
      const byId = new Map(getAllPacks().map((p) => [p.id, p]));
      const packs = [];
      const passedByPack = new Map<string, Set<string>>();
      for (const pack of getAllPacks()) {
        const passed = await getPassedQuestionIds(db, pack.id);
        passedByPack.set(pack.id, passed);
        packs.push({ id: pack.id, title: pack.title, done: passed.size, total: pack.questions.length });
      }
      // "Continue" targets the first unfinished question in skill-recommended
      // order, skipping packs the user can't open right now.
      let next: HomeData['next'] = null;
      for (const id of packOrderFor(skillLevel)) {
        const pack = byId.get(id)!;
        if (pack.tier === 'pro' && !isPro) {
          const until = await getTempUnlockUntil(db, id);
          if (!until || until <= now) continue;
        }
        const unfinished = pack.questions.find((q) => !passedByPack.get(id)!.has(q.id));
        if (unfinished) {
          next = { packId: id, questionId: unfinished.id };
          break;
        }
      }
      if (!cancelled)
        setData({
          streak,
          practicedToday,
          freezable,
          freezeUsedToday: lastFreeze === localDateKey(now),
          dueCount,
          packs,
          next,
        });
    })();
    return () => {
      cancelled = true;
    };
  }, [db, reviewablePackIds, skillLevel, isPro]);

  useFocusEffect(reload);

  async function freeze() {
    if (!data || freezing) return;
    setFreezing(true);
    try {
      const now = Date.now();
      if (!isPro) {
        // §8: free tier gets ONE ad-gated freeze per day.
        if (data.freezeUsedToday) {
          Alert.alert(
            'Freeze already used today',
            'Free accounts get one streak freeze per day. Pro users freeze without limits.'
          );
          return;
        }
        const earned = await showRewardedAd();
        if (!earned) {
          Alert.alert('No freeze applied', 'The ad has to finish before the freeze is granted.');
          return;
        }
        await setSetting(db, 'lastFreezeDate', localDateKey(now));
      }
      await applyStreakFreeze(db, now);
      Alert.alert('Streak frozen 🧊', `Your ${data.freezable}-day streak is safe. Practice today to keep it growing!`);
      reload();
    } finally {
      setFreezing(false);
    }
  }

  if (!data) return <Screen>{null}</Screen>;

  return (
    <Screen>
      <View className="mt-2 gap-4">
        <Row className="justify-between">
          <Text className="text-2xl font-bold text-ink">SQLSprint</Text>
          <Pressable onPress={() => router.push('/settings')} hitSlop={8}>
            <Text className="text-xl">⚙️</Text>
          </Pressable>
        </Row>

        <Card>
          <Row className="justify-between">
            <View>
              <Text className="text-4xl font-bold text-ink">🔥 {data.streak}</Text>
              <Text className="mt-1 text-sm text-slate">
                day streak{data.practicedToday ? ' — practiced today ✓' : ''}
              </Text>
            </View>
            {!data.practicedToday && data.streak > 0 && (
              <Badge label="Practice today to keep it" tone="amber" />
            )}
          </Row>
          {data.freezable > 0 && (
            <View className="mt-3 border-t border-line pt-3">
              <Text className="text-sm text-ink">
                You missed yesterday — your {data.freezable}-day streak is about to melt.
              </Text>
              <View className="mt-2">
                <Button
                  label={
                    freezing
                      ? 'Freezing…'
                      : isPro
                        ? 'Freeze streak 🧊'
                        : 'Watch an ad to freeze 🧊'
                  }
                  variant="secondary"
                  disabled={freezing}
                  onPress={freeze}
                />
              </View>
            </View>
          )}
        </Card>

        {data.next && (
          <Button
            label="Continue learning →"
            onPress={() =>
              router.push({
                pathname: '/practice',
                params: { packId: data.next!.packId, questionId: data.next!.questionId },
              })
            }
          />
        )}

        <Pressable onPress={() => router.push('/review')}>
          <Card>
            <Row className="justify-between">
              <View>
                <Text className="text-base font-semibold text-ink">Review queue</Text>
                <Text className="mt-0.5 text-sm text-slate">
                  {data.dueCount === 0
                    ? 'Nothing due — nice.'
                    : `${data.dueCount} question${data.dueCount === 1 ? '' : 's'} due`}
                </Text>
              </View>
              {data.dueCount > 0 && <Badge label={String(data.dueCount)} tone="primary" />}
            </Row>
          </Card>
        </Pressable>

        <View className="gap-2">
          <Row className="justify-between">
            <Text className="text-base font-semibold text-ink">Topics</Text>
            <Pressable onPress={() => router.push('/packs')} hitSlop={8}>
              <Text className="text-sm font-semibold text-primary">See all</Text>
            </Pressable>
          </Row>
          {data.packs.map((p) => (
            <Pressable key={p.id} onPress={() => router.push('/packs')}>
              <Card className="py-3">
                <Row className="justify-between">
                  <Text className="text-sm font-semibold text-ink">{p.title}</Text>
                  <Text className="text-xs text-slate">
                    {p.done}/{p.total}
                  </Text>
                </Row>
                <ProgressBar ratio={p.total ? p.done / p.total : 0} style={{ marginTop: 8 }} />
              </Card>
            </Pressable>
          ))}
        </View>

        <Row className="gap-2">
          <View className="flex-1">
            <Button label="Progress" variant="secondary" onPress={() => router.push('/progress')} />
          </View>
          <View className="flex-1">
            <Button label="Bookmarks" variant="secondary" onPress={() => router.push('/bookmarks')} />
          </View>
        </Row>

        <Button label="Mock Interview" variant="secondary" onPress={() => router.push('/mock-intro')} />
      </View>
    </Screen>
  );
}
