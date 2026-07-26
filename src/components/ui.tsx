/**
 * Small shared UI kit: screen scaffold, cards, buttons, badges, progress bar.
 * NativeWind classes with semantic tokens from tailwind.config.js.
 */
import { router } from 'expo-router';
import type { PropsWithChildren, ReactNode } from 'react';
import { Pressable, ScrollView, Text, View, type ViewStyle } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

export function Screen({
  children,
  scroll = true,
  padded = true,
}: PropsWithChildren<{ scroll?: boolean; padded?: boolean }>) {
  const inner = padded ? <View className="flex-1 px-4 pb-4">{children}</View> : children;
  return (
    <SafeAreaView className="flex-1 bg-mist" edges={['top', 'left', 'right']}>
      {scroll ? (
        <ScrollView
          className="flex-1"
          contentContainerStyle={{ flexGrow: 1 }}
          keyboardShouldPersistTaps="handled"
        >
          {inner}
        </ScrollView>
      ) : (
        inner
      )}
    </SafeAreaView>
  );
}

export function ScreenTitle({ title, subtitle, back }: { title: string; subtitle?: string; back?: boolean }) {
  return (
    <View className="mb-4 mt-2">
      {back && (
        <Pressable onPress={() => router.back()} hitSlop={8} className="mb-2 self-start">
          <Text className="text-base font-semibold text-primary">‹ Back</Text>
        </Pressable>
      )}
      <Text className="text-2xl font-bold text-ink">{title}</Text>
      {subtitle ? <Text className="mt-1 text-sm text-slate">{subtitle}</Text> : null}
    </View>
  );
}

export function Card({ children, className = '' }: PropsWithChildren<{ className?: string }>) {
  return (
    <View className={`rounded-2xl border border-line bg-card p-4 ${className}`}>{children}</View>
  );
}

export function Button({
  label,
  onPress,
  variant = 'primary',
  disabled = false,
  className = '',
}: {
  label: string;
  onPress: () => void;
  variant?: 'primary' | 'secondary' | 'danger' | 'ghost';
  disabled?: boolean;
  className?: string;
}) {
  const bg =
    variant === 'primary'
      ? 'bg-primary'
      : variant === 'danger'
        ? 'bg-wrong'
        : variant === 'secondary'
          ? 'bg-primarySoft'
          : 'bg-transparent';
  const fg =
    variant === 'primary' || variant === 'danger'
      ? 'text-white'
      : variant === 'secondary'
        ? 'text-primary'
        : 'text-slate';
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      className={`items-center justify-center rounded-xl px-4 py-3 ${bg} ${disabled ? 'opacity-40' : 'active:opacity-80'} ${className}`}
    >
      <Text className={`text-base font-semibold ${fg}`}>{label}</Text>
    </Pressable>
  );
}

export function Badge({
  label,
  tone = 'primary',
}: {
  label: string;
  tone?: 'primary' | 'correct' | 'wrong' | 'amber' | 'slate';
}) {
  const cls =
    tone === 'correct'
      ? 'bg-correctSoft text-correct'
      : tone === 'wrong'
        ? 'bg-wrongSoft text-wrong'
        : tone === 'amber'
          ? 'bg-amberSoft text-amber'
          : tone === 'slate'
            ? 'bg-line text-slate'
            : 'bg-primarySoft text-primary';
  const [bg, fg] = cls.split(' ');
  return (
    <View className={`self-start rounded-full px-2.5 py-1 ${bg}`}>
      <Text className={`text-xs font-semibold ${fg}`}>{label}</Text>
    </View>
  );
}

export function ProgressBar({ ratio, style }: { ratio: number; style?: ViewStyle }) {
  const pct = Math.max(0, Math.min(1, ratio)) * 100;
  return (
    <View className="h-2 overflow-hidden rounded-full bg-line" style={style}>
      <View className="h-full rounded-full bg-primary" style={{ width: `${pct}%` }} />
    </View>
  );
}

export function Row({ children, className = '' }: PropsWithChildren<{ className?: string }>) {
  return <View className={`flex-row items-center ${className}`}>{children}</View>;
}

export function EmptyState({ title, body, action }: { title: string; body: string; action?: ReactNode }) {
  return (
    <View className="flex-1 items-center justify-center px-8 py-16">
      <Text className="text-center text-lg font-semibold text-ink">{title}</Text>
      <Text className="mt-2 text-center text-sm text-slate">{body}</Text>
      {action ? <View className="mt-4">{action}</View> : null}
    </View>
  );
}
