import { z } from 'zod';

import type { CatalogResult } from '../shared/contracts/catalog';
import { IPC_CHANNELS, WRITE_IPC_CHANNELS } from '../shared/contracts/ipc';
import {
  SETTINGS_IPC_CHANNELS,
  SETTINGS_PREFERENCE_KEYS,
  SettingsPreferencesSchema,
  SettingsResetResultSchema,
  SettingsSnapshotSchema,
  type SettingsExecutorInfo,
  type SettingsPreferences,
  type SettingsSnapshot,
} from '../shared/contracts/settings';
import {
  WriteExecutionResultSchema,
  WriteIpcRequestSchema,
  WriteReviewReplySchema,
  type WriteExecutionRequest,
  type WriteExecutionResult,
  type WriteReviewPrepare,
  type WriteReviewReply,
} from '../shared/contracts/write-execution';
import {
  CatalogResultSchema,
  EmptyIpcRequestSchema,
} from '../shared/validation';
import type { CatalogService } from './catalog/catalog-service';
import { SESSION_STATE_FILE_NAME } from './session-state-store';
import {
  SETTINGS_FILE_NAME,
  type SettingsStore,
  type SettingsStoreSnapshot,
} from './settings-store';
import { refusedExecution, stampExecutionResult } from './write-execution';

export interface SenderFrameLike {
  url: string;
}

export interface WebContentsLike {
  id: number;
  mainFrame: SenderFrameLike | null;
  getURL(): string;
}

export interface IpcInvokeEventLike {
  sender: WebContentsLike;
  senderFrame: SenderFrameLike | null;
}

export interface IpcMainLike {
  handle(
    channel: string,
    listener: (
      event: IpcInvokeEventLike,
      ...args: unknown[]
    ) => Promise<unknown>,
  ): void;
}

export interface RootPickerLike {
  showOpenDialog(
    window: { webContents: WebContentsLike },
    options: { properties: readonly 'openDirectory'[] },
  ): Promise<{ canceled: boolean; filePaths: readonly string[] }>;
}

export interface CatalogIpcDependencies {
  ipcMain: IpcMainLike;
  mainWindow: { webContents: WebContentsLike };
  /** The packaged file URL or the exact development origin derived from Forge's entry URL. */
  expectedRendererUrl: string;
  picker: RootPickerLike;
  service: CatalogService;
}

function matchesExpectedRendererUrl(
  actualUrl: string,
  expectedRendererUrl: string,
): boolean {
  try {
    const actual = new URL(actualUrl);
    const expected = new URL(expectedRendererUrl);
    return expected.protocol === 'file:'
      ? actual.href === expected.href
      : actual.origin === expected.origin;
  } catch {
    return false;
  }
}

export function isTrustedSender(
  event: IpcInvokeEventLike,
  window: { webContents: WebContentsLike },
  expectedRendererUrl: string,
): boolean {
  const trustedContents = window.webContents;
  if (event.senderFrame === null || trustedContents.mainFrame === null)
    return false;
  return (
    event.sender.id === trustedContents.id &&
    event.senderFrame === trustedContents.mainFrame &&
    matchesExpectedRendererUrl(event.senderFrame.url, expectedRendererUrl) &&
    matchesExpectedRendererUrl(event.sender.getURL(), expectedRendererUrl)
  );
}

function validateRequest(
  event: IpcInvokeEventLike,
  args: unknown[],
  dependencies: CatalogIpcDependencies,
): void {
  if (
    !isTrustedSender(
      event,
      dependencies.mainWindow,
      dependencies.expectedRendererUrl,
    )
  ) {
    throw new Error('Untrusted IPC sender');
  }
  if (!EmptyIpcRequestSchema.safeParse(args).success) {
    throw new Error('Invalid IPC request');
  }
}

/** Registers the whole renderer-facing surface: three fixed, payload-free request handlers. */
export function registerCatalogIpc(dependencies: CatalogIpcDependencies): void {
  const guarded =
    (operation: () => Promise<CatalogResult | null>) =>
    async (event: IpcInvokeEventLike, ...args: unknown[]) => {
      validateRequest(event, args, dependencies);
      const result = await operation();
      return result === null ? null : CatalogResultSchema.parse(result);
    };

  dependencies.ipcMain.handle(
    IPC_CHANNELS.getCatalog,
    guarded(() => dependencies.service.getCatalog()),
  );
  dependencies.ipcMain.handle(
    IPC_CHANNELS.rescan,
    guarded(() => dependencies.service.rescan()),
  );
  dependencies.ipcMain.handle(
    IPC_CHANNELS.selectRoot,
    guarded(async () => {
      const selection = await dependencies.picker.showOpenDialog(
        dependencies.mainWindow,
        { properties: ['openDirectory'] },
      );
      if (selection.canceled) return null;
      const rootPath = selection.filePaths[0];
      if (rootPath === undefined)
        throw new Error('Invalid directory selection');
      return dependencies.service.selectRoot(rootPath);
    }),
  );
}

export interface WriteExecutionIpcBinding {
  webContentsId: number;
  windowEpoch: number;
}

export interface WriteExecutionIpcDependencies {
  ipcMain: IpcMainLike;
  mainWindow: { webContents: WebContentsLike };
  expectedRendererUrl: string;
  /** Current window generation; a reload bumps it and invalidates a review. */
  windowEpoch: () => number;
  prepare: (
    input: WriteReviewPrepare,
    binding: WriteExecutionIpcBinding,
  ) => Promise<WriteReviewReply>;
  execute: (
    request: WriteExecutionRequest,
    binding: WriteExecutionIpcBinding,
  ) => Promise<WriteExecutionResult>;
}

const WriteIpcPayloadSchema = z.tuple([WriteIpcRequestSchema]);

