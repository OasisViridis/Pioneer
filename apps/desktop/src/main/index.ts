import { app, dialog, ipcMain, nativeTheme, shell } from 'electron';
import { join } from 'node:path';

import { CatalogService } from './catalog/catalog-service';
import { scanWorkspace } from './catalog/scanner';
import {
  registerCatalogIpc,
  registerSettingsIpc,
  registerWriteExecutionIpc,
} from './ipc';
import { IPC_CHANNELS, WRITE_IPC_CHANNELS } from '../shared/contracts/ipc';
import {
  DEFAULT_SETTINGS_PREFERENCES,
  SETTINGS_IPC_CHANNELS,
  type SettingsExecutorInfo,
  type ThemePreference,
} from '../shared/contracts/settings';
import { WriteExecutionService } from './write-execution';
import { applyLaunchRuntimeConfig } from './runtime-config';
import {
  applyPackagedAcceptanceConfig,
  type PackagedAcceptanceConfig,
} from './acceptance-config';
import {
  buildPackagedAcceptanceReport,
  writePackagedAcceptanceReport,
} from './acceptance-report';
import { createSettingsStore, type SettingsStore } from './settings-store';
import { createMainWindow, resolveWindowBackgroundColor } from './window';
import {
  createSessionStateStore,
  type SessionStateStore,
} from './session-state-store';
import { registerSessionStateIpc } from './session-state-ipc';
import {
  SESSION_CLOSE_REQUESTED_CHANNEL,
  SESSION_IPC_CHANNELS,
} from '../shared/contracts/session-ipc';
import {
  RUN_IPC_CHANNELS,
  type RunEventBatch,
} from '../shared/contracts/run-ipc';
import { RUN_LIMITS } from '../shared/contracts/pioneer-run';
import { assembleRunHost, type AssembledRunHost } from './run-host';
import { listProjectMaterials } from './harness/egress-materials';
import { registerRunIpc } from './run-ipc';
import { ResultReviewService } from './result-review';
import { probePiRuntime } from './harness/pi-adapter';
import {
  createPendingSaveTracker,
  createWindowCloseBarrier,
  createCloseCoordinator,
} from './window-lifecycle';
import { createAppWindowCoordinator } from './app-window-lifecycle';
import { getLaunchProfile } from './launch-profile';

declare const MAIN_WINDOW_WEBPACK_ENTRY: string;
declare const MAIN_WINDOW_PRELOAD_WEBPACK_ENTRY: string;
declare const PIONEER_EXHIBITION_BUILD: boolean;

let mainWindow: ReturnType<typeof createMainWindow> | null = null;
let catalogService: CatalogService | null = null;
let settingsStore: SettingsStore | null = null;
let sessionStore: SessionStateStore | null = null;
let runHost: AssembledRunHost | null = null;
let windowEpochCounter = 0;
let activeWindowBinding: { webContentsId: number; epoch: number } | null = null;
let currentThemePreference: ThemePreference =
  DEFAULT_SETTINGS_PREFERENCES.theme;
const acceptedSaves = createPendingSaveTracker();
const launchStartedAt = new Date().toISOString();

/** Reports only what the assembled host can actually do in this launch. */
function resolveExecutorInfo(): SettingsExecutorInfo {
  const host = runHost;
  if (host === null) {
    return {
      kind: 'pi',
      available: false,
      modelName: null,
      reason: '本机执行器尚未装配。',
    };
  }
  return {
    kind: host.adapterKind,
    available: host.adapterAvailable,
    modelName: host.modelName,
    reason: host.adapterAvailable
      ? null
      : host.adapterKind === 'pi'
        ? '缺少 Pi 运行时配置或 API 凭据环境变量；Pioneer 不会假装已连接。'
        : '受控执行器脚本尚未就绪；仅用于开发与 E2E。',
  };
}

/**
 * Writes the packaged acceptance startup report after the workspace is
 * selected and the window exists, so it describes what this launch assembled.
 * Every other launch writes nothing.
 */
