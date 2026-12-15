import { cp, mkdir, readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import {
  _electron as electron,
  expect,
  test,
  type ElectronApplication,
} from '@playwright/test';
import {
  captureFixtureHash,
  captureFixtureHashAfterClose,
} from './fixture-integrity';
import { newSessionForProject } from './session-ui';

const repositoryRoot = process.cwd();
const desktopDir = path.join(repositoryRoot, 'apps', 'desktop');
const fixtureRoot = path.join(
  repositoryRoot,
  'tests',
  'fixtures',
  'workspaces',
  'library',
);
const electronExecutablePath = createRequire(
  path.join(desktopDir, 'package.json'),
)('electron') as string;

function launchApp(
  workspace: string,
  userDataDir: string,
  scriptPath?: string,
): Promise<ElectronApplication> {
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    PIONEER_E2E: '1',
    PIONEER_E2E_ROOT: workspace,
    PIONEER_E2E_USER_DATA: userDataDir,
    ...(scriptPath
      ? {
          PIONEER_E2E_RUN_ADAPTER: 'controlled',
          PIONEER_E2E_RUN_SCRIPT: scriptPath,
        }
      : {}),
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

test('V22 inspector Ctrl+I, maximize, split Diff and 1024x768 two-column layout work with real edits', async ({}, info) => {
  const beforeHash = await captureFixtureHash(fixtureRoot);
  const workspace = info.outputPath('workspace');
  const userDataDir = info.outputPath('user-data');
  await mkdir(userDataDir, { recursive: true });
  await cp(fixtureRoot, workspace, { recursive: true });
  const target = path.join(workspace, 'alpha-app', 'README.md');
  const original = await readFile(target, 'utf8');
  const scriptPath = info.outputPath('script.json');
  await writeFile(
    scriptPath,
    JSON.stringify({
      steps: [
        {
          action: 'tool',
          request: { tool: 'read_file', arguments: { path: 'README.md' } },
        },
        {
          action: 'tool',
          request: {
            tool: 'edit_file',
            arguments: {
              path: 'README.md',
              oldText: 'An alpha application fixture.',
              newText: 'A V22 inspector verified fixture.',
            },
          },
        },
        { action: 'text', text: '已完成修改。' },
        { action: 'complete' },
      ],
    }),
    'utf8',
  );

  const app = await launchApp(workspace, userDataDir, scriptPath);
  try {
    const page = await app.firstWindow();
    await app.evaluate(({ BrowserWindow }) => {
      BrowserWindow.getAllWindows()[0]?.setContentSize(1024, 768);
    });
    await newSessionForProject(page, 'alpha-app', 'inspector-v22');

    // Run a real controlled write so Diff has real patch content.
    await page.locator('details.run-log summary').click();
    await page
      .getByRole('textbox', { name: '运行任务' })
      .fill('更新 README 描述。');
    await page
      .getByRole('combobox', { name: '文件权限' })
      .selectOption('workspace_write');
    await page.getByRole('radio', { name: /README.md/ }).check();
    await page.getByRole('button', { name: '启动运行', exact: true }).click();
    await expect(page.locator('.run-status')).toContainText('已完成');

    // Ctrl+I opens the inspector at 1024x768 in a two-column dock layout.
    await page.keyboard.press('Control+i');
    const diffPanel = page.locator('.dock-panel[data-panel-id="diff"]');
    await expect(diffPanel).toBeVisible();
    await expect(
      page.locator('.dock-panel[data-panel-id="conversation"]'),
    ).toBeVisible();

    // Switch Diff between inline and split modes.
    const splitRadio = diffPanel.getByRole('radio', {
      name: '并排',
      exact: true,
    });
    await splitRadio.click();
    await expect(splitRadio).toHaveAttribute('aria-checked', 'true');
    await expect(diffPanel.locator('.v22-diff-split')).toBeVisible();
    const inlineRadio = diffPanel.getByRole('radio', {
      name: '行内',
      exact: true,
    });
    await inlineRadio.click();
    await expect(inlineRadio).toHaveAttribute('aria-checked', 'true');

    // Maximize and restore via the V22 inspector bar.
    await page
      .getByRole('button', { name: '最大化检查器', exact: true })
      .click();
    await expect(
      page.locator('.dock-panel[data-panel-id="conversation"]'),
    ).toHaveCount(0);
    await expect(diffPanel).toBeVisible();
    await page.getByRole('button', { name: '还原检查器', exact: true }).click();
    await expect(
      page.locator('.dock-panel[data-panel-id="conversation"]'),
    ).toBeVisible();

    // Add a panel via the V22 inspector + menu, then collapse/expand via Ctrl+I.
    await page
      .getByRole('button', { name: '添加检查器面板', exact: true })
      .click();
    await page
      .getByRole('menuitemcheckbox', { name: '运行日志', exact: true })
      .click();
    await expect(
      page.locator('.dock-panel[data-panel-id="runlog"]'),
    ).toBeVisible();

    await page.keyboard.press('Control+i');
    await expect(diffPanel).toHaveCount(0);
    await page.keyboard.press('Control+i');
    await expect(diffPanel).toBeVisible();
  } finally {
    await app.close();
    expect(await captureFixtureHashAfterClose(fixtureRoot)).toBe(beforeHash);
    await writeFile(target, original, 'utf8');
    expect(await captureFixtureHash(workspace)).toBe(beforeHash);
  }
});

test('V22 global overlays: Command Palette Ctrl+K, Inbox Popover, Alt+, Settings & Toasts', async ({}, info) => {
  const beforeHash = await captureFixtureHash(fixtureRoot);
  const userDataDir = info.outputPath('user-data');
  await mkdir(userDataDir, { recursive: true });
  const scriptPath = info.outputPath('fail-script.json');
  await writeFile(
    scriptPath,
    JSON.stringify({ steps: [{ action: 'fail', code: 'MODEL_FAILED' }] }),
    'utf8',
  );

  const app = await launchApp(fixtureRoot, userDataDir, scriptPath);
  try {
    const page = await app.firstWindow();
    await app.evaluate(({ BrowserWindow }) => {
      BrowserWindow.getAllWindows()[0]?.setContentSize(1280, 840);
    });

    // Create a session and trigger a failed run so Inbox receives a real attention item.
    await newSessionForProject(page, 'alpha-app', 'inbox-attention');
    await page.locator('details.run-log summary').click();
    await page.getByRole('textbox', { name: '运行任务' }).fill('测试失败通知');
    await page.getByRole('button', { name: '启动运行', exact: true }).click();
    await expect(page.locator('.run-status')).toContainText('模型调用失败', {
      timeout: 15_000,
    });

    // Inbox popover shows the failed session, supports snooze -> wake -> toast.
    const inboxTrigger = page.getByRole('button', {
      name: '收件箱',
      exact: true,
    });
    await expect(inboxTrigger.locator('.v22-inbox-badge')).toHaveText('1');
    await inboxTrigger.click();
    const inboxDialog = page.getByRole('dialog', {
      name: '收件箱',
      exact: true,
    });
    await expect(inboxDialog).toBeVisible();
    await expect(inboxDialog).toContainText('inbox-attention');
    await inboxDialog
      .getByRole('button', { name: '暂缓 inbox-attention', exact: true })
      .click();
    await expect(page.getByRole('region', { name: '通知' })).toContainText(
      '已暂缓 inbox-attention',
    );
    await inboxDialog
      .getByRole('button', { name: '现在唤醒 inbox-attention', exact: true })
      .click();
    await page.keyboard.press('Escape');
    await expect(inboxDialog).toHaveCount(0);
    await expect(inboxTrigger).toBeFocused();

    // Ctrl+K opens Command Palette, filters workspace action, executes it with Enter.
    const paletteBtn = page.getByRole('button', {
      name: '命令面板',
      exact: true,
    });
    await paletteBtn.focus();
    await page.keyboard.press('Control+k');
    const paletteDialog = page.getByRole('dialog', {
      name: '命令面板',
      exact: true,
    });
    await expect(paletteDialog).toBeVisible();
    const searchInput = paletteDialog.getByRole('textbox', {
      name: '搜索命令或线程',
      exact: true,
    });
    await expect(searchInput).toBeFocused();
    await searchInput.fill('beta-notes 新建');
    await expect(
      paletteDialog.getByRole('option', { name: /在 beta-notes 新建线程/ }),
    ).toBeVisible();
    await searchInput.press('Enter');
    await expect(paletteDialog).toHaveCount(0);
    await expect(page.getByRole('region', { name: '通知' })).toContainText(
      '已在 beta-notes 新建线程',
    );

    // Alt+, opens Settings and displays the V22 shortcut reference table.
    await page.keyboard.press('Alt+,');
    await expect(
      page.getByRole('heading', { name: '设置', exact: true }),
    ).toBeVisible();
    await expect(
      page.getByRole('heading', { name: '快捷键速览', exact: true }),
    ).toBeVisible();
    await expect(page.locator('.settings-shortcuts')).toContainText('Ctrl + K');
    await expect(page.locator('.settings-shortcuts')).toContainText('Ctrl + I');
  } finally {
    await app.close();
    expect(await captureFixtureHashAfterClose(fixtureRoot)).toBe(beforeHash);
  }
});