/**
 * Reads the requested stage without trusting it. Used only to choose the
 * refusal shape for an untrusted or malformed call; no filesystem access
 * happens before `isTrustedSender` and the tuple schema both pass.
 */
function requestedStage(args: readonly unknown[]): 'prepare' | 'execute' {
  const first = args[0];
  return typeof first === 'object' &&
    first !== null &&
    'action' in first &&
    (first as { action?: unknown }).action === 'prepare'
    ? 'prepare'
    : 'execute';
}

function prepareRefusal(
  code: 'INVALID_REQUEST' | 'UNTRUSTED_SENDER',
): WriteReviewReply {
  return WriteReviewReplySchema.parse({ ok: false, code });
}

export interface SettingsRuntimeInfo {
  app: {
    version: string;
    buildMode: 'production' | 'development';
    isPackaged: boolean;
  };
  dataDirectory: string;
  executor: SettingsExecutorInfo;
}

export interface SettingsIpcDependencies extends Pick<
  CatalogIpcDependencies,
  'ipcMain' | 'mainWindow' | 'expectedRendererUrl'
> {
  store: SettingsStore;
  runtime: () => SettingsRuntimeInfo;
  onPreferencesChanged?: (preferences: SettingsPreferences) => void;
}

const SavePreferencesRequestSchema = z.tuple([SettingsPreferencesSchema]);

function composeSettingsSnapshot(
  snapshot: SettingsStoreSnapshot,
  runtime: SettingsRuntimeInfo,
): SettingsSnapshot {
  return SettingsSnapshotSchema.parse({
    rootPath: snapshot.rootPath,
    preferences: snapshot.preferences,
    warning: snapshot.warning,
    data: {
      directory: runtime.dataDirectory,
      settingsFile: SETTINGS_FILE_NAME,
      sessionStateFile: SESSION_STATE_FILE_NAME,
      settingsKeys: ['rootPath', ...SETTINGS_PREFERENCE_KEYS],
      backupFiles: snapshot.backupFiles,
    },
    app: runtime.app,
    executor: runtime.executor,
  });
}

/**
 * Registers the local settings surface. Reads are payload-free, the preference
 * write accepts exactly one validated record, and every handler checks the
 * trusted main frame before touching the settings file.
 */
export function registerSettingsIpc(
  dependencies: SettingsIpcDependencies,
): void {
  const trusted = (event: IpcInvokeEventLike): void => {
    if (
      !isTrustedSender(
        event,
        dependencies.mainWindow,
        dependencies.expectedRendererUrl,
      )
    ) {
      throw new Error('Untrusted IPC sender');
    }
  };

  dependencies.ipcMain.handle(
    SETTINGS_IPC_CHANNELS.load,
    async (event, ...args) => {
      trusted(event);
      if (!EmptyIpcRequestSchema.safeParse(args).success) {
        throw new Error('Invalid settings load request');
      }
      const snapshot = await dependencies.store.load();
      return composeSettingsSnapshot(snapshot, dependencies.runtime());
    },
  );
  dependencies.ipcMain.handle(
    SETTINGS_IPC_CHANNELS.savePreferences,
    async (event, ...args) => {
      trusted(event);
      const request = SavePreferencesRequestSchema.safeParse(args);
      if (!request.success) {
        throw new Error('Invalid settings save request');
      }
      const snapshot = await dependencies.store.savePreferences(
        request.data[0],
      );
      dependencies.onPreferencesChanged?.(snapshot.preferences);
      return composeSettingsSnapshot(snapshot, dependencies.runtime());
    },
  );
  dependencies.ipcMain.handle(
    SETTINGS_IPC_CHANNELS.reset,
    async (event, ...args) => {
      trusted(event);
      if (!EmptyIpcRequestSchema.safeParse(args).success) {
        throw new Error('Invalid settings reset request');
      }
      const outcome = await dependencies.store.reset();
      dependencies.onPreferencesChanged?.(outcome.snapshot.preferences);
      return SettingsResetResultSchema.parse({
        snapshot: composeSettingsSnapshot(
          outcome.snapshot,
          dependencies.runtime(),
        ),
        backupPath: outcome.backupPath,
      });
    },
  );
}

/**
 * Registers the one controlled-write channel. The trusted-sender rule is the
 * same one the catalog surface uses, and the request is validated as a
 * one-element tuple before main reads a project or touches a file.
 */
export function registerWriteExecutionIpc(
  dependencies: WriteExecutionIpcDependencies,
): void {
  dependencies.ipcMain.handle(
    WRITE_IPC_CHANNELS.execution,
    async (event, ...args) => {
      const stage = requestedStage(args);
      const refuse = (
        code: 'INVALID_REQUEST' | 'UNTRUSTED_SENDER',
      ): WriteReviewReply | WriteExecutionResult =>
        stage === 'prepare'
          ? prepareRefusal(code)
          : stampExecutionResult(refusedExecution(code), null, null);
      if (
        !isTrustedSender(
          event,
          dependencies.mainWindow,
          dependencies.expectedRendererUrl,
        )
      ) {
        return refuse('UNTRUSTED_SENDER');
      }
      const parsed = WriteIpcPayloadSchema.safeParse(args);
      if (!parsed.success) return refuse('INVALID_REQUEST');
      const request = parsed.data[0];
      const binding: WriteExecutionIpcBinding = {
        webContentsId: event.sender.id,
        windowEpoch: dependencies.windowEpoch(),
      };
      if (request.action === 'prepare') {
        return WriteReviewReplySchema.parse(
          await dependencies.prepare(request, binding),
        );
      }
      return WriteExecutionResultSchema.parse(
        await dependencies.execute(request.request, binding),
      );
    },
  );
}
