import {
  classifyRunEvent,
  type RunEvent,
  type RunIdentity,
  type RunStatus,
} from '../../shared/contracts/pioneer-run';
import type {
  RunDesktopApi,
  RunAuthorizationSummary,
  RunEventBatch,
  RunPage,
} from '../../shared/contracts/run-ipc';
import type {
  RunContext,
  RunSnapshot,
} from '../../shared/contracts/run-context';
import {
  MAX_SESSION_RUN_RESULT,
  type SessionRunRecord,
  type SessionRunStatus,
} from '../../shared/contracts/session-run-history';
import type { EgressCandidate } from '../../shared/contracts/egress';
import type {
  ResultRevealReply,
  ResultReviewReply,
} from '../../shared/contracts/result-review';

/**
 * Per-session run view state for the workbench. The five user-visible
 * outcomes (运行中/正在停止/已停止/已完成/失败) come from the run layer's
 * status; the stop button's "停止中…" feedback is local to the view. Events stay
 * as validated raw `RunEvent`s so the Context / Capabilities / RunLog panels
 * can read callIds and statuses without a lossy display projection. Every
 * applied event is re-checked against the bound session and run identity, so a
 * foreign run can never leak into this session's panels.
 */

export type RunPhase =
  | 'idle'
  | 'authorizing'
  | 'starting'
  | 'active'
  | 'stopping'
  | 'terminal'
  | 'error';

export interface RunDisplayEvent {
  seq: number;
  kind: 'text' | 'tool-requested' | 'tool-result' | 'marker';
  text: string;
  tone: 'model' | 'tool' | 'host' | 'error';
}

export type RunContextState = 'idle' | 'loading' | 'ready' | 'unavailable';

export interface RunViewState {
  phase: RunPhase;
  runId: string | null;
  projectId: string | null;
  revision: number | null;
  status: RunStatus | null;
  failureCode: string | null;
  rejectionCode: string | null;
  summaryText: string | null;
  /** Main-generated authorization summary: approved materials and tools. */
  authorization: RunAuthorizationSummary | null;
  /** Main-generated context projection for the current run. */
  context: RunContext | null;
  contextState: RunContextState;
  /** The last context query failed (IPC or main error), not merely unavailable. */
  contextError: boolean;
  events: RunEvent[];
  omittedHistory: boolean;
  /** Events rejected by identity/schema checks; shown so nothing is silent. */
  ignoredEvents: number;
  /** Pages rejected by page-level identity checks; counted separately. */
  ignoredPages: number;
}

/** Use the shared preload contract for both the desktop bridge and test ports. */
export type RunPort = RunDesktopApi;

const failureCopy: Record<string, string> = {
  START_FAILED: '启动失败',
  MODEL_FAILED: '模型调用失败',
  TOOL_FAILED: '工具执行失败',
  PROTOCOL_ERROR: '协议错误',
  OUTPUT_LIMIT: '输出超出预算',
  RUN_DEADLINE: '运行超时',
  AUTHORIZATION_REVOKED: '授权已撤销',
  STOP_TIMEOUT: '停止超时，已强制终止',
  ADAPTER_DISCONNECTED: '运行器连接断开',
};

export const failureText = (code: string): string =>
  failureCopy[code] ?? `失败（${code}）`;

export const IPC_FAILURE_CODE = 'IPC_FAILED';

const rejectionCopy: Record<string, string> = {
  INVALID_REQUEST: '请求无效',
  UNTRUSTED_SENDER: '来源未受信任',
  BINDING_MISMATCH: '窗口绑定不一致，请重试',
  STALE_REVISION: '任务版本已过期，请重试',
  REQUEST_CONFLICT: '请求冲突，请重试',
  AUTHORIZATION_REQUIRED: '未授权或模型未配置',
  RUN_ACTIVE: '当前会话已有运行中的任务',
  CAPACITY_EXCEEDED: '运行容量已满，请稍后再试',
  JOURNAL_UNAVAILABLE: '运行日志不可用，无法启动',
  RUN_NOT_FOUND: '找不到该运行',
  [IPC_FAILURE_CODE]: '运行请求失败，请重试',
};

export const rejectionText = (code: string): string =>
  rejectionCopy[code] ?? `请求被拒绝（${code}）`;

