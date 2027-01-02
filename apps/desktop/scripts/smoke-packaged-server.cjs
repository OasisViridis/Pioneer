'use strict';

const fs = require('node:fs');
const os = require('node:os');
const net = require('node:net');
const path = require('node:path');
const { spawn, execFile, execFileSync } = require('node:child_process');
const { createRequire } = require('node:module');
const {
  FuseV1Options,
  FuseVersion,
  flipFuses,
  getCurrentFuseWire,
} = require('@electron/fuses');

const desktopDir = path.resolve(__dirname, '..');
const repoRoot = path.resolve(desktopDir, '..', '..');
const rootRequire = createRequire(path.join(repoRoot, 'package.json'));

const STRIPPED_WIN_PATH = 'C:\\Windows\\System32;C:\\Windows';
const STRIPPED_POSIX_PATH = '/usr/bin:/bin';
const STRIPPED_PATH =
  process.platform === 'win32' ? STRIPPED_WIN_PATH : STRIPPED_POSIX_PATH;

function assert(condition, message) {
  if (!condition) throw new Error(`Assertion failed: ${message}`);
}

function getFreePort() {
  return new Promise((resolve, reject) => {
    const s = net.createServer();
    s.listen(0, '127.0.0.1', () => {
      const addr = s.address();
      const port = typeof addr === 'object' && addr !== null ? addr.port : 0;
      s.close(() => resolve(port));
    });
    s.on('error', reject);
  });
}

function findFilesRecursive(dir, predicate, acc = []) {
  if (!fs.existsSync(dir)) return acc;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) findFilesRecursive(full, predicate, acc);
    else if (entry.isFile() && predicate(full)) acc.push(full);
  }
  return acc;
}

function resolvePackagedDir() {
  if (process.env.PIONEER_PACKAGED_DIR) return process.env.PIONEER_PACKAGED_DIR;
  const candidates =
    process.platform === 'win32'
      ? [
          path.join(desktopDir, 'out', 'Pioneer-win32-x64'),
          path.join(desktopDir, 'out', '@pioneer-desktop-win32-x64'),
        ]
      : [
          path.join(
            desktopDir,
            'out',
            `Pioneer-${process.platform}-${process.arch}`,
          ),
        ];
  for (const dir of candidates) {
    if (fs.existsSync(path.join(dir, 'resources', 'server'))) return dir;
  }
  return candidates[0];
}

function findPackagedExePath(packagedDir) {
  if (process.platform !== 'win32') {
    return path.join(
      packagedDir,
      'Pioneer.app',
      'Contents',
      'MacOS',
      'Pioneer',
    );
  }
  const exes = fs
    .readdirSync(packagedDir)
    .filter(
      (f) =>
        f.toLowerCase().endsWith('.exe') && f.toLowerCase() !== 'elevate.exe',
    );
  const preferred =
    exes.find((f) => f.toLowerCase() === 'pioneer.exe') ||
    exes.find((f) => f.toLowerCase().includes('pioneer')) ||
    exes[0];
  assert(preferred !== undefined, `packaged .exe found in ${packagedDir}`);
  return path.join(packagedDir, preferred);
}

function verifyPackagedLayout(packagedDir) {
  const exePath = findPackagedExePath(packagedDir);
  const resourcesDir =
    process.platform === 'win32'
      ? path.join(packagedDir, 'resources')
      : path.join(packagedDir, 'Pioneer.app', 'Contents', 'Resources');
  const serverDir = path.join(resourcesDir, 'server');

  for (const required of [
    exePath,
    path.join(serverDir, 'bin.mjs'),
    path.join(serverDir, 'client', 'index.html'),
    path.join(serverDir, 'node_modules', 'node-pty'),
  ]) {
    assert(
      fs.existsSync(required),
      `expected packaged path to exist: ${required}`,
    );
  }

  return { exePath, resourcesDir, serverDir };
}

async function checkRunAsNodeFuseDisabled(exePath) {
  const wire = await getCurrentFuseWire(exePath, FuseVersion.V1);
  const runAsNodeByte = wire[FuseV1Options.RunAsNode];
  const enabled = runAsNodeByte === 49 || runAsNodeByte === '1';
  assert(
    !enabled,
    `RunAsNode fuse must be false in packaged binary (wire=${JSON.stringify(wire)})`,
  );
  return { runAsNodeDisabled: true, runAsNodeByte };
}

