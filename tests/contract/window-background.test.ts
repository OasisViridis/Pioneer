import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { describe, expect, it, vi } from 'vitest';

import {
  DARK_WINDOW_BACKGROUND,
  LIGHT_WINDOW_BACKGROUND,
  buildMainWindowAdditionalArguments,
  buildMainWindowWebPreferences,
  resolveInitialTheme,
  resolveWindowBackgroundColor,
} from '../../apps/desktop/src/main/window';
import {
  applyResolvedThemeToDocument,
  bootstrapInitialTheme,
  readInitialThemeFromArgv,
  type DocumentElementLike,
  type DocumentLike,
  type MutationObserverLike,
} from '../../apps/desktop/src/preload/initial-theme';
import { resolveEffectiveTheme } from '../../apps/desktop/src/renderer/hooks/use-settings';
import {
  INITIAL_THEME_ARG_PREFIX,
  formatInitialThemeArg,
  parseInitialThemeArg,
} from '../../apps/desktop/src/shared/contracts/settings';

const preloadIndexPath = fileURLToPath(
  new URL('../../apps/desktop/src/preload/index.ts', import.meta.url),
);

function createMockRoot(): DocumentElementLike {
  return {
    dataset: {},
    style: { colorScheme: '' },
  };
}

function createMockDocument(initialRoot: DocumentElementLike | null) {
  const listeners = new Map<string, (() => void)[]>();
  const doc: DocumentLike = {
    documentElement: initialRoot,
    addEventListener(type, listener) {
      const bucket = listeners.get(type) ?? [];
      bucket.push(listener);
      listeners.set(type, bucket);
    },
  };
  return {
    doc,
    emit: (type: string): void => {
      for (const listener of listeners.get(type) ?? []) {
        listener();
      }
    },
  };
}

describe('native window background color and initial theme resolution', () => {
  it('uses the V22 light and dark surface colors', () => {
    expect(LIGHT_WINDOW_BACKGROUND).toBe('#F6F5F1');
    expect(DARK_WINDOW_BACKGROUND).toBe('#111113');
  });

  it.each([
    ['light', false, 'light', '#F6F5F1'],
    ['light', true, 'light', '#F6F5F1'],
    ['dark', false, 'dark', '#111113'],
    ['dark', true, 'dark', '#111113'],
    ['system', false, 'light', '#F6F5F1'],
    ['system', true, 'dark', '#111113'],
  ] as const)(
    'resolves %s with systemDark=%s to theme=%s and background=%s',
    (theme, systemDark, expectedTheme, expectedBg) => {
      expect(resolveInitialTheme(theme, systemDark)).toBe(expectedTheme);
      expect(resolveWindowBackgroundColor(theme, systemDark)).toBe(expectedBg);
      expect(buildMainWindowAdditionalArguments(theme, systemDark)).toEqual([
        formatInitialThemeArg(expectedTheme),
      ]);
    },
  );

  it('wires initial theme into webPreferences without relaxing sandbox or isolation invariants', () => {
    const prefs = buildMainWindowWebPreferences(
      '/preload/index.js',
      'dark',
      false,
    );
    expect(prefs).toEqual({
      additionalArguments: [`${INITIAL_THEME_ARG_PREFIX}dark`],
      contextIsolation: true,
      nodeIntegration: false,
      preload: '/preload/index.js',
      sandbox: true,
    });

    const systemDarkPrefs = buildMainWindowWebPreferences(
      '/preload/index.js',
      'system',
      true,
    );
    expect(systemDarkPrefs.additionalArguments).toEqual([
      `${INITIAL_THEME_ARG_PREFIX}dark`,
    ]);
    expect(systemDarkPrefs.contextIsolation).toBe(true);
    expect(systemDarkPrefs.nodeIntegration).toBe(false);
    expect(systemDarkPrefs.sandbox).toBe(true);
  });
});

