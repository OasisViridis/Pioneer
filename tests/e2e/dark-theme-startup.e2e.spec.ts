import {
  _electron as electron,
  expect,
  test,
  type ElectronApplication,
} from '@playwright/test';
import { mkdir, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';

import {
  DEFAULT_SETTINGS_PREFERENCES,
  type ThemePreference,
} from '../../apps/desktop/src/shared/contracts/settings';
import {
  captureFixtureHash,
  captureFixtureHashAfterClose,
} from './fixture-integrity';

const repositoryRoot = process.cwd();
const desktopDir = path.join(repositoryRoot, 'apps', 'desktop');
const fixtureRoot = path.join(
  repositoryRoot,
  'tests',
  'fixtures',
  'workspaces',
  'library',
);
const settingsFileName = 'pioneer-settings.json';
const electronExecutablePath = createRequire(
  path.join(desktopDir, 'package.json'),
)('electron') as string;

const DARK_BG_HEX = '#151a23';
const LIGHT_BG_HEX = '#f6f5f1';
const DARK_BG_RGB = 'rgb(21, 26, 35)';
const LIGHT_BG_RGB = 'rgb(246, 245, 241)';

interface ThemeProbeRecord {
  initialTheme: string | null;
  initialColorScheme: string | null;
  domContentLoadedTheme: string | null;
  domContentLoadedColorScheme: string | null;
  observedThemes: (string | null)[];
  frameBackgrounds: string[];
}

function launch(userDataDir: string): Promise<ElectronApplication> {
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    PIONEER_E2E: '1',
    PIONEER_E2E_ROOT: fixtureRoot,
    PIONEER_E2E_USER_DATA: userDataDir,
  };
  delete env.ELECTRON_RUN_AS_NODE;
  return electron.launch({
    executablePath: electronExecutablePath,
    args: [desktopDir],
    env: Object.fromEntries(
      Object.entries(env).filter(
        (entry): entry is [string, string] => entry[1] !== undefined,
      ),
    ),
  });
}

async function seedThemeSettings(
  userDataDir: string,
  theme: ThemePreference,
): Promise<void> {
  await mkdir(userDataDir, { recursive: true });
  await writeFile(
    path.join(userDataDir, settingsFileName),
    JSON.stringify({
      rootPath: fixtureRoot,
      preferences: {
        ...DEFAULT_SETTINGS_PREFERENCES,
        theme,
      },
    }),
    'utf8',
  );
}

async function closeApplication(
  application: ElectronApplication | null,
): Promise<void> {
  if (application === null) return;
  try {
    await application.close();
  } catch {
    application.process().kill();
  }
}

test('cold start with saved dark theme sets dark native background and dark DOM before first paint with zero light flash', async ({}, testInfo) => {
  const beforeHash = await captureFixtureHash(fixtureRoot);
  const userDataDir = testInfo.outputPath('user-data');
  await seedThemeSettings(userDataDir, 'dark');

  let application: ElectronApplication | null = await launch(userDataDir);
  try {
    const page = await application.firstWindow();

    // 1. Native BrowserWindow background color must be dark immediately on cold start.
    const nativeBackground = await application.evaluate(({ BrowserWindow }) =>
      BrowserWindow.getAllWindows()[0]?.getBackgroundColor().toLowerCase(),
    );
    expect(nativeBackground).toBe(DARK_BG_HEX);

    // 2. First window DOM must already be dark with matching colorScheme and computed canvas.
    const coldStartState = await page.evaluate(() => ({
      theme: document.documentElement.dataset.theme ?? null,
      colorScheme: document.documentElement.style.colorScheme,
      backgroundColor: getComputedStyle(document.documentElement)
        .backgroundColor,
    }));
    expect(coldStartState).toEqual({
      theme: 'dark',
      colorScheme: 'dark',
      backgroundColor: DARK_BG_RGB,
    });

    // 3. Install a pre-script document_start probe to prove zero light flash across
    // HTML parse -> preload bootstrap -> stylesheet injection -> React mount -> async loadSettings().
    await page.addInitScript(() => {
      const record: ThemeProbeRecord = {
        initialTheme: null,
        initialColorScheme: null,
        domContentLoadedTheme: null,
        domContentLoadedColorScheme: null,
        observedThemes: [],
        frameBackgrounds: [],
      };
      (
        window as unknown as { __pioneerThemeProbe?: ThemeProbeRecord }
      ).__pioneerThemeProbe = record;

      let attrObserverAttached = false;
      const getRoot = (): HTMLElement | null => document.documentElement;
      const attachRootObserver = (): void => {
        const root = getRoot();
        if (root === null || attrObserverAttached) return;
        attrObserverAttached = true;
        const currentTheme = root.dataset.theme ?? null;
        record.initialTheme = currentTheme;
        record.initialColorScheme = root.style.colorScheme || null;
        record.observedThemes.push(currentTheme);

        const attrObserver = new MutationObserver(() => {
          record.observedThemes.push(root.dataset.theme ?? null);
        });
        attrObserver.observe(root, {
          attributes: true,
          attributeFilter: ['data-theme'],
        });
      };

      if (getRoot() !== null) {
        attachRootObserver();
      } else {
        const docObserver = new MutationObserver(() => {
          if (getRoot() !== null) {
            attachRootObserver();
            docObserver.disconnect();
          }
        });
        docObserver.observe(document, { childList: true });
      }

      document.addEventListener(
        'DOMContentLoaded',
        () => {
          attachRootObserver();
          record.domContentLoadedTheme =
            document.documentElement.dataset.theme ?? null;
          record.domContentLoadedColorScheme =
            document.documentElement.style.colorScheme || null;
        },
        { once: true },
      );

      let samples = 0;
      const sampleFrame = (): void => {
        const root = getRoot();
        if (root !== null) {
          record.frameBackgrounds.push(getComputedStyle(root).backgroundColor);
        }
        samples += 1;
        if (samples < 6) {
          requestAnimationFrame(sampleFrame);
        }
      };
      requestAnimationFrame(sampleFrame);
    });

    await page.reload({ waitUntil: 'load' });
    await expect(
      page.getByRole('button', { name: '打开项目 alpha-app', exact: true }),
    ).toBeVisible();

    // Confirm settings finished hydrating asynchronously to 'dark'.
    await page.getByRole('tab', { name: '设置', exact: true }).click();
    await expect(
      page
        .getByRole('radiogroup', { name: '外观主题', exact: true })
        .getByRole('radio', { name: '深色', exact: true }),
    ).toBeChecked();

    await expect
      .poll(() =>
        page.evaluate(
          () =>
            (
              window as unknown as {
                __pioneerThemeProbe?: ThemeProbeRecord;
              }
            ).__pioneerThemeProbe?.frameBackgrounds.length ?? 0,
        ),
      )
      .toBeGreaterThanOrEqual(3);

    const probe = await page.evaluate(
      () =>
        (
          window as unknown as {
            __pioneerThemeProbe?: ThemeProbeRecord;
          }
        ).__pioneerThemeProbe ?? null,
    );
    expect(probe).not.toBeNull();
    expect(probe?.initialTheme).toBe('dark');
    expect(probe?.initialColorScheme).toBe('dark');
    expect(probe?.domContentLoadedTheme).toBe('dark');
    expect(probe?.domContentLoadedColorScheme).toBe('dark');
    expect(probe?.observedThemes.length).toBeGreaterThan(0);
    expect(probe?.observedThemes).not.toContain('light');
    expect(probe?.observedThemes).not.toContain(null);
    for (const bg of probe?.frameBackgrounds ?? []) {
      expect(bg).toBe(DARK_BG_RGB);
    }
  } finally {
    await closeApplication(application);
    expect(await captureFixtureHashAfterClose(fixtureRoot)).toBe(beforeHash);
  }
});

