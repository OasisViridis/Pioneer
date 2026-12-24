import {
  _electron as electron,
  expect,
  test,
  type ElectronApplication,
  type Page,
} from '@playwright/test';
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';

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

interface TestInfoLike {
  outputPath(path: string): string;
}

function launch(userDataDir: string): Promise<ElectronApplication> {
  return electron.launch({
    executablePath: electronExecutablePath,
    args: [desktopDir],
    env: {
      ...process.env,
      PIONEER_E2E: '1',
      PIONEER_E2E_ROOT: fixtureRoot,
      PIONEER_E2E_USER_DATA: userDataDir,
    },
  });
}

async function createUserDataDir(testInfo: TestInfoLike): Promise<string> {
  const userDataDir = testInfo.outputPath('user-data');
  await mkdir(userDataDir, { recursive: true });
  return userDataDir;
}

async function openSettings(page: Page): Promise<void> {
  await page.getByRole('tab', { name: '设置', exact: true }).click();
  await expect(
    page.getByRole('heading', { name: '设置', exact: true }),
  ).toBeVisible();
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

test('persists real preferences across an Electron restart', async ({}, testInfo) => {
  const userDataDir = await createUserDataDir(testInfo);
  let application: ElectronApplication | null = await launch(userDataDir);

  try {
    const page = await application.firstWindow();
    await page
      .getByRole('button', { name: '打开项目 alpha-app', exact: true })
      .click();
    await page.getByRole('button', { name: '新建会话', exact: true }).click();
    await expect(
      page.getByRole('tab', { name: '新会话', exact: true }),
    ).toBeVisible();
    await openSettings(page);

    await page.getByRole('radio', { name: '减少', exact: true }).check();
    await page.getByRole('radio', { name: 'Enter', exact: true }).check();
    await expect(page.locator('.settings-save-status')).toHaveText('已保存');

    await page.getByRole('tab', { name: '会话与布局', exact: true }).click();
    const restoreTabs = page.getByRole('switch', {
      name: '启动时恢复标签',
      exact: true,
    });
    await restoreTabs.click();
    await expect(restoreTabs).toHaveAttribute('aria-checked', 'false');
    await expect(page.locator('.settings-save-status')).toHaveText('已保存');

    const record = JSON.parse(
      await readFile(path.join(userDataDir, settingsFileName), 'utf8'),
    ) as { preferences: Record<string, unknown> };
    expect(record.preferences).toMatchObject({
      motion: 'reduce',
      sendShortcut: 'enter',
      companionVisible: false,
      restoreTabs: false,
    });

    await application.close();
    application = await launch(userDataDir);
    const restarted = await application.firstWindow();
    await expect(
      restarted.getByRole('tab', { name: '主页', exact: true }),
    ).toHaveAttribute('aria-selected', 'true');
    await expect(
      restarted.getByRole('tab', { name: '新会话', exact: true }),
    ).toHaveCount(0);
    await expect(
      restarted
        .getByRole('complementary', { name: '最近' })
        .getByRole('button', {
          name: '打开会话 新会话',
          exact: true,
        }),
    ).toBeVisible();
    await openSettings(restarted);

    await expect(
      restarted.getByRole('radio', { name: '减少', exact: true }),
    ).toBeChecked();
    await expect(
      restarted.getByRole('radio', { name: 'Enter', exact: true }),
    ).toBeChecked();
    await restarted
      .getByRole('tab', { name: '会话与布局', exact: true })
      .click();
    await expect(
      restarted.getByRole('switch', {
        name: '启动时恢复标签',
        exact: true,
      }),
    ).toHaveAttribute('aria-checked', 'false');
  } finally {
    await closeApplication(application);
  }
});

test('backs up a corrupt record, reports it, and resets with confirmation', async ({}, testInfo) => {
  const userDataDir = await createUserDataDir(testInfo);
  const corruptContents = '{ deliberately invalid pioneer settings';
  await writeFile(
    path.join(userDataDir, settingsFileName),
    corruptContents,
    'utf8',
  );
  let application: ElectronApplication | null = await launch(userDataDir);

  try {
    const page = await application.firstWindow();
    await openSettings(page);

    const warning = page
      .getByRole('alert')
      .filter({ hasText: '设置文件需要恢复' });
    await expect(warning).toBeVisible();
    await expect(warning).toContainText('pioneer-settings.json.corrupt-');

    const corruptBackups = (await readdir(userDataDir)).filter((name) =>
      name.startsWith(`${settingsFileName}.corrupt-`),
    );
    const corruptBackup = corruptBackups[0];
    if (corruptBackup === undefined)
      throw new Error('Expected a timestamped corrupt settings backup');
    await expect(
      readFile(path.join(userDataDir, corruptBackup), 'utf8'),
    ).resolves.toBe(corruptContents);

    await page.getByRole('radio', { name: '减少', exact: true }).check();
    await expect(page.locator('.settings-save-status')).toHaveText('已保存');

    await page.getByRole('tab', { name: '本地数据', exact: true }).click();
    await expect(page.getByText(userDataDir, { exact: true })).toBeVisible();
    const resetTrigger = page.getByRole('button', {
      name: '重置本地偏好…',
      exact: true,
    });
    const dialog = page.getByRole('alertdialog', {
      name: '确认重置本地偏好？',
      exact: true,
    });
    // Cancelling or pressing Escape restores focus to the trigger button.
    await resetTrigger.click();
    await expect(dialog).toBeVisible();
    await dialog.getByRole('button', { name: '取消', exact: true }).click();
    await expect(dialog).toHaveCount(0);
    await expect(resetTrigger).toBeFocused();

    await resetTrigger.click();
    await expect(dialog).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await expect(resetTrigger).toBeFocused();

    await resetTrigger.click();
    await expect(dialog).toBeVisible();
    await dialog
      .getByRole('button', { name: '备份并重置', exact: true })
      .click();
    const resetResult = page.locator('.settings-reset__result');
    await expect(resetResult).toContainText('已备份并重置。');
    await expect(resetResult).toBeFocused();

    const resetBackups = (await readdir(userDataDir)).filter((name) =>
      name.startsWith(`${settingsFileName}.backup-`),
    );
    expect(resetBackups.length).toBeGreaterThan(0);
    const reset = JSON.parse(
      await readFile(path.join(userDataDir, settingsFileName), 'utf8'),
    ) as { preferences: Record<string, unknown> };
    expect(reset.preferences).toMatchObject({
      motion: 'system',
      sendShortcut: 'ctrl-enter',
      companionVisible: false,
      restoreTabs: true,
    });
    await page.getByRole('tab', { name: '外观与动效', exact: true }).click();
    await expect(
      page
        .getByRole('radiogroup', { name: '动效', exact: true })
        .getByRole('radio', { name: '跟随系统', exact: true }),
    ).toBeChecked();
  } finally {
    await closeApplication(application);
  }
});

test('switches V22 dark mode via Settings and Command Palette, persists across restart, and resets to light', async ({}, testInfo) => {
  const userDataDir = await createUserDataDir(testInfo);
  let application: ElectronApplication | null = await launch(userDataDir);

  try {
    const page = await application.firstWindow();
    const html = page.locator('html');
    await expect(html).toHaveAttribute('data-theme', 'light');

    await openSettings(page);
    const themeGroup = page.getByRole('radiogroup', {
      name: '外观主题',
      exact: true,
    });
    await expect(themeGroup).not.toHaveAttribute('aria-label');
    const themeLegendId = await themeGroup.getAttribute('aria-labelledby');
    expect(themeLegendId).toBeTruthy();
    await expect(
      themeGroup.locator(`legend#${themeLegendId ?? ''}`),
    ).toHaveText('外观主题');
    await expect(
      themeGroup.getByRole('radio', { name: '浅色', exact: true }),
    ).toBeChecked();
    await themeGroup.getByRole('radio', { name: '深色', exact: true }).check();
    await expect(html).toHaveAttribute('data-theme', 'dark');
    await expect
      .poll(() =>
        page.evaluate(
          () => getComputedStyle(document.documentElement).backgroundColor,
        ),
      )
      .toBe('rgb(21, 26, 35)');
    await expect(page.locator('.settings-save-status')).toHaveText('已保存');

    const savedDark = JSON.parse(
      await readFile(path.join(userDataDir, settingsFileName), 'utf8'),
    ) as { preferences: Record<string, unknown> };
    expect(savedDark.preferences.theme).toBe('dark');

    await application.close();
    application = await launch(userDataDir);
    const restarted = await application.firstWindow();
    await expect(restarted.locator('html')).toHaveAttribute(
      'data-theme',
      'dark',
    );
    await expect
      .poll(() =>
        restarted.evaluate(
          () => getComputedStyle(document.documentElement).backgroundColor,
        ),
      )
      .toBe('rgb(21, 26, 35)');

    await restarted.keyboard.press('Control+k');
    const palette = restarted.getByRole('dialog', {
      name: '命令面板',
      exact: true,
    });
    await expect(palette).toBeVisible();
    await palette
      .getByRole('combobox', { name: '搜索命令或线程', exact: true })
      .fill('浅色模式');
    await palette.getByRole('option', { name: /切换为浅色模式/ }).click();
    await expect(restarted.locator('html')).toHaveAttribute(
      'data-theme',
      'light',
    );
    await expect
      .poll(async () => {
        const stored = JSON.parse(
          await readFile(path.join(userDataDir, settingsFileName), 'utf8'),
        ) as { preferences?: { theme?: unknown } };
        return stored.preferences?.theme;
      })
      .toBe('light');

    await openSettings(restarted);
    const restartedThemeGroup = restarted.getByRole('radiogroup', {
      name: '外观主题',
      exact: true,
    });
    await expect(
      restartedThemeGroup.getByRole('radio', { name: '浅色', exact: true }),
    ).toBeChecked();

    await restarted.emulateMedia({ colorScheme: 'dark' });
    await restartedThemeGroup
      .getByRole('radio', { name: '跟随系统', exact: true })
      .check();
    await expect(restarted.locator('html')).toHaveAttribute(
      'data-theme',
      'dark',
    );
    await restarted.emulateMedia({ colorScheme: 'light' });
    await expect(restarted.locator('html')).toHaveAttribute(
      'data-theme',
      'light',
    );
    await restarted.emulateMedia({ colorScheme: null });

    await restartedThemeGroup
      .getByRole('radio', { name: '深色', exact: true })
      .check();
    await expect(restarted.locator('html')).toHaveAttribute(
      'data-theme',
      'dark',
    );
    await expect(restarted.locator('.settings-save-status')).toHaveText(
      '已保存',
    );

    await restarted.getByRole('tab', { name: '本地数据', exact: true }).click();
    await restarted
      .getByRole('button', { name: '重置本地偏好…', exact: true })
      .click();
    await restarted
      .getByRole('alertdialog', { name: '确认重置本地偏好？', exact: true })
      .getByRole('button', { name: '备份并重置', exact: true })
      .click();
    await expect(restarted.locator('.settings-reset__result')).toContainText(
      '已备份并重置。',
    );
    await expect(restarted.locator('html')).toHaveAttribute(
      'data-theme',
      'light',
    );
    const reset = JSON.parse(
      await readFile(path.join(userDataDir, settingsFileName), 'utf8'),
    ) as { preferences: Record<string, unknown> };
    expect(reset.preferences.theme).toBe('light');
  } finally {
    await closeApplication(application);
  }
});
