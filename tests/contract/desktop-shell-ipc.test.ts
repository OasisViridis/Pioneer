import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { describe, expect, it, vi } from 'vitest';

import {
  isTrustedSender,
  registerShellIpc,
  type IpcInvokeEventLike,
} from '../../apps/desktop/src/main/shell-ipc';
import {
  DESKTOP_IPC_CHANNELS,
  type DesktopAppInfo,
  type ServerConnectionInfo,
} from '../../apps/desktop/src/shared/contracts/desktop-bridge';

function createHarness() {
  const frame = { url: 'file:///C:/Pioneer/index.html' };
  const webContents = { id: 17, mainFrame: frame };
  let destroyed = false;
  const handlers = new Map<
    string,
    (event: IpcInvokeEventLike, ...args: unknown[]) => unknown
  >();
  const removeHandler = vi.fn((channel: string) => {
    handlers.delete(channel);
  });
  const connection: ServerConnectionInfo = {
    httpBaseUrl: 'http://127.0.0.1:41234',
    wsBaseUrl: 'ws://127.0.0.1:41234',
    accessToken: 'secret-token',
    environmentId: 'env-local',
    managedByDesktop: true,
  };
  const appInfo: DesktopAppInfo = {
    version: '0.1.0',
    buildMode: 'development',
    isPackaged: false,
    userDataDir: 'C:/Users/Test/Pioneer',
    platform: 'win32',
  };
  const showOpenDialog = vi.fn().mockResolvedValue({
    canceled: false,
    filePaths: ['C:/Projects/Alpha'],
  });
  const revealPath = vi.fn();
  const setThemePreference = vi.fn();

  const dispose = registerShellIpc({
    ipcMain: {
      handle: (channel, handler) => {
        handlers.set(channel, handler);
      },
      removeHandler,
    },
    mainWindow: {
      webContents,
      isDestroyed: () => destroyed,
    },
    expectedRendererUrl: frame.url,
    picker: { showOpenDialog },
    getServerConnection: () => connection,
    revealPath,
    setThemePreference,
    getAppInfo: () => appInfo,
  });

  const event: IpcInvokeEventLike = { sender: webContents, senderFrame: frame };
  const invoke = (
    channel: string,
    args: unknown[] = [],
    sender: IpcInvokeEventLike = event,
  ): Promise<unknown> => {
    const handler = handlers.get(channel);
    if (!handler) throw new Error(`Missing handler: ${channel}`);
    return Promise.resolve().then(() => handler(sender, ...args));
  };

  return {
    frame,
    event,
    handlers,
    connection,
    appInfo,
    showOpenDialog,
    revealPath,
    setThemePreference,
    removeHandler,
    dispose,
    invoke,
    destroy: () => {
      destroyed = true;
    },
  };
}

describe('thin desktop shell IPC', () => {
  it('registers exactly the five fixed shell channels and returns server connection & app info', async () => {
    const h = createHarness();
    expect([...h.handlers.keys()].sort()).toEqual(
      Object.values(DESKTOP_IPC_CHANNELS).sort(),
    );
    await expect(
      h.invoke(DESKTOP_IPC_CHANNELS.getServerConnection),
    ).resolves.toEqual(h.connection);
    await expect(h.invoke(DESKTOP_IPC_CHANNELS.getAppInfo)).resolves.toEqual(
      h.appInfo,
    );
    h.dispose();
    expect(h.handlers.size).toBe(0);
  });

  it('rejects untrusted senders, child frames, mismatched URLs, and destroyed windows on every channel', async () => {
    const h = createHarness();
    const foreign: IpcInvokeEventLike = {
      sender: { id: 99, mainFrame: h.frame },
      senderFrame: h.frame,
    };
    const childFrame: IpcInvokeEventLike = {
      sender: h.event.sender,
      senderFrame: { url: h.frame.url },
    };
    const missingFrame: IpcInvokeEventLike = {
      sender: h.event.sender,
      senderFrame: null,
    };

    expect(
      isTrustedSender(h.event, { webContents: h.event.sender }, h.frame.url),
    ).toBe(true);
    expect(
      isTrustedSender(foreign, { webContents: h.event.sender }, h.frame.url),
    ).toBe(false);
    expect(
      isTrustedSender(childFrame, { webContents: h.event.sender }, h.frame.url),
    ).toBe(false);

    for (const channel of Object.values(DESKTOP_IPC_CHANNELS)) {
      await expect(h.invoke(channel, [], foreign)).rejects.toThrow(
        'Untrusted IPC sender',
      );
      await expect(h.invoke(channel, [], childFrame)).rejects.toThrow(
        'Untrusted IPC sender',
      );
      await expect(h.invoke(channel, [], missingFrame)).rejects.toThrow(
        'Untrusted IPC sender',
      );
    }

    h.destroy();
    await expect(
      h.invoke(DESKTOP_IPC_CHANNELS.getServerConnection),
    ).rejects.toThrow('Window unavailable');
    h.dispose();
  });

  it('validates selectDirectory, revealPath, and setThemePreference boundaries', async () => {
    const h = createHarness();
    await expect(h.invoke(DESKTOP_IPC_CHANNELS.selectDirectory)).resolves.toBe(
      resolve('C:/Projects/Alpha'),
    );
    h.showOpenDialog.mockResolvedValueOnce({ canceled: true, filePaths: [] });
    await expect(
      h.invoke(DESKTOP_IPC_CHANNELS.selectDirectory),
    ).resolves.toBeNull();

    // Relative or non-existent paths are rejected without calling shell reveal.
    await expect(
      h.invoke(DESKTOP_IPC_CHANNELS.revealPath, ['relative/file.ts']),
    ).resolves.toBe(false);
    const missingDir = join(tmpdir(), 'pioneer-definitely-missing-path-xyz');
    await expect(
      h.invoke(DESKTOP_IPC_CHANNELS.revealPath, [missingDir]),
    ).resolves.toBe(false);
    expect(h.revealPath).not.toHaveBeenCalled();

    const realDir = mkdtempSync(join(tmpdir(), 'pioneer-shell-ipc-'));
    try {
      await expect(
        h.invoke(DESKTOP_IPC_CHANNELS.revealPath, [realDir]),
      ).resolves.toBe(true);
      expect(h.revealPath).toHaveBeenCalledWith(resolve(realDir));
    } finally {
      rmSync(realDir, { force: true, recursive: true });
    }

    await h.invoke(DESKTOP_IPC_CHANNELS.setThemePreference, ['dark']);
    expect(h.setThemePreference).toHaveBeenCalledWith('dark');
    await expect(
      h.invoke(DESKTOP_IPC_CHANNELS.setThemePreference, ['sepia']),
    ).rejects.toThrow();
    await expect(
      h.invoke(DESKTOP_IPC_CHANNELS.getAppInfo, ['unexpected-arg']),
    ).rejects.toThrow();
    h.dispose();
  });
});
