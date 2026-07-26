const { getDefaultConfig } = require('expo/metro-config');
const { withNativeWind } = require('nativewind/metro');

const config = getDefaultConfig(__dirname);

// expo-sqlite on web: bundle the wa-sqlite wasm binary and serve with the
// COOP/COEP headers SharedArrayBuffer requires.
config.resolver.assetExts.push('wasm');
config.server.enhanceMiddleware = (middleware) => (req, res, next) => {
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  res.setHeader('Cross-Origin-Embedder-Policy', 'require-corp');
  middleware(req, res, next);
};

module.exports = withNativeWind(config, { input: './src/global.css' });
