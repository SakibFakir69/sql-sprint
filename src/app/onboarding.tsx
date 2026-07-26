/**
 * Onboarding (§6.1): pick a skill level → sets the recommended starting pack.
 * No account creation, no login, ever.
 */
import { router } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { Pressable, Text, View } from 'react-native';

import { Screen } from '@/components/ui';
import { setSetting } from '@/db/schema';
import { useAppStore, type SkillLevel } from '@/store/app-store';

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

export default function OnboardingScreen() {
  const db = useSQLiteContext();
  const setOnboarded = useAppStore((s) => s.setOnboarded);

  async function choose(level: SkillLevel) {
    await setSetting(db, 'onboarded', '1');
    await setSetting(db, 'skillLevel', level);
    setOnboarded(level);
    router.replace('/');
  }

  return (
    <Screen>
      <View className="flex-1 justify-center gap-3">
        <Text className="mb-1 text-3xl font-bold text-ink">Welcome to SQLSprint</Text>
        <Text className="mb-6 text-base text-slate">
          Write real SQL, run it on-device, get instant feedback. Where are you starting from?
        </Text>
        {LEVELS.map((l) => (
          <Pressable
            key={l.id}
            onPress={() => choose(l.id)}
            className="rounded-2xl border border-line bg-card p-4 active:border-primary"
          >
            <Text className="text-lg font-semibold text-ink">{l.title}</Text>
            <Text className="mt-1 text-sm text-slate">{l.body}</Text>
          </Pressable>
        ))}
        <Text className="mt-6 text-center text-xs text-slate">
          No account. No login. Everything stays on your device.
        </Text>
      </View>
    </Screen>
  );
}
