import type { BrowserWindow } from 'electron';

export const PACKAGED_CONTENT_SECURITY_POLICY =
  "default-src 'self'; script-src 'self'; connect-src 'self' http://127.0.0.1:* ws://127.0.0.1:* http://localhost:* ws://localhost:*; style-src 'self' 'unsafe-inline'; img-src 'self' data: http://127.0.0.1:*; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'";

function websocketOrigin(origin: string): string {
  return origin.replace(/^http:/, 'ws:').replace(/^https:/, 'wss:');
}

function normalizeHttpOrigin(origin: string | undefined): string | undefined {
  if (origin === undefined || origin.length === 0) return undefined;
  try {
    const url = new URL(origin);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return undefined;
    return url.origin;
  } catch {
    return undefined;
  }
}

export function isPackagedRendererUrl(entryUrl: string): boolean {
  return new URL(entryUrl).protocol === 'file:';
}

export function contentSecurityPolicy(
  entryUrl: string,
  extraHttpOrigin?: string,
): string {
  const extraOrigin = normalizeHttpOrigin(extraHttpOrigin);
  const extraConnect =
    extraOrigin === undefined
      ? ''
      : ` ${extraOrigin} ${websocketOrigin(extraOrigin)}`;
  if (isPackagedRendererUrl(entryUrl)) {
    if (!extraConnect) return PACKAGED_CONTENT_SECURITY_POLICY;
    return PACKAGED_CONTENT_SECURITY_POLICY.replace(
      'http://localhost:* ws://localhost:*',
      `http://localhost:* ws://localhost:*${extraConnect}`,
    );
  }
  const origin = new URL(entryUrl).origin;
  return [
    "default-src 'self'",
    "script-src 'self' 'unsafe-eval'",
    `connect-src 'self' ${origin} ${websocketOrigin(origin)} http://127.0.0.1:* ws://127.0.0.1:* http://localhost:* ws://localhost:*${extraConnect}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: http://127.0.0.1:*",
    "object-src 'none'",
    "base-uri 'none'",
    "frame-ancestors 'none'",
    "form-action 'none'",
  ].join('; ');
}

export function isAllowedRedirectUrl(
  targetUrl: string,
  entryUrl: string,
): boolean {
  let target: URL;
  let entry: URL;
  try {
    target = new URL(targetUrl);
    entry = new URL(entryUrl);
  } catch {
    return false;
  }
  if (entry.protocol === 'file:') {
    return (
      target.protocol === 'file:' &&
      target.pathname === entry.pathname &&
      target.search === entry.search
    );
  }
  if (target.origin !== entry.origin || target.search !== entry.search)
    return false;
  const entryPath = entry.pathname.replace(/\/+$/, '');
  return (
    target.pathname === entryPath ||
    target.pathname === `${entryPath}/` ||
    target.pathname === `${entryPath}/index.html`
  );
}

/** Blocks cross-origin navigation and every pop-up before renderer code can expand its privilege. */
export function secureMainWindow(
  mainWindow: BrowserWindow,
  entryUrl: string,
  extraHttpOrigin?: string,
): void {
  mainWindow.webContents.on('will-navigate', (event, targetUrl) => {
    if (targetUrl !== entryUrl) event.preventDefault();
  });
  mainWindow.webContents.on('will-redirect', (event, targetUrl) => {
    if (!isAllowedRedirectUrl(targetUrl, entryUrl)) event.preventDefault();
  });
  mainWindow.webContents.on('will-attach-webview', (event) => {
    event.preventDefault();
  });
  mainWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  const extraOrigin = normalizeHttpOrigin(extraHttpOrigin);
  if (!isPackagedRendererUrl(entryUrl) || extraOrigin !== undefined) {
    mainWindow.webContents.session.webRequest.onHeadersReceived(
      (details, callback) => {
        callback({
          responseHeaders: {
            ...details.responseHeaders,
            'Content-Security-Policy': [
              contentSecurityPolicy(entryUrl, extraOrigin),
            ],
          },
        });
      },
    );
  }
}
