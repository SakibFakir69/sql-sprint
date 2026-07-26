/**
 * Access-level resolution (§8): one hook answers "can this pack be opened?".
 *
 * HARD RULES enforced here, not in screens:
 * - Mock Interview mode and cross-pack review are Pro-only, NEVER temp-unlockable.
 * - Rewarded ads grant one pack for 24h, tracked in the unlocks table.
 *
 * isPro currently reads the dev-store flag; step 7 swaps in expo-iap without
 * touching any caller.
 */
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useEffect, useState } from 'react';
import { getActiveTempUnlock, getTempUnlockUntil } from '@/db/progress';
import { getAllPacks } from '@/content/registry';
import { useAppStore } from '@/store/app-store';
import type { ContentPack } from '@/types/content';

export type AccessLevel = 'locked' | 'temp-unlocked' | 'pro' | 'free';

export function useIsPro(): boolean {
  // Mirror of the expo-iap entitlement (src/lib/iap.ts writes it at boot,
  // purchase and restore; SQLite settings persist it across launches).
  return useAppStore((s) => s.isPro);
}

export interface PackAccess {
  level: AccessLevel;
  /** epoch ms; present only for temp unlocks. */
  expiresAt?: number;
}

export function usePackAccess(pack: ContentPack): PackAccess & { refresh: () => void } {
  const db = useSQLiteContext();
  const isPro = useIsPro();
  const [state, setState] = useState<PackAccess>({ level: pack.tier === 'free' ? 'free' : 'locked' });

  const refresh = useCallback(() => {
    let cancelled = false;
    (async () => {
      if (pack.tier === 'free') return setState({ level: 'free' });
      if (isPro) return setState({ level: 'pro' });
      const until = await getTempUnlockUntil(db, pack.id);
      if (cancelled) return;
      if (until && until > Date.now()) setState({ level: 'temp-unlocked', expiresAt: until });
      else setState({ level: 'locked' });
    })();
    return () => {
      cancelled = true;
    };
  }, [db, pack.id, pack.tier, isPro]);

  useEffect(refresh, [refresh]);
  return { ...state, refresh };
}

/**
 * Pack ids usable for the review queue. Pro users review across all packs;
 * everyone else reviews the free pack only (§8 hard rule — temp unlocks
 * deliberately do NOT widen the review queue).
 */
export function useReviewablePackIds(): string[] {
  const isPro = useIsPro();
  return getAllPacks()
    .filter((p) => p.tier === 'free' || isPro)
    .map((p) => p.id);
}

/** Whether any pack currently holds the single rotating 24h rewarded unlock. */
export async function hasActiveRewardedUnlock(
  db: ReturnType<typeof useSQLiteContext>
): Promise<boolean> {
  return (await getActiveTempUnlock(db, Date.now())) !== null;
}
