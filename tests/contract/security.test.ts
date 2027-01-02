import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import type { BrowserWindow } from 'electron';
import { describe, expect, it, vi } from 'vitest';
import {
  PACKAGED_CONTENT_SECURITY_POLICY,
  contentSecurityPolicy,
  isAllowedRedirectUrl,
  isPackagedRendererUrl,
  secureMainWindow,
} from '../../apps/desktop/src/main/security';
import { buildManagedServerChildEnv } from '../../apps/desktop/src/main/server-supervisor';

type WillNavigateHandler = (
  event: { preventDefault: () => void },
  targetUrl: string,
) => void;

type WindowOpenHandler = (details: { url: string }) => { action: string };

type HeadersReceivedHandler = (
  details: { responseHeaders?: Record<string, string[]> },
  callback: (response: { responseHeaders?: Record<string, string[]> }) => void,
) => void;

function createFakeWindow() {
  const navigateHandlers: WillNavigateHandler[] = [];
  const redirectHandlers: WillNavigateHandler[] = [];
  const webviewHandlers: ((event: { preventDefault: () => void }) => void)[] =
    [];
  let openHandler: WindowOpenHandler | null = null;
  let headersHandler: HeadersReceivedHandler | null = null;
  const webContents = {
    on: (event: string, handler: WillNavigateHandler) => {
      if (event === 'will-navigate') {
        navigateHandlers.push(handler);
      } else if (event === 'will-redirect') {
        redirectHandlers.push(handler);
      } else if (event === 'will-attach-webview') {
        webviewHandlers.push((e) => {
          handler(e, '');
        });
      }
    },
    setWindowOpenHandler: (handler: WindowOpenHandler) => {
      openHandler = handler;
    },
    session: {
      webRequest: {
        onHeadersReceived: (handler: HeadersReceivedHandler) => {
          headersHandler = handler;
        },
      },
    },
  };
  return {
    window: { webContents } as unknown as BrowserWindow,
    navigate(targetUrl: string): boolean {
      let prevented = false;
      for (const handler of navigateHandlers) {
        handler(
          {
            preventDefault: () => {
              prevented = true;
            },
          },
          targetUrl,
        );
      }
      return prevented;
    },
    redirect(targetUrl: string): boolean {
      let prevented = false;
      for (const handler of redirectHandlers) {
        handler(
          {
            preventDefault: () => {
              prevented = true;
            },
          },
          targetUrl,
        );
      }
      return prevented;
    },
    attachWebview(): boolean {
      let prevented = false;
      for (const handler of webviewHandlers) {
        handler({
          preventDefault: () => {
            prevented = true;
          },
        });
      }
      return prevented;
    },
    open(details: { url: string }): { action: string } {
      if (openHandler === null) throw new Error('Missing open handler');
      return openHandler(details);
    },
    headersReceivedHandler(): HeadersReceivedHandler | null {
      return headersHandler;
    },
  };
}

const rendererHtmlPath = fileURLToPath(
  new URL('../../apps/desktop/src/renderer/index.html', import.meta.url),
);
const rendererWebpackPath = fileURLToPath(
  new URL('../../apps/desktop/webpack.renderer.config.ts', import.meta.url),
);
const preloadPath = fileURLToPath(
  new URL('../../apps/desktop/src/preload/index.ts', import.meta.url),
);

describe('desktop security delivery', () => {
  it('injects loopback-scoped CSP into packaged renderer output and retains exact Forge origin in development', async () => {
    const [rendererHtml, rendererWebpack] = await Promise.all([
      readFile(rendererHtmlPath, 'utf8'),
      readFile(rendererWebpackPath, 'utf8'),
    ]);
    expect(rendererHtml).not.toContain('Content-Security-Policy');
    expect(rendererWebpack).toContain('PackagedCspMetaPlugin');
    expect(rendererWebpack).toContain(PACKAGED_CONTENT_SECURITY_POLICY);
    expect(PACKAGED_CONTENT_SECURITY_POLICY).toContain('http://127.0.0.1:*');
    expect(PACKAGED_CONTENT_SECURITY_POLICY).toContain('ws://127.0.0.1:*');
    expect(PACKAGED_CONTENT_SECURITY_POLICY).toContain("object-src 'none'");
    expect(PACKAGED_CONTENT_SECURITY_POLICY).toContain("base-uri 'none'");
    expect(PACKAGED_CONTENT_SECURITY_POLICY).toContain(
      "frame-ancestors 'none'",
    );
    expect(PACKAGED_CONTENT_SECURITY_POLICY).not.toContain('https:');
    expect(contentSecurityPolicy('file:///C:/Pioneer/index.html')).toBe(
      PACKAGED_CONTENT_SECURITY_POLICY,
    );
    expect(
      contentSecurityPolicy('http://localhost:3017/main_window'),
    ).toContain('http://localhost:3017');
    expect(
      contentSecurityPolicy('http://localhost:3017/main_window'),
    ).toContain('ws://localhost:3017');
    expect(isPackagedRendererUrl('file:///C:/Pioneer/index.html')).toBe(true);
    expect(isPackagedRendererUrl('http://localhost:3017/main_window')).toBe(
      false,
    );
  });

  it('keeps preload to the five thin shell invokes and publishes only pioneerDesktop', async () => {
    const source = await readFile(preloadPath, 'utf8');
    expect(source.match(/ipcRenderer\.invoke/g) ?? []).toHaveLength(5);
    expect(source).toContain(
      "contextBridge.exposeInMainWorld('pioneerDesktop', bridge)",
    );
    expect(source).not.toMatch(/ipcRenderer\.(send|on|once|removeListener)/);
    expect(source).toContain('getServerConnection:');
    expect(source).toContain('selectDirectory:');
    expect(source).toContain('revealPath:');
    expect(source).toContain('setThemePreference:');
    expect(source).toContain('getAppInfo:');
    expect(source).toContain('createWindowApi(ipcRenderer)');
  });
});

