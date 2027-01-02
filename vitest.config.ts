import { createRequire } from 'node:module';
import { dirname } from 'node:path';
import { defineConfig } from 'vitest/config';

const desktopRequire = createRequire(
  new URL('./apps/desktop/package.json', import.meta.url),
);
const desktopReact = dirname(desktopRequire.resolve('react/package.json'));
const desktopReactDom = dirname(
  desktopRequire.resolve('react-dom/package.json'),
);

export default defineConfig({
  resolve: {
    alias: {
      react: desktopReact,
      'react-dom': desktopReactDom,
    },
    dedupe: ['react', 'react-dom'],
  },
  test: {
    include: ['tests/contract/**/*.test.ts'],
  },
});
