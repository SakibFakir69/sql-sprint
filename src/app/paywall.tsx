/**
 * Pro paywall (§6.11): feature comparison mirroring the §8 tier table.
 * Purchase buttons are placeholders until expo-iap wiring (step 7); the
 * "watch ad" row explains the rewarded path but rewarded ads land in step 8.
 */
import { useLocalSearchParams } from 'expo-router';
import { Alert, Text, View } from 'react-native';

import { Button, Card, Row, Screen, ScreenTitle } from '@/components/ui';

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

        <Button
          label="Get Pro — $2.99 one-time"
          onPress={() => Alert.alert('Coming soon', 'Purchases go live with the next build.')}
        />
        <Button
          label="Restore purchase"
          variant="secondary"
          onPress={() => Alert.alert('Coming soon', 'Purchases go live with the next build.')}
        />
        <Text className="text-center text-xs text-slate">
          One-time purchase, no subscription. Purchases are tied to your app store account.
        </Text>
      </View>
    </Screen>
  );
}
