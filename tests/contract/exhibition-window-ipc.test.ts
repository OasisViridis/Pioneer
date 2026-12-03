import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

import {
  EXHIBITION_MAX_WINDOWS,
  EXHIBITION_WINDOW_IPC_CHANNELS,
  buildExhibitionWindowUrl,
  computeExhibitionChildWindowBounds,
  isTrustedExhibitionSenderFrame,
  parseExhibitionWindowTarget,
} from '../../apps/desktop/src/main/exhibition/window-protocol';

const desktopRoot = join(process.cwd(), 'apps', 'desktop');
const readDesktopFile = (relativePath: string): string =>
  readFileSync(join(desktopRoot, relativePath), 'utf8');

describe('exhibition multi-window protocol and isolation', () => {
  it('parses valid home and thread targets while rejecting unsafe payloads', () => {
    expect(parseExhibitionWindowTarget(undefined)).toEqual({
      ok: true,
      view: 'home',
    });
    expect(parseExhibitionWindowTarget(null)).toEqual({
      ok: true,
      view: 'home',
    });
    expect(parseExhibitionWindowTarget({})).toEqual({
      ok: true,
      view: 'home',
    });
    expect(parseExhibitionWindowTarget({ view: 'home' })).toEqual({
      ok: true,
      view: 'home',
    });
    expect(
      parseExhibitionWindowTarget({
        view: 'thread',
        sessionId: 'audit-thread-01',
      }),
    ).toEqual({
      ok: true,
      view: 'thread',
      sessionId: 'audit-thread-01',
    });

    expect(
      parseExhibitionWindowTarget({ view: 'home', sessionId: 'audit-01' }).ok,
    ).toBe(false);
    expect(parseExhibitionWindowTarget({ view: 'thread' }).ok).toBe(false);
    expect(
      parseExhibitionWindowTarget({ view: 'thread', sessionId: '' }).ok,
    ).toBe(false);
    expect(
      parseExhibitionWindowTarget({ view: 'thread', sessionId: '../secret' })
        .ok,
    ).toBe(false);
    expect(
      parseExhibitionWindowTarget({ view: 'thread', sessionId: 'a?x=1' }).ok,
    ).toBe(false);
    expect(
      parseExhibitionWindowTarget({ view: 'thread', sessionId: 'a'.repeat(65) })
        .ok,
    ).toBe(false);
    expect(parseExhibitionWindowTarget({ view: 'settings' }).ok).toBe(false);
    expect(
      parseExhibitionWindowTarget({ view: 'home', extraField: true }).ok,
    ).toBe(false);
    expect(parseExhibitionWindowTarget('home').ok).toBe(false);
    expect(parseExhibitionWindowTarget([]).ok).toBe(false);
  });

  it('builds hash-routed URLs without mutating the entry path', () => {
    expect(
      buildExhibitionWindowUrl('file:///app/main_window/index.html', {
        view: 'home',
      }),
    ).toBe('file:///app/main_window/index.html#home');

    expect(
      buildExhibitionWindowUrl('file:///app/main_window/index.html', {
        view: 'thread',
        sessionId: 'report-2',
      }),
    ).toBe('file:///app/main_window/index.html#session=report-2');

    expect(
      buildExhibitionWindowUrl('http://localhost:3000/main_window', {
        view: 'thread',
        sessionId: 'script-3',
      }),
    ).toBe('http://localhost:3000/main_window#session=script-3');
  });

  it('validates trusted main-frame senders for file and http entry URLs including hashes', () => {
    const fileEntry = 'file:///app/main_window/index.html';
    expect(isTrustedExhibitionSenderFrame(fileEntry, fileEntry, true)).toBe(
      true,
    );
    expect(
      isTrustedExhibitionSenderFrame(
        `${fileEntry}#session=audit-1`,
        fileEntry,
        true,
      ),
    ).toBe(true);
    expect(isTrustedExhibitionSenderFrame(fileEntry, fileEntry, false)).toBe(
      false,
    );
    expect(
      isTrustedExhibitionSenderFrame(
        'file:///app/other/index.html',
        fileEntry,
        true,
      ),
    ).toBe(false);

    const httpEntry = 'http://localhost:3000/main_window';
    expect(
      isTrustedExhibitionSenderFrame(`${httpEntry}#home`, httpEntry, true),
    ).toBe(true);
    expect(
      isTrustedExhibitionSenderFrame(
        'https://example.invalid/main_window',
        httpEntry,
        true,
      ),
    ).toBe(false);
    expect(isTrustedExhibitionSenderFrame(null, httpEntry, true)).toBe(false);
    expect(isTrustedExhibitionSenderFrame('not a url', httpEntry, true)).toBe(
      false,
    );
  });

  it('cascades secondary window bounds by +36px within primary display workArea', () => {
    const workArea = { x: 0, y: 0, width: 1920, height: 1040 };
    expect(
      computeExhibitionChildWindowBounds(
        { x: 100, y: 60, width: 1440, height: 900 },
        { width: 1440, height: 900 },
        workArea,
      ),
    ).toEqual({ x: 136, y: 96, width: 1440, height: 900 });

    expect(
      computeExhibitionChildWindowBounds(
        { x: 470, y: 130, width: 1440, height: 900 },
        { width: 1440, height: 900 },
        workArea,
      ),
    ).toEqual({ x: 480, y: 140, width: 1440, height: 900 });

    expect(
      computeExhibitionChildWindowBounds(
        { x: 470, y: 130, width: 1440, height: 900 },
        { width: 1920, height: 1080 },
        workArea,
      ),
    ).toEqual({ x: 0, y: 0, width: 1920, height: 1040 });

    expect(
      computeExhibitionChildWindowBounds(
        null,
        { width: 1200, height: 800 },
        workArea,
      ),
    ).toEqual({ x: 360, y: 120, width: 1200, height: 800 });
  });

  it('wires exhibition window IPC strictly inside exhibition entrypoints without touching product', () => {
    expect(EXHIBITION_MAX_WINDOWS).toBe(8);
    expect(EXHIBITION_WINDOW_IPC_CHANNELS).toEqual({
      open: 'pioneer-exhibition:window:open',
      count: 'pioneer-exhibition:window:count',
    });

    const exhibitionForge = readDesktopFile('forge.exhibition.config.ts');
    const exhibitionMainEntry = readDesktopFile('src/main/exhibition-index.ts');
    const exhibitionPreload = readDesktopFile(
      'src/preload/exhibition-index.ts',
    );
    const productMainEntry = readDesktopFile('src/main/index.ts');
    const productPreload = readDesktopFile('src/preload/index.ts');

    expect(exhibitionForge).toContain('./src/preload/exhibition-index.ts');
    expect(exhibitionMainEntry).toContain('./exhibition/windows');
    expect(exhibitionPreload).toContain("import './index'");
    expect(exhibitionPreload).toContain('pioneerExhibition');

    expect(productMainEntry).not.toContain('exhibition/windows');
    expect(productMainEntry).not.toContain('pioneer-exhibition:window');
    expect(productPreload).not.toContain('pioneerExhibition');
    expect(productPreload).not.toContain('pioneer-exhibition:window');
  });
});
