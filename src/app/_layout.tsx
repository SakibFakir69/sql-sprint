import { router, Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { SQLiteProvider, type SQLiteDatabase } from 'expo-sqlite';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';

import '@/global.css';
import { syncPacksToDb } from '@/content/loader';
import { getSetting, migrateDbIfNeeded, setSetting } from '@/db/schema';
import { initAds } from '@/lib/ads';
import { registerProPersistence, restorePro } from '@/lib/iap';
import { planStreakNudge } from '@/lib/notifications';
import { usePalette } from '@/lib/theme';
import { useAppStore, type SkillLevel } from '@/store/app-store';

SplashScreen.preventAutoHideAsync();

// Boot flow (mirrors Driver Prep): migrate → sync pack versions → restore
// settings → hide splash → onboarding on first launch.
async function initDb(db: SQLiteDatabase) {
  await migrateDbIfNeeded(db);
  await syncPacksToDb(db);
  const [onboarded, skillLevel, proFlag] = await Promise.all([
    getSetting(db, 'onboarded'),
    getSetting(db, 'skillLevel'),
    getSetting(db, 'isPro'),
  ]);
  useAppStore.setState({
    onboarded: onboarded === '1',
    skillLevel: (skillLevel as SkillLevel | null) ?? null,
    isPro: proFlag === '1',
  });
  // Future grants (purchase/restore/dev toggle) persist through this hook.
  registerProPersistence((granted) => {
    setSetting(db, 'isPro', granted ? '1' : '0').catch(() => {});
  });
  await SplashScreen.hideAsync();
  if (onboarded !== '1') router.replace('/onboarding');
  // Best-effort silent restore: re-validates the entitlement against the
  // store in the background; never blocks boot, no-op without the SDK.
  restorePro().catch(() => {});
  // Plan tonight's streak nudge (no-op when practiced/streakless/disabled).
  planStreakNudge(db);
}

export default function RootLayout() {
  const palette = usePalette();
  useEffect(() => {
    // Fire-and-forget; ads must never block or gate anything.
    initAds();
  }, []);
  return (
    <SQLiteProvider databaseName="sqlsprint.db" onInit={initDb}>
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