function buildStrippedEnv(extra) {
  const env = { ...process.env, ...extra };
  delete env.ELECTRON_RUN_AS_NODE;
  delete env.NODE_OPTIONS;
  delete env.PIONEER_SERVER_URL;
  delete env.PIONEER_SERVER_ENTRY;
  delete env.PIONEER_E2E;
  delete env.PIONEER_E2E_USER_DATA;
  env.PATH = STRIPPED_PATH;
  env.T3CODE_LOG_LEVEL = env.T3CODE_LOG_LEVEL || 'warn';
  const clean = {};
  for (const [k, v] of Object.entries(env)) {
    if (typeof v === 'string') clean[k] = v;
  }
  return clean;
}

function safeRmSync(dir) {
  const sleeper = new Int32Array(new SharedArrayBuffer(4));
  for (let attempt = 0; attempt < 12; attempt++) {
    try {
      fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
      return;
    } catch {
      Atomics.wait(sleeper, 0, 0, 250);
    }
  }
}

function killTreeSync(pid) {
  if (pid === undefined || pid === null) return;
  if (process.platform === 'win32') {
    try {
      execFileSync('taskkill', ['/pid', String(pid), '/T', '/F'], {
        stdio: 'ignore',
      });
    } catch {
      // already exited
    }
  } else {
    try {
      process.kill(pid, 'SIGKILL');
    } catch {
      // ignore
    }
  }
}

