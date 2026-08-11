/**
 * Onboarding (§6.1), one step: "How it works" — the core loop in four cards,
 * so first-run users know they'll write real SQL (not multiple choice) before
 * they see a prompt. No account creation, no login, ever.
 * (The skill-level picker was removed: with one free pack, every level landed
 * on the same starting question anyway.)
 */
import { router } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { Text, View } from 'react-native';

import { Button, Screen } from '@/components/ui';
import { setSetting } from '@/db/schema';
import { useAppStore } from '@/store/app-store';

const HOW_IT_WORKS: { icon: string; title: string; body: string }[] = [
  {
    icon: '⌨️',
    title: 'Write real SQL',
    body: 'No multiple choice. You type actual queries in a real editor, keywords highlighted.',
  },
  {
    icon: '⚡',
    title: 'Run it on your device',
    body: 'Every question has its own live SQLite database. Your query really executes — instantly, offline.',
  },
  {
    icon: '🔍',
    title: 'See exactly what went wrong',
    body: 'Your output is compared cell-by-cell against the expected result, with hints like "did you forget GROUP BY?"',
  },
  {
    icon: '🧠',
    title: 'Remember it for good',
    body: 'Missed questions come back for review right before you would forget them (spaced repetition).',
  },
];

function HowItWorksStep({ onNext }: { onNext: () => void }) {
  return (
    <View className="flex-1 justify-center gap-3">
      <Text className="mb-1 text-3xl font-bold text-ink">Welcome to SQLSprint</Text>
      <Text className="mb-4 text-base text-slate">{"Here's how it works:"}</Text>
      {HOW_IT_WORKS.map((s) => (
        <View key={s.title} className="flex-row gap-3 rounded-2xl border border-line bg-card p-4">
          <Text className="text-2xl">{s.icon}</Text>
          <View className="flex-1">
            <Text className="text-base font-semibold text-ink">{s.title}</Text>
            <Text className="mt-0.5 text-sm text-slate">{s.body}</Text>
          </View>
        </View>
      ))}
      <Button label="Get started" onPress={onNext} className="mt-4" />
      <Text className="mt-2 text-center text-xs text-slate">
        No account. No login. Everything stays on your device.
      </Text>
    </View>
  );
}

export default function OnboardingScreen() {
  const db = useSQLiteContext();
  const setOnboarded = useAppStore((s) => s.setOnboarded);

  async function finish() {
    await setSetting(db, 'onboarded', '1');
    setOnboarded();
    router.replace('/');
  }

  return (
    <Screen>
      <HowItWorksStep onNext={finish} />
    </Screen>
  );
}
