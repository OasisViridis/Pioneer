import { existsSync } from 'node:fs';
import { isAbsolute, resolve } from 'node:path';
import { z } from 'zod';

import {
  DESKTOP_IPC_CHANNELS,
  type DesktopAppInfo,
  type ServerConnectionInfo,
} from '../shared/contracts/desktop-bridge';
import {
  ThemePreferenceSchema,
  type ThemePreference,
} from '../shared/contracts/settings';
import { EmptyIpcRequestSchema } from '../shared/validation';

export interface IpcFrameLike {
  readonly url: string;
}

export interface IpcWebContentsLike {
  readonly id: number;
  readonly mainFrame?: IpcFrameLike | null;
}

export interface IpcInvokeEventLike {
  readonly sender: IpcWebContentsLike;
  readonly senderFrame?: IpcFrameLike | null;
}

export interface IpcMainLike {
  handle(
    channel: string,
    handler: (event: IpcInvokeEventLike, ...args: unknown[]) => unknown,
  ): void;
  removeHandler(channel: string): void;
}

export interface WindowLike {
  readonly webContents: IpcWebContentsLike;
  isDestroyed(): boolean;
}

export interface DirectoryPickerLike {
  showOpenDialog(): Promise<{ canceled: boolean; filePaths: string[] }>;
}

export function isTrustedSender(
  event: IpcInvokeEventLike,
  mainWindow: Pick<WindowLike, 'webContents'>,
  expectedRendererUrl: string,
): boolean {
  if (event.sender.id !== mainWindow.webContents.id) return false;
  const senderFrame = event.senderFrame;
  if (senderFrame === undefined || senderFrame === null) return false;
  if (
    event.sender.mainFrame !== undefined &&
    event.sender.mainFrame !== null &&
    senderFrame !== event.sender.mainFrame
  ) {
    return false;
  }
  let actual: URL;
  let expected: URL;
  try {
    actual = new URL(senderFrame.url);
    expected = new URL(expectedRendererUrl);
  } catch {
    return false;
  }
  if (expected.protocol === 'file:') {
    return (
      actual.protocol === 'file:' &&
      actual.pathname === expected.pathname &&
      actual.search === expected.search
    );
  }
  return actual.origin === expected.origin;
}

const RevealPathArgsSchema = z.tuple([z.string().min(1).max(4096)]);
const ThemeArgsSchema = z.tuple([ThemePreferenceSchema]);

export interface ShellIpcDependencies {
  readonly ipcMain: IpcMainLike;
  readonly mainWindow: WindowLike;
  readonly expectedRendererUrl: string;
  readonly picker: DirectoryPickerLike;
  readonly getServerConnection: () => ServerConnectionInfo;
  readonly revealPath: (targetPath: string) => void;
  readonly setThemePreference: (theme: ThemePreference) => Promise<void> | void;
  readonly getAppInfo: () => DesktopAppInfo;
}

export function registerShellIpc(
  dependencies: ShellIpcDependencies,
): () => void {
  const assertTrusted = (event: IpcInvokeEventLike): void => {
    if (dependencies.mainWindow.isDestroyed()) {
      throw new Error('Window unavailable');
    }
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

  for (const channel of Object.values(DESKTOP_IPC_CHANNELS)) {
    dependencies.ipcMain.removeHandler(channel);
  }

  dependencies.ipcMain.handle(
    DESKTOP_IPC_CHANNELS.getServerConnection,
    (event, ...args) => {
      assertTrusted(event);
      EmptyIpcRequestSchema.parse(args);
      return dependencies.getServerConnection();
    },
  );

  dependencies.ipcMain.handle(
    DESKTOP_IPC_CHANNELS.selectDirectory,
    async (event, ...args) => {
      assertTrusted(event);
      EmptyIpcRequestSchema.parse(args);
      const picked = await dependencies.picker.showOpenDialog();
      if (picked.canceled) return null;
      const first = picked.filePaths[0];
      return first !== undefined && first.length > 0 ? resolve(first) : null;
    },
  );

  dependencies.ipcMain.handle(
    DESKTOP_IPC_CHANNELS.revealPath,
    (event, ...args) => {
      assertTrusted(event);
      const [rawPath] = RevealPathArgsSchema.parse(args);
      if (!isAbsolute(rawPath)) return false;
      const normalized = resolve(rawPath);
      if (!existsSync(normalized)) return false;
      dependencies.revealPath(normalized);
      return true;
    },
  );

  dependencies.ipcMain.handle(
    DESKTOP_IPC_CHANNELS.setThemePreference,
    async (event, ...args) => {
      assertTrusted(event);
      const [theme] = ThemeArgsSchema.parse(args);
      await dependencies.setThemePreference(theme);
    },
  );

  dependencies.ipcMain.handle(
    DESKTOP_IPC_CHANNELS.getAppInfo,
    (event, ...args) => {
      assertTrusted(event);
      EmptyIpcRequestSchema.parse(args);
      return dependencies.getAppInfo();
    },
  );

  return () => {
    for (const channel of Object.values(DESKTOP_IPC_CHANNELS)) {
      dependencies.ipcMain.removeHandler(channel);
    }
  };
}
