import {
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  rename,
  rm,
  writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  DEFAULT_SETTINGS_PREFERENCES,
  type SettingsPreferences,
} from '../../apps/desktop/src/shared/contracts/settings';
import {
  SETTINGS_FILE_NAME,
  SettingsStoreError,
  createSettingsStore,
  type SettingsStoreFs,
} from '../../apps/desktop/src/main/settings-store';

const temporaryDirectories: string[] = [];

function deferred(): { promise: Promise<void>; resolve: () => void } {
  let resolve!: () => void;
  const promise = new Promise<void>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

async function createUserDataDirectory(): Promise<string> {
  const directory = await mkdtemp(join(tmpdir(), 'pioneer-settings-'));
  temporaryDirectories.push(directory);
  return directory;
}

const customPreferences: SettingsPreferences = {
  motion: 'reduce',
  sendShortcut: 'enter',
  companionVisible: true,
  companionRememberPosition: false,
  restoreTabs: false,
  theme: 'dark',
};

afterEach(async () => {
  await Promise.all(
    temporaryDirectories
      .splice(0)
      .map((directory) => rm(directory, { force: true, recursive: true })),
  );
});

describe('isolated settings store', () => {
  it('recovers defaults when no settings record exists', async () => {
    const userDataPath = await createUserDataDirectory();
    const store = createSettingsStore(userDataPath);

    await expect(store.loadRoot()).resolves.toBeNull();
    await expect(store.load()).resolves.toEqual({
      rootPath: null,
      preferences: DEFAULT_SETTINGS_PREFERENCES,
      warning: null,
      backupFiles: [],
    });
  });

  it('persists rootPath and preferences atomically below the injected userData directory', async () => {
    const userDataPath = await createUserDataDirectory();
    const store = createSettingsStore(userDataPath);

    await store.saveRoot('C:\\workspace');

    const files = await readdir(userDataPath);
    expect(files).toEqual([SETTINGS_FILE_NAME]);
    const record: unknown = JSON.parse(
      await readFile(join(userDataPath, SETTINGS_FILE_NAME), 'utf8'),
    );
    expect(record).toEqual({
      rootPath: 'C:\\workspace',
      preferences: DEFAULT_SETTINGS_PREFERENCES,
    });
    await expect(store.loadRoot()).resolves.toBe('C:\\workspace');
  });

  it('keeps the existing record when temporary sibling replacement fails', async () => {
    const userDataPath = await createUserDataDirectory();
    await createSettingsStore(userDataPath).saveRoot('C:\\before');
    const writes: string[] = [];
    const failingStore = createSettingsStore(userDataPath, {
      mkdir,
      readFile,
      rename: () => Promise.reject(new Error('simulated replacement failure')),
      rm,
      writeFile: async (path, data, options) => {
        writes.push(path);
        return writeFile(path, data, options);
      },
    });

    await expect(failingStore.saveRoot('C:\\after')).rejects.toThrow(
      'simulated replacement failure',
    );
    await expect(createSettingsStore(userDataPath).loadRoot()).resolves.toBe(
      'C:\\before',
    );
    expect(writes).toHaveLength(1);
    expect(writes[0]).toMatch(
      new RegExp(`^${userDataPath.replace(/\\/g, '\\\\')}`),
    );
    expect(await readdir(userDataPath)).toEqual([SETTINGS_FILE_NAME]);
  });

  it('loads legacy rootPath-only records with default preferences without rewriting them', async () => {
    const userDataPath = await createUserDataDirectory();
    const settingsPath = join(userDataPath, SETTINGS_FILE_NAME);
    const legacy = JSON.stringify({ rootPath: 'C:\\legacy' });
    await writeFile(settingsPath, legacy, 'utf8');

    const store = createSettingsStore(userDataPath);
    await expect(store.loadRoot()).resolves.toBe('C:\\legacy');
    await expect(store.load()).resolves.toEqual({
      rootPath: 'C:\\legacy',
      preferences: DEFAULT_SETTINGS_PREFERENCES,
      warning: null,
      backupFiles: [],
    });
    await expect(readFile(settingsPath, 'utf8')).resolves.toBe(legacy);
  });

  it('loads preferences written before the theme field existed by defaulting theme to light', async () => {
    const userDataPath = await createUserDataDirectory();
    const settingsPath = join(userDataPath, SETTINGS_FILE_NAME);
    const legacyPreferences = {
      motion: 'reduce',
      sendShortcut: 'enter',
      companionVisible: true,
      companionRememberPosition: false,
      restoreTabs: false,
    } as const;
    const legacy = JSON.stringify({
      rootPath: 'C:\\legacy',
      preferences: legacyPreferences,
    });
    await writeFile(settingsPath, legacy, 'utf8');

    const store = createSettingsStore(userDataPath);
    await expect(store.load()).resolves.toEqual({
      rootPath: 'C:\\legacy',
      preferences: { ...legacyPreferences, theme: 'light' },
      warning: null,
      backupFiles: [],
    });
    await expect(readFile(settingsPath, 'utf8')).resolves.toBe(legacy);
    await expect(readdir(userDataPath)).resolves.toEqual([SETTINGS_FILE_NAME]);
  });

  it('round-trips preferences while preserving rootPath across store instances', async () => {
    const userDataPath = await createUserDataDirectory();
    const store = createSettingsStore(userDataPath);

    await store.saveRoot('C:\\workspace');
    await store.savePreferences(customPreferences);

    await expect(store.loadRoot()).resolves.toBe('C:\\workspace');
    const restored = await createSettingsStore(userDataPath).load();
    expect(restored.rootPath).toBe('C:\\workspace');
    expect(restored.preferences).toEqual(customPreferences);
    expect(restored.warning).toBeNull();
  });

  it.each(['light', 'dark', 'system'] as const)(
    'round-trips the %s theme preference',
    async (theme) => {
      const userDataPath = await createUserDataDirectory();
      const store = createSettingsStore(userDataPath);

      await store.savePreferences({ ...customPreferences, theme });

      const restored = await createSettingsStore(userDataPath).load();
      expect(restored.preferences.theme).toBe(theme);
      expect(restored.warning).toBeNull();
    },
  );

  it.each([
    ['an unknown theme value', { theme: 'neon' }],
    ['a non-string theme value', { theme: 123 }],
    ['an unknown preference key', { legacyAccent: true }],
  ] as const)(
    'treats %s on disk as corrupt and preserves the original bytes',
    async (_label, overrides) => {
      const userDataPath = await createUserDataDirectory();
      const settingsPath = join(userDataPath, SETTINGS_FILE_NAME);
      const invalidContents = JSON.stringify({
        rootPath: 'C:\\workspace',
        preferences: { ...customPreferences, ...overrides },
      });
      await writeFile(settingsPath, invalidContents, 'utf8');

      const store = createSettingsStore(userDataPath);
      const snapshot = await store.load();
      expect(snapshot.warning?.code).toBe('CORRUPT_RECORD');
      const backupPath = snapshot.warning?.backupPath;
      if (backupPath === null || backupPath === undefined)
        throw new Error('Missing corrupt backup path');
      await expect(readFile(backupPath, 'utf8')).resolves.toBe(invalidContents);
      expect(snapshot.backupFiles).toContain(basename(backupPath));
    },
  );

  it('backs up a corrupt record before recovering defaults instead of overwriting it', async () => {
    const userDataPath = await createUserDataDirectory();
    const settingsPath = join(userDataPath, SETTINGS_FILE_NAME);
    const corruptContents = '{ definitely not JSON';
    await writeFile(settingsPath, corruptContents, 'utf8');

    const store = createSettingsStore(userDataPath);
    await expect(store.loadRoot()).resolves.toBeNull();

    const backups = (await readdir(userDataPath)).filter((name) =>
      name.startsWith(`${SETTINGS_FILE_NAME}.corrupt-`),
    );
    expect(backups).toHaveLength(1);
    const backupName = backups[0];
    if (backupName === undefined) throw new Error('Missing corrupt backup');
    await expect(
      readFile(join(userDataPath, backupName), 'utf8'),
    ).resolves.toBe(corruptContents);

    const recovered = await store.load();
    expect(recovered.rootPath).toBeNull();
    expect(recovered.preferences).toEqual(DEFAULT_SETTINGS_PREFERENCES);
    expect(recovered.warning?.code).toBe('CORRUPT_RECORD');
    const recoveredBackup = recovered.warning?.backupPath;
    if (recoveredBackup === null || recoveredBackup === undefined)
      throw new Error('Missing recovered backup path');
    expect(recoveredBackup).toContain(backupName);
    expect(recovered.backupFiles).toContain(backupName);

    await store.saveRoot('C:\\after-recovery');
    await expect(store.loadRoot()).resolves.toBe('C:\\after-recovery');
    await expect(
      readFile(join(userDataPath, backupName), 'utf8'),
    ).resolves.toBe(corruptContents);
  });

  it('serializes concurrent corrupt loads so one backup rename cannot trigger a false BACKUP_FAILED', async () => {
    const userDataPath = await createUserDataDirectory();
    const settingsPath = join(userDataPath, SETTINGS_FILE_NAME);
    const corruptContents = '{ concurrent corrupt settings';
    await writeFile(settingsPath, corruptContents, 'utf8');
    const firstReadEntered = deferred();
    const releaseFirstRead = deferred();
    let readCalls = 0;
    let renameCalls = 0;
    const gatedFs: SettingsStoreFs = {
      mkdir,
      readFile: async (path, encoding) => {
        readCalls += 1;
        if (readCalls === 1) {
          firstReadEntered.resolve();
          await releaseFirstRead.promise;
        }
        return readFile(path, encoding);
      },
      readdir,
      rename: async (oldPath, newPath) => {
        renameCalls += 1;
        return rename(oldPath, newPath);
      },
      rm,
      writeFile,
    };
    const store = createSettingsStore(userDataPath, gatedFs);

    const snapshotPromise = store.load();
    const rootPromise = store.loadRoot();
    await firstReadEntered.promise;
    for (let tick = 0; tick < 4; tick += 1) await Promise.resolve();
    expect(readCalls).toBe(1);
    expect(renameCalls).toBe(0);
    releaseFirstRead.resolve();
    const [snapshot, rootPath] = await Promise.all([
      snapshotPromise,
      rootPromise,
    ]);

    expect(rootPath).toBeNull();
    expect(snapshot.warning?.code).toBe('CORRUPT_RECORD');
    expect(snapshot.warning?.backupPath).not.toBeNull();
    expect(renameCalls).toBe(1);
    await expect(
      store.saveRoot('C:\\after-concurrent-load'),
    ).resolves.toBeUndefined();
    await expect(store.loadRoot()).resolves.toBe('C:\\after-concurrent-load');
  });

  it('clears the corrupt warning after a user preference write while keeping the backup listed', async () => {
    const userDataPath = await createUserDataDirectory();
    await writeFile(
      join(userDataPath, SETTINGS_FILE_NAME),
      '{ broken settings',
      'utf8',
    );
    const store = createSettingsStore(userDataPath);

    const recovered = await store.load();
    expect(recovered.warning?.code).toBe('CORRUPT_RECORD');
    const saved = await store.savePreferences(customPreferences);
    expect(saved.warning).toBeNull();
    expect(saved.preferences).toEqual(customPreferences);
    expect(saved.backupFiles).toHaveLength(1);
  });

  it('treats an unknown record field as invalid and preserves the original bytes', async () => {
    const userDataPath = await createUserDataDirectory();
    const settingsPath = join(userDataPath, SETTINGS_FILE_NAME);
    const invalidContents = JSON.stringify({
      rootPath: 'C:\\workspace',
      unexpected: true,
    });
    await writeFile(settingsPath, invalidContents, 'utf8');

    const store = createSettingsStore(userDataPath);
    await expect(store.loadRoot()).resolves.toBeNull();
    const snapshot = await store.load();
    expect(snapshot.warning?.code).toBe('CORRUPT_RECORD');
    const backupPath = snapshot.warning?.backupPath;
    if (backupPath === null || backupPath === undefined)
      throw new Error('Missing corrupt backup path');
    await expect(readFile(backupPath, 'utf8')).resolves.toBe(invalidContents);
  });

  it('blocks writes and keeps the corrupt bytes when the backup rename fails', async () => {
    const userDataPath = await createUserDataDirectory();
    const settingsPath = join(userDataPath, SETTINGS_FILE_NAME);
    const corruptContents = '{ blocked';
    await writeFile(settingsPath, corruptContents, 'utf8');
    const blockedStore = createSettingsStore(userDataPath, {
      mkdir,
      readFile,
      rename: () => Promise.reject(new Error('simulated rename failure')),
      rm,
      writeFile,
    });

    await expect(blockedStore.loadRoot()).resolves.toBeNull();
    const snapshot = await blockedStore.load();
    expect(snapshot.warning?.code).toBe('BACKUP_FAILED');
    await expect(blockedStore.saveRoot('C:\\blocked')).rejects.toThrow();
    await expect(readFile(settingsPath, 'utf8')).resolves.toBe(corruptContents);
  });

  it('backs up the current file before reset restores default preferences and keeps rootPath', async () => {
    const userDataPath = await createUserDataDirectory();
    const settingsPath = join(userDataPath, SETTINGS_FILE_NAME);
    const store = createSettingsStore(userDataPath);
    await store.saveRoot('C:\\workspace');
    await store.savePreferences(customPreferences);
    const beforeReset = await readFile(settingsPath, 'utf8');

    const outcome = await store.reset();

    expect(outcome.backupPath).not.toBeNull();
    const backupPath = outcome.backupPath;
    if (backupPath === null) throw new Error('Missing reset backup');
    await expect(readFile(backupPath, 'utf8')).resolves.toBe(beforeReset);
    expect(outcome.snapshot.rootPath).toBe('C:\\workspace');
    expect(outcome.snapshot.preferences).toEqual(DEFAULT_SETTINGS_PREFERENCES);
    expect(outcome.snapshot.warning).toBeNull();
    expect(outcome.snapshot.backupFiles).toContain(basename(backupPath));
    const afterReset = JSON.parse(
      await readFile(settingsPath, 'utf8'),
    ) as unknown;
    expect(afterReset).toEqual({
      rootPath: 'C:\\workspace',
      preferences: DEFAULT_SETTINGS_PREFERENCES,
    });
  });

  it('writes defaults on reset when no settings file existed', async () => {
    const userDataPath = await createUserDataDirectory();
    const outcome = await createSettingsStore(userDataPath).reset();

    expect(outcome.backupPath).toBeNull();
    expect(outcome.snapshot.preferences).toEqual(DEFAULT_SETTINGS_PREFERENCES);
    expect(
      JSON.parse(
        await readFile(join(userDataPath, SETTINGS_FILE_NAME), 'utf8'),
      ),
    ).toEqual({ preferences: DEFAULT_SETTINGS_PREFERENCES });
  });

  it('blocks writes with READ_FAILED and preserves bytes when reading fails for a non-ENOENT reason', async () => {
    const userDataPath = await createUserDataDirectory();
    const settingsPath = join(userDataPath, SETTINGS_FILE_NAME);
    const original = JSON.stringify({ rootPath: 'C:\\original' });
    await writeFile(settingsPath, original, 'utf8');
    const readFailingStore = createSettingsStore(userDataPath, {
      mkdir,
      readFile: () =>
        Promise.reject(
          Object.assign(new Error('permission denied'), { code: 'EACCES' }),
        ),
      readdir,
      rename,
      rm,
      writeFile,
    });

    const snapshot = await readFailingStore.load();
    expect(snapshot.rootPath).toBeNull();
    expect(snapshot.preferences).toEqual(DEFAULT_SETTINGS_PREFERENCES);
    expect(snapshot.warning?.code).toBe('READ_FAILED');
    expect(snapshot.warning?.backupPath).toBeNull();
    expect(snapshot.backupFiles).toEqual([]);
    await expect(readdir(userDataPath)).resolves.toEqual([SETTINGS_FILE_NAME]);

    await expect(
      readFailingStore.saveRoot('C:\\blocked'),
    ).rejects.toMatchObject<Partial<SettingsStoreError>>({
      name: 'SettingsStoreError',
      code: 'WRITE_BLOCKED',
    });
    await expect(
      readFailingStore.savePreferences(customPreferences),
    ).rejects.toMatchObject<Partial<SettingsStoreError>>({
      name: 'SettingsStoreError',
      code: 'WRITE_BLOCKED',
    });
    await expect(readFile(settingsPath, 'utf8')).resolves.toBe(original);
    await expect(readdir(userDataPath)).resolves.toEqual([SETTINGS_FILE_NAME]);
  });

  it('recovers a store blocked by a failed read when reset backs up the file and writes defaults', async () => {
    const userDataPath = await createUserDataDirectory();
    const settingsPath = join(userDataPath, SETTINGS_FILE_NAME);
    const original = JSON.stringify({ rootPath: 'C:\\unreadable' });
    await writeFile(settingsPath, original, 'utf8');
    let failReads = true;
    const store = createSettingsStore(userDataPath, {
      mkdir,
      readFile: async (path, encoding) => {
        if (failReads) {
          throw Object.assign(new Error('read unavailable'), { code: 'EIO' });
        }
        return readFile(path, encoding);
      },
      readdir,
      rename,
      rm,
      writeFile,
    });

    const blocked = await store.load();
    expect(blocked.warning?.code).toBe('READ_FAILED');
    await expect(store.saveRoot('C:\\blocked')).rejects.toMatchObject({
      code: 'WRITE_BLOCKED',
    });

    const outcome = await store.reset();
    expect(outcome.backupPath).not.toBeNull();
    const backupPath = outcome.backupPath;
    if (backupPath === null) throw new Error('Missing reset backup');
    await expect(readFile(backupPath, 'utf8')).resolves.toBe(original);
    expect(outcome.snapshot.rootPath).toBeNull();
    expect(outcome.snapshot.preferences).toEqual(DEFAULT_SETTINGS_PREFERENCES);
    expect(outcome.snapshot.warning).toBeNull();
    failReads = false;
    await expect(store.load()).resolves.toEqual({
      rootPath: null,
      preferences: DEFAULT_SETTINGS_PREFERENCES,
      warning: null,
      backupFiles: [basename(backupPath)],
    });
    await expect(store.saveRoot('C:\\recovered')).resolves.toBeUndefined();
    await expect(store.loadRoot()).resolves.toBe('C:\\recovered');
  });

  it('refuses reset with BACKUP_FAILED and preserves the record when the backup rename fails', async () => {
    const userDataPath = await createUserDataDirectory();
    const settingsPath = join(userDataPath, SETTINGS_FILE_NAME);
    const original = JSON.stringify({ rootPath: 'C:\\workspace' });
    await writeFile(settingsPath, original, 'utf8');
    const store = createSettingsStore(userDataPath, {
      mkdir,
      readFile,
      readdir,
      rename: () =>
        Promise.reject(
          Object.assign(new Error('rename denied'), { code: 'EPERM' }),
        ),
      rm,
      writeFile,
    });

    await expect(store.reset()).rejects.toMatchObject<
      Partial<SettingsStoreError>
    >({
      name: 'SettingsStoreError',
      code: 'BACKUP_FAILED',
    });
    await expect(readFile(settingsPath, 'utf8')).resolves.toBe(original);
    await expect(readdir(userDataPath)).resolves.toEqual([SETTINGS_FILE_NAME]);
  });

  it('preserves the reset backup when writeRecord fails after the backup rename', async () => {
    const userDataPath = await createUserDataDirectory();
    const settingsPath = join(userDataPath, SETTINGS_FILE_NAME);
    const original = JSON.stringify({ rootPath: 'C:\\workspace' });
    await writeFile(settingsPath, original, 'utf8');
    let renameCalls = 0;
    const store = createSettingsStore(userDataPath, {
      mkdir,
      readFile,
      readdir,
      rename: async (oldPath, newPath) => {
        renameCalls += 1;
        if (renameCalls === 1) return rename(oldPath, newPath);
        throw new Error('record replacement failed');
      },
      rm,
      writeFile,
    });

    await expect(store.reset()).rejects.toThrow('record replacement failed');
    expect(renameCalls).toBe(2);
    const entries = await readdir(userDataPath);
    expect(entries).toHaveLength(1);
    const backupName = entries[0];
    if (backupName === undefined) throw new Error('Missing reset backup');
    expect(backupName.startsWith(`${SETTINGS_FILE_NAME}.backup-`)).toBe(true);
    await expect(
      readFile(join(userDataPath, backupName), 'utf8'),
    ).resolves.toBe(original);

    const restored = await createSettingsStore(userDataPath).load();
    expect(restored.rootPath).toBeNull();
    expect(restored.preferences).toEqual(DEFAULT_SETTINGS_PREFERENCES);
    expect(restored.warning).toBeNull();
    expect(restored.backupFiles).toEqual([backupName]);
  });
});
