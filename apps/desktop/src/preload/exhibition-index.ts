import './index';
import { contextBridge, ipcRenderer } from 'electron';
import {
  EXHIBITION_WINDOW_IPC_CHANNELS,
  type ExhibitionWindowOpenResult,
  type ExhibitionWindowTarget,
} from '../main/exhibition/window-protocol';

const pioneerExhibitionApi = {
  openWindow: (
    target?: ExhibitionWindowTarget,
  ): Promise<ExhibitionWindowOpenResult> =>
    ipcRenderer.invoke(
      EXHIBITION_WINDOW_IPC_CHANNELS.open,
      target,
    ) as Promise<ExhibitionWindowOpenResult>,
  getWindowCount: (): Promise<number> =>
    ipcRenderer.invoke(EXHIBITION_WINDOW_IPC_CHANNELS.count) as Promise<number>,
};

contextBridge.exposeInMainWorld('pioneerExhibition', pioneerExhibitionApi);
