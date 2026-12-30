// ESLint configuration (flat config). Run with `npm run lint`; CI runs it on every pull request.
import js from '@eslint/js';
import globals from 'globals';

// Globals of the classic scripts in vendor/ and js/, which the app modules use through `window`.
const appScriptGlobals = {
  L: 'readonly',
  opening_hours: 'readonly',
  i18next: 'readonly',
  SunCalc: 'readonly',
  maplibregl: 'readonly',
  MunchiesGpx: 'readonly',
  MunchiesRouteState: 'readonly',
  MunchiesRainRadar: 'readonly',
  MunchiesRainMotion: 'readonly',
  MunchiesMap3D: 'readonly',
  offlineRouteStore: 'readonly',
  munchiesConsent: 'readonly',
  dataLayer: 'writable',
  gtag: 'readonly'
};

// Former script globals that the e2e tests read inside page.evaluate() (see docs/refactor/inventory.md).
const pageGlobalsForTests = {
  ...appScriptGlobals,
  map: 'readonly',
  appState: 'readonly',
  filterState: 'readonly',
  poiVisibilityState: 'readonly',
  activeRouteSource: 'readonly',
  parseOpeningHours: 'readonly'
};

const sharedRules = {
  'no-unused-vars': ['error', { args: 'after-used', argsIgnorePattern: '^_', caughtErrors: 'none', varsIgnorePattern: '^_' }],
  'no-empty': ['error', { allowEmptyCatch: true }],
  eqeqeq: ['error', 'smart'],
  'prefer-const': 'error',
  'no-unused-expressions': 'error'
};
// Modern files only: the classic scripts in js/ and sw.js keep their ES5 style.
const moduleRules = { 'no-var': 'error' };
// App code and service worker: no debug output in production, only warnings and errors that help
// diagnose a failure.
const noDebugConsole = { 'no-console': ['error', { allow: ['warn', 'error'] }] };

export default [
  {
    ignores: [
      'vendor/**', 'node_modules/**', 'map/**', 'legal/**', 'resources/**', 'fetch_data/**',
      '.regression/**', 'test-results/**', 'playwright-report/**'
    ]
  },
  js.configs.recommended,
  { rules: sharedRules },
  {
    // The app: native ES modules in the browser.
    files: ['js/app/**/*.js'],
    languageOptions: {
      sourceType: 'module',
      globals: { ...globals.browser, ...appScriptGlobals }
    },
    rules: { ...moduleRules, ...noDebugConsole }
  },
  {
    // Classic scripts; the UMD helpers are also loaded by the Node unit tests.
    files: ['js/*.js'],
    languageOptions: {
      sourceType: 'script',
      globals: { ...globals.browser, ...appScriptGlobals, module: 'readonly', require: 'readonly', define: 'readonly' }
    }
  },
  {
    files: ['sw.js'],
    languageOptions: { sourceType: 'script', globals: { ...globals.serviceworker } },
    rules: noDebugConsole
  },
  {
    files: ['js/boot.js'],
    rules: noDebugConsole
  },
  {
    files: ['*.config.mjs'],
    languageOptions: { sourceType: 'module', globals: { ...globals.node } },
    rules: moduleRules
  },
  {
    // Node scripts; some drive a browser and pass functions to page.evaluate(), which run in the page.
    files: ['scripts/**/*.mjs'],
    languageOptions: { sourceType: 'module', globals: { ...globals.node, ...globals.browser } },
    rules: moduleRules
  },
  {
    files: ['tests/**/*.mjs'],
    languageOptions: {
      sourceType: 'module',
      globals: { ...globals.node, ...globals.browser, ...pageGlobalsForTests }
    },
    rules: moduleRules
  }
];
