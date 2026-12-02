import { describe, expect, it, vi } from 'vitest';

import { createSettingsApi } from '../../apps/desktop/src/preload/settings-api';
import {
  DEFAULT_SETTINGS_PREFERENCES,
  SETTINGS_IPC_CHANNELS,
  type SettingsPreferences,
  type SettingsResetResult,
  type SettingsSnapshot,
} from '../../apps/desktop/src/shared/contracts/settings';

const snapshot: SettingsSnapshot = {
  rootPath: 'C:\\workspace',
  preferences: DEFAULT_SETTINGS_PREFERENCES,
  warning: null,
  data: {
    directory: 'C:\\user-data',
    settingsFile: 'pioneer-settings.json',
    sessionStateFile: 'pioneer-session-state.json',
    settingsKeys: ['rootPath', 'motion'],
    backupFiles: [],
  },
  app: {
    version: '0.1.0',
    buildMode: 'development',
    isPackaged: false,
  },
  executor: {
    kind: 'pi',
    available: false,
    modelName: null,
    reason: '未配置',
  },
};

const changedPreferences: SettingsPreferences = {
  ...DEFAULT_SETTINGS_PREFERENCES,
  motion: 'reduce',
  sendShortcut: 'enter',
};

describe('settings preload facade', () => {
  it('uses fixed validated channels and returns parsed snapshots', async () => {
    const invoke = vi
      .fn()
      .mockResolvedValueOnce(snapshot)
      .mockResolvedValueOnce({
        ...snapshot,
        preferences: changedPreferences,
      })
      .mockResolvedValueOnce({
        snapshot,
        backupPath: 'C:\\user-data\\pioneer-settings.json.backup-example',
      } satisfies SettingsResetResult);
    const api = createSettingsApi({ invoke });

    await expect(api.loadSettings()).resolves.toEqual(snapshot);
    await expect(api.savePreferences(changedPreferences)).resolves.toEqual({
      ...snapshot,
      preferences: changedPreferences,
    });
    await expect(api.resetSettings()).resolves.toEqual({
      snapshot,
      backupPath: 'C:\\user-data\\pioneer-settings.json.backup-example',
    });
    expect(invoke.mock.calls).toEqual([
      [SETTINGS_IPC_CHANNELS.load],
      [SETTINGS_IPC_CHANNELS.savePreferences, changedPreferences],
      [SETTINGS_IPC_CHANNELS.reset],
    ]);
  });

  it('rejects invalid preferences before invoking main', async () => {
    const invoke = vi.fn().mockResolvedValue(snapshot);
    const api = createSettingsApi({ invoke });

    await expect(
      api.savePreferences({ ...changedPreferences, motion: 'fast' } as never),
    ).rejects.toThrow();
    expect(invoke).not.toHaveBeenCalled();
  });

  it('rejects corrupt reply shapes from main', async () => {
    const invoke = vi
      .fn()
      .mockResolvedValueOnce({ ...snapshot, command: 'execute' })
      .mockResolvedValueOnce({ snapshot: { secret: true }, backupPath: null });
    const api = createSettingsApi({ invoke });

    await expect(api.loadSettings()).rejects.toThrow();
    await expect(api.resetSettings()).rejects.toThrow();
  });
});
