import {
  expect,
  test,
  type ElectronApplication,
  type Page,
} from '@playwright/test';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

import {
  captureFixtureHash,
  captureFixtureHashAfterClose,
} from './fixture-integrity';
import {
  closeDesktop,
  launchDesktop,
  libraryFixtureRoot,
  newSessionForProject,
  repositoryRoot,
} from './session-ui';

const VIEWPORT_WIDTH = 1440;
const VIEWPORT_HEIGHT = 900;
const DEFAULT_OUT_DIR = path.join(
  repositoryRoot,
  'tests',
  'e2e',
  'test-output',
  'visual',
  'candidates',
);

async function seedDarkTheme(userDataDir: string): Promise<void> {
  await mkdir(userDataDir, { recursive: true });
  await writeFile(
    path.join(userDataDir, 'pioneer-theme.json'),
    `${JSON.stringify({ theme: 'dark' })}\n`,
    'utf8',
  );
}

async function waitForFontsAndPaint(page: Page): Promise<void> {
  await page.evaluate(async () => {
    await document.fonts.ready;
    await new Promise<void>((resolve) => {
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          resolve();
        });
      });
    });
  });
}

async function blurActiveElement(page: Page): Promise<void> {
  await page.evaluate(() => {
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
  });
}

async function capturePng(
  page: Page,
  outDir: string,
  filename: string,
): Promise<string> {
  await waitForFontsAndPaint(page);
  const target = path.join(outDir, filename);
  await page.screenshot({ path: target, animations: 'disabled' });
  return target;
}

