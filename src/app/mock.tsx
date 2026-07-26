/**
 * Mock Interview session (§6.6): sequential questions, running countdown,
 * no hints — answers judge inline and advance. The per-question body is
 * keyed on the current index so editor state resets by remount, and the
 * final score renders in-place when the queue (or the clock) runs out.
 */
import { router } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Text, View } from 'react-native';

import { QueryEditor } from '@/components/query-editor';
import { SchemaViewer } from '@/components/schema-viewer';
import { Badge, Button, Card, Row, Screen, ScreenTitle } from '@/components/ui';
import { getPack } from '@/content/registry';
import { markTodayCompleted, recordAttempt } from '@/db/progress';
import { judgeQuery, seedScratchDb } from '@/lib/judge';
import { planStreakNudge } from '@/lib/notifications';
import { openScratchDb } from '@/lib/scratch-db';
import { outcomeQuality, updateSrs } from '@/lib/srs';
import { useAppStore, type MockSession } from '@/store/app-store';

function useCountdown(endAt: number | null): number {
  const [left, setLeft] = useState(() => (endAt ? Math.max(0, endAt - Date.now()) : 0));
  useEffect(() => {
    if (!endAt) return;
    const id = setInterval(() => setLeft(Math.max(0, endAt - Date.now())), 1000);
    return () => clearInterval(id);
  }, [endAt]);
  return left;
}

function fmt(ms: number): string {
  const s = Math.ceil(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

export default function MockScreen() {
  const mock = useAppStore((s) => s.mock);
  const endMock = useAppStore((s) => s.endMock);
  const timeLeft = useCountdown(mock ? mock.startedAt + mock.timeLimitMs : null);

  if (!mock) {
    return (
      <Screen>
        <View className="flex-1 items-center justify-center">
          <Button label="Back to home" onPress={() => router.replace('/')} />
        </View>
      </Screen>
    );
  }

  const finished = mock.currentIndex >= mock.questionIds.length || timeLeft === 0;
  if (finished) {
    const total = mock.questionIds.length;
    const pct = total ? Math.round((mock.correct / total) * 100) : 0;
    return (
      <Screen>
        <ScreenTitle title="Interview complete" />
        <View className="gap-3 pb-6">
          <Card className="items-center py-8">
            <Text className="text-5xl font-bold text-ink">{pct}%</Text>
            <Text className="mt-2 text-sm text-slate">
              {mock.correct} of {total} correct
              {timeLeft === 0 && mock.currentIndex < total ? ' — time ran out' : ''}
            </Text>
          </Card>
          {/* Per-question results (§6.6): unanswered questions show as skipped. */}
          <Card>
            {mock.questionIds.map((key, i) => {
              const [packId, questionId] = key.split(':');
              const pack = getPack(packId);
              const question = pack.questions.find((q) => q.id === questionId);
              const outcome = i < mock.results.length ? mock.results[i] : null;
              return (
                <Row key={key} className={`justify-between gap-3 py-1.5 ${i > 0 ? 'border-t border-line/50' : ''}`}>
                  <Text numberOfLines={1} className="flex-1 text-sm text-ink">
                    {i + 1}. {question?.prompt ?? questionId}
                  </Text>
                  <Badge
                    label={outcome === null ? 'skipped' : outcome ? '✓' : '✗'}
                    tone={outcome === null ? 'slate' : outcome ? 'correct' : 'wrong'}
                  />
                </Row>
              );
            })}
          </Card>
          <Text className="text-center text-sm text-slate">
            Missed questions have been scheduled into your review queue.
          </Text>
          <Button
            label="Done"
            onPress={() => {
              endMock();
              router.replace('/');
            }}
          />
        </View>
      </Screen>
    );
  }

  return <MockQuestion key={mock.currentIndex} mock={mock} timeLeft={timeLeft} />;
}

function MockQuestion({ mock, timeLeft }: { mock: MockSession; timeLeft: number }) {
  const db = useSQLiteContext();
  const advanceMock = useAppStore((s) => s.advanceMock);
  const endMock = useAppStore((s) => s.endMock);

  const [sql, setSql] = useState('');
  const [running, setRunning] = useState(false);
  const runningRef = useRef(false);

  const [packId, questionId] = mock.questionIds[mock.currentIndex].split(':');
  const pack = getPack(packId);
  const question = pack.questions.find((q) => q.id === questionId)!;

  async function submit() {
    if (runningRef.current) return;
    runningRef.current = true;
    setRunning(true);
    try {
      const scratch = await openScratchDb();
      let outcome;
      try {
        await seedScratchDb(scratch, pack.schema.tables);
        outcome = await judgeQuery(scratch, question, pack.schema.tables, sql);
      } finally {
        scratch.close().catch(() => {});
      }
      const now = Date.now();
      const passed = outcome.status === 'ran' && outcome.comparison.passed;
      await recordAttempt(db, {
        questionId: question.id,
        packId: pack.id,
        submittedSql: sql,
        passed,
        attemptedAt: now,
        hintLevelUsed: 0,
      });
      // Mock answers still train the SRS scheduler; hints are n/a here.
      await updateSrs(db, {
        questionId: question.id,
        packId: pack.id,
        quality: outcomeQuality(passed, 0, false),
        nowMs: now,
      });
      if (passed) {
        await markTodayCompleted(db, now);
        planStreakNudge(db);
      }
      advanceMock(passed);
    } finally {
      runningRef.current = false;
      setRunning(false);
    }
  }

  return (
    <Screen>
      <ScreenTitle title={`Question ${mock.currentIndex + 1} / ${mock.questionIds.length}`} />
      <View className="gap-3 pb-6">
        <Row className="justify-between">
          <Badge label={pack.title} tone="slate" />
          <Badge label={`⏱ ${fmt(timeLeft)}`} tone={timeLeft < 60_000 ? 'wrong' : 'primary'} />
        </Row>
        <Card>
          <Text className="text-base leading-6 text-ink">{question.prompt}</Text>
        </Card>
        <SchemaViewer tables={pack.schema.tables} />
        <QueryEditor value={sql} onChange={setSql} editable={!running} />
        {running ? (
          <View className="items-center justify-center rounded-xl bg-primary px-4 py-3">
            <ActivityIndicator color="white" />
          </View>
        ) : (
          <Button label="Submit answer" onPress={submit} disabled={sql.trim().length === 0} />
        )}
        <Button
          label="Abandon interview"
          variant="ghost"
          onPress={() => {
            endMock();
            router.replace('/');
          }}
        />
      </View>
    </Screen>
  );
}
