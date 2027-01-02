import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: '.',
  testMatch: ['v22-dark-visual.candidate.spec.ts'],
  outputDir: 'test-output/visual/artifacts',
  fullyParallel: false,
  workers: 1,
  reporter: [
    ['line'],
    ['html', { outputFolder: 'test-output/visual/report', open: 'never' }],
    ['json', { outputFile: 'test-output/visual/results.json' }],
  ],
  timeout: 120_000,
  expect: {
    timeout: 12_000,
  },
  use: {
    trace: 'retain-on-failure',
  },
});
