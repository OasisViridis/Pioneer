import type { BrowserWindow } from 'electron';

export const PACKAGED_CONTENT_SECURITY_POLICY =
  "default-src 'self'; script-src 'self'; connect-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'";

function websocketOrigin(origin: string): string {
  return origin.replace(/^http:/, 'ws:').replace(/^https:/, 'wss:');
}

export function isPackagedRendererUrl(entryUrl: string): boolean {
  return new URL(entryUrl).protocol === 'file:';
}

/** Packaged pages use the renderer meta CSP; development receives an exact Forge-origin HTTP header CSP. */
export function contentSecurityPolicy(entryUrl: string): string {
  if (isPackagedRendererUrl(entryUrl)) return PACKAGED_CONTENT_SECURITY_POLICY;
  const origin = new URL(entryUrl).origin;
  return [
    "default-src 'self'",
    "script-src 'self' 'unsafe-eval'",
    `connect-src 'self' ${origin} ${websocketOrigin(origin)}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data:",
    "object-src 'none'",
    "base-uri 'none'",
    "frame-ancestors 'none'",
    "form-action 'none'",
  ].join('; ');
}

/**
 * Dev Webpack serves `/main_window` and 301-redirects to `/main_window/`; the
 * packaged renderer is a file URL that may carry a hash route. Allow only
 * that exact entry URL shape (ignoring the fragment) on any origin-based
 * entry, and only the identical file path/search for packaged entries.
 */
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
  if (!isPackagedRendererUrl(entryUrl)) {
    mainWindow.webContents.session.webRequest.onHeadersReceived(
      (details, callback) => {
        callback({
          responseHeaders: {
            ...details.responseHeaders,
            'Content-Security-Policy': [contentSecurityPolicy(entryUrl)],
          },
        });
      },
    );
  }
}
