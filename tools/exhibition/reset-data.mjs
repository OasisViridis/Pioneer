#!/usr/bin/env node
import { existsSync, renameSync, rmSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';

const purge = process.argv.includes('--purge');
const appData =
  process.platform === 'win32'
    ? process.env.APPDATA
    : process.platform === 'darwin'
      ? path.join(homedir(), 'Library', 'Application Support')
      : (process.env.XDG_CONFIG_HOME ?? path.join(homedir(), '.config'));
if (appData === undefined) {
  console.error(
    '[exhibition:reset] cannot resolve the per-user data directory',
  );
  process.exitCode = 1;
} else {
  const dataPath = path.join(appData, 'Pioneer Exhibition');
  if (!existsSync(dataPath)) {
    console.log(`[exhibition:reset] nothing to reset: ${dataPath}`);
  } else if (purge) {
    rmSync(dataPath, { force: true, recursive: true });
    console.log(`[exhibition:reset] removed: ${dataPath}`);
  } else {
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const backupPath = `${dataPath}.backup-${stamp}`;
    renameSync(dataPath, backupPath);
    console.log(`[exhibition:reset] backed up: ${backupPath}`);
    console.log(
      '[exhibition:reset] the next exhibition launch will seed clean data',
    );
  }
}
