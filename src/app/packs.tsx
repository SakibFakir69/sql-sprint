/**
 * Pack selector (§6.3): packs with progress %, lock state, and unlock CTAs.
 * Rewarded-ad wiring lands in step 8 — the "Watch ad" path currently routes
 * to the paywall which explains both options.
 */
import { router, useFocusEffect } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { Badge, Card, ProgressBar, Row, Screen, ScreenTitle } from '@/components/ui';
import { getAllPacks } from '@/content/registry';
import { getPassedQuestionIds, getTempUnlockUntil } from '@/db/progress';
import { useIsPro } from '@/lib/access';

interface PackRow {
  id: string;
  title: string;
  tier: 'free' | 'pro';
  done: number;
  total: number;
  /** Hours left on a temp unlock as of load time; null = no active unlock. */
  tempHoursLeft: number | null;
  firstUnpassedId: string | null;
}

export default function PacksScreen() {
  const db = useSQLiteContext();
  const isPro = useIsPro();
  const [rows, setRows] = useState<PackRow[]>([]);

  useFocusEffect(
    useCallback(() => {
      let cancelled = false;
      (async () => {
        const now = Date.now();
        const out: PackRow[] = [];
        for (const pack of getAllPacks()) {
          const passed = await getPassedQuestionIds(db, pack.id);
          const until = pack.tier === 'pro' ? await getTempUnlockUntil(db, pack.id) : null;
          out.push({
            id: pack.id,
            title: pack.title,
            tier: pack.tier,
            done: passed.size,
            total: pack.questions.length,
            tempHoursLeft:
              until !== null && until > now
                ? Math.max(1, Math.round((until - now) / 3_600_000))
                : null,
            firstUnpassedId: pack.questions.find((q) => !passed.has(q.id))?.id ?? null,
          });
        }
        if (!cancelled) setRows(out);
      })();
      return () => {
        cancelled = true;
      };
    }, [db])
  );

  function open(row: PackRow) {
    const unlocked = row.tier === 'free' || isPro || row.tempHoursLeft !== null;
    if (!unlocked) {
      router.push({ pathname: '/paywall', params: { packId: row.id } });
      return;
    }
    const questionId = row.firstUnpassedId;
    if (!questionId) return; // pack fully complete; progress screen covers this
    router.push({ pathname: '/practice', params: { packId: row.id, questionId } });
  }

  return (
    <Screen>
      <ScreenTitle back title="Topics" subtitle="Work through packs in any order." />
      <View className="gap-2">
        {rows.map((row) => {
          const unlocked = row.tier === 'free' || isPro || row.tempHoursLeft !== null;
          return (
            <Pressable key={row.id} onPress={() => open(row)}>
              <Card>
                <Row className="justify-between">
                  <Text className="text-base font-semibold text-ink">{row.title}</Text>
                  {row.tier === 'free' ? (
                    <Badge label="Free" tone="correct" />
                  ) : isPro ? (
                    <Badge label="Pro" tone="primary" />
                  ) : row.tempHoursLeft !== null ? (
                    <Badge label={`Unlocked ${row.tempHoursLeft}h left`} tone="amber" />
                  ) : (
                    <Badge label="🔒 Locked" tone="slate" />
                  )}
                </Row>
                <Row className="mt-2 justify-between">
                  <View className="flex-1 pr-3">
                    <ProgressBar ratio={row.total ? row.done / row.total : 0} />
                  </View>
                  <Text className="text-xs text-slate">
                    {row.done}/{row.total}
                  </Text>
                </Row>
                {!unlocked && (
                  <Text className="mt-2 text-xs text-slate">
                    Watch an ad for 24h access, or unlock everything with Pro →
                  </Text>
                )}
              </Card>
            </Pressable>
          );
        })}
      </View>
    </Screen>
  );
}
