/**
 * Result/Diff screen (§6.5): pass/fail banner, diff table with mismatch
 * highlighting, cause hint (§5.5), friendly error translation (§5.3),
 * explanation, and Try again / Next actions.
 */
import { router } from 'expo-router';
import { Text, View } from 'react-native';

import { ResultDiff } from '@/components/result-diff';
import { Button, Card, Row, Screen } from '@/components/ui';
import { getPack } from '@/content/registry';
import { maybeShowInterstitial } from '@/lib/ads';
import { useAppStore } from '@/store/app-store';

export default function ResultScreen() {
  const lastRun = useAppStore((s) => s.lastRun);
  const shiftReviewQueue = useAppStore((s) => s.shiftReviewQueue);
  const reviewQueue = useAppStore((s) => s.reviewQueue);

  if (!lastRun) {
    // Deep link or state loss — nothing to show.
    return (
      <Screen>
        <View className="flex-1 items-center justify-center">
          <Button label="Back to home" onPress={() => router.replace('/')} />
        </View>
      </Screen>
    );
  }

  const { packId, question, outcome, mode } = lastRun;
  const pack = getPack(packId);
  const passed = outcome.status === 'ran' && outcome.comparison.passed;

  function tryAgain() {
    router.back();
  }

  async function next() {
    // Between questions is the ONLY interstitial slot (never mid-query);
    // frequency capping happens inside maybeShowInterstitial.
    if (passed) await maybeShowInterstitial();
    if (mode === 'review') {
      shiftReviewQueue();
      const upNext = reviewQueue[1]; // [0] is the question just answered
      if (upNext) {
        router.replace({
          pathname: '/practice',
          params: { packId: upNext.packId, questionId: upNext.questionId, mode: 'review' },
        });
      } else {
        router.replace('/review');
      }
      return;
    }
    const idx = pack.questions.findIndex((q) => q.id === question.id);
    const nextQ = pack.questions[idx + 1];
    if (nextQ) {
      router.replace({
        pathname: '/practice',
        params: { packId, questionId: nextQ.id },
      });
    } else {
      router.replace('/');
    }
  }

  return (
    <Screen>
      <View className="gap-3 py-4 pb-8">
        {/* Banner */}
        <View
          className={`rounded-2xl p-4 ${
            passed ? 'bg-correctSoft' : outcome.status === 'ran' ? 'bg-wrongSoft' : 'bg-amberSoft'
          }`}
        >
          <Text
            className={`text-xl font-bold ${
              passed ? 'text-correct' : outcome.status === 'ran' ? 'text-wrong' : 'text-amber'
            }`}
          >
            {passed
              ? '✓ Correct!'
              : outcome.status === 'error'
                ? 'Query error'
                : outcome.status === 'timeout'
                  ? 'Query timed out'
                  : '✗ Not quite'}
          </Text>
          {outcome.status === 'error' && (
            <Text className="mt-2 text-sm leading-5 text-ink">{outcome.error.friendlyMessage}</Text>
          )}
          {outcome.status === 'timeout' && (
            <Text className="mt-2 text-sm leading-5 text-ink">
              Your query ran longer than 4 seconds — check for accidental cross joins (a JOIN
              without an ON condition multiplies every row by every row).
            </Text>
          )}
          {outcome.status === 'ran' && !passed && outcome.comparison.causeHint && (
            <Text className="mt-2 text-sm leading-5 text-ink">{outcome.comparison.causeHint}</Text>
          )}
        </View>

        {/* Submitted SQL */}
        <Card>
          <Text className="text-xs font-semibold uppercase text-slate">Your query</Text>
          <Text className="mt-1 font-mono text-sm text-ink">{lastRun.submittedSql}</Text>
        </Card>

        {/* Diff */}
        {outcome.status === 'ran' && (
          <ResultDiff
            expected={question.expectedResult}
            actual={outcome.result}
            comparison={outcome.comparison}
          />
        )}

        {/* Explanation once solved */}
        {passed && (
          <Card>
            <Text className="text-xs font-semibold uppercase text-slate">Why this works</Text>
            <Text className="mt-1 text-sm leading-6 text-ink">{question.explanation}</Text>
          </Card>
        )}

        <Row className="gap-2">
          {!passed && (
            <View className="flex-1">
              <Button label="Try again" variant="secondary" onPress={tryAgain} />
            </View>
          )}
          <View className="flex-1">
            <Button label={passed ? 'Next →' : 'Skip →'} onPress={next} />
          </View>
        </Row>
      </View>
    </Screen>
  );
}
