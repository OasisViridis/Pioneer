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

const openSpeedMenu = async (page: Page) => {
  const corner = page.locator('.exhibition-statusbar__corner');
  await corner.locator('summary').click();
  return corner.locator('.exhibition-menu');
};

const setDemoSpeed = async (page: Page, label: string): Promise<void> => {
  const menu = await openSpeedMenu(page);
  await menu.locator('.exhibition-menu__item', { hasText: label }).click();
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

test('packaged exhibition demo completes the three scripted flows and global interactions', async ({}, testInfo) => {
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

    await expect(page.locator('.exhibition-library')).toBeVisible({
      timeout: 30_000,
    });
    await expect(page.locator('.exhibition-poster')).toHaveCount(4);
    await expect(
      page.getByRole('heading', { name: '此刻', exact: true }),
    ).toBeVisible();

    const statusbar = page.locator('.exhibition-statusbar');
    await expect(statusbar.locator('.exhibition-statusbar__badge')).toHaveText(
      /离线演示模式/,
    );
    const statusBox = await statusbar.boundingBox();
    expect(statusBox).not.toBeNull();
    if (statusBox !== null) {
      const viewport = page.viewportSize() ?? { height: 1080, width: 1920 };
      expect(statusBox.y).toBeGreaterThan(viewport.height / 2);
    }
    const pageContent = await page.content();
    expect(pageContent).not.toContain('C:\\Users\\');
    expect(pageContent).not.toContain('D:\\Project\\');

    // Faster streaming keeps the three scripted flows inside the 120 s budget.
    // The pet stays visible for every status-bar and composer interaction so
    // this suite proves the demo has no pointer-blocking overlay.
    await expect(page.locator('.exhibition-pet')).toBeVisible();
    await setDemoSpeed(page, '快速 0.45x');

    // Script 1: permission -> stream -> diff -> verify -> deliver.
    await page
      .getByRole('tab', { name: /修复权限卡焦点与键盘快捷响应/ })
      .click();
    const permission = page.locator('.exb-permission');
    await expect(permission).toBeVisible();
    await permission.getByRole('button', { name: /允许本次/ }).click();
    await expect(page.locator('.exb-topbar .exb-pill')).toContainText(
      '已应用',
      {
        timeout: 20_000,
      },
    );

    const modulesPanel = page.locator('.exb-modules-panel');
    await modulesPanel.getByRole('tab', { name: '改动', exact: true }).click();
    const diff = page.locator('.exb-diff');
    await expect(diff).toBeVisible();
    await expect(diff.locator('.exb-diff__line--add').first()).toBeVisible();
    await expect(diff.locator('.exb-diff__line--del').first()).toBeVisible();

    const acceptanceToggle = page.locator('.exb-module-toggle', {
      hasText: '验收',
    });
    await acceptanceToggle.click();
    await modulesPanel.getByRole('tab', { name: '验收', exact: true }).click();
    const deliver = page.locator('.exb-deliver');
    await expect(deliver).toBeVisible();
    await deliver.getByRole('button', { name: '执行自动验收' }).click();
    await expect(page.locator('.exb-check--pass')).toHaveCount(3, {
      timeout: 20_000,
    });
    await deliver
      .locator('.exb-check--manual input[type="checkbox"]')
      .first()
      .check();
    const confirm = deliver.getByRole('button', { name: /确认交付 v1/ });
    await expect(confirm).toBeEnabled();
    await confirm.click();
    await expect(page.locator('.exb-topbar .exb-pill')).toContainText(
      '已交付 v1',
    );

    // Script 2: metrics report preview table and dark execution log.
    await page
      .getByRole('tab', { name: /生成 M5-A 对比实验指标汇总与交付报告/ })
      .click();
    const metricsModules = page.locator('.exb-modules-panel');
    await metricsModules
      .getByRole('tab', { name: '产物', exact: true })
      .click();
    const preview = page.locator('.exb-preview');
    await expect(preview).toBeVisible();
    const table = preview.locator('table.exb-table');
    await expect(table).toBeVisible();
    await expect(table.locator('thead th')).toHaveCount(4);
    await expect(table.locator('thead')).toContainText('对照组');
    await expect(table.locator('tbody tr').first()).toBeVisible();

    await page.locator('.exb-module-toggle', { hasText: '日志' }).click();
    await metricsModules
      .getByRole('tab', { name: '日志', exact: true })
      .click();
    const log = page.locator('.exb-log');
    await expect(log).toBeVisible();
    await expect(log.locator('.exb-log__line').first()).toBeVisible();
    await expect(log).toHaveCSS('background-color', 'rgb(21, 26, 35)');

    // Script 3: read-only capabilities and the restricted terminal.
    await page
      .getByRole('tab', { name: /只读巡检：核查路径防逃逸与授权边界/ })
      .click();
    await page.locator('.exb-module-toggle', { hasText: '能力' }).click();
    await page
      .locator('.exb-modules-panel')
      .getByRole('tab', { name: '能力', exact: true })
      .click();
    const writeCapability = page.locator('.exb-caps__item', {
      hasText: '写入',
    });
    await expect(writeCapability).toBeVisible();
    await expect(writeCapability).toContainText('不可用');

    const terminal = page.locator('.exb-term');
    await expect(terminal).toBeVisible();
    const terminalInput = terminal.getByRole('textbox', { name: '终端命令' });
    await terminalInput.fill('pnpm check');
    await terminalInput.press('Enter');
    await expect(terminal.locator('.exb-term__entry--ok').last()).toContainText(
      '命令已通过白名单校验',
    );
    await terminalInput.fill('rm -rf /');
    await terminalInput.press('Enter');
    const blocked = terminal.getByRole('alert').last();
    await expect(blocked).toContainText('已拒绝');
    await expect(blocked).toContainText('只读巡检不会执行');

    // Single-column focus layout: the pet stays visible while the composer
    // send button is used directly.
    await page.locator('.exb-workbench').click({ position: { x: 5, y: 5 } });
    await page.keyboard.press('Alt+1');
    await expect(page.locator('.exb-modules')).toHaveCount(0);
    await expect(page.locator('.exhibition-pet')).toBeVisible();
    const composerInput = page.getByRole('textbox', { name: '输入消息' });
    await composerInput.fill('现场演示：确认单栏发送按钮可用');
    await page.getByRole('button', { name: '发送', exact: true }).click();
    await expect(page.locator('.exb-bubble--user').last()).toContainText(
      '现场演示：确认单栏发送按钮可用',
    );

    // Global: command palette.
    await page.keyboard.press('Control+k');
    const palette = page.locator('.exhibition-palette');
    await expect(palette).toBeVisible();
    await palette.getByRole('textbox', { name: '搜索命令' }).fill('设置');
    await expect(palette.locator('.exhibition-palette__list')).toContainText(
      '打开设置',
    );
    await palette.getByRole('textbox', { name: '搜索命令' }).fill('重置');
    await palette.getByRole('button', { name: /一键重置演示数据/ }).click();
    await expect(palette).toContainText(
      '再次按 Enter 或点击确认重置所有演示数据',
    );
    await palette.getByRole('button', { name: '返回' }).click();
    await expect(palette).not.toContainText(
      '再次按 Enter 或点击确认重置所有演示数据',
    );
    await page.keyboard.press('Escape');
    await expect(palette).toHaveCount(0);

    // Global: inbox snooze.
    await page.getByRole('button', { name: /收件箱/ }).click();
    const inbox = page.locator('.exhibition-inbox');
    await expect(inbox).toBeVisible();
    await inbox.getByRole('button', { name: '1 小时后提醒' }).first().click();
    await expect(
      inbox.locator('.exhibition-inbox__group', { hasText: '稍后提醒' }),
    ).toBeVisible();
    await inbox.getByRole('button', { name: '关闭收件箱' }).click();
    await expect(inbox).toHaveCount(0);

    // Global: pet bubble stays clickable while the composer is unfocused.
    await page.locator('.exb-workbench').click({ position: { x: 5, y: 5 } });
    const pet = page.getByRole('button', {
      name: 'Hazel 桌宠，单击说话，双击收起',
    });
    // The idle breathing animation makes the button permanently unstable for
    // Playwright's actionability check; honor the reviewed reduced-motion path
    // instead of bypassing the click with force.
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await expect(pet).toBeVisible();
    await pet.click();
    const bubble = page.locator('.exhibition-pet__bubble');
    await expect(bubble).toBeVisible();
    const bubbleText = (await bubble.innerText()).trim();
    expect(bubbleText.length).toBeGreaterThan(0);
    expect(bubbleText).toContain('。');

    // Global: speed switch through the status bar while the pet is visible.
    await expect(page.locator('.exhibition-pet')).toBeVisible();
    await setDemoSpeed(page, '慢速 2.2x');
    const speedMenu = await openSpeedMenu(page);
    await expect(
      speedMenu.locator('.exhibition-menu__item', { hasText: '慢速 2.2x' }),
    ).toHaveAttribute('aria-pressed', 'true');
    await statusbar.locator('.exhibition-statusbar__badge').click();

    // Global: reset requires the in-menu second confirmation and restores the
    // initial state, still with the pet visible.
    await expect(page.locator('.exhibition-pet')).toBeVisible();
    const resetMenu = await openSpeedMenu(page);
    await resetMenu
      .locator('.exhibition-menu__item', { hasText: '一键重置初始剧本' })
      .click();
    await expect(resetMenu).toContainText('确定要重置全部演示进度吗？');
    await resetMenu.getByRole('button', { name: '确认重置' }).click();
    await expect(page.locator('.exhibition-library')).toBeVisible();
    await expect(page.locator('.exhibition-poster')).toHaveCount(4);
    await expect(
      page.getByRole('heading', { name: '此刻', exact: true }),
    ).toBeVisible();

    await attachScreenshot(testInfo, page, 'exhibition-library.png');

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
