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
 * 本套件验证打包后的独立展览渲染器与离线演示交互闭环，不作为主进程→preload→
 * 渲染进程 IPC 证据。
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

const findExhibitionWindow = (browser: Browser): Promise<Page> =>
  waitFor<Page>({
    task: 'WINDOW_NOT_READY: no packaged exhibition window appeared',
    timeoutMs: windowTimeoutMs,
    probe: () => {
      const windows = browser
        .contexts()
        .flatMap((context) => context.pages())
        .filter((page) => page.url().startsWith('file:'));
      if (windows.length > 1) {
        throw new Error(
          `AMBIGUOUS_WINDOW: ${windows.map((page) => page.url()).join(', ')}`,
        );
      }
      const [page] = windows;
      return page ?? null;
    },
  });

const setDemoSpeed = async (page: Page, label: string): Promise<void> => {
  await page.locator('.pi-sidebar__foot .pi-badge').click();
  const popover = page.locator('.pi-badge-popover');
  await expect(popover).toBeVisible();
  await popover.getByRole('button', { name: label }).click();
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

test('packaged exhibition demo completes the T3 Code redesign flows, split panes, and global interactions', async ({}, testInfo) => {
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

    await expect(page.locator('.pi-app')).toBeVisible({ timeout: 30_000 });
    await expect(page.locator('.pi-app')).toHaveAttribute(
      'data-exhibition-build',
      'pioneer-exhibition-renderer:v1',
    );
    await expect(page.locator('.pi-home')).toBeVisible();
    await expect(page.locator('.pi-poster')).toHaveCount(4);
    await expect(
      page.getByRole('heading', { name: '从哪个项目继续？', exact: true }),
    ).toBeVisible();

    // T3 Code layout: no browser-style top tab strip, statusbar, or floating pet.
    await expect(page.locator('.tab-strip')).toHaveCount(0);
    await expect(page.locator('.exhibition-tabs')).toHaveCount(0);
    await expect(page.locator('.exhibition-titlebar')).toHaveCount(0);
    await expect(page.locator('.exhibition-statusbar')).toHaveCount(0);
    await expect(page.locator('.exhibition-pet')).toHaveCount(0);
    await expect(page.getByRole('tab')).toHaveCount(0);

    const sidebar = page.locator('.pi-sidebar');
    await expect(sidebar).toBeVisible();
    await expect(sidebar.locator('.pi-badge')).toHaveText(/离线演示模式/);

    const initialContent = await page.content();
    expect(initialContent).not.toContain('C:\\Users\\');
    expect(initialContent).not.toContain('D:\\Project\\');

    // Speed up streaming & verification for deterministic timing.
    await setDemoSpeed(page, '快速 0.45x');

    // Workflow sidebar collapse & expand via Ctrl+B and inline button.
    await page.keyboard.press('Control+b');
    await expect(sidebar).toHaveCount(0);
    const inlineExpand = page.getByRole('button', { name: '展开侧栏' });
    await expect(inlineExpand).toBeVisible();
    await inlineExpand.click();
    await expect(sidebar).toBeVisible();

    // Script 1: inline permission -> streaming -> inspector diff -> verify -> deliver v1.
    await sidebar
      .locator('.pi-threads .pi-thread__open', {
        hasText: '修复权限卡焦点与键盘快捷响应',
      })
      .click();
    await expect(page.locator('.tw-root')).toBeVisible();

    const stepSummary = page.locator('.tw-steps__row').first();
    await expect(stepSummary).toHaveAttribute('aria-expanded', 'false');
    await stepSummary.click();
    await expect(page.locator('.tw-steps__list')).toBeVisible();
    await stepSummary.click();
    await expect(page.locator('.tw-steps__list')).toHaveCount(0);

    const approval = page.locator('.tw-approval');
    await expect(approval).toBeVisible();
    await approval.getByRole('button', { name: /允许本次/ }).click();
    await expect(page.locator('.tw-header .tw-status')).toContainText(
      '待验收',
      { timeout: 20_000 },
    );
    await expect(page.locator('.tw-audit--approved-once')).toBeVisible();

    await page
      .locator('.tw-header')
      .getByRole('button', { name: '改动' })
      .click();
    const inspector = page.locator('.tw-inspector');
    await expect(inspector).toBeVisible();
    const diff = inspector.locator('.tw-diff');
    await expect(diff).toBeVisible();
    await expect(diff.locator('.tw-diff__line--add').first()).toBeVisible();
    await expect(diff.locator('.tw-diff__line--del').first()).toBeVisible();

    await inspector.getByRole('tab', { name: /验收交付/ }).click();
    await inspector.getByRole('button', { name: '执行自动验收' }).click();
    await expect(inspector.locator('.tw-check--pass')).toHaveCount(3, {
      timeout: 20_000,
    });
    await inspector.locator('input[type="checkbox"]').first().check();
    const confirmDeliver = inspector.getByRole('button', {
      name: /确认交付 v1/,
    });
    await expect(confirmDeliver).toBeEnabled();
    await confirmDeliver.click();
    await expect(page.locator('.tw-header .tw-status')).toContainText(
      '已交付 v1',
    );

    // Script 2: metrics report preview table and dark execution log.
    await sidebar
      .locator('.pi-threads .pi-thread__open', {
        hasText: '生成 M5-A 对比实验指标汇总与交付报告',
      })
      .click();
    await expect(inspector).toBeVisible();
    const table = inspector.locator('table.tw-table');
    await expect(table).toBeVisible();
    await expect(table.locator('thead th')).toHaveCount(4);
    await expect(table.locator('thead')).toContainText('对照组');
    await expect(table.locator('tbody tr').first()).toBeVisible();
    await expect(inspector.locator('.tw-bars')).toBeVisible();

    await inspector.getByRole('tab', { name: /日志/ }).click();
    const log = inspector.locator('.tw-log');
    await expect(log).toBeVisible();
    await expect(log.locator('.tw-log__text').first()).toBeVisible();
    await expect(log).toHaveCSS('background-color', 'rgb(21, 26, 35)');

    // Multi-pane split screen: open Script 1 side-by-side in pane-secondary.
    const permThreadRow = sidebar.locator('.pi-threads .pi-thread', {
      hasText: '修复权限卡焦点与键盘快捷响应',
    });
    await permThreadRow.hover();
    await permThreadRow
      .getByRole('button', { name: '在分屏打开 修复权限卡焦点与键盘快捷响应' })
      .click();

    await expect(page.locator('.pi-pane')).toHaveCount(2);
    const primaryPane = page.locator('[data-pane-id="pane-primary"]');
    const secondaryPane = page.locator('[data-pane-id="pane-secondary"]');
    await expect(primaryPane.locator('.tw-title')).toContainText(
      '生成 M5-A 对比实验指标汇总与交付报告',
    );
    await expect(secondaryPane.locator('.tw-title')).toContainText(
      '修复权限卡焦点与键盘快捷响应',
    );

    const splitter = page.locator('.pi-pane__splitter');
    await expect(splitter).toBeVisible();
    await expect(splitter).toHaveAttribute('aria-valuenow', '50');
    await splitter.focus();
    await page.keyboard.press('ArrowRight');
    await expect(splitter).toHaveAttribute('aria-valuenow', '53');
    await page.keyboard.press('Enter');
    await expect(splitter).toHaveAttribute('aria-valuenow', '50');

    const openPagesRegion = sidebar.locator('section[aria-label="已打开页面"]');
    await expect(openPagesRegion).toBeVisible();
    await openPagesRegion.getByRole('button', { name: '交换左右分屏' }).click();
    await expect(primaryPane.locator('.tw-title')).toContainText(
      '修复权限卡焦点与键盘快捷响应',
    );

    await secondaryPane.getByRole('button', { name: '关闭当前窗格' }).click();
    await expect(page.locator('.pi-pane')).toHaveCount(1);

    // Script 3: read-only boundary, inspector capabilities, and Ctrl+J dark terminal.
    await sidebar
      .locator('.pi-threads .pi-thread__open', {
        hasText: '只读巡检：核查路径防逃逸与授权边界',
      })
      .click();
    await page
      .locator('.tw-header')
      .getByRole('button', { name: '检查器', exact: true })
      .click();
    await expect(inspector).toBeVisible();
    await inspector.getByRole('tab', { name: /能力/ }).click();
    const writeCapability = inspector.locator('.tw-row', {
      hasText: '沙箱写入',
    });
    await expect(writeCapability).toBeVisible();
    await expect(writeCapability).toContainText('已锁定');

    const composerInput = page.getByRole('textbox', { name: '输入消息' });
    await composerInput.fill('请帮我直接修改这个文件');
    await page.getByRole('button', { name: '发送消息' }).click();
    await expect(page.locator('.tw-notice--warn').last()).toContainText(
      '只读策略已拦截写入请求',
    );
    await expect(page.locator('.tw-approval')).toHaveCount(0);

    const terminal = page.locator('.tw-term');
    await expect(terminal).toBeVisible();
    await expect(terminal).toHaveCSS('background-color', 'rgb(21, 26, 35)');
    const terminalInput = terminal.getByRole('textbox', { name: '终端命令' });
    await terminalInput.fill('pnpm check');
    await terminalInput.press('Enter');
    await expect(terminal.locator('.tw-term__entry--ok').last()).toContainText(
      '命令已通过白名单校验',
    );
    await terminalInput.fill('rm -rf /');
    await terminalInput.press('Enter');
    const blocked = terminal.getByRole('alert').last();
    await expect(blocked).toContainText('已拒绝');
    await expect(blocked).toContainText('只读巡检不会执行');

    await page.keyboard.press('Control+j');
    await expect(terminal).toHaveCount(0);
    await page.keyboard.press('Control+j');
    await expect(terminal).toBeVisible();

    // Collapse sidebar inside ThreadWorkspace and confirm expand button avoids overlap.
    await page.keyboard.press('Control+b');
    await expect(sidebar).toHaveCount(0);
    const floatingExpand = page.locator('.pi-sidebar-expand');
    await expect(floatingExpand).toBeVisible();
    const expandBox = await floatingExpand.boundingBox();
    const markBox = await page.locator('.tw-mark').first().boundingBox();
    expect(expandBox).not.toBeNull();
    expect(markBox).not.toBeNull();
    if (expandBox !== null && markBox !== null) {
      expect(expandBox.x + expandBox.width).toBeLessThanOrEqual(markBox.x);
    }
    await page.keyboard.press('Control+b');
    await expect(sidebar).toBeVisible();

    // Global: command palette (Ctrl+K) and Settings modal (Alt+,).
    await page.keyboard.press('Control+k');
    const palette = page.locator('.pi-palette');
    await expect(palette).toBeVisible();
    const paletteInput = palette.getByRole('textbox', {
      name: '搜索命令或线程',
    });
    await paletteInput.fill('设置');
    await expect(palette.locator('.pi-palette__list')).toContainText(
      '打开设置',
    );
    await paletteInput.fill('重置');
    await palette.getByRole('option', { name: /重置所有演示数据/ }).click();
    await expect(palette.locator('.pi-confirm')).toContainText(
      '再次按 Enter 或点击确认',
    );
    await palette.getByRole('button', { name: '返回' }).click();
    await expect(palette.locator('.pi-confirm')).toHaveCount(0);
    await page.keyboard.press('Escape');
    await expect(palette).toHaveCount(0);

    await page.keyboard.press('Alt+,');
    const settingsDialog = page.getByRole('dialog', { name: '设置' });
    await expect(settingsDialog).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(settingsDialog).toHaveCount(0);

    // Global: inbox 1-hour snooze.
    await sidebar.getByRole('button', { name: /收件箱/ }).click();
    const inbox = page.locator('.pi-inbox');
    await expect(inbox).toBeVisible();
    await inbox.getByRole('button', { name: '1 小时后提醒' }).first().click();
    await expect(
      inbox.locator('.pi-inbox__group-label', { hasText: '稍后提醒' }),
    ).toBeVisible();
    await inbox.getByRole('button', { name: '关闭收件箱' }).click();
    await expect(inbox).toHaveCount(0);

    // Global: two-step reset restores the poster wall home & initial scripts.
    await sidebar.locator('.pi-badge').click();
    const badgePopover = page.locator('.pi-badge-popover');
    await expect(badgePopover).toBeVisible();
    await badgePopover
      .getByRole('button', { name: '重置全部演示数据' })
      .click();
    await expect(badgePopover.locator('.pi-confirm')).toContainText(
      '确定要将所有工作区、线程与剧本重置回初始状态吗？',
    );
    await badgePopover.getByRole('button', { name: '确认重置' }).click();
    await expect(page.locator('.pi-home')).toBeVisible();
    await expect(page.locator('.pi-poster')).toHaveCount(4);
    await expect(page.locator('.pi-pane')).toHaveCount(1);
    await expect(
      page.getByRole('heading', { name: '从哪个项目继续？', exact: true }),
    ).toBeVisible();

    const finalContent = await page.content();
    expect(finalContent).not.toContain('C:\\Users\\');
    expect(finalContent).not.toContain('D:\\Project\\');

    await attachScreenshot(testInfo, page, 'exhibition-poster-home.png');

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
