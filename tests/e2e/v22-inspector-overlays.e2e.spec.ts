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
import {
  newSessionForProject,
  startReadOnlyRun,
  startWorkspaceWriteRun,
} from './session-ui';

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
    await startWorkspaceWriteRun(page, '更新 README 描述。', /README\.md/);
    await expect(page.locator('.v22-thread-status')).toContainText('已完成');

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

    // Add a panel via the V22 inspector + menu, verifying the dropdown is not
    // clipped by the horizontally scrollable tablist or viewport edges.
    const addPanelButton = page.getByRole('button', {
      name: '添加检查器面板',
      exact: true,
    });
    const inspectorMenu = page.getByRole('menu', { name: '检查器面板列表' });
    const assertInspectorMenuUnclipped = async (options?: {
      expectEndAlign?: boolean;
    }): Promise<void> => {
      await expect(inspectorMenu).toBeVisible();
      await expect(page.locator('[role="tablist"] [role="menu"]')).toHaveCount(
        0,
      );
      const geometry = await page.evaluate(() => {
        const menu = document.querySelector<HTMLElement>('.v22-inspector-menu');
        const bar = document.querySelector<HTMLElement>('.v22-inspector-bar');
        const clip =
          menu?.closest<HTMLElement>('.session-host') ??
          menu?.closest<HTMLElement>('.app-content');
        const lastItem = menu?.querySelector<HTMLElement>(
          '.v22-inspector-menu__item:last-of-type',
        );
        if (!menu || !bar || !lastItem) {
          return null;
        }
        const menuRect = menu.getBoundingClientRect();
        const barRect = bar.getBoundingClientRect();
        const clipRect = clip?.getBoundingClientRect();
        const itemRect = lastItem.getBoundingClientRect();
        const hit = document.elementFromPoint(
          itemRect.left + itemRect.width / 2,
          itemRect.top + itemRect.height / 2,
        );
        return {
          menuLeft: menuRect.left,
          menuRight: menuRect.right,
          menuWidth: menuRect.width,
          menuHeight: menuRect.height,
          menuBottom: menuRect.bottom,
          barLeft: barRect.left,
          barRight: barRect.right,
          barBottom: barRect.bottom,
          clipLeft: clipRect ? Math.max(0, clipRect.left) : 0,
          clipRight: clipRect
            ? Math.min(window.innerWidth, clipRect.right)
            : window.innerWidth,
          clipBottom: clipRect
            ? Math.min(window.innerHeight, clipRect.bottom)
            : window.innerHeight,
          itemBottom: itemRect.bottom,
          viewportWidth: window.innerWidth,
          viewportHeight: window.innerHeight,
          hasEndAlign: menu.classList.contains('v22-inspector-menu--end'),
          lastItemHitInsideMenu: hit ? menu.contains(hit) : false,
        };
      });
      expect(geometry).not.toBeNull();
      expect(geometry?.menuWidth).toBeLessThanOrEqual(197);
      expect(geometry?.menuHeight).toBeGreaterThan(120);
      expect(geometry?.menuBottom).toBeGreaterThan(
        (geometry?.barBottom ?? 0) + 100,
      );
      expect(geometry?.itemBottom).toBeLessThanOrEqual(
        geometry?.clipBottom ?? 0,
      );
      expect(geometry?.menuLeft).toBeGreaterThanOrEqual(
        (geometry?.clipLeft ?? 0) - 1,
      );
      expect(geometry?.menuRight).toBeLessThanOrEqual(
        (geometry?.clipRight ?? 0) + 1,
      );
      expect(geometry?.lastItemHitInsideMenu).toBe(true);
      if (options?.expectEndAlign !== undefined) {
        expect(geometry?.hasEndAlign).toBe(options.expectEndAlign);
      }
    };

    await addPanelButton.click();
    await assertInspectorMenuUnclipped({ expectEndAlign: false });
    await page
      .getByRole('menuitemcheckbox', { name: '运行日志', exact: true })
      .click();
    await expect(
      page.locator('.dock-panel[data-panel-id="runlog"]'),
    ).toBeVisible();

    // Collapsing the inspector with Ctrl+I while the menu is open must reset
    // menu state so reopening does not pop the menu back up automatically.
    await addPanelButton.click();
    await assertInspectorMenuUnclipped();
    await page.keyboard.press('Control+i');
    await expect(diffPanel).toHaveCount(0);
    await expect(inspectorMenu).toHaveCount(0);
    await page.keyboard.press('Control+i');
    await expect(diffPanel).toBeVisible();
    await expect(inspectorMenu).toHaveCount(0);

    // Open additional panels so the + button sits near the right side of the
    // inspector bar and verify the menu right-aligns cleanly inside bounds.
    for (const label of ['预览', '上下文', '能力与授权']) {
      await addPanelButton.click();
      await assertInspectorMenuUnclipped();
      await page
        .getByRole('menuitemcheckbox', { name: label, exact: true })
        .click();
    }
    await addPanelButton.click();
    await assertInspectorMenuUnclipped({ expectEndAlign: true });
    await page.keyboard.press('Escape');
    await expect(inspectorMenu).toBeHidden();
    await expect(addPanelButton).toBeFocused();
    await expect(
      page.locator('.dock-panel[data-panel-id="capabilities"]'),
    ).toBeVisible();

    // Move a panel to the right column first, then move conversation to the
    // left column so the inspector bar sits in the narrow right column (~282px
    // at 1024x768), and verify the menu flips to --end instead of overflowing
    // the right viewport/session-host edge.
    await page.locator('summary[aria-label="能力面板菜单"]').click();
    await page
      .locator('.dock-panel[data-panel-id="capabilities"] .panel-menu')
      .getByRole('button', { name: '移至右侧', exact: true })
      .click();
    await page.locator('summary[aria-label="会话面板菜单"]').click();
    await page
      .locator('.dock-panel[data-panel-id="conversation"] .panel-menu')
      .getByRole('button', { name: '移至左侧', exact: true })
      .click();
    await addPanelButton.click();
    await assertInspectorMenuUnclipped({ expectEndAlign: true });
    await page.keyboard.press('Escape');
    await expect(inspectorMenu).toBeHidden();
    await expect(addPanelButton).toBeFocused();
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
    await startReadOnlyRun(page, '测试失败通知');
    await expect(page.locator('.v22-thread-status')).toContainText(
      '模型调用失败',
      {
        timeout: 15_000,
      },
    );

    // Inbox popover shows the failed session, supports snooze -> wake -> toast.
    const inboxTrigger = page.getByRole('button', {
      name: '收件箱',
      exact: true,
    });
    const pendingPill = page.locator('.v22-pending-pill');
    await expect(inboxTrigger.locator('.v22-inbox-badge')).toHaveText('1');
    await expect(pendingPill).toHaveText('1');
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

    // Home attention strip agrees with sidebar pending pill & Inbox badge.
    await page.getByRole('tab', { name: '主页', exact: true }).click();
    await expect(page.locator('.v22-attention-strip')).toBeVisible();
    await expect(page.locator('.v22-attention-strip')).toContainText(
      'inbox-attention',
    );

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
    const searchInput = paletteDialog.getByRole('combobox', {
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
    await expect(page.locator('.settings-shortcuts')).toContainText('Alt + W');
    await expect(page.locator('.settings-shortcuts')).toContainText(
      'Alt + Shift + T',
    );
    await expect(page.locator('.settings-shortcuts')).toContainText('F2');
  } finally {
    await app.close();
    expect(await captureFixtureHashAfterClose(fixtureRoot)).toBe(beforeHash);
  }
});