describe('preload initial theme bootstrap', () => {
  it('parses only validated light/dark initial theme arguments', () => {
    expect(parseInitialThemeArg([])).toBeNull();
    expect(
      parseInitialThemeArg(['electron', `${INITIAL_THEME_ARG_PREFIX}dark`]),
    ).toBe('dark');
    expect(
      parseInitialThemeArg(['electron', `${INITIAL_THEME_ARG_PREFIX}light`]),
    ).toBe('light');
    expect(
      parseInitialThemeArg([
        `${INITIAL_THEME_ARG_PREFIX}light`,
        `${INITIAL_THEME_ARG_PREFIX}dark`,
      ]),
    ).toBe('dark');
    expect(
      parseInitialThemeArg([`${INITIAL_THEME_ARG_PREFIX}neon`]),
    ).toBeNull();
    expect(readInitialThemeFromArgv([`${INITIAL_THEME_ARG_PREFIX}dark`])).toBe(
      'dark',
    );
  });

  it('applies dataset.theme and colorScheme immediately when documentElement exists', () => {
    const root = createMockRoot();
    const { doc } = createMockDocument(root);
    const applied = bootstrapInitialTheme(
      [`${INITIAL_THEME_ARG_PREFIX}dark`],
      doc,
      undefined,
    );
    expect(applied).toBe('dark');
    expect(root.dataset.theme).toBe('dark');
    expect(root.style.colorScheme).toBe('dark');
  });

  it('applies theme via MutationObserver as soon as <html> is inserted and disconnects', () => {
    const { doc } = createMockDocument(null);
    let observerCallback: MutationCallback | null = null;
    const observe = vi.fn();
    const disconnect = vi.fn();
    class FakeObserver implements MutationObserverLike {
      constructor(callback: MutationCallback) {
        observerCallback = callback;
      }
      observe = observe;
      disconnect = disconnect;
    }

    const theme = bootstrapInitialTheme(
      [`${INITIAL_THEME_ARG_PREFIX}dark`],
      doc,
      FakeObserver,
    );
    expect(theme).toBe('dark');
    expect(observe).toHaveBeenCalledTimes(1);
    expect(disconnect).not.toHaveBeenCalled();

    const root = createMockRoot();
    doc.documentElement = root;
    expect(observerCallback).not.toBeNull();
    (observerCallback as unknown as () => void)();

    expect(root.dataset.theme).toBe('dark');
    expect(root.style.colorScheme).toBe('dark');
    expect(disconnect).toHaveBeenCalledTimes(1);
  });

  it('falls back to DOMContentLoaded when MutationObserver is unavailable', () => {
    const { doc, emit } = createMockDocument(null);
    const theme = bootstrapInitialTheme(
      [`${INITIAL_THEME_ARG_PREFIX}dark`],
      doc,
      undefined,
    );
    expect(theme).toBe('dark');
    const root = createMockRoot();
    doc.documentElement = root;
    emit('DOMContentLoaded');
    expect(root.dataset.theme).toBe('dark');
    expect(root.style.colorScheme).toBe('dark');
  });

  it('does not mutate document when initial theme arg is missing or invalid', () => {
    const root = createMockRoot();
    const { doc } = createMockDocument(root);
    expect(bootstrapInitialTheme(['electron'], doc, undefined)).toBeNull();
    expect(
      bootstrapInitialTheme([`${INITIAL_THEME_ARG_PREFIX}invalid`], doc),
    ).toBeNull();
    expect(root.dataset.theme).toBeUndefined();
    expect(root.style.colorScheme).toBe('');
    expect(
      applyResolvedThemeToDocument({ documentElement: null }, 'dark'),
    ).toBe(false);
  });

  it('bootstraps initial theme in preload/index.ts before exposing pioneerDesktop', async () => {
    const source = await readFile(preloadIndexPath, 'utf8');
    const bootstrapIndex = source.indexOf(
      'bootstrapInitialTheme(process.argv)',
    );
    const exposeIndex = source.indexOf(
      "contextBridge.exposeInMainWorld('pioneerDesktop', bridge)",
    );
    expect(bootstrapIndex).toBeGreaterThan(-1);
    expect(exposeIndex).toBeGreaterThan(bootstrapIndex);
  });
});

describe('renderer hydration theme preservation', () => {
  it('keeps the pre-bootstrapped theme while settings are loading and switches once loaded', () => {
    expect(resolveEffectiveTheme(null, 'dark', false)).toBe('dark');
    expect(resolveEffectiveTheme(null, 'light', true)).toBe('light');
    expect(resolveEffectiveTheme('dark', 'light', false)).toBe('dark');
    expect(resolveEffectiveTheme('light', 'dark', true)).toBe('light');
    expect(resolveEffectiveTheme('system', 'light', true)).toBe('dark');
    expect(resolveEffectiveTheme('system', 'dark', false)).toBe('light');
  });
});
