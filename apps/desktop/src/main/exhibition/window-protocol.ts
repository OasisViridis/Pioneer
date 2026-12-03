export const EXHIBITION_WINDOW_IPC_CHANNELS = {
  open: 'pioneer-exhibition:window:open',
  count: 'pioneer-exhibition:window:count',
} as const;

export const EXHIBITION_MAX_WINDOWS = 8;

export const EXHIBITION_SESSION_ID_PATTERN = /^[a-z0-9-]+$/i;

const MAX_SESSION_ID_LENGTH = 64;
const DEFAULT_CHILD_WINDOW_OFFSET_PX = 36;
const DEFAULT_FALLBACK_WIDTH = 1440;
const DEFAULT_FALLBACK_HEIGHT = 900;

export type ExhibitionWindowView = 'home' | 'thread';

export interface ExhibitionWindowTarget {
  readonly view?: ExhibitionWindowView;
  readonly sessionId?: string;
}

export interface ExhibitionWindowOpenResult {
  readonly ok: boolean;
  readonly windowCount: number;
}

export type ParsedExhibitionWindowTarget =
  | {
      readonly ok: true;
      readonly view: 'home';
    }
  | {
      readonly ok: true;
      readonly view: 'thread';
      readonly sessionId: string;
    }
  | {
      readonly ok: false;
      readonly reason: string;
    };

export interface WindowBoundsLike {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export interface WindowSizeLike {
  readonly width: number;
  readonly height: number;
}

export function parseExhibitionWindowTarget(
  input: unknown,
): ParsedExhibitionWindowTarget {
  if (input === undefined || input === null) {
    return { ok: true, view: 'home' };
  }

  if (typeof input !== 'object' || Array.isArray(input)) {
    return { ok: false, reason: 'target must be a plain object' };
  }

  const record = input as Record<string, unknown>;
  for (const key of Object.keys(record)) {
    if (key !== 'view' && key !== 'sessionId') {
      return { ok: false, reason: `unexpected target field: ${key}` };
    }
  }

  const rawView = record.view;
  const rawSessionId = record.sessionId;
  const resolvedView = rawView === undefined ? 'home' : rawView;

  if (resolvedView === 'home') {
    if (rawSessionId !== undefined) {
      return {
        ok: false,
        reason: 'home view must not specify sessionId',
      };
    }
    return { ok: true, view: 'home' };
  }

  if (resolvedView === 'thread') {
    if (
      typeof rawSessionId !== 'string' ||
      rawSessionId.length === 0 ||
      rawSessionId.length > MAX_SESSION_ID_LENGTH ||
      !EXHIBITION_SESSION_ID_PATTERN.test(rawSessionId)
    ) {
      return {
        ok: false,
        reason: 'thread view requires a valid alphanumeric sessionId',
      };
    }
    return {
      ok: true,
      view: 'thread',
      sessionId: rawSessionId,
    };
  }

  return { ok: false, reason: 'invalid exhibition window view' };
}

export function buildExhibitionWindowUrl(
  entryUrl: string,
  target:
    | { readonly view: 'home' }
    | { readonly view: 'thread'; readonly sessionId: string },
): string {
  const url = new URL(entryUrl);
  url.hash =
    target.view === 'thread'
      ? `#session=${encodeURIComponent(target.sessionId)}`
      : '#home';
  return url.toString();
}

export function isTrustedExhibitionSenderFrame(
  senderFrameUrl: string | null | undefined,
  expectedEntryUrl: string,
  isMainFrame: boolean,
): boolean {
  if (
    !isMainFrame ||
    typeof senderFrameUrl !== 'string' ||
    senderFrameUrl.length === 0
  ) {
    return false;
  }

  try {
    const actual = new URL(senderFrameUrl);
    const expected = new URL(expectedEntryUrl);

    if (expected.protocol === 'file:') {
      return (
        actual.protocol === 'file:' &&
        actual.origin === expected.origin &&
        actual.pathname === expected.pathname
      );
    }

    return (
      actual.protocol === expected.protocol && actual.origin === expected.origin
    );
  } catch {
    return false;
  }
}

export function computeExhibitionChildWindowBounds(
  parentBounds: WindowBoundsLike | null,
  launchWindow: WindowSizeLike | undefined,
  workArea: WindowBoundsLike,
): WindowBoundsLike {
  const desiredWidth = Math.max(
    640,
    Math.round(launchWindow?.width ?? DEFAULT_FALLBACK_WIDTH),
  );
  const desiredHeight = Math.max(
    480,
    Math.round(launchWindow?.height ?? DEFAULT_FALLBACK_HEIGHT),
  );

  const width = Math.min(desiredWidth, Math.max(1, Math.round(workArea.width)));
  const height = Math.min(
    desiredHeight,
    Math.max(1, Math.round(workArea.height)),
  );

  const minX = Math.round(workArea.x);
  const minY = Math.round(workArea.y);
  const maxX = minX + Math.max(0, Math.round(workArea.width) - width);
  const maxY = minY + Math.max(0, Math.round(workArea.height) - height);

  const rawX =
    parentBounds !== null
      ? Math.round(parentBounds.x) + DEFAULT_CHILD_WINDOW_OFFSET_PX
      : minX + Math.round(Math.max(0, Math.round(workArea.width) - width) / 2);
  const rawY =
    parentBounds !== null
      ? Math.round(parentBounds.y) + DEFAULT_CHILD_WINDOW_OFFSET_PX
      : minY +
        Math.round(Math.max(0, Math.round(workArea.height) - height) / 2);

  return {
    x: Math.min(Math.max(rawX, minX), maxX),
    y: Math.min(Math.max(rawY, minY), maxY),
    width,
    height,
  };
}
