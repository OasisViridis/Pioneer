import { rmSync } from 'node:fs';
import path from 'node:path';

import { expect, test, type Browser, type Page } from '@playwright/test';

import {
  attachScreenshot,
  closeExhibitionApp,
  collectRendererErrors,
  connectExhibition,
  createSandbox,
  filePagesOf,
  launchExhibitionApp,
  openExhibitionWindowTarget,
  readExhibitionWindowCount,
  setDemoSpeed,
  shutdownExhibition,
  startExhibition,
  stopChild,
  userDataPathFor,
  waitFor,
  waitForFilePageCount,
  waitForSecondWindow,
} from './exhibition-harness';

/**
 * Stricter second-round E2E coverage for the packaged 12/9 exhibition demo.
 * These tests extend `exhibition-demo.e2e.spec.ts` with keyboard/overlay
 * contracts, composer edge flows, inspector geometry and per-session panel
 * memory, multi-window limits and IPC validation, the offline/privacy
 * envelope, settings reset, and cross-restart seed determinism.
 */

const EXPECTED_PACKAGED_CSP =
  "default-src 'self'; script-src 'self'; connect-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'";

const APP_ROOT_SELECTOR =
  'div[data-exhibition-build="pioneer-exhibition-renderer:v1"]';

const findUnnamedControls = (page: Page): Promise<string[]> =>
  page.evaluate(() => {
    const isVisible = (element: Element): boolean => {
      const style = window.getComputedStyle(element);
      if (style.visibility === 'hidden' || style.display === 'none')
        return false;
      const rect = element.getBoundingClientRect();
      return rect.width > 0 && rect.height > 0;
    };
    const accessibleName = (element: Element): string => {
      const ariaLabel = element.getAttribute('aria-label')?.trim();
      if (ariaLabel) return ariaLabel;
      const labelledBy = element.getAttribute('aria-labelledby');
      if (labelledBy) {
        const text = labelledBy
          .split(/\s+/)
          .map((id) => document.getElementById(id)?.textContent ?? '')
          .join(' ')
          .trim();
        if (text) return text;
      }
      const text = element.textContent.trim();
      if (text) return text;
      const title = element.getAttribute('title')?.trim();
      if (title) return title;
      if (
        element instanceof HTMLInputElement ||
        element instanceof HTMLTextAreaElement ||
        element instanceof HTMLSelectElement
      ) {
        const placeholder = element.getAttribute('placeholder')?.trim();
        if (placeholder) return placeholder;
        const labels = element.labels
          ? [...element.labels]
              .map((label) => label.textContent.trim())
              .filter(Boolean)
              .join(' ')
          : '';
        if (labels) return labels;
      }
      return '';
    };
    const selector =
      'button, input, textarea, select, [role="radio"], [role="option"], [role="tab"]';
    return Array.from(document.querySelectorAll(selector))
      .filter((element) => isVisible(element))
      .filter((element) => !accessibleName(element))
      .map(
        (element) =>
          `${element.tagName.toLowerCase()}.${element.className.slice(0, 80)}`,
      );
  });

