#!/usr/bin/env node
const path = require('node:path');
const { api, utils } = require('@electron-forge/core');
const { createJiti } = require('jiti');

const appDir = path.resolve(__dirname, '..');

async function loadExhibitionConfig() {
  const jiti = createJiti(__filename);
  const loaded = await jiti.import(
    path.join(appDir, 'forge.exhibition.config.ts'),
  );
  return loaded.default ?? loaded;
}

async function main() {
  const mode = process.argv[2];
  if (mode !== 'start' && mode !== 'package') {
    throw new Error('Usage: exhibition-forge.cjs <start|package>');
  }

  utils.registerForgeConfigForDirectory(appDir, await loadExhibitionConfig());

  if (mode === 'start') {
    await api.start({ dir: appDir, interactive: true });
    return;
  }

  await api.package({ dir: appDir, interactive: true });
  console.log('[exhibition] packaged under apps/desktop/out-exhibition');
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
