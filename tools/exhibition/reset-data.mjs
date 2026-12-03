#!/usr/bin/env node
import { existsSync, renameSync, rmSync } from 'node:fs';
import { homedir } from 'node:os';
import { isAbsolute, join } from 'node:path';

const purge = process.argv.includes('--purge');

const usablePath = (value) => {
  const trimmed = value?.trim();
  return trimmed !== undefined && trimmed !== '' && isAbsolute(trimmed)
    ? trimmed
    : undefined;
};

const resolveAppData = () => {
  if (process.platform === 'win32') {
    return (
      usablePath(process.env.APPDATA) ?? join(homedir(), 'AppData', 'Roaming')
    );
  }
  if (process.platform === 'darwin') {
    return join(homedir(), 'Library', 'Application Support');
  }
  return usablePath(process.env.XDG_CONFIG_HOME) ?? join(homedir(), '.config');
};

const appData = resolveAppData();
const dataPath = join(appData, 'Pioneer Exhibition');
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
