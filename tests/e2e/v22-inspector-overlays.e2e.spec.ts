import { expect, test } from '@playwright/test';
import {
  captureFixtureHash,
  captureFixtureHashAfterClose,
} from './fixture-integrity';
import {
  closeDesktop,
  launchDesktop,
  libraryFixtureRoot,
  newSessionForProject,
} from './session-ui';

test('V22 inspector Ctrl+I, maximize, + menu alignment, and 1024x768 two-column layout work cleanly', async ({}, info) => {
  const beforeHash = await captureFixtureHash(libraryFixtureRoot);
  const app = await launchDesktop(info.outputPath('user-data'));
  try {
    const page = await app.firstWindow();
    await app.evaluate(({ BrowserWindow }) => {
      BrowserWindow.getAllWindows()[0]?.setContentSize(1024, 768);
    });
    await newSessionForProject(page, 'alpha-app', 'inspector-v22');

    // Ctrl+I opens the inspector at 1024x768 in a two-column dock layout.
    await page.keyboard.press('Control+i');
    const diffPanel = page.locator('.dock-panel[data-panel-id="diff"]');
    await expect(diffPanel).toBeVisible();
    await expect(
      page.locator('.dock-panel[data-panel-id="conversation"]'),
    ).toBeVisible();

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
          barBottom: barRect.bottom,
          clipLeft: clipRect ? Math.max(0, clipRect.left) : 0,
          clipRight: clipRect
            ? Math.min(window.innerWidth, clipRect.right)
            : window.innerWidth,
          clipBottom: clipRect
            ? Math.min(window.innerHeight, clipRect.bottom)
            : window.innerHeight,
          itemBottom: itemRect.bottom,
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

    // Collapsing the inspector with Ctrl+I while the menu is open resets menu state.
    await addPanelButton.click();
    await assertInspectorMenuUnclipped();
    await page.keyboard.press('Control+i');
    await expect(diffPanel).toHaveCount(0);
    await expect(inspectorMenu).toHaveCount(0);
    await page.keyboard.press('Control+i');
    await expect(diffPanel).toBeVisible();
    await expect(inspectorMenu).toHaveCount(0);

    // Open additional panels so the + button sits near the right side of the bar.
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
  } finally {
    await closeDesktop(app);
    expect(await captureFixtureHashAfterClose(libraryFixtureRoot)).toBe(
      beforeHash,
    );
  }
});

test('V22 global overlays: Command Palette Ctrl+K, Alt+, Settings, slash & real @ mentions, and IME guards', async ({}, info) => {
  const beforeHash = await captureFixtureHash(libraryFixtureRoot);
  const app = await launchDesktop(info.outputPath('user-data'));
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

    // (3) Home wsMenu keyboard navigation & Escape focus restore.
    const wsTrigger = page.getByRole('button', {
      name: '选择发起任务的工作区',
      exact: true,
    });
    await wsTrigger.click();
    const wsMenu = page.getByRole('menu', { name: '选择工作区', exact: true });
    await expect(wsMenu).toBeVisible();
    const menuItems = wsMenu.getByRole('menuitemradio');
    expect(await menuItems.count()).toBeGreaterThan(1);
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Escape');
    await expect(wsMenu).toHaveCount(0);
    await expect(wsTrigger).toBeFocused();

    // (4) Create session, test F2 inline rename Escape cancel, /改动 & @README mention Escape.
    await newSessionForProject(page, 'alpha-app', 'v22-overlays-session');
    await expect(
      page
        .locator('.v22-thread-row')
        .first()
        .getByRole('button', { name: '暂缓 v22-overlays-session' }),
    ).toHaveAttribute('tabindex', '0');

    await page
      .getByRole('tab', { name: 'v22-overlays-session', exact: true })
      .press('F2');
    const renameInput = page.getByRole('textbox', {
      name: '重命名标签',
      exact: true,
    });
    await expect(renameInput).toBeVisible();
    await renameInput.fill('不应保存的新名称');
    await renameInput.press('Escape');
    await expect(
      page.getByRole('tab', { name: 'v22-overlays-session', exact: true }),
    ).toBeVisible();

    const composer = page.getByRole('textbox', {
      name: '给 Agent 的消息',
      exact: true,
    });
    const diffPanel = page.locator('.dock-panel[data-panel-id="diff"]');
    await composer.fill('/改动');
    await expect(
      page.getByRole('listbox', { name: '斜杠命令', exact: true }),
    ).toBeVisible();
    await composer.press('Enter');
    await expect(diffPanel).toBeVisible();

    const fullDraft = '检查 @README 后补充说明';
    await composer.fill(fullDraft);
    await composer.evaluate((el) => {
      const input = el as HTMLTextAreaElement;
      input.focus();
      input.setSelectionRange(10, 10);
    });
    await composer.dispatchEvent('click');
    const mentionPopover = page.getByRole('listbox', {
      name: '引用工作区文件',
      exact: true,
    });
    await expect(mentionPopover).toBeVisible();
    await composer.press('Escape');
    await expect(mentionPopover).toHaveCount(0);
    await expect(composer).toHaveValue(fullDraft);

    // (5) Command Palette Ctrl+K ARIA, Tab trap, empty aria-expanded, and Enter action.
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
    const listbox = paletteDialog.locator(`#${listboxId ?? ''}`);
    await expect(listbox).toHaveAttribute('role', 'listbox');

    await searchInput.fill('__no_matching_palette_command__');
    await expect(searchInput).toHaveAttribute('aria-expanded', 'false');
    await expect(paletteDialog.getByRole('listbox')).toHaveCount(0);

    await searchInput.fill('beta-notes 新建');
    await expect(
      paletteDialog.getByRole('option', { name: /在 beta-notes 新建线程/ }),
    ).toBeVisible();
    await searchInput.press('Enter');
    await expect(paletteDialog).toHaveCount(0);
    await expect(page.getByRole('region', { name: '通知' })).toContainText(
      '已在 beta-notes 新建线程',
    );

    // (6) Alt+, opens Settings and verifies the V22 shortcut reference table including Ctrl+J.
    await page.keyboard.press('Alt+,');
    await expect(
      page.getByRole('heading', { name: '设置', exact: true }),
    ).toBeVisible();
    await expect(
      page.getByRole('heading', { name: '快捷键速览', exact: true }),
    ).toBeVisible();
    await expect(page.locator('.settings-shortcuts')).toContainText('Ctrl + K');
    await expect(page.locator('.settings-shortcuts')).toContainText('Ctrl + I');
    await expect(page.locator('.settings-shortcuts')).toContainText('Ctrl + J');
    await expect(page.locator('.settings-shortcuts')).toContainText('Alt + W');
    await expect(page.locator('.settings-shortcuts')).toContainText('F2');
  } finally {
    await closeDesktop(app);
    expect(await captureFixtureHashAfterClose(libraryFixtureRoot)).toBe(
      beforeHash,
    );
  }
});
