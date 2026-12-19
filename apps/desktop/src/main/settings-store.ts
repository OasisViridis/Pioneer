import { randomUUID } from 'node:crypto';
import {
  mkdir,
  readFile,
  readdir,
  rename,
  rm,
  writeFile,
} from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { z } from 'zod';

import {
  DEFAULT_SETTINGS_PREFERENCES,
  SettingsPreferencesSchema,
  ThemePreferenceSchema,
  type SettingsPreferences,
  type SettingsWarning,
} from '../shared/contracts/settings';

export const SETTINGS_FILE_NAME = 'pioneer-settings.json';

/**
 * Older records may carry a preferences object from before `theme` existed.
 * Missing `theme` is filled with the default on read; invalid values and
 * unknown fields are still rejected as corrupt.
 */
const StoredSettingsPreferencesSchema = SettingsPreferencesSchema.extend({
  theme: ThemePreferenceSchema.optional(),
}).strict();

/**
 * A legacy record only carries `rootPath`; a current record adds preferences.
 * Unknown fields are deliberately rejected so an unexpected writer is preserved
 * as a timestamped backup instead of being silently replaced.
 */
export const SettingsRecordSchema = z
  .object({
    rootPath: z.string().min(1).optional(),
    preferences: StoredSettingsPreferencesSchema.optional(),
  })
  .strict();

export interface StoredSettingsRecord {
  rootPath?: string;
  preferences: SettingsPreferences;
}

export interface SettingsStoreSnapshot {
  rootPath: string | null;
  preferences: SettingsPreferences;
  warning: SettingsWarning | null;
  /** Timestamped corrupt/reset backups currently in the userData directory. */
  backupFiles: string[];
}

export interface SettingsResetOutcome {
  snapshot: SettingsStoreSnapshot;
  backupPath: string | null;
}

export interface SettingsStore {
  loadRoot(): Promise<string | null>;
  saveRoot(rootPath: string): Promise<void>;
  load(): Promise<SettingsStoreSnapshot>;
  savePreferences(
    preferences: SettingsPreferences,
  ): Promise<SettingsStoreSnapshot>;
  reset(): Promise<SettingsResetOutcome>;
}

export interface SettingsStoreFs {
  mkdir(
    path: string,
    options: { recursive: true },
  ): Promise<string | undefined>;
  readFile(path: string, encoding: 'utf8'): Promise<string>;
  rename(oldPath: string, newPath: string): Promise<void>;
  rm(path: string, options: { force: true }): Promise<void>;
  writeFile(
    path: string,
    data: string,
    options: { encoding: 'utf8'; flag: 'w' },
  ): Promise<void>;
  readdir?(path: string): Promise<string[]>;
}

const nodeSettingsStoreFs: SettingsStoreFs = {
  mkdir,
  readFile,
  readdir,
  rename,
  rm,
  writeFile,
};

export class SettingsStoreError extends Error {
  readonly code: 'BACKUP_FAILED' | 'WRITE_BLOCKED';

  constructor(
    code: 'BACKUP_FAILED' | 'WRITE_BLOCKED',
    message: string,
    options?: ErrorOptions,
  ) {
    super(message, options);
    this.name = 'SettingsStoreError';
    this.code = code;
  }
}

interface SettingsReadResult {
  record: StoredSettingsRecord | null;
  warning: SettingsWarning | null;
  filePresent: boolean;
}

function isMissingFileError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    error.code === 'ENOENT'
  );
}

function newBackupPath(
  userDataPath: string,
  kind: 'corrupt' | 'backup',
): string {
  const stamp = new Date().toISOString().replace(/[:.]/gu, '-');
  return join(
    userDataPath,
    `${SETTINGS_FILE_NAME}.${kind}-${stamp}-${randomUUID().slice(0, 8)}`,
  );
}

const corruptWarning = (backupPath: string | null): SettingsWarning => ({
  code: backupPath === null ? 'BACKUP_FAILED' : 'CORRUPT_RECORD',
  backupPath,
  message:
    backupPath === null
      ? '设置文件损坏，且无法创建备份；为防止覆盖原记录，写入已暂停。'
      : `设置文件损坏，原记录已备份到 ${backupPath}，当前使用默认偏好。`,
});

const readFailedWarning = (): SettingsWarning => ({
  code: 'READ_FAILED',
  backupPath: null,
  message: '无法读取设置文件；为保护原记录，写入已暂停。',
});

