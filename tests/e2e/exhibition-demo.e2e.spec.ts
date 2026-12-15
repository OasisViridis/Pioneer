import {
  execFileSync,
  spawn,
  spawnSync,
  type ChildProcess,
} from 'node:child_process';
import {
  createWriteStream,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
  type WriteStream,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import {
  chromium,
  expect,
  test,
  type Browser,
  type Page,
  type TestInfo,
} from '@playwright/test';

/**
 * Issue #M3 exhibition offline demo. `forge.exhibition.config.ts` disables the
 * `EnableNodeCliInspectArguments` fuse, so `_electron.launch()` times out on the
 * packaged executable. This suite mirrors `packaged-acceptance.e2e.spec.ts`:
 * spawn the shipped EXE with `--remote-debugging-port=0`, read the isolated
 * profile's `DevToolsActivePort`, and attach over CDP.
 *
 * `pnpm exhibition:portable` must build the portable directory first. Every run
 * uses its own temporary APPDATA so the real `%APPDATA%\Pioneer Exhibition` is
 * never touched.
 *
 * 本套件验证打包后的独立展览渲染器、T3 Code 单窗口主机、独立多窗口 IPC 与离线演示交互闭环。
 */

const repositoryRoot = process.cwd();
const portableDirectory = path.join(
  repositoryRoot,
  'apps',
  'desktop',
  'out-exhibition',
  'Pioneer Exhibition-win32-x64',
);
const exhibitionExecutablePath = path.join(
  portableDirectory,
  'PioneerExhibition.exe',
);
const resetDataScript = path.join(
  repositoryRoot,
  'tools',
  'exhibition',
  'reset-data.mjs',
);
const resetBatchPath = path.join(portableDirectory, '重置演示数据.bat');

const cdpStartupTimeoutMs = 45_000;
const windowTimeoutMs = 60_000;

const delay = (ms: number): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, ms);
  });

const describeError = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

const dropInheritedVariables = (environment: NodeJS.ProcessEnv): void => {
  for (const name of Object.keys(environment)) {
    if (name === 'ELECTRON_RUN_AS_NODE' || name.startsWith('PIONEER_')) {
      Reflect.deleteProperty(environment, name);
    }
  }
};

interface WaitOptions<T> {
  task: string;
  timeoutMs: number;
  probe: () => Promise<T | null> | T | null;
}

const waitFor = async <T>(options: WaitOptions<T>): Promise<T> => {
  const deadline = Date.now() + options.timeoutMs;
  while (Date.now() < deadline) {
    const value = await options.probe();
    if (value !== null) return value;
    await delay(200);
  }
  throw new Error(
    `${options.task}: no result within ${String(options.timeoutMs)} ms`,
  );
};

interface ExhibitionApp {
  child: ChildProcess;
  port: number;
  logStream: WriteStream;
}

interface Sandbox {
  root: string;
  appData: string;
}

const createSandbox = (): Sandbox => {
  const root = mkdtempSync(path.join(tmpdir(), 'pioneer-exhibition-e2e-'));
  const appData = path.join(root, 'appdata');
  mkdirSync(appData, { recursive: true });
  return { root, appData };
};

const readDevToolsPort = (userDataPath: string): number | null => {
  const activePortPath = path.join(userDataPath, 'DevToolsActivePort');
  if (!existsSync(activePortPath)) return null;
  const [firstLine] = readFileSync(activePortPath, 'utf-8').split(/\r?\n/);
  const port = Number(firstLine);
  return Number.isInteger(port) && port > 0 && port <= 65_535 ? port : null;
};

const waitForDevToolsPort = (userDataPath: string): Promise<number> =>
  waitFor({
    task: `CDP_UNAVAILABLE: ${path.join(userDataPath, 'DevToolsActivePort')} never appeared`,
    timeoutMs: cdpStartupTimeoutMs,
    probe: () => readDevToolsPort(userDataPath),
  });