test('V22 #157: inspector re-opening, mention Escape draft preservation, and live attention count parity', async ({}, info) => {
  const beforeHash = await captureFixtureHash(fixtureRoot);
  const userDataDir = info.outputPath('user-data');
  await mkdir(userDataDir, { recursive: true });
  const scriptPath = info.outputPath('live-wait-script.json');
  await writeFile(
    scriptPath,
    JSON.stringify({
      steps: [
        { action: 'text', text: '正在分析…' },
        { action: 'wait', ms: 30_000 },
        { action: 'complete' },
      ],
    }),
    'utf8',
  );

  const app = await launchApp(fixtureRoot, userDataDir, scriptPath);
  try {
    const page = await app.firstWindow();
    await app.evaluate(({ BrowserWindow }) => {
      BrowserWindow.getAllWindows()[0]?.setContentSize(1280, 840);
    });
    await newSessionForProject(page, 'alpha-app', 'v22-157-check');

    const composer = page.getByRole('textbox', {
      name: '给 Agent 的消息',
      exact: true,
    });
    const diffPanel = page.locator('.dock-panel[data-panel-id="diff"]');
    const contextPanel = page.locator('.dock-panel[data-panel-id="context"]');
    const contextRing = page.locator('.v22-context-ring');

    // (a) Open diff via /改动, switch to context via ring, collapse, re-open both from collapsed/background state.
    await composer.fill('/改动');
    await expect(
      page.getByRole('listbox', { name: '斜杠命令', exact: true }),
    ).toBeVisible();
    await composer.press('Enter');
    await expect(diffPanel).toBeVisible();

    await contextRing.click();
    await expect(contextPanel).toBeVisible();

    await page.keyboard.press('Control+i');
    await expect(diffPanel).toHaveCount(0);
    await expect(contextPanel).toHaveCount(0);

    await composer.fill('/改动');
    await expect(
      page.getByRole('listbox', { name: '斜杠命令', exact: true }),
    ).toBeVisible();
    await composer.press('Enter');
    await expect(diffPanel).toBeVisible();

    await page.keyboard.press('Control+i');
    await expect(diffPanel).toHaveCount(0);
    await contextRing.click();
    await expect(contextPanel).toBeVisible();

    // (b) Typing @app mid-draft and pressing Escape closes popover without deleting text.
    const fullDraft = '检查 @app 后补充说明';
    await composer.fill(fullDraft);
    await composer.evaluate((el) => {
      const input = el as HTMLTextAreaElement;
      input.focus();
      input.setSelectionRange(7, 7);
    });
    await composer.dispatchEvent('click');
    const mentionPopover = page.getByRole('listbox', {
      name: '引用上下文',
      exact: true,
    });
    await expect(mentionPopover).toBeVisible();
    await composer.press('Escape');
    await expect(mentionPopover).toHaveCount(0);
    await expect(composer).toHaveValue(fullDraft);

    // (c) During a live run, sidebar pending pill, Inbox badge, and Home attention strip all agree.
    await startReadOnlyRun(page, '实时运行一致性');
    await expect(page.locator('.v22-thread-status')).toContainText('运行中', {
      timeout: 15_000,
    });
    await expect(page.locator('.v22-pending-pill')).toHaveText('1');
    await expect(
      page
        .getByRole('button', { name: '收件箱', exact: true })
        .locator('.v22-inbox-badge'),
    ).toHaveText('1');

    await page.getByRole('tab', { name: '主页', exact: true }).click();
    const strip = page.locator('.v22-attention-strip');
    await expect(strip).toBeVisible();
    await expect(strip).toContainText('v22-157-check');
    await expect(strip).toContainText('运行进行中');

    // Cleanly stop the live run before closing.
    await strip.click();
    await page.getByRole('button', { name: '停止', exact: true }).click();
    await expect(page.locator('.v22-thread-status')).toContainText('已停止', {
      timeout: 15_000,
    });
  } finally {
    await app.close();
    expect(await captureFixtureHashAfterClose(fixtureRoot)).toBe(beforeHash);
  }
});