const MAX_DISPLAY_EVENTS = 500;

export function describe(event: RunEvent): RunDisplayEvent | null {
  const body = event.body;
  switch (body.type) {
    case 'run.accepted':
      return {
        seq: event.seq,
        kind: 'marker',
        text: '已受理',
        tone: 'host',
      };
    case 'run.started':
      return {
        seq: event.seq,
        kind: 'marker',
        text: '开始运行',
        tone: 'host',
      };
    case 'text.delta':
      return { seq: event.seq, kind: 'text', text: body.text, tone: 'model' };
    case 'tool.requested':
      return {
        seq: event.seq,
        kind: 'tool-requested',
        text: body.tool ?? '未知工具',
        tone: 'tool',
      };
    case 'tool.result':
      if (body.result.status === 'succeeded') {
        return {
          seq: event.seq,
          kind: 'tool-result',
          text: body.result.truncated
            ? `${body.result.text}\n…（已截断）`
            : body.result.text,
          tone: 'tool',
        };
      }
      return {
        seq: event.seq,
        kind: 'tool-result',
        text: `${body.result.status} · ${body.result.code}`,
        tone: 'error',
      };
    case 'run.stop_requested':
      return {
        seq: event.seq,
        kind: 'marker',
        text: `停止请求（${body.reason}）`,
        tone: 'host',
      };
    case 'run.completed':
      return { seq: event.seq, kind: 'marker', text: '已完成', tone: 'host' };
    case 'run.failed':
      return {
        seq: event.seq,
        kind: 'marker',
        text: failureText(body.code),
        tone: 'error',
      };
    case 'run.stopped':
      return { seq: event.seq, kind: 'marker', text: '已停止', tone: 'host' };
    case 'run.unknown':
      return {
        seq: event.seq,
        kind: 'marker',
        text: '上次运行中断，结果未确认',
        tone: 'host',
      };
    default:
      return null;
  }
}

/** Stable idle snapshot: useSyncExternalStore requires a cached default. */
const IDLE_STATE: RunViewState = {
  phase: 'idle',
  runId: null,
  projectId: null,
  revision: null,
  status: null,
  failureCode: null,
  rejectionCode: null,
  summaryText: null,
  authorization: null,
  context: null,
  contextState: 'idle',
  contextError: false,
  events: [],
  omittedHistory: false,
  ignoredEvents: 0,
  ignoredPages: 0,
};

/** Tiny per-session store; the workbench reads it via useSyncExternalStore. */
interface RunMeta {
  task: string;
  startedAt: string;
  stopRequestedAt: string | null;
  endedAt: string | null;
  status: SessionRunStatus | null;
  failureCode: string | null;
  resultText: string;
  truncated: boolean;
  recorded: boolean;
}

export class RunViewStore {
  private readonly states = new Map<string, RunViewState>();
  private readonly listeners = new Set<() => void>();
  private readonly lastSeqByRun = new Map<string, number>();
  private readonly runMeta = new Map<string, RunMeta>();
  private readonly terminalRecorders = new Map<
    string,
    (record: SessionRunRecord) => void
  >();
  private readonly snapshotRecorders = new Map<
    string,
    (snapshot: RunSnapshot) => void
  >();
  private port: RunPort;
  private batchUnsubscribe: (() => void) | null = null;
  private readonly boundSessions = new Set<string>();
  /** Main-side subscription that must be revoked when its run terminates. */
  private readonly subscriptions = new Map<
    string,
    { projectId: string; runId: string; revision: number }
  >();
  /** Serialized per-session context refreshes: the last queued read wins. */
  private readonly contextChains = new Map<string, Promise<void>>();