test('keyboard map keeps palette, settings, terminal, history, and accessible names strict', async ({}, testInfo) => {
  const started = await startExhibition();
  const consoleErrors = collectRendererErrors(started.page);
  try {
    const { page } = started;
    const sidebar = page.locator('aside[aria-label="工作区与线程侧栏"]');
    const activeCards = sidebar.locator(
      'section[aria-label="进行中线程"] ul li',
    );
    const homeHeading = page.getByRole('heading', {
      name: '今天想推进哪一件事？',
      exact: true,
    });

    expect(await findUnnamedControls(page)).toEqual([]);

    // Ctrl+K opens a focused palette; filtering and selection are keyboard-able.
    await page.keyboard.press('Control+k');
    const palette = page.getByRole('dialog', { name: '命令面板' });
    await expect(palette).toBeVisible();
    const paletteInput = palette.getByRole('textbox', {
      name: '搜索命令或线程',
    });
    await expect(paletteInput).toBeFocused();
    await paletteInput.fill('主页');
    await expect(
      palette.getByRole('option', { name: /返回主页/ }),
    ).toBeVisible();
    await expect(
      palette.getByRole('option', { name: /在新窗口打开主页/ }),
    ).toBeVisible();
    const selectedOption = palette.locator(
      '[role="option"][aria-selected="true"]',
    );
    await expect(selectedOption).toHaveCount(1);
    const firstSelected = await selectedOption.innerText();
    await paletteInput.press('ArrowDown');
    await expect(selectedOption).not.toHaveText(firstSelected);
    await paletteInput.press('Escape');
    await expect(palette).toHaveCount(0);

    // Open the permission scenario; Ctrl+I, Ctrl+J, Ctrl+B toggle their surfaces.
    await sidebar
      .locator('section[aria-label="进行中线程"] ul li button', {
        hasText: '为会话页新增一键导出 Markdown',
      })
      .first()
      .click();
    await expect(
      page.getByRole('heading', { name: '为会话页新增一键导出 Markdown' }),
    ).toBeVisible();
    expect(await findUnnamedControls(page)).toEqual([]);

    const inspector = page.locator('aside[aria-label="检查器"]');
    await page.keyboard.press('Control+i');
    await expect(inspector).toBeVisible();
    await expect(
      inspector.getByRole('tab', { name: /改动 Diff/ }),
    ).toBeVisible();
    await page.keyboard.press('Control+i');
    await expect(inspector).toHaveCount(0);

    await page.keyboard.press('Control+j');
    const terminal = page.locator('section[aria-label="受限终端"]');
    await expect(terminal).toBeVisible();
    const terminalInput = terminal.getByRole('textbox', {
      name: '终端命令',
    });
    await expect(terminalInput).toBeFocused();
    await terminalInput.press('Escape');
    await expect(terminal).toHaveCount(0);

    await page.keyboard.press('Control+b');
    await expect(sidebar).toHaveCount(0);
    await expect(page.getByRole('button', { name: '展开侧栏' })).toBeVisible();
    await page.keyboard.press('Control+b');
    await expect(sidebar).toBeVisible();

    // Alt history moves Home -> thread -> Home; Alt+0 always returns Home.
    await page.keyboard.press('Alt+ArrowLeft');
    await expect(homeHeading).toBeVisible();
    await page.keyboard.press('Alt+ArrowRight');
    await expect(
      page.getByRole('heading', { name: '为会话页新增一键导出 Markdown' }),
    ).toBeVisible();
    await page.keyboard.press('Alt+0');
    await expect(homeHeading).toBeVisible();

    // Settings radios drive reduced motion, and the CSS really collapses motion.
    await page.keyboard.press('Alt+,');
    const settings = page.getByRole('dialog', { name: '设置' });
    await expect(settings).toBeVisible();
    const fastRadio = settings.getByRole('radio', { name: '快速 0.45×' });
    await fastRadio.click();
    await expect(fastRadio).toHaveAttribute('aria-checked', 'true');
    const reduceRadio = settings.getByRole('radio', { name: '减弱' });
    await reduceRadio.click();
    await expect(reduceRadio).toHaveAttribute('aria-checked', 'true');
    await expect(page.locator('html')).toHaveAttribute('data-motion', 'reduce');
    const reducedDuration = await page.evaluate(() => {
      const probe = document.createElement('div');
      probe.className = 'pi-pulse';
      document.body.appendChild(probe);
      const duration = window.getComputedStyle(probe).animationDuration;
      probe.remove();
      return duration;
    });
    expect(reducedDuration.endsWith('s')).toBe(true);
    expect(Number.parseFloat(reducedDuration)).toBeLessThanOrEqual(0.001);
    await page.keyboard.press('Escape');
    await expect(settings).toHaveCount(0);

    // Ctrl+Shift+N opens the current seeded thread in a real second window.
    await sidebar
      .locator('section[aria-label="进行中线程"] ul li button', {
        hasText: '为会话页新增一键导出 Markdown',
      })
      .first()
      .click();
    await expect(
      page.getByRole('heading', { name: '为会话页新增一键导出 Markdown' }),
    ).toBeVisible();
    await page.keyboard.press('Control+Shift+n');
    const secondPage = await waitForSecondWindow(started.browser, page);
    const secondConsoleErrors = collectRendererErrors(secondPage);
    await expect(secondPage.locator(APP_ROOT_SELECTOR)).toBeVisible({
      timeout: 30_000,
    });
    await expect(
      secondPage.getByRole('heading', {
        name: '为会话页新增一键导出 Markdown',
      }),
    ).toBeVisible();
    expect(secondPage.url()).toContain('#session=sess-perm-fix');
    expect(await readExhibitionWindowCount(page)).toBe(2);
    await secondPage.close();
    await waitFor({
      task: 'WINDOW_COUNT_MISMATCH: expected count to drop back to 1',
      timeoutMs: 10_000,
      probe: async () =>
        (await readExhibitionWindowCount(page)) === 1 ? true : null,
    });

    // Ctrl+N creates a new in-memory thread and lands on it.
    await page.keyboard.press('Control+n');
    await expect(
      page.getByRole('heading', { name: '新会话', exact: true }),
    ).toBeVisible();
    await expect(activeCards).toHaveCount(4);

    await attachScreenshot(testInfo, page, 'strict-keyboard-home.png');
    expect(secondConsoleErrors, secondConsoleErrors.join('\n')).toEqual([]);
    expect(consoleErrors, consoleErrors.join('\n')).toEqual([]);
  } finally {
    await shutdownExhibition(started);
  }
});

