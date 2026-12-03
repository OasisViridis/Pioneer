import {
  app,
  BrowserWindow,
  ipcMain,
  screen,
  type IpcMainInvokeEvent,
} from 'electron';
import { getLaunchProfile } from '../launch-profile';
import { secureMainWindow } from '../security';
import {
  EXHIBITION_MAX_WINDOWS,
  EXHIBITION_WINDOW_IPC_CHANNELS,
  buildExhibitionWindowUrl,
  computeExhibitionChildWindowBounds,
  isTrustedExhibitionSenderFrame,
  parseExhibitionWindowTarget,
  type ExhibitionWindowOpenResult,
} from './window-protocol';

declare const MAIN_WINDOW_WEBPACK_ENTRY: string;
declare const MAIN_WINDOW_PRELOAD_WEBPACK_ENTRY: string;

const secondaryWindows = new Set<BrowserWindow>();
let handlersRegistered = false;

const usesBackgroundE2EWindow = (): boolean =>
  !app.isPackaged &&
  process.env.PIONEER_E2E === '1' &&
  process.env.PIONEER_E2E_SHOW_WINDOW !== '1';

const getActiveWindowCount = (): number =>
  BrowserWindow.getAllWindows().filter((win) => !win.isDestroyed()).length;

const assertTrustedExhibitionSender = (
  event: IpcMainInvokeEvent,
): BrowserWindow => {
  const senderWindow = BrowserWindow.fromWebContents(event.sender);
  if (senderWindow === null || senderWindow.isDestroyed()) {
    throw new Error('Rejected exhibition IPC without an active BrowserWindow');
  }

  const senderFrame = event.senderFrame;
  const isMainFrame =
    senderFrame !== null && senderFrame === event.sender.mainFrame;
  if (
    !isTrustedExhibitionSenderFrame(
      senderFrame?.url,
      MAIN_WINDOW_WEBPACK_ENTRY,
      isMainFrame,
    )
  ) {
    throw new Error('Rejected exhibition IPC from untrusted sender frame');
  }

  return senderWindow;
};

const openExhibitionChildWindow = (
  senderWindow: BrowserWindow,
  rawTarget: unknown,
): ExhibitionWindowOpenResult => {
  const currentCount = getActiveWindowCount();
  if (currentCount >= EXHIBITION_MAX_WINDOWS) {
    return { ok: false, windowCount: currentCount };
  }

  const parsed = parseExhibitionWindowTarget(rawTarget);
  if (!parsed.ok) {
    return { ok: false, windowCount: currentCount };
  }

  const launchWindow = getLaunchProfile()?.window;
  const workArea = screen.getPrimaryDisplay().workArea;
  const bounds = computeExhibitionChildWindowBounds(
    senderWindow.getBounds(),
    launchWindow,
    workArea,
  );
  const background = usesBackgroundE2EWindow();

  const childWindow = new BrowserWindow({
    x: bounds.x,
    y: bounds.y,
    width: bounds.width,
    height: bounds.height,
    ...(launchWindow === undefined ? {} : { title: launchWindow.title }),
    ...(launchWindow?.icon === undefined ? {} : { icon: launchWindow.icon }),
    ...(background ? { focusable: false, opacity: 0, skipTaskbar: true } : {}),
    show: false,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      preload: MAIN_WINDOW_PRELOAD_WEBPACK_ENTRY,
      sandbox: true,
    },
  });

  if (launchWindow !== undefined) {
    childWindow.on('page-title-updated', (event) => {
      event.preventDefault();
    });
  }

  secondaryWindows.add(childWindow);
  childWindow.once('closed', () => {
    secondaryWindows.delete(childWindow);
  });

  secureMainWindow(childWindow, MAIN_WINDOW_WEBPACK_ENTRY);
  childWindow.once('ready-to-show', () => {
    if (background) {
      childWindow.showInactive();
      return;
    }
    childWindow.show();
  });

  const targetUrl = buildExhibitionWindowUrl(MAIN_WINDOW_WEBPACK_ENTRY, parsed);
  void childWindow.loadURL(targetUrl);

  return {
    ok: true,
    windowCount: getActiveWindowCount(),
  };
};

const registerExhibitionWindowIpc = (): void => {
  if (handlersRegistered) {
    return;
  }
  handlersRegistered = true;

  ipcMain.handle(EXHIBITION_WINDOW_IPC_CHANNELS.count, (event) => {
    assertTrustedExhibitionSender(event);
    return getActiveWindowCount();
  });

  ipcMain.handle(EXHIBITION_WINDOW_IPC_CHANNELS.open, (event, rawTarget) => {
    const senderWindow = assertTrustedExhibitionSender(event);
    return openExhibitionChildWindow(senderWindow, rawTarget);
  });
};

app.on('before-quit', () => {
  for (const win of [...secondaryWindows]) {
    if (!win.isDestroyed()) {
      win.close();
    }
  }
});

void app.whenReady().then(() => {
  registerExhibitionWindowIpc();
});
