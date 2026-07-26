/**
 * Home (§6.2): streak counter, continue CTA, due-for-review count, pack
 * progress bars. Re-queries on focus so returning from practice refreshes.
 */
import { router, useFocusEffect } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { Badge, Button, Card, ProgressBar, Row, Screen } from '@/components/ui';
import { getAllPacks } from '@/content/registry';
import { getCurrentStreak, getPassedQuestionIds, hasPracticedToday } from '@/db/progress';
import { useReviewablePackIds } from '@/lib/access';
import { getDueCount } from '@/lib/srs';

interface HomeData {
  streak: number;
  practicedToday: boolean;
  dueCount: number;
  packs: { id: string; title: string; done: number; total: number }[];
  next: { packId: string; questionId: string } | null;
}

export default function HomeScreen() {
  const db = useSQLiteContext();
  const reviewablePackIds = useReviewablePackIds();
  const [data, setData] = useState<HomeData | null>(null);

  useFocusEffect(
    useCallback(() => {
      let cancelled = false;
      (async () => {
        const now = Date.now();
        const [streak, practicedToday, dueCount] = await Promise.all([
          getCurrentStreak(db, now),
          hasPracticedToday(db, now),
          getDueCount(db, reviewablePackIds, now),
        ]);
        const packs = [];
        let next: HomeData['next'] = null;
        for (const pack of getAllPacks()) {
          const passed = await getPassedQuestionIds(db, pack.id);
          packs.push({
            id: pack.id,
            title: pack.title,
            done: passed.size,
            total: pack.questions.length,
          });
          if (!next) {
            const unfinished = pack.questions.find((q) => !passed.has(q.id));
            if (unfinished) next = { packId: pack.id, questionId: unfinished.id };
          }
        }
        if (!cancelled) setData({ streak, practicedToday, dueCount, packs, next });
      })();
      return () => {
        cancelled = true;
      };
    }, [db, reviewablePackIds])
  );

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
              <Text className="text-4xl font-bold text-ink">
                🔥 {data.streak}
              </Text>
              <Text className="mt-1 text-sm text-slate">
                day streak{data.practicedToday ? ' — practiced today ✓' : ''}
              </Text>
            </View>
            {!data.practicedToday && (
              <Badge label="Practice today to keep it" tone="amber" />
            )}
          </Row>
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
            <Button
              label="Progress"
              variant="secondary"
              onPress={() => router.push('/progress')}
            />
          </View>
          <View className="flex-1">
            <Button
              label="Bookmarks"
              variant="secondary"
              onPress={() => router.push('/bookmarks')}
            />
          </View>
        </Row>

        <Button
          label="Mock Interview"
          variant="secondary"
          onPress={() => router.push('/mock-intro')}
        />
      </View>
    </Screen>
  );
}
