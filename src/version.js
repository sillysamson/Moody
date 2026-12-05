// Injected by vite.config.js (package.json version/build); "dev" outside a build.
export const VERSION = typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : 'dev';
export const BUILD = typeof __APP_BUILD__ !== 'undefined' ? __APP_BUILD__ : 0;
export const STAMP = `v${VERSION} (${BUILD})`;
