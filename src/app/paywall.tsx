/**
 * Pro paywall (§6.11): feature comparison mirroring the §8 tier table.
 * Purchase/restore run through src/lib/iap.ts; the "watch ad" row explains
 * the rewarded path (rewarded ads land in step 8).
 */
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Alert, Text, View } from 'react-native';

import { Button, Card, Row, Screen, ScreenTitle } from '@/components/ui';
import { useIsPro } from '@/lib/access';
import { purchasePro, restorePro } from '@/lib/iap';

const ROWS: { feature: string; free: string; ad: string; pro: string }[] = [
  { feature: 'SELECT & Filtering pack', free: '✓', ad: '✓', pro: '✓' },
  { feature: 'All 5 advanced packs', free: '—', ad: '1 per 24h', pro: '✓' },
  { feature: 'Mock Interview mode', free: '—', ad: '—', pro: '✓' },
  { feature: 'Cross-topic review queue', free: '—', ad: '—', pro: '✓' },
  { feature: 'Weak-pattern detection', free: '—', ad: '—', pro: '✓' },
  { feature: 'Ads', free: 'Yes', ad: 'Yes', pro: 'None' },
];

export default function PaywallScreen() {
  const { feature } = useLocalSearchParams<{ packId?: string; feature?: string }>();
  const isPro = useIsPro();
  const [busy, setBusy] = useState(false);

  async function buy() {
    setBusy(true);
    try {
      const ok = await purchasePro();
      if (ok) {
        Alert.alert('Welcome to Pro!', 'Every topic is now unlocked.', [
          { text: 'Start practicing', onPress: () => router.back() },
        ]);
      } else {
        Alert.alert('Purchase not completed', 'No charge was made. You can try again anytime.');
      }
    } finally {
      setBusy(false);
    }
  }

  async function restore() {
    setBusy(true);
    try {
      const ok = await restorePro();
      Alert.alert(
        ok ? 'Purchase restored' : 'Nothing to restore',
        ok
          ? 'Pro is active on this device.'
          : 'No previous Pro purchase was found for this store account.'
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen>
      <ScreenTitle
        back
        title="SQLSprint Pro"
        subtitle={
          feature === 'mock'
            ? 'Mock Interview mode is a Pro feature — it can never be unlocked with ads.'
            : 'One purchase. Every topic, forever.'
        }
      />
      <View className="gap-3 pb-6">
        <Card>
          <Row className="border-b border-line pb-2">
            <Text className="flex-1 text-xs font-bold text-slate">Feature</Text>
            <Text className="w-14 text-center text-xs font-bold text-slate">Free</Text>
            <Text className="w-16 text-center text-xs font-bold text-slate">Ad</Text>
            <Text className="w-14 text-center text-xs font-bold text-primary">Pro</Text>
          </Row>
          {ROWS.map((r) => (
            <Row key={r.feature} className="border-b border-line/50 py-2">
              <Text className="flex-1 text-xs text-ink">{r.feature}</Text>
              <Text className="w-14 text-center text-xs text-slate">{r.free}</Text>
              <Text className="w-16 text-center text-xs text-slate">{r.ad}</Text>
              <Text className="w-14 text-center text-xs font-semibold text-primary">{r.pro}</Text>
            </Row>
          ))}
        </Card>

        {isPro ? (
          <Card className="items-center py-6">
            <Text className="text-base font-semibold text-correct">✓ Pro is active</Text>
          </Card>
        ) : busy ? (
          <View className="items-center justify-center rounded-xl bg-primary px-4 py-3">
            <ActivityIndicator color="white" />
          </View>
        ) : (
          <>
            <Button label="Get Pro — $2.99 one-time" onPress={buy} />
            <Button label="Restore purchase" variant="secondary" onPress={restore} />
          </>
        )}
        <Text className="text-center text-xs text-slate">
          One-time purchase, no subscription. Purchases are tied to your app store account.
        </Text>
      </View>
    </Screen>
  );
}
