import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: '.',
  testMatch: [
    'pioneer-v22-server.e2e.spec.ts',
    'design-mappings.e2e.spec.ts',
    'design-decoration.e2e.spec.ts',
    'window-lifecycle.e2e.spec.ts',
    'dark-theme-startup.e2e.spec.ts',
    'offline-fonts.e2e.spec.ts',
    'v22-inspector-overlays.e2e.spec.ts',
  ],
  outputDir: 'test-output/artifacts',
  fullyParallel: false,
  workers: 1,
  reporter: [
    ['line'],
    ['html', { outputFolder: 'test-output/report', open: 'never' }],
    ['json', { outputFile: 'test-output/results.json' }],
  ],
  timeout: 60_000,
  expect: {
    timeout: 8_000,
  },
  use: {
    trace: 'retain-on-failure',
  },
});