test('V22 #158: read-only cover pin geometry, focus traps, Inbox undo, keyboard triage & IME Escape guard', async ({}, info) => {
  const beforeHash = await captureFixtureHash(fixtureRoot);
  const userDataDir = info.outputPath('user-data');
  await mkdir(userDataDir, { recursive: true });
  const scriptPath = info.outputPath('fail-158-script.json');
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

    // (1) Read-only pinned poster: .v22-cover__lock and .project-poster__pin do not overlap.
    const alphaPoster = page.locator('.project-poster', {
      hasText: 'alpha-app',
    });
    await alphaPoster
      .getByRole('button', { name: '打开项目 alpha-app' })
      .click();
    await page.getByRole('button', { name: '设为只读', exact: true }).click();
    await alphaPoster.getByRole('button', { name: '置顶 alpha-app' }).click();
    const lockBox = await alphaPoster.locator('.v22-cover__lock').boundingBox();
    const pinBox = await alphaPoster
      .locator('.project-poster__pin')
      .boundingBox();
    expect(lockBox).not.toBeNull();
    expect(pinBox).not.toBeNull();
    if (lockBox && pinBox) {
      const overlaps =
        pinBox.x < lockBox.x + lockBox.width &&
        pinBox.x + pinBox.width > lockBox.x &&
        pinBox.y < lockBox.y + lockBox.height &&
        pinBox.y + pinBox.height > lockBox.y;
      expect(overlaps, 'Pin button must not overlap read-only cover lock').toBe(
        false,
      );
    }

    // (2) IME keyCode === 229 Escape must not clear Home search input.
    const homeSearch = page.getByRole('searchbox', {
      name: '搜索会话与工作区',
      exact: true,
    });
    await homeSearch.fill('alpha');
    await homeSearch.dispatchEvent('keydown', { key: 'Escape', keyCode: 229 });
    await expect(homeSearch).toHaveValue('alpha');
    await homeSearch.press('Escape');
    await expect(homeSearch).toHaveValue('');

    // Create a session and trigger a failure so Inbox has an item.
    await newSessionForProject(page, 'alpha-app', 'v22-158-session');

    // (3) Sidebar active-row triage buttons are keyboard-reachable (tabIndex=0).
    await expect(
      page
        .locator('.v22-thread-row')
        .first()
        .getByRole('button', { name: '暂缓 v22-158-session' }),
    ).toHaveAttribute('tabindex', '0');
    await expect(
      page
        .locator('.v22-thread-row')
        .first()
        .getByRole('button', { name: '收尾 v22-158-session' }),
    ).toHaveAttribute('tabindex', '0');

    // Inline rename Escape does not commit via onBlur.
    await page
      .getByRole('tab', { name: 'v22-158-session', exact: true })
      .press('F2');
    const renameInput = page.getByRole('textbox', {
      name: '重命名标签',
      exact: true,
    });
    await expect(renameInput).toBeVisible();
    await renameInput.fill('不应保存的新名称');
    await renameInput.press('Escape');
    await expect(
      page.getByRole('tab', { name: 'v22-158-session', exact: true }),
    ).toBeVisible();

    // Trigger failure so Inbox has a real attention item.
    await startReadOnlyRun(page, '触发失败');
    await expect(page.locator('.v22-thread-status')).toContainText(
      '模型调用失败',
      {
        timeout: 15_000,
      },
    );

    // (4) Inbox × restores focus and snooze toast '撤回' restores the item.
    const inboxTrigger = page.getByRole('button', {
      name: '收件箱',
      exact: true,
    });
    await inboxTrigger.click();
    const inboxDialog = page.getByRole('dialog', {
      name: '收件箱',
      exact: true,
    });
    await expect(inboxDialog).toBeVisible();
    await inboxDialog
      .getByRole('button', { name: '暂缓 v22-158-session', exact: true })
      .click();
    await expect(page.locator('.v22-pending-pill')).toHaveCount(0);
    const undoBtn = page
      .getByRole('region', { name: '通知' })
      .getByRole('button', { name: '撤回', exact: true });
    await expect(undoBtn).toBeVisible();
    await undoBtn.click();
    await expect(page.locator('.v22-pending-pill')).toHaveText('1');
    if ((await inboxDialog.count()) === 0) {
      await inboxTrigger.click();
      await expect(inboxDialog).toBeVisible();
    }
    await expect(
      inboxDialog.getByRole('list', { name: '等你处理' }),
    ).toContainText('v22-158-session');
    await inboxDialog
      .getByRole('button', { name: '关闭收件箱', exact: true })
      .click();
    await expect(inboxDialog).toHaveCount(0);
    await expect(inboxTrigger).toBeFocused();

    // (5) CommandPalette guards Ctrl+B, exposes combobox ARIA wiring, traps Tab/Shift+Tab,
    // and Alt+0 closes it without snapping focus back to the pre-palette trigger.
    const paletteTrigger = page.getByRole('button', {
      name: '命令面板',
      exact: true,
    });
    await paletteTrigger.focus();
    await page.keyboard.press('Control+k');
    const paletteDialog = page.getByRole('dialog', {
      name: '命令面板',
      exact: true,
    });
    await expect(paletteDialog).toBeVisible();
    await page.keyboard.press('Control+b');
    await expect(page.locator('.v22-sidebar')).toBeVisible();

    const searchInput = paletteDialog.getByRole('combobox', {
      name: '搜索命令或线程',
      exact: true,
    });
    await expect(searchInput).toBeFocused();
    await expect(searchInput).toHaveAttribute('aria-expanded', 'true');
    const listboxId = await searchInput.getAttribute('aria-controls');
    expect(listboxId).toBeTruthy();
    await expect(paletteDialog.locator(`#${listboxId ?? ''}`)).toHaveAttribute(
      'role',
      'listbox',
    );
    const firstActiveId = await searchInput.getAttribute(
      'aria-activedescendant',
    );
    expect(firstActiveId).toBeTruthy();
    await searchInput.press('ArrowDown');
    const secondActiveId = await searchInput.getAttribute(
      'aria-activedescendant',
    );
    expect(secondActiveId).toBeTruthy();
    expect(secondActiveId).not.toBe(firstActiveId);
    await page.keyboard.press('Shift+Tab');
    expect(
      await paletteDialog.evaluate((el) => el.contains(document.activeElement)),
    ).toBe(true);
    await page.keyboard.press('Tab');
    await expect(searchInput).toBeFocused();

    // Positive proof: dismissing via Escape restores focus to the trigger button.
    await page.keyboard.press('Escape');
    await expect(paletteDialog).toHaveCount(0);
    await expect(paletteTrigger).toBeFocused();

    // Re-open from trigger, move focus to an item, and press Alt+0: closes without snapback.
    await paletteTrigger.click();
    await expect(paletteDialog).toBeVisible();
    await expect(searchInput).toBeFocused();
    await page.locator('.v22-palette__item').first().focus();
    await page.keyboard.press('Alt+0');
    await expect(paletteDialog).toHaveCount(0);
    await expect(page.locator('#panel-library')).toBeVisible();
    await expect(paletteTrigger).not.toBeFocused();

    // (6) Sidebar search IME keyCode === 229 Escape guard.
    const sidebarSearch = page.getByRole('searchbox', {
      name: '搜索线程',
      exact: true,
    });
    await sidebarSearch.fill('v22-158');
    await sidebarSearch.dispatchEvent('keydown', {
      key: 'Escape',
      keyCode: 229,
    });
    await expect(sidebarSearch).toHaveValue('v22-158');
    await sidebarSearch.press('Escape');
    await expect(sidebarSearch).toHaveValue('');
  } finally {
    await app.close();
    expect(await captureFixtureHashAfterClose(fixtureRoot)).toBe(beforeHash);
  }
});

