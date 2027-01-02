import { spawn, type ChildProcess } from 'node:child_process';
import { utilityProcess, type UtilityProcess } from 'electron';
import crypto from 'node:crypto';
import { existsSync, mkdirSync, readdirSync } from 'node:fs';
import net from 'node:net';
import path from 'node:path';

import type { ServerConnectionInfo } from '../shared/contracts/desktop-bridge';

const GRANT_TYPE = 'urn:ietf:params:oauth:grant-type:token-exchange';
const BOOTSTRAP_TOKEN_TYPE =
  'urn:t3:params:oauth:token-type:environment-bootstrap';
const ACCESS_TOKEN_TYPE = 'urn:ietf:params:oauth:token-type:access_token';
const ORCHESTRATION_PROTOCOL_HEADER = 'x-t3-orchestration-protocol';
const MANAGED_SERVER_STRIPPED_ENV = new Set([
  'ELECTRON_RUN_AS_NODE',
  'T3CODE_DEV_AUTH_TOKEN',
  'PIONEER_SERVER_TOKEN',
  'PIONEER_SERVER_ACCESS_TOKEN',
]);

export function buildManagedServerChildEnv(
  baseEnv: NodeJS.ProcessEnv = process.env,
): NodeJS.ProcessEnv {
  const childEnv: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(baseEnv)) {
    if (!MANAGED_SERVER_STRIPPED_ENV.has(key.toUpperCase())) {
      childEnv[key] = value;
    }
  }
  childEnv.T3CODE_LOG_LEVEL = baseEnv.PIONEER_SERVER_LOG_LEVEL ?? 'warn';
  return childEnv;
}

function getFreeLoopbackPort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      if (!address || typeof address === 'string') {
        server.close(() => {
          reject(new Error('Failed to allocate loopback port'));
        });
        return;
      }
      server.close(() => {
        resolve(address.port);
      });
    });
    server.on('error', reject);
  });
}

export function findServerEntry(isPackaged: boolean): string {
  const configured = process.env.PIONEER_SERVER_ENTRY?.trim();
  if (configured !== undefined && configured.length > 0) {
    return path.resolve(configured);
  }

  if (isPackaged) {
    const packagedCandidates: string[] = [];
    if (
      typeof process.resourcesPath === 'string' &&
      process.resourcesPath.length > 0
    ) {
      packagedCandidates.push(
        path.join(process.resourcesPath, 'server', 'bin.mjs'),
        path.join(process.resourcesPath, 'server', 'dist', 'bin.mjs'),
      );
    }
    for (const candidate of packagedCandidates) {
      if (existsSync(candidate)) return candidate;
    }
    throw new Error(
      `Could not locate packaged @pioneer/server bundle (checked: ${
        packagedCandidates.join(', ') || 'process.resourcesPath unset'
      })`,
    );
  }

  const candidates: string[] = [];
  let current = process.cwd();
  for (let depth = 0; depth < 6; depth += 1) {
    candidates.push(path.join(current, 'apps', 'server', 'src', 'bin.ts'));
    const parent = path.dirname(current);
    if (parent === current) break;
    current = parent;
  }

  let dir = __dirname;
  for (let depth = 0; depth < 8; depth += 1) {
    candidates.push(path.join(dir, 'apps', 'server', 'src', 'bin.ts'));
    const parent = path.dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }

  for (const candidate of candidates) {
    if (existsSync(candidate)) return candidate;
  }
  throw new Error(
    `Could not locate @pioneer/server entry (checked: ${candidates.slice(0, 4).join(', ')})`,
  );
}

async function waitForServerEnvironment(
  httpBaseUrl: string,
  hasExited: () => number | null,
  getLogs: () => string,
  timeoutMs = 30_000,
): Promise<{ environmentId: string }> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const code = hasExited();
    if (code !== null) {
      throw new Error(
        `@pioneer/server exited early with code ${String(code)}:\n${getLogs()}`,
      );
    }
    try {
      const response = await fetch(`${httpBaseUrl}/.well-known/t3/environment`);
      if (response.ok) {
        const body = (await response.json()) as { environmentId?: string };
        if (typeof body.environmentId === 'string') {
          return { environmentId: body.environmentId };
        }
      }
    } catch {
      // Server still starting.
    }
    await new Promise<void>((resolve) => {
      setTimeout(resolve, 200);
    });
  }
  throw new Error(
    `Timed out waiting for @pioneer/server at ${httpBaseUrl}:\n${getLogs()}`,
  );
}