  constructor(port: RunPort) {
    this.port = port;
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  get = (sessionId: string): RunViewState =>
    this.states.get(sessionId) ?? IDLE_STATE;

  /** Revokes the main-side subscription once its run can produce no more events. */
  private releaseSubscription(sessionId: string, runId: string): void {
    const subscription = this.subscriptions.get(sessionId);
    if (subscription?.runId !== runId) return;
    this.subscriptions.delete(sessionId);
    void this.port
      .unsubscribeRun({ sessionId, ...subscription })
      .catch(() => undefined);
  }

  private update(
    sessionId: string,
    patch:
      Partial<RunViewState> | ((state: RunViewState) => Partial<RunViewState>),
  ): void {
    const current = this.get(sessionId);
    const delta = typeof patch === 'function' ? patch(current) : patch;
    this.states.set(sessionId, { ...current, ...delta });
    for (const listener of this.listeners) listener();
  }

  /** Single global batch listener; multiplexed by runId. */
  private ensureBatchListener(): void {
    if (this.batchUnsubscribe !== null) return;
    this.batchUnsubscribe = this.port.onRunEventBatch((batch) => {
      void this.ingestBatch(batch).catch(() => undefined);
    });
  }

  private sessionForRun(runId: string): string | undefined {
    return [...this.states.entries()]
      .filter(([, value]) => value.runId === runId)
      .map(([key]) => key)[0];
  }

  /**
   * The first page of a run is as untrusted as a pushed batch: check its page
   * identity and every event before anything reaches this session's panels.
   * Returns null when the page names another session, project, run or revision.
   */
  private acceptPage(input: {
    sessionId: string;
    projectId: string;
    runId: string;
    revision: number;
    page: RunPage;
  }): RunEvent[] | null {
    const identity = {
      sessionId: input.sessionId,
      projectId: input.projectId,
      runId: input.runId,
      revision: input.revision,
    };
    const pageIdentity = input.page.identity;
    if (
      pageIdentity.sessionId !== identity.sessionId ||
      pageIdentity.projectId !== identity.projectId ||
      pageIdentity.runId !== identity.runId ||
      pageIdentity.revision !== identity.revision
    ) {
      this.update(input.sessionId, (current) => ({
        ignoredPages: current.ignoredPages + 1,
      }));
      return null;
    }
    const { fresh, ignored, gap } = this.classifyPage(
      identity,
      input.page,
      // A live batch may already have been applied while the first page was in
      // flight; classify from the current cursor so its text is not re-read
      // into the persisted result summary.
      this.lastSeqByRun.get(input.runId) ?? 0,
    );
    if (ignored > 0)
      this.update(input.sessionId, (current) => ({
        ignoredEvents: current.ignoredEvents + ignored,
      }));
    if (gap) {
      this.update(input.sessionId, { omittedHistory: true });
    }
    return fresh;
  }

  /**
   * One classify pass shared by the launch page and pushed batches: duplicates
   * are dropped, foreign/invalid events are counted, and a sequence gap marks
   * the history as omitted. Returns the events that may be applied.
   */
  private classifyPage(
    identity: RunIdentity,
    page: RunPage,
    cursorStart: number,
  ): { fresh: RunEvent[]; ignored: number; gap: boolean } {
    let cursor = cursorStart;
    let ignored = 0;
    let gap = page.gap;
    const fresh: RunEvent[] = [];
    for (const event of page.events) {
      const verdict = classifyRunEvent(identity, cursor, event);
      if (verdict === 'duplicate') continue;
      if (verdict === 'foreign' || verdict === 'invalid') {
        ignored += 1;
        continue;
      }
      if (verdict === 'gap') gap = true;
      fresh.push(event);
      cursor = event.seq;
    }
    return { fresh, ignored, gap };
  }

  private async ingestBatch(batch: RunEventBatch): Promise<void> {
    const received = batch.page.identity;
    const sessionId = this.sessionForRun(received.runId);
    if (sessionId === undefined) return;
    const state = this.get(sessionId);
    // Compare against the locally bound identity, not the page's own claim:
    // a page reusing the runId/revision but naming another session or project
    // must not reach this session's panels.
    if (
      state.runId !== received.runId ||
      state.revision !== received.revision ||
      state.projectId === null ||
      received.sessionId !== sessionId ||
      received.projectId !== state.projectId
    ) {
      // The page names another identity: count it so the panel can say that
      // something was dropped instead of silently showing a shorter stream.
      this.update(sessionId, (current) => ({
        ignoredPages: current.ignoredPages + 1,
      }));
      return;
    }
    const identity = {
      sessionId,
      projectId: state.projectId,
      runId: received.runId,
      revision: received.revision,
    };
    const { fresh, ignored, gap } = this.classifyPage(
      identity,
      batch.page,
      this.lastSeqByRun.get(identity.runId) ?? 0,
    );
    if (gap) {
      this.update(sessionId, { omittedHistory: true });
    }
    if (ignored > 0) {
      this.update(sessionId, (current) => ({
        ignoredEvents: current.ignoredEvents + ignored,
      }));
    }
    this.captureRunMeta(identity.runId, fresh);
    this.applyEvents(sessionId, fresh);
    const status = batch.page.status;
    const terminal = isTerminalStatus(status);
    const wasTerminal = isTerminalStatus(this.get(sessionId).status);
    if (!wasTerminal) {
      this.update(sessionId, {
        status,
        phase: terminal ? 'terminal' : this.get(sessionId).phase,
      });
    } else if (terminal) {
      this.update(sessionId, { phase: 'terminal' });
    }
    if (terminal) {
      // A stop receipt may already have shown a terminal state; the confirming
      // batch still records the durable summary and the restart snapshot.
      this.recordTerminal(sessionId, identity.runId);
      void this.refreshContext(sessionId).then(() => {
        // Only a main-verified projection may become the restart summary; a
        // failed or missing query leaves the previous snapshot untouched.
        this.captureSnapshot(sessionId);
      });
    } else if (
      !wasTerminal &&
      fresh.some((event) => event.body.type.startsWith('tool.'))
    ) {
      void this.refreshContext(sessionId);
    }
    this.advanceCursor(identity.runId, batch.page.nextAfterSeq);
    try {
      await this.port.acknowledgeRunPage({
        sessionId: identity.sessionId,
        projectId: identity.projectId,
        runId: identity.runId,
        revision: identity.revision,
        afterSeq: batch.page.nextAfterSeq,
      });
    } catch {
      // The page is already applied locally; a failed ACK must not surface as
      // an unhandled rejection or discard the streamed state.
    } finally {
      // A terminal page can still have older events queued (hasMore); keep the
      // subscription until the tail has been acknowledged.
      if (terminal && !batch.page.hasMore)
        this.releaseSubscription(sessionId, identity.runId);
    }
  }

  /** Captures the durable task/result summary while wire events are fresh. */
  private captureRunMeta(runId: string, events: RunEvent[]): void {
    const meta = this.runMeta.get(runId);
    if (meta === undefined) return;
    for (const event of events) {
      const body = event.body;
      switch (body.type) {
        case 'run.accepted':
        case 'run.started':
          if (meta.startedAt.length === 0) meta.startedAt = event.at;
          break;
        case 'text.delta': {
          if (meta.resultText.length >= MAX_SESSION_RUN_RESULT) {
            meta.truncated = true;
            break;
          }
          const remaining = MAX_SESSION_RUN_RESULT - meta.resultText.length;
          const text = body.text.slice(0, remaining);
          if (text.length < body.text.length) meta.truncated = true;
          meta.resultText += text;
          break;
        }
        case 'run.stop_requested':
          meta.stopRequestedAt ??= event.at;
          break;
        case 'run.completed':
          meta.status = 'completed';
          meta.endedAt = event.at;
          break;
        case 'run.stopped':
          meta.status = 'stopped';
          meta.endedAt = event.at;
          break;
        case 'run.failed':
          meta.status = 'failed';
          meta.failureCode = body.code;
          meta.endedAt = event.at;
          break;
        default:
          break;
      }
    }
  }

  private recordTerminal(sessionId: string, runId: string): void {
    const meta = this.runMeta.get(runId);
    if (meta === undefined || meta.recorded || meta.status === null) return;
    meta.recorded = true;
    const record: SessionRunRecord = {
      runId,
      task: meta.task,
      status: meta.status,
      failureCode: meta.failureCode,
      startedAt: meta.startedAt || new Date().toISOString(),
      endedAt: meta.endedAt ?? new Date().toISOString(),
      stopRequestedAt: meta.stopRequestedAt,
      resultText: meta.resultText,
      truncated: meta.truncated,
    };
    this.terminalRecorders.get(sessionId)?.(record);
    this.runMeta.delete(runId);
  }

  /**
   * Persists a bounded summary of the terminal run with the session, so the
   * panels can still name the right Session/Run after a restart. Only a
   * main-confirmed context becomes a summary: a failed or missing query leaves
   * the previous summary untouched instead of inventing one.
   */
  private captureSnapshot(sessionId: string): void {
    const record = this.snapshotRecorders.get(sessionId);
    if (record === undefined) return;
    const state = this.get(sessionId);
    if (
      state.runId === null ||
      state.projectId === null ||
      state.revision === null ||
      state.status === null ||
      state.context === null ||
      state.contextState !== 'ready'
    )
      return;
    const status = state.status;
    if (status !== 'completed' && status !== 'failed' && status !== 'stopped')
      return;
    const context = state.context;
    record({
      identity: {
        sessionId,
        projectId: state.projectId,
        runId: state.runId,
        revision: state.revision,
      },
      status,
      tools: state.authorization?.tools ?? [],
      materials: context.materials,
      calls: context.calls,
      ...(context.edit ? { edit: context.edit } : {}),
      recordedAt: new Date().toISOString(),
    });
  }

  /**
   * Track what main actually delivered, not its newest seq: a partly filled
   * page (hasMore) must leave the cursor at `nextAfterSeq`, otherwise the
   * follow-up page is filtered out as already seen.
   */
  private advanceCursor(runId: string, nextAfterSeq: number): void {
    const current = this.lastSeqByRun.get(runId) ?? 0;
    this.lastSeqByRun.set(runId, Math.max(current, nextAfterSeq));
  }

  private applyEvents(sessionId: string, events: RunEvent[]): void {
    if (events.length === 0) return;
    this.update(sessionId, (state) => {
      const existing = new Set(state.events.map((event) => event.seq));
      const incoming = events.filter((event) => !existing.has(event.seq));
      // The display cap drops the oldest events; say so instead of silently
      // serving a short list as if it were complete.
      const overflow =
        state.events.length + incoming.length > MAX_DISPLAY_EVENTS;
      const merged = [...state.events, ...incoming]
        .sort((a, b) => a.seq - b.seq)
        .slice(-MAX_DISPLAY_EVENTS);
      const failure = events.find((event) => event.body.type === 'run.failed');
      return {
        events: merged,
        omittedHistory: state.omittedHistory || overflow,
        failureCode:
          failure?.body.type === 'run.failed'
            ? failure.body.code
            : state.failureCode,
      };
    });
  }

  async materials(projectId: string): Promise<EgressCandidate[]> {
    const reply = await this.port.listRunMaterials({ projectId });
    return reply.ok ? reply.materials : [];
  }

  /** Read-only current observation for a run's recorded file result. */
  resultReview(identity: RunIdentity): Promise<ResultReviewReply> {
    return this.port.getRunResultReview(identity);
  }

  /** Reveals the recorded result in the OS file manager; never opens it. */
  revealResult(identity: RunIdentity): Promise<ResultRevealReply> {
    return this.port.revealRunResult(identity);
  }

  /**
   * Fetches main's context projection for the current run, if one is bound.
   * Refreshes are serialized per session so two overlapping tool-result batches
   * cannot drop the later read; every caller's promise resolves after its own
   * fetch, which keeps the terminal snapshot from capturing an older context.
   */
  refreshContext(sessionId: string): Promise<void> {
    const prior = this.contextChains.get(sessionId) ?? Promise.resolve();
    const next = prior
      .catch(() => undefined)
      .then(() => this.doRefreshContext(sessionId));
    this.contextChains.set(sessionId, next);
    return next.finally(() => {
      if (this.contextChains.get(sessionId) === next)
        this.contextChains.delete(sessionId);
    });
  }

  private async doRefreshContext(sessionId: string): Promise<void> {
    const state = this.get(sessionId);
    const runId = state.runId;
    const revision = state.revision;
    const projectId = state.projectId;
    if (runId === null || revision === null || projectId === null) return;
    // Keep the last successful projection visible while refreshing; only the
    // very first read shows the loading copy.
    if (state.contextState !== 'ready')
      this.update(sessionId, { contextState: 'loading' });
    try {
      const reply = await this.port.getRunContext({
        sessionId,
        projectId,
        runId,
        revision,
      });
      const current = this.get(sessionId);
      if (current.runId !== runId) return;
      if (reply.ok) {
        this.update(sessionId, {
          context: reply.context,
          contextState: 'ready',
          contextError: false,
        });
      } else {
        this.update(sessionId, {
          context: null,
          contextState: 'unavailable',
          contextError: false,
        });
      }
    } catch {
      const current = this.get(sessionId);
      if (current.runId !== runId) return;
      this.update(sessionId, {
        context: null,
        contextState: 'unavailable',
        contextError: true,
      });
    }
  }

  async launch(input: {
    sessionId: string;
    projectId: string;
    revision: number;
    task: string;
    materials: string[];
    editMode?: 'read_only' | 'workspace_write';
    summaryText?: string;
    onTerminal?: (record: SessionRunRecord) => void;
    onSnapshot?: (snapshot: RunSnapshot) => void;
    onStarted?: (revision: number) => void;
  }): Promise<void> {
    this.ensureBatchListener();
    if (this.boundSessions.has(input.sessionId)) return;
    const active = this.get(input.sessionId);
    if (active.phase === 'active' || active.phase === 'stopping') return;
    this.boundSessions.add(input.sessionId);
    let startedRunId: string | null = null;
    try {
      this.update(input.sessionId, {
        phase: 'authorizing',
        rejectionCode: null,
        failureCode: null,
        summaryText: input.summaryText ?? null,
        omittedHistory: false,
        ignoredEvents: 0,
        ignoredPages: 0,
      });
      const authorization = await this.port.authorizeRun({
        sessionId: input.sessionId,
        projectId: input.projectId,
        expectedRevision: input.revision,
        task: input.task,
        materials: input.materials,
        ...(input.editMode ? { editMode: input.editMode } : {}),
      });
      if (!authorization.ok) {
        this.update(input.sessionId, {
          phase: 'error',
          rejectionCode: authorization.code,
        });
        return;
      }
      const requestId = `req:${crypto.randomUUID()}`;
      const started = await this.port.startRun({
        sessionId: input.sessionId,
        projectId: input.projectId,
        expectedRevision: input.revision,
        requestId,
        grantId: authorization.summary.grantId,
      });
      if (!started.ok) {
        // A rejected start creates no run: keep the previous run's identity,
        // context and summary; only the rejection is new.
        this.update(input.sessionId, {
          phase: 'error',
          rejectionCode: started.code,
        });
        return;
      }
      startedRunId = started.runId;
      this.lastSeqByRun.delete(started.runId);
      input.onStarted?.(input.revision);
      this.runMeta.set(started.runId, {
        task: input.task,
        startedAt: '',
        stopRequestedAt: null,
        endedAt: null,
        status: null,
        failureCode: null,
        resultText: '',
        truncated: false,
        recorded: false,
      });
      if (input.onTerminal !== undefined) {
        this.terminalRecorders.set(input.sessionId, input.onTerminal);
      } else {
        this.terminalRecorders.delete(input.sessionId);
      }
      if (input.onSnapshot !== undefined) {
        this.snapshotRecorders.set(input.sessionId, input.onSnapshot);
      } else {
        this.snapshotRecorders.delete(input.sessionId);
      }
      this.update(input.sessionId, {
        phase: 'active',
        projectId: input.projectId,
        runId: started.runId,
        revision: input.revision,
        status: 'starting',
        events: [],
        failureCode: null,
        authorization: authorization.summary,
        context: null,
        contextState: 'loading',
        contextError: false,
      });
      const subscribed = await this.port.subscribeRun({
        sessionId: input.sessionId,
        projectId: input.projectId,
        runId: started.runId,
        revision: input.revision,
        afterSeq: 0,
      });
      if (subscribed) {
        this.subscriptions.set(input.sessionId, {
          projectId: input.projectId,
          runId: started.runId,
          revision: input.revision,
        });
      }
      const page = await this.port.getRun({
        sessionId: input.sessionId,
        projectId: input.projectId,
        runId: started.runId,
        revision: input.revision,
        afterSeq: 0,
      });
      if (page !== null) {
        // The first page travels the same identity gate as a pushed batch, so
        // a forged page cannot seed another session's panels.
        const accepted = this.acceptPage({
          sessionId: input.sessionId,
          projectId: input.projectId,
          runId: started.runId,
          revision: input.revision,
          page,
        });
        if (accepted !== null) {
          this.captureRunMeta(started.runId, accepted);
          this.applyEvents(input.sessionId, accepted);
          this.advanceCursor(started.runId, page.nextAfterSeq);
          const pageTerminal = isTerminalStatus(page.status);
          // A live batch may already have delivered the terminal state while
          // this first page was in flight; an older page must not regress it.
          if (!isTerminalStatus(this.get(input.sessionId).status)) {
            this.update(input.sessionId, { status: page.status });
          }
          if (pageTerminal) {
            // A stop receipt may already have shown a terminal state; the
            // first page still records the durable terminal summary.
            this.update(input.sessionId, { phase: 'terminal' });
            this.recordTerminal(input.sessionId, started.runId);
            if (!page.hasMore)
              this.releaseSubscription(input.sessionId, started.runId);
          }
        }
      }
      // One final read after all queued refreshes; captureSnapshot is a no-op
      // for a run that is still live and for a context that is not ready.
      await this.refreshContext(input.sessionId);
      this.captureSnapshot(input.sessionId);
    } catch {
      // A rejected IPC call must not leave the view latched on authorizing or
      // active, which would disable the composer and start button forever.
      if (startedRunId !== null) {
        const current = this.get(input.sessionId);
        this.releaseSubscription(input.sessionId, startedRunId);
        if (
          current.runId === startedRunId &&
          isTerminalStatus(current.status)
        ) {
          return;
        }
        this.runMeta.delete(startedRunId);
        this.lastSeqByRun.delete(startedRunId);
        this.update(input.sessionId, {
          phase: 'error',
          rejectionCode: IPC_FAILURE_CODE,
          runId: null,
          projectId: null,
          revision: null,
          status: null,
          authorization: null,
          context: null,
          contextState: 'idle',
          contextError: false,
          events: [],
          failureCode: null,
        });
        return;
      }
      this.update(input.sessionId, {
        phase: 'error',
        rejectionCode: IPC_FAILURE_CODE,
      });
    } finally {
      this.boundSessions.delete(input.sessionId);
    }
  }

  async stop(input: {
    sessionId: string;
    projectId: string;
    revision: number;
  }): Promise<void> {
    const state = this.get(input.sessionId);
    if (state.runId === null) return;
    if (state.phase !== 'active') return;
    const targetRunId = state.runId;
    const priorPhase = state.phase;
    const isStale = (): boolean => {
      const current = this.get(input.sessionId);
      return (
        current.runId !== targetRunId ||
        current.phase !== 'stopping' ||
        isTerminalStatus(current.status)
      );
    };
    this.update(input.sessionId, { phase: 'stopping', rejectionCode: null });
    try {
      const reply = await this.port.stopRun({
        sessionId: input.sessionId,
        projectId: state.projectId ?? input.projectId,
        runId: targetRunId,
        revision: state.revision ?? input.revision,
        requestId: `stop:${targetRunId}`,
      });
      if (isStale()) return;
      if (reply.ok) {
        // Terminal status arrives via the event stream; stopping is local
        // truth only until main confirms convergence.
        if (isTerminalStatus(reply.status)) {
          this.update(input.sessionId, {
            phase: 'terminal',
            status: reply.status,
          });
        } else {
          this.update(input.sessionId, { status: reply.status });
        }
      } else {
        // Main rejected the stop, so the run is still live: leaving the view on
        // 'stopping' would latch the stop button disabled forever.
        this.update(input.sessionId, {
          phase: priorPhase,
          rejectionCode: reply.code,
        });
      }
    } catch {
      if (isStale()) return;
      this.update(input.sessionId, {
        phase: priorPhase,
        rejectionCode: IPC_FAILURE_CODE,
      });
    }
  }
}

function isTerminalStatus(status: RunStatus | null): boolean {
  return status === 'completed' || status === 'failed' || status === 'stopped';
}

export function visibleStatus(state: RunViewState): string | null {
  switch (state.status) {
    case 'starting':
    case 'running':
      // The stop button's local feedback stays until main confirms the
      // terminal state; the run layer's status is the authority afterwards.
      return state.phase === 'stopping' ? '正在停止' : '运行中';
    case 'stopping':
      return '正在停止';
    case 'stopped':
      return '已停止';
    case 'completed':
      return '已完成';
    case 'failed':
      return state.failureCode ? failureText(state.failureCode) : '失败';
    case 'unknown':
      return '状态未确认';
    default:
      return state.phase === 'stopping' ? '正在停止' : null;
  }
}
