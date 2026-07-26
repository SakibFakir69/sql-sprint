/**
 * Onboarding (§6.1), two steps:
 *   1. "How it works" — the core loop in four cards, so first-run users know
 *      they'll write real SQL (not multiple choice) before they see a prompt.
 *   2. Pick a skill level → sets the recommended starting pack.
 * No account creation, no login, ever.
 */
import { router } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { Button, Screen } from '@/components/ui';
import { setSetting } from '@/db/schema';
import { useAppStore, type SkillLevel } from '@/store/app-store';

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

const LEVELS: { id: SkillLevel; title: string; body: string }[] = [
  {
    id: 'beginner',
    title: 'Beginner',
    body: "I'm new to SQL — start me from SELECT basics.",
  },
  {
    id: 'some-experience',
    title: 'Some experience',
    body: 'I can write simple queries and want to level up.',
  },
  {
    id: 'interview-prep',
    title: 'Interview prep',
    body: "I'm preparing for technical interviews with SQL rounds.",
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

function SkillLevelStep({ onChoose }: { onChoose: (level: SkillLevel) => void }) {
  return (
    <View className="flex-1 justify-center gap-3">
      <Text className="mb-1 text-3xl font-bold text-ink">Where are you starting from?</Text>
      <Text className="mb-6 text-base text-slate">
        {"We'll point you at the right pack to start with — you can switch anytime."}
      </Text>
      {LEVELS.map((l) => (
        <Pressable
          key={l.id}
          onPress={() => onChoose(l.id)}
          className="rounded-2xl border border-line bg-card p-4 active:border-primary"
        >
          <Text className="text-lg font-semibold text-ink">{l.title}</Text>
          <Text className="mt-1 text-sm text-slate">{l.body}</Text>
        </Pressable>
      ))}
    </View>
  );
}

export default function OnboardingScreen() {
  const db = useSQLiteContext();
  const setOnboarded = useAppStore((s) => s.setOnboarded);
  const [step, setStep] = useState<'how' | 'level'>('how');

  async function choose(level: SkillLevel) {
    await setSetting(db, 'onboarded', '1');
    await setSetting(db, 'skillLevel', level);
    setOnboarded(level);
    router.replace('/');
  }

  return (
    <Screen>
      {step === 'how' ? (
        <HowItWorksStep onNext={() => setStep('level')} />
      ) : (
        <SkillLevelStep onChoose={choose} />
      )}
    </Screen>
  );
}
