import type { ThemePreference } from './settings';
import type { WindowDesktopApi } from '../window-state';

export const DESKTOP_IPC_CHANNELS = {
  getServerConnection: 'desktop:get-server-connection',
  selectDirectory: 'desktop:select-directory',
  revealPath: 'desktop:reveal-path',
  setThemePreference: 'desktop:set-theme-preference',
  getAppInfo: 'desktop:get-app-info',
} as const;

export interface ServerConnectionInfo {
  readonly httpBaseUrl: string;
  readonly wsBaseUrl: string;
  readonly accessToken: string;
  readonly environmentId: string;
  readonly managedByDesktop: boolean;
}

export interface DesktopAppInfo {
  readonly version: string;
  readonly buildMode: 'production' | 'development';
  readonly isPackaged: boolean;
  readonly userDataDir: string;
  readonly platform: string;
  readonly themePreference?: ThemePreference;
}

export interface PioneerDesktopBridge {
  getServerConnection(): Promise<ServerConnectionInfo>;
  selectDirectory(): Promise<string | null>;
  revealPath(targetPath: string): Promise<boolean>;
  setThemePreference(theme: ThemePreference): Promise<void>;
  getAppInfo(): Promise<DesktopAppInfo>;
  window: WindowDesktopApi;
}
