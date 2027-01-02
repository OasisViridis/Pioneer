import {
  DEFAULT_RUNTIME_MODE,
  LIBRARY_TAB_ID,
  SETTINGS_TAB_ID,
  type DockColumn,
  type DockLayout,
  type ModelSelection,
  type OutputTab,
  type ProjectSummary,
  type ProviderDescriptor,
  type RuntimeMode,
  type ServerThreadStatus,
  type Session,
  type SessionId,
  type SessionTabId,
  type SessionTriageStatus,
  type SessionWorkspaceState,
  type ThreadMessageItem,
  type ThreadRuntimeRequestItem,
  type ThreadTokenUsage,
  type ThreadToolItem,
  type ThreadVcsStatus,
} from '../../shared/contracts/workspace';
import {
  cloneDockLayout,
  createDockLayout,
  dockPanel,
  hideDockPanel,
  showDockPanel,
  visibleDockPanels,
} from '../../shared/docking';
import type { ServerConnectionInfo } from '../../shared/contracts/desktop-bridge';
import {
  isAuthExpiredError,
  PioneerServerClient,
  type WireProjectShell,
  type WireRuntimeRequest,
  type WireShellStreamItem,
  type WireThreadProjection,
  type WireThreadShell,
  type WireThreadStreamItem,
  type WireTurnItem,
} from '../client/pioneer-server-client';
import type { SessionWorkspaceAction } from './session-workspace-reducer';

const UI_STORAGE_KEY = 'pioneer.v22.ui-state.v1';
const PREFERENCES_STORAGE_KEY = 'pioneer.v22.preferences.v1';

interface PersistedSessionUi {
  dock?: DockLayout;
  savedDock?: DockLayout | null;
  draft?: string;
  outputTab?: OutputTab;
}

interface PersistedUiState {
  openSessionIds: SessionId[];
  activeTabId: SessionTabId;
  mruTabIds: SessionTabId[];
  readOnlyProjectIds: string[];
  closedSessionIds: SessionId[];
  sessionUi: Record<string, PersistedSessionUi>;
}

const DEFAULT_PERSISTED_UI: PersistedUiState = {
  openSessionIds: [],
  activeTabId: LIBRARY_TAB_ID,
  mruTabIds: [LIBRARY_TAB_ID],
  readOnlyProjectIds: [],
  closedSessionIds: [],
  sessionUi: {},
};

function shouldRestoreTabs(): boolean {
  try {
    const raw = window.localStorage.getItem(PREFERENCES_STORAGE_KEY);
    if (!raw) return true;
    const parsed = JSON.parse(raw) as { restoreTabs?: unknown };
    return typeof parsed.restoreTabs === 'boolean' ? parsed.restoreTabs : true;
  } catch {
    return true;
  }
}

function loadUiState(): PersistedUiState {
  try {
    const raw = window.localStorage.getItem(UI_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_PERSISTED_UI, sessionUi: {} };
    const parsed = JSON.parse(raw) as Partial<PersistedUiState>;
    const restoreTabs = shouldRestoreTabs();
    return {
      openSessionIds:
        restoreTabs && Array.isArray(parsed.openSessionIds)
          ? parsed.openSessionIds
          : [],
      activeTabId:
        restoreTabs && typeof parsed.activeTabId === 'string'
          ? parsed.activeTabId
          : LIBRARY_TAB_ID,
      mruTabIds:
        restoreTabs &&
        Array.isArray(parsed.mruTabIds) &&
        parsed.mruTabIds.length > 0
          ? parsed.mruTabIds
          : [LIBRARY_TAB_ID],
      readOnlyProjectIds: Array.isArray(parsed.readOnlyProjectIds)
        ? parsed.readOnlyProjectIds
        : [],
      closedSessionIds: Array.isArray(parsed.closedSessionIds)
        ? parsed.closedSessionIds
        : [],
      sessionUi:
        parsed.sessionUi !== undefined && typeof parsed.sessionUi === 'object'
          ? parsed.sessionUi
          : {},
    };
  } catch {
    return { ...DEFAULT_PERSISTED_UI, sessionUi: {} };
  }
}