const waitForDevToolsEndpoint = (port: number): Promise<true> =>
  waitFor({
    task: `CDP_UNAVAILABLE: http://127.0.0.1:${String(port)}/json/version never answered`,
    timeoutMs: cdpStartupTimeoutMs,
    probe: async () => {
      try {
        const response = await fetch(
          `http://127.0.0.1:${String(port)}/json/version`,
        );
        return response.ok ? true : null;
      } catch {
        return null;
      }
    },
  });

const closeStream = (stream: WriteStream): Promise<void> =>
  new Promise((resolve) => {
    stream.end(() => {
      resolve();
    });
  });

const stopChild = async (child: ChildProcess): Promise<void> => {
  const { pid } = child;
  if (pid === undefined) return;
  const alreadyExited = child.exitCode !== null || child.signalCode !== null;
  try {
    execFileSync('taskkill', ['/PID', String(pid), '/T', '/F'], {
      stdio: 'ignore',
    });
  } catch {
    // taskkill reports a missing process; the wait below confirms the result.
  }
  if (!alreadyExited) {
    await Promise.race([
      new Promise<void>((resolve) => {
        child.once('exit', () => {
          resolve();
        });
      }),
      delay(15_000),
    ]);
  }
  await waitFor<true>({
    task: `PROCESS_LEAK: packaged exhibition process ${String(pid)} is still running`,
    timeoutMs: 15_000,
    probe: () => {
      try {
        process.kill(pid, 0);
        return null;
      } catch {
        return true;
      }
    },
  });
};

const launchExhibitionApp = async (options: {
  appData: string;
  logPath: string;
  userDataPath: string;
}): Promise<ExhibitionApp> => {
  const environment: NodeJS.ProcessEnv = { ...process.env };
  dropInheritedVariables(environment);
  environment.APPDATA = options.appData;

  const logStream = createWriteStream(options.logPath, { flags: 'w' });
  const child = spawn(exhibitionExecutablePath, ['--remote-debugging-port=0'], {
    env: environment,
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true,
  });
  child.stdout.pipe(logStream);
  child.stderr.pipe(logStream);
  const spawnFailure = new Promise<never>((_resolve, reject) => {
    child.once('error', (error) => {
      reject(new Error(`SPAWN_FAILED: ${describeError(error)}`));
    });
  });
  try {
    const port = await Promise.race([
      waitForDevToolsPort(options.userDataPath),
      spawnFailure,
    ]);
    return { child, port, logStream };
  } catch (error) {
    await stopChild(child).catch(() => undefined);
    await closeStream(logStream);
    throw error;
  }
};

const filePagesOf = (browser: Browser): Page[] =>
  browser
    .contexts()
    .flatMap((context) => context.pages())
    .filter((page) => page.url().startsWith('file:'));

const findExhibitionWindow = (browser: Browser): Promise<Page> =>
  waitFor<Page>({
    task: 'WINDOW_NOT_READY: no packaged exhibition window appeared',
    timeoutMs: windowTimeoutMs,
    probe: () => {
      const windows = filePagesOf(browser);
      if (windows.length > 1) {
        throw new Error(
          `AMBIGUOUS_WINDOW: ${windows.map((page) => page.url()).join(', ')}`,
        );
      }
      const [page] = windows;
      return page ?? null;
    },
  });

const waitForSecondWindow = (
  browser: Browser,
  primaryPage: Page,
): Promise<Page> =>
  waitFor<Page>({
    task: 'SECONDARY_WINDOW_NOT_READY: expected second Electron BrowserWindow',
    timeoutMs: 25_000,
    probe: () => {
      const windows = filePagesOf(browser);
      if (windows.length < 2) return null;
      return windows.find((candidate) => candidate !== primaryPage) ?? null;
    },
  });

interface ExhibitionWindowBridge {
  getWindowCount?: () => Promise<number>;
}

const readExhibitionWindowCount = async (page: Page): Promise<number> =>
  page.evaluate(async () => {
    const host = window as unknown as {
      pioneerExhibition?: ExhibitionWindowBridge;
    };
    return host.pioneerExhibition?.getWindowCount
      ? await host.pioneerExhibition.getWindowCount()
      : -1;
  });