async function writeAcceptanceReport(dependencies: {
  config: PackagedAcceptanceConfig;
  catalog: ReturnType<CatalogService['getCurrentCatalog']>;
  runHost: AssembledRunHost;
}): Promise<void> {
  const report = buildPackagedAcceptanceReport({
    isPackaged: app.isPackaged,
    electronVersion: process.versions.electron,
    nodeVersion: process.versions.node,
    platform: process.platform,
    processId: process.pid,
    startedAt: launchStartedAt,
    userDataRoot: app.getPath('userData'),
    executablePath: app.getPath('exe'),
    catalog: dependencies.catalog,
    runHost: dependencies.runHost,
    now: () => new Date(),
  });
  await writePackagedAcceptanceReport(dependencies.config.reportPath, report);
}

// This must run before app readiness can construct Chromium session state.
const launchProfile = getLaunchProfile();
if (PIONEER_EXHIBITION_BUILD !== (launchProfile !== null)) {
  throw new Error(
    'The injected launch profile and the compiled build do not agree.',
  );
}
const launchRuntimeConfig =
  launchProfile === null ? applyLaunchRuntimeConfig(app) : null;
// Packaged acceptance is a separate, doubly-gated seam: packaged build plus the
// exact PIONEER_ACCEPTANCE=1 switch. It is null in every development launch.
const acceptanceConfig =
  launchProfile === null ? applyPackagedAcceptanceConfig(app) : null;
const ownsProfile = app.requestSingleInstanceLock();
if (!ownsProfile) app.exit(0);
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
    if (catalogService !== null) openMainWindow(catalogService);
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
  settleAcceptedSaves: () => acceptedSaves.settle(),
});

app.on('second-instance', () => {
  appLifecycle.requestReopen();
});
let shutdownSettled = false;
app.on('before-quit', (event) => {
  if (!ownsProfile || appLifecycle.allowFinalQuit()) {
    if (shutdownSettled) return;
    // Bounded stop attempt: hold the quit for the harness grace window so the
    // run layer can converge and journal its terminals. Unconverged runs become
    // host_restarted tombstones at next boot instead of being replayed.
    event.preventDefault();
    void (async () => {
      const host = runHost;
      try {
        await Promise.race([
          host === null
            ? Promise.resolve()
            : host.manager.shutdown().catch(() => undefined),
          new Promise<void>((resolve) => {
            setTimeout(resolve, RUN_LIMITS.stopGraceMs + 1_000).unref();
          }),
        ]);
      } catch {
        // Quitting matters more than a clean stop; the journal decides next boot.
      }
      shutdownSettled = true;
      app.quit();
    })();
    return;
  }
  event.preventDefault();
  appLifecycle.requestQuit();
});