function killProcessesMatchingCommandLine(needle) {
  if (process.platform !== 'win32') return;
  const systemRoot = process.env.SystemRoot || 'C:\\Windows';
  const psExe = path.join(
    systemRoot,
    'System32',
    'WindowsPowerShell',
    'v1.0',
    'powershell.exe',
  );
  const escaped = needle.replace(/'/g, "''");
  const script = `Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -like '*${escaped}*' -and $_.ProcessId -ne ${String(process.pid)} } | Select-Object -ExpandProperty ProcessId`;
  try {
    const out = execFileSync(psExe, ['-NoProfile', '-Command', script], {
      encoding: 'utf8',
      env: { SystemRoot: systemRoot, PATH: STRIPPED_WIN_PATH },
      timeout: 15_000,
    }).trim();
    for (const line of out.split(/\r?\n/)) {
      const pid = Number(line.trim());
      if (Number.isInteger(pid) && pid > 0) killTreeSync(pid);
    }
  } catch {
    // best-effort cleanup
  }
}

function queryUtilityProcesses(userDataNeedle) {
  if (process.platform !== 'win32') return [];
  const systemRoot = process.env.SystemRoot || 'C:\\Windows';
  const psExe = path.join(
    systemRoot,
    'System32',
    'WindowsPowerShell',
    'v1.0',
    'powershell.exe',
  );
  const escaped = userDataNeedle.replace(/'/g, "''");
  const script = `Get-CimInstance Win32_Process -Filter "Name like '%desktop.exe' or Name = 'Pioneer.exe'" | Where-Object { $_.CommandLine -like '*${escaped}*' } | Select-Object ProcessId,ParentProcessId,Name,ExecutablePath,CommandLine | ConvertTo-Json -Compress`;
  const out = execFileSync(psExe, ['-NoProfile', '-Command', script], {
    encoding: 'utf8',
    env: { SystemRoot: systemRoot, PATH: STRIPPED_WIN_PATH },
    timeout: 15_000,
  }).trim();
  if (out.length === 0) return [];
  const parsed = JSON.parse(out);
  return (Array.isArray(parsed) ? parsed : [parsed]).filter(
    (row) =>
      typeof row.CommandLine === 'string' &&
      row.CommandLine.includes('--type=utility') &&
      row.CommandLine.includes('node.mojom.NodeService'),
  );
}

function connectRpcWebSocket(wsBaseUrl, ticket, timeoutMs = 15_000) {
  return new Promise((resolve, reject) => {
    const wsUrl = `${wsBaseUrl}/ws?orchestrationProtocol=2&wsTicket=${encodeURIComponent(ticket)}`;
    const ws = new WebSocket(wsUrl);
    let seq = 1;
    const pending = new Map();
    const timer = setTimeout(() => {
      ws.close();
      reject(
        new Error(`WS RPC connect timed out after ${String(timeoutMs)}ms`),
      );
    }, timeoutMs);

    ws.addEventListener('message', (event) => {
      let parsed;
      try {
        parsed = JSON.parse(String(event.data));
      } catch {
        return;
      }
      const list = Array.isArray(parsed) ? parsed : [parsed];
      for (const msg of list) {
        if (
          msg &&
          typeof msg === 'object' &&
          msg._tag === 'Exit' &&
          pending.has(msg.requestId)
        ) {
          const entry = pending.get(msg.requestId);
          pending.delete(msg.requestId);
          entry.resolve(msg);
        }
      }
    });
    ws.addEventListener(
      'open',
      () => {
        clearTimeout(timer);
        resolve({
          request: (tag, payload) =>
            new Promise((res, rej) => {
              const id = String(seq++);
              const reqTimer = setTimeout(() => {
                pending.delete(id);
                rej(new Error(`WS RPC ${tag} timed out`));
              }, timeoutMs);
              pending.set(id, {
                resolve: (msg) => {
                  clearTimeout(reqTimer);
                  res(msg);
                },
              });
              ws.send(
                JSON.stringify({
                  _tag: 'Request',
                  id,
                  tag,
                  payload,
                  headers: [],
                }),
              );
            }),
          close: () => ws.close(),
        });
      },
      { once: true },
    );
    ws.addEventListener(
      'error',
      () => {
        clearTimeout(timer);
        reject(new Error('WS RPC socket error before open'));
      },
      { once: true },
    );
  });
}

function collectStrings(node, acc = []) {
  if (typeof node === 'string') {
    acc.push(node);
    return acc;
  }
  if (node && typeof node === 'object') {
    for (const value of Object.values(node)) collectStrings(value, acc);
  }
  return acc;
}

async function verifyServerHttpAuthAndPty(conn, cwdDir) {
  const { httpBaseUrl, wsBaseUrl, accessToken } = conn;
  assert(
    typeof accessToken === 'string' && accessToken.length > 20,
    'access token exchanged from bootstrap token',
  );

  const htmlRes = await fetch(`${httpBaseUrl}/`);
  assert(htmlRes.status === 200, `GET / status=${String(htmlRes.status)}`);
  const html = await htmlRes.text();
  assert(
    html.includes('Pioneer Web') || html.includes('id="root"'),
    'GET / returns bundled @pioneer/web HTML',
  );

  const shellRes = await fetch(`${httpBaseUrl}/api/orchestration/shell`, {
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'x-t3-orchestration-protocol': '2',
    },
  });
  assert(
    shellRes.status === 200,
    `GET /api/orchestration/shell status=${String(shellRes.status)}`,
  );
  const shellJson = await shellRes.json();

  const ticketRes = await fetch(`${httpBaseUrl}/api/auth/websocket-ticket`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: '{}',
  });
  assert(
    ticketRes.status === 200,
    `POST websocket-ticket status=${String(ticketRes.status)}`,
  );
  const { ticket } = await ticketRes.json();
  assert(
    typeof ticket === 'string' && ticket.length > 0,
    'websocket ticket minted',
  );

  const rpc = await connectRpcWebSocket(wsBaseUrl, ticket);
  const threadId = `packaged-smoke-${String(Date.now())}`;
  const marker = `PIONEER_CONPTY_${String(Date.now()).slice(-6)}`;
  let ptyOk = false;
  let openOk = false;
  try {
    const openMsg = await rpc.request('terminal.open', {
      threadId,
      terminalId: 'term-1',
      cwd: cwdDir,
      cols: 100,
      rows: 30,
    });
    const openText = JSON.stringify(openMsg);
    openOk =
      openText.includes('"Success"') && openText.includes('sessionGeneration');
    assert(openOk, `terminal.open RPC succeeded: ${openText.slice(0, 400)}`);

    await rpc.request('terminal.write', {
      threadId,
      terminalId: 'term-1',
      data: `echo ${marker}\r\n`,
    });

    const deadline = Date.now() + 20_000;
    while (Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, 600));
      const snapMsg = await rpc.request('terminal.open', {
        threadId,
        terminalId: 'term-1',
        cwd: cwdDir,
        cols: 100,
        rows: 30,
      });
      if (collectStrings(snapMsg).some((s) => s.includes(marker))) {
        ptyOk = true;
        break;
      }
    }
    assert(ptyOk, `ConPTY terminal history contained ${marker}`);
    await rpc
      .request('terminal.close', { threadId, terminalId: 'term-1' })
      .catch(() => undefined);
  } finally {
    rpc.close();
  }

  return {
    htmlStatus: htmlRes.status,
    shellStatus: shellRes.status,
    wsTerminalOpenOk: openOk,
    shellProjects: Array.isArray(shellJson.projects)
      ? shellJson.projects.length
      : null,
    conPtyMarker: marker,
  };
}