const setDemoSpeed = async (
  page: Page,
  label: '慢' | '标准' | '快',
): Promise<void> => {
  const trigger = page.getByRole('button', { name: '展台工作区控制' });
  await trigger.click();
  const menu = page.getByRole('menu', { name: '展台工作区控制' });
  await expect(menu).toBeVisible();
  await menu.getByRole('radio', { name: label, exact: true }).click();
  await page.keyboard.press('Escape');
  await expect(menu).toHaveCount(0);
};

const collectRendererErrors = (page: Page): string[] => {
  const errors: string[] = [];
  page.on('console', (message) => {
    if (message.type() !== 'error') return;
    const text = message.text();
    // The reviewed packaged CSP is delivered through a <meta> tag; Chromium
    // always warns that frame-ancestors is ignored there. Every other error is
    // a real renderer failure.
    if (
      text.includes(
        "The Content Security Policy directive 'frame-ancestors' is ignored when delivered via a <meta> element.",
      )
    ) {
      return;
    }
    errors.push(`console: ${text}`);
  });
  page.on('pageerror', (error) => {
    errors.push(`pageerror: ${describeError(error)}`);
  });
  return errors;
};

const attachScreenshot = async (
  testInfo: TestInfo,
  page: Page,
  name: string,
): Promise<void> => {
  const screenshot = await page.screenshot();
  await testInfo.attach(name, { body: screenshot, contentType: 'image/png' });
};

