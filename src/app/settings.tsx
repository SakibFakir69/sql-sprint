/**
 * Settings (§6.10): theme note, notifications toggle placeholder (step 10),
 * restore purchase (step 7 wires expo-iap), reset progress, about/privacy.
 */
import Constants from 'expo-constants';
import { useSQLiteContext } from 'expo-sqlite';
import { useState } from 'react';
import { Alert, Switch, Text, View } from 'react-native';

import { Button, Card, Row, Screen, ScreenTitle } from '@/components/ui';
import { resetAllProgress } from '@/db/progress';
import { useIsPro } from '@/lib/access';
import { devTogglePro, restorePro } from '@/lib/iap';

export default function SettingsScreen() {
  const db = useSQLiteContext();
  const isPro = useIsPro();
  const [resetDone, setResetDone] = useState(false);
  const [restoring, setRestoring] = useState(false);

  async function restore() {
    setRestoring(true);
    try {
      const ok = await restorePro();
      Alert.alert(
        ok ? 'Purchase restored' : 'Nothing to restore',
        ok
          ? 'Pro is active on this device.'
          : 'No previous Pro purchase was found for this store account.'
      );
    } finally {
      setRestoring(false);
    }
  }

  function confirmReset() {
    Alert.alert(
      'Reset all progress?',
      'Attempts, streaks, review schedule and bookmarks will be permanently deleted. Purchases are kept.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Reset',
          style: 'destructive',
          onPress: async () => {
            await resetAllProgress(db);
            setResetDone(true);
          },
        },
      ]
    );
  }

  return (
    <Screen>
      <ScreenTitle back title="Settings" />
      <View className="gap-3 pb-6">
        <Card>
          <Text className="text-sm font-bold text-ink">Appearance</Text>
          <Text className="mt-1 text-sm text-slate">
            SQLSprint follows your system light/dark setting automatically.
          </Text>
        </Card>

        <Card>
          <Text className="text-sm font-bold text-ink">Pro</Text>
          <Text className="mt-1 text-sm text-slate">
            {isPro ? 'Pro is active — thank you!' : 'Free plan.'}
          </Text>
          {__DEV__ && (
            <Row className="mt-2 justify-between">
              <Text className="text-sm text-slate">Dev: simulate Pro</Text>
              <Switch value={isPro} onValueChange={() => devTogglePro()} />
            </Row>
          )}
          <View className="mt-3">
            <Button
              label={restoring ? 'Restoring…' : 'Restore purchase'}
              variant="secondary"
              disabled={restoring}
              onPress={restore}
            />
          </View>
        </Card>

        <Card>
          <Text className="text-sm font-bold text-ink">Data</Text>
          <View className="mt-3">
            <Button
              label={resetDone ? 'Progress reset ✓' : 'Reset all progress'}
              variant="danger"
              onPress={confirmReset}
              disabled={resetDone}
            />
          </View>
        </Card>

        <Card>
          <Text className="text-sm font-bold text-ink">About</Text>
          <Text className="mt-1 text-sm text-slate">
            SQLSprint by Seven Venture Labs{'\n'}
            Version {Constants.expoConfig?.version ?? '1.0.0'}
            {'\n'}
            All practice runs entirely on your device — nothing is uploaded, ever.
          </Text>
        </Card>
      </View>
    </Screen>
  );
}