async function exchangeBootstrapToken(
  httpBaseUrl: string,
  bootstrapToken: string,
): Promise<string> {
  const body = new URLSearchParams({
    grant_type: GRANT_TYPE,
    subject_token: bootstrapToken,
    subject_token_type: BOOTSTRAP_TOKEN_TYPE,
    requested_token_type: ACCESS_TOKEN_TYPE,
    client_label: 'Pioneer Desktop',
    client_device_type: 'desktop',
  }).toString();

  const response = await fetch(`${httpBaseUrl}/oauth/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body,
  });
  if (!response.ok) {
    const detail = await response.text().catch(() => '');
    throw new Error(
      `Failed to exchange @pioneer/server bootstrap token (${String(response.status)}): ${detail}`,
    );
  }
  const payload = (await response.json()) as { access_token?: string };
  if (
    typeof payload.access_token !== 'string' ||
    payload.access_token.length === 0
  ) {
    throw new Error('Missing access_token from @pioneer/server /oauth/token');
  }
  return payload.access_token;
}

async function seedProjectsViaWs(
  connection: ServerConnectionInfo,
  directories: readonly { title: string; workspaceRoot: string }[],
): Promise<void> {
  if (directories.length === 0) return;

  const shellRes = await fetch(
    `${connection.httpBaseUrl}/api/orchestration/shell`,
    {
      headers: {
        Authorization: `Bearer ${connection.accessToken}`,
        [ORCHESTRATION_PROTOCOL_HEADER]: '2',
      },
    },
  );
  if (!shellRes.ok) return;
  const shell = (await shellRes.json()) as {
    projects?: { workspaceRoot?: string }[];
  };
  const existingRoots = new Set(
    (shell.projects ?? [])
      .map((item) => item.workspaceRoot?.toLowerCase())
      .filter((item): item is string => typeof item === 'string'),
  );
  const missing = directories.filter(
    (dir) => !existingRoots.has(dir.workspaceRoot.toLowerCase()),
  );
  if (missing.length === 0) return;

  const ticketRes = await fetch(
    `${connection.httpBaseUrl}/api/auth/websocket-ticket`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${connection.accessToken}`,
        'Content-Type': 'application/json',
      },
      body: '{}',
    },
  );
  if (!ticketRes.ok) return;
  const { ticket } = (await ticketRes.json()) as { ticket?: string };
  if (!ticket) return;

  const wsUrl = `${connection.wsBaseUrl}/ws?orchestrationProtocol=2&wsTicket=${encodeURIComponent(ticket)}`;
  const ws = new WebSocket(wsUrl);
  await new Promise<void>((resolve, reject) => {
    ws.addEventListener(
      'open',
      () => {
        resolve();
      },
      { once: true },
    );
    ws.addEventListener(
      'error',
      () => {
        reject(new Error('WS seed connect failed'));
      },
      { once: true },
    );
  });

  try {
    let reqId = 1;
    for (const dir of missing) {
      const id = String(reqId++);
      const projectId = `proj-${crypto
        .createHash('sha256')
        .update(dir.workspaceRoot.toLowerCase())
        .digest('hex')
        .slice(0, 12)}`;
      await new Promise<void>((resolve) => {
        const onMessage = (event: MessageEvent): void => {
          try {
            const raw = JSON.parse(String(event.data)) as unknown;
            const list = Array.isArray(raw) ? raw : [raw];
            for (const msg of list) {
              const record = msg as { _tag?: string; requestId?: string };
              if (record._tag === 'Exit' && record.requestId === id) {
                ws.removeEventListener('message', onMessage);
                resolve();
                return;
              }
            }
          } catch {
            // ignore parse errors
          }
        };
        ws.addEventListener('message', onMessage);
        ws.send(
          JSON.stringify({
            _tag: 'Request',
            id,
            tag: 'projects.mutate',
            payload: {
              type: 'project.create',
              commandId: `cmd-seed-${crypto.randomUUID()}`,
              projectId,
              title: dir.title,
              workspaceRoot: dir.workspaceRoot,
            },
            headers: [],
          }),
        );
      });
    }
  } finally {
    ws.close();
  }
}

