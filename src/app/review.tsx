/**
 * Review queue (§6.8): SM-2-due questions across reviewable packs. The
 * pack-id restriction (free-only unless Pro) is applied by
 * useReviewablePackIds — the §8 hard rule lives there, not here.
 */
import { router, useFocusEffect } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { Badge, Button, Card, EmptyState, Row, Screen, ScreenTitle } from '@/components/ui';
import { findQuestion } from '@/content/registry';
import { useIsPro, useReviewablePackIds } from '@/lib/access';
import { getDueQuestions } from '@/lib/srs';
import { useAppStore } from '@/store/app-store';

interface DueItem {
  packId: string;
  questionId: string;
  prompt: string;
  packTitle: string;
  overdueDays: number;
}

export default function ReviewScreen() {
  const db = useSQLiteContext();
  const packIds = useReviewablePackIds();
  const isPro = useIsPro();
  const setReviewQueue = useAppStore((s) => s.setReviewQueue);
  const [items, setItems] = useState<DueItem[] | null>(null);

  useFocusEffect(
    useCallback(() => {
      let cancelled = false;
      (async () => {
        const now = Date.now();
        const due = await getDueQuestions(db, packIds, now);
        const out: DueItem[] = [];
        for (const d of due) {
          const found = findQuestion(d.questionId);
          if (!found) continue; // question removed in a pack update
          out.push({
            packId: d.packId,
            questionId: d.questionId,
            prompt: found.question.prompt,
            packTitle: found.pack.title,
            overdueDays: Math.floor((now - d.dueAt) / 86_400_000),
          });
        }
        if (!cancelled) setItems(out);
      })();
      return () => {
        cancelled = true;
      };
    }, [db, packIds])
  );

  function startSession() {
    if (!items || items.length === 0) return;
    setReviewQueue(items.map((i) => ({ packId: i.packId, questionId: i.questionId })));
    router.push({
      pathname: '/practice',
      params: { packId: items[0].packId, questionId: items[0].questionId, mode: 'review' },
    });
  }

  return (
    <Screen>
      <ScreenTitle
        back
        title="Review queue"
        subtitle={
          isPro
            ? 'Spaced repetition across all your topics.'
            : 'Free pack reviews — Pro unlocks cross-topic repetition.'
        }
      />
      {items === null ? null : items.length === 0 ? (
        <EmptyState
          title="All caught up"
          body="Questions you've practiced come back here right when you're about to forget them."
        />
      ) : (
        <View className="gap-2 pb-6">
          <Button label={`Start review (${items.length})`} onPress={startSession} />
          {items.map((i) => (
            <Pressable
              key={i.questionId}
              onPress={() => {
                setReviewQueue([{ packId: i.packId, questionId: i.questionId }]);
                router.push({
                  pathname: '/practice',
                  params: { packId: i.packId, questionId: i.questionId, mode: 'review' },
                });
              }}
            >
              <Card className="py-3">
                <Row className="justify-between">
                  <Badge label={i.packTitle} tone="slate" />
                  {i.overdueDays > 0 && (
                    <Text className="text-xs text-amber">{i.overdueDays}d overdue</Text>
                  )}
                </Row>
                <Text numberOfLines={2} className="mt-2 text-sm text-ink">
                  {i.prompt}
                </Text>
              </Card>
            </Pressable>
          ))}
        </View>
      )}
    </Screen>
  );
}
