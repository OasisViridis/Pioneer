import {
  app,
  BrowserWindow,
  nativeTheme,
  screen,
  type BrowserWindowConstructorOptions,
} from 'electron';
import {
  DEFAULT_SETTINGS_PREFERENCES,
  formatInitialThemeArg,
  resolveTheme,
  type ResolvedTheme,
  type ThemePreference,
} from '../shared/contracts/settings';
import type { LaunchWindowOptions } from './launch-profile';
import { secureMainWindow } from './security';

export const LIGHT_WINDOW_BACKGROUND = '#F6F5F1';
export const DARK_WINDOW_BACKGROUND = '#111113';

export function resolveInitialTheme(
  theme: ThemePreference,
  systemDark: boolean,
): ResolvedTheme {
  return resolveTheme(theme, systemDark);
}

export function resolveWindowBackgroundColor(
  theme: ThemePreference,
  systemDark: boolean,
): string {
  return resolveInitialTheme(theme, systemDark) === 'dark'
    ? DARK_WINDOW_BACKGROUND
    : LIGHT_WINDOW_BACKGROUND;
}

export function buildMainWindowAdditionalArguments(
  theme: ThemePreference,
  systemDark: boolean,
): string[] {
  return [formatInitialThemeArg(resolveInitialTheme(theme, systemDark))];
}

export function buildMainWindowWebPreferences(
  preloadPath: string,
  theme: ThemePreference,
  systemDark: boolean,
): NonNullable<BrowserWindowConstructorOptions['webPreferences']> {
  return {
    additionalArguments: buildMainWindowAdditionalArguments(theme, systemDark),
    contextIsolation: true,
    nodeIntegration: false,
    preload: preloadPath,
    sandbox: true,
  };
}

export interface MainWindowOptions {
  entryUrl: string;
  preloadPath: string;
  window?: LaunchWindowOptions;
  theme?: ThemePreference;
  extraHttpOrigin?: string;
}

/**
 * Real E2E drives a real Electron window, but a local gate run must not
 * interrupt the desktop: fully transparent and never activated, yet still a
 * real visible window whose frames Playwright can screenshot. The window stays
 * at a normal position because moving it off-screen corrupts the frame math of
 * setContentSize on Windows, which the narrow-window specs depend on. Set
 * PIONEER_E2E_SHOW_WINDOW=1 to watch the run on screen instead.
 */
const usesBackgroundE2EWindow = (): boolean =>
  !app.isPackaged &&
  process.env.PIONEER_E2E === '1' &&
  process.env.PIONEER_E2E_SHOW_WINDOW !== '1';

export const createMainWindow = ({
  entryUrl,
  preloadPath,
  window,
  theme = DEFAULT_SETTINGS_PREFERENCES.theme,
  extraHttpOrigin,
}: MainWindowOptions): BrowserWindow => {
  const background = usesBackgroundE2EWindow();
  const workArea =
    window === undefined
      ? undefined
      : (screen as typeof screen | undefined)?.getPrimaryDisplay().workAreaSize;
  const width =
    window === undefined
      ? 1200
      : Math.min(window.width, workArea?.width ?? window.width);
  const height =
    window === undefined
      ? 800
      : Math.min(window.height, workArea?.height ?? window.height);
  const systemDark = nativeTheme.shouldUseDarkColors;
  const mainWindow = new BrowserWindow({
    backgroundColor: resolveWindowBackgroundColor(theme, systemDark),
    height,
    width,
    ...(window === undefined ? {} : { title: window.title }),
    ...(window?.icon === undefined ? {} : { icon: window.icon }),
    ...(background ? { focusable: false, opacity: 0, skipTaskbar: true } : {}),
    show: false,
    webPreferences: buildMainWindowWebPreferences(
      preloadPath,
      theme,
      systemDark,
    ),
  });

  if (window !== undefined) {
    mainWindow.on('page-title-updated', (event) => {
      event.preventDefault();
    });
  }

  secureMainWindow(mainWindow, entryUrl, extraHttpOrigin);
  mainWindow.once('ready-to-show', () => {
    if (background) {
      mainWindow.showInactive();
      return;
    }
    mainWindow.show();
  });

  void mainWindow.loadURL(entryUrl);

  return mainWindow;
};