test('composer queues follow-ups, stops a run, resolves slash and mention popovers, and honors the send shortcut', async () => {
  const started = await startExhibition();
  const consoleErrors = collectRendererErrors(started.page);
  try {
    const { page } = started;
    await setDemoSpeed(page, '慢');
    await page.keyboard.press('Control+n');
    await expect(
      page.getByRole('heading', { name: '新会话', exact: true }),
    ).toBeVisible();

    const composer = page.getByRole('textbox', { name: '输入消息' });
    await composer.fill('第一条任务：核对离线运行边界');
    await composer.press('Control+Enter');
    await expect(
      page.getByText('现在发送会排队，本轮结束后处理'),
    ).toBeVisible();

    await composer.fill('第二条补充：补上路径检查');
    await composer.press('Control+Enter');
    await expect(page.getByText(/已排队\s+1\s+条补充/)).toBeVisible();
    await expect(
      page.getByText('补充消息已排队', { exact: true }),
    ).toBeVisible();
    await expect(page.getByText('第二条补充：补上路径检查')).toBeVisible();

    await page.getByRole('button', { name: '停止运行' }).click();
    await expect(page.getByText('运行已停止', { exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: '停止运行' })).toHaveCount(0);

    // Slash commands execute with plain Enter even under the Ctrl+Enter setting.
    await composer.fill('/终端');
    const slashList = page.getByRole('listbox', { name: '斜杠命令' });
    await expect(slashList).toBeVisible();
    await expect(
      slashList.getByRole('option', { name: /\/终端/ }),
    ).toBeVisible();
    await composer.press('Enter');
    await expect(page.locator('section[aria-label="受限终端"]')).toBeVisible();

    // Seeded threads carry context files; the blank session does not.
    await started.page
      .locator('aside[aria-label="工作区与线程侧栏"]')
      .locator('section[aria-label="进行中线程"] ul li button', {
        hasText: '为会话页新增一键导出 Markdown',
      })
      .first()
      .click();
    await expect(
      started.page.getByRole('heading', {
        name: '为会话页新增一键导出 Markdown',
      }),
    ).toBeVisible();

    // @ opens the context listbox and Enter inserts the selected file path.
    await composer.fill('@');
    const mentionList = page.getByRole('listbox', { name: '引用上下文' });
    await expect(mentionList).toBeVisible();
    expect(await mentionList.getByRole('option').count()).toBeGreaterThan(0);
    await composer.press('Enter');
    const mentionedDraft = await composer.inputValue();
    expect(mentionedDraft.startsWith('@')).toBe(true);
    expect(mentionedDraft.endsWith(' ')).toBe(true);
    await expect(mentionList).toHaveCount(0);

    // Unknown slash commands stay contained in a warning toast.
    await composer.fill('/未知命令');
    await composer.press('Control+Enter');
    await expect(page.getByText(/未识别的命令/)).toBeVisible();

    // Switch the send shortcut to Enter: Shift+Enter newlines, Enter sends.
    await page.keyboard.press('Alt+,');
    const settings = page.getByRole('dialog', { name: '设置' });
    await expect(settings).toBeVisible();
    const enterRadio = settings.getByRole('radio', {
      name: 'Enter',
      exact: true,
    });
    await enterRadio.click();
    await expect(enterRadio).toHaveAttribute('aria-checked', 'true');
    await page.keyboard.press('Escape');
    await expect(settings).toHaveCount(0);

    const conversation = page.getByRole('log', { name: '对话流' });
    await composer.fill('回车发送验证');
    await composer.press('Shift+Enter');
    expect(await composer.inputValue()).toContain('\n');
    await expect(
      conversation.getByText('回车发送验证', { exact: true }),
    ).toHaveCount(0);
    await composer.press('Enter');
    await expect(
      conversation.getByText('回车发送验证', { exact: true }),
    ).toBeVisible();
    expect(await composer.inputValue()).toBe('');

    expect(consoleErrors, consoleErrors.join('\n')).toEqual([]);
  } finally {
    await shutdownExhibition(started);
  }
});

