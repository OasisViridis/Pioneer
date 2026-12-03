/* Mirror of apps/desktop/src/main/exhibition/window-protocol.ts — only what the renderer needs.
   In Electron the preload exposes window.pioneerExhibition; in a plain browser we fall back to hash URLs. */
export type ExhibitionWindowView = 'home' | 'thread';

export interface ExhibitionWindowTarget {
  readonly view?: ExhibitionWindowView;
  readonly sessionId?: string;
}

export interface ExhibitionWindowOpenResult {
  readonly ok: boolean;
  readonly windowCount: number;
}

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

export const hashFor = (target?: ExhibitionWindowTarget) =>
  target?.view === 'thread' && target.sessionId
    ? `#session=${encodeURIComponent(target.sessionId)}`
    : '#home';
