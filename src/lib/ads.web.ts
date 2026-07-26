/**
 * Web no-op shim for src/lib/ads.ts — the AdMob native module never exists
 * on web; Metro resolves this file there. API surface must match ads.ts.
 */

export const AD_UNITS = { banner: '', interstitial: '', rewarded: '' };
export const INTERSTITIAL_EVERY_N_QUESTIONS = 4;
export const TEMP_UNLOCK_MS = 24 * 60 * 60 * 1000;

export function bannerUnitId(): string {
  return '';
}

export function adsAvailable(): boolean {
  return false;
}

export async function initAds(): Promise<void> {}

export async function maybeShowInterstitial(): Promise<boolean> {
  return false;
}

export async function showRewardedAd(): Promise<boolean> {
  // Keep the unlock flow testable in the web dev preview.
  return __DEV__;
}
