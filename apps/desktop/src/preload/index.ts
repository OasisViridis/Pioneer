import { contextBridge, ipcRenderer } from 'electron';

import {
  DESKTOP_IPC_CHANNELS,
  type DesktopAppInfo,
  type PioneerDesktopBridge,
  type ServerConnectionInfo,
} from '../shared/contracts/desktop-bridge';
import type { ThemePreference } from '../shared/contracts/settings';
import { bootstrapInitialTheme } from './initial-theme';
import { createWindowApi } from './window-api';

bootstrapInitialTheme(process.argv);

const bridge: PioneerDesktopBridge = {
  getServerConnection: () =>
    ipcRenderer.invoke(
      DESKTOP_IPC_CHANNELS.getServerConnection,
    ) as Promise<ServerConnectionInfo>,
  selectDirectory: () =>
    ipcRenderer.invoke(DESKTOP_IPC_CHANNELS.selectDirectory) as Promise<
      string | null
    >,
  revealPath: (targetPath: string) =>
    ipcRenderer.invoke(
      DESKTOP_IPC_CHANNELS.revealPath,
      targetPath,
    ) as Promise<boolean>,
  setThemePreference: (theme: ThemePreference) =>
    ipcRenderer.invoke(
      DESKTOP_IPC_CHANNELS.setThemePreference,
      theme,
    ) as Promise<void>,
  getAppInfo: () =>
    ipcRenderer.invoke(
      DESKTOP_IPC_CHANNELS.getAppInfo,
    ) as Promise<DesktopAppInfo>,
  window: createWindowApi(ipcRenderer),
};

contextBridge.exposeInMainWorld('pioneerDesktop', bridge);