test('capture V22 + @pioneer/server dark-mode visual candidates (1440x900)', async ({}, testInfo) => {
  test.setTimeout(120_000);
  const beforeHash = await captureFixtureHash(libraryFixtureRoot);
  const userDataDir = testInfo.outputPath('user-data');
  const outDir = process.env.PIONEER_VISUAL_OUT_DIR
    ? path.resolve(process.env.PIONEER_VISUAL_OUT_DIR)
    : DEFAULT_OUT_DIR;
  await mkdir(outDir, { recursive: true });
  await seedDarkTheme(userDataDir);

  let application: ElectronApplication | null =
    await launchDesktop(userDataDir);
  try {
    const page = await application.firstWindow();
    await application.evaluate(
      ({ BrowserWindow }, size) => {
        BrowserWindow.getAllWindows()[0]?.setContentSize(
          size.width,
          size.height,
        );
      },
      { width: VIEWPORT_WIDTH, height: VIEWPORT_HEIGHT },
    );
    await page.emulateMedia({
      reducedMotion: 'reduce',
      colorScheme: 'dark',
    });

    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await expect(
      page.getByRole('button', { name: '打开项目 alpha-app', exact: true }),
    ).toBeVisible();
    await expect(
      page.getByRole('button', { name: '打开项目 beta-notes', exact: true }),
    ).toBeVisible();
    await waitForFontsAndPaint(page);

    // 1. Home book covers (alpha-app read-only + pinned, beta-notes, quick-launch, sidebar)
    const alphaPoster = page.locator('.project-poster', {
      hasText: 'alpha-app',
    });
    await alphaPoster
      .getByRole('button', { name: '打开项目 alpha-app', exact: true })
      .click();
    await page.getByRole('button', { name: '设为只读', exact: true }).click();
    await alphaPoster
      .getByRole('button', { name: '置顶 alpha-app', exact: true })
      .click();
    await expect(alphaPoster.locator('.v22-cover__lock')).toBeVisible();
    await expect(
      alphaPoster.getByRole('button', { name: '取消置顶 alpha-app' }),
    ).toHaveAttribute('aria-pressed', 'true');
    await blurActiveElement(page);
    await page.mouse.move(0, 0);
    await capturePng(page, outDir, 'v22-dark-home-1440.png');

    // 2. Thread workbench with Hazel companion, floating Composer, runtime-mode dropdown open (writable beta-notes)
    await newSessionForProject(page, 'beta-notes', 'dark-thread-review');
    await expect(page.locator('.workbench-identity')).toContainText(
      'dark-thread-review',
    );
    await expect(page.locator('.hazel-companion')).toBeVisible();
    const modeTrigger = page.getByTitle('切换运行权限模式', { exact: true });
    await expect(modeTrigger).toBeEnabled();
    await modeTrigger.click();
    await expect(
      page.getByRole('menu', { name: '选择运行权限模式', exact: true }),
    ).toBeVisible();
    await capturePng(page, outDir, 'v22-dark-thread-1440.png');
    await page.keyboard.press('Escape');
    await expect(
      page.getByRole('menu', { name: '选择运行权限模式', exact: true }),
    ).toHaveCount(0);

    // 3. Thread workbench with Right Inspector 预览 (README.md) + Bottom real ConPTY Terminal (Ctrl+J)
    await newSessionForProject(page, 'alpha-app', 'dark-inspector-pty');
    const composer = page.getByRole('textbox', {
      name: '给 Agent 的消息',
      exact: true,
    });
    await composer.fill('/文件');
    await composer.press('Enter');
    const outputsPanel = page.locator('.dock-panel[data-panel-id="outputs"]');
    await expect(outputsPanel).toBeVisible();
    await expect(
      outputsPanel.getByRole('button', { name: /README\.md/ }),
    ).toBeVisible();
    await outputsPanel.getByRole('button', { name: /README\.md/ }).click();
    await expect(outputsPanel.locator('.change-review__lines')).toContainText(
      'alpha',
    );

    await page.keyboard.press('Control+j');
    const terminal = page.getByRole('region', {
      name: '工作区终端',
      exact: true,
    });
    await expect(terminal).toBeVisible();
    await expect(terminal).toContainText('PTY 运行中', { timeout: 15_000 });
    const terminalInput = terminal.getByRole('textbox', {
      name: '终端命令',
      exact: true,
    });
    await expect(terminalInput).toBeFocused();
    await terminalInput.fill('echo PIONEER_DARK_OK');
    await terminalInput.press('Enter');
    await expect(terminal.locator('.v22-terminal__log')).toContainText(
      'PIONEER_DARK_OK',
      { timeout: 15_000 },
    );
    await capturePng(page, outDir, 'v22-dark-inspector-terminal-1440.png');

    // Close terminal cleanly before switching views.
    await terminalInput.press('Escape');
    await expect(terminal).toHaveCount(0);

    // 4. Settings -> 外观与动效 showing 深色 selected + 4-state PermissionCard design preview
    await page.getByRole('tab', { name: '设置', exact: true }).click();
    await expect(
      page
        .getByRole('radiogroup', { name: '外观主题', exact: true })
        .getByRole('radio', { name: '深色', exact: true }),
    ).toBeChecked();
    await expect(page.locator('.permission-card')).toHaveCount(4);
    await blurActiveElement(page);
    await page.locator('.workspace-panel').evaluate((el) => {
      el.scrollTop = 0;
    });
    await capturePng(page, outDir, 'v22-dark-settings-permissions-1440.png');

    // Also capture a scrolled view of the 4-state PermissionCard grid when it overflows 900px,
    // or verify in our inspection script whether all 4 cards are visible above the fold.
    const settingsMetrics = await page.evaluate(() => {
      const panel = document.querySelector<HTMLElement>('.workspace-panel');
      const grid = document.querySelector<HTMLElement>(
        '.settings-permission-preview',
      );
      const rect = grid?.getBoundingClientRect();
      return {
        panelClientHeight: panel?.clientHeight ?? 0,
        panelScrollHeight: panel?.scrollHeight ?? 0,
        previewTop: rect?.top ?? 0,
        previewBottom: rect?.bottom ?? 0,
        viewportHeight: window.innerHeight,
      };
    });
    if (settingsMetrics.previewBottom > settingsMetrics.viewportHeight) {
      await page
        .locator('.settings-permission-preview')
        .scrollIntoViewIfNeeded();
      await capturePng(
        page,
        outDir,
        'v22-dark-settings-permission-cards-1440.png',
      );
    }

    // 5. Settings -> 连接与驱动 showing live 已连接, probed drivers, and minted pairing token
    await page.locator('.workspace-panel').evaluate((el) => {
      el.scrollTop = 0;
    });
    await page.getByRole('tab', { name: '连接与驱动', exact: true }).click();
    await expect(page.locator('.settings-badge--ok')).toHaveText('已连接');
    await expect(page.locator('#settings-panel-connection')).toContainText(
      '已探测驱动',
    );
    await page.getByRole('button', { name: '生成配对码', exact: true }).click();
    await expect(page.locator('.settings-callout')).toContainText('配对令牌：');
    await blurActiveElement(page);
    await page.locator('.workspace-panel').evaluate((el) => {
      el.scrollTop = 0;
    });
    await capturePng(page, outDir, 'v22-dark-settings-connection-1440.png');

    // 6. Command Palette (Ctrl+K) open over dark thread
    await page
      .getByRole('tab', { name: 'dark-thread-review', exact: true })
      .click();
    await expect(page.locator('.hazel-companion')).toBeVisible();
    await page.keyboard.press('Control+k');
    const paletteDialog = page.getByRole('dialog', {
      name: '命令面板',
      exact: true,
    });
    await expect(paletteDialog).toBeVisible();
    await capturePng(page, outDir, 'v22-dark-palette-1440.png');
    await page.keyboard.press('Escape');
    await expect(paletteDialog).toHaveCount(0);
  } finally {
    await closeDesktop(application);
    expect(await captureFixtureHashAfterClose(libraryFixtureRoot)).toBe(
      beforeHash,
    );
  }
});
