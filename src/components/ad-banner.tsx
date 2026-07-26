/**
 * Banner ad for the Practice screen (§13.8). Defensive: renders nothing for
 * Pro users, on web, or when the native module is absent.
 */
import { View } from 'react-native';

import { adsAvailable, bannerUnitId } from '@/lib/ads';
import { useIsPro } from '@/lib/access';

let BannerAd: typeof import('react-native-google-mobile-ads').BannerAd | null = null;
let BannerAdSize: typeof import('react-native-google-mobile-ads').BannerAdSize | null = null;
try {
  // eslint-disable-next-line @typescript-eslint/no-require-imports -- guarded optional native module
  const GMA = require('react-native-google-mobile-ads');
  BannerAd = GMA.BannerAd;
  BannerAdSize = GMA.BannerAdSize;
} catch {
  BannerAd = null;
}

export function AdBanner() {
  const isPro = useIsPro();
  if (isPro || !adsAvailable() || !BannerAd || !BannerAdSize) return null;
  return (
    <View className="items-center">
      <BannerAd
        unitId={bannerUnitId()}
        size={BannerAdSize.ANCHORED_ADAPTIVE_BANNER}
        requestOptions={{ requestNonPersonalizedAdsOnly: true }}
      />
    </View>
  );
}