async function attemptPlaywrightElectronLaunch(exePath, baseTmp) {
  const { _electron } = rootRequire('@playwright/test');
  const launchUserData = path.join(baseTmp, 'pw-electron-user-data');
  fs.mkdirSync(launchUserData, { recursive: true });
  const env = buildStrippedEnv({
    APPDATA: path.join(baseTmp, 'pw-appdata'),
    LOCALAPPDATA: path.join(baseTmp, 'pw-localappdata'),
  });
  const started = Date.now();
  const unhandledHandler = () => {
    // Playwright 1.62 leaves an internal progress race promise that rejects after
    // timeout when --inspect=0 is ignored by the NodeCliInspect fuse.
  };
  process.on('unhandledRejection', unhandledHandler);
  try {
    const app = await _electron.launch({
      executablePath: exePath,
      args: [`--user-data-dir=${launchUserData}`],
      env,
      timeout: 12_000,
    });
    await app.close().catch(() => undefined);
    return {
      launchedViaElectronLaunch: true,
      ms: Date.now() - started,
      note: 'Playwright _electron.launch unexpectedly succeeded',
    };
  } catch (error) {
    return {
      launchedViaElectronLaunch: false,
      ms: Date.now() - started,
      error:
        error instanceof Error
          ? `${error.name}: ${error.message}`
          : String(error),
      reason:
        'Playwright _electron.launch waits for `Debugger listening on ws://...` from --inspect=0, which is disabled by the packaged EnableNodeCliInspectArguments:false security fuse (Chromium CDP --remote-debugging-port remains enabled).',
    };
  } finally {
    process.off('unhandledRejection', unhandledHandler);
    killProcessesMatchingCommandLine(launchUserData);
  }
}