test('inspector keeps keyboard resize bounds, tab surfaces, maximize, and per-session panel memory', async () => {
  const started = await startExhibition();
  const consoleErrors = collectRendererErrors(started.page);
  try {
    const { page } = started;
    const sidebar = page.locator('aside[aria-label="工作区与线程侧栏"]');
    const inspector = page.locator('aside[aria-label="检查器"]');
    const metricsTitle = '生成 M5-A 对比实验指标汇总与交付报告';

    await sidebar
      .locator('section[aria-label="进行中线程"] ul li button', {
        hasText: metricsTitle,
      })
      .first()
      .click();
    await expect(inspector).toBeVisible();
    await expect(inspector.getByRole('tab', { name: /预览/ })).toBeVisible();

    await page.locator('button[aria-label="改动"]').click();
    await expect(
      inspector.getByRole('tab', { name: /改动 Diff/ }),
    ).toBeVisible();
    await expect(inspector.locator('[aria-label="改动"]')).toBeVisible();

    const separator = inspector.getByRole('separator', {
      name: '调整检查器宽度',
    });
    await separator.focus();
    for (let step = 0; step < 20; step += 1) await separator.press('ArrowLeft');
    const widest = await inspector.boundingBox();
    expect(widest).not.toBeNull();
    if (widest !== null) {
      expect(widest.width).toBeGreaterThanOrEqual(679.5);
      expect(widest.width).toBeLessThanOrEqual(680.5);
    }
    for (let step = 0; step < 20; step += 1)
      await separator.press('ArrowRight');
    const narrowest = await inspector.boundingBox();
    expect(narrowest).not.toBeNull();
    if (narrowest !== null) {
      expect(narrowest.width).toBeGreaterThanOrEqual(339.5);
      expect(narrowest.width).toBeLessThanOrEqual(340.5);
    }

    const addPanel = inspector.getByRole('button', { name: '添加面板' });
    const panelMenu = page.getByRole('menu', {
      name: '检查器面板列表',
    });
    for (const label of ['运行日志', '上下文', '能力与授权']) {
      await addPanel.click();
      await expect(panelMenu).toBeVisible();
      await panelMenu.locator('button', { hasText: label }).click();
      await expect(panelMenu).toHaveCount(0);
    }
    await expect(inspector.getByRole('tab')).toHaveCount(5);

    await inspector.getByRole('tab', { name: '运行日志' }).click();
    await expect(inspector.locator('ol[aria-label="运行日志"]')).toBeVisible();
    await inspector.getByRole('tab', { name: '上下文' }).click();
    await expect(inspector.getByText('上下文占用')).toBeVisible();
    await expect(
      inspector.getByRole('button', { name: '移出' }).first(),
    ).toBeVisible();
    await inspector.getByRole('tab', { name: '能力与授权' }).click();
    await expect(inspector.getByText('系统能力边界')).toBeVisible();
    await expect(inspector.getByText('沙箱写入')).toBeVisible();
    expect(await findUnnamedControls(page)).toEqual([]);

    await inspector.getByRole('button', { name: '最大化检查器' }).click();
    await expect(
      inspector.getByRole('button', { name: '还原检查器' }),
    ).toBeVisible();
    await expect(page.getByRole('textbox', { name: '输入消息' })).toHaveCount(
      0,
    );
    const maximized = await inspector.boundingBox();
    expect(maximized?.width ?? 0).toBeGreaterThan(900);
    await inspector.getByRole('button', { name: '还原检查器' }).click();
    await expect(page.getByRole('textbox', { name: '输入消息' })).toBeVisible();

    // Panel memory is per session: scenario 3 opens terminal and no inspector,
    // while scenario 2 still remembers its five tabs and active surface.
    await sidebar
      .locator('section[aria-label="进行中线程"] ul li button', {
        hasText: '整理本月会议纪要与待办清单',
      })
      .first()
      .click();
    await expect(inspector).toHaveCount(0);
    await expect(page.locator('section[aria-label="受限终端"]')).toBeVisible();

    await sidebar
      .locator('section[aria-label="进行中线程"] ul li button', {
        hasText: metricsTitle,
      })
      .first()
      .click();
    await expect(inspector).toBeVisible();
    await expect(inspector.getByRole('tab')).toHaveCount(5);
    await expect(
      inspector.getByRole('tab', { name: '能力与授权' }),
    ).toHaveAttribute('aria-selected', 'true');
    await expect(page.locator('section[aria-label="受限终端"]')).toHaveCount(0);

    for (const label of [
      '能力与授权',
      '上下文',
      '运行日志',
      '改动 Diff',
      '预览',
    ]) {
      await inspector.getByRole('button', { name: `关闭 ${label}` }).click();
    }
    await expect(inspector).toHaveCount(0);

    expect(consoleErrors, consoleErrors.join('\n')).toEqual([]);
  } finally {
    await shutdownExhibition(started);
  }
});