export interface ManagedServerOptions {
  readonly userDataDir: string;
  readonly isPackaged: boolean;
  readonly allowedOrigin?: string;
  readonly seedWorkspaceRoot?: string | null;
}

function isNodeChildProcess(
  child: ChildProcess | UtilityProcess,
): child is ChildProcess {
  return 'stdin' in child;
}

export class ServerSupervisor {
  private child: ChildProcess | UtilityProcess | null = null;
  private connection: ServerConnectionInfo | null = null;
  private exitCode: number | null = null;
  private readonly logs: string[] = [];

  async start(options: ManagedServerOptions): Promise<ServerConnectionInfo> {
    if (this.connection !== null) return this.connection;

    const externalUrl = process.env.PIONEER_SERVER_URL?.trim();
    if (externalUrl !== undefined && externalUrl.length > 0) {
      const httpBaseUrl = externalUrl.replace(/\/+$/, '');
      const wsBaseUrl = httpBaseUrl
        .replace(/^https:/i, 'wss:')
        .replace(/^http:/i, 'ws:');
      const envDescriptor = await waitForServerEnvironment(
        httpBaseUrl,
        () => null,
        () => '',
        10_000,
      );
      const preIssuedAccess = process.env.PIONEER_SERVER_ACCESS_TOKEN?.trim();
      const bootstrap = process.env.PIONEER_SERVER_TOKEN?.trim();
      const accessToken =
        preIssuedAccess !== undefined && preIssuedAccess.length > 0
          ? preIssuedAccess
          : bootstrap !== undefined && bootstrap.length > 0
            ? await exchangeBootstrapToken(httpBaseUrl, bootstrap)
            : '';
      this.connection = {
        httpBaseUrl,
        wsBaseUrl,
        accessToken,
        environmentId: envDescriptor.environmentId,
        managedByDesktop: false,
      };
      return this.connection;
    }

    const port = await getFreeLoopbackPort();
    const serverEntry = findServerEntry(options.isPackaged);
    const serverBaseDir = path.join(options.userDataDir, 'server');
    mkdirSync(serverBaseDir, { recursive: true });
    const bootstrapToken = crypto.randomBytes(32).toString('hex');
    const httpBaseUrl = `http://127.0.0.1:${String(port)}`;
    const wsBaseUrl = `ws://127.0.0.1:${String(port)}`;

    const childEnv = buildManagedServerChildEnv(process.env);

    const bootstrap = {
      mode: 'desktop' as const,
      noBrowser: true,
      port,
      t3Home: serverBaseDir,
      host: '127.0.0.1',
      desktopBootstrapToken: bootstrapToken,
      tailscaleServeEnabled: false,
      tailscaleServePort: 443,
    };
    this.exitCode = null;

    if (options.isPackaged) {
      const serverArgs = [
        'serve',
        '--bootstrap-parent-port',
        ...(options.allowedOrigin !== undefined
          ? ['--dev-url', options.allowedOrigin]
          : []),
      ];
      const child = utilityProcess.fork(serverEntry, serverArgs, {
        cwd: serverBaseDir,
        env: childEnv,
        stdio: 'pipe',
      });
      this.child = child;
      child.once('spawn', () => {
        child.postMessage(bootstrap);
      });
      child.stdout?.on('data', (chunk: Buffer | string) => {
        this.pushLog(`[out] ${chunk.toString()}`);
      });
      child.stderr?.on('data', (chunk: Buffer | string) => {
        this.pushLog(`[err] ${chunk.toString()}`);
      });
      child.on('exit', (code) => {
        this.exitCode = code;
      });
    } else {
      const rawNodeBin = process.env.PIONEER_NODE_BINARY?.trim();
      const nodeBin =
        rawNodeBin !== undefined && rawNodeBin.length > 0 ? rawNodeBin : 'node';
      const args = [
        serverEntry,
        'serve',
        '--bootstrap-fd',
        '0',
        ...(options.allowedOrigin !== undefined
          ? ['--dev-url', options.allowedOrigin]
          : []),
      ];

      const child = spawn(nodeBin, args, {
        cwd: path.resolve(path.dirname(serverEntry), '../../..'),
        env: childEnv,
        stdio: ['pipe', 'pipe', 'pipe'],
        windowsHide: true,
      });
      child.stdin.end(`${JSON.stringify(bootstrap)}\n`);
      this.child = child;
      child.stdout.on('data', (chunk: Buffer) => {
        this.pushLog(`[out] ${chunk.toString('utf8')}`);
      });
      child.stderr.on('data', (chunk: Buffer) => {
        this.pushLog(`[err] ${chunk.toString('utf8')}`);
      });
      child.on('exit', (code) => {
        this.exitCode = code ?? 1;
      });
    }

    const descriptor = await waitForServerEnvironment(
      httpBaseUrl,
      () => this.exitCode,
      () => this.logs.join(''),
    );
    const accessToken = await exchangeBootstrapToken(
      httpBaseUrl,
      bootstrapToken,
    );

    const connection: ServerConnectionInfo = {
      httpBaseUrl,
      wsBaseUrl,
      accessToken,
      environmentId: descriptor.environmentId,
      managedByDesktop: true,
    };
    this.connection = connection;

    if (
      !options.isPackaged &&
      options.seedWorkspaceRoot !== undefined &&
      options.seedWorkspaceRoot !== null &&
      existsSync(options.seedWorkspaceRoot)
    ) {
      const entries = readdirSync(options.seedWorkspaceRoot, {
        withFileTypes: true,
      })
        .filter((entry) => entry.isDirectory() && !entry.name.startsWith('.'))
        .sort((left, right) => left.name.localeCompare(right.name))
        .map((entry) => ({
          title: entry.name,
          workspaceRoot: path.join(options.seedWorkspaceRoot ?? '', entry.name),
        }));
      await seedProjectsViaWs(connection, entries).catch(() => undefined);
    }

    return connection;
  }

