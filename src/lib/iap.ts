/**
 * Pro entitlement gate (§9) — expo-iap, single non-consumable, mirroring the
 * SignaturePractice proManager pattern verbatim.
 *
 * `expo-iap` is imported defensively: in Expo Go / web / any build without the
 * native module it stays null and purchase/restore fall back to a local
 * __DEV__ grant so gating stays testable. On a real build the true StoreKit /
 * Play Billing flow runs.
 *
 * The entitlement is mirrored into the zustand store (single source of truth
 * read via `useIsPro()` in src/lib/access.ts) and persisted to the SQLite
 * settings table through a persistence hook registered at boot — screens
 * never touch the purchase SDK directly.
 */

import Constants, { ExecutionEnvironment } from 'expo-constants';

import { useAppStore } from '@/store/app-store';

export const PRO_PRODUCT_ID = 'com.sevenventurelabs.sqlsprint.pro';

// Defensive load — the JS module resolves in Expo Go but its native module
// ('ExpoIap') doesn't exist there, so skip the require entirely in the Go
// client and fall back to the __DEV__ stub without an attempt-per-call.
let IAP: typeof import('expo-iap') | null = null;
if (Constants.executionEnvironment !== ExecutionEnvironment.StoreClient) {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports -- guarded optional native module
    IAP = require('expo-iap');
  } catch {
    IAP = null;
  }
}

let connected = false;
let persistPro: ((granted: boolean) => void) | null = null;

/** Registered once at boot with DB access so grants survive restarts. */
export function registerProPersistence(fn: (granted: boolean) => void): void {
  persistPro = fn;
}

export function isPro(): boolean {
  return useAppStore.getState().isPro;
}

function grantPro(): void {
  useAppStore.getState().setPro(true);
  persistPro?.(true);
}

/** True if a Purchase corresponds to our Pro product. */
function isProPurchase(purchase: unknown): boolean {
  const p = purchase as { productId?: string; id?: string; ids?: string[] };
  return (
    p.productId === PRO_PRODUCT_ID || p.id === PRO_PRODUCT_ID || !!p.ids?.includes(PRO_PRODUCT_ID)
  );
}

/** Connect to the store once; returns false when the SDK is unavailable. */
async function ensureConnection(): Promise<boolean> {
  if (!IAP) return false;
  if (connected) return true;
  try {
    await IAP.initConnection();
    connected = true;
    return true;
  } catch (e) {
    if (__DEV__) console.log('[iap] initConnection failed — falling back to stub', e);
    return false;
  }
}

/**
 * Launch the purchase flow for Pro. expo-iap is event-based: the outcome
 * arrives via purchase/error listeners, bridged back into a single Promise.
 * Resolves true once the entitlement is granted.
 */
export async function purchasePro(): Promise<boolean> {
  const ready = await ensureConnection();
  if (!ready || !IAP) {
    // No native module (Expo Go / web): grant locally so gating stays
    // testable in development. In production this path shouldn't run.
    if (__DEV__) {
      grantPro();
      return true;
    }
    return false;
  }

  const sdk = IAP;
  return new Promise<boolean>((resolve) => {
    let settled = false;
    const finish = (result: boolean) => {
      if (settled) return;
      settled = true;
      updateSub.remove();
      errorSub.remove();
      resolve(result);
    };

    const updateSub = sdk.purchaseUpdatedListener(async (purchase) => {
      if (!isProPurchase(purchase)) return;
      try {
        // Non-consumable: finalize so it isn't replayed on next launch.
        await sdk.finishTransaction({ purchase, isConsumable: false });
      } catch (e) {
        if (__DEV__) console.log('[iap] finishTransaction failed', e);
      }
      grantPro();
      finish(true);
    });

    const errorSub = sdk.purchaseErrorListener((error) => {
      if (__DEV__) console.log('[iap] purchase error', error);
      finish(false);
    });

    sdk
      .requestPurchase({
        request: {
          apple: { sku: PRO_PRODUCT_ID },
          google: { skus: [PRO_PRODUCT_ID] },
        },
        type: 'in-app',
      })
      .catch((e) => {
        if (__DEV__) console.log('[iap] requestPurchase threw', e);
        finish(false);
      });
  });
}

/** Restore a previous Pro purchase from the store. */
export async function restorePro(): Promise<boolean> {
  const ready = await ensureConnection();
  if (!ready || !IAP) return isPro();

  try {
    const purchases = await IAP.getAvailablePurchases();
    const owned = Array.isArray(purchases) && purchases.some(isProPurchase);
    if (owned) grantPro();
    return owned || isPro();
  } catch (e) {
    if (__DEV__) console.log('[iap] restore failed', e);
    return isPro();
  }
}

/** Dev-only toggle exposed in Settings for testing free vs. Pro paths. */
export function devTogglePro(): void {
  const next = !isPro();
  useAppStore.getState().setPro(next);
  persistPro?.(next);
}
