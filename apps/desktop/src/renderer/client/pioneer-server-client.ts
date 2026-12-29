import type { ServerConnectionInfo } from '../../shared/contracts/desktop-bridge';
import type {
  ModelSelection,
  ProviderDescriptor,
  RuntimeMode,
} from '../../shared/contracts/workspace';

const GRANT_TYPE = 'urn:ietf:params:oauth:grant-type:token-exchange';
const BOOTSTRAP_TOKEN_TYPE =
  'urn:t3:params:oauth:token-type:environment-bootstrap';
const ACCESS_TOKEN_TYPE = 'urn:ietf:params:oauth:token-type:access_token';
const ORCHESTRATION_PROTOCOL_HEADER = 'x-t3-orchestration-protocol';

export interface WireProjectShell {
  id: string;
  title: string;
  workspaceRoot: string;
  repositoryIdentity?: {
    canonicalKey?: string;
    displayName?: string;
  } | null;
  defaultModelSelection?: ModelSelection | null;
  pinnedAt?: string | null;
  archivedAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface WireThreadShell {
  id: string;
  projectId: string;
  title: string;
  providerInstanceId: string;
  modelSelection: ModelSelection;
  runtimeMode: RuntimeMode;
  interactionMode: 'default' | 'plan';
  branch: string | null;
  worktreePath: string | null;
  lineage?: {
    parentThreadId?: string | null;
    relationshipToParent?: 'fork' | 'subagent' | null;
    rootThreadId?: string;
  };
  status: string;
  lastError?: string | null;
  pendingRuntimeRequest?: {
    id: string;
    kind: string;
    createdAt: string;
  } | null;
  latestVisibleMessage?: {
    id: string;
    role: string;
    text: string;
    updatedAt: string;
  } | null;
  createdAt: string;
  updatedAt: string;
  archivedAt: string | null;
  settledOverride: 'settled' | 'active' | null;
  settledAt: string | null;
  snoozedUntil?: string | null;
  snoozedAt?: string | null;
  pinnedAt?: string | null;
  deletedAt: string | null;
}

export interface WireShellSnapshot {
  schemaVersion: number;
  snapshotSequence: number;
  eventLogId?: string;
  projects: WireProjectShell[];
  threads: WireThreadShell[];
  archivedThreads: WireThreadShell[];
}

export interface WireConversationMessage {
  id: string;
  threadId: string;
  runId: string | null;
  role: 'user' | 'assistant' | 'system';
  text: string;
  streaming: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface WireRuntimeRequest {
  id: string;
  nodeId: string;
  kind: string;
  status: 'pending' | 'resolved' | 'expired' | 'cancelled';
  createdAt: string;
  resolvedAt: string | null;
  decision?: string;
}

export interface WireTurnItem {
  id?: string;
  type?: string;
  status?: string;
  title?: string;
  summary?: string;
  command?: string;
  toolName?: string;
  detail?: string;
  output?: string;
  text?: string;
  createdAt?: string;
  updatedAt?: string;
  [key: string]: unknown;
}

export interface WireProjectedTurnItem {
  id?: string;
  item?: WireTurnItem;
  [key: string]: unknown;
}

export interface WireProviderTurn {
  id: string;
  status?: string;
  tokenUsage?: {
    usedTokens?: number;
    maxTokens?: number | null;
    inputTokens?: number;
    outputTokens?: number;
  } | null;
}

export interface WireThreadProjection {
  thread: WireThreadShell;
  runs: { id: string; status: string; createdAt?: string }[];
  providerTurns?: WireProviderTurn[];
  runtimeRequests: WireRuntimeRequest[];
  messages: WireConversationMessage[];
  turnItems?: WireTurnItem[];
  visibleTurnItems?: WireProjectedTurnItem[];
  checkpoints?: { id: string; turnCount?: number }[];
  updatedAt: string;
}

export interface WireThreadDetailSnapshot {
  snapshotSequence: number;
  eventLogId?: string;
  projection: WireThreadProjection;
}

export interface WireShellStreamItem {
  kind: string;
  sequence?: number;
  snapshot?: WireShellSnapshot;
  project?: WireProjectShell;
  projectId?: string;
  thread?: WireThreadShell;
  threadId?: string;
  patch?: Partial<WireThreadShell>;
  location?: 'active' | 'archive';
}

export interface WireThreadStreamItem {
  kind: string;
  sequence?: number;
  projection?: WireThreadProjection;
  target?: 'message' | 'turn-item' | 'plan';
  id?: string;
  chunk?: string;
  offset?: number;
  done?: boolean;
  occurredAt?: string;
  event?: {
    type?: string;
    payload?: unknown;
  };
}

export interface WireTerminalSnapshot {
  threadId: string;
  terminalId: string;
  cwd: string;
  status: 'starting' | 'running' | 'exited' | 'error';
  pid: number | null;
  history: string;
  exitCode: number | null;
  label: string;
  error?: string;
}

export interface WireTerminalAttachEvent {
  type:
    | 'snapshot'
    | 'output'
    | 'exited'
    | 'closed'
    | 'error'
    | 'cleared'
    | 'restarted'
    | 'activity';
  snapshot?: WireTerminalSnapshot;
  data?: string;
  exitCode?: number | null;
  message?: string;
  label?: string;
}

export interface WireProjectEntry {
  path: string;
  kind: 'file' | 'directory';
  ignored?: boolean;
}

export interface WireReadFileResult {
  relativePath: string;
  contents: string;
  byteLength: number;
  truncated: boolean;
  exists?: boolean;
  readOnly?: boolean;
}

export interface WireFullDiffResult {
  threadId: string;
  fromTurnCount: number;
  toTurnCount: number;
  diff: string;
  repositories?: {
    name: string;
    repositoryPath: string;
    relativePath: string;
    diff: string;
  }[];
}

export interface WireVcsStatusResult {
  isRepo?: boolean;
  refName?: string | null;
  branch?: string | null;
  hasWorkingTreeChanges?: boolean;
  aheadCount?: number;
  behindCount?: number;
}

export interface WirePairingResult {
  id: string;
  credential: string;
  expiresAt: string;
}

interface WireServerProvider {
  instanceId: string;
  driver: string;
  displayName?: string;
  status: 'ready' | 'warning' | 'error' | 'disabled';
  enabled: boolean;
  installed: boolean;
  version: string | null;
  auth: {
    status: 'authenticated' | 'unauthenticated' | 'unknown';
    label?: string;
  };
  message?: string;
  models: {
    slug: string;
    name: string;
    shortName?: string;
    isDefault?: boolean;
    isCustom?: boolean;
  }[];
  skills?: {
    name: string;
    description?: string;
    path: string;
    enabled: boolean;
  }[];
  slashCommands?: {
    name: string;
    description?: string;
  }[];
  supportedRuntimeModes?: RuntimeMode[];
}

interface PendingRpc {
  resolve: (value: unknown) => void;
  reject: (error: Error) => void;
}

interface ActiveStream {
  tag: string;
  payload: Record<string, unknown>;
  onChunk: (value: unknown) => void;
  onError?: (error: Error) => void;
  sentOnSocket: WebSocket | null;
}

function formatRpcError(exit: unknown): string {
  if (typeof exit !== 'object' || exit === null) return 'RPC request failed';
  const text = JSON.stringify(exit);
  const messageMatch = /"message":"([^"]+)"/.exec(text);
  if (messageMatch?.[1]) return messageMatch[1];
  return text.slice(0, 280);
}

