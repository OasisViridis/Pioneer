import { describe, expect, it, vi } from 'vitest';

import type {
  SettingsPreferences,
  SettingsSnapshot,
} from '../../apps/desktop/src/shared/contracts/settings';
import {
  DEFAULT_SETTINGS_PREFERENCES,
  SETTINGS_IPC_CHANNELS,
  SettingsPreferencesSchema,
  SettingsSnapshotSchema,
} from '../../apps/desktop/src/shared/contracts/settings';
import {
  registerSettingsIpc,
  type IpcInvokeEventLike,
  type SettingsIpcDependencies,
  type SettingsRuntimeInfo,
} from '../../apps/desktop/src/main/ipc';
import type {
  SettingsStore,
  SettingsStoreSnapshot,
} from '../../apps/desktop/src/main/settings-store';

const EXPECTED_URL = 'http://localhost:3000/main_window';

const preferences: SettingsPreferences = {
  motion: 'reduce',
  sendShortcut: 'enter',
  companionVisible: true,
  companionRememberPosition: false,
  restoreTabs: false,
  theme: 'dark',
};

const fileSnapshot: SettingsStoreSnapshot = {
  rootPath: 'C:\\workspace',
  preferences: DEFAULT_SETTINGS_PREFERENCES,
  warning: null,
  backupFiles: ['pioneer-settings.json.backup-example'],
};

const runtime: SettingsRuntimeInfo = {
  app: {
    version: '0.1.0',
    buildMode: 'development',
    isPackaged: false,
  },
  dataDirectory: 'C:\\user-data',
  executor: {
    kind: 'pi',
    available: false,
    modelName: null,
    reason: '缺少 Pi 运行时配置或 API 凭据环境变量；Pioneer 不会假装已连接。',
  },
};

function expectedSnapshot(
  overrides: Partial<SettingsSnapshot> = {},
): SettingsSnapshot {
  return SettingsSnapshotSchema.parse({
    rootPath: fileSnapshot.rootPath,
    preferences: fileSnapshot.preferences,
    warning: null,
    data: {
      directory: runtime.dataDirectory,
      settingsFile: 'pioneer-settings.json',
      sessionStateFile: 'pioneer-session-state.json',
      settingsKeys: [
        'rootPath',
        'motion',
        'sendShortcut',
        'companionVisible',
        'companionRememberPosition',
        'restoreTabs',
        'theme',
      ],
      backupFiles: fileSnapshot.backupFiles,
    },
    app: runtime.app,
    executor: runtime.executor,
    ...overrides,
  });
}

function createHarness(
  onPreferencesChanged?: (preferences: SettingsPreferences) => void,
) {
  const handlers = new Map<
    string,
    (event: IpcInvokeEventLike, ...args: unknown[]) => Promise<unknown>
  >();
  const mainFrame = { url: EXPECTED_URL };
  const webContents = { id: 42, getURL: () => EXPECTED_URL, mainFrame };
  const store = {
    loadRoot: vi.fn<SettingsStore['loadRoot']>(() => Promise.resolve(null)),
    saveRoot: vi.fn<SettingsStore['saveRoot']>(() => Promise.resolve()),
    load: vi.fn<SettingsStore['load']>(() => Promise.resolve(fileSnapshot)),
    savePreferences: vi.fn<SettingsStore['savePreferences']>(() =>
      Promise.resolve(fileSnapshot),
    ),
    reset: vi.fn<SettingsStore['reset']>(() =>
      Promise.resolve({
        snapshot: fileSnapshot,
        backupPath: 'C:\\user-data\\pioneer-settings.json.backup-example',
      }),
    ),
  } satisfies SettingsStore;
  const dependencies: SettingsIpcDependencies = {
    expectedRendererUrl: EXPECTED_URL,
    ipcMain: { handle: (channel, handler) => handlers.set(channel, handler) },
    mainWindow: { webContents },
    ...(onPreferencesChanged === undefined ? {} : { onPreferencesChanged }),
    runtime: () => runtime,
    store,
  };
  registerSettingsIpc(dependencies);
  const legitimateEvent = (): IpcInvokeEventLike => ({
    sender: webContents,
    senderFrame: mainFrame,
  });
  return { handlers, legitimateEvent, mainFrame, store, webContents };
}