async function runPackagedCdpUiProof(exePath, resourcesDir, serverDir) {
  const { chromium } = rootRequire('@playwright/test');
  const baseTmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pioneer-pkg-cdp-'));
  const userDataDir = path.join(baseTmp, 'user-data');
  fs.mkdirSync(userDataDir, { recursive: true });
  fs.mkdirSync(path.join(baseTmp, 'appdata'), { recursive: true });
  fs.mkdirSync(path.join(baseTmp, 'localappdata'), { recursive: true });
  fs.writeFileSync(
    path.join(userDataDir, 'pioneer-theme.json'),
    '{"theme":"dark"}\n',
    'utf8',
  );

  const port = await getFreePort();
  const env = buildStrippedEnv({
    APPDATA: path.join(baseTmp, 'appdata'),
    LOCALAPPDATA: path.join(baseTmp, 'localappdata'),
  });
  assert(
    !env.PATH.toLowerCase().includes('node'),
    'child PATH contains zero node directories',
  );
  assert(
    !('ELECTRON_RUN_AS_NODE' in env),
    'ELECTRON_RUN_AS_NODE is unset in child env',
  );

  const child = spawn(
    exePath,
    [
      `--user-data-dir=${userDataDir}`,
      `--remote-debugging-port=${String(port)}`,
    ],
    { env, stdio: ['ignore', 'pipe', 'pipe'] },
  );
  let stderr = '';
  child.stderr.on('data', (d) => {
    stderr += d.toString();
  });

  let browser = null;
  const startedAt = Date.now();
  try {
    let browserWsUrl = null;
    for (let i = 0; i < 90; i++) {
      if (child.exitCode !== null) {
        throw new Error(
          `packaged exe exited early (${String(child.exitCode)}): ${stderr.slice(0, 800)}`,
        );
      }
      try {
        const r = await fetch(`http://127.0.0.1:${String(port)}/json/version`);
        if (r.ok) {
          const j = await r.json();
          browserWsUrl =
            j.webSocketDebuggerUrl || `http://127.0.0.1:${String(port)}`;
          break;
        }
      } catch {
        // waiting for DevTools
      }
      await new Promise((r) => setTimeout(r, 400));
    }
    assert(
      browserWsUrl !== null,
      `packaged Chromium CDP listening (stderr: ${stderr.slice(0, 400)})`,
    );

    browser = await chromium.connectOverCDP(`http://127.0.0.1:${String(port)}`);
    const context = browser.contexts()[0];
    let page = context.pages().find((p) => p.url().includes('index.html'));
    for (let i = 0; i < 60 && !page; i++) {
      await new Promise((r) => setTimeout(r, 500));
      page = context.pages().find((p) => p.url().includes('index.html'));
    }
    assert(page !== undefined, 'found packaged main_window page via CDP');

    await page.waitForFunction(
      () => {
        const root = document.getElementById('root');
        return (
          root !== null &&
          root.childElementCount > 0 &&
          !document.body.innerText.includes('正在连接 Pioneer 控制面服务') &&
          document.querySelector('.recovery-state') === null
        );
      },
      null,
      { timeout: 45_000 },
    );

    const appInfo = await page.evaluate(async () => {
      const bridge = window.pioneerDesktop;
      if (!bridge) throw new Error('pioneerDesktop bridge missing');
      return bridge.getAppInfo();
    });
    assert(
      appInfo.isPackaged === true && appInfo.buildMode === 'production',
      `app is packaged production: ${JSON.stringify(appInfo)}`,
    );

    const conn = await page.evaluate(async () => {
      const bridge = window.pioneerDesktop;
      if (!bridge) throw new Error('pioneerDesktop bridge missing');
      return bridge.getServerConnection();
    });
    assert(
      conn && conn.managedByDesktop === true,
      `managed server connection: ${JSON.stringify(conn)}`,
    );

    const uiProbe = await page.evaluate(() => ({
      url: location.href,
      theme: document.documentElement.dataset.theme ?? null,
      backgroundColor: getComputedStyle(document.documentElement)
        .backgroundColor,
      rootChildren: document.getElementById('root')?.childElementCount ?? 0,
      textSample: document.body.innerText.slice(0, 160),
    }));
    assert(
      uiProbe.url.startsWith('file://') && uiProbe.url.includes('app.asar'),
      `renderer loaded from app.asar: ${uiProbe.url}`,
    );
    assert(
      uiProbe.theme === 'dark' && uiProbe.rootChildren > 0,
      `dark V22 workbench rendered: ${JSON.stringify(uiProbe)}`,
    );

    // Confirm a utilityProcess NodeService child belongs to this packaged instance, and no node.exe is used.
    const nodeServiceRows = queryUtilityProcesses(userDataDir);
    assert(
      nodeServiceRows.length > 0,
      `Electron utilityProcess node.mojom.NodeService child exists for ${userDataDir}`,
    );
    assert(
      processRowsHaveOnlyPackagedExe(nodeServiceRows, path.dirname(exePath)),
      'server child image path is packaged Pioneer desktop exe, not node.exe',
    );

    const serverChecks = await verifyServerHttpAuthAndPty(conn, userDataDir);
    const sqliteFiles = findFilesRecursive(
      userDataDir,
      (f) =>
        /state.*\.sqlite$/.test(path.basename(f)) && fs.statSync(f).size > 0,
    );
    assert(
      sqliteFiles.length > 0,
      `SQLite database persisted under ${userDataDir}`,
    );

    return {
      packagedExeLaunchedAndDriven: true,
      controlTransport: 'chromium.connectOverCDP (Playwright)',
      exePath,
      elapsedMs: Date.now() - startedAt,
      electronMainPid: child.pid,
      utilityNodeServiceProcesses: nodeServiceRows.map((r) => ({
        pid: r.ProcessId,
        parentPid: r.ParentProcessId,
        name: r.Name,
      })),
      appInfo: { isPackaged: appInfo.isPackaged, buildMode: appInfo.buildMode },
      uiProbe,
      httpBaseUrl: conn.httpBaseUrl,
      environmentId: conn.environmentId,
      serverChecks,
      sqliteFiles: sqliteFiles.map((f) => path.relative(userDataDir, f)),
      childPathEnv: env.PATH,
      electronRunAsNodeInEnv: 'ELECTRON_RUN_AS_NODE' in env,
      resourcesDir,
      serverDir,
    };
  } finally {
    if (browser !== null) {
      await browser.close().catch(() => undefined);
    }
    killTreeSync(child.pid);
    safeRmSync(baseTmp);
  }
}

