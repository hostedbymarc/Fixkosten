import { defineConfig } from '@playwright/test';
import base from './playwright.config';

/**
 * aufraeumen-3: `npm run test:schnell` – at most 20 minutes. Three projects only: iPhone Pro Max and iPad Pro in
 * WebKit (Safari's engine), desktop in Chromium. Which specs run is set by scripts/test-schnell.mjs: every spec with
 * the tag @kern plus every spec the branch touches. The full suite stays as `npm run test:voll` (playwright.config.ts).
 */
const workers = Number(process.env.SCHNELL_WORKERS ?? 3);

export default defineConfig({
  ...base,
  // no retries: one run, red is red (the import-hang gate of e2e/fixtures.ts stays as in the full suite)
  retries: 0,
  workers,
  reporter: [['list']],
  projects: [
    {
      name: 'iphone-pro-max',
      timeout: 120_000,
      use: { browserName: 'webkit', viewport: { width: 440, height: 956 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true },
    },
    {
      name: 'ipad-pro',
      timeout: 120_000,
      use: { browserName: 'webkit', viewport: { width: 1032, height: 1376 }, deviceScaleFactor: 2, hasTouch: true },
    },
    {
      name: 'desktop',
      use: { browserName: 'chromium', viewport: { width: 1440, height: 900 } },
    },
  ],
});