test('multi-window bridge rejects invalid targets, enforces eight windows, and isolates renderer state', async () => {
  const started = await startExhibition();
  const consoleErrors = collectRendererErrors(started.page);
  try {
    const { page, browser } = started;
    const sidebar = page.locator('aside[aria-label="工作区与线程侧栏"]');
    const activeCards = sidebar.locator(
      'section[aria-label="进行中线程"] ul li',
    );

    expect(await readExhibitionWindowCount(page)).toBe(1);

    const invalidTargets: unknown[] = [
      { view: 'thread', sessionId: '../escape' },
      { view: 'home', sessionId: 'sess-metrics' },
      { view: 'bogus' },
      { view: 'thread', sessionId: 'x'.repeat(65) },
      { view: 'thread' },
      { view: 'home', extra: 1 },
      { view: 'thread', sessionId: 'bad/slash' },
    ];
    for (const target of invalidTargets) {
      const result = await openExhibitionWindowTarget(page, target);
      expect(result).not.toBeNull();
      expect(result).toEqual({ ok: false, windowCount: 1 });
    }
    expect(filePagesOf(browser).length).toBe(1);

    const opened = await openExhibitionWindowTarget(page, {
      view: 'thread',
      sessionId: 'sess-metrics',
    });
    expect(opened).toEqual({ ok: true, windowCount: 2 });
    const secondPage = await waitForSecondWindow(browser, page);
    const secondConsoleErrors = collectRendererErrors(secondPage);
    await expect(secondPage.locator(APP_ROOT_SELECTOR)).toBeVisible({
      timeout: 30_000,
    });
    await expect(
      secondPage.getByRole('heading', {
        name: '生成 M5-A 对比实验指标汇总与交付报告',
      }),
    ).toBeVisible();
    expect(secondPage.url()).toContain('#session=sess-metrics');

    // The two packaged windows keep independent in-memory demo state.
    const secondCards = secondPage.locator(
      'aside[aria-label="工作区与线程侧栏"] section[aria-label="进行中线程"] ul li',
    );
    await expect(secondCards).toHaveCount(3);
    await secondCards.nth(1).hover();
    await secondPage
      .getByRole('button', {
        name: /暂缓 生成 M5-A 对比实验指标汇总与交付报告/,
      })
      .click();
    await secondPage
      .getByRole('menu', { name: '选择暂缓时长' })
      .getByRole('menuitem', { name: '1 小时后' })
      .click();
    await expect(secondCards).toHaveCount(2);
    await expect(activeCards).toHaveCount(3);

    // Six more windows reach the 8-window cap; the ninth is refused with a toast.
    for (let index = 0; index < 6; index += 1) {
      const result = await openExhibitionWindowTarget(page, { view: 'home' });
      expect(result).not.toBeNull();
      expect(result?.ok).toBe(true);
    }
    expect(await readExhibitionWindowCount(page)).toBe(8);
    await waitForFilePageCount(browser, 8);

    const overflow = await openExhibitionWindowTarget(page, { view: 'home' });
    expect(overflow).toEqual({ ok: false, windowCount: 8 });
    // The toast path lives in the app callback, so exercise the real UI button.
    await sidebar.getByRole('button', { name: '新建独立窗口' }).last().click();
    await expect(page.getByText(/最多同时打开 8 个独立窗口/)).toBeVisible();
    expect(filePagesOf(browser).length).toBe(8);

    const victim =
      filePagesOf(browser).find(
        (candidate) => candidate !== page && candidate !== secondPage,
      ) ?? secondPage;
    await victim.close();
    await waitFor({
      task: 'WINDOW_COUNT_MISMATCH: expected count to drop to 7',
      timeoutMs: 10_000,
      probe: async () =>
        (await readExhibitionWindowCount(page)) === 7 ? true : null,
    });

    expect(secondConsoleErrors, secondConsoleErrors.join('\n')).toEqual([]);
    expect(consoleErrors, consoleErrors.join('\n')).toEqual([]);
  } finally {
    await shutdownExhibition(started);
  }
});