test('cold start with saved light theme keeps light native background and light DOM untouched', async ({}, testInfo) => {
  const beforeHash = await captureFixtureHash(fixtureRoot);
  const userDataDir = testInfo.outputPath('user-data');
  await seedThemeSettings(userDataDir, 'light');

  let application: ElectronApplication | null = await launch(userDataDir);
  try {
    const page = await application.firstWindow();
    const nativeBackground = await application.evaluate(({ BrowserWindow }) =>
      BrowserWindow.getAllWindows()[0]?.getBackgroundColor().toLowerCase(),
    );
    expect(nativeBackground).toBe(LIGHT_BG_HEX);

    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
    await expect
      .poll(() =>
        page.evaluate(() => ({
          colorScheme: document.documentElement.style.colorScheme,
          backgroundColor: getComputedStyle(document.documentElement)
            .backgroundColor,
        })),
      )
      .toEqual({
        colorScheme: 'light',
        backgroundColor: LIGHT_BG_RGB,
      });
  } finally {
    await closeApplication(application);
    expect(await captureFixtureHashAfterClose(fixtureRoot)).toBe(beforeHash);
  }
});

test('cold start with saved system theme honors nativeTheme and tracks live OS color-scheme changes', async ({}, testInfo) => {
  const beforeHash = await captureFixtureHash(fixtureRoot);
  const userDataDir = testInfo.outputPath('user-data');
  await seedThemeSettings(userDataDir, 'system');

  let application: ElectronApplication | null = await launch(userDataDir);
  try {
    const page = await application.firstWindow();
    const nativeFacts = await application.evaluate(
      ({ BrowserWindow, nativeTheme }) => ({
        shouldUseDarkColors: nativeTheme.shouldUseDarkColors,
        backgroundColor: BrowserWindow.getAllWindows()[0]
          ?.getBackgroundColor()
          .toLowerCase(),
      }),
    );
    const expectedInitialTheme = nativeFacts.shouldUseDarkColors
      ? 'dark'
      : 'light';
    expect(nativeFacts.backgroundColor).toBe(
      expectedInitialTheme === 'dark' ? DARK_BG_HEX : LIGHT_BG_HEX,
    );
    await expect(page.locator('html')).toHaveAttribute(
      'data-theme',
      expectedInitialTheme,
    );

    // Wait for settings hydration, then verify live OS color-scheme tracking works both ways.
    await page.getByRole('tab', { name: '设置', exact: true }).click();
    await expect(
      page
        .getByRole('radiogroup', { name: '外观主题', exact: true })
        .getByRole('radio', { name: '跟随系统', exact: true }),
    ).toBeChecked();

    await page.emulateMedia({ colorScheme: 'dark' });
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await expect
      .poll(() =>
        page.evaluate(() => ({
          colorScheme: document.documentElement.style.colorScheme,
          backgroundColor: getComputedStyle(document.documentElement)
            .backgroundColor,
        })),
      )
      .toEqual({
        colorScheme: 'dark',
        backgroundColor: DARK_BG_RGB,
      });

    await page.emulateMedia({ colorScheme: 'light' });
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
    await expect
      .poll(() =>
        page.evaluate(() => ({
          colorScheme: document.documentElement.style.colorScheme,
          backgroundColor: getComputedStyle(document.documentElement)
            .backgroundColor,
        })),
      )
      .toEqual({
        colorScheme: 'light',
        backgroundColor: LIGHT_BG_RGB,
      });

    await page.emulateMedia({ colorScheme: null });
  } finally {
    await closeApplication(application);
    expect(await captureFixtureHashAfterClose(fixtureRoot)).toBe(beforeHash);
  }
});