test('packaged exhibition demo completes T3 Code inbox triage, dynamic right inspector, and real multi-window flows', async ({}, testInfo) => {
  expect(
    existsSync(exhibitionExecutablePath),
    `missing packaged executable: ${exhibitionExecutablePath}. Run \`pnpm exhibition:portable\` first.`,
  ).toBe(true);

  const sandbox = createSandbox();
  const userDataPath = path.join(sandbox.appData, 'Pioneer Exhibition');
  const logPath = path.join(sandbox.root, 'exhibition.log');

  let app: ExhibitionApp | null = null;
  let browser: Browser | null = null;
  let consoleErrors: string[] = [];

  try {
    app = await launchExhibitionApp({
      appData: sandbox.appData,
      logPath,
      userDataPath,
    });
    await waitForDevToolsEndpoint(app.port);
    browser = await chromium.connectOverCDP(
      `http://127.0.0.1:${String(app.port)}`,
      { timeout: 30_000 },
    );
    const page = await findExhibitionWindow(browser);
    page.setDefaultTimeout(10_000);
    consoleErrors = collectRendererErrors(page);

    const appRoot = page.locator(
      'div[data-exhibition-build="pioneer-exhibition-renderer:v1"]',
    );
    await expect(appRoot).toBeVisible({ timeout: 30_000 });
    await expect(
      page.getByRole('heading', { name: '今天想推进哪一件事？', exact: true }),
    ).toBeVisible();
    await expect(
      page.locator('section[aria-label="工作区项目"] article'),
    ).toHaveCount(4);

    // Zero browser-style tabs, floating pet, or in-window split panes.
    await expect(
      page.locator(
        '.tab-strip, .exhibition-tabs, .exhibition-titlebar, .exhibition-statusbar, .exhibition-pet, .pi-pane, .pi-pane__splitter',
      ),
    ).toHaveCount(0);
    await expect(page.getByRole('tab')).toHaveCount(0);

    // T3 Code Inbox sidebar: "主页" primary nav, 3 active cards, 1 snoozed, 6 settled.
    const sidebar = page.locator('aside[aria-label="工作区与线程侧栏"]');
    await expect(sidebar).toBeVisible();
    await expect(
      sidebar.getByRole('button', { name: '展台工作区控制' }),
    ).toHaveText(/展台工作区/);
    await expect(
      sidebar.locator('nav[aria-label="主导航"] button', { hasText: '主页' }),
    ).toHaveAttribute('aria-current', 'page');
    await expect(sidebar).not.toContainText('海报墙');
    const activeCards = sidebar.locator(
      'section[aria-label="进行中线程"] ul li',
    );
    const snoozedRows = sidebar.locator('section[aria-label="已暂缓"] ul li');
    const settledRows = sidebar.locator('section[aria-label="已收尾"] ul li');
    await expect(activeCards).toHaveCount(3);
    await expect(snoozedRows).toHaveCount(1);
    await expect(settledRows).toHaveCount(6);

    const initialContent = await page.content();
    expect(initialContent).not.toContain('C:\\Users\\');
    expect(initialContent).not.toContain('D:\\Project\\');

    // Verify preload multi-window bridge starts at 1 window.
    const initialWindowCount = await readExhibitionWindowCount(page);
    expect(initialWindowCount).toBe(1);

    // Speed up streaming & verification for deterministic timing.
    await setDemoSpeed(page, '快');

    // Inline sidebar search filters active cards and clears cleanly.
    const sidebarSearch = sidebar.getByRole('textbox', {
      name: '搜索线程',
    });
    await sidebarSearch.fill('M5-A');
    await expect(activeCards).toHaveCount(1);
    await sidebar.getByRole('button', { name: '清除搜索' }).click();
    await expect(activeCards).toHaveCount(3);

    // Workspace grouping toggle switches between mixed inbox and grouped view.
    const groupingBtn = sidebar.getByRole('button', { name: '按工作区分组' });
    await groupingBtn.click();
    await expect(groupingBtn).toHaveAttribute('aria-pressed', 'true');
    await expect(
      sidebar.locator(
        'section[aria-label="进行中线程"] button[aria-expanded]',
        {
          hasText: 'Pioneer-Desktop',
        },
      ),
    ).toBeVisible();
    await groupingBtn.click();
    await expect(groupingBtn).toHaveAttribute('aria-pressed', 'false');

    // Triage snooze + single-step undo on a 3-line thread card.
    const secondCard = activeCards.nth(1);
    await secondCard.hover();
    await secondCard
      .getByRole('button', {
        name: /暂缓 生成 M5-A 对比实验指标汇总与交付报告/,
      })
      .click();
    const snoozeMenu = page.getByRole('menu', { name: '选择暂缓时长' });
    await expect(snoozeMenu).toBeVisible();
    await snoozeMenu.getByRole('menuitem', { name: '1 小时后' }).click();
    await expect(activeCards).toHaveCount(2);
    await expect(snoozedRows).toHaveCount(2);
    await sidebar.getByRole('button', { name: '撤回', exact: true }).click();
    await expect(activeCards).toHaveCount(3);
    await expect(snoozedRows).toHaveCount(1);

    // Scenario 1: open thread -> history back/forward -> step toggle -> approval deny/recheck/approve -> dynamic 440px Diff & deliver.
    await sidebar
      .locator('section[aria-label="进行中线程"] ul li button', {
        hasText: '为会话页新增一键导出 Markdown',
      })
      .first()
      .click();
    await expect(
      page.getByRole('heading', { name: '为会话页新增一键导出 Markdown' }),
    ).toBeVisible();
    const inspector = page.locator('aside[aria-label="检查器"]');
    await expect(inspector).toHaveCount(0);

    // History Back -> Home -> Forward back to Scenario 1.
    const backBtn = sidebar.getByRole('button', { name: '后退' });
    const forwardBtn = sidebar.getByRole('button', { name: '前进' });
    await expect(backBtn).toBeEnabled();
    await backBtn.click();
    await expect(
      page.getByRole('heading', { name: '今天想推进哪一件事？', exact: true }),
    ).toBeVisible();
    await expect(forwardBtn).toBeEnabled();
    await forwardBtn.click();
    await expect(
      page.getByRole('heading', { name: '为会话页新增一键导出 Markdown' }),
    ).toBeVisible();

    const runToggle = page
      .locator('li[aria-label] > button[aria-expanded]')
      .first();
    const expandedBefore = await runToggle.getAttribute('aria-expanded');
    await runToggle.click();
    await expect(runToggle).toHaveAttribute(
      'aria-expanded',
      expandedBefore === 'true' ? 'false' : 'true',
    );
    await runToggle.click();
    await expect(runToggle).toHaveAttribute(
      'aria-expanded',
      expandedBefore ?? 'false',
    );

    const approval = page.getByRole('group', { name: '就地授权' });
    await expect(approval).toBeVisible();
    await expect(approval).toContainText('允许写入这个文件吗？');
    const approvalBorderCheck = await approval.evaluate((element) => {
      const style = window.getComputedStyle(element);
      const before = window.getComputedStyle(element, '::before');
      return {
        left: style.borderLeftWidth,
        top: style.borderTopWidth,
        beforeContent: before.content,
      };
    });
    expect(approvalBorderCheck).toEqual({
      left: '0px',
      top: '0px',
      beforeContent: 'none',
    });

    // Deny -> Recheck -> Approve flow.
    await approval.getByRole('button', { name: /拒绝/ }).click();
    await expect(page.getByText(/已拒绝，保留讨论/)).toBeVisible();
    await page.getByRole('button', { name: '重新核查' }).click();
    await expect(approval).toBeVisible();

    await approval.getByRole('button', { name: /允许本次/ }).click();
    await expect(page.getByText(/已允许本次/)).toBeVisible();
    const threadHeader = page.locator('main header').filter({
      has: page.getByRole('heading', {
        name: '为会话页新增一键导出 Markdown',
      }),
    });
    await expect(threadHeader).toContainText('待验收', { timeout: 20_000 });

    // Slim 440px dynamic right panel: clicking +N -M opens ONLY the "改动 Diff" tab.
    await threadHeader
      .getByRole('button', { name: '改动', exact: true })
      .click();
    await expect(inspector).toBeVisible();
    const inspectorBox = await inspector.boundingBox();
    expect(inspectorBox).not.toBeNull();
    if (inspectorBox !== null) {
      expect(inspectorBox.width).toBeGreaterThanOrEqual(420);
      expect(inspectorBox.width).toBeLessThanOrEqual(460);
    }
    await expect(inspector.getByRole('tab')).toHaveCount(1);
    await expect(
      inspector.getByRole('tab', { name: /改动 Diff/ }),
    ).toBeVisible();

    const diffArea = inspector.locator('[aria-label="改动"]');
    await expect(diffArea).toBeVisible();
    const diffAccordions = diffArea.locator('ul li button[aria-expanded]');
    expect(await diffAccordions.count()).toBeGreaterThan(0);
    if (
      (await diffAccordions.first().getAttribute('aria-expanded')) === 'false'
    ) {
      await diffAccordions.first().click();
    }
    await expect(
      diffArea.locator('span', { hasText: /^\+$/ }).first(),
    ).toBeVisible();
    await expect(
      diffArea.locator('span', { hasText: /^−$/ }).first(),
    ).toBeVisible();
    await diffArea.getByRole('radio', { name: '并排' }).click();
    await expect(diffArea.getByRole('radio', { name: '并排' })).toHaveAttribute(
      'aria-checked',
      'true',
    );
    await diffArea.getByRole('radio', { name: '行内' }).click();

    // Open "验收交付" on demand via the + menu & run live auto-verify countdown -> manual -> deliver v1.
    await inspector.getByRole('button', { name: '添加面板' }).click();
    await page
      .getByRole('menu', { name: '检查器面板列表' })
      .locator('button', { hasText: '验收交付' })
      .click();
    await expect(inspector.getByRole('tab')).toHaveCount(2);
    await expect(
      inspector.getByRole('tab', { name: /验收交付/ }),
    ).toBeVisible();

    await inspector.getByRole('button', { name: '执行自动验收' }).click();
    await expect(inspector.getByRole('button', { name: '已通过' })).toBeVisible(
      {
        timeout: 20_000,
      },
    );
    await inspector.locator('input[type="checkbox"]').first().check();
    const confirmDeliver = inspector.getByRole('button', {
      name: /生成交付 v1/,
    });
    await expect(confirmDeliver).toBeEnabled();
    await confirmDeliver.click();
    await expect(threadHeader).toContainText('已交付 v1');

    // Close dynamic diff tab -> only 1 tab remains.
    await inspector.getByRole('button', { name: '关闭 改动 Diff' }).click();
    await expect(inspector.getByRole('tab')).toHaveCount(1);

    // Scenario 2: pre-opened preview tab, M5-A single centered bar for "Token 节省率", and real second OS window.
    await sidebar
      .locator('section[aria-label="进行中线程"] ul li button', {
        hasText: '生成 M5-A 对比实验指标汇总与交付报告',
      })
      .first()
      .click();
    await expect(inspector).toBeVisible();
    await expect(inspector.getByRole('tab')).toHaveCount(1);
    await expect(inspector.getByRole('tab', { name: /预览/ })).toBeVisible();
    const metricsTable = inspector.locator('table');
    await expect(metricsTable).toBeVisible();
    await expect(metricsTable.locator('thead th')).toHaveCount(4);
    await expect(metricsTable.locator('thead')).toContainText('对照组');

    // M5-A fix: "Token 节省率" has no baseline, so only 1 centered bar renders (zero placeholder baseline bar).
    const firstBarSlot = inspector.locator('div.flex-col.justify-end').first();
    await expect(firstBarSlot.locator('span[title]')).toHaveCount(2);
    const tokenBarSlot = inspector.locator('div.flex-col.justify-end', {
      hasText: 'Token 节省率',
    });
    await expect(tokenBarSlot).toBeVisible();
    await expect(tokenBarSlot.locator('span[title^="实验组"]')).toHaveCount(1);
    await expect(tokenBarSlot.locator('span[title^="对照组"]')).toHaveCount(0);

    // Open a real independent Electron window for Scenario 2 via the header button.
    await page.locator('[data-testid="open-in-new-window"]').click();
    const secondPage = await waitForSecondWindow(browser, page);
    const secondConsoleErrors = collectRendererErrors(secondPage);
    await expect(
      secondPage.locator(
        'div[data-exhibition-build="pioneer-exhibition-renderer:v1"]',
      ),
    ).toBeVisible({ timeout: 30_000 });
    expect(secondPage.url()).toContain('#session=sess-metrics');
    await expect(
      secondPage.getByRole('heading', {
        name: '生成 M5-A 对比实验指标汇总与交付报告',
      }),
    ).toBeVisible();
    await expect(secondPage.locator('table')).toBeVisible();

    expect(filePagesOf(browser).length).toBe(2);
    const dualWindowCount = await readExhibitionWindowCount(page);
    expect(dualWindowCount).toBe(2);

    // State isolation: switching primary window to Home leaves secondPage on Scenario 2.
    await page.keyboard.press('Alt+0');
    await expect(
      page.getByRole('heading', { name: '今天想推进哪一件事？', exact: true }),
    ).toBeVisible();
    await expect(
      secondPage.getByRole('heading', {
        name: '生成 M5-A 对比实验指标汇总与交付报告',
      }),
    ).toBeVisible();

    // Close secondary window and confirm window count returns to 1.
    await secondPage.close();
    await waitFor({
      task: 'WINDOW_COUNT_MISMATCH: expected count to drop back to 1 after closing second window',
      timeoutMs: 10_000,
      probe: async () => {
        const count = await readExhibitionWindowCount(page);
        return count === 1 ? true : null;
      },
    });
    expect(secondConsoleErrors, secondConsoleErrors.join('\n')).toEqual([]);

    // Scenario 3: read-only boundary, capabilities panel, narrow floating Inspector sheet, and Terminal.
    await sidebar
      .locator('section[aria-label="进行中线程"] ul li button', {
        hasText: '整理本月会议纪要与待办清单',
      })
      .first()
      .click();
    await page.getByRole('button', { name: '检查器', exact: true }).click();
    await expect(inspector).toBeVisible();
    await inspector.getByRole('button', { name: '添加面板' }).click();
    await page
      .getByRole('menu', { name: '检查器面板列表' })
      .locator('button', { hasText: '能力与授权' })
      .click();
    await expect(
      inspector.locator('li', { hasText: '沙箱写入' }),
    ).toContainText('已锁定');

    // Narrow-window (~920x760) switches Inspector to a floating sheet over conversation.
    await page.setViewportSize({ width: 920, height: 760 });
    const sheetBackdrop = page.locator(
      'button[aria-label="收起检查器"][tabindex="-1"]',
    );
    await expect(sheetBackdrop).toBeVisible();
    const sheetPosition = await inspector.evaluate(
      (element) => window.getComputedStyle(element).position,
    );
    expect(sheetPosition).toBe('absolute');
    await sheetBackdrop.click({ position: { x: 24, y: 80 } });
    await expect(inspector).toHaveCount(0);
    await page.setViewportSize({ width: 1440, height: 900 });

    const composerInput = page.getByRole('textbox', { name: '输入消息' });
    await composerInput.fill('请帮我直接修改这个文件');
    await page.getByRole('button', { name: '发送消息' }).click();
    await expect(page.getByText('只读策略已拦截写入请求')).toBeVisible();
    await expect(page.getByRole('group', { name: '就地授权' })).toHaveCount(0);

    const terminal = page.locator('section[aria-label="受限终端"]');
    if ((await terminal.count()) === 0) {
      await page.keyboard.press('Control+j');
    }
    await expect(terminal).toBeVisible();
    await expect(terminal).toHaveCSS('background-color', 'rgb(21, 26, 35)');
    const terminalInput = terminal.getByRole('textbox', { name: '终端命令' });
    await terminalInput.fill('help');
    await terminalInput.press('Enter');
    await expect(terminal).toContainText('允许的命令：');
    await terminalInput.fill('pnpm check');
    await terminalInput.press('Enter');
    await expect(terminal).toContainText(
      '检查完成：类型校验、契约测试与核心集成用例全部通过。',
    );
    await terminalInput.fill('rm -rf /');
    await terminalInput.press('Enter');
    await expect(terminal).toContainText('已拦截');
    await expect(terminal).toContainText('已拒绝');
    await expect(terminal).toContainText('只读工作区已禁止执行');

    await page.keyboard.press('Control+j');
    await expect(terminal).toHaveCount(0);
    await page.keyboard.press('Control+j');
    await expect(terminal).toBeVisible();

    // Collapse sidebar and verify expand button avoids header overlap.
    await page.keyboard.press('Control+b');
    await expect(sidebar).toHaveCount(0);
    const floatingExpand = page.getByRole('button', { name: '展开侧栏' });
    await expect(floatingExpand).toBeVisible();
    await page.keyboard.press('Control+b');
    await expect(sidebar).toBeVisible();

    // Global: command palette (Ctrl+K) with Home & New Window commands (zero split commands).
    await page.keyboard.press('Control+k');
    const palette = page.getByRole('dialog', { name: '命令面板' });
    await expect(palette).toBeVisible();
    const paletteInput = palette.getByRole('textbox', {
      name: '搜索命令或线程',
    });
    const paletteList = palette.getByRole('listbox');
    await expect(paletteList).not.toContainText('在分屏打开');
    await paletteInput.fill('主页');
    await expect(paletteList).toContainText('返回主页');
    await expect(paletteList).toContainText('在新窗口打开主页');
    await paletteInput.fill('重置');
    await palette.getByRole('option', { name: /重置工作区状态/ }).click();
    await expect(palette).toContainText('恢复全部工作区与线程到初始状态？');
    await palette.getByRole('button', { name: '取消' }).click();
    await expect(palette).not.toContainText('恢复全部工作区与线程到初始状态？');
    await page.keyboard.press('Escape');
    await expect(palette).toHaveCount(0);

    // Global: Settings modal (Alt+,).
    await page.keyboard.press('Alt+,');
    const settingsDialog = page.getByRole('dialog', { name: '设置' });
    await expect(settingsDialog).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(settingsDialog).toHaveCount(0);

    // Global: inbox 1-hour snooze.
    await sidebar.getByRole('button', { name: '收件箱' }).click();
    const inbox = page.getByRole('dialog', { name: '收件箱' });
    await expect(inbox).toBeVisible();
    await inbox.locator('.group').first().hover();
    await inbox.getByRole('button', { name: '1 小时后提醒' }).first().click();
    await expect(inbox).toContainText('已暂缓 · 2');
    await inbox.getByRole('button', { name: '关闭收件箱' }).click();
    await expect(inbox).toHaveCount(0);

    // Global: two-step reset via corner badge restores Home poster wall & initial scripts.
    await sidebar.getByRole('button', { name: '展台工作区控制' }).click();
    const demoMenu = page.getByRole('menu', { name: '展台工作区控制' });
    await expect(demoMenu).toBeVisible();
    await demoMenu.getByRole('button', { name: /重置工作区状态/ }).click();
    await expect(demoMenu).toContainText('确认恢复初始状态？');
    await demoMenu.getByRole('button', { name: '重置', exact: true }).click();
    await expect(
      page.getByRole('heading', { name: '今天想推进哪一件事？', exact: true }),
    ).toBeVisible();
    await expect(
      page.locator('section[aria-label="工作区项目"] article'),
    ).toHaveCount(4);
    await expect(page.getByRole('tab')).toHaveCount(0);

    const finalContent = await page.content();
    expect(finalContent).not.toContain('C:\\Users\\');
    expect(finalContent).not.toContain('D:\\Project\\');

    await attachScreenshot(testInfo, page, 'exhibition-home.png');

    expect(consoleErrors, consoleErrors.join('\n')).toEqual([]);
  } finally {
    if (browser !== null) await browser.close().catch(() => undefined);
    if (app !== null) {
      await stopChild(app.child).catch(() => undefined);
      await closeStream(app.logStream);
    }
    rmSync(sandbox.root, { force: true, recursive: true });
  }
});

