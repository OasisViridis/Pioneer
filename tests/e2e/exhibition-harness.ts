import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import {
  createWriteStream,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  type WriteStream,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import {
  chromium,
  expect,
  type Browser,
  type Page,
  type TestInfo,
} from '@playwright/test';

/**
 * Shared harness for the packaged exhibition E2E suites. The shipped build
 * disables the Node CLI inspect fuse, so `_electron.launch` cannot attach;
 * every suite spawns `PioneerExhibition.exe` with `--remote-debugging-port=0`
 * and drives the renderer over CDP with its own temporary APPDATA sandbox.
 */

export const repositoryRoot = process.cwd();
export const portableDirectory = path.join(
  repositoryRoot,
  'apps',
  'desktop',
  'out-exhibition',
  'Pioneer Exhibition-win32-x64',
);
export const exhibitionExecutablePath = path.join(
  portableDirectory,
  'PioneerExhibition.exe',
);
export const resetDataScript = path.join(
  repositoryRoot,
  'tools',
  'exhibition',
  'reset-data.mjs',
);
export const resetBatchPath = path.join(portableDirectory, '重置演示数据.bat');

export const cdpStartupTimeoutMs = 45_000;
export const windowTimeoutMs = 60_000;

export const delay = (ms: number): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, ms);
  });

export const describeError = (error: unknown): string =>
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

export const waitFor = async <T>(options: WaitOptions<T>): Promise<T> => {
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

export interface ExhibitionApp {
  child: ChildProcess;
  port: number;
  logStream: WriteStream;
}

export interface Sandbox {
  root: string;
  appData: string;
}

export const createSandbox = (): Sandbox => {
  const root = mkdtempSync(path.join(tmpdir(), 'pioneer-exhibition-e2e-'));
  const appData = path.join(root, 'appdata');
  mkdirSync(appData, { recursive: true });
  return { root, appData };
};

export const userDataPathFor = (sandbox: Sandbox): string =>
  path.join(sandbox.appData, 'Pioneer Exhibition');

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

export const waitForDevToolsEndpoint = (port: number): Promise<true> =>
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

export const stopChild = async (child: ChildProcess): Promise<void> => {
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

export const launchExhibitionApp = async (options: {
  appData: string;
  logPath: string;
  userDataPath: string;
}): Promise<ExhibitionApp> => {
  const environment: NodeJS.ProcessEnv = { ...process.env };
  dropInheritedVariables(environment);
  environment.APPDATA = options.appData;

  // A previous run leaves DevToolsActivePort behind. Removing it prevents a
  // relaunch from reading the stale port before Chromium writes the new one.
  rmSync(path.join(options.userDataPath, 'DevToolsActivePort'), {
    force: true,
  });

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

export const filePagesOf = (browser: Browser): Page[] =>
  browser
    .contexts()
    .flatMap((context) => context.pages())
    .filter((page) => page.url().startsWith('file:'));

export const findExhibitionWindow = (browser: Browser): Promise<Page> =>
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

export const waitForSecondWindow = (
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

export const waitForFilePageCount = (
  browser: Browser,
  count: number,
): Promise<true> =>
  waitFor<true>({
    task: `WINDOW_COUNT_MISMATCH: expected ${String(count)} file windows`,
    timeoutMs: 25_000,
    probe: () => (filePagesOf(browser).length === count ? true : null),
  });

interface ExhibitionWindowBridge {
  getWindowCount?: () => Promise<number>;
  openWindow?: (target?: unknown) => Promise<{
    ok: boolean;
    windowCount: number;
  }>;
}

export const readExhibitionWindowCount = async (page: Page): Promise<number> =>
  page.evaluate(async () => {
    const host = window as unknown as {
      pioneerExhibition?: ExhibitionWindowBridge;
    };
    return host.pioneerExhibition?.getWindowCount
      ? await host.pioneerExhibition.getWindowCount()
      : -1;
  });

export const openExhibitionWindowTarget = async (
  page: Page,
  target: unknown,
): Promise<{ ok: boolean; windowCount: number } | null> =>
  page.evaluate(async (rawTarget) => {
    const host = window as unknown as {
      pioneerExhibition?: ExhibitionWindowBridge;
    };
    const bridge = host.pioneerExhibition;
    if (!bridge?.openWindow) return null;
    return await bridge.openWindow(rawTarget);
  }, target);

export const setDemoSpeed = async (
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

export const collectRendererErrors = (page: Page): string[] => {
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

export const attachScreenshot = async (
  testInfo: TestInfo,
  page: Page,
  name: string,
): Promise<void> => {
  const screenshot = await page.screenshot();
  await testInfo.attach(name, { body: screenshot, contentType: 'image/png' });
};

export interface ConnectedExhibition {
  browser: Browser;
  page: Page;
}

export const connectExhibition = async (
  port: number,
): Promise<ConnectedExhibition> => {
  await waitForDevToolsEndpoint(port);
  const browser = await chromium.connectOverCDP(
    `http://127.0.0.1:${String(port)}`,
    { timeout: 30_000 },
  );
  const page = await findExhibitionWindow(browser);
  page.setDefaultTimeout(10_000);
  await expect(
    page.locator('div[data-exhibition-build="pioneer-exhibition-renderer:v1"]'),
  ).toBeVisible({ timeout: 30_000 });
  return { browser, page };
};

export const closeExhibitionApp = async (app: ExhibitionApp): Promise<void> => {
  await stopChild(app.child).catch(() => undefined);
  await closeStream(app.logStream);
};

export interface StartedExhibition {
  sandbox: Sandbox;
  app: ExhibitionApp;
  browser: Browser;
  page: Page;
}

export const startExhibition = async (options?: {
  logName?: string;
}): Promise<StartedExhibition> => {
  expect(
    existsSync(exhibitionExecutablePath),
    `missing packaged executable: ${exhibitionExecutablePath}. Run \`pnpm exhibition:portable\` first.`,
  ).toBe(true);

  const sandbox = createSandbox();
  const app = await launchExhibitionApp({
    appData: sandbox.appData,
    logPath: path.join(sandbox.root, options?.logName ?? 'exhibition.log'),
    userDataPath: userDataPathFor(sandbox),
  });
  try {
    const { browser, page } = await connectExhibition(app.port);
    return { sandbox, app, browser, page };
  } catch (error) {
    await closeExhibitionApp(app).catch(() => undefined);
    rmSync(sandbox.root, { force: true, recursive: true });
    throw error;
  }
};

export const shutdownExhibition = async (
  started: StartedExhibition | null,
): Promise<void> => {
  if (started === null) return;
  await started.browser.close().catch(() => undefined);
  await closeExhibitionApp(started.app);
  rmSync(started.sandbox.root, { force: true, recursive: true });
};
