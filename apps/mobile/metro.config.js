// Expo configures Metro for the pnpm monorepo itself (SDK 52+): no watchFolders or nodeModulesPaths here.
const path = require('path');
const { getDefaultConfig } = require('expo/metro-config');

/** @type {import('expo/metro-config').MetroConfig} */
const config = getDefaultConfig(__dirname);

/**
 * Modules the app never runs but reaches through a shared package's entry file.
 * `@store/storefront-kit` re-exports its blog/SEO helpers, which import `sanitize-html` (Node-only
 * dependencies). The app does not call those helpers, so they resolve to an empty module.
 */
const STUBS = {
  'sanitize-html': path.resolve(__dirname, 'src/stubs/empty.js'),
};

config.resolver.resolveRequest = (context, moduleName, platform) => {
  if (STUBS[moduleName]) return { type: 'sourceFile', filePath: STUBS[moduleName] };
  return context.resolveRequest(context, moduleName, platform);
};

module.exports = config;
