/**
 * Practice screen (§6.4): prompt, collapsible schema viewer, syntax-
 * highlighted editor, Run, and the 3-step hint ladder. On Run the judge
 * executes against a fresh :memory: scratch DB, the attempt + SRS + streak
 * are recorded, and the outcome is handed to the Result screen via the store.
 */
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, Text, View } from 'react-native';

import { QueryEditor } from '@/components/query-editor';
import { SchemaViewer } from '@/components/schema-viewer';
import { AdBanner } from '@/components/ad-banner';
import { Badge, Button, Card, Row, Screen, ScreenTitle } from '@/components/ui';
import { getPack } from '@/content/registry';
import {
  getQuestionStats,
  isBookmarked,
  markTodayCompleted,
  recordAttempt,
  toggleBookmark,
} from '@/db/progress';
import { useIsPro } from '@/lib/access';
import { showRewardedAd } from '@/lib/ads';
import { judgeQuery, seedScratchDb } from '@/lib/judge';
import { planStreakNudge } from '@/lib/notifications';
import { openScratchDb } from '@/lib/scratch-db';
import { outcomeQuality, updateSrs } from '@/lib/srs';
import { useAppStore } from '@/store/app-store';

export default function PracticeScreen() {
  const { packId, questionId, mode } = useLocalSearchParams<{
    packId: string;
    questionId: string;
    mode?: 'practice' | 'review';
  }>();
  const pack = getPack(packId);
  const question = pack.questions.find((q) => q.id === questionId);

  if (!question) {
    return (
      <Screen>
        <ScreenTitle back title="Question not found" />
      </Screen>
    );
  }

  // key remounts the body per question, resetting editor/hints without effects.
  return (
    <PracticeBody
      key={question.id}
      pack={pack}
      question={question}
      mode={mode === 'review' ? 'review' : 'practice'}
    />
  );
}