test('V22 Home wsMenu supports keyboard navigation and Escape focus restore', async ({}, info) => {
  const beforeHash = await captureFixtureHash(fixtureRoot);
  const userDataDir = info.outputPath('user-data');
  await mkdir(userDataDir, { recursive: true });

  const app = await launchApp(fixtureRoot, userDataDir);
  try {
    const page = await app.firstWindow();
    await app.evaluate(({ BrowserWindow }) => {
      BrowserWindow.getAllWindows()[0]?.setContentSize(1280, 840);
    });

    const wsTrigger = page.getByRole('button', {
      name: '选择发起任务的工作区',
      exact: true,
    });
    await wsTrigger.click();
    const wsMenu = page.getByRole('menu', { name: '选择工作区', exact: true });
    await expect(wsMenu).toBeVisible();
    const menuItems = wsMenu.getByRole('menuitemradio');
    expect(await menuItems.count()).toBeGreaterThan(1);
    expect(
      await menuItems.first().evaluate((el) => el === document.activeElement),
    ).toBe(true);
    await page.keyboard.press('ArrowDown');
    expect(
      await menuItems.nth(1).evaluate((el) => el === document.activeElement),
    ).toBe(true);
    await page.keyboard.press('Escape');
    await expect(wsMenu).toHaveCount(0);
    await expect(wsTrigger).toBeFocused();

    // #168: No duplicate second task input bar beneath the book-cover wall;
    // workspace metadata & read-only toggle remain intact, and quick-launch creates a session.
    await expect(page.locator('.library-quick')).toHaveCount(0);
    await expect(
      page.getByRole('textbox', { name: '新任务', exact: true }),
    ).toHaveCount(0);
    await page
      .getByRole('button', { name: '打开项目 alpha-app', exact: true })
      .click();
    await expect(page.locator('.library-detail')).toContainText('alpha-app');
    const readOnlyToggle = page.getByRole('button', {
      name: '设为只读',
      exact: true,
    });
    await expect(readOnlyToggle).toBeVisible();
    await readOnlyToggle.click();
    await expect(
      page.getByRole('button', { name: '只读工作区', exact: true }),
    ).toHaveAttribute('aria-pressed', 'true');
    await page.getByRole('button', { name: '只读工作区', exact: true }).click();
    await expect(readOnlyToggle).toHaveAttribute('aria-pressed', 'false');

    const quickLaunch = page.getByRole('textbox', {
      name: '发起新线程',
      exact: true,
    });
    await quickLaunch.fill('从居中快速发起创建任务');
    await page.getByRole('button', { name: '发送', exact: true }).click();
    await expect(
      page.getByRole('textbox', { name: '给 Agent 的消息', exact: true }),
    ).toHaveValue('从居中快速发起创建任务');
    await expect(page.locator('.conversation-tools')).toHaveCount(0);
    await expect(
      page.locator('.conversation-welcome .workspace-mark--large'),
    ).toHaveAttribute('style', /--v22-badge-bg:/);
  } finally {
    await app.close();
    expect(await captureFixtureHashAfterClose(fixtureRoot)).toBe(beforeHash);
  }
});

