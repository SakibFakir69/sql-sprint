import { router, Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { SQLiteProvider, type SQLiteDatabase } from 'expo-sqlite';
import { StatusBar } from 'expo-status-bar';

import '@/global.css';
import { syncPacksToDb } from '@/content/loader';
import { getSetting, migrateDbIfNeeded } from '@/db/schema';
import { usePalette } from '@/lib/theme';
import { useAppStore, type SkillLevel } from '@/store/app-store';

SplashScreen.preventAutoHideAsync();

// Boot flow (mirrors Driver Prep): migrate → sync pack versions → restore
// settings → hide splash → onboarding on first launch.
async function initDb(db: SQLiteDatabase) {
  await migrateDbIfNeeded(db);
  await syncPacksToDb(db);
  const [onboarded, skillLevel] = await Promise.all([
    getSetting(db, 'onboarded'),
    getSetting(db, 'skillLevel'),
  ]);
  useAppStore.setState({
    onboarded: onboarded === '1',
    skillLevel: (skillLevel as SkillLevel | null) ?? null,
  });
  await SplashScreen.hideAsync();
  if (onboarded !== '1') router.replace('/onboarding');
}

export default function RootLayout() {
  const palette = usePalette();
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