describe('main window hardening', () => {
  it('blocks foreign origins, redirects, webviews and lookalike paths while allowing the exact entry URL', () => {
    const entryUrl = 'http://localhost:3017/main_window';
    const fake = createFakeWindow();
    secureMainWindow(fake.window, entryUrl);

    expect(fake.navigate(entryUrl)).toBe(false);
    expect(fake.navigate('http://evil.example/main_window')).toBe(true);
    expect(fake.navigate('http://localhost:3018/main_window')).toBe(true);
    expect(fake.navigate('http://localhost:30170/main_window')).toBe(true);
    expect(fake.navigate('http://localhost:3017/main_window/extra')).toBe(true);
    expect(fake.navigate(`${entryUrl}?query=1`)).toBe(true);
    expect(fake.redirect('http://evil.example/main_window')).toBe(true);
    expect(isAllowedRedirectUrl(`${entryUrl}/`, entryUrl)).toBe(true);
    expect(fake.attachWebview()).toBe(true);
  });

  it('denies every window open request', () => {
    const entryUrl = 'http://localhost:3017/main_window';
    const fake = createFakeWindow();
    secureMainWindow(fake.window, entryUrl);

    expect(fake.open({ url: 'https://example.com' })).toEqual({
      action: 'deny',
    });
    expect(fake.open({ url: entryUrl })).toEqual({ action: 'deny' });
  });

  it('registers the dev CSP header hook and skips it for packaged file URLs', () => {
    const devEntry = 'http://localhost:3017/main_window';
    const devWindow = createFakeWindow();
    secureMainWindow(devWindow.window, devEntry);
    const headersHandler = devWindow.headersReceivedHandler();
    if (headersHandler === null) throw new Error('Missing CSP hook');
    const callback = vi.fn();
    headersHandler({ responseHeaders: { 'X-Test': ['kept'] } }, callback);
    expect(callback).toHaveBeenCalledWith({
      responseHeaders: {
        'X-Test': ['kept'],
        'Content-Security-Policy': [contentSecurityPolicy(devEntry)],
      },
    });

    const packagedWindow = createFakeWindow();
    secureMainWindow(packagedWindow.window, 'file:///C:/Pioneer/index.html');
    expect(packagedWindow.headersReceivedHandler()).toBeNull();
  });

  it('allows an external server HTTP origin and its websocket origin in connect-src CSP', () => {
    const devEntry = 'http://localhost:3017/main_window';

    const httpsPolicy = contentSecurityPolicy(
      devEntry,
      'https://remote.example:8443',
    );
    expect(httpsPolicy).toContain('https://remote.example:8443');
    expect(httpsPolicy).toContain('wss://remote.example:8443');

    const httpPolicy = contentSecurityPolicy(
      devEntry,
      'http://remote.example:8080',
    );
    expect(httpPolicy).toContain('http://remote.example:8080');
    expect(httpPolicy).toContain('ws://remote.example:8080');
    expect(httpPolicy).not.toContain('https://remote.example');

    const packagedWithExtra = contentSecurityPolicy(
      'file:///C:/Pioneer/index.html',
      'https://remote.example',
    );
    expect(packagedWithExtra).toContain('https://remote.example');
    expect(packagedWithExtra).toContain('wss://remote.example');
    expect(packagedWithExtra).toContain('http://127.0.0.1:*');
    expect(contentSecurityPolicy('file:///C:/Pioneer/index.html')).toBe(
      PACKAGED_CONTENT_SECURITY_POLICY,
    );

    const devWindow = createFakeWindow();
    secureMainWindow(devWindow.window, devEntry, 'https://remote.example');
    const headersHandler = devWindow.headersReceivedHandler();
    if (headersHandler === null) throw new Error('Missing CSP hook');
    const callback = vi.fn();
    headersHandler({ responseHeaders: {} }, callback);
    expect(callback).toHaveBeenCalledWith({
      responseHeaders: {
        'Content-Security-Policy': [
          contentSecurityPolicy(devEntry, 'https://remote.example'),
        ],
      },
    });
  });
});

describe('managed server child environment', () => {
  it('scrubs control-plane auth tokens and Electron node-mode flags from the managed server child env', () => {
    const env = buildManagedServerChildEnv({
      PATH: 'C:/bin',
      ELECTRON_RUN_AS_NODE: '1',
      T3CODE_DEV_AUTH_TOKEN: 'dev-token',
      PIONEER_SERVER_TOKEN: 'bootstrap-token',
      PIONEER_SERVER_ACCESS_TOKEN: 'access-token',
      PIONEER_SERVER_LOG_LEVEL: 'debug',
    });
    expect(env.PATH).toBe('C:/bin');
    expect(env.ELECTRON_RUN_AS_NODE).toBeUndefined();
    expect(env.T3CODE_DEV_AUTH_TOKEN).toBeUndefined();
    expect(env.PIONEER_SERVER_TOKEN).toBeUndefined();
    expect(env.PIONEER_SERVER_ACCESS_TOKEN).toBeUndefined();
    expect(env.T3CODE_LOG_LEVEL).toBe('debug');
  });
});
