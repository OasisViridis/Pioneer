import { app, dialog, ipcMain, nativeTheme, screen, shell } from 'electron';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import {
  DEFAULT_SETTINGS_PREFERENCES,
  ThemePreferenceSchema,
  type ThemePreference,
} from '../shared/contracts/settings';
import { writeFileAtomic } from './atomic-file';
import { createAppWindowCoordinator } from './app-window-lifecycle';
import { requireExistingAbsoluteDirectory } from './launch-paths';
import { getLaunchProfile } from './launch-profile';
import { ServerSupervisor } from './server-supervisor';
import { registerShellIpc } from './shell-ipc';
import { createMainWindow, resolveWindowBackgroundColor } from './window';
import { createWindowControls } from './window-controls';
import { registerWindowIpc } from './window-ipc';
import { resolveWindowRestoreBounds } from './window-restore-bounds';
import { WINDOW_STATE_CHANGED_CHANNEL } from '../shared/window-state';

declare const MAIN_WINDOW_WEBPACK_ENTRY: string;
declare const MAIN_WINDOW_PRELOAD_WEBPACK_ENTRY: string;
declare const PIONEER_EXHIBITION_BUILD: boolean;

const THEME_FILE_NAME = 'pioneer-theme.json';

let mainWindow: ReturnType<typeof createMainWindow> | null = null;
let currentThemePreference: ThemePreference =
  DEFAULT_SETTINGS_PREFERENCES.theme;
let disposeShellIpc: (() => void) | null = null;
let disposeWindowIpc: (() => void) | null = null;

const supervisor = new ServerSupervisor();

function loadPersistedTheme(userDataDir: string): ThemePreference {
  try {
    const raw = readFileSync(join(userDataDir, THEME_FILE_NAME), 'utf8');
    const parsed = JSON.parse(raw) as { theme?: unknown };
    const validated = ThemePreferenceSchema.safeParse(parsed.theme);
    if (validated.success) return validated.data;
  } catch {
    // Missing or unreadable theme file falls back to light default.
  }
  return DEFAULT_SETTINGS_PREFERENCES.theme;
}

async function savePersistedTheme(
  userDataDir: string,
  theme: ThemePreference,
): Promise<void> {
  await writeFileAtomic(
    join(userDataDir, THEME_FILE_NAME),
    `${JSON.stringify({ theme })}\n`,
  );
}

const launchProfile = getLaunchProfile();
if (PIONEER_EXHIBITION_BUILD !== (launchProfile !== null)) {
  throw new Error(
    'The injected launch profile and the compiled build do not agree.',
  );
}

let e2eSeedRoot: string | null = null;
if (
  launchProfile === null &&
  !app.isPackaged &&
  process.env.PIONEER_E2E === '1'
) {
  const e2eUserData = process.env.PIONEER_E2E_USER_DATA;
  if (e2eUserData !== undefined && e2eUserData.length > 0) {
    const canonicalUserData = requireExistingAbsoluteDirectory(
      'PIONEER_E2E_USER_DATA',
      e2eUserData,
    );
    app.setPath('userData', canonicalUserData);
  }
  const e2eRoot = process.env.PIONEER_E2E_ROOT;
  if (e2eRoot !== undefined && e2eRoot.length > 0) {
    e2eSeedRoot = requireExistingAbsoluteDirectory('PIONEER_E2E_ROOT', e2eRoot);
  }
}

function resolveExtraHttpOrigin(): string | undefined {
  const connection = supervisor.getConnection();
  if (connection === null) return undefined;
  try {
    const url = new URL(connection.httpBaseUrl);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return undefined;
    const host = url.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '[::1]' ||
      host === '::1'
    ) {
      return undefined;
    }
    return url.origin;
  } catch {
    return undefined;
  }
}

const ownsProfile = app.requestSingleInstanceLock();
if (!ownsProfile) {
  app.exit(0);
} else {
  startApplication();
}