test('offline envelope keeps CSP, file-only resources, and sanitized paths across surfaces', async () => {
  const started = await startExhibition();
  const consoleErrors = collectRendererErrors(started.page);
  const externalRequests: string[] = [];
  try {
    const { page } = started;
    page.on('request', (request) => {
      const url = request.url();
      if (url.startsWith('http://') || url.startsWith('https://'))
        externalRequests.push(url);
    });

    const csp = page.locator('meta[http-equiv="Content-Security-Policy"]');
    await expect(csp).toHaveCount(1);
    await expect(csp).toHaveAttribute('content', EXPECTED_PACKAGED_CSP);

    const sidebar = page.locator('aside[aria-label="工作区与线程侧栏"]');
    await sidebar
      .locator('section[aria-label="进行中线程"] ul li button', {
        hasText: '为会话页新增一键导出 Markdown',
      })
      .first()
      .click();
    await page.keyboard.press('Control+j');
    const terminalInput = page.getByRole('textbox', { name: '终端命令' });
    await terminalInput.fill('pnpm check');
    await terminalInput.press('Enter');
    await terminalInput.fill('git status');
    await terminalInput.press('Enter');

    await page.keyboard.press('Alt+0');
    await page.keyboard.press('Control+k');
    const paletteInput = page.getByRole('textbox', {
      name: '搜索命令或线程',
    });
    await paletteInput.fill('主页');
    await page.keyboard.press('Escape');
    await page.keyboard.press('Alt+,');
    const settings = page.getByRole('dialog', { name: '设置' });
    await expect(settings).toBeVisible();
    await settings.getByRole('radio', { name: '减弱' }).click();
    await page.keyboard.press('Escape');
    await expect(settings).toHaveCount(0);

    await sidebar
      .locator('section[aria-label="进行中线程"] ul li button', {
        hasText: '生成 M5-A 对比实验指标汇总与交付报告',
      })
      .first()
      .click();
    await expect(
      page.getByRole('heading', {
        name: '生成 M5-A 对比实验指标汇总与交付报告',
      }),
    ).toBeVisible();

    const resourceNames = await page.evaluate(() => [
      ...performance.getEntriesByType('navigation').map((entry) => entry.name),
      ...performance.getEntriesByType('resource').map((entry) => entry.name),
    ]);
    const externalResources = resourceNames.filter(
      (name) =>
        !name.startsWith('file:') &&
        !name.startsWith('data:') &&
        !name.startsWith('blob:'),
    );
    expect(externalResources).toEqual([]);
    expect(externalRequests).toEqual([]);

    const content = await page.content();
    // Font assets are injected as absolute file:// URLs inside <style> tags by
    // the webpack asset pipeline; they are not demo data. Strip style tags and
    // keep the no-absolute-path contract for everything the DOM exposes.
    const contentWithoutStyles = content.replace(
      /<style[\s\S]*?<\/style>/gi,
      '<style></style>',
    );
    expect(contentWithoutStyles).not.toContain('C:\\Users\\');
    expect(contentWithoutStyles).not.toContain('D:\\Project\\');
    expect(contentWithoutStyles).not.toContain('C:/Users/');
    expect(contentWithoutStyles).not.toContain('D:/Project/');
    expect(contentWithoutStyles).not.toContain('file:///');
    const bodyText = await page.locator('body').innerText();
    expect(bodyText).not.toMatch(/[A-Za-z]:[\\/]/);
    await expect(page.getByText('展台工作区')).toBeVisible();

    expect(consoleErrors, consoleErrors.join('\n')).toEqual([]);
  } finally {
    await shutdownExhibition(started);
  }
});