const openMainWindow = (service: CatalogService): void => {
  mainWindow = createMainWindow({
    entryUrl: MAIN_WINDOW_WEBPACK_ENTRY,
    preloadPath: MAIN_WINDOW_PRELOAD_WEBPACK_ENTRY,
    window: launchProfile?.window,
    theme: currentThemePreference,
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
  const store = sessionStore;
  const boundWebContentsId = trustedWindow.webContents.id;
  windowEpochCounter += 1;
  activeWindowBinding = {
    webContentsId: boundWebContentsId,
    epoch: windowEpochCounter,
  };
  const expectedRendererUrl =
    new URL(MAIN_WINDOW_WEBPACK_ENTRY).protocol === 'file:'
      ? MAIN_WINDOW_WEBPACK_ENTRY
      : new URL(MAIN_WINDOW_WEBPACK_ENTRY).origin;
  const writeExecution = new WriteExecutionService({
    resolveProjectRoot: async (projectId) => {
      const catalog = await service.getCatalog();
      return (
        catalog.projects.find((candidate) => candidate.id === projectId)
          ?.absolutePath ?? null
      );
    },
    // The change journal lives with the app's own data, never inside a project:
    // the executor refuses a journal path under the project it describes.
    journalPath: join(app.getPath('userData'), 'write-journal.jsonl'),
  });
  if (store === null)
    throw new Error(
      'Session store must be initialized before opening the workspace.',
    );
  const settings = settingsStore;
  if (settings === null)
    throw new Error(
      'Settings store must be initialized before opening the workspace.',
    );
  const closeBarrier = createWindowCloseBarrier({
    settle: () => acceptedSaves.settle(),
    close: () => {
      if (!trustedWindow.isDestroyed()) trustedWindow.close();
    },
  });
  const closeCoordinator = createCloseCoordinator({
    notify: () => {
      if (!trustedWindow.isDestroyed())
        trustedWindow.webContents.send(SESSION_CLOSE_REQUESTED_CHANNEL);
    },
    close: () => {
      closeBarrier.wait();
    },
  });
  trustedWindow.on('close', (event) => {
    if (!closeCoordinator.request()) {
      event.preventDefault();
      return;
    }
    if (acceptedSaves.hasPending()) {
      event.preventDefault();
      closeBarrier.wait();
    }
  });
  trustedWindow.webContents.on(
    'did-start-navigation',
    (_event, _url, isInPlace, isMainFrame) => {
      if (isMainFrame && !isInPlace) {
        closeCoordinator.disconnect();
        closeBarrier.invalidate();
        writeExecution.invalidate();
        // Contract §1: a navigation rebuilds the window binding. Runs from the
        // previous document lose their window and are stopped instead of keep
        // running behind a dead renderer.
        runHost?.manager.abandonWindow(boundWebContentsId);
        windowEpochCounter += 1;
        activeWindowBinding = {
          webContentsId: boundWebContentsId,
          epoch: windowEpochCounter,
        };
      }
    },
  );
  trustedWindow.webContents.on('render-process-gone', () => {
    closeCoordinator.disconnect();
    closeBarrier.invalidate();
    writeExecution.invalidate();
    runHost?.manager.abandonWindow(boundWebContentsId);
    windowEpochCounter += 1;
    activeWindowBinding = {
      webContentsId: boundWebContentsId,
      epoch: windowEpochCounter,
    };
  });
  trustedWindow.once('closed', () => {
    nativeTheme.removeListener('updated', handleNativeThemeUpdated);
    closeCoordinator.disconnect();
    closeBarrier.invalidate();
    writeExecution.invalidate();
    runHost?.manager.abandonWindow(boundWebContentsId);
    if (activeWindowBinding?.webContentsId === boundWebContentsId) {
      activeWindowBinding = null;
    }
    if (mainWindow === trustedWindow) mainWindow = null;
    appLifecycle.windowClosed();
  });
  for (const channel of [
    ...Object.values(IPC_CHANNELS),
    ...Object.values(WRITE_IPC_CHANNELS),
    ...Object.values(SESSION_IPC_CHANNELS),
    ...Object.values(RUN_IPC_CHANNELS),
    ...Object.values(SETTINGS_IPC_CHANNELS),
  ]) {
    ipcMain.removeHandler(channel);
  }
  registerCatalogIpc({
    expectedRendererUrl,
    ipcMain: {
      handle: (channel, handler) => {
        ipcMain.handle(channel, (event, ...args: unknown[]) =>
          handler(event, ...args),
        );
      },
    },
    mainWindow: {
      webContents: trustedWindow.webContents,
    },
    picker: {
      showOpenDialog: async (_window, options) => {
        if (launchRuntimeConfig !== null) {
          const delayMs = Number(process.env.PIONEER_E2E_PICKER_DELAY_MS ?? 0);
          if (Number.isFinite(delayMs) && delayMs > 0)
            await new Promise<void>((resolve) => {
              setTimeout(resolve, delayMs);
            });
          if (process.env.PIONEER_E2E_PICKER_MODE === 'cancel')
            return { canceled: true, filePaths: [] };
          const configuredRoot = process.env.PIONEER_E2E_PICKER_ROOT;
          if (configuredRoot !== undefined)
            return { canceled: false, filePaths: [configuredRoot] };
        }
        return dialog.showOpenDialog(trustedWindow, {
          properties: [...options.properties],
        });
      },
    },
    service,
  });
  registerWriteExecutionIpc({
    expectedRendererUrl,
    ipcMain: {
      handle: (channel, handler) => {
        ipcMain.handle(channel, (event, ...args: unknown[]) =>
          handler(event, ...args),
        );
      },
    },
    mainWindow: { webContents: trustedWindow.webContents },
    windowEpoch: () => activeWindowBinding?.epoch ?? windowEpochCounter,
    prepare: (input, binding) => writeExecution.prepare(input, binding),
    execute: (request, binding) => writeExecution.execute(request, binding),
  });
  registerSessionStateIpc({
    expectedRendererUrl,
    ipcMain: {
      handle: (channel, handler) => {
        ipcMain.handle(channel, (event, ...args: unknown[]) =>
          handler(event, ...args),
        );
      },
    },
    mainWindow: { webContents: trustedWindow.webContents },
    store: {
      load: () => store.load(),
      save: (state) => acceptedSaves.track(store.save(state)),
    },
    liveRunContext: (identity) => {
      const binding = activeWindowBinding;
      if (runHost === null || binding === null) return null;
      return runHost.manager.getContext({
        ...identity,
        webContentsId: binding.webContentsId,
        windowEpoch: binding.epoch,
      });
    },
    restoreTabs: async () => (await settings.load()).preferences.restoreTabs,
    lifecycle: {
      connect: () => {
        closeCoordinator.connect();
      },
      finish: (decision) => {
        if (decision === 'cancel' || decision === 'failed')
          appLifecycle.cancelQuit();
        closeCoordinator.finish(decision);
      },
    },
  });
  registerSettingsIpc({
    expectedRendererUrl,
    ipcMain: {
      handle: (channel, handler) => {
        ipcMain.handle(channel, (event, ...args: unknown[]) =>
          handler(event, ...args),
        );
      },
    },
    mainWindow: { webContents: trustedWindow.webContents },
    store: settings,
    onPreferencesChanged: (preferences) => {
      applyWindowTheme(preferences.theme);
    },
    runtime: () => ({
      app: {
        version: app.getVersion(),
        buildMode: app.isPackaged ? 'production' : 'development',
        isPackaged: app.isPackaged,
      },
      dataDirectory: app.getPath('userData'),
      executor: resolveExecutorInfo(),
    }),
  });
  if (runHost !== null) {
    const host = runHost;
    const resultReview = new ResultReviewService({
      liveContext: (identity, owner) =>
        host.manager.getContext({ ...identity, ...owner }),
      hasRunProvenance: (identity) =>
        host.journal
          .listRecords()
          .some(
            (record) =>
              record.kind === 'accept' &&
              record.runId === identity.runId &&
              record.sessionId === identity.sessionId &&
              record.projectId === identity.projectId &&
              record.revision === identity.revision,
          ),
      loadSessionState: () => store.load(),
      resolveProject: async (projectId) => {
        const catalog = await service.getCatalog();
        const project = catalog.projects.find(
          (candidate) => candidate.id === projectId,
        );
        return project === undefined ? null : { root: project.absolutePath };
      },
      reveal: (absolutePath) => {
        shell.showItemInFolder(absolutePath);
      },
    });
    registerRunIpc({
      ipcMain: {
        handle: (channel, handler) => {
          ipcMain.handle(channel, (event, ...args: unknown[]) =>
            handler(event, ...args),
          );
        },
      },
      mainWindow: { webContents: trustedWindow.webContents },
      expectedRendererUrl,
      manager: runHost.manager,
      resultReview,
      listMaterials: async (projectId) => {
        const service = catalogService;
        if (service === null) return null;
        const catalog = await service.getCatalog();
        const project = catalog.projects.find(
          (candidate) => candidate.id === projectId,
        );
        if (project === undefined) return null;
        try {
          return await listProjectMaterials(project.absolutePath);
        } catch {
          return null;
        }
      },
      windowEpoch: () => activeWindowBinding?.epoch ?? windowEpochCounter,
    });
  }
};

void app.whenReady().then(async () => {
  if (!ownsProfile) return;
  // A02 probe seam: no-credential Pi import/construct/release verification in
  // both the development entry and the packaged build. Startup config only.
  const probeOut = process.env.PIONEER_PI_PROBE_OUT;
  if (probeOut !== undefined && probeOut.length > 0) {
    const report = await probePiRuntime();
    await import('node:fs/promises').then((fs) =>
      fs.writeFile(probeOut, JSON.stringify(report, null, 2), 'utf-8'),
    );
    console.log('[pi-probe]', JSON.stringify(report));
    if (process.env.PIONEER_PI_PROBE_EXIT === '1') {
      app.exit(0);
      return;
    }
  }
  const baseSessions = createSessionStateStore(app.getPath('userData'));
  sessionStore = {
    load: () => baseSessions.load(),
    settled: () => baseSessions.settled(),
    save: async (state) => {
      if (launchRuntimeConfig !== null) {
        const delayMs = Number(
          process.env.PIONEER_E2E_SESSION_SAVE_DELAY_MS ?? 0,
        );
        if (Number.isFinite(delayMs) && delayMs > 0)
          await new Promise<void>((resolve) => {
            setTimeout(resolve, delayMs);
          });
      }
      await baseSessions.save(state);
    },
  };
  const baseSettings = createSettingsStore(app.getPath('userData'));
  let rejectedSave = false;
  let rejectSaveArmed = false;
  const settings: SettingsStore =
    launchRuntimeConfig !== null &&
    process.env.PIONEER_E2E_REJECT_SAVE_ONCE === '1'
      ? {
          loadRoot: () => baseSettings.loadRoot(),
          saveRoot: async (rootPath: string) => {
            if (rejectSaveArmed && !rejectedSave) {
              rejectedSave = true;
              throw new Error('E2E settings persistence rejection.');
            }
            return baseSettings.saveRoot(rootPath);
          },
          load: () => baseSettings.load(),
          savePreferences: (preferences) =>
            baseSettings.savePreferences(preferences),
          reset: () => baseSettings.reset(),
        }
      : baseSettings;
  settingsStore = settings;
  currentThemePreference = (await settings.load()).preferences.theme;
  let rejectedRescan = false;
  const beforeRescan =
    launchRuntimeConfig !== null &&
    (process.env.PIONEER_E2E_RESCAN_DELAY_MS !== undefined ||
      process.env.PIONEER_E2E_RESCAN_FAIL_ONCE === '1')
      ? async () => {
          const delayMs = Number(process.env.PIONEER_E2E_RESCAN_DELAY_MS ?? 0);
          if (Number.isFinite(delayMs) && delayMs > 0)
            await new Promise<void>((resolve) => {
              setTimeout(resolve, delayMs);
            });
          if (
            process.env.PIONEER_E2E_RESCAN_FAIL_ONCE === '1' &&
            !rejectedRescan
          ) {
            rejectedRescan = true;
            throw new Error('E2E rescan failure.');
          }
        }
      : undefined;
  catalogService = new CatalogService({
    scan: scanWorkspace,
    settings,
    beforeRescan,
  });

  const assembledRunHost = await assembleRunHost({
    userDataPath: app.getPath('userData'),
    launchGate: {
      isPackaged: app.isPackaged,
      acceptanceRunScriptPath: acceptanceConfig?.runScriptPath ?? null,
    },
    adapterOverride:
      launchProfile === null
        ? undefined
        : {
            factory: launchProfile.adapterFactory,
            label: launchProfile.adapterLabel,
          },
    resolveProject: async (projectId) => {
      const service = catalogService;
      if (service === null) return null;
      const catalog = await service.getCatalog();
      const project = catalog.projects.find(
        (candidate) => candidate.id === projectId,
      );
      if (project === undefined) return null;
      return { root: project.absolutePath, projectName: project.name };
    },
    windowBindings: {
      epochFor: (webContentsId) =>
        activeWindowBinding?.webContentsId === webContentsId
          ? activeWindowBinding.epoch
          : null,
    },
    sender: {
      send: (webContentsId, batch: RunEventBatch) => {
        if (
          mainWindow !== null &&
          !mainWindow.isDestroyed() &&
          mainWindow.webContents.id === webContentsId
        ) {
          mainWindow.webContents.send(RUN_IPC_CHANNELS.events, batch);
        }
      },
    },
  });
  runHost = assembledRunHost;

  if (launchRuntimeConfig !== null) {
    await catalogService.selectRoot(launchRuntimeConfig.rootPath);
    rejectSaveArmed = true;
  } else if (acceptanceConfig !== null) {
    // The packaged acceptance pass opens the same root a person would pick in
    // the native chooser, then reports what main actually sees.
    await catalogService.selectRoot(acceptanceConfig.workspacePath);
  }

  if (!appLifecycle.isQuitting()) openMainWindow(catalogService);
  appLifecycle.markReady();

  if (acceptanceConfig !== null) {
    await writeAcceptanceReport({
      config: acceptanceConfig,
      catalog: catalogService.getCurrentCatalog(),
      runHost: assembledRunHost,
    });
  }

  app.on('activate', () => {
    if (
      catalogService !== null &&
      (mainWindow === null || mainWindow.isDestroyed())
    ) {
      appLifecycle.requestReopen();
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    appLifecycle.requestQuit();
  }
});