function PracticeBody({
  pack,
  question,
  mode,
}: {
  pack: ReturnType<typeof getPack>;
  question: NonNullable<ReturnType<typeof getPack>['questions'][number]>;
  mode: 'practice' | 'review';
}) {
  const db = useSQLiteContext();
  const setLastRun = useAppStore((s) => s.setLastRun);

  const [sql, setSql] = useState('');
  const [hintLevel, setHintLevel] = useState(0);
  const [running, setRunning] = useState(false);
  const [unlockingHint, setUnlockingHint] = useState(false);
  const [bookmarked, setBookmarked] = useState(false);
  const [schemaOpen, setSchemaOpen] = useState(false);
  const runningRef = useRef(false);
  const questionId = question.id;
  const isPro = useIsPro();

  /**
   * Hints 1-3 are always free. Hint 4 reveals the reference solution and is
   * §8-gated: Pro sees it instantly, free tier watches a rewarded ad (per
   * question — no persistence, so the cost repeats on the next question).
   */
  async function nextHint() {
    if (hintLevel < 3) {
      setHintLevel((h) => h + 1);
      return;
    }
    if (hintLevel > 3 || unlockingHint) return;
    if (isPro) {
      setHintLevel(4);
      return;
    }
    setUnlockingHint(true);
    try {
      const earned = await showRewardedAd();
      if (earned) setHintLevel(4);
      else Alert.alert('Solution locked', 'The ad has to finish before the solution is revealed.');
    } finally {
      setUnlockingHint(false);
    }
  }

  useFocusEffect(
    useCallback(() => {
      let cancelled = false;
      isBookmarked(db, questionId).then((v) => {
        if (!cancelled) setBookmarked(v);
      });
      return () => {
        cancelled = true;
      };
    }, [db, questionId])
  );

  async function run() {
    if (runningRef.current || !question) return;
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
      const stats = await getQuestionStats(db, question.id);
      await recordAttempt(db, {
        questionId: question.id,
        packId: pack.id,
        submittedSql: sql,
        passed,
        attemptedAt: now,
        hintLevelUsed: hintLevel,
      });
      await updateSrs(db, {
        questionId: question.id,
        packId: pack.id,
        quality: outcomeQuality(passed, hintLevel, stats.attempted === 0),
        nowMs: now,
      });
      if (passed) {
        await markTodayCompleted(db, now);
        planStreakNudge(db); // cancels tonight's nudge — today is done
      }

      setLastRun({
        packId: pack.id,
        question,
        submittedSql: sql,
        outcome,
        hintLevelUsed: hintLevel,
        mode,
      });
      router.push('/result');
    } finally {
      runningRef.current = false;
      setRunning(false);
    }
  }

  const qIndex = pack.questions.findIndex((q) => q.id === question.id);

  return (
    <Screen footer={<AdBanner />}>
      <ScreenTitle
        back
        title={pack.title}
        subtitle={`Question ${qIndex + 1} of ${pack.questions.length}`}
      />
      <View className="gap-3 pb-6">
        <Card>
          <Row className="justify-between">
            <Badge
              label={question.difficulty}
              tone={
                question.difficulty === 'easy'
                  ? 'correct'
                  : question.difficulty === 'medium'
                    ? 'amber'
                    : 'wrong'
              }
            />
            <Pressable
              hitSlop={8}
              onPress={async () => {
                setBookmarked(await toggleBookmark(db, question.id, Date.now()));
              }}
            >
              <Text className="text-xl">{bookmarked ? '★' : '☆'}</Text>
            </Pressable>
          </Row>
          <Text className="mt-2 text-base leading-6 text-ink">{question.prompt}</Text>
        </Card>

        <Pressable
          onPress={() => setSchemaOpen((v) => !v)}
          className="flex-row items-center justify-between rounded-xl bg-primarySoft px-3 py-2.5 active:opacity-70"
        >
          <Text className="text-sm font-semibold text-primary">
            {schemaOpen ? 'Hide schema' : 'Show schema & sample data'}
          </Text>
          <Text className="text-primary">{schemaOpen ? '▾' : '▸'}</Text>
        </Pressable>
        {schemaOpen && <SchemaViewer tables={pack.schema.tables} />}

        <QueryEditor value={sql} onChange={setSql} editable={!running} />

        <Row className="gap-2">
          <View className="flex-1">
            <Button
              label={
                hintLevel >= 4
                  ? 'Solution shown'
                  : hintLevel === 3
                    ? isPro
                      ? 'Show solution'
                      : 'Solution (watch ad)'
                    : `Hint (${hintLevel}/3)`
              }
              variant="secondary"
              disabled={hintLevel >= 4 || unlockingHint}
              onPress={nextHint}
            />
          </View>
          <View className="flex-1">
            {running ? (
              <View className="items-center justify-center rounded-xl bg-primary px-4 py-3">
                <ActivityIndicator color="white" />
              </View>
            ) : (
              <Button label="Run ▶" onPress={run} disabled={sql.trim().length === 0} />
            )}
          </View>
        </Row>

        {hintLevel > 0 && (
          <View className="gap-2">
            {question.hints.slice(0, Math.min(3, hintLevel)).map((h, i) => (
              <View key={i} className="rounded-xl bg-amberSoft p-3">
                <Text className="text-sm text-amber">
                  Hint {i + 1}: {h}
                </Text>
              </View>
            ))}
            {/* §8 hint 4: the near-solution itself. */}
            {hintLevel >= 4 && (
              <View className="rounded-xl bg-amberSoft p-3">
                <Text className="text-sm font-semibold text-amber">Hint 4: one correct solution</Text>
                <Text className="mt-1 font-mono text-xs text-amber">{question.referenceSolution}</Text>
                <Text className="mt-2 text-xs text-amber">
                  Other queries can pass too — grading compares output, not text.
                </Text>
              </View>
            )}
          </View>
        )}
      </View>
    </Screen>
  );
}