test('settings reset restores seed buckets, clears transient surfaces, and returns preferences to defaults', async () => {
  const started = await startExhibition();
  const consoleErrors = collectRendererErrors(started.page);
  try {
    const { page } = started;
    const sidebar = page.locator('aside[aria-label="工作区与线程侧栏"]');
    const activeCards = sidebar.locator(
      'section[aria-label="进行中线程"] ul li',
    );
    const snoozedRows = sidebar.locator('section[aria-label="已暂缓"] ul li');
    const settledRows = sidebar.locator('section[aria-label="已收尾"] ul li');

    await expect(activeCards).toHaveCount(3);
    await activeCards.first().hover();
    await page
      .getByRole('button', { name: /收尾 为会话页新增一键导出 Markdown/ })
      .click();
    await expect(activeCards).toHaveCount(2);

    const sidebarSearch = sidebar.getByRole('textbox', { name: '搜索线程' });
    await sidebarSearch.fill('M5-A');
    await expect(activeCards).toHaveCount(1);
    await activeCards.first().click();
    await expect(
      page.getByRole('heading', {
        name: '生成 M5-A 对比实验指标汇总与交付报告',
      }),
    ).toBeVisible();

    await page.keyboard.press('Control+j');
    await expect(page.locator('section[aria-label="受限终端"]')).toBeVisible();

    await page.keyboard.press('Alt+,');
    const settings = page.getByRole('dialog', { name: '设置' });
    await expect(settings).toBeVisible();
    await settings.getByRole('radio', { name: '快速 0.45×' }).click();
    await settings.getByRole('radio', { name: '减弱' }).click();
    await expect(page.locator('html')).toHaveAttribute('data-motion', 'reduce');

    await settings.getByRole('button', { name: '重置…' }).click();
    await settings.getByRole('button', { name: '确认重置' }).click();
    await expect(settings).toHaveCount(0);

    await expect(
      page.getByRole('heading', {
        name: '今天想推进哪一件事？',
        exact: true,
      }),
    ).toBeVisible();
    await expect(activeCards).toHaveCount(3);
    await expect(snoozedRows).toHaveCount(1);
    await expect(settledRows).toHaveCount(6);
    await expect(sidebarSearch).toHaveValue('');
    await expect(page.locator('section[aria-label="受限终端"]')).toHaveCount(0);
    await expect(page.locator('aside[aria-label="检查器"]')).toHaveCount(0);
    await expect(page.locator('html')).toHaveAttribute('data-motion', 'system');

    await page.getByRole('button', { name: '展台工作区控制' }).click();
    const demoMenu = page.getByRole('menu', { name: '展台工作区控制' });
    await expect(demoMenu).toBeVisible();
    await expect(
      demoMenu.getByRole('radio', { name: '标准', exact: true }),
    ).toHaveAttribute('aria-checked', 'true');
    await page.keyboard.press('Escape');

    expect(consoleErrors, consoleErrors.join('\n')).toEqual([]);
  } finally {
    await shutdownExhibition(started);
  }
});