function processRowsHaveOnlyPackagedExe(rows, expectedDir) {
  return rows.every((r) => {
    const exe = String(r.ExecutablePath || '').toLowerCase();
    return (
      exe.startsWith(expectedDir.toLowerCase()) &&
      exe.endsWith('.exe') &&
      !exe.endsWith('node.exe')
    );
  });
}

function mirrorHardlinkSync(srcDir, destDir, rootSrcDir) {
  fs.mkdirSync(destDir, { recursive: true });
  for (const entry of fs.readdirSync(srcDir, { withFileTypes: true })) {
    const src = path.join(srcDir, entry.name);
    const dest = path.join(destDir, entry.name);
    if (entry.isDirectory()) {
      mirrorHardlinkSync(src, dest, rootSrcDir);
    } else if (entry.isFile()) {
      if (
        path.resolve(srcDir) === path.resolve(rootSrcDir) &&
        entry.name.toLowerCase() === 'electron.exe'
      ) {
        fs.copyFileSync(src, dest);
      } else {
        try {
          fs.linkSync(src, dest);
        } catch {
          fs.copyFileSync(src, dest);
        }
      }
    }
  }
}

async function runDirectUtilityProof(serverDir, baseTmpRoot) {
  const electronDistDir = path.join(
    path.dirname(rootRequire.resolve('electron/package.json')),
    'dist',
  );
  const electronDir = path.join(baseTmpRoot, 'electron-nonode');
  mirrorHardlinkSync(electronDistDir, electronDir, electronDistDir);
  const patchedExe = path.join(electronDir, 'electron.exe');
  await flipFuses(patchedExe, {
    version: FuseVersion.V1,
    [FuseV1Options.RunAsNode]: false,
    strictlyRequireAllFuses: false,
  });
  const fuseInfo = await checkRunAsNodeFuseDisabled(patchedExe);

  const port = await getFreePort();
  const token = `fallback-bootstrap-${String(Date.now())}-${String(Math.random()).slice(2)}`;
  const fallbackHome = path.join(baseTmpRoot, 'fallback-server-home');
  const mainScript = path.join(baseTmpRoot, 'fallback-main.cjs');
  const marker = `PIONEER_FALLBACK_PTY_${String(Date.now()).slice(-6)}`;

  fs.writeFileSync(
    mainScript,
    `
const fs = require('node:fs');
const path = require('node:path');
const { app, utilityProcess } = require('electron');
function collectStrings(node, acc = []) {
  if (typeof node === 'string') { acc.push(node); return acc; }
  if (node && typeof node === 'object') for (const v of Object.values(node)) collectStrings(v, acc);
  return acc;
}
app.whenReady().then(async () => {
  const serverEntry = ${JSON.stringify(path.join(serverDir, 'bin.mjs'))};
  const serverBaseDir = ${JSON.stringify(fallbackHome)};
  fs.mkdirSync(serverBaseDir, { recursive: true });
  const env = { ...process.env, PATH: ${JSON.stringify(STRIPPED_WIN_PATH)}, T3CODE_LOG_LEVEL: 'warn' };
  delete env.ELECTRON_RUN_AS_NODE;
  const child = utilityProcess.fork(serverEntry, ['serve', '--bootstrap-parent-port'], { cwd: serverBaseDir, env, stdio: 'pipe' });
  let logs = '';
  child.stdout?.on('data', (d) => { logs += d.toString(); });
  child.stderr?.on('data', (d) => { logs += d.toString(); });
  let exitCode = null;
  child.on('exit', (c) => { exitCode = c; });
  child.on('spawn', () => {
    child.postMessage(${JSON.stringify({
      mode: 'desktop',
      noBrowser: true,
      port,
      t3Home: fallbackHome,
      host: '127.0.0.1',
      desktopBootstrapToken: token,
      tailscaleServeEnabled: false,
      tailscaleServePort: 443,
    })});
  });
  const httpBaseUrl = 'http://127.0.0.1:${String(port)}';
  const wsBaseUrl = 'ws://127.0.0.1:${String(port)}';
  const deadline = Date.now() + 45000;
  let desc = null;
  while (Date.now() < deadline) {
    if (exitCode !== null) break;
    try {
      const r = await fetch(httpBaseUrl + '/.well-known/t3/environment');
      if (r.ok) { desc = await r.json(); break; }
    } catch {}
    await new Promise((r) => setTimeout(r, 300));
  }
  let tokenOk = false, htmlStatus = 0, htmlOk = false, shellStatus = 0, sqliteCount = 0, ptyOk = false, wsSnapshotOk = false;
  try {
    const body = new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:token-exchange',
      subject_token: ${JSON.stringify(token)},
      subject_token_type: 'urn:t3:params:oauth:token-type:environment-bootstrap',
      requested_token_type: 'urn:ietf:params:oauth:token-type:access_token',
      client_label: 'Pioneer Fallback Smoke',
      client_device_type: 'desktop',
    }).toString();
    const tokRes = await fetch(httpBaseUrl + '/oauth/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body });
    tokenOk = tokRes.status === 200;
    const tok = await tokRes.json();
    const accessToken = tok.access_token || null;
    if (accessToken) {
      const hRes = await fetch(httpBaseUrl + '/');
      htmlStatus = hRes.status;
      const hText = await hRes.text();
      htmlOk = htmlStatus === 200 && (hText.includes('id="root"') || hText.includes('Pioneer Web'));
      const sRes = await fetch(httpBaseUrl + '/api/orchestration/shell', { headers: { Authorization: 'Bearer ' + accessToken, 'x-t3-orchestration-protocol': '2' } });
      shellStatus = sRes.status;
      const tRes = await fetch(httpBaseUrl + '/api/auth/websocket-ticket', { method: 'POST', headers: { Authorization: 'Bearer ' + accessToken, 'Content-Type': 'application/json' }, body: '{}' });
      const { ticket } = await tRes.json();
      const ws = new WebSocket(wsBaseUrl + '/ws?orchestrationProtocol=2&wsTicket=' + encodeURIComponent(ticket));
      await new Promise((res, rej) => { ws.addEventListener('open', res, { once: true }); ws.addEventListener('error', rej, { once: true }); });
      let seq = 1;
      const pending = new Map();
      ws.addEventListener('message', (ev) => {
        const raw = JSON.parse(String(ev.data));
        for (const m of (Array.isArray(raw) ? raw : [raw])) {
          if (m && m._tag === 'Exit' && pending.has(m.requestId)) { pending.get(m.requestId)(m); pending.delete(m.requestId); }
        }
      });
      const req = (tag, payload) => new Promise((res) => { const id = String(seq++); pending.set(id, res); ws.send(JSON.stringify({ _tag: 'Request', id, tag, payload, headers: [] })); });
      const threadId = 'fallback-thread';
      const openRes = await req('terminal.open', { threadId, terminalId: 'term-1', cwd: serverBaseDir, cols: 100, rows: 30 });
      wsSnapshotOk = JSON.stringify(openRes).includes('"Success"');
      await req('terminal.write', { threadId, terminalId: 'term-1', data: 'echo ${marker}\\r\\n' });
      for (let i = 0; i < 25 && !ptyOk; i++) {
        await new Promise((r) => setTimeout(r, 500));
        const snap = await req('terminal.open', { threadId, terminalId: 'term-1', cwd: serverBaseDir, cols: 100, rows: 30 });
        if (collectStrings(snap).some((s) => s.includes('${marker}'))) ptyOk = true;
      }
      ws.close();
    }
  } catch (e) { logs += '\\nCHECK_ERR:' + String(e && e.stack || e); }
  const walkSqlite = (d) => {
    let n = 0;
    if (!fs.existsSync(d)) return n;
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const f = path.join(d, e.name);
      if (e.isDirectory()) n += walkSqlite(f);
      else if (/state.*\\.sqlite$/.test(e.name) && fs.statSync(f).size > 0) n++;
    }
    return n;
  };
  sqliteCount = walkSqlite(serverBaseDir);
  const out = { ready: !!desc, environmentId: desc && desc.environmentId, exitCode, tokenOk, htmlStatus, htmlOk, shellStatus, wsSnapshotOk, sqliteCount, ptyOk, marker: ${JSON.stringify(marker)}, childPathEnv: env.PATH, logsTail: logs.slice(-1500) };
  try { if (process.platform === 'win32') require('node:child_process').execFileSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' }); else child.kill(); } catch {}
  console.log('FALLBACK_RESULT_JSON:' + JSON.stringify(out));
  setTimeout(() => app.exit(desc ? 0 : 1), 200);
});
`,
    'utf8',
  );

  let proc = null;
  try {
    const stdout = await new Promise((resolve, reject) => {
      proc = execFile(
        patchedExe,
        [mainScript],
        {
          cwd: baseTmpRoot,
          env: buildStrippedEnv({}),
          timeout: 90_000,
          maxBuffer: 8 * 1024 * 1024,
        },
        (error, so, se) => {
          if (error && !String(so).includes('FALLBACK_RESULT_JSON:')) {
            reject(
              new Error(
                `fallback electron failed: ${error.message}\n${String(se).slice(-1000)}`,
              ),
            );
          } else {
            resolve(String(so));
          }
        },
      );
      proc.on('error', reject);
    });
    const line = stdout
      .split(/\r?\n/)
      .find((l) => l.startsWith('FALLBACK_RESULT_JSON:'));
    assert(
      line,
      `fallback stdout contained result JSON: ${stdout.slice(-1000)}`,
    );
    const parsed = JSON.parse(line.slice('FALLBACK_RESULT_JSON:'.length));
    assert(
      parsed.ready === true &&
        parsed.tokenOk &&
        parsed.htmlOk &&
        parsed.shellStatus === 200 &&
        parsed.sqliteCount > 0 &&
        parsed.ptyOk === true,
      `fallback full proof checks passed: ${JSON.stringify(parsed)}`,
    );
    return {
      mode: 'fuse-patched-utilityProcess-direct-bin',
      fuse: fuseInfo,
      argv: ['serve', '--bootstrap-parent-port'],
      bootstrapTransport:
        'child.postMessage(DesktopBackendBootstrap) over process.parentPort',
      ...parsed,
    };
  } finally {
    if (proc !== null && proc.pid !== undefined) {
      killTreeSync(proc.pid);
    }
  }
}

