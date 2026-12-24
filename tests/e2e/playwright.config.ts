import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: '.',
  testMatch: [
    'pioneer.e2e.spec.ts',
    'design-mappings.e2e.spec.ts',
    'design-decoration.e2e.spec.ts',
    'design-states.e2e.spec.ts',
    'window-lifecycle.e2e.spec.ts',
    'tab-strip.e2e.spec.ts',
    'catalog-state.e2e.spec.ts',
    'settings-preferences.e2e.spec.ts',
    'dark-theme-startup.e2e.spec.ts',
    'offline-fonts.e2e.spec.ts',
    'p1-session.e2e.spec.ts',
    'session-lifecycle.e2e.spec.ts',
    'p2-run.e2e.spec.ts',
    'p3-panels.e2e.spec.ts',
    'agent-edit.e2e.spec.ts',
    'result-review.e2e.spec.ts',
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
  timeout: 30_000,
  expect: {
    timeout: 4_000,
  },
  use: {
    trace: 'retain-on-failure',
  },
});
