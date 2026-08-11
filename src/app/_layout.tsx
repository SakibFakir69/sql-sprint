import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { SQLiteProvider, type SQLiteDatabase } from 'expo-sqlite';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { Text, View } from 'react-native';

import '@/global.css';
import { syncPacksToDb } from '@/content/loader';
import { getSetting, migrateDbIfNeeded, setSetting } from '@/db/schema';
import { initAds } from '@/lib/ads';
import { registerProPersistence, restorePro } from '@/lib/iap';
import { planStreakNudge } from '@/lib/notifications';
import { usePalette } from '@/lib/theme';
import { useAppStore } from '@/store/app-store';

SplashScreen.preventAutoHideAsync();

// Module-level constant so SQLiteProvider's deepEqual memo/effect deps stay
// stable. `useNewConnection` bypasses expo-sqlite's connection cache, which
// on Android can hand back an already-closed native handle after a provider
// remount (fast refresh) → "prepareAsync rejected / NullPointerException".
const DB_OPTIONS = { useNewConnection: true } as const;

// Boot flow (mirrors Driver Prep): migrate → sync pack versions → restore
// settings → hide splash. First-launch onboarding is handled declaratively by
// a <Redirect> in index.tsx — navigating imperatively from here would run
// before the root <Stack> mounts (SQLiteProvider children render only after
// onInit resolves) and throw, leaving a blank screen.
async function initDb(db: SQLiteDatabase) {
  try {
    await migrateDbIfNeeded(db);
    await syncPacksToDb(db);
    const [onboarded, proFlag] = await Promise.all([
      getSetting(db, 'onboarded'),
      getSetting(db, 'isPro'),
    ]);
    useAppStore.setState({
      onboarded: onboarded === '1',
      isPro: proFlag === '1',
    });
    // Future grants (purchase/restore/dev toggle) persist through this hook.
    registerProPersistence((granted) => {
      setSetting(db, 'isPro', granted ? '1' : '0').catch(() => {});
    });
    // Best-effort silent restore: re-validates the entitlement against the
    // store in the background; never blocks boot, no-op without the SDK.
    restorePro().catch(() => {});
    // Plan tonight's streak nudge (no-op when practiced/streakless/disabled).
    planStreakNudge(db);
  } finally {
    await SplashScreen.hideAsync().catch(() => {});
  }
}

export default function RootLayout() {
  const palette = usePalette();
  const [bootError, setBootError] = useState<Error | null>(null);
  useEffect(() => {
    // Fire-and-forget; ads must never block or gate anything.
    initAds();
  }, []);
  if (bootError) {
    // Visible failure beats a silent white screen; a reload retries boot.
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 }}>
        <Text style={{ fontSize: 16, fontWeight: '600' }}>Something went wrong on startup</Text>
        <Text style={{ marginTop: 8, fontSize: 13, opacity: 0.7, textAlign: 'center' }}>
          {String(bootError.message ?? bootError)}
        </Text>
      </View>
    );
  }
  return (
    <SQLiteProvider
      databaseName="sqlsprint.db"
      options={DB_OPTIONS}
      onInit={initDb}
      onError={(e) => {
        console.error('[boot] SQLite init failed', e);
        SplashScreen.hideAsync().catch(() => {});
        setBootError(e);
      }}
    >
      <StatusBar style="auto" />
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: palette.mist },
        }}
      />
    </SQLiteProvider>
  );
}