export async function authenticateWithBootstrapToken(
  httpBaseUrl: string,
  bootstrapToken: string,
  clientLabel = 'Pioneer Web',
): Promise<ServerConnectionInfo> {
  const normalizedHttp = httpBaseUrl.replace(/\/+$/, '');
  const wsBaseUrl = normalizedHttp
    .replace(/^https:/i, 'wss:')
    .replace(/^http:/i, 'ws:');

  const envRes = await fetch(`${normalizedHttp}/.well-known/t3/environment`);
  if (!envRes.ok) {
    throw new Error(
      `无法连接到服务 ${normalizedHttp}（HTTP ${String(envRes.status)}）`,
    );
  }
  const envData = (await envRes.json()) as { environmentId?: string };
  const environmentId = envData.environmentId ?? 'unknown';

  const body = new URLSearchParams({
    grant_type: GRANT_TYPE,
    subject_token: bootstrapToken.trim(),
    subject_token_type: BOOTSTRAP_TOKEN_TYPE,
    requested_token_type: ACCESS_TOKEN_TYPE,
    client_label: clientLabel,
    client_device_type: 'desktop',
  }).toString();

  const tokenRes = await fetch(`${normalizedHttp}/oauth/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body,
  });
  if (!tokenRes.ok) {
    throw new Error(`配对令牌无效或已过期（HTTP ${String(tokenRes.status)}）`);
  }
  const tokenJson = (await tokenRes.json()) as { access_token?: string };
  if (!tokenJson.access_token) {
    throw new Error('服务端未返回 access_token');
  }

  return {
    httpBaseUrl: normalizedHttp,
    wsBaseUrl,
    accessToken: tokenJson.access_token,
    environmentId,
    managedByDesktop: false,
  };
}

export class PioneerServerClient {
  private connection: ServerConnectionInfo | null = null;
  private ws: WebSocket | null = null;
  private nextRequestId = 1;
  private readonly pending = new Map<string, PendingRpc>();
  private readonly streams = new Map<string, ActiveStream>();
  private pingTimer: number | null = null;
  private reconnectTimer: number | null = null;
  private disposed = false;
  private statusListeners = new Set<
    (status: 'connecting' | 'connected' | 'disconnected') => void
  >();
  private status: 'connecting' | 'connected' | 'disconnected' = 'disconnected';
  private connectPromise: Promise<void> | null = null;

  getConnection(): ServerConnectionInfo | null {
    return this.connection;
  }

  getStatus(): 'connecting' | 'connected' | 'disconnected' {
    return this.status;
  }

  onStatusChange(
    listener: (status: 'connecting' | 'connected' | 'disconnected') => void,
  ): () => void {
    this.statusListeners.add(listener);
    return () => {
      this.statusListeners.delete(listener);
    };
  }

  private setStatus(next: 'connecting' | 'connected' | 'disconnected'): void {
    if (this.status === next) return;
    this.status = next;
    for (const listener of this.statusListeners) {
      listener(next);
    }
  }

  async connect(connection: ServerConnectionInfo): Promise<void> {
    this.connection = connection;
    this.disposed = false;
    await this.ensureSocket();
  }

  disconnect(): void {
    this.disposed = true;
    this.clearTimers();
    for (const [, pending] of this.pending) {
      pending.reject(new Error('Client disconnected'));
    }
    this.pending.clear();
    this.streams.clear();
    if (this.ws !== null) {
      try {
        this.ws.close();
      } catch {
        // Ignore close errors.
      }
      this.ws = null;
    }
    this.setStatus('disconnected');
  }

  private clearTimers(): void {
    if (this.pingTimer !== null) {
      window.clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
  }

  private authHeaders(extra?: Record<string, string>): Record<string, string> {
    const conn = this.connection;
    if (conn === null) {
      throw new Error('Not connected to @pioneer/server');
    }
    return {
      Authorization: `Bearer ${conn.accessToken}`,
      ...extra,
    };
  }

  private async mintWebSocketTicket(): Promise<string> {
    const conn = this.connection;
    if (conn === null) throw new Error('Not connected to @pioneer/server');
    const response = await fetch(
      `${conn.httpBaseUrl}/api/auth/websocket-ticket`,
      {
        method: 'POST',
        headers: this.authHeaders({ 'Content-Type': 'application/json' }),
        body: '{}',
      },
    );
    if (!response.ok) {
      throw new Error(`WebSocket ticket rejected (${String(response.status)})`);
    }
    const data = (await response.json()) as { ticket?: string };
    if (!data.ticket) {
      throw new Error('Server omitted websocket ticket');
    }
    return data.ticket;
  }

  private async ensureSocket(): Promise<WebSocket> {
    if (this.ws !== null && this.ws.readyState === WebSocket.OPEN) {
      return this.ws;
    }
    if (this.connectPromise !== null) {
      await this.connectPromise;
      if (this.ws !== null && this.ws.readyState === WebSocket.OPEN) {
        return this.ws;
      }
    }

    const conn = this.connection;
    if (conn === null) {
      throw new Error('Server connection is not initialized');
    }

    this.setStatus('connecting');
    const promise = (async () => {
      const ticket = await this.mintWebSocketTicket();
      const wsUrl = `${conn.wsBaseUrl}/ws?orchestrationProtocol=2&wsTicket=${encodeURIComponent(ticket)}`;
      const socket = new WebSocket(wsUrl);

      await new Promise<void>((resolve, reject) => {
        const onOpen = (): void => {
          socket.removeEventListener('error', onError);
          resolve();
        };
        const onError = (): void => {
          socket.removeEventListener('open', onOpen);
          reject(new Error('WebSocket connection failed'));
        };
        socket.addEventListener('open', onOpen, { once: true });
        socket.addEventListener('error', onError, { once: true });
      });

      this.ws = socket;
      this.setStatus('connected');

      socket.addEventListener('message', (event: MessageEvent) => {
        this.handleMessage(socket, event.data);
      });

      socket.addEventListener('close', () => {
        if (this.ws === socket) {
          this.ws = null;
        }
        this.clearTimers();
        for (const [, pending] of this.pending) {
          pending.reject(new Error('WebSocket closed'));
        }
        this.pending.clear();
        if (!this.disposed) {
          this.setStatus('disconnected');
          this.scheduleReconnect();
        }
      });

      this.clearTimers();
      this.pingTimer = window.setInterval(() => {
        if (socket.readyState === WebSocket.OPEN) {
          socket.send(JSON.stringify({ _tag: 'Ping' }));
        }
      }, 12_000);

      for (const [id, stream] of this.streams) {
        if (stream.sentOnSocket === socket) continue;
        stream.sentOnSocket = socket;
        socket.send(
          JSON.stringify({
            _tag: 'Request',
            id,
            tag: stream.tag,
            payload: stream.payload,
            headers: [],
          }),
        );
      }
    })();

    this.connectPromise = promise;
    try {
      await promise;
    } finally {
      if (this.connectPromise === promise) {
        this.connectPromise = null;
      }
    }

    if (this.ws?.readyState !== WebSocket.OPEN) {
      throw new Error('WebSocket unavailable after connect');
    }
    return this.ws;
  }

  private scheduleReconnect(): void {
    if (this.disposed || this.reconnectTimer !== null) return;
    this.reconnectTimer = window.setTimeout(() => {
      this.reconnectTimer = null;
      if (this.disposed || this.connection === null) return;
      void this.ensureSocket().catch(() => {
        this.scheduleReconnect();
      });
    }, 1500);
  }

  private handleMessage(socket: WebSocket, data: unknown): void {
    let parsed: unknown;
    try {
      parsed = JSON.parse(String(data)) as unknown;
    } catch {
      return;
    }
    const frames = Array.isArray(parsed) ? parsed : [parsed];
    for (const frame of frames) {
      if (typeof frame !== 'object' || frame === null) continue;
      const record = frame as {
        _tag?: string;
        requestId?: string | number;
        exit?: { _tag?: string; value?: unknown };
        values?: unknown[];
      };
      const requestId =
        record.requestId !== undefined ? String(record.requestId) : null;
      if (record._tag === 'Exit' && requestId !== null) {
        const pending = this.pending.get(requestId);
        if (pending !== undefined) {
          this.pending.delete(requestId);
          if (record.exit?._tag === 'Success') {
            pending.resolve(record.exit.value);
          } else {
            pending.reject(new Error(formatRpcError(record.exit)));
          }
        }
        const stream = this.streams.get(requestId);
        if (stream !== undefined) {
          this.streams.delete(requestId);
          if (record.exit?._tag !== 'Success') {
            stream.onError?.(new Error(formatRpcError(record.exit)));
          }
        }
      } else if (
        record._tag === 'Chunk' &&
        requestId !== null &&
        Array.isArray(record.values)
      ) {
        if (socket.readyState === WebSocket.OPEN) {
          socket.send(JSON.stringify({ _tag: 'Ack', requestId }));
        }
        const stream = this.streams.get(requestId);
        if (stream !== undefined) {
          for (const item of record.values) {
            stream.onChunk(item);
          }
        }
      }
    }
  }

  async call<TResult = unknown>(
    tag: string,
    payload: Record<string, unknown> = {},
  ): Promise<TResult> {
    const socket = await this.ensureSocket();
    const id = String(this.nextRequestId++);
    return new Promise<TResult>((resolve, reject) => {
      this.pending.set(id, {
        resolve: (value) => {
          resolve(value as TResult);
        },
        reject,
      });
      try {
        socket.send(
          JSON.stringify({
            _tag: 'Request',
            id,
            tag,
            payload,
            headers: [],
          }),
        );
      } catch (error) {
        this.pending.delete(id);
        reject(error instanceof Error ? error : new Error(String(error)));
      }
    });
  }

  subscribe(
    tag: string,
    payload: Record<string, unknown>,
    onChunk: (item: unknown) => void,
    onError?: (error: Error) => void,
  ): () => void {
    const id = String(this.nextRequestId++);
    const entry: ActiveStream = {
      tag,
      payload,
      onChunk,
      onError,
      sentOnSocket: null,
    };
    this.streams.set(id, entry);

    void this.ensureSocket()
      .then((socket) => {
        const active = this.streams.get(id);
        if (active === undefined || active.sentOnSocket === socket) return;
        active.sentOnSocket = socket;
        socket.send(
          JSON.stringify({
            _tag: 'Request',
            id,
            tag,
            payload,
            headers: [],
          }),
        );
      })
      .catch((error: unknown) => {
        this.streams.delete(id);
        onError?.(error instanceof Error ? error : new Error(String(error)));
      });

    return () => {
      if (!this.streams.delete(id)) return;
      if (this.ws !== null && this.ws.readyState === WebSocket.OPEN) {
        this.ws.send(JSON.stringify({ _tag: 'Interrupt', requestId: id }));
      }
    };
  }

  async fetchShellSnapshot(): Promise<WireShellSnapshot> {
    const conn = this.connection;
    if (conn === null) throw new Error('Not connected');
    const response = await fetch(
      `${conn.httpBaseUrl}/api/orchestration/shell`,
      {
        headers: this.authHeaders({
          [ORCHESTRATION_PROTOCOL_HEADER]: '2',
        }),
      },
    );
    if (!response.ok) {
      throw new Error(`Shell snapshot failed (${String(response.status)})`);
    }
    return (await response.json()) as WireShellSnapshot;
  }

  async fetchThreadProjection(
    threadId: string,
  ): Promise<WireThreadDetailSnapshot> {
    const conn = this.connection;
    if (conn === null) throw new Error('Not connected');
    const response = await fetch(
      `${conn.httpBaseUrl}/api/orchestration/threads/${encodeURIComponent(threadId)}`,
      {
        headers: this.authHeaders({
          [ORCHESTRATION_PROTOCOL_HEADER]: '2',
        }),
      },
    );
    if (!response.ok) {
      throw new Error(`Thread projection failed (${String(response.status)})`);
    }
    return (await response.json()) as WireThreadDetailSnapshot;
  }

  async getProviders(): Promise<ProviderDescriptor[]> {
    const config = await this.call<{ providers?: WireServerProvider[] }>(
      'server.getConfig',
      {},
    );
    return (config.providers ?? []).map((provider) => ({
      instanceId: provider.instanceId,
      driver: provider.driver,
      displayName: provider.displayName ?? provider.driver,
      status: provider.status,
      enabled: provider.enabled,
      installed: provider.installed,
      version: provider.version,
      authStatus: provider.auth.status,
      authLabel: provider.auth.label,
      message: provider.message,
      models: provider.models.map((model) => ({
        slug: model.slug,
        name: model.name,
        shortName: model.shortName,
        isDefault: model.isDefault,
        isCustom: model.isCustom,
      })),
      skills: (provider.skills ?? []).map((skill) => ({
        name: skill.name,
        description: skill.description,
        path: skill.path,
        enabled: skill.enabled,
      })),
      slashCommands: (provider.slashCommands ?? []).map((cmd) => ({
        name: cmd.name,
        description: cmd.description,
      })),
      supportedRuntimeModes: provider.supportedRuntimeModes ?? [
        'approval-required',
        'auto-accept-edits',
        'auto',
        'full-access',
      ],
    }));
  }

  async createProject(input: {
    projectId: string;
    title: string;
    workspaceRoot: string;
  }): Promise<void> {
    await this.call('projects.mutate', {
      type: 'project.create',
      commandId: `cmd-${crypto.randomUUID()}`,
      projectId: input.projectId,
      title: input.title,
      workspaceRoot: input.workspaceRoot,
    });
  }

  async updateProject(input: {
    projectId: string;
    title?: string;
    pinned?: boolean;
    archived?: boolean;
  }): Promise<void> {
    await this.call('projects.mutate', {
      type: 'project.update',
      commandId: `cmd-${crypto.randomUUID()}`,
      ...input,
    });
  }

  async deleteProject(projectId: string, force = false): Promise<void> {
    await this.call('projects.mutate', {
      type: 'project.delete',
      commandId: `cmd-${crypto.randomUUID()}`,
      projectId,
      force,
    });
  }

  async dispatchCommand(command: Record<string, unknown>): Promise<void> {
    await this.call('orchestration.dispatchCommand', {
      commandId: `cmd-${crypto.randomUUID()}`,
      ...command,
    });
  }

  async searchProjectEntries(
    cwd: string,
    query: string,
    limit = 40,
  ): Promise<WireProjectEntry[]> {
    const result = await this.call<{ entries?: WireProjectEntry[] }>(
      'projects.searchEntries',
      { cwd, query, limit },
    );
    return result.entries ?? [];
  }

  async listProjectEntries(
    cwd: string,
    directoryPath?: string,
  ): Promise<WireProjectEntry[]> {
    const result = await this.call<{ entries?: WireProjectEntry[] }>(
      'projects.listEntries',
      directoryPath !== undefined ? { cwd, directoryPath } : { cwd },
    );
    return result.entries ?? [];
  }

  async readProjectFile(
    cwd: string,
    relativePath: string,
  ): Promise<WireReadFileResult> {
    return this.call<WireReadFileResult>('projects.readFile', {
      cwd,
      relativePath,
      allowMissing: true,
    });
  }

  async getFullThreadDiff(
    threadId: string,
    toTurnCount: number,
  ): Promise<WireFullDiffResult> {
    return this.call<WireFullDiffResult>('orchestration.getFullThreadDiff', {
      threadId,
      toTurnCount,
    });
  }

  async refreshVcsStatus(cwd: string): Promise<WireVcsStatusResult> {
    return this.call<WireVcsStatusResult>('vcs.refreshStatus', {
      cwd,
      localOnly: true,
    });
  }

  subscribeShell(
    onItem: (item: WireShellStreamItem) => void,
    onError?: (error: Error) => void,
  ): () => void {
    return this.subscribe(
      'orchestration.subscribeShell',
      {},
      (item) => {
        onItem(item as WireShellStreamItem);
      },
      onError,
    );
  }

  subscribeThread(
    threadId: string,
    onItem: (item: WireThreadStreamItem) => void,
    onError?: (error: Error) => void,
  ): () => void {
    return this.subscribe(
      'orchestration.subscribeThread',
      { threadId, acceptTextDeltas: true },
      (item) => {
        onItem(item as WireThreadStreamItem);
      },
      onError,
    );
  }

  attachTerminal(
    input: {
      threadId: string;
      terminalId: string;
      cwd: string;
      cols?: number;
      rows?: number;
    },
    onEvent: (event: WireTerminalAttachEvent) => void,
    onError?: (error: Error) => void,
  ): () => void {
    return this.subscribe(
      'terminal.attach',
      {
        threadId: input.threadId,
        terminalId: input.terminalId,
        cwd: input.cwd,
        cols: input.cols ?? 100,
        rows: input.rows ?? 24,
        restartIfNotRunning: true,
      },
      (event) => {
        onEvent(event as WireTerminalAttachEvent);
      },
      onError,
    );
  }

  async writeTerminal(
    threadId: string,
    terminalId: string,
    data: string,
  ): Promise<void> {
    await this.call('terminal.write', { threadId, terminalId, data });
  }

  async resizeTerminal(
    threadId: string,
    terminalId: string,
    cols: number,
    rows: number,
  ): Promise<void> {
    await this.call('terminal.resize', { threadId, terminalId, cols, rows });
  }

  async clearTerminal(threadId: string, terminalId: string): Promise<void> {
    await this.call('terminal.clear', { threadId, terminalId });
  }

  async closeTerminal(threadId: string, terminalId: string): Promise<void> {
    await this.call('terminal.close', { threadId, terminalId });
  }

  async mintPairingToken(
    label = 'Pioneer Web Client',
  ): Promise<WirePairingResult> {
    const conn = this.connection;
    if (conn === null) throw new Error('Not connected');
    const response = await fetch(`${conn.httpBaseUrl}/api/auth/pairing-token`, {
      method: 'POST',
      headers: this.authHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({
        label,
        scopes: [
          'orchestration:read',
          'orchestration:operate',
          'settings:write',
          'terminal:read',
          'terminal:operate',
          'filesystem:read',
          'source-control:write',
        ],
      }),
    });
    if (!response.ok) {
      throw new Error(`创建配对码失败（HTTP ${String(response.status)}）`);
    }
    return (await response.json()) as WirePairingResult;
  }
}