test('V22 Command Palette exposes grouped listbox ARIA and updates aria-expanded when empty', async ({}, info) => {
  const beforeHash = await captureFixtureHash(fixtureRoot);
  const userDataDir = info.outputPath('user-data');
  await mkdir(userDataDir, { recursive: true });

  const app = await launchApp(fixtureRoot, userDataDir);
  try {
    const page = await app.firstWindow();
    await app.evaluate(({ BrowserWindow }) => {
      BrowserWindow.getAllWindows()[0]?.setContentSize(1280, 840);
    });

    await expect(
      page.getByRole('button', { name: '命令面板', exact: true }),
    ).toBeVisible();
    await page.keyboard.press('Control+k');
    const paletteDialog = page.getByRole('dialog', {
      name: '命令面板',
      exact: true,
    });
    await expect(paletteDialog).toBeVisible();

    const searchInput = paletteDialog.getByRole('combobox', {
      name: '搜索命令或线程',
      exact: true,
    });
    await expect(searchInput).toHaveAttribute('aria-expanded', 'true');
    const listboxId = await searchInput.getAttribute('aria-controls');
    expect(listboxId).toBeTruthy();

    const listbox = paletteDialog.locator(`#${listboxId ?? ''}`);
    await expect(listbox).toHaveAttribute('role', 'listbox');
    const groupRolesValid = await listbox.evaluate((el) => {
      const children = Array.from(el.children);
      if (children.length === 0) return false;
      return children.every((child) => {
        if (child.getAttribute('role') !== 'group') return false;
        const labelId = child.getAttribute('aria-labelledby');
        if (!labelId) return false;
        const labelEl = document.getElementById(labelId);
        if (!labelEl || labelEl.textContent.trim().length === 0) return false;
        return child.querySelectorAll('[role="option"]').length > 0;
      });
    });
    expect(groupRolesValid).toBe(true);
    await expect(
      listbox.getByRole('group', { name: '视图与历史', exact: true }),
    ).toBeVisible();
    await expect(
      listbox.getByRole('group', { name: '新建线程', exact: true }),
    ).toBeVisible();

    await searchInput.fill('__no_matching_palette_command__');
    await expect(searchInput).toHaveAttribute('aria-expanded', 'false');
    await expect(paletteDialog.getByRole('listbox')).toHaveCount(0);
    await expect(
      paletteDialog
        .getByRole('status')
        .filter({ hasText: '没有匹配的命令或线程' }),
    ).toBeVisible();
  } finally {
    await app.close();
    expect(await captureFixtureHashAfterClose(fixtureRoot)).toBe(beforeHash);
  }
});

