import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const desktopReact = fileURLToPath(
  new URL('./apps/desktop/node_modules/react', import.meta.url),
);
const desktopReactDom = fileURLToPath(
  new URL('./apps/desktop/node_modules/react-dom', import.meta.url),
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