describe('settings IPC registration', () => {
  it('registers only the settings channels and composes a real data snapshot', async () => {
    const { handlers, legitimateEvent, store } = createHarness();

    expect([...handlers.keys()].sort()).toEqual(
      Object.values(SETTINGS_IPC_CHANNELS).sort(),
    );
    await expect(
      handlers.get(SETTINGS_IPC_CHANNELS.load)?.(legitimateEvent()),
    ).resolves.toEqual(expectedSnapshot());
    expect(store.load).toHaveBeenCalledTimes(1);
  });

  it('rejects foreign senders and payloads before loading the settings file', async () => {
    const { handlers, legitimateEvent, mainFrame, store, webContents } =
      createHarness();
    const load = handlers.get(SETTINGS_IPC_CHANNELS.load);
    if (load === undefined) throw new Error('load handler was not registered');

    await expect(
      load({
        sender: { ...webContents, id: 99 },
        senderFrame: mainFrame,
      }),
    ).rejects.toThrow('Untrusted IPC sender');
    await expect(
      load({ sender: webContents, senderFrame: { url: EXPECTED_URL } }),
    ).rejects.toThrow('Untrusted IPC sender');
    await expect(load(legitimateEvent(), 'unexpected')).rejects.toThrow(
      'Invalid settings load request',
    );
    expect(store.load).not.toHaveBeenCalled();
  });

  it('validates preference writes as one exact record before persisting', async () => {
    const { handlers, legitimateEvent, store } = createHarness();
    const save = handlers.get(SETTINGS_IPC_CHANNELS.savePreferences);
    if (save === undefined) throw new Error('save handler was not registered');

    await expect(save(legitimateEvent(), preferences)).resolves.toEqual(
      expectedSnapshot(),
    );
    expect(store.savePreferences).toHaveBeenCalledWith(
      SettingsPreferencesSchema.parse(preferences),
    );

    store.savePreferences.mockClear();
    await expect(
      save(legitimateEvent(), { ...preferences, motion: 'fast' }),
    ).rejects.toThrow('Invalid settings save request');
    await expect(
      save(legitimateEvent(), { ...preferences, theme: 'neon' }),
    ).rejects.toThrow('Invalid settings save request');
    await expect(save(legitimateEvent(), preferences, 'extra')).rejects.toThrow(
      'Invalid settings save request',
    );
    expect(store.savePreferences).not.toHaveBeenCalled();
  });

  it('notifies the window theme hook after preference saves and resets', async () => {
    const changed = vi.fn<(preferences: SettingsPreferences) => void>();
    const { handlers, legitimateEvent, store } = createHarness(changed);
    store.savePreferences.mockResolvedValueOnce({
      ...fileSnapshot,
      preferences,
    });
    const save = handlers.get(SETTINGS_IPC_CHANNELS.savePreferences);
    if (save === undefined) throw new Error('save handler was not registered');
    const reset = handlers.get(SETTINGS_IPC_CHANNELS.reset);
    if (reset === undefined)
      throw new Error('reset handler was not registered');

    await save(legitimateEvent(), preferences);
    expect(changed).toHaveBeenLastCalledWith(preferences);

    await reset(legitimateEvent());
    expect(changed).toHaveBeenLastCalledWith(DEFAULT_SETTINGS_PREFERENCES);
  });

  it('returns a backed-up reset result and requires a payload-free request', async () => {
    const { handlers, legitimateEvent, store } = createHarness();
    const reset = handlers.get(SETTINGS_IPC_CHANNELS.reset);
    if (reset === undefined)
      throw new Error('reset handler was not registered');

    await expect(reset(legitimateEvent())).resolves.toEqual({
      snapshot: expectedSnapshot(),
      backupPath: 'C:\\user-data\\pioneer-settings.json.backup-example',
    });
    await expect(reset(legitimateEvent(), 'unexpected')).rejects.toThrow(
      'Invalid settings reset request',
    );
    expect(store.reset).toHaveBeenCalledTimes(1);
  });
});