test('relaunching the same sandbox restores the deterministic exhibition seed', async () => {
  const sandbox = createSandbox();
  const userDataPath = userDataPathFor(sandbox);
  const first = await launchExhibitionApp({
    appData: sandbox.appData,
    logPath: path.join(sandbox.root, 'first.log'),
    userDataPath,
  });
  let firstBrowser: Browser | null = null;
  try {
    const connection = await connectExhibition(first.port);
    firstBrowser = connection.browser;
    const page = connection.page;
    const errors = collectRendererErrors(page);
    const sidebar = page.locator('aside[aria-label="工作区与线程侧栏"]');
    const activeCards = sidebar.locator(
      'section[aria-label="进行中线程"] ul li',
    );
    await expect(activeCards).toHaveCount(3);

    const firstRow = activeCards.first().locator('button').first();
    await firstRow.focus();
    await firstRow.press('F2');
    const renameInput = sidebar.getByRole('textbox', { name: '线程标题' });
    await expect(renameInput).toBeVisible();
    await renameInput.fill('重启前改名线程');
    await renameInput.press('Enter');
    await expect(sidebar.getByText('重启前改名线程')).toBeVisible();

    await activeCards.first().hover();
    await page.getByRole('button', { name: /暂缓 重启前改名线程/ }).click();
    await page
      .getByRole('menu', { name: '选择暂缓时长' })
      .getByRole('menuitem', { name: '1 小时后' })
      .click();
    await expect(activeCards).toHaveCount(2);
    expect(errors, errors.join('\n')).toEqual([]);

    await firstBrowser.close().catch(() => undefined);
    firstBrowser = null;
    await stopChild(first.child);

    const second = await launchExhibitionApp({
      appData: sandbox.appData,
      logPath: path.join(sandbox.root, 'second.log'),
      userDataPath,
    });
    let secondBrowser: Browser | null = null;
    try {
      const secondConnection = await connectExhibition(second.port);
      secondBrowser = secondConnection.browser;
      const secondPage = secondConnection.page;
      const secondErrors = collectRendererErrors(secondPage);

      await expect(
        secondPage.getByRole('heading', {
          name: '今天想推进哪一件事？',
          exact: true,
        }),
      ).toBeVisible();
      const freshSidebar = secondPage.locator(
        'aside[aria-label="工作区与线程侧栏"]',
      );
      await expect(
        freshSidebar.locator('section[aria-label="进行中线程"] ul li'),
      ).toHaveCount(3);
      await expect(
        freshSidebar.locator('section[aria-label="已暂缓"] ul li'),
      ).toHaveCount(1);
      await expect(
        freshSidebar.locator('section[aria-label="已收尾"] ul li'),
      ).toHaveCount(6);
      await expect(freshSidebar.getByText('重启前改名线程')).toHaveCount(0);
      await expect(
        freshSidebar.getByRole('textbox', { name: '搜索线程' }),
      ).toHaveValue('');
      await expect(secondPage.locator('html')).toHaveAttribute(
        'data-motion',
        'system',
      );
      expect(secondErrors, secondErrors.join('\n')).toEqual([]);

      await secondBrowser.close().catch(() => undefined);
      secondBrowser = null;
    } finally {
      if (secondBrowser !== null)
        await secondBrowser.close().catch(() => undefined);
      await closeExhibitionApp(second);
    }
  } finally {
    if (firstBrowser !== null)
      await firstBrowser.close().catch(() => undefined);
    await closeExhibitionApp(first);
    rmSync(sandbox.root, { force: true, recursive: true });
  }
});