test('V22 Diff copy path reports clipboard success and failure, and hideTests reset restores checkbox focus', async ({}, info) => {
  const beforeHash = await captureFixtureHash(fixtureRoot);
  const workspace = info.outputPath('workspace');
  const userDataDir = info.outputPath('user-data');
  await mkdir(userDataDir, { recursive: true });
  await cp(fixtureRoot, workspace, { recursive: true });
  const testFile = path.join(workspace, 'alpha-app', 'sample.test.ts');
  await writeFile(testFile, 'export const sample = 1;\n', 'utf8');
  const scriptPath = info.outputPath('script-169-diff.json');
  await writeFile(
    scriptPath,
    JSON.stringify({
      steps: [
        {
          action: 'tool',
          request: { tool: 'read_file', arguments: { path: 'sample.test.ts' } },
        },
        {
          action: 'tool',
          request: {
            tool: 'edit_file',
            arguments: {
              path: 'sample.test.ts',
              oldText: 'export const sample = 1;',
              newText: 'export const sample = 2;',
            },
          },
        },
        { action: 'text', text: '测试文件已更新。' },
        { action: 'complete' },
      ],
    }),
    'utf8',
  );

  const app = await launchApp(workspace, userDataDir, scriptPath);
  try {
    const page = await app.firstWindow();
    await app.evaluate(({ BrowserWindow }) => {
      BrowserWindow.getAllWindows()[0]?.setContentSize(1280, 840);
    });

    await newSessionForProject(page, 'alpha-app', 'v22-169-diff');
    await startWorkspaceWriteRun(page, '更新测试文件', /sample\.test\.ts/);
    await expect(page.locator('.v22-thread-status')).toContainText('已完成');

    await page.keyboard.press('Control+i');
    const diffPanel = page.locator('.dock-panel[data-panel-id="diff"]');
    await expect(diffPanel).toBeVisible();

    const copyPathBtn = diffPanel.getByRole('button', {
      name: '复制路径',
      exact: true,
    });
    const copyStatus = diffPanel.locator('.v22-diff-file__bar [role="status"]');
    await expect(copyPathBtn).toBeVisible();
    await copyPathBtn.click();
    await expect(
      diffPanel.getByRole('button', { name: '已复制路径', exact: true }),
    ).toBeVisible();
    await expect(copyStatus).toHaveText('已复制路径');
    expect(await app.evaluate(({ clipboard }) => clipboard.readText())).toBe(
      'sample.test.ts',
    );

    await page.evaluate(() => {
      Object.defineProperty(navigator, 'clipboard', {
        configurable: true,
        value: {
          writeText: () => Promise.reject(new Error('clipboard denied')),
        },
      });
    });
    await diffPanel.locator('.v22-diff-copy-btn').click();
    await expect(
      diffPanel.getByRole('button', { name: '复制路径失败', exact: true }),
    ).toBeVisible();
    await expect(copyStatus).toHaveText('复制路径失败');

    const hideTestsBox = diffPanel.getByRole('checkbox', { name: '隐藏测试' });
    await hideTestsBox.check();
    await expect(diffPanel.locator('.v22-diff-sticky__files')).toHaveText(
      '0/1 个文件',
    );
    await expect(diffPanel.locator('.v22-diff-stat__add')).toHaveText('+0');
    await expect(diffPanel.locator('.v22-diff-stat__del')).toHaveText('−0');
    const resetBtn = diffPanel
      .locator('.v22-diff-hidden-note')
      .getByRole('button', { name: '显示测试文件', exact: true });
    await expect(resetBtn).toBeVisible();
    await resetBtn.click();
    await expect(hideTestsBox).not.toBeChecked();
    await expect(hideTestsBox).toBeFocused();
    await expect(diffPanel.locator('.v22-diff-sticky__files')).toHaveText(
      '1 个文件',
    );
  } finally {
    await app.close();
    expect(await captureFixtureHashAfterClose(fixtureRoot)).toBe(beforeHash);
  }
});

