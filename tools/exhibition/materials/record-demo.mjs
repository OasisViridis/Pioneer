#!/usr/bin/env node
/**
 * Record the packaged M3 exhibition demo through real CDP screencast.
 *
 * The packaged `PioneerExhibition.exe` starts with `--remote-debugging-port=0`
 * inside an isolated temporary `APPDATA`. Playwright attaches over CDP, locks the
 * emulated viewport to exactly 1920x1080, injects a presentation-only pointer
 * ring, and captures the six scripted acts as frame sequences plus seven clean
 * exhibition stills.
 *
 * Outputs:
 *   tmp/demo-frames/<act>/frame-*.png + frames.ffconcat
 *   docs/exhibition/assets/01-library-home.png ... 07-command-palette-inbox-pet.png
 *
 * The script uses no spoken narration, no local absolute path in captured
 * content, and always kills the packaged processes and its sandbox in `finally`.
 */

import { execFileSync, spawn } from 'node:child_process';
import {
  createWriteStream,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { chromium } from '@playwright/test';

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
const assetsDirectory = path.join(
  repositoryRoot,
  'docs',
  'exhibition',
  'assets',
);
const framesRoot = path.join(repositoryRoot, 'tmp', 'demo-frames');
const resizeScriptPath = path.join(
  repositoryRoot,
  'tmp',
  'resize-exhibition-window.ps1',
);

const cdpStartupTimeoutMs = 45_000;
const windowTimeoutMs = 60_000;
const viewport = { width: 1920, height: 1080 };
const minFrameIntervalMs = 32;
const maxFrameGapSeconds = 8;
const actTailHoldSeconds = 1.2;
const screenshotTokens = ['C:\\Users\\', 'D:\\Project\\'];

const delay = (ms) =>
  new Promise((resolve) => {
    setTimeout(resolve, ms);
  });

const describeError = (error) =>
  error instanceof Error ? error.message : String(error);

const dropInheritedVariables = (environment) => {
  for (const name of Object.keys(environment)) {
    if (name === 'ELECTRON_RUN_AS_NODE' || name.startsWith('PIONEER_')) {
      Reflect.deleteProperty(environment, name);
    }
  }
};

const waitFor = async (options) => {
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

const createSandbox = () => {
  const root = mkdtempSync(path.join(tmpdir(), 'pioneer-exhibition-record-'));
  const appData = path.join(root, 'appdata');
  mkdirSync(appData, { recursive: true });
  return { root, appData };
};

const readDevToolsPort = (userDataPath) => {
  const activePortPath = path.join(userDataPath, 'DevToolsActivePort');
  if (!existsSync(activePortPath)) return null;
  const [firstLine] = readFileSync(activePortPath, 'utf-8').split(/\r?\n/);
  const port = Number(firstLine);
  return Number.isInteger(port) && port > 0 && port <= 65_535 ? port : null;
};

const waitForDevToolsPort = (userDataPath) =>
  waitFor({
    task: `CDP_UNAVAILABLE: ${path.join(userDataPath, 'DevToolsActivePort')} never appeared`,
    timeoutMs: cdpStartupTimeoutMs,
    probe: () => readDevToolsPort(userDataPath),
  });

const waitForDevToolsEndpoint = (port) =>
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

const closeStream = (stream) =>
  new Promise((resolve) => {
    stream.end(() => {
      resolve();
    });
  });

const stopChild = async (child) => {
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
      new Promise((resolve) => {
        child.once('exit', () => {
          resolve();
        });
      }),
      delay(15_000),
    ]);
  }
  await waitFor({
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

const launchExhibitionApp = async (options) => {
  const environment = { ...process.env };
  dropInheritedVariables(environment);
  environment.APPDATA = options.appData;
  const logStream = createWriteStream(options.logPath, { flags: 'w' });
  const child = spawn(exhibitionExecutablePath, ['--remote-debugging-port=0'], {
    env: environment,
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true,
  });
  child.stdout?.pipe(logStream);
  child.stderr?.pipe(logStream);
  const spawnFailure = new Promise((_resolve, reject) => {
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

const findExhibitionWindow = (browser) =>
  waitFor({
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
      return windows[0] ?? null;
    },
  });

const resizeScript = `param(
  [Parameter(Mandatory = $true)][int]$TargetPid,
  [Parameter(Mandatory = $true)][int]$Width,
  [Parameter(Mandatory = $true)][int]$Height
)
Add-Type @"
using System;
using System.Text;
using System.Runtime.InteropServices;
public static class PioneerWindow {
  public delegate bool EnumWindowsProc(IntPtr hWnd, IntPtr lParam);
  [DllImport("user32.dll")] public static extern bool EnumWindows(EnumWindowsProc callback, IntPtr lParam);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint processId);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr hWnd);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetWindowText(IntPtr hWnd, StringBuilder text, int count);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr hWnd, out RECT rect);
  [DllImport("user32.dll")] public static extern bool MoveWindow(IntPtr hWnd, int X, int Y, int nWidth, int nHeight, bool bRepaint);
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int Left; public int Top; public int Right; public int Bottom; }
  public static IntPtr Find(uint targetPid) {
    IntPtr found = IntPtr.Zero;
    long best = 0;
    EnumWindows(delegate(IntPtr hWnd, IntPtr lParam) {
      uint pid;
      GetWindowThreadProcessId(hWnd, out pid);
      bool matches = pid == targetPid;
      if (!matches) {
        try {
          matches = System.Diagnostics.Process.GetProcessById((int)pid).ProcessName == "PioneerExhibition";
        } catch {
          matches = false;
        }
      }
      if (!matches) return true;
      RECT rect;
      if (!GetWindowRect(hWnd, out rect)) return true;
      long area = (long)(rect.Right - rect.Left) * (long)(rect.Bottom - rect.Top);
      if (area > best) { best = area; found = hWnd; }
      return true;
    }, IntPtr.Zero);
    return found;
  }
}
"@
$handle = [PioneerWindow]::Find([uint32]$TargetPid)
for ($i = 0; $i -lt 60 -and $handle -eq [IntPtr]::Zero; $i++) {
  Start-Sleep -Milliseconds 250
  $handle = [PioneerWindow]::Find([uint32]$TargetPid)
}
if ($handle -eq [IntPtr]::Zero) {
  throw "no visible exhibition window for pid $TargetPid"
}
[PioneerWindow]::MoveWindow($handle, 20, 20, $Width, $Height, $true) | Out-Null
`;

const resizeWindow = (pid, width, height) => {
  try {
    execFileSync(
      'powershell.exe',
      [
        '-NoProfile',
        '-ExecutionPolicy',
        'Bypass',
        '-File',
        resizeScriptPath,
        String(pid),
        String(width),
        String(height),
      ],
      { encoding: 'utf-8', stdio: ['ignore', 'ignore', 'pipe'] },
    );
  } catch (error) {
    throw new Error(
      `WINDOW_RESIZE_FAILED: ${describeError(error)} ${
        typeof error === 'object' && error !== null && 'stderr' in error
          ? String(error.stderr)
          : ''
      }`,
    );
  }
};

const readWindowSize = (page) =>
  page.evaluate(() => ({
    innerWidth: window.innerWidth,
    innerHeight: window.innerHeight,
    outerWidth: window.outerWidth,
    outerHeight: window.outerHeight,
  }));

/**
 * The packaged window asks for a 1920x1080 outer frame, which leaves a smaller
 * content surface and makes Page.startScreencast emit ~1904x1041 frames.
 * Enlarge the native outer frame until the content surface is exactly
 * 1920x1080, then the emulated viewport and the screencast agree.
 */
const ensureExactViewport = async (page, pid) => {
  await waitFor({
    task: 'WINDOW_SURFACE: exhibition window surface never became measurable',
    timeoutMs: 20_000,
    probe: async () => {
      const size = await readWindowSize(page);
      return size.outerWidth >= 640 && size.outerHeight >= 480 ? size : null;
    },
  });
  let size = await readWindowSize(page);
  for (let attempt = 0; attempt < 5; attempt += 1) {
    if (
      size.innerWidth === viewport.width &&
      size.innerHeight === viewport.height
    ) {
      return size;
    }
    const frameWidth = size.outerWidth - size.innerWidth;
    const frameHeight = size.outerHeight - size.innerHeight;
    resizeWindow(
      pid,
      viewport.width + frameWidth,
      viewport.height + frameHeight,
    );
    await delay(800);
    size = await readWindowSize(page);
  }
  throw new Error(
    `VIEWPORT_RESIZE: expected 1920x1080 content, got ${String(
      size.innerWidth,
    )}x${String(size.innerHeight)} after resizing pid ${String(pid)}`,
  );
};

const installCursor = async (page) => {
  await page.evaluate(() => {
    const globalWindow = window;
    if (document.getElementById('pioneer-demo-cursor')) return;
    const ring = document.createElement('div');
    ring.id = 'pioneer-demo-cursor';
    ring.setAttribute('aria-hidden', 'true');
    ring.style.cssText = [
      'position:fixed',
      'left:0',
      'top:0',
      'width:34px',
      'height:34px',
      'border-radius:50%',
      'border:2.5px solid #333C50',
      'box-shadow:0 0 0 3px rgba(246,245,241,0.72),0 4px 14px rgba(51,60,80,0.28)',
      'background:radial-gradient(circle at 42% 38%,rgba(184,73,47,0.34),rgba(184,73,47,0.06) 62%,transparent 72%)',
      'pointer-events:none',
      'z-index:2147483647',
      'transform:translate(-100px,-100px)',
      'transition:transform 0.42s cubic-bezier(0.22,0.61,0.36,1),opacity 0.18s ease',
      'will-change:transform',
    ].join(';');
    const dot = document.createElement('span');
    dot.style.cssText = [
      'position:absolute',
      'left:50%',
      'top:50%',
      'width:6px',
      'height:6px',
      'margin:-3px 0 0 -3px',
      'border-radius:50%',
      'background:#B8492F',
      'box-shadow:0 0 0 1.5px rgba(253,252,250,0.9)',
    ].join(';');
    ring.appendChild(dot);
    document.body.appendChild(ring);

    // A near-invisible compositor animation keeps Chromium producing frames
    // even while the demo UI itself is static, so the screencast is a real
    // 30fps sequence instead of a sparse slideshow of state changes.
    const tickerStyle = document.createElement('style');
    tickerStyle.textContent =
      '@keyframes pioneer-demo-tick{0%{transform:rotate(0deg)}100%{transform:rotate(360deg)}}';
    document.head.appendChild(tickerStyle);
    const ticker = document.createElement('div');
    ticker.id = 'pioneer-demo-ticker';
    ticker.setAttribute('aria-hidden', 'true');
    ticker.style.cssText = [
      'position:fixed',
      'left:8px',
      'bottom:8px',
      'width:6px',
      'height:6px',
      'border-radius:50%',
      'background:#333C50',
      'opacity:0.014',
      'pointer-events:none',
      'z-index:2147483645',
      'animation:pioneer-demo-tick 1.6s linear infinite',
    ].join(';');
    document.body.appendChild(ticker);

    const ripple = (x, y) => {
      const halo = document.createElement('span');
      halo.style.cssText = [
        'position:fixed',
        `left:${String(x)}px`,
        `top:${String(y)}px`,
        'width:24px',
        'height:24px',
        'margin:-12px 0 0 -12px',
        'border-radius:50%',
        'border:2px solid #B8492F',
        'pointer-events:none',
        'z-index:2147483646',
        'opacity:0.92',
        'transform:scale(0.4)',
        'transition:transform 0.5s ease-out,opacity 0.5s ease-out',
      ].join(';');
      document.body.appendChild(halo);
      requestAnimationFrame(() => {
        halo.style.transform = 'scale(3)';
        halo.style.opacity = '0';
      });
      setTimeout(() => {
        halo.remove();
      }, 560);
    };

    globalWindow.__pioneerDemoCursor = {
      moveTo: (x, y) => {
        ring.style.transform = `translate(${String(x - 17)}px, ${String(y - 17)}px)`;
      },
      click: (x, y) => {
        ripple(x, y);
      },
      hide: () => {
        ring.style.opacity = '0';
        ticker.style.opacity = '0';
      },
      show: () => {
        ring.style.opacity = '1';
        ticker.style.opacity = '0.014';
      },
    };
  });
};

const cursorMove = async (page, point) => {
  await page.evaluate((target) => {
    window.__pioneerDemoCursor?.moveTo(target.x, target.y);
  }, point);
  await delay(430);
};

const cursorHide = async (page) => {
  await page.evaluate(() => {
    window.__pioneerDemoCursor?.hide();
  });
};

const cursorShow = async (page) => {
  await page.evaluate(() => {
    window.__pioneerDemoCursor?.show();
  });
};

const moveToLocator = async (page, locator) => {
  await locator.scrollIntoViewIfNeeded();
  const box = await locator.boundingBox();
  if (box === null) {
    throw new Error('POINTER_TARGET: target has no bounding box');
  }
  const point = {
    x: box.x + box.width / 2,
    y: box.y + box.height / 2,
  };
  await cursorMove(page, point);
  return point;
};

const clickWithCursor = async (page, locator) => {
  const point = await moveToLocator(page, locator);
  await page.evaluate((target) => {
    window.__pioneerDemoCursor?.click(target.x, target.y);
  }, point);
  await locator.click();
};

const hoverWithCursor = async (page, locator) => {
  await moveToLocator(page, locator);
  await locator.hover();
};

const captureStill = async (page, fileName, sandboxRoot) => {
  await cursorHide(page);
  await delay(180);
  const text = await page.evaluate(() => document.body.innerText);
  const tokens = [...screenshotTokens, sandboxRoot];
  for (const token of tokens) {
    if (text.includes(token)) {
      throw new Error(
        `PRIVACY_LEAK: captured body still contains a local path token ${JSON.stringify(
          token,
        )}`,
      );
    }
  }
  const target = path.join(assetsDirectory, fileName);
  await page.screenshot({ path: target, animations: 'disabled' });
  await cursorShow(page);
  return target;
};

const toPosixPath = (value) => value.split(path.sep).join('/');

const writeConcat = (directory, frames) => {
  if (frames.length === 0) {
    throw new Error(`SCREENCAST_EMPTY: ${directory} captured no frames`);
  }
  const lines = [];
  let span = 0;
  for (const [index, frame] of frames.entries()) {
    lines.push(`file '${toPosixPath(frame.file)}'`);
    const next = frames[index + 1];
    const gap =
      next === undefined
        ? actTailHoldSeconds
        : Math.min(
            maxFrameGapSeconds,
            Math.max(0.033, (next.time - frame.time) / 1000),
          );
    span += gap;
    lines.push(`duration ${gap.toFixed(3)}`);
  }
  const last = frames[frames.length - 1];
  if (last !== undefined) {
    lines.push(`file '${toPosixPath(last.file)}'`);
  }
  writeFileSync(
    path.join(directory, 'frames.ffconcat'),
    `${lines.join('\n')}\n`,
    'utf-8',
  );
  return span;
};

const startScreencast = async (cdp, directory) => {
  rmSync(directory, { force: true, recursive: true });
  mkdirSync(directory, { recursive: true });
  const recorder = {
    frames: [],
    savedIndex: 0,
    lastSavedAt: 0,
    handler: () => undefined,
  };
  recorder.handler = (event) => {
    void cdp
      .send('Page.screencastFrameAck', { sessionId: event.sessionId })
      .catch(() => undefined);
    const now = Date.now();
    if (
      recorder.frames.length > 0 &&
      now - recorder.lastSavedAt < minFrameIntervalMs
    ) {
      return;
    }
    recorder.savedIndex += 1;
    const file = path.join(
      directory,
      `frame-${String(recorder.savedIndex).padStart(5, '0')}.png`,
    );
    try {
      writeFileSync(file, Buffer.from(event.data, 'base64'));
    } catch (error) {
      console.error(
        `[screencast] failed to write ${file}: ${describeError(error)}`,
      );
      return;
    }
    recorder.frames.push({ file, time: now });
    recorder.lastSavedAt = now;
  };
  cdp.on('Page.screencastFrame', recorder.handler);
  await cdp.send('Page.startScreencast', {
    format: 'png',
    maxWidth: viewport.width,
    maxHeight: viewport.height,
    everyNthFrame: 1,
  });
  return recorder;
};

const stopScreencast = async (cdp, directory, recorder, name) => {
  await cdp.send('Page.stopScreencast').catch(() => undefined);
  cdp.off('Page.screencastFrame', recorder.handler);
  const seconds = writeConcat(directory, recorder.frames);
  console.error(
    `[act] ${name}: ${String(recorder.frames.length)} frames / ${seconds.toFixed(1)} s`,
  );
  return seconds;
};

const runAct = async (options) => {
  const directory = path.join(framesRoot, options.name);
  const recorder = await startScreencast(options.cdp, directory);
  try {
    await options.body();
    // Nudge the pointer once at the end so a final frame lands after the last
    // dwell, letting the tail hold freeze the finished composition.
    await cursorMove(options.page, { x: 1640, y: 940 });
    await delay(360);
  } finally {
    await cursorMove(options.page, { x: 960, y: 540 });
    await delay(120);
  }
  return stopScreencast(options.cdp, directory, recorder, options.name);
};

const main = async () => {
  if (!existsSync(exhibitionExecutablePath)) {
    throw new Error(
      `missing packaged executable: ${exhibitionExecutablePath}. Run \`pnpm exhibition:portable\` first.`,
    );
  }
  mkdirSync(assetsDirectory, { recursive: true });
  rmSync(framesRoot, { force: true, recursive: true });
  mkdirSync(framesRoot, { recursive: true });
  mkdirSync(path.dirname(resizeScriptPath), { recursive: true });
  writeFileSync(resizeScriptPath, resizeScript, 'utf-8');

  const sandbox = createSandbox();
  const userDataPath = path.join(sandbox.appData, 'Pioneer Exhibition');
  const logPath = path.join(sandbox.root, 'record.log');

  let app = null;
  let browser = null;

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
    page.setDefaultTimeout(20_000);
    if (app.child.pid === undefined) {
      throw new Error('WINDOW_RESIZE: packaged process has no pid');
    }
    await ensureExactViewport(page, app.child.pid);

    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Page.enable');
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: viewport.width,
      height: viewport.height,
      deviceScaleFactor: 1,
      mobile: false,
    });

    await page.locator('.exhibition-library').waitFor({ state: 'visible' });
    await installCursor(page);
    await cursorMove(page, { x: 960, y: 540 });

    const sizes = await page.evaluate(() => ({
      width: window.innerWidth,
      height: window.innerHeight,
    }));
    if (sizes.width !== viewport.width || sizes.height !== viewport.height) {
      throw new Error(
        `VIEWPORT_MISMATCH: expected 1920x1080, got ${String(sizes.width)}x${String(sizes.height)}`,
      );
    }

    const durations = {};
    const stills = [];

    durations.act1 = await runAct({
      cdp,
      page,
      name: 'act1',
      body: async () => {
        await delay(2500);
        const covers = page.locator('.exhibition-poster__cover');
        const coverCount = await covers.count();
        for (let index = 0; index < coverCount; index += 1) {
          await hoverWithCursor(page, covers.nth(index));
          await delay(650);
        }
        await delay(1200);
        const search = page.getByRole('searchbox', {
          name: '搜索会话与工作区',
        });
        await clickWithCursor(page, search);
        await search.pressSequentially('修复', { delay: 170 });
        await delay(1700);
        await search.fill('');
        await delay(900);
        const pin = page.locator('.exhibition-poster__pin').nth(1);
        await clickWithCursor(page, pin);
        await delay(1500);
        await clickWithCursor(page, pin);
        await delay(1000);
        await clickWithCursor(
          page,
          page.locator('.exhibition-poster__open').nth(2),
        );
        await delay(1600);
        stills.push(
          await captureStill(page, '01-library-home.png', sandbox.root),
        );
        await delay(1200);
      },
    });

    durations.act2 = await runAct({
      cdp,
      page,
      name: 'act2',
      body: async () => {
        await clickWithCursor(
          page,
          page
            .locator('.exhibition-tab', {
              hasText: '修复权限卡焦点与键盘快捷响应',
            })
            .locator('.exhibition-tab__activate'),
        );
        const permission = page.locator('.exb-permission');
        await permission.waitFor({ state: 'visible' });
        await delay(3000);
        stills.push(
          await captureStill(page, '02-permission-card.png', sandbox.root),
        );
        await delay(1600);
        await clickWithCursor(
          page,
          permission.getByRole('button', { name: /允许本次/ }),
        );
        await delay(1500);
        const pill = page.locator('.exb-topbar .exb-pill');
        await pill.filter({ hasText: '已应用' }).waitFor({ timeout: 25_000 });
        await delay(2200);
        await hoverWithCursor(
          page,
          page.locator('.exb-run__steps .exb-step').last(),
        );
        await delay(2500);
        await hoverWithCursor(
          page,
          page.locator('.exb-diff__line--add').first(),
        );
        await delay(2200);
      },
    });

    durations.act3 = await runAct({
      cdp,
      page,
      name: 'act3',
      body: async () => {
        await page
          .locator('.exb-workbench')
          .click({ position: { x: 6, y: 6 } });
        await page.keyboard.press('Alt+2');
        await delay(1600);
        await clickWithCursor(
          page,
          page
            .locator('.exb-modules-panel')
            .getByRole('tab', { name: '改动', exact: true }),
        );
        await delay(2000);
        const fileTabs = page.locator('.exb-diff__tab');
        if ((await fileTabs.count()) > 1) {
          await clickWithCursor(page, fileTabs.nth(1));
          await delay(1900);
          await clickWithCursor(page, fileTabs.nth(0));
          await delay(1500);
        }
        await hoverWithCursor(
          page,
          page.locator('.exb-diff__line--add').first(),
        );
        await delay(1500);
        await hoverWithCursor(
          page,
          page.locator('.exb-diff__line--del').first(),
        );
        await delay(1800);
        stills.push(
          await captureStill(page, '03-diff-review.png', sandbox.root),
        );
        await delay(2200);
      },
    });

    durations.act4 = await runAct({
      cdp,
      page,
      name: 'act4',
      body: async () => {
        await page
          .locator('.exb-workbench')
          .click({ position: { x: 6, y: 6 } });
        await page.keyboard.press('Alt+3');
        await delay(1800);
        const deliver = page.locator('.exb-deliver');
        await deliver.waitFor({ state: 'visible' });
        await clickWithCursor(
          page,
          deliver.getByRole('button', { name: '执行自动验收' }),
        );
        await page
          .locator('.exb-check--pass')
          .nth(2)
          .waitFor({ timeout: 25_000 });
        await delay(2000);
        const manual = deliver
          .locator('.exb-check--manual input[type="checkbox"]')
          .first();
        await moveToLocator(page, manual);
        await manual.check();
        await delay(1800);
        await clickWithCursor(
          page,
          deliver.getByRole('button', { name: /确认交付 v1/ }),
        );
        await page
          .locator('.exb-topbar .exb-pill')
          .filter({ hasText: '已交付 v1' })
          .waitFor({ timeout: 20_000 });
        await delay(1800);
        stills.push(
          await captureStill(page, '04-deliver-verified.png', sandbox.root),
        );
        await delay(2200);
      },
    });

    durations.act5 = await runAct({
      cdp,
      page,
      name: 'act5',
      body: async () => {
        await clickWithCursor(
          page,
          page
            .locator('.exhibition-tab', {
              hasText: '生成 M5-A 对比实验指标汇总与交付报告',
            })
            .locator('.exhibition-tab__activate'),
        );
        await delay(2200);
        const modules = page.locator('.exb-modules-panel');
        await clickWithCursor(
          page,
          modules.getByRole('tab', { name: '产物', exact: true }),
        );
        await delay(2600);
        await hoverWithCursor(page, page.locator('.exb-table tbody tr').nth(1));
        await delay(1600);
        await hoverWithCursor(page, page.locator('.exb-bars').first());
        await delay(1800);
        stills.push(
          await captureStill(page, '05-report-and-log.png', sandbox.root),
        );
        await delay(1200);
        await clickWithCursor(
          page,
          page.locator('.exb-module-toggle', { hasText: '日志' }),
        );
        await clickWithCursor(
          page,
          page
            .locator('.exb-modules-panel')
            .getByRole('tab', { name: '日志', exact: true }),
        );
        await delay(3200);
      },
    });

    durations.act6 = await runAct({
      cdp,
      page,
      name: 'act6',
      body: async () => {
        await clickWithCursor(
          page,
          page
            .locator('.exhibition-tab', {
              hasText: '只读巡检：核查路径防逃逸与授权边界',
            })
            .locator('.exhibition-tab__activate'),
        );
        await delay(2000);
        await clickWithCursor(
          page,
          page.locator('.exb-module-toggle', { hasText: '能力' }),
        );
        await clickWithCursor(
          page,
          page
            .locator('.exb-modules-panel')
            .getByRole('tab', { name: '能力', exact: true }),
        );
        await delay(2600);
        const term = page.locator('.exb-term');
        await term.waitFor({ state: 'visible' });
        const termInput = term.getByRole('textbox', { name: '终端命令' });
        await clickWithCursor(page, termInput);
        await termInput.pressSequentially('pnpm check', { delay: 120 });
        await delay(700);
        await termInput.press('Enter');
        await delay(2300);
        await termInput.pressSequentially('rm -rf /', { delay: 140 });
        await delay(800);
        await termInput.press('Enter');
        await delay(2600);
        stills.push(
          await captureStill(
            page,
            '06-readonly-and-terminal.png',
            sandbox.root,
          ),
        );
        await delay(1200);

        await page.keyboard.press('Control+k');
        const palette = page.locator('.exhibition-palette');
        await palette.waitFor({ state: 'visible' });
        await delay(1500);
        const paletteSearch = palette.getByRole('textbox', {
          name: '搜索命令',
        });
        await clickWithCursor(page, paletteSearch);
        await paletteSearch.pressSequentially('设置', { delay: 180 });
        await delay(1900);
        await page.keyboard.press('Escape');
        await delay(900);

        await clickWithCursor(
          page,
          page.getByRole('button', { name: /收件箱/ }),
        );
        const inbox = page.locator('.exhibition-inbox');
        await inbox.waitFor({ state: 'visible' });
        await delay(1900);
        await clickWithCursor(
          page,
          inbox.getByRole('button', { name: '1 小时后提醒' }).first(),
        );
        await delay(1500);
        await clickWithCursor(
          page,
          inbox.getByRole('button', { name: '关闭收件箱' }),
        );
        await delay(900);

        const pet = page.getByRole('button', {
          name: 'Hazel 桌宠，单击说话，双击收起',
        });
        // The idle breathing motion makes the pet button unstable for
        // Playwright's actionability check; honor the reviewed reduced-motion
        // path for this one click instead of forcing it.
        await page.emulateMedia({ reducedMotion: 'reduce' });
        await clickWithCursor(page, pet);
        await page
          .locator('.exhibition-pet__bubble')
          .waitFor({ state: 'visible' });
        await delay(1600);
        await page.keyboard.press('Control+k');
        await palette.waitFor({ state: 'visible' });
        await delay(1300);
        stills.push(
          await captureStill(
            page,
            '07-command-palette-inbox-pet.png',
            sandbox.root,
          ),
        );
        await delay(1400);
      },
    });

    const total = Object.values(durations).reduce(
      (sum, value) => sum + value,
      0,
    );
    console.error(
      `[record] six acts: ${total.toFixed(1)} s of real-machine footage`,
    );
    for (const still of stills) {
      console.error(`[still] ${toPosixPath(still)}`);
    }
    console.log(
      JSON.stringify(
        { durations, stills, totalSeconds: Number(total.toFixed(1)) },
        null,
        2,
      ),
    );
  } finally {
    if (browser !== null) await browser.close().catch(() => undefined);
    if (app !== null) {
      await stopChild(app.child).catch(() => undefined);
      await closeStream(app.logStream);
    }
    rmSync(sandbox.root, { force: true, recursive: true });
  }
};

await main();
