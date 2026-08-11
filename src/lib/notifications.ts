/**
 * Streak-break nudges (§11): a local notification at ~7:30pm if the user has
 * an active streak but hasn't practiced today. All local, offline-compatible.
 *
 * Strategy: on every app foreground we cancel and re-plan. If today is
 * already practiced (or there's no streak to lose), nothing is scheduled.
 */
import Constants, { ExecutionEnvironment } from 'expo-constants';
import type { SQLiteDatabase } from 'expo-sqlite';
import { Platform } from 'react-native';

import { getCurrentStreak, hasPracticedToday } from '@/db/progress';
import { getSetting, setSetting } from '@/db/schema';

const NUDGE_HOUR = 19;
const NUDGE_MINUTE = 30;

// Since SDK 53, merely importing expo-notifications throws in Expo Go on
// Android (remote-push code was removed from the Go client). Lazy-require it
// and no-op in Expo Go so module evaluation never crashes the route tree.
function getNotifications(): typeof import('expo-notifications') | null {
  if (Platform.OS === 'web') return null;
  if (Constants.executionEnvironment === ExecutionEnvironment.StoreClient) return null; // Expo Go
  return require('expo-notifications');
}

export async function notificationsEnabled(db: SQLiteDatabase): Promise<boolean> {
  return (await getSetting(db, 'notifications')) !== '0'; // default on
}

export async function setNotificationsEnabled(db: SQLiteDatabase, on: boolean): Promise<void> {
  await setSetting(db, 'notifications', on ? '1' : '0');
  const Notifications = getNotifications();
  if (!on && Notifications) {
    await Notifications.cancelAllScheduledNotificationsAsync().catch(() => {});
  }
}

async function ensurePermission(
  Notifications: NonNullable<ReturnType<typeof getNotifications>>
): Promise<boolean> {
  const current = await Notifications.getPermissionsAsync();
  if (current.granted) return true;
  if (!current.canAskAgain) return false;
  const req = await Notifications.requestPermissionsAsync();
  return req.granted;
}

/**
 * (Re)schedule tonight's streak nudge. Call on boot and whenever a question
 * is completed. Never throws — notifications must not break anything.
 */
export async function planStreakNudge(db: SQLiteDatabase): Promise<void> {
  const Notifications = getNotifications();
  if (!Notifications) return;
  try {
    await Notifications.cancelAllScheduledNotificationsAsync();

    if (!(await notificationsEnabled(db))) return;
    const now = Date.now();
    if (await hasPracticedToday(db, now)) return;
    if ((await getCurrentStreak(db, now)) === 0) return;
    if (!(await ensurePermission(Notifications))) return;

    const fireAt = new Date();
    fireAt.setHours(NUDGE_HOUR, NUDGE_MINUTE, 0, 0);
    if (fireAt.getTime() <= now) return; // past tonight's slot — skip

    await Notifications.scheduleNotificationAsync({
      content: {
        title: "Don't lose your streak 🔥",
        body: '5 minutes of SQL keeps it alive.',
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.DATE,
        date: fireAt,
      },
    });
  } catch (e) {
    if (__DEV__) console.log('[notifications] planStreakNudge failed', e);
  }
}
