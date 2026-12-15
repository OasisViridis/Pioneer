import { defineConfig } from '@playwright/test';

/**
 * The exhibition suite drives the packaged `Pioneer Exhibition` executable over
 * Chromium CDP; the shipped build disables the inspect-arguments fuse, so
 * `_electron.launch` cannot attach. `pnpm exhibition:portable` must have built
 * `apps/desktop/out-exhibition/Pioneer Exhibition-win32-x64` before this runs.
 */
export default defineConfig({
  testDir: '.',
  testMatch: ['exhibition-demo.e2e.spec.ts', 'exhibition-strict.e2e.spec.ts'],
  outputDir: 'test-output/exhibition',
  fullyParallel: false,
  workers: 1,
  reporter: 'line',
  timeout: 120_000,
  expect: {
    timeout: 12_000,
  },
  use: {
    trace: 'off',
  },
});
