/**
 * Mock Interview pre-session screen (§6.6). Pro-only, never ad-unlockable —
 * the gate checks useIsPro() directly and routes everyone else to the paywall.
 */
import { router } from 'expo-router';
import { Text, View } from 'react-native';

import { Button, Card, Row, Screen, ScreenTitle } from '@/components/ui';
import { getAllPacks } from '@/content/registry';
import { useIsPro } from '@/lib/access';
import { useAppStore } from '@/store/app-store';

const QUESTION_COUNT = 8;
const TIME_LIMIT_MS = 20 * 60_000;

export default function MockIntroScreen() {
  const isPro = useIsPro();
  const startMock = useAppStore((s) => s.startMock);

  function start() {
    if (!isPro) {
      router.push({ pathname: '/paywall', params: { feature: 'mock' } });
      return;
    }
    // Draw a mixed-difficulty sample across all packs (content-agnostic).
    const pool = getAllPacks().flatMap((p) => p.questions.map((q) => ({ packId: p.id, q })));
    const shuffled = [...pool].sort(() => Math.random() - 0.5).slice(0, QUESTION_COUNT);
    if (shuffled.length === 0) return;
    startMock({
      packId: shuffled[0].packId,
      questionIds: shuffled.map((s) => `${s.packId}:${s.q.id}`),
      currentIndex: 0,
      correct: 0,
      results: [],
      startedAt: Date.now(),
      timeLimitMs: TIME_LIMIT_MS,
    });
    router.push('/mock');
  }

  return (
    <Screen>
      <ScreenTitle back title="Mock Interview" subtitle="Timed. No hints. Like the real thing." />
      <View className="gap-3">
        <Card>
          <Row className="justify-between">
            <Text className="text-sm text-slate">Questions</Text>
            <Text className="text-sm font-semibold text-ink">{QUESTION_COUNT}</Text>
          </Row>
          <Row className="mt-2 justify-between">
            <Text className="text-sm text-slate">Time limit</Text>
            <Text className="text-sm font-semibold text-ink">{TIME_LIMIT_MS / 60_000} minutes</Text>
          </Row>
          <Row className="mt-2 justify-between">
            <Text className="text-sm text-slate">Hints</Text>
            <Text className="text-sm font-semibold text-ink">None</Text>
          </Row>
        </Card>
        <Text className="text-sm leading-6 text-slate">
          Questions are drawn from every topic. You&apos;ll see your score and per-question results at
          the end — wrong answers feed your review queue.
        </Text>
        <Button label={isPro ? 'Start interview' : 'Unlock with Pro'} onPress={start} />
      </View>
    </Screen>
  );
}