async function main() {
  const packagedDir = resolvePackagedDir();
  const { exePath, resourcesDir, serverDir } =
    verifyPackagedLayout(packagedDir);
  const fuseInfo = await checkRunAsNodeFuseDisabled(exePath);
  console.log(
    `[smoke:packaged] verified packaged layout + RunAsNode:false fuse at ${packagedDir} (${path.basename(exePath)})`,
  );

  const baseTmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pioneer-pkg-root-'));
  try {
    // 1. Attempt Playwright _electron.launch on real packaged exe (documents exact fuse behavior).
    const electronLaunchAttempt = await attemptPlaywrightElectronLaunch(
      exePath,
      baseTmp,
    );
    console.log(
      '[smoke:packaged] Playwright _electron.launch attempt:',
      JSON.stringify(electronLaunchAttempt),
    );

    // 2. Drive the real fuse-intact packaged .exe (PATH stripped, no ELECTRON_RUN_AS_NODE) via Chromium CDP + Playwright.
    const packagedCdpResult = await runPackagedCdpUiProof(
      exePath,
      resourcesDir,
      serverDir,
    );
    console.log(
      '[smoke:packaged] real packaged .exe via CDP passed:',
      JSON.stringify(packagedCdpResult.serverChecks),
    );

    // 3. Also run bundled resources/server/bin.mjs directly under fuse-patched utilityProcess.fork with explicit --bootstrap-parent-port argv.
    const directFallbackTmp = path.join(baseTmp, 'direct-utility');
    const directUtilityProof = await runDirectUtilityProof(
      serverDir,
      directFallbackTmp,
    );
    console.log(
      '[smoke:packaged] direct fuse-patched utilityProcess bin.mjs --bootstrap-parent-port passed:',
      JSON.stringify({
        ready: directUtilityProof.ready,
        tokenOk: directUtilityProof.tokenOk,
        ptyOk: directUtilityProof.ptyOk,
      }),
    );

    console.log(
      'SMOKE_PACKAGED_RESULT=' +
        JSON.stringify(
          {
            fuseInfo,
            playwrightElectronLaunch: electronLaunchAttempt,
            packagedCdpResult,
            directUtilityProof,
          },
          null,
          2,
        ),
    );
  } finally {
    safeRmSync(baseTmp);
  }
}

main().catch((error) => {
  console.error('[smoke:packaged] FAILED:', error);
  process.exit(1);
});
