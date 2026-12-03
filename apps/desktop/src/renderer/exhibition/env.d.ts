import type {
  ExhibitionWindowOpenResult,
  ExhibitionWindowTarget,
} from '../../main/exhibition/window-protocol';

declare global {
  interface Window {
    pioneerExhibition?: {
      openWindow: (
        target?: ExhibitionWindowTarget,
      ) => Promise<ExhibitionWindowOpenResult>;
      getWindowCount: () => Promise<number>;
    };
  }
}

export {};
