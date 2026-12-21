import { defineConfig } from '@playwright/test';
import base from './playwright.config';

/**
 * redesign-1-grundlook: `npm run test:voll` – EVERY spec on the three projects of `test:schnell`: iPhone Pro Max and
 * iPad Pro in WebKit (Safari's engine), desktop in Chromium. The old 19-project configuration (playwright.config.ts)
 * stays as `npm run test:archiv` and is no longer run (docs/fixkostenkonto/WACKLER.md).
 *
 * perf.spec.ts measures frames through the Chrome DevTools protocol (CPU throttling, tracing), so it cannot run in
 * WebKit: it gets its own Chromium projects with the iPhone Pro Max viewport, after all others, as before.
 */
const workers = Number(process.env.VOLL_WORKERS ?? 3);
const proMax = { viewport: { width: 440, height: 956 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true };

export default defineConfig({
  ...base,
  workers,
  reporter: [['list']],
  // VOLL_ACTION_TIMEOUT=<ms>: a shorter action timeout for a quick diagnostic pass (a missing element fails at once
  // instead of after the whole test timeout); unset in the real run
  use: { ...base.use, ...(process.env.VOLL_ACTION_TIMEOUT ? { actionTimeout: Number(process.env.VOLL_ACTION_TIMEOUT) } : {}) },
  projects: [
    {
      name: 'iphone-pro-max',
      testIgnore: /perf\.spec\.ts/,
      timeout: 120_000,
      use: { browserName: 'webkit', ...proMax },
    },
    {
      name: 'ipad-pro',
      testIgnore: /perf\.spec\.ts/,
      timeout: 120_000,
      use: { browserName: 'webkit', viewport: { width: 1032, height: 1376 }, deviceScaleFactor: 2, hasTouch: true },
    },
    {
      name: 'desktop',
      testIgnore: /perf\.spec\.ts/,
      // as the two WebKit projects: 30 s were too short for the long specs on a loaded 4-core runner
      timeout: 120_000,
      use: { browserName: 'chromium', viewport: { width: 1440, height: 900 } },
    },
    {
      // scrolling and tab switch measured on the reference phone, after every other project: no test competes for the CPU
      name: 'perf',
      testMatch: /perf\.spec\.ts/,
      grepInvert: /Feier/,
      dependencies: ['iphone-pro-max', 'ipad-pro', 'desktop'],
      use: { browserName: 'chromium', ...proMax },
    },
    {
      name: 'perf-feier',
      testMatch: /perf\.spec\.ts/,
      grep: /Feier/,
      dependencies: ['perf'],
      use: { browserName: 'chromium', ...proMax },
    },
  ],
});
