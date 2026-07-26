/**
 * Ad orchestration (§13.8) — react-native-google-mobile-ads, pinned 15.8.0.
 *
 * Defensive load: in Expo Go / web / any build without the AdMob native
 * module, `GMA` stays null and every entry point degrades to a safe no-op
 * (rewarded flows RESOLVE TRUE in __DEV__ so gating stays testable).
 * Pro users are always skipped.
 *
 * Placement rules from the master prompt:
 * - banner: Practice screen only
 * - interstitial: frequency-capped, only between sessions, never mid-query
 * - rewarded: 24h temp pack unlock (§8) — never Mock Interview / review queue
 *
 * AdMob policy: __DEV__ builds always use Google's TestIds.
 */

import { isPro } from '@/lib/iap';

// Defensive load — absent in Expo Go / web / headless bundling.
let GMA: typeof import('react-native-google-mobile-ads') | null = null;
try {
  // eslint-disable-next-line @typescript-eslint/no-require-imports -- guarded optional native module
  GMA = require('react-native-google-mobile-ads');
} catch {
  GMA = null;
}

/** Live ad unit ids — replace with real units before store submission. */
export const AD_UNITS = {
  banner: 'ca-app-pub-3940256099942544/6300978111', // Google sample (TODO: live unit)
  interstitial: 'ca-app-pub-3940256099942544/1033173712', // Google sample (TODO: live unit)
  rewarded: 'ca-app-pub-3940256099942544/5224354917', // Google sample (TODO: live unit)
};

/** Interstitial after every Nth completed question, only between questions. */
export const INTERSTITIAL_EVERY_N_QUESTIONS = 4;
/** Rewarded unlock duration (§8: 1 pack per 24h). */
export const TEMP_UNLOCK_MS = 24 * 60 * 60 * 1000;

let completedQuestions = 0;
let initialized = false;

export function bannerUnitId(): string {
  if (__DEV__ && GMA) return GMA.TestIds.BANNER;
  return AD_UNITS.banner;
}

function interstitialUnitId(): string {
  if (__DEV__ && GMA) return GMA.TestIds.INTERSTITIAL;
  return AD_UNITS.interstitial;
}

function rewardedUnitId(): string {
  if (__DEV__ && GMA) return GMA.TestIds.REWARDED;
  return AD_UNITS.rewarded;
}

/** True when the native ad SDK is present (dev build), false in Expo Go / web. */
export function adsAvailable(): boolean {
  return GMA != null;
}

export async function initAds(): Promise<void> {
  if (!GMA || initialized) return;
  try {
    await GMA.default().initialize();
    initialized = true;
    if (__DEV__) console.log('[ads] Mobile Ads SDK initialized');
  } catch (e) {
    if (__DEV__) console.log('[ads] initialize failed', e);
  }
}

/**
 * Call once per completed (passed) question, from the Result screen — never
 * mid-query. Returns true if an interstitial was actually presented.
 */
export async function maybeShowInterstitial(): Promise<boolean> {
  if (isPro()) return false;
  completedQuestions += 1;
  if (completedQuestions % INTERSTITIAL_EVERY_N_QUESTIONS !== 0) return false;
  return presentInterstitial();
}

async function presentInterstitial(): Promise<boolean> {
  if (!GMA) {
    if (__DEV__) console.log('[ads] interstitial would show (stub — native module absent)');
    return true;
  }

  const { InterstitialAd, AdEventType } = GMA;
  const ad = InterstitialAd.createForAdRequest(interstitialUnitId(), {
    requestNonPersonalizedAdsOnly: true,
  });

  return new Promise<boolean>((resolve) => {
    let settled = false;
    const subs: (() => void)[] = [];
    const done = (shown: boolean) => {
      if (settled) return;
      settled = true;
      subs.forEach((remove) => remove());
      resolve(shown);
    };

    subs.push(
      ad.addAdEventListener(AdEventType.LOADED, () => {
        ad.show().catch((e) => {
          if (__DEV__) console.log('[ads] show failed', e);
          done(false);
        });
      })
    );
    subs.push(ad.addAdEventListener(AdEventType.CLOSED, () => done(true)));
    subs.push(
      ad.addAdEventListener(AdEventType.ERROR, (e) => {
        if (__DEV__) console.log('[ads] interstitial load error', e);
        done(false);
      })
    );

    ad.load();
  });
}

/**
 * Show a rewarded ad; resolves true only when the reward was actually earned
 * (ad watched to completion). Callers grant the unlock AFTER this resolves.
 * Stub (no SDK): resolves true in __DEV__ so the unlock flow stays testable,
 * false in production builds without the module.
 */
export async function showRewardedAd(): Promise<boolean> {
  if (!GMA) {
    if (__DEV__) {
      console.log('[ads] rewarded would show (stub — native module absent)');
      return true;
    }
    return false;
  }

  const { RewardedAd, RewardedAdEventType, AdEventType } = GMA;
  const ad = RewardedAd.createForAdRequest(rewardedUnitId(), {
    requestNonPersonalizedAdsOnly: true,
  });

  return new Promise<boolean>((resolve) => {
    let settled = false;
    let earned = false;
    const subs: (() => void)[] = [];
    const done = (result: boolean) => {
      if (settled) return;
      settled = true;
      subs.forEach((remove) => remove());
      resolve(result);
    };

    subs.push(
      ad.addAdEventListener(RewardedAdEventType.LOADED, () => {
        ad.show().catch((e) => {
          if (__DEV__) console.log('[ads] rewarded show failed', e);
          done(false);
        });
      })
    );
    subs.push(
      ad.addAdEventListener(RewardedAdEventType.EARNED_REWARD, () => {
        earned = true;
      })
    );
    // Resolve on CLOSED so the grant happens only after the ad is dismissed.
    subs.push(ad.addAdEventListener(AdEventType.CLOSED, () => done(earned)));
    subs.push(
      ad.addAdEventListener(AdEventType.ERROR, (e) => {
        if (__DEV__) console.log('[ads] rewarded load error', e);
        done(false);
      })
    );

    ad.load();
  });
}