test('the reset tool and portable reset batch clear only the sandbox data directory', () => {
  expect(existsSync(resetDataScript)).toBe(true);
  expect(
    existsSync(resetBatchPath),
    `missing portable reset batch: ${resetBatchPath}. Run \`pnpm exhibition:portable\` first.`,
  ).toBe(true);

  const sandbox = createSandbox();
  const dataPath = path.join(sandbox.appData, 'Pioneer Exhibition');

  try {
    mkdirSync(dataPath, { recursive: true });
    writeFileSync(path.join(dataPath, 'marker.txt'), 'demo', 'utf-8');

    execFileSync(process.execPath, [resetDataScript, '--purge'], {
      env: { ...process.env, APPDATA: sandbox.appData },
      stdio: 'pipe',
    });
    expect(existsSync(dataPath)).toBe(false);

    mkdirSync(dataPath, { recursive: true });
    writeFileSync(path.join(dataPath, 'marker.txt'), 'demo', 'utf-8');

    const batch = spawnSync('cmd.exe', ['/c', resetBatchPath], {
      env: { ...process.env, APPDATA: sandbox.appData },
      encoding: 'utf-8',
      input: '\r\n',
      timeout: 30_000,
      windowsHide: true,
    });
    expect(batch.error).toBeUndefined();
    expect(batch.status, batch.stderr).toBe(0);
    expect(existsSync(dataPath)).toBe(false);

    const backups = readdirSync(sandbox.appData).filter((name) =>
      name.startsWith('Pioneer Exhibition.backup-'),
    );
    expect(backups.length).toBeGreaterThan(0);
    for (const backup of backups) {
      expect(existsSync(path.join(sandbox.appData, backup, 'marker.txt'))).toBe(
        true,
      );
    }
  } finally {
    rmSync(sandbox.root, { force: true, recursive: true });
  }
});