test('V22 run stream and RunLog wrap ordered lists inside polite log regions', async ({}, info) => {
  const beforeHash = await captureFixtureHash(fixtureRoot);
  const userDataDir = info.outputPath('user-data');
  await mkdir(userDataDir, { recursive: true });
  const scriptPath = info.outputPath('script-169-log.json');
  await writeFile(
    scriptPath,
    JSON.stringify({
      steps: [
        { action: 'text', text: '日志语义检查完成。' },
        { action: 'complete' },
      ],
    }),
    'utf8',
  );

  const app = await launchApp(fixtureRoot, userDataDir, scriptPath);
  try {
    const page = await app.firstWindow();
    await app.evaluate(({ BrowserWindow }) => {
      BrowserWindow.getAllWindows()[0]?.setContentSize(1280, 840);
    });

    await newSessionForProject(page, 'alpha-app', 'v22-169-log');
    await expect(page.locator('.conversation-tools')).toHaveCount(0);
    await startReadOnlyRun(page, '检查日志区域');
    await expect(page.locator('.v22-thread-status')).toContainText('已完成');

    const runStreamLog = page.locator('[role="log"][aria-label="运行流"]');
    await expect(runStreamLog).toHaveAttribute('aria-live', 'polite');
    const runStream = runStreamLog.locator('ol.v22-run-stream');
    await expect(runStream).toBeVisible();
    await expect(runStream).not.toHaveAttribute('role', 'log');
    await expect(
      page.getByRole('button', { name: '复制回复', exact: true }),
    ).toBeVisible();

    await page.keyboard.press('Control+i');
    await page
      .getByRole('button', { name: '添加检查器面板', exact: true })
      .click();
    await page
      .getByRole('menuitemcheckbox', { name: '运行日志', exact: true })
      .click();
    const runLogRegion = page
      .locator('.dock-panel[data-panel-id="runlog"]')
      .locator('[role="log"][aria-label="运行事件"]');
    await expect(runLogRegion).toHaveAttribute('aria-live', 'polite');
    const runLogList = runLogRegion.locator('ol.run-log-entries');
    await expect(runLogList).toBeVisible();
    await expect(runLogList).not.toHaveAttribute('role', 'log');
  } finally {
    await app.close();
    expect(await captureFixtureHashAfterClose(fixtureRoot)).toBe(beforeHash);
  }
});
