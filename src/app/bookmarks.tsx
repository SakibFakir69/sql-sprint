/**
 * Bookmarks (§6.9): user-flagged questions for manual revisit.
 */
import { router, useFocusEffect } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { Badge, Card, EmptyState, Row, Screen, ScreenTitle } from '@/components/ui';
import { findQuestion } from '@/content/registry';
import { getBookmarkedIds } from '@/db/progress';

interface BookmarkItem {
  packId: string;
  questionId: string;
  prompt: string;
  packTitle: string;
}

export default function BookmarksScreen() {
  const db = useSQLiteContext();
  const [items, setItems] = useState<BookmarkItem[] | null>(null);

  useFocusEffect(
    useCallback(() => {
      let cancelled = false;
      (async () => {
        const ids = await getBookmarkedIds(db);
        const out: BookmarkItem[] = [];
        for (const id of ids) {
          const found = findQuestion(id);
          if (!found) continue;
          out.push({
            packId: found.pack.id,
            questionId: id,
            prompt: found.question.prompt,
            packTitle: found.pack.title,
          });
        }
        if (!cancelled) setItems(out);
      })();
      return () => {
        cancelled = true;
      };
    }, [db])
  );

  return (
    <Screen>
      <ScreenTitle back title="Bookmarks" subtitle="Questions you starred to come back to." />
      {items === null ? null : items.length === 0 ? (
        <EmptyState
          title="No bookmarks yet"
          body="Tap the ☆ on any question to save it here for later."
        />
      ) : (
        <View className="gap-2 pb-6">
          {items.map((i) => (
            <Pressable
              key={i.questionId}
              onPress={() =>
                router.push({
                  pathname: '/practice',
                  params: { packId: i.packId, questionId: i.questionId },
                })
              }
            >
              <Card className="py-3">
                <Row className="justify-between">
                  <Badge label={i.packTitle} tone="slate" />
                  <Text className="text-amber">★</Text>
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