function startApplication(): void {
  if (launchProfile !== null) {
    try {
      launchProfile.prepareData();
    } catch (error) {
      dialog.showErrorBox(
        'Pioneer 展览数据初始化失败',
        error instanceof Error ? error.message : '无法写入展览种子数据。',
      );
      app.exit(1);
    }
  }

  const appLifecycle = createAppWindowCoordinator({
    hasWindow: () => mainWindow !== null && !mainWindow.isDestroyed(),
    trayAvailable: () => false,
    open: () => {
      openMainWindow();
    },
    focus: () => {
      if (mainWindow !== null && !mainWindow.isDestroyed()) {
        mainWindow.show();
        mainWindow.focus();
      }
    },
    close: () => {
      if (mainWindow !== null && !mainWindow.isDestroyed()) mainWindow.close();
    },
    quit: () => {
      app.quit();
    },
    reportTrayUnavailable: () => undefined,
    reportOperationFailure: (reason) => {
      dialog.showErrorBox('Pioneer 无法完成窗口操作', reason);
    },
    settleAcceptedSaves: () => Promise.resolve(),
  });

  app.on('second-instance', () => {
    appLifecycle.requestReopen();
  });

  let shutdownSettled = false;
  app.on('before-quit', (event) => {
    if (!ownsProfile || appLifecycle.allowFinalQuit()) {
      if (shutdownSettled) return;
      event.preventDefault();
      void supervisor
        .stop()
        .catch(() => undefined)
        .finally(() => {
          shutdownSettled = true;
          app.quit();
        });
      return;
    }
    event.preventDefault();
    appLifecycle.requestQuit();
  });

  function openMainWindow(): void {
    mainWindow = createMainWindow({
      entryUrl: MAIN_WINDOW_WEBPACK_ENTRY,
      preloadPath: MAIN_WINDOW_PRELOAD_WEBPACK_ENTRY,
      window: launchProfile?.window,
      theme: currentThemePreference,
      extraHttpOrigin: resolveExtraHttpOrigin(),
    });

    const trustedWindow = mainWindow;
    const applyWindowTheme = (theme: ThemePreference): void => {
      currentThemePreference = theme;
      if (!trustedWindow.isDestroyed()) {
        trustedWindow.setBackgroundColor(
          resolveWindowBackgroundColor(theme, nativeTheme.shouldUseDarkColors),
        );
      }
    };
    const handleNativeThemeUpdated = (): void => {
      if (!trustedWindow.isDestroyed()) {
        trustedWindow.setBackgroundColor(
          resolveWindowBackgroundColor(
            currentThemePreference,
            nativeTheme.shouldUseDarkColors,
          ),
        );
      }
    };
    nativeTheme.on('updated', handleNativeThemeUpdated);

    const expectedRendererUrl =
      new URL(MAIN_WINDOW_WEBPACK_ENTRY).protocol === 'file:'
        ? MAIN_WINDOW_WEBPACK_ENTRY
        : new URL(MAIN_WINDOW_WEBPACK_ENTRY).origin;

    disposeShellIpc?.();
    disposeWindowIpc?.();

    const controls = createWindowControls({
      window: trustedWindow,
      notify: (state) => {
        if (!trustedWindow.isDestroyed()) {
          trustedWindow.webContents.send(WINDOW_STATE_CHANGED_CHANNEL, state);
        }
      },
      requestQuit: () => {
        appLifecycle.requestQuit();
      },
      closeBlockedReason: () => null,
      constrainRestoreBounds: (bounds) =>
        resolveWindowRestoreBounds(
          bounds,
          screen.getAllDisplays().map((display) => display.workArea),
        ),
    });

    const ipcAdapter = {
      handle: (
        channel: string,
        handler: (event: never, ...args: unknown[]) => unknown,
      ) => {
        ipcMain.handle(channel, (event, ...args: unknown[]) =>
          handler(event as never, ...args),
        );
      },
      removeHandler: (channel: string) => {
        ipcMain.removeHandler(channel);
      },
    };

    disposeWindowIpc = registerWindowIpc({
      ipcMain: ipcAdapter,
      expectedRendererUrl,
      mainWindow: trustedWindow,
      controls,
    });

    if (launchProfile === null) {
      disposeShellIpc = registerShellIpc({
        ipcMain: ipcAdapter,
        expectedRendererUrl,
        mainWindow: trustedWindow,
        picker: {
          showOpenDialog: async () => {
            if (!app.isPackaged && process.env.PIONEER_E2E === '1') {
              if (process.env.PIONEER_E2E_PICKER_MODE === 'cancel') {
                return { canceled: true, filePaths: [] };
              }
              const configured = process.env.PIONEER_E2E_PICKER_ROOT;
              if (configured !== undefined && configured.length > 0) {
                return { canceled: false, filePaths: [configured] };
              }
            }
            return dialog.showOpenDialog(trustedWindow, {
              properties: ['openDirectory'],
            });
          },
        },
        getServerConnection: () => {
          const connection = supervisor.getConnection();
          if (connection === null) {
            throw new Error('@pioneer/server is not connected');
          }
          return connection;
        },
        revealPath: (targetPath) => {
          shell.showItemInFolder(targetPath);
        },
        setThemePreference: async (theme) => {
          applyWindowTheme(theme);
          await savePersistedTheme(app.getPath('userData'), theme);
        },
        getAppInfo: () => ({
          version: app.getVersion(),
          buildMode: app.isPackaged ? 'production' : 'development',
          isPackaged: app.isPackaged,
          userDataDir: app.getPath('userData'),
          platform: process.platform,
          themePreference: currentThemePreference,
        }),
      });
    }

    trustedWindow.once('closed', () => {
      nativeTheme.removeListener('updated', handleNativeThemeUpdated);
      disposeShellIpc?.();
      disposeShellIpc = null;
      disposeWindowIpc?.();
      disposeWindowIpc = null;
      if (mainWindow === trustedWindow) mainWindow = null;
      appLifecycle.windowClosed();
    });
  }

  void app.whenReady().then(async () => {
    if (!ownsProfile) return;

    const userDataDir = app.getPath('userData');
    currentThemePreference = loadPersistedTheme(userDataDir);

    if (launchProfile === null) {
      try {
        const devOrigin =
          new URL(MAIN_WINDOW_WEBPACK_ENTRY).protocol === 'file:'
            ? undefined
            : new URL(MAIN_WINDOW_WEBPACK_ENTRY).origin;
        await supervisor.start({
          userDataDir,
          isPackaged: app.isPackaged,
          allowedOrigin: devOrigin,
          seedWorkspaceRoot: e2eSeedRoot,
        });
      } catch (error) {
        const detail = error instanceof Error ? error.message : String(error);
        if (!app.isPackaged && process.env.PIONEER_E2E === '1') {
          console.error('[pioneer-e2e] server start failed:', detail);
        } else {
          dialog.showErrorBox('Pioneer 控制面服务启动失败', detail);
        }
        app.exit(1);
        return;
      }
    }

    if (!appLifecycle.isQuitting()) openMainWindow();
    appLifecycle.markReady();

    app.on('activate', () => {
      if (mainWindow === null || mainWindow.isDestroyed()) {
        appLifecycle.requestReopen();
      }
    });
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
      appLifecycle.requestQuit();
    }
  });
}