  getConnection(): ServerConnectionInfo | null {
    return this.connection;
  }

  async stop(): Promise<void> {
    const child = this.child;
    this.child = null;
    this.connection = null;
    if (child === null) return;
    if (this.exitCode !== null) return;
    if (isNodeChildProcess(child) && child.exitCode !== null) return;

    const exited = new Promise<void>((resolve) => {
      if (isNodeChildProcess(child)) {
        child.once('exit', () => {
          resolve();
        });
      } else {
        child.once('exit', () => {
          resolve();
        });
      }
    });

    if (process.platform === 'win32' && child.pid !== undefined) {
      await new Promise<void>((resolve) => {
        const killer = spawn(
          'taskkill',
          ['/pid', String(child.pid), '/T', '/F'],
          {
            stdio: 'ignore',
            windowsHide: true,
          },
        );
        killer.once('close', () => {
          resolve();
        });
        killer.once('error', () => {
          resolve();
        });
      });
    } else {
      try {
        if (isNodeChildProcess(child)) child.kill('SIGTERM');
        else child.kill();
      } catch {
        // Ignore if already exited.
      }
    }

    const timedOut = await Promise.race([
      exited.then(() => false),
      new Promise<boolean>((resolve) => {
        setTimeout(() => {
          resolve(true);
        }, 3_000).unref();
      }),
    ]);

    if (timedOut) {
      try {
        if (isNodeChildProcess(child)) child.kill('SIGKILL');
        else child.kill();
      } catch {
        // Best-effort cleanup.
      }
    }
  }

  private pushLog(line: string): void {
    this.logs.push(line);
    if (this.logs.length > 80) this.logs.shift();
  }
}