/** The sole settings persistence seam. Its file is always below the supplied userData directory. */
export function createSettingsStore(
  userDataPath: string,
  fs: SettingsStoreFs = nodeSettingsStoreFs,
): SettingsStore {
  const settingsPath = join(userDataPath, SETTINGS_FILE_NAME);
  let writeQueue: Promise<void> = Promise.resolve();
  let pendingWarning: SettingsWarning | null = null;
  let writesBlocked = false;

  const listBackupFiles = async (): Promise<string[]> => {
    if (fs.readdir === undefined) return [];
    try {
      const names = await fs.readdir(userDataPath);
      return names
        .filter(
          (name) =>
            name.startsWith(`${SETTINGS_FILE_NAME}.corrupt-`) ||
            name.startsWith(`${SETTINGS_FILE_NAME}.backup-`),
        )
        .sort();
    } catch {
      return [];
    }
  };

  const readSettings = async (): Promise<SettingsReadResult> => {
    let contents: string;
    try {
      contents = await fs.readFile(settingsPath, 'utf8');
    } catch (error) {
      if (isMissingFileError(error)) {
        return { record: null, warning: pendingWarning, filePresent: false };
      }
      pendingWarning = readFailedWarning();
      writesBlocked = true;
      return { record: null, warning: pendingWarning, filePresent: true };
    }

    let parsed: z.infer<typeof SettingsRecordSchema>;
    try {
      parsed = SettingsRecordSchema.parse(JSON.parse(contents));
    } catch {
      const backupPath = newBackupPath(userDataPath, 'corrupt');
      try {
        await fs.rename(settingsPath, backupPath);
        pendingWarning = corruptWarning(backupPath);
        writesBlocked = false;
        return {
          record: null,
          warning: pendingWarning,
          filePresent: false,
        };
      } catch {
        pendingWarning = corruptWarning(null);
        writesBlocked = true;
        return { record: null, warning: pendingWarning, filePresent: true };
      }
    }

    writesBlocked = false;
    const preferences: SettingsPreferences | undefined =
      parsed.preferences === undefined
        ? undefined
        : {
            ...parsed.preferences,
            theme:
              parsed.preferences.theme ?? DEFAULT_SETTINGS_PREFERENCES.theme,
          };
    return {
      record: {
        ...(parsed.rootPath === undefined ? {} : { rootPath: parsed.rootPath }),
        preferences: preferences ?? DEFAULT_SETTINGS_PREFERENCES,
      },
      warning: pendingWarning,
      filePresent: true,
    };
  };

  const snapshotOf = async (
    read: SettingsReadResult,
  ): Promise<SettingsStoreSnapshot> => ({
    rootPath: read.record?.rootPath ?? null,
    preferences: read.record?.preferences ?? DEFAULT_SETTINGS_PREFERENCES,
    warning: pendingWarning ?? read.warning,
    backupFiles: await listBackupFiles(),
  });

  const writeRecord = async (record: StoredSettingsRecord): Promise<void> => {
    const validated = SettingsRecordSchema.parse(record);
    await fs.mkdir(dirname(settingsPath), { recursive: true });
    const temporaryPath = join(
      userDataPath,
      `.${SETTINGS_FILE_NAME}.${randomUUID()}.tmp`,
    );
    try {
      await fs.writeFile(temporaryPath, JSON.stringify(validated), {
        encoding: 'utf8',
        flag: 'w',
      });
      await fs.rename(temporaryPath, settingsPath);
    } catch (error) {
      await fs.rm(temporaryPath, { force: true });
      throw error;
    }
  };

  const enqueue = <T>(operation: () => Promise<T>): Promise<T> => {
    const result = writeQueue.then(operation, operation);
    writeQueue = result.then(
      () => undefined,
      () => undefined,
    );
    return result;
  };

  const writeWithRecord = async (
    update: (record: StoredSettingsRecord | null) => StoredSettingsRecord,
    options: { clearWarning?: boolean } = {},
  ): Promise<SettingsStoreSnapshot> =>
    enqueue(async () => {
      const read = await readSettings();
      if (writesBlocked) {
        throw new SettingsStoreError(
          'WRITE_BLOCKED',
          pendingWarning?.message ?? '设置写入已暂停。',
        );
      }
      const next = update(read.record);
      await writeRecord(next);
      if (options.clearWarning === true) pendingWarning = null;
      return snapshotOf({
        record: next,
        warning: pendingWarning,
        filePresent: true,
      });
    });

  return {
    async loadRoot(): Promise<string | null> {
      return enqueue(async () => {
        const read = await readSettings();
        return read.record?.rootPath ?? null;
      });
    },

    async saveRoot(rootPath: string): Promise<void> {
      await writeWithRecord((record) => ({
        rootPath,
        preferences: record?.preferences ?? DEFAULT_SETTINGS_PREFERENCES,
      }));
    },

    async load(): Promise<SettingsStoreSnapshot> {
      return enqueue(async () => {
        const read = await readSettings();
        return snapshotOf(read);
      });
    },

    savePreferences(
      preferences: SettingsPreferences,
    ): Promise<SettingsStoreSnapshot> {
      const parsed = SettingsPreferencesSchema.parse(preferences);
      return writeWithRecord(
        (record) => ({
          ...(record?.rootPath === undefined
            ? {}
            : { rootPath: record.rootPath }),
          preferences: parsed,
        }),
        { clearWarning: true },
      );
    },

    reset(): Promise<SettingsResetOutcome> {
      return enqueue(async () => {
        const read = await readSettings();
        let backupPath: string | null = null;
        if (read.filePresent) {
          const candidate = newBackupPath(userDataPath, 'backup');
          try {
            await fs.rename(settingsPath, candidate);
            backupPath = candidate;
          } catch (error) {
            if (!isMissingFileError(error)) {
              throw new SettingsStoreError(
                'BACKUP_FAILED',
                '无法在重置前备份设置文件，未执行重置。',
                { cause: error },
              );
            }
          }
        }
        const next: StoredSettingsRecord = {
          ...(read.record?.rootPath === undefined
            ? {}
            : { rootPath: read.record.rootPath }),
          preferences: DEFAULT_SETTINGS_PREFERENCES,
        };
        await writeRecord(next);
        pendingWarning = null;
        writesBlocked = false;
        return {
          snapshot: await snapshotOf({
            record: next,
            warning: null,
            filePresent: true,
          }),
          backupPath,
        };
      });
    },
  };
}