function saveUiState(state: PersistedUiState): void {
  try {
    window.localStorage.setItem(UI_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Storage quota or private mode errors are non-fatal.
  }
}

function projectNameFromPath(workspaceRoot: string): string {
  const normalized = workspaceRoot.replace(/[\\/]+$/, '');
  const parts = normalized.split(/[\\/]/);
  return parts.at(-1) ?? (normalized || 'workspace');
}

function mapWireProject(project: WireProjectShell): ProjectSummary {
  return {
    id: project.id,
    name: project.title,
    absolutePath: project.workspaceRoot,
    description: project.repositoryIdentity?.displayName ?? null,
    technologies: [],
    hasGitRepository:
      project.repositoryIdentity !== undefined &&
      project.repositoryIdentity !== null,
    lastModifiedAt: project.updatedAt,
    coverSeed: project.id,
    pinnedAt: project.pinnedAt ?? null,
  };
}

function deriveTriage(thread: WireThreadShell): {
  triage: SessionTriageStatus;
  triageUpdatedAt: number | null;
} {
  if (thread.settledOverride === 'settled' || thread.settledAt !== null) {
    return {
      triage: 'settled',
      triageUpdatedAt: thread.settledAt ? Date.parse(thread.settledAt) : null,
    };
  }
  if (
    thread.snoozedUntil !== undefined &&
    thread.snoozedUntil !== null &&
    Date.parse(thread.snoozedUntil) > Date.now()
  ) {
    return {
      triage: 'snoozed',
      triageUpdatedAt: thread.snoozedAt ? Date.parse(thread.snoozedAt) : null,
    };
  }
  return { triage: 'active', triageUpdatedAt: null };
}

function normalizeServerStatus(status: string): ServerThreadStatus {
  switch (status) {
    case 'queued':
    case 'preparing':
    case 'starting':
    case 'running':
    case 'waiting':
    case 'completed':
    case 'failed':
    case 'interrupted':
    case 'stopped':
      return status;
    default:
      return 'idle';
  }
}

function extractToolItems(projection: WireThreadProjection): ThreadToolItem[] {
  const rawItems: WireTurnItem[] = [];
  if (Array.isArray(projection.visibleTurnItems)) {
    for (const projected of projection.visibleTurnItems) {
      if (projected.item !== undefined) rawItems.push(projected.item);
    }
  } else if (Array.isArray(projection.turnItems)) {
    rawItems.push(...projection.turnItems);
  }

  const tools: ThreadToolItem[] = [];
  for (const item of rawItems) {
    const type = typeof item.type === 'string' ? item.type : '';
    if (
      type === 'user_message' ||
      type === 'assistant_message' ||
      type === 'message' ||
      type === ''
    ) {
      continue;
    }
    const id =
      typeof item.id === 'string' ? item.id : `item-${String(tools.length)}`;
    const title =
      (typeof item.title === 'string' && item.title) ||
      (typeof item.toolName === 'string' && item.toolName) ||
      (typeof item.command === 'string' && item.command) ||
      type;
    const rawStatus = typeof item.status === 'string' ? item.status : '';
    const status: ThreadToolItem['status'] =
      rawStatus === 'running' || rawStatus === 'in_progress'
        ? 'running'
        : rawStatus === 'failed' || rawStatus === 'error'
          ? 'failed'
          : rawStatus === 'pending'
            ? 'pending'
            : 'completed';
    const detail =
      typeof item.summary === 'string'
        ? item.summary
        : typeof item.detail === 'string'
          ? item.detail
          : typeof item.command === 'string'
            ? item.command
            : undefined;
    const output =
      typeof item.output === 'string'
        ? item.output
        : typeof item.text === 'string'
          ? item.text
          : undefined;
    tools.push({
      id,
      type,
      title,
      status,
      detail,
      output,
      createdAt:
        typeof item.createdAt === 'string'
          ? item.createdAt
          : projection.updatedAt,
    });
  }
  return tools;
}

function mapRuntimeRequest(
  req: WireRuntimeRequest,
  providerLabel: string,
  workspaceRoot: string,
): ThreadRuntimeRequestItem {
  const operationByKind: Record<string, string> = {
    command: '执行终端命令',
    'file-change': '修改工作区文件',
    'file-read': '读取工作区文件',
    permission: '请求执行权限',
    'mcp-elicitation': '调用外部工具能力',
    user_input: '等待用户确认',
  };
  return {
    id: req.id,
    kind: req.kind,
    status: req.status,
    createdAt: req.createdAt,
    operation: operationByKind[req.kind] ?? `工具权限请求（${req.kind}）`,
    scope: `工作区：${workspaceRoot}\n请求编号：${req.id}`,
    recipient: `驱动：${providerLabel}`,
    expiry: '仅本次工具调用有效；拒绝后可继续对话',
  };
}

function extractTokenUsage(
  projection: WireThreadProjection,
): ThreadTokenUsage | null {
  const turns = projection.providerTurns ?? [];
  for (let index = turns.length - 1; index >= 0; index -= 1) {
    const usage = turns[index]?.tokenUsage;
    if (usage !== undefined && usage !== null) {
      return {
        usedTokens: usage.usedTokens ?? 0,
        maxTokens: usage.maxTokens ?? null,
        inputTokens: usage.inputTokens ?? 0,
        outputTokens: usage.outputTokens ?? 0,
      };
    }
  }
  return null;
}

export interface LiveThreadDetail {
  readonly threadId: SessionId;
  readonly loading: boolean;
  readonly messages: readonly ThreadMessageItem[];
  readonly toolItems: readonly ThreadToolItem[];
  readonly runtimeRequests: readonly ThreadRuntimeRequestItem[];
  readonly tokenUsage: ThreadTokenUsage | null;
  readonly vcsStatus: ThreadVcsStatus | null;
  readonly diffText: string;
  readonly diffLoading: boolean;
  readonly turnCount: number;
  readonly runCount: number;
}

export interface PioneerAppSnapshot {
  readonly phase: 'connecting' | 'ready' | 'error' | 'auth-required';
  readonly connectionStatus: 'connecting' | 'connected' | 'disconnected';
  readonly connection: ServerConnectionInfo | null;
  readonly error: string | null;
  readonly providers: readonly ProviderDescriptor[];
  readonly projects: readonly ProjectSummary[];
  readonly workspace: SessionWorkspaceState;
  readonly busy: boolean;
}

const EMPTY_THREAD_DETAIL = (threadId: SessionId): LiveThreadDetail => ({
  threadId,
  loading: false,
  messages: [],
  toolItems: [],
  runtimeRequests: [],
  tokenUsage: null,
  vcsStatus: null,
  diffText: '',
  diffLoading: false,
  turnCount: 0,
  runCount: 0,
});

export interface PioneerToastEvent {
  readonly text: string;
  readonly tone: 'neutral' | 'ok' | 'warn';
}

export class PioneerStore {
  readonly client: PioneerServerClient;

  private phase: PioneerAppSnapshot['phase'] = 'connecting';
  private connectionStatus: PioneerAppSnapshot['connectionStatus'] =
    'disconnected';
  private error: string | null = null;
  private busy = false;
  private providers: ProviderDescriptor[] = [];
  private projectMap = new Map<string, ProjectSummary>();
  private threadMap = new Map<SessionId, WireThreadShell>();
  private detailMap = new Map<SessionId, LiveThreadDetail>();
  private emptyDetailCache = new Map<SessionId, LiveThreadDetail>();
  private shellEventLogId: string | null = null;
  private lastShellSnapshotSeq = -1;
  private lastShellLiveSeq = -1;
  private threadEventLogId = new Map<SessionId, string>();
  private threadSnapshotSeq = new Map<SessionId, number>();
  private threadLiveSeq = new Map<SessionId, number>();
  private threadFetchGen = new Map<SessionId, number>();
  private vcsFetchGen = new Map<SessionId, number>();
  private uiState: PersistedUiState = loadUiState();

  private unsubShell: (() => void) | null = null;
  private activeThreadSubId: SessionId | null = null;
  private unsubThread: (() => void) | null = null;
  private bootstrapPromise: Promise<void> | null = null;
  private bootstrapKey: string | null = null;
  private bootstrapEpoch = 0;
  private listeners = new Set<() => void>();
  private toastListeners = new Set<(toast: PioneerToastEvent) => void>();
  private cachedSnapshot: PioneerAppSnapshot | null = null;

  constructor(client?: PioneerServerClient) {
    this.client = client ?? new PioneerServerClient();
    this.client.onStatusChange((status) => {
      this.connectionStatus = status;
      this.emit();
    });
    this.client.onAuthExpired((error) => {
      this.unsubShell?.();
      this.unsubShell = null;
      this.unsubThread?.();
      this.unsubThread = null;
      this.activeThreadSubId = null;
      this.bootstrapEpoch += 1;
      this.bootstrapPromise = null;
      this.bootstrapKey = null;
      this.error = error.message;
      this.phase = 'auth-required';
      this.emit();
    });
  }

  onToast(listener: (toast: PioneerToastEvent) => void): () => void {
    this.toastListeners.add(listener);
    return () => {
      this.toastListeners.delete(listener);
    };
  }

  private pushToast(
    text: string,
    tone: PioneerToastEvent['tone'] = 'neutral',
  ): void {
    for (const listener of this.toastListeners) {
      listener({ text, tone });
    }
  }

  private getEmptyDetail(threadId: SessionId): LiveThreadDetail {
    let cached = this.emptyDetailCache.get(threadId);
    if (cached === undefined) {
      cached = EMPTY_THREAD_DETAIL(threadId);
      this.emptyDetailCache.set(threadId, cached);
    }
    return cached;
  }

  private clearSubscriptions(): void {
    this.unsubShell?.();
    this.unsubShell = null;
    this.unsubThread?.();
    this.unsubThread = null;
    this.activeThreadSubId = null;
  }

  private resetSequenceState(): void {
    this.shellEventLogId = null;
    this.lastShellSnapshotSeq = -1;
    this.lastShellLiveSeq = -1;
    this.threadEventLogId.clear();
    this.threadSnapshotSeq.clear();
    this.threadLiveSeq.clear();
    this.threadFetchGen.clear();
    this.vcsFetchGen.clear();
  }

  resetConnection(): void {
    this.bootstrapEpoch += 1;
    this.bootstrapPromise = null;
    this.bootstrapKey = null;
    this.clearSubscriptions();
    this.resetSequenceState();
    this.client.disconnect();
    this.phase = 'auth-required';
    this.error = null;
    this.busy = false;
    this.emit();
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  private emit(): void {
    this.cachedSnapshot = null;
    for (const listener of this.listeners) {
      listener();
    }
  }

  getSnapshot = (): PioneerAppSnapshot => {
    if (this.cachedSnapshot !== null) return this.cachedSnapshot;

    const projects = [...this.projectMap.values()].sort(
      (left, right) =>
        Number(Boolean(right.pinnedAt)) - Number(Boolean(left.pinnedAt)) ||
        right.lastModifiedAt.localeCompare(left.lastModifiedAt) ||
        left.name.localeCompare(right.name),
    );
    const pinnedProjectIds = projects
      .filter(
        (project) =>
          project.pinnedAt !== null && project.pinnedAt !== undefined,
      )
      .map((project) => project.id);

    const sessions: Session[] = [];
    for (const wire of this.threadMap.values()) {
      if (wire.deletedAt !== null) continue;
      if (wire.lineage?.relationshipToParent === 'subagent') continue;
      const project =
        this.projectMap.get(wire.projectId) ??
        ({
          id: wire.projectId,
          name: '工作区',
          absolutePath: '',
          description: null,
          technologies: [],
          hasGitRepository: false,
          lastModifiedAt: wire.updatedAt,
          coverSeed: wire.projectId,
        } satisfies ProjectSummary);

      const ui = this.uiState.sessionUi[wire.id];
      const detail = this.detailMap.get(wire.id);
      const userMessages = detail
        ? detail.messages
            .filter((msg) => msg.role === 'user')
            .map((msg) => msg.text)
        : [];
      const { triage, triageUpdatedAt } = deriveTriage(wire);

      sessions.push({
        id: wire.id,
        project,
        title: wire.title,
        customTitle: true,
        draft: ui?.draft ?? '',
        messages: userMessages,
        lastActivityAt: Date.parse(wire.updatedAt) || null,
        dock: ui?.dock ?? createDockLayout('focus'),
        savedDock: ui?.savedDock ?? null,
        outputTab: ui?.outputTab ?? 'preview',
        branchOrigin:
          wire.lineage?.parentThreadId &&
          wire.lineage.relationshipToParent === 'fork'
            ? {
                sessionId: wire.lineage.parentThreadId,
                messageIndex: 0,
                messageText: '',
              }
            : null,
        triage,
        triageUpdatedAt,
        providerInstanceId: wire.providerInstanceId,
        modelSelection: wire.modelSelection,
        runtimeMode: wire.runtimeMode,
        branch: wire.branch,
        worktreePath: wire.worktreePath,
        serverStatus: normalizeServerStatus(wire.status),
        lastError: wire.lastError ?? null,
        hasPendingRequest:
          wire.pendingRuntimeRequest !== null &&
          wire.pendingRuntimeRequest !== undefined,
        latestVisibleText: wire.latestVisibleMessage?.text ?? null,
      });
    }

    const sessionIds = new Set(sessions.map((session) => session.id));
    const openSessionIds = this.uiState.openSessionIds.filter((id) =>
      sessionIds.has(id),
    );
    const activeTabId: SessionTabId =
      this.uiState.activeTabId === LIBRARY_TAB_ID ||
      this.uiState.activeTabId === SETTINGS_TAB_ID ||
      openSessionIds.includes(this.uiState.activeTabId)
        ? this.uiState.activeTabId
        : LIBRARY_TAB_ID;
    const mruTabIds = this.uiState.mruTabIds.filter(
      (id) =>
        id === LIBRARY_TAB_ID ||
        id === SETTINGS_TAB_ID ||
        openSessionIds.includes(id),
    );
    if (mruTabIds.length === 0) mruTabIds.push(LIBRARY_TAB_ID);

    this.cachedSnapshot = {
      phase: this.phase,
      connectionStatus: this.connectionStatus,
      connection: this.client.getConnection(),
      error: this.error,
      providers: this.providers,
      projects,
      busy: this.busy,
      workspace: {
        sessions,
        openSessionIds,
        activeTabId,
        mruTabIds,
        pinnedProjectIds,
        readOnlyProjectIds: this.uiState.readOnlyProjectIds,
        closedSessionIds: this.uiState.closedSessionIds.filter((id) =>
          sessionIds.has(id),
        ),
      },
    };
    return this.cachedSnapshot;
  };

  getThreadDetail = (threadId: SessionId): LiveThreadDetail => {
    return this.detailMap.get(threadId) ?? this.getEmptyDetail(threadId);
  };

  async bootstrap(explicitConnection?: ServerConnectionInfo): Promise<void> {
    const requestedKey =
      explicitConnection !== undefined
        ? `${explicitConnection.httpBaseUrl}|${explicitConnection.accessToken}`
        : '__desktop__';
    if (this.bootstrapPromise !== null && this.bootstrapKey === requestedKey) {
      return this.bootstrapPromise;
    }

    const epoch = this.bootstrapEpoch + 1;
    this.bootstrapEpoch = epoch;
    this.bootstrapKey = requestedKey;
    this.clearSubscriptions();
    this.phase = 'connecting';
    this.error = null;
    this.emit();

    const run = (async (): Promise<void> => {
      try {
        const connection =
          explicitConnection ??
          (window.pioneerDesktop
            ? await window.pioneerDesktop.getServerConnection()
            : null);
        if (epoch !== this.bootstrapEpoch) return;
        if (connection === null) {
          this.phase = 'auth-required';
          this.emit();
          return;
        }

        const prevConn = this.client.getConnection();
        if (
          prevConn !== null &&
          (prevConn.httpBaseUrl !== connection.httpBaseUrl ||
            prevConn.accessToken !== connection.accessToken)
        ) {
          this.resetSequenceState();
        }

        await this.client.connect(connection);
        if (epoch !== this.bootstrapEpoch) return;

        await this.refreshAll();
        if (epoch !== this.bootstrapEpoch) return;

        this.unsubShell?.();
        this.unsubShell = this.client.subscribeShell((item) => {
          this.applyShellStreamItem(item);
        });

        this.phase = 'ready';
        this.emit();

        const activeId = this.getSnapshot().workspace.activeTabId;
        if (activeId !== LIBRARY_TAB_ID && activeId !== SETTINGS_TAB_ID) {
          this.focusThread(activeId);
        }
      } catch (error: unknown) {
        if (epoch !== this.bootstrapEpoch) return;
        this.error =
          error instanceof Error ? error.message : '无法连接 @pioneer/server';
        this.phase = isAuthExpiredError(error) ? 'auth-required' : 'error';
        this.emit();
      } finally {
        if (epoch === this.bootstrapEpoch) {
          this.bootstrapPromise = null;
          this.bootstrapKey = null;
        }
      }
    })();

    this.bootstrapPromise = run;
    return run;
  }

  private applyShellSnapshot(
    snapshot: {
      snapshotSequence?: number;
      eventLogId?: string;
      projects: WireProjectShell[];
      threads: WireThreadShell[];
    },
    source: 'http' | 'ws',
  ): boolean {
    if (
      snapshot.eventLogId !== undefined &&
      this.shellEventLogId !== null &&
      snapshot.eventLogId !== this.shellEventLogId
    ) {
      this.lastShellSnapshotSeq = -1;
      this.lastShellLiveSeq = -1;
    }
    if (snapshot.eventLogId !== undefined) {
      this.shellEventLogId = snapshot.eventLogId;
    }
    if (typeof snapshot.snapshotSequence === 'number') {
      if (snapshot.snapshotSequence < this.lastShellSnapshotSeq) return false;
      if (
        source === 'http' &&
        snapshot.snapshotSequence < this.lastShellLiveSeq
      ) {
        return false;
      }
      this.lastShellSnapshotSeq = snapshot.snapshotSequence;
      if (
        source === 'ws' &&
        snapshot.snapshotSequence > this.lastShellLiveSeq
      ) {
        this.lastShellLiveSeq = snapshot.snapshotSequence;
      }
    }
    this.projectMap.clear();
    for (const project of snapshot.projects) {
      if (project.archivedAt !== undefined && project.archivedAt !== null) {
        continue;
      }
      this.projectMap.set(project.id, mapWireProject(project));
    }
    this.threadMap.clear();
    for (const thread of snapshot.threads) {
      if (thread.deletedAt === null) {
        this.threadMap.set(thread.id, thread);
      }
    }
    return true;
  }

  async refreshAll(): Promise<void> {
    this.busy = true;
    this.emit();
    try {
      const [shell, providers] = await Promise.all([
        this.client.fetchShellSnapshot(),
        this.client.getProviders(),
      ]);
      this.providers = providers;
      this.applyShellSnapshot(shell, 'http');
    } finally {
      this.busy = false;
      this.emit();
    }
  }

  private applyShellStreamItem(item: WireShellStreamItem): void {
    if (
      item.kind !== 'snapshot' &&
      typeof item.sequence === 'number' &&
      item.sequence > this.lastShellLiveSeq
    ) {
      this.lastShellLiveSeq = item.sequence;
    }
    switch (item.kind) {
      case 'snapshot': {
        if (!item.snapshot) return;
        if (this.applyShellSnapshot(item.snapshot, 'ws')) {
          this.emit();
        }
        return;
      }
      case 'project.updated': {
        if (!item.project) return;
        if (
          item.project.archivedAt !== undefined &&
          item.project.archivedAt !== null
        ) {
          this.projectMap.delete(item.project.id);
        } else {
          this.projectMap.set(item.project.id, mapWireProject(item.project));
        }
        this.emit();
        return;
      }
      case 'project.removed': {
        if (item.projectId) {
          this.projectMap.delete(item.projectId);
          this.emit();
        }
        return;
      }
      case 'thread.updated': {
        if (!item.thread) return;
        if (item.thread.deletedAt !== null || item.location === 'archive') {
          this.threadMap.delete(item.thread.id);
        } else {
          this.threadMap.set(item.thread.id, item.thread);
        }
        this.emit();
        return;
      }
      case 'thread.patched': {
        if (!item.threadId || !item.patch) return;
        const existing = this.threadMap.get(item.threadId);
        if (!existing) return;
        this.threadMap.set(item.threadId, { ...existing, ...item.patch });
        this.emit();
        return;
      }
      case 'thread.removed': {
        if (item.threadId) {
          this.threadMap.delete(item.threadId);
          this.detailMap.delete(item.threadId);
          this.emptyDetailCache.delete(item.threadId);
          this.threadEventLogId.delete(item.threadId);
          this.threadSnapshotSeq.delete(item.threadId);
          this.threadLiveSeq.delete(item.threadId);
          this.threadFetchGen.delete(item.threadId);
          this.vcsFetchGen.delete(item.threadId);
          this.emit();
        }
        return;
      }
      default:
        return;
    }
  }

  private bumpThreadFetchGen(threadId: SessionId): number {
    const next = (this.threadFetchGen.get(threadId) ?? 0) + 1;
    this.threadFetchGen.set(threadId, next);
    return next;
  }

  private bumpVcsFetchGen(threadId: SessionId): number {
    const next = (this.vcsFetchGen.get(threadId) ?? 0) + 1;
    this.vcsFetchGen.set(threadId, next);
    return next;
  }

  private resyncThreadProjection(
    threadId: SessionId,
    options?: {
      refreshVcsOnComplete?: boolean;
      forceVcsRefresh?: boolean;
      clearLoading?: boolean;
    },
  ): void {
    const gen = this.bumpThreadFetchGen(threadId);
    void this.client
      .fetchThreadProjection(threadId)
      .then((snapshot) => {
        if (this.threadFetchGen.get(threadId) !== gen) return;
        const applied = this.applyThreadProjection(
          threadId,
          snapshot.projection,
          {
            snapshotSequence: snapshot.snapshotSequence,
            eventLogId: snapshot.eventLogId,
            source: 'http',
          },
        );
        if (options?.clearLoading && !applied) {
          const current =
            this.detailMap.get(threadId) ?? this.getEmptyDetail(threadId);
          if (current.loading) {
            this.detailMap.set(threadId, { ...current, loading: false });
            this.emit();
          }
        }
        if (
          (applied || options?.forceVcsRefresh) &&
          options?.refreshVcsOnComplete &&
          this.activeThreadSubId === threadId
        ) {
          void this.refreshThreadVcsAndDiff(threadId);
        }
      })
      .catch(() => {
        if (
          !options?.clearLoading ||
          this.threadFetchGen.get(threadId) !== gen
        ) {
          return;
        }
        const current =
          this.detailMap.get(threadId) ?? this.getEmptyDetail(threadId);
        this.detailMap.set(threadId, { ...current, loading: false });
        this.emit();
      });
  }

  focusThread(threadId: SessionId): void {
    if (this.activeThreadSubId === threadId && this.unsubThread !== null) {
      return;
    }
    const previousThreadId = this.activeThreadSubId;
    if (previousThreadId !== null && previousThreadId !== threadId) {
      this.bumpThreadFetchGen(previousThreadId);
      this.bumpVcsFetchGen(previousThreadId);
    }
    this.unsubThread?.();
    this.unsubThread = null;
    this.activeThreadSubId = threadId;

    const existing =
      this.detailMap.get(threadId) ?? this.getEmptyDetail(threadId);
    this.detailMap.set(threadId, { ...existing, loading: true });
    this.emit();

    this.resyncThreadProjection(threadId, {
      refreshVcsOnComplete: true,
      forceVcsRefresh: true,
      clearLoading: true,
    });

    this.unsubThread = this.client.subscribeThread(threadId, (streamItem) => {
      this.applyThreadStreamItem(threadId, streamItem);
    });
  }

  private applyThreadProjection(
    threadId: SessionId,
    projection: WireThreadProjection,
    options?: {
      snapshotSequence?: number;
      eventLogId?: string;
      source?: 'http' | 'ws';
    },
  ): boolean {
    if (options?.eventLogId !== undefined) {
      const prevLogId = this.threadEventLogId.get(threadId);
      if (prevLogId !== undefined && prevLogId !== options.eventLogId) {
        this.threadSnapshotSeq.delete(threadId);
        this.threadLiveSeq.delete(threadId);
      }
      this.threadEventLogId.set(threadId, options.eventLogId);
    }
    let preserveLiveMessages = false;
    if (typeof options?.snapshotSequence === 'number') {
      const prevSnapshotSeq = this.threadSnapshotSeq.get(threadId) ?? -1;
      if (options.snapshotSequence < prevSnapshotSeq) {
        return false;
      }
      const prevLiveSeq = this.threadLiveSeq.get(threadId) ?? -1;
      if (options.source === 'http' && options.snapshotSequence < prevLiveSeq) {
        preserveLiveMessages = true;
      }
      this.threadSnapshotSeq.set(threadId, options.snapshotSequence);
      if (options.source === 'ws' && options.snapshotSequence > prevLiveSeq) {
        this.threadLiveSeq.set(threadId, options.snapshotSequence);
      }
    }

    const prev = this.detailMap.get(threadId) ?? this.getEmptyDetail(threadId);
    const project = this.projectMap.get(projection.thread.projectId);
    const provider = this.providers.find(
      (item) => item.instanceId === projection.thread.providerInstanceId,
    );
    const providerLabel =
      provider?.displayName ?? projection.thread.providerInstanceId;
    const workspaceRoot = project?.absolutePath ?? '';

    const projectedMessages: ThreadMessageItem[] = projection.messages.map(
      (msg) => ({
        id: msg.id,
        role: msg.role,
        text: msg.text,
        streaming: msg.streaming,
        createdAt: msg.createdAt,
        updatedAt: msg.updatedAt,
      }),
    );
    let messages: ThreadMessageItem[] = projectedMessages;
    if (preserveLiveMessages) {
      const prevById = new Map(prev.messages.map((msg) => [msg.id, msg]));
      const seenIds = new Set<string>();
      messages = projectedMessages.map((msg) => {
        seenIds.add(msg.id);
        const existing = prevById.get(msg.id);
        if (
          existing !== undefined &&
          existing.text.length > msg.text.length &&
          existing.text.startsWith(msg.text)
        ) {
          return existing;
        }
        return msg;
      });
      for (const existing of prev.messages) {
        if (!seenIds.has(existing.id) && existing.streaming) {
          messages.push(existing);
        }
      }
    }
    const toolItems = extractToolItems(projection);
    const runtimeRequests = projection.runtimeRequests.map((req) =>
      mapRuntimeRequest(req, providerLabel, workspaceRoot),
    );
    const tokenUsage = extractTokenUsage(projection);
    const turnCount = projection.checkpoints?.length ?? projection.runs.length;

    this.detailMap.set(threadId, {
      ...prev,
      loading: false,
      messages,
      toolItems,
      runtimeRequests,
      tokenUsage,
      turnCount,
      runCount: projection.runs.length,
    });
    this.emit();
    return true;
  }

  private applyThreadStreamItem(
    threadId: SessionId,
    item: WireThreadStreamItem,
  ): void {
    if (item.kind === 'snapshot' && item.projection !== undefined) {
      this.applyThreadProjection(threadId, item.projection, {
        snapshotSequence: item.snapshotSequence ?? item.sequence,
        eventLogId: item.eventLogId,
        source: 'ws',
      });
      return;
    }
    if (
      item.kind === 'text-delta' &&
      item.target === 'message' &&
      typeof item.id === 'string' &&
      typeof item.chunk === 'string'
    ) {
      if (typeof item.sequence === 'number') {
        const prevLive = this.threadLiveSeq.get(threadId) ?? -1;
        if (item.sequence > prevLive) {
          this.threadLiveSeq.set(threadId, item.sequence);
        }
      }
      const current =
        this.detailMap.get(threadId) ?? this.getEmptyDetail(threadId);
      const chunk = item.chunk;
      const existingMsg = current.messages.find((msg) => msg.id === item.id);
      if (existingMsg !== undefined) {
        let nextText: string;
        if (typeof item.offset === 'number') {
          if (item.offset > existingMsg.text.length) {
            this.resyncThreadProjection(threadId);
            return;
          }
          const isDuplicate =
            item.offset + chunk.length <= existingMsg.text.length &&
            existingMsg.text.slice(item.offset, item.offset + chunk.length) ===
              chunk;
          nextText = isDuplicate
            ? existingMsg.text
            : existingMsg.text.slice(0, item.offset) + chunk;
        } else {
          nextText = existingMsg.text + chunk;
        }
        const nextStreaming = item.done !== true;
        if (
          nextText === existingMsg.text &&
          existingMsg.streaming === nextStreaming
        ) {
          return;
        }
        const nextMessages = current.messages.map((msg) =>
          msg.id === item.id
            ? {
                ...msg,
                text: nextText,
                streaming: nextStreaming,
                updatedAt: item.occurredAt ?? msg.updatedAt,
              }
            : msg,
        );
        this.detailMap.set(threadId, { ...current, messages: nextMessages });
        this.emit();
        return;
      }

      if (typeof item.offset === 'number' && item.offset > 0) {
        this.resyncThreadProjection(threadId);
        return;
      }
      const nextMessages = [
        ...current.messages,
        {
          id: item.id,
          role: 'assistant' as const,
          text: chunk,
          streaming: item.done !== true,
          createdAt: item.occurredAt ?? new Date().toISOString(),
          updatedAt: item.occurredAt ?? new Date().toISOString(),
        },
      ];
      this.detailMap.set(threadId, { ...current, messages: nextMessages });
      this.emit();
      return;
    }
    if (item.kind === 'text-delta' && item.target === 'turn-item') {
      if (typeof item.sequence === 'number') {
        const prevLive = this.threadLiveSeq.get(threadId) ?? -1;
        if (item.sequence > prevLive) {
          this.threadLiveSeq.set(threadId, item.sequence);
        }
      }
      if (item.done === true) {
        this.resyncThreadProjection(threadId);
      }
      return;
    }
    if (item.kind === 'event') {
      if (typeof item.sequence === 'number') {
        const prevLive = this.threadLiveSeq.get(threadId) ?? -1;
        if (item.sequence > prevLive) {
          this.threadLiveSeq.set(threadId, item.sequence);
        }
      }
      const eventType = item.event?.type ?? '';
      const shouldRefreshVcs =
        eventType.includes('checkpoint') ||
        eventType.includes('run.completed') ||
        eventType.includes('turn.completed');
      this.resyncThreadProjection(threadId, {
        refreshVcsOnComplete: shouldRefreshVcs,
      });
    }
  }

  async refreshThreadVcsAndDiff(threadId: SessionId): Promise<void> {
    const wire = this.threadMap.get(threadId);
    if (!wire) return;
    const project = this.projectMap.get(wire.projectId);
    const cwd = wire.worktreePath ?? project?.absolutePath;
    if (!cwd) return;

    const gen = this.bumpVcsFetchGen(threadId);
    const current =
      this.detailMap.get(threadId) ?? this.getEmptyDetail(threadId);
    this.detailMap.set(threadId, { ...current, diffLoading: true });
    this.emit();

    let vcsStatus: ThreadVcsStatus | null = current.vcsStatus;
    try {
      const vcs = await this.client.refreshVcsStatus(cwd);
      if (
        this.vcsFetchGen.get(threadId) !== gen ||
        this.activeThreadSubId !== threadId
      ) {
        return;
      }
      vcsStatus = {
        isRepo: vcs.isRepo === true,
        branch: vcs.refName ?? vcs.branch ?? wire.branch,
        dirty: vcs.hasWorkingTreeChanges === true,
        ahead: vcs.aheadCount ?? 0,
        behind: vcs.behindCount ?? 0,
      };
    } catch {
      // Non-git folder or transient vcs failure.
    }

    if (
      this.vcsFetchGen.get(threadId) !== gen ||
      this.activeThreadSubId !== threadId
    ) {
      return;
    }

    let diffText = current.diffText;
    try {
      const latest =
        this.detailMap.get(threadId) ?? this.getEmptyDetail(threadId);
      const toTurn = Math.max(1, latest.turnCount, latest.runCount);
      const diffResult = await this.client.getFullThreadDiff(threadId, toTurn);
      if (
        this.vcsFetchGen.get(threadId) !== gen ||
        this.activeThreadSubId !== threadId
      ) {
        return;
      }
      const chunks: string[] = [];
      if (diffResult.diff.trim().length > 0) chunks.push(diffResult.diff);
      for (const repo of diffResult.repositories ?? []) {
        if (repo.diff.trim().length > 0) chunks.push(repo.diff);
      }
      diffText = chunks.join('\n');
    } catch {
      // No checkpoints yet.
    }

    if (
      this.vcsFetchGen.get(threadId) !== gen ||
      this.activeThreadSubId !== threadId
    ) {
      return;
    }

    const latest =
      this.detailMap.get(threadId) ?? this.getEmptyDetail(threadId);
    this.detailMap.set(threadId, {
      ...latest,
      vcsStatus,
      diffText,
      diffLoading: false,
    });
    this.emit();
  }

  private defaultModelSelection(): ModelSelection {
    const preferred =
      this.providers.find(
        (provider) => provider.enabled && provider.status === 'ready',
      ) ??
      this.providers.find((provider) => provider.enabled) ??
      this.providers[0];
    if (preferred !== undefined) {
      const model =
        preferred.models.find((item) => item.isDefault)?.slug ??
        preferred.models[0]?.slug ??
        'default';
      return { instanceId: preferred.instanceId, model };
    }
    return { instanceId: 'pi', model: 'default' };
  }

  async addProject(
    workspaceRoot: string,
    title?: string,
  ): Promise<ProjectSummary> {
    const trimmedRoot = workspaceRoot.trim();
    const existing = [...this.projectMap.values()].find(
      (project) =>
        project.absolutePath.toLowerCase() === trimmedRoot.toLowerCase(),
    );
    if (existing !== undefined) return existing;

    const projectId = `proj-${crypto.randomUUID().slice(0, 12)}`;
    const trimmedTitle = title?.trim();
    const projectTitle =
      trimmedTitle !== undefined && trimmedTitle.length > 0
        ? trimmedTitle
        : projectNameFromPath(trimmedRoot);
    await this.client.createProject({
      projectId,
      title: projectTitle,
      workspaceRoot: trimmedRoot,
    });
    await this.refreshAll();
    return (
      this.projectMap.get(projectId) ?? {
        id: projectId,
        name: projectTitle,
        absolutePath: trimmedRoot,
        description: null,
        technologies: [],
        hasGitRepository: false,
        lastModifiedAt: new Date().toISOString(),
        coverSeed: projectId,
      }
    );
  }

  async addProjectViaNativeDialog(): Promise<ProjectSummary | null> {
    if (!window.pioneerDesktop) return null;
    const chosen = await window.pioneerDesktop.selectDirectory();
    if (chosen === null) return null;
    return this.addProject(chosen);
  }

  async createThread(
    project: ProjectSummary,
    options?: { title?: string; initialDraft?: string; autoSend?: boolean },
  ): Promise<SessionId> {
    const threadId = `thr-${crypto.randomUUID().slice(0, 12)}`;
    const modelSelection = this.defaultModelSelection();
    const isReadOnly = this.uiState.readOnlyProjectIds.includes(project.id);
    const runtimeMode: RuntimeMode = isReadOnly
      ? 'approval-required'
      : DEFAULT_RUNTIME_MODE;
    const draft = options?.initialDraft?.trim() ?? '';
    const trimmedTitle = options?.title?.trim();
    const title =
      trimmedTitle !== undefined && trimmedTitle.length > 0
        ? trimmedTitle
        : draft.length > 0
          ? draft.slice(0, 48)
          : '新会话';

    await this.client.dispatchCommand({
      type: 'thread.create',
      threadId,
      projectId: project.id,
      title,
      modelSelection,
      runtimeMode,
      interactionMode: 'default',
      branch: null,
      worktreePath: null,
      createdBy: 'user',
      creationSource: 'web',
    });

    const nowIso = new Date().toISOString();
    if (!this.threadMap.has(threadId)) {
      this.threadMap.set(threadId, {
        id: threadId,
        projectId: project.id,
        title,
        providerInstanceId: modelSelection.instanceId,
        modelSelection,
        runtimeMode,
        interactionMode: 'default',
        branch: null,
        worktreePath: null,
        status: 'idle',
        createdAt: nowIso,
        updatedAt: nowIso,
        archivedAt: null,
        settledOverride: null,
        settledAt: null,
        deletedAt: null,
      });
    }

    this.mutateUi((ui) => ({
      ...ui,
      openSessionIds: ui.openSessionIds.includes(threadId)
        ? ui.openSessionIds
        : [...ui.openSessionIds, threadId],
      activeTabId: threadId,
      mruTabIds: [threadId, ...ui.mruTabIds.filter((id) => id !== threadId)],
      sessionUi: {
        ...ui.sessionUi,
        [threadId]: {
          ...ui.sessionUi[threadId],
          draft: options?.autoSend ? '' : draft,
        },
      },
    }));

    this.focusThread(threadId);

    if (options?.autoSend && draft.length > 0) {
      await this.sendMessage(threadId, draft);
    }

    return threadId;
  }

  async sendMessage(threadId: SessionId, text: string): Promise<void> {
    const trimmed = text.trim();
    if (!trimmed) return;
    const wire = this.threadMap.get(threadId);
    const messageId = `msg-${crypto.randomUUID().slice(0, 12)}`;
    const prevDraft = this.uiState.sessionUi[threadId]?.draft ?? '';

    this.mutateUi((ui) => ({
      ...ui,
      sessionUi: {
        ...ui.sessionUi,
        [threadId]: { ...ui.sessionUi[threadId], draft: '' },
      },
    }));

    const current =
      this.detailMap.get(threadId) ?? this.getEmptyDetail(threadId);
    const nowIso = new Date().toISOString();
    this.detailMap.set(threadId, {
      ...current,
      messages: [
        ...current.messages,
        {
          id: messageId,
          role: 'user',
          text: trimmed,
          streaming: false,
          createdAt: nowIso,
          updatedAt: nowIso,
        },
      ],
    });
    this.emit();

    try {
      await this.client.dispatchCommand({
        type: 'message.dispatch',
        threadId,
        messageId,
        text: trimmed,
        attachments: [],
        modelSelection: wire?.modelSelection ?? this.defaultModelSelection(),
        dispatchMode: { type: 'start_immediately' },
        createdBy: 'user',
        creationSource: 'web',
      });
    } catch (error: unknown) {
      const latest = this.detailMap.get(threadId);
      if (latest !== undefined) {
        this.detailMap.set(threadId, {
          ...latest,
          messages: latest.messages.filter((msg) => msg.id !== messageId),
        });
      }
      this.mutateUi((ui) => {
        const currentDraft = ui.sessionUi[threadId]?.draft ?? '';
        if (currentDraft.length > 0 || prevDraft.length === 0) return ui;
        return {
          ...ui,
          sessionUi: {
            ...ui.sessionUi,
            [threadId]: { ...ui.sessionUi[threadId], draft: prevDraft },
          },
        };
      });
      this.pushToast(
        error instanceof Error ? error.message : '发送消息失败',
        'warn',
      );
      throw error;
    }
  }

  async stopThread(threadId: SessionId): Promise<void> {
    await this.client.dispatchCommand({
      type: 'thread.stop',
      threadId,
    });
  }

  async setRuntimeMode(
    threadId: SessionId,
    runtimeMode: RuntimeMode,
  ): Promise<void> {
    const wire = this.threadMap.get(threadId);
    const prevMode = wire?.runtimeMode;
    if (wire) {
      this.threadMap.set(threadId, { ...wire, runtimeMode });
      this.emit();
    }
    try {
      await this.client.dispatchCommand({
        type: 'thread.runtime-mode.set',
        threadId,
        runtimeMode,
      });
    } catch (error: unknown) {
      const current = this.threadMap.get(threadId);
      if (prevMode !== undefined && current?.runtimeMode === runtimeMode) {
        this.threadMap.set(threadId, { ...current, runtimeMode: prevMode });
        this.emit();
      }
      this.pushToast(
        error instanceof Error ? error.message : '切换运行权限模式失败',
        'warn',
      );
      throw error;
    }
  }

  async setModelSelection(
    threadId: SessionId,
    modelSelection: ModelSelection,
  ): Promise<void> {
    const wire = this.threadMap.get(threadId);
    const prevProviderId = wire?.providerInstanceId;
    const prevSelection = wire?.modelSelection;
    const switchingProvider =
      wire !== undefined &&
      wire.providerInstanceId !== modelSelection.instanceId;
    if (wire) {
      this.threadMap.set(threadId, {
        ...wire,
        providerInstanceId: modelSelection.instanceId,
        modelSelection,
      });
      this.emit();
    }
    try {
      await this.client.dispatchCommand({
        type: switchingProvider
          ? 'provider.switch'
          : 'thread.model-selection.set',
        threadId,
        modelSelection,
      });
    } catch (error: unknown) {
      const current = this.threadMap.get(threadId);
      if (
        prevProviderId !== undefined &&
        prevSelection !== undefined &&
        current?.modelSelection.instanceId === modelSelection.instanceId &&
        current.modelSelection.model === modelSelection.model
      ) {
        this.threadMap.set(threadId, {
          ...current,
          providerInstanceId: prevProviderId,
          modelSelection: prevSelection,
        });
        this.emit();
      }
      this.pushToast(
        error instanceof Error ? error.message : '切换模型失败',
        'warn',
      );
      throw error;
    }
  }

  async respondToRuntimeRequest(
    threadId: SessionId,
    requestId: string,
    decision: 'accept' | 'acceptForSession' | 'decline' | 'cancel',
  ): Promise<void> {
    await this.client.dispatchCommand({
      type: 'runtime-request.respond',
      threadId,
      requestId,
      decision,
      createdBy: 'user',
      creationSource: 'web',
    });
  }

  async forkThread(sourceThreadId: SessionId): Promise<SessionId | null> {
    const source = this.threadMap.get(sourceThreadId);
    if (!source) return null;
    const targetThreadId = `thr-${crypto.randomUUID().slice(0, 12)}`;
    const title = `${source.title.slice(0, 42)} 分支`;
    await this.client.dispatchCommand({
      type: 'thread.fork',
      sourceThreadId,
      targetThreadId,
      sourcePoint: { type: 'latest_stable' },
      title,
      createdBy: 'user',
      creationSource: 'web',
    });
    await this.refreshAll();
    this.mutateUi((ui) => ({
      ...ui,
      openSessionIds: ui.openSessionIds.includes(targetThreadId)
        ? ui.openSessionIds
        : [...ui.openSessionIds, targetThreadId],
      activeTabId: targetThreadId,
      mruTabIds: [
        targetThreadId,
        ...ui.mruTabIds.filter((id) => id !== targetThreadId),
      ],
    }));
    this.focusThread(targetThreadId);
    return targetThreadId;
  }

  dispatch = (action: SessionWorkspaceAction): void => {
    switch (action.type) {
      case 'ACTIVATE_TAB': {
        this.mutateUi((ui) => ({
          ...ui,
          activeTabId: action.tabId,
          mruTabIds: [
            action.tabId,
            ...ui.mruTabIds.filter((id) => id !== action.tabId),
          ],
        }));
        if (
          action.tabId !== LIBRARY_TAB_ID &&
          action.tabId !== SETTINGS_TAB_ID
        ) {
          this.focusThread(action.tabId);
        }
        return;
      }
      case 'OPEN_SESSION': {
        this.mutateUi((ui) => ({
          ...ui,
          openSessionIds: ui.openSessionIds.includes(action.id)
            ? ui.openSessionIds
            : [...ui.openSessionIds, action.id],
          closedSessionIds: ui.closedSessionIds.filter(
            (id) => id !== action.id,
          ),
          activeTabId: action.id,
          mruTabIds: [
            action.id,
            ...ui.mruTabIds.filter((id) => id !== action.id),
          ],
        }));
        this.focusThread(action.id);
        return;
      }
      case 'CLOSE_TAB': {
        if (
          action.tabId === LIBRARY_TAB_ID ||
          action.tabId === SETTINGS_TAB_ID
        ) {
          return;
        }
        this.mutateUi((ui) => {
          const openSessionIds = ui.openSessionIds.filter(
            (id) => id !== action.tabId,
          );
          const mruTabIds = ui.mruTabIds.filter((id) => id !== action.tabId);
          const nextActive =
            ui.activeTabId === action.tabId
              ? (mruTabIds[0] ?? LIBRARY_TAB_ID)
              : ui.activeTabId;
          return {
            ...ui,
            openSessionIds,
            closedSessionIds: [
              action.tabId,
              ...ui.closedSessionIds.filter((id) => id !== action.tabId),
            ].slice(0, 5),
            mruTabIds: mruTabIds.length > 0 ? mruTabIds : [LIBRARY_TAB_ID],
            activeTabId: nextActive,
          };
        });
        return;
      }
      case 'CREATE_SESSION': {
        void this.createThread(action.project);
        return;
      }
      case 'RENAME_SESSION': {
        const title = action.title.trim();
        if (!title) return;
        const wire = this.threadMap.get(action.id);
        if (wire) {
          this.threadMap.set(action.id, { ...wire, title });
          this.emit();
        }
        void this.client
          .dispatchCommand({
            type: 'thread.metadata.update',
            threadId: action.id,
            title,
          })
          .catch(() => undefined);
        return;
      }
      case 'SET_SESSION_TRIAGE': {
        const wire = this.threadMap.get(action.id);
        const nowIso = new Date().toISOString();
        if (action.status === 'settled') {
          if (wire) {
            this.threadMap.set(action.id, {
              ...wire,
              settledOverride: 'settled',
              settledAt: nowIso,
              snoozedUntil: null,
            });
            this.emit();
          }
          void this.client
            .dispatchCommand({ type: 'thread.settle', threadId: action.id })
            .catch(() => undefined);
        } else if (action.status === 'snoozed') {
          const snoozedUntil = new Date(
            Date.now() + 24 * 60 * 60 * 1000,
          ).toISOString();
          if (wire) {
            this.threadMap.set(action.id, {
              ...wire,
              settledOverride: 'active',
              settledAt: null,
              snoozedUntil,
              snoozedAt: nowIso,
            });
            this.emit();
          }
          void this.client
            .dispatchCommand({
              type: 'thread.snooze',
              threadId: action.id,
              snoozedUntil,
            })
            .catch(() => undefined);
        } else {
          if (wire) {
            this.threadMap.set(action.id, {
              ...wire,
              settledOverride: 'active',
              settledAt: null,
              snoozedUntil: null,
              snoozedAt: null,
            });
            this.emit();
          }
          const cmdType =
            wire !== undefined &&
            (wire.settledOverride === 'settled' || wire.settledAt !== null)
              ? 'thread.unsettle'
              : 'thread.unsnooze';
          void this.client
            .dispatchCommand({
              type: cmdType,
              threadId: action.id,
              reason: 'user',
            })
            .catch(() => undefined);
        }
        return;
      }
      case 'UNDO_TRIAGE': {
        this.dispatch({
          type: 'SET_SESSION_TRIAGE',
          id: action.snapshot.sessionId,
          status: action.snapshot.previousTriage,
        });
        return;
      }
      case 'SET_PROJECT_PINNED': {
        const project = this.projectMap.get(action.projectId);
        if (project) {
          this.projectMap.set(action.projectId, {
            ...project,
            pinnedAt: action.pinned ? new Date().toISOString() : null,
          });
          this.emit();
        }
        void this.client
          .updateProject({
            projectId: action.projectId,
            pinned: action.pinned,
          })
          .catch(() => undefined);
        return;
      }
      case 'SET_PROJECT_READ_ONLY': {
        this.mutateUi((ui) => {
          const current = ui.readOnlyProjectIds;
          const next = action.readOnly
            ? current.includes(action.projectId)
              ? current
              : [...current, action.projectId]
            : current.filter((id) => id !== action.projectId);
          return { ...ui, readOnlyProjectIds: next };
        });
        return;
      }
      case 'UPDATE_DRAFT': {
        this.mutateSessionUi(action.id, (prev) => ({
          ...prev,
          draft: action.value,
        }));
        return;
      }
      case 'TOGGLE_PANEL': {
        this.mutateSessionUi(action.id, (prev) => {
          const dock = prev.dock ?? createDockLayout('focus');
          const nextDock = dock.hidden.includes(action.panel)
            ? showDockPanel(dock, action.panel)
            : hideDockPanel(dock, action.panel);
          return { ...prev, dock: nextDock };
        });
        return;
      }
      case 'SHOW_PANEL': {
        this.mutateSessionUi(action.id, (prev) => {
          const dock = prev.dock ?? createDockLayout('focus');
          return { ...prev, dock: showDockPanel(dock, action.panel) };
        });
        return;
      }
      case 'DOCK_PANEL': {
        this.mutateSessionUi(action.id, (prev) => {
          const dock = prev.dock ?? createDockLayout('focus');
          return {
            ...prev,
            dock: dockPanel(dock, action.panel, action.column, action.before),
          };
        });
        return;
      }
      case 'MOVE_PANEL': {
        this.mutateSessionUi(action.id, (prev) => {
          const dock = prev.dock ?? createDockLayout('focus');
          const column: DockColumn = dock.columns[0].includes(action.panel)
            ? 0
            : 1;
          const visible = visibleDockPanels(dock, column);
          const index = visible.indexOf(action.panel);
          if (
            index < 0 ||
            (action.direction === 'earlier'
              ? index === 0
              : index === visible.length - 1)
          ) {
            return prev;
          }
          return {
            ...prev,
            dock: dockPanel(
              dock,
              action.panel,
              column,
              visible[index + (action.direction === 'earlier' ? -1 : 2)],
            ),
          };
        });
        return;
      }
      case 'SET_DOCK_RATIO': {
        this.mutateSessionUi(action.id, (prev) => {
          const dock = prev.dock ?? createDockLayout('focus');
          return { ...prev, dock: { ...dock, ratio: action.ratio } };
        });
        return;
      }
      case 'SET_DOCK_WEIGHTS': {
        this.mutateSessionUi(action.id, (prev) => {
          const dock = prev.dock ?? createDockLayout('focus');
          return {
            ...prev,
            dock: { ...dock, weights: { ...dock.weights, ...action.weights } },
          };
        });
        return;
      }
      case 'SAVE_LAYOUT': {
        this.mutateSessionUi(action.id, (prev) => {
          const dock = prev.dock ?? createDockLayout('focus');
          return { ...prev, savedDock: cloneDockLayout(dock) };
        });
        return;
      }
      case 'RESET_LAYOUT': {
        this.mutateSessionUi(action.id, (prev) => ({
          ...prev,
          dock: createDockLayout('focus'),
        }));
        return;
      }
      case 'RESTORE_SAVED_LAYOUT': {
        this.mutateSessionUi(action.id, (prev) =>
          prev.savedDock
            ? { ...prev, dock: cloneDockLayout(prev.savedDock) }
            : prev,
        );
        return;
      }
      case 'SET_OUTPUT_TAB': {
        this.mutateSessionUi(action.id, (prev) => ({
          ...prev,
          outputTab: action.tab,
        }));
        return;
      }
      case 'BRANCH_FROM_MESSAGE': {
        void this.forkThread(action.sourceId);
        return;
      }
      case 'SAVE_MESSAGE': {
        const ui = this.uiState.sessionUi[action.id];
        const draft = ui?.draft?.trim() ?? '';
        if (draft) {
          void this.sendMessage(action.id, draft);
        }
        return;
      }
    }
  };

  private mutateUi(updater: (ui: PersistedUiState) => PersistedUiState): void {
    this.uiState = updater(this.uiState);
    saveUiState(this.uiState);
    this.emit();
  }

  private mutateSessionUi(
    sessionId: SessionId,
    updater: (prev: PersistedSessionUi) => PersistedSessionUi,
  ): void {
    this.mutateUi((ui) => {
      const prev = ui.sessionUi[sessionId] ?? {};
      return {
        ...ui,
        sessionUi: {
          ...ui.sessionUi,
          [sessionId]: updater(prev),
        },
      };
    });
  }
}

export const pioneerStore = new PioneerStore();
