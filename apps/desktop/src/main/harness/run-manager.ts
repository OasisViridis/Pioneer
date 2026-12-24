import { createHash, randomBytes } from 'node:crypto';
import { isAbsolute, relative, resolve } from 'node:path';

import {
  RUN_LIMITS,
  type RunEvent,
  type RunEventBody,
  type RunFailureCode,
  type RunIdentity,
  type RunStartRequest,
  type RunStatus,
} from '../../shared/contracts/pioneer-run';
import type { RunEventBatch, RunPage } from '../../shared/contracts/run-ipc';
import type {
  HarnessToolRequest,
  EditMode,
  RunEdit,
} from '../../shared/contracts/agent-edit';
import { executeAgentEdit } from './agent-edit';
import type { WriteExecutionDependencies } from '../write-execution';
import type { EgressMaterial } from '../../shared/contracts/egress';
import type {
  RunContext,
  RunContextCall,
  RunContextMaterial,
  RunMaterialReason,
} from '../../shared/contracts/run-context';
import { isSensitiveEntryName } from './read-only-tool-policy';
import { normalizeRootPath } from '../catalog/path-policy';
import { buildEgressManifest } from './egress-materials';
import type { RunJournal } from './run-journal';
import type {
  AdapterMessage,
  AdapterOutcome,
  HarnessAdapterFactory,
  HarnessEmit,
  HarnessHandle,
} from './adapter-seam';
import { executeReadOnlyTool, type ToolOutcome } from './read-only-tools';

/**
 * Main-owned run host for the P2 read-only harness. Implements the run
 * contract v1 (revised §3/§4 stop semantics): serial admission, single-use
 * grants, capacity limits, bounded event buffers with acknowledged push
 * batches, and stopping → stopped/failed only. `unknown` exists exclusively
 * as the host_restarted tombstone restored from the journal.
 */

export type AdmissionCode =
  | 'INVALID_REQUEST'
  | 'BINDING_MISMATCH'
  | 'STALE_REVISION'
  | 'REQUEST_CONFLICT'
  | 'AUTHORIZATION_REQUIRED'
  | 'RUN_ACTIVE'
  | 'CAPACITY_EXCEEDED'
  | 'JOURNAL_UNAVAILABLE'
  | 'START_FAILED';

export interface RunAuthorizationRequest {
  sessionId: string;
  projectId: string;
  revision: number;
  task: string;
  materials: readonly string[];
  editMode?: EditMode;
  webContentsId: number;
  windowEpoch: number;
}

export interface RunAuthorization {
  grantId: string;
  taskDigest: string;
  projectName: string;
  tools: readonly (
    'read_file' | 'list_directory' | 'search_in_files' | 'edit_file'
  )[];
  adapter: 'controlled' | 'pi';
  model: string | null;
  expiresAt: string;
  materials: EgressMaterial[];
}

export interface ProjectBinding {
  root: string;
  projectName: string;
}

/** RUN_LIMITS with widened numeric fields so tests can override timers. */
export type RunLimits = { readonly [K in keyof typeof RUN_LIMITS]: number };

/** Run identity plus the window binding that owns the run. */
type RunOwner = RunIdentity & {
  webContentsId: number;
  windowEpoch: number;
};

export interface WindowBindingPort {
  epochFor(webContentsId: number): number | null;
}

export interface RunSenderPort {
  send(webContentsId: number, batch: RunEventBatch): void;
}

interface GrantRecord {
  grantId: string;
  sessionId: string;
  projectId: string;
  revision: number;
  taskDigest: string;
  task: string;
  materials: EgressMaterial[];
  webContentsId: number;
  windowEpoch: number;
  createdAt: number;
  expiresAt: number;
  consumed: boolean;
  editMode: EditMode;
  revoked: boolean;
}

interface Subscriber {
  webContentsId: number;
  windowEpoch: number;
  afterSeq: number;
  ackedSeq: number;
  /** Highest seq this subscriber has actually been sent. */
  deliveredSeq: number;
  awaitingBatch: boolean;
  lastActivityAt: number;
}

interface TrackedMaterial {
  path: string;
  bytes: number;
  sha256: string;
  state: 'approved' | 'read' | 'scanned' | 'changed' | 'missing';
  reason: RunMaterialReason | null;
  readAt: string | null;
}

interface ActiveRun {
  identity: RunIdentity;
  status: RunStatus;
  adapterKind: 'controlled' | 'pi';
  webContentsId: number;
  windowEpoch: number;
  taskDigest: string;
  /** Explicit egress manifest bound to this run's grant. */
  materials: EgressMaterial[];
  /** Main-side read/changed state for the context panel (Issue #17). */
  trackedMaterials: Map<string, TrackedMaterial>;
  /** Bounded tool-call log; the event wire never carries raw arguments. */
  calls: RunContextCall[];
  edit?: RunEdit;
  requestId: string;
  requestPayload: string;
  events: RunEvent[];
  eventBytes: number;
  outputBytes: number;
  toolCalls: number;
  /** Serializes tool execution so at most one call is in flight (contract §5). */
  toolChain: Promise<void>;
  /** callIds published without their matching tool.result yet. */
  pendingToolCalls: Set<string>;
  terminalEmitted: boolean;
  preStartMessages: AdapterMessage[];
  grant: GrantRecord;
  abort: AbortController;
  handle: HarnessHandle | null;
  startedAt: number;
  stopRequestedAt: number | null;
  /** Wall-clock stop stamp for the journal; monotonic timing stays in stopRequestedAt. */
  stopRequestedWallAt: string | null;
  /** Adapter reported a transport disconnect; the forced end uses its fixed code. */
  disconnected: boolean;
  stopReason:
    | 'user'
    | 'window_closed'
    | 'deadline'
    | 'authorization_revoked'
    | 'host_failure'
    | null;
  pendingFailure: RunFailureCode | null;
  subscribers: Map<number, Subscriber>;
  /** Resolves once the accept record is durable (or definitively failed). */
  admission: Promise<boolean> | null;
  /** True while the durable accept record write is still in flight. */
  admissionPending: boolean;
  /** Terminal delivery waits for the durable terminal record (contract §4). */
  publishHeld: boolean;
  disposed: boolean;
  deadlineTimer: NodeJS.Timeout | null;
  grantTimer: NodeJS.Timeout | null;
  stopTimer: NodeJS.Timeout | null;
  terminalAt: number | null;
  flushTimer: NodeJS.Timeout | null;
}

interface TombstonedRun {
  identity: RunIdentity;
  taskDigest: string;
  markedAt: string;
}

export interface RunManagerDependencies {
  journal: RunJournal;
  adapterFactory: HarnessAdapterFactory;
  adapterKind: 'controlled' | 'pi';
  adapterAvailable: boolean;
  modelName: string | null;
  resolveProject(projectId: string): Promise<ProjectBinding | null>;
  windowBindings: WindowBindingPort;
  sender: RunSenderPort;
  limits?: RunLimits;
  now?: () => number;
  randomId?: (prefix: string) => string;
  /** Test seam for the tool executor; defaults to the real read-only executor. */
  executeTool?: typeof executeReadOnlyTool;
  editDependencies?: WriteExecutionDependencies;
}

const encoder = new TextEncoder();
const bytesOf = (value: string): number => encoder.encode(value).byteLength;

/** Cap for unspent authorization grants; expired/consumed entries prune first. */
const MAX_PENDING_GRANTS = 64;
/** Cap for per-session revision watermarks; active-run sessions are retained. */
const MAX_SESSION_REVISIONS = 1024;

function defaultRandomId(prefix: string): string {
  return `${prefix}:${randomBytes(16).toString('hex')}`;
}

function taskDigestOf(task: string): string {
  return createHash('sha256').update(task, 'utf-8').digest('hex');
}

/**
 * Fixed rejection codes that explain why an approved material is no longer
 * readable. Codes that describe an unapproved request create no material
 * record; the call log carries them instead.
 */
const MATERIAL_REASON_BY_TOOL_CODE: Record<string, RunMaterialReason> = {
  PATH_UNAVAILABLE: 'PATH_UNAVAILABLE',
  PATH_TYPE_NOT_ALLOWED: 'PATH_TYPE_NOT_ALLOWED',
  LINK_NOT_ALLOWED: 'LINK_NOT_ALLOWED',
  SENSITIVE_PATH: 'SENSITIVE_PATH',
  PATH_OUTSIDE_PROJECT: 'PATH_OUTSIDE_PROJECT',
  INVALID_PATH: 'INVALID_PATH',
};

function materialReasonOf(code: string): RunMaterialReason | null {
  return MATERIAL_REASON_BY_TOOL_CODE[code] ?? null;
}

/**
 * Echoes only a normalized project-relative tool target. Absolute paths,
 * traversal, empty segments and sensitive names resolve to null so the
 * renderer can show "目标不可显示" instead of a raw argument.
 */
export function normalizedToolTarget(
  projectRoot: string,
  request: HarnessToolRequest,
): string | null {
  const normalized = request.arguments.path.replaceAll('\\', '/');
  if (normalized.length === 0 || normalized.length > 1024) return null;
  const absolute = resolve(normalizeRootPath(projectRoot), normalized);
  const relativePath = relative(normalizeRootPath(projectRoot), absolute)
    .split('\\')
    .join('/');
  if (
    relativePath.length === 0 ||
    relativePath.startsWith('../') ||
    relativePath === '..' ||
    isAbsolute(relativePath) ||
    relativePath.startsWith('/')
  )
    return null;
  if (relativePath.split('/').some((segment) => isSensitiveEntryName(segment)))
    return null;
  return relativePath;
}

export class RunManager {
  private readonly grants = new Map<string, GrantRecord>();
  private readonly runs = new Map<string, ActiveRun>();
  private readonly runsBySession = new Map<string, Set<string>>();
  private readonly runsByWindow = new Map<string, Set<string>>();
  private readonly requestIndex = new Map<string, string>();
  private readonly tombstones = new Map<string, TombstonedRun>();
  private readonly sessionLastRevision = new Map<string, number>();
  private readonly limits: RunLimits;
  private readonly now: () => number;

  constructor(private readonly dependencies: RunManagerDependencies) {
    this.limits = dependencies.limits ?? RUN_LIMITS;
    // Contract §5 fixes single-tool concurrency at 1; the executor is a serial
    // chain, so refuse an override instead of silently ignoring it.
    if (this.limits.toolConcurrency !== 1)
      throw new Error('toolConcurrency budget is fixed at 1 (contract §5).');
    const injectedNow = dependencies.now;
    this.now = injectedNow ?? ((): number => Date.now());
  }

  /** Marks journal-restored accepted runs without a committed terminal. */
  restoreTombstone(input: {
    runId: string;
    sessionId: string;
    projectId: string;
    revision: number;
    taskDigest: string;
  }): void {
    this.tombstones.set(input.runId, {
      identity: {
        sessionId: input.sessionId,
        projectId: input.projectId,
        runId: input.runId,
        revision: input.revision,
      },
      taskDigest: input.taskDigest,
      markedAt: new Date().toISOString(),
    });
  }

  private randomId(prefix: string): string {
    return this.dependencies.randomId?.(prefix) ?? defaultRandomId(prefix);
  }

  async authorize(
    request: RunAuthorizationRequest,
  ): Promise<
    | { ok: true; authorization: RunAuthorization }
    | { ok: false; code: AdmissionCode }
  > {
    if (!this.dependencies.journal.isAvailable())
      return { ok: false, code: 'JOURNAL_UNAVAILABLE' };
    if (!this.dependencies.adapterAvailable)
      return { ok: false, code: 'AUTHORIZATION_REQUIRED' };
    if (bytesOf(request.task) > this.limits.inputBytes)
      return { ok: false, code: 'INVALID_REQUEST' };
    const project = await this.dependencies.resolveProject(request.projectId);
    if (project === null) return { ok: false, code: 'INVALID_REQUEST' };
    const epoch = this.dependencies.windowBindings.epochFor(
      request.webContentsId,
    );
    if (epoch === null || epoch !== request.windowEpoch)
      return { ok: false, code: 'BINDING_MISMATCH' };
    const lastRevision = this.sessionRevisionOf(request.sessionId);
    if (request.revision < lastRevision)
      return { ok: false, code: 'STALE_REVISION' };

    let materials: EgressMaterial[];
    try {
      materials = await buildEgressManifest(project.root, request.materials);
    } catch {
      // Invalid, sensitive or oversized material lists never reach a grant.
      return { ok: false, code: 'INVALID_REQUEST' };
    }

    if (
      request.editMode === 'workspace_write' &&
      (materials.length !== 1 || !this.dependencies.editDependencies)
    )
      return { ok: false, code: 'INVALID_REQUEST' };
    const createdAt = this.now();
    this.pruneGrants(createdAt);
    if (this.grants.size >= MAX_PENDING_GRANTS)
      return { ok: false, code: 'CAPACITY_EXCEEDED' };
    const grantId = this.randomId('grant');
    const grant: GrantRecord = {
      grantId,
      sessionId: request.sessionId,
      projectId: request.projectId,
      revision: request.revision,
      taskDigest: taskDigestOf(request.task),
      task: request.task,
      materials,
      webContentsId: request.webContentsId,
      windowEpoch: request.windowEpoch,
      createdAt,
      expiresAt: createdAt + this.limits.grantMs,
      consumed: false,
      editMode: request.editMode ?? 'read_only',
      revoked: false,
    };
    this.grants.set(grantId, grant);
    this.rememberSessionRevision(
      request.sessionId,
      request.revision,
      createdAt,
    );
    return {
      ok: true,
      authorization: {
        grantId,
        taskDigest: grant.taskDigest,
        projectName: project.projectName,
        tools: [
          'read_file',
          'list_directory',
          'search_in_files',
          ...(grant.editMode === 'workspace_write'
            ? ['edit_file' as const]
            : []),
        ],
        adapter: this.dependencies.adapterKind,
        model: this.dependencies.modelName,
        expiresAt: new Date(grant.expiresAt).toISOString(),
        materials: grant.materials,
      },
    };
  }

  /**
   * Contract §1 replay rules: an identical requestId maps back to its run, a
   * different payload is a conflict, and an evicted run means a fresh
   * authorization is required. Never hands back a runId before its accept
   * record settled, so a failed journal write cannot leak a phantom run.
   */
  private async replay(
    requestId: string,
    payload: string,
  ): Promise<
    { ok: true; runId: string } | { ok: false; code: AdmissionCode } | null
  > {
    const previousRunId = this.requestIndex.get(requestId);
    if (previousRunId === undefined) return null;
    const run = this.runs.get(previousRunId);
    if (run === undefined) {
      // The run was evicted from memory; the consumed grant is the only honest
      // answer (contract §1: expired requests never replay).
      return { ok: false, code: 'AUTHORIZATION_REQUIRED' };
    }
    if (run.requestPayload !== payload) {
      return { ok: false, code: 'REQUEST_CONFLICT' };
    }
    if (run.admission !== null) {
      const accepted = await run.admission;
      if (!accepted) return { ok: false, code: 'JOURNAL_UNAVAILABLE' };
    }
    return { ok: true, runId: previousRunId };
  }

  async start(
    request: RunStartRequest,
    context: { webContentsId: number; windowEpoch: number },
  ): Promise<{ ok: true; runId: string } | { ok: false; code: AdmissionCode }> {
    const payload = JSON.stringify({
      sessionId: request.sessionId,
      projectId: request.projectId,
      expectedRevision: request.expectedRevision,
      requestId: request.requestId,
      grantId: request.grantId,
      webContentsId: context.webContentsId,
      windowEpoch: context.windowEpoch,
    });
    // Replay first: an already accepted requestId must still answer with its
    // run even after the journal turned unhealthy (contract §1).
    const replayed = await this.replay(request.requestId, payload);
    if (replayed !== null) return replayed;

    if (!this.dependencies.journal.isAvailable())
      return { ok: false, code: 'JOURNAL_UNAVAILABLE' };

    // The project lookup awaits main state, so it runs before the admission
    // section. Everything below must stay synchronous: with an await inside the
    // section two concurrent starts can both observe an idle session and an
    // unconsumed grant.
    const project = await this.dependencies.resolveProject(request.projectId);
    if (project === null) return { ok: false, code: 'INVALID_REQUEST' };

    // The reservation section below must not await: everything between the
    // grant check and the run registration stays synchronous. A duplicate
    // requestId yields to the winner here and then returns without reserving,
    // so the synchronous invariant only ever protects reserving paths.
    if (this.requestIndex.has(request.requestId)) {
      const replayed = await this.replay(request.requestId, payload);
      return replayed ?? { ok: false, code: 'AUTHORIZATION_REQUIRED' };
    }

    const grant = this.grants.get(request.grantId);
    if (
      grant === undefined ||
      grant.consumed ||
      grant.revoked ||
      grant.expiresAt <= this.now()
    )
      return { ok: false, code: 'AUTHORIZATION_REQUIRED' };
    if (
      grant.sessionId !== request.sessionId ||
      grant.projectId !== request.projectId ||
      grant.revision !== request.expectedRevision ||
      grant.webContentsId !== context.webContentsId ||
      grant.windowEpoch !== context.windowEpoch
    )
      return { ok: false, code: 'AUTHORIZATION_REQUIRED' };
    if (request.expectedRevision < this.sessionRevisionOf(request.sessionId))
      return { ok: false, code: 'STALE_REVISION' };
    const task = grant.task;

    if (
      this.activeRunCountForSession(request.sessionId) >=
      this.limits.activePerSession
    )
      return { ok: false, code: 'RUN_ACTIVE' };
    if (
      this.activeRunsForWindow(context.webContentsId).length >=
      this.limits.activePerWindow
    )
      return { ok: false, code: 'CAPACITY_EXCEEDED' };
    if (this.activeRunCount() >= this.limits.activePerHost)
      return { ok: false, code: 'CAPACITY_EXCEEDED' };

    const runId = this.randomId('run');

    const run: ActiveRun = {
      identity: {
        sessionId: request.sessionId,
        projectId: request.projectId,
        runId,
        revision: request.expectedRevision,
      },
      status: 'starting',
      adapterKind: this.dependencies.adapterKind,
      webContentsId: context.webContentsId,
      windowEpoch: context.windowEpoch,
      taskDigest: grant.taskDigest,
      materials: grant.materials,
      trackedMaterials: new Map(
        grant.materials.map((material) => [
          material.path,
          {
            path: material.path,
            bytes: material.bytes,
            sha256: material.sha256,
            state: 'approved' as const,
            reason: null,
            readAt: null,
          },
        ]),
      ),
      calls: [],
      requestId: request.requestId,
      requestPayload: payload,
      events: [],
      eventBytes: 0,
      outputBytes: 0,
      toolCalls: 0,
      toolChain: Promise.resolve(),
      pendingToolCalls: new Set<string>(),
      publishHeld: false,
      disposed: false,
      admission: null,
      admissionPending: true,
      terminalEmitted: false,
      preStartMessages: [],
      grant,
      abort: new AbortController(),
      handle: null,
      startedAt: this.now(),
      stopRequestedAt: null,
      stopRequestedWallAt: null,
      disconnected: false,
      stopReason: null,
      pendingFailure: null,
      subscribers: new Map(),
      deadlineTimer: null,
      grantTimer: null,
      stopTimer: null,
      terminalAt: null,
      flushTimer: null,
    };
    this.runs.set(runId, run);
    this.indexRun(run);
    this.scheduleGrantExpiry(run);
    grant.consumed = true;
    this.requestIndex.set(request.requestId, runId);
    // Bounded idempotency history: the payload map keeps the replay answer,
    // this map only needs to survive long enough to find it.
    while (this.requestIndex.size > 512) {
      const oldest = this.requestIndex.keys().next().value;
      if (oldest === undefined) break;
      this.requestIndex.delete(oldest);
    }
    // The admission promise exists before the first event is buffered: a
    // duplicate that finds this run always has a promise to wait on, even if
    // the accepted emit itself throws.
    let settleAdmission: (accepted: boolean) => void = () => undefined;
    run.admission = new Promise<boolean>((resolve) => {
      settleAdmission = resolve;
    });
    // The accepted event is buffered before any await so a stop racing the
    // journal write can never precede run.accepted in the sequence.
    this.emit(run, { type: 'run.accepted' }, 'host');

    let accepted = false;
    try {
      accepted = await this.dependencies.journal.appendAccept({
        kind: 'accept',
        runId,
        sessionId: request.sessionId,
        projectId: request.projectId,
        revision: request.expectedRevision,
        taskDigest: grant.taskDigest,
        adapter: run.adapterKind,
        windowEpoch: context.windowEpoch,
        rootRevision: 0,
        requestId: request.requestId,
        at: new Date().toISOString(),
      });
    } catch {
      accepted = false;
    } finally {
      run.admissionPending = false;
      settleAdmission(accepted);
    }
    if (!accepted) {
      if (run.grantTimer !== null) clearTimeout(run.grantTimer);
      if (run.stopTimer !== null) clearTimeout(run.stopTimer);
      this.unindexRun(run);
      this.runs.delete(runId);
      this.requestIndex.delete(request.requestId);
      return { ok: false, code: 'JOURNAL_UNAVAILABLE' };
    }
    if (run.grant.expiresAt <= this.now()) {
      run.grant.revoked = true;
      this.requestStop(run, 'authorization_revoked');
    }
    if (run.stopRequestedAt !== null) {
      // Stopped during preparation: the late-constructed handle must not start.
      if (run.pendingFailure !== null) {
        await this.terminateAndRelease(run, 'failed', run.pendingFailure);
      } else {
        await this.terminateAndRelease(run, 'stopped', null);
      }
      return { ok: true, runId };
    }

    let handle: HarnessHandle;
    try {
      handle = this.constructAdapter(run, project, task);
    } catch {
      await this.terminateAndRelease(run, 'failed', 'START_FAILED');
      return { ok: true, runId };
    }
    run.handle = handle;

    run.deadlineTimer = setTimeout(() => {
      this.requestStop(run, 'deadline');
    }, this.limits.runMs);

    void this.driveRun(run, handle).catch(() => undefined);
    return { ok: true, runId };
  }

  private constructAdapter(
    run: ActiveRun,
    project: ProjectBinding,
    task: string,
  ): HarnessHandle {
    const emit: HarnessEmit = (message: AdapterMessage) => {
      this.acceptAdapterMessage(run, message);
    };
    const tools = {
      execute: async (request: HarnessToolRequest): Promise<ToolOutcome> => {
        return this.executeTool(run, project, request);
      },
    };
    const context = {
      identity: run.identity,
      task,
      abort: run.abort.signal,
      tools,
      ...(run.grant.editMode === 'workspace_write'
        ? { editTarget: run.materials[0]?.path }
        : {}),
    };
    return this.dependencies.adapterFactory(context, emit);
  }

  private async driveRun(run: ActiveRun, handle: HarnessHandle): Promise<void> {
    let startRun: Promise<AdapterOutcome>;
    try {
      startRun = handle.start();
    } catch {
      // Synchronous start failure never produces run.started.
      await this.terminateAndRelease(run, 'failed', 'START_FAILED');
      return;
    }
    run.status = 'running';
    this.emit(run, { type: 'run.started' }, 'host');
    // Adapter emissions that raced ahead of run.started are buffered, not lost.
    for (const message of run.preStartMessages.splice(0)) {
      this.acceptAdapterMessage(run, message);
    }

    let outcome: AdapterOutcome;
    try {
      outcome = await startRun;
    } catch {
      outcome =
        run.stopRequestedAt !== null || run.abort.signal.aborted
          ? { status: 'aborted' }
          : { status: 'failure', code: 'MODEL_FAILED' };
    }
    let quiet = false;
    try {
      await handle.quiescent;
      quiet = true;
    } catch {
      quiet = false;
    }
    if (this.isTerminal(run)) return;
    if (!quiet) {
      // Quiescence was never positively confirmed; the stop-grace timer owns
      // the force end. Nothing else may invent a terminal state here.
      if (run.stopRequestedAt === null) this.requestStop(run, 'host_failure');
      return;
    }
    if (run.pendingFailure !== null) {
      await this.terminateAndRelease(run, 'failed', run.pendingFailure);
      return;
    }
    if (run.stopRequestedAt !== null) {
      if (outcome.status === 'failure') {
        await this.terminateAndRelease(run, 'failed', outcome.code);
      } else {
        await this.terminateAndRelease(run, 'stopped', null);
      }
      return;
    }
    if (outcome.status === 'failure') {
      await this.terminateAndRelease(run, 'failed', outcome.code);
      return;
    }
    await this.terminateAndRelease(run, 'completed', null, {
      inputTokens:
        outcome.status === 'success' ? outcome.usage.inputTokens : null,
      outputTokens:
        outcome.status === 'success' ? outcome.usage.outputTokens : null,
    });
  }

  /** Terminal path: publish the outcome, then release the adapter. */
  private async terminateAndRelease(
    run: ActiveRun,
    status: 'completed' | 'failed' | 'stopped',
    code: RunFailureCode | null,
    usage?: { inputTokens: number | null; outputTokens: number | null },
  ): Promise<void> {
    try {
      await this.terminate(run, status, code, usage);
    } finally {
      // Release even when the terminal bookkeeping threw: a stuck adapter must
      // not outlive the run it belongs to.
      await this.disposeAdapter(run);
    }
  }

  private admissionOpen(run: ActiveRun): boolean {
    return (
      run.stopRequestedAt === null &&
      !run.grant.revoked &&
      run.grant.expiresAt > this.now()
    );
  }

  private scheduleGrantExpiry(run: ActiveRun): void {
    const remaining = Math.max(0, run.grant.expiresAt - this.now());
    run.grantTimer = setTimeout(() => {
      run.grantTimer = null;
      run.grant.revoked = true;
      this.requestStop(run, 'authorization_revoked');
    }, remaining);
  }

  private acceptAdapterMessage(run: ActiveRun, message: AdapterMessage): void {
    if (this.isTerminal(run)) return;
    if (run.status === 'starting') {
      if (message.type === 'disconnect' || this.admissionOpen(run)) {
        run.preStartMessages.push(message);
      }
      return;
    }
    if (message.type === 'disconnect') {
      // The adapter lost its channel. Contract §4 sends this through the
      // normal stop path; the grace expiry is what turns it into the fixed
      // ADAPTER_DISCONNECTED failure instead of STOP_TIMEOUT.
      if (run.stopRequestedAt !== null) return;
      run.disconnected = true;
      this.requestStop(run, 'host_failure');
      return;
    }
    if (!this.admissionOpen(run)) return;
    switch (message.type) {
      case 'text.delta': {
        if (bytesOf(message.text) > this.limits.textChunkBytes) {
          this.failWith(run, 'OUTPUT_LIMIT');
          return;
        }
        if (run.outputBytes + bytesOf(message.text) > this.limits.outputBytes) {
          this.failWith(run, 'OUTPUT_LIMIT');
          return;
        }
        run.outputBytes += bytesOf(message.text);
        this.emit(run, { type: 'text.delta', text: message.text }, 'model');
        return;
      }
      case 'tool.unknown': {
        // Contract §5 counts rejections against the same per-run budget; this
        // is the one rejection path no executor sits in front of.
        if (run.toolCalls >= this.limits.toolCalls) {
          this.failWith(run, 'TOOL_FAILED');
          return;
        }
        run.toolCalls += 1;
        const callId = `call:${String(run.toolCalls)}`;
        run.calls.push({
          callId,
          tool: null,
          target: null,
          state: 'rejected',
          code: 'TOOL_NOT_ALLOWED',
          at: new Date().toISOString(),
        });
        this.emit(run, { type: 'tool.requested', callId, tool: null }, 'tool');
        this.emit(
          run,
          {
            type: 'tool.result',
            callId,
            result: { status: 'rejected', code: 'TOOL_NOT_ALLOWED' },
          },
          'tool',
        );
        return;
      }
      default:
        return;
    }
  }

  /** A material changed after authorization: the stale grant stops the run. */
  private revokeAuthorization(run: ActiveRun): void {
    if (run.stopRequestedAt !== null || this.isTerminal(run)) return;
    run.grant.revoked = true;
    this.requestStop(run, 'authorization_revoked');
  }

  private async executeTool(
    run: ActiveRun,
    project: ProjectBinding,
    request: HarnessToolRequest,
  ): Promise<ToolOutcome> {
    // Contract §5: at most one tool call in flight per run. The chain tail is
    // the mutex; it is bounded by the call budget enforced below.
    const previous = run.toolChain;
    let release: () => void = () => undefined;
    run.toolChain = new Promise<void>((resolve) => {
      release = resolve;
    });
    await previous;
    try {
      if (this.isTerminal(run) || run.stopRequestedAt !== null)
        return { status: 'cancelled', code: 'CANCELLED' };
      if (run.toolCalls >= this.limits.toolCalls) {
        // Contract §5: the budget counts rejected requests too, so the run
        // stops here instead of publishing a 33rd pair.
        this.failWith(run, 'TOOL_FAILED');
        return { status: 'rejected', code: 'BUDGET_EXCEEDED' };
      }
      run.toolCalls += 1;
      const callId = `call:${String(run.toolCalls)}`;
      const target = normalizedToolTarget(project.root, request);
      const call: RunContextCall = {
        callId,
        tool: request.tool,
        target,
        state: 'requested',
        code: null,
        at: new Date().toISOString(),
      };
      run.calls.push(call);
      this.emit(
        run,
        { type: 'tool.requested', callId, tool: request.tool },
        'tool',
      );
      run.pendingToolCalls.add(callId);
      try {
        const outcome =
          request.tool === 'edit_file'
            ? await this.editFile(run, project, request)
            : await (this.dependencies.executeTool ?? executeReadOnlyTool)(
                project.root,
                request,
                run.abort.signal,
                run.materials,
                {
                  // Main observes what the tool actually read or found changed; the
                  // event wire still carries no arguments.
                  onMaterial: (path, state) => {
                    // A tool that finishes after the run converged must not change the
                    // terminal facts a snapshot or the context query reports.
                    if (this.isTerminal(run)) return;
                    this.trackMaterial(run, path, state);
                  },
                },
              );
        // terminate() already published the cancelled pair for a run that
        // ended while this call was in flight. A stop request that landed
        // while the tool was running must not publish the late real body: the
        // cancelled pair is published here, before the adapter can finish.
        if (this.isTerminal(run))
          return { status: 'cancelled', code: 'CANCELLED' };
        if (this.hasStopRequest(run)) {
          call.state = 'cancelled';
          call.code = 'CANCELLED';
          this.emit(
            run,
            {
              type: 'tool.result',
              callId,
              result: { status: 'cancelled', code: 'CANCELLED' },
            },
            'tool',
          );
          return { status: 'cancelled', code: 'CANCELLED' };
        }
        if (outcome.status === 'succeeded') {
          const chunkBytes = bytesOf(outcome.text);
          if (
            chunkBytes > this.limits.textChunkBytes ||
            run.outputBytes + chunkBytes > this.limits.outputBytes
          ) {
            call.state = 'cancelled';
            call.code = 'CANCELLED';
            this.failWith(run, 'OUTPUT_LIMIT');
            this.emit(
              run,
              {
                type: 'tool.result',
                callId,
                result: { status: 'cancelled', code: 'CANCELLED' },
              },
              'tool',
            );
            return { status: 'cancelled', code: 'CANCELLED' };
          }
          run.outputBytes += chunkBytes;
        }
        call.state = outcome.status;
        call.code = outcome.status === 'succeeded' ? null : outcome.code;
        this.trackOutcome(run, request, target, outcome);
        this.emit(
          run,
          { type: 'tool.result', callId, result: outcome },
          'tool',
        );
        if (
          outcome.status === 'rejected' &&
          outcome.code === 'CONTENT_NOT_ALLOWED'
        )
          this.revokeAuthorization(run);
        return outcome;
      } finally {
        run.pendingToolCalls.delete(callId);
      }
    } finally {
      release();
    }
  }

  private async editFile(
    run: ActiveRun,
    project: ProjectBinding,
    request: Extract<HarnessToolRequest, { tool: 'edit_file' }>,
  ): Promise<ToolOutcome> {
    const material = run.materials[0];
    const dependencies = this.dependencies.editDependencies;
    if (
      run.grant.editMode !== 'workspace_write' ||
      !dependencies ||
      !material ||
      run.materials.length !== 1 ||
      run.edit?.state === 'pending' ||
      run.edit?.state === 'unverified' ||
      request.arguments.path !== material.path
    )
      return { status: 'rejected', code: 'TOOL_NOT_ALLOWED' };
    const observed = run.trackedMaterials.get(material.path);
    if (observed?.state !== 'read' && observed?.state !== 'scanned')
      return { status: 'rejected', code: 'MATERIAL_NOT_ALLOWED' };
    // The writer may finish after a forced timeout. Adopt its material version
    // only while this run is live; terminal context must remain immutable.
    const editedMaterial = { ...material };
    const previousEdit = run.edit;
    const outcome = await executeAgentEdit({
      request,
      identity: run.identity,
      webContentsId: run.webContentsId,
      windowEpoch: run.windowEpoch,
      projectRoot: project.root,
      material: editedMaterial,
      signal: run.abort.signal,
      dependencies,
      onReceipt: (receipt) => {
        if (this.isTerminal(run)) return;
        // Keep verified content visible while a later write is pending or
        // unverified. The receipt state still describes the latest attempt.
        if (previousEdit?.state === 'applied' && receipt.state !== 'applied') {
          run.edit = {
            ...previousEdit,
            state: receipt.state === 'not_applied' ? 'applied' : receipt.state,
            code: receipt.code,
          };
        } else {
          run.edit = {
            ...receipt,
            before: previousEdit?.before ?? receipt.before,
          };
        }
      },
    });
    if (this.isTerminal(run)) return { status: 'cancelled', code: 'CANCELLED' };
    if (outcome.status === 'succeeded') {
      material.bytes = editedMaterial.bytes;
      material.sha256 = editedMaterial.sha256;
      observed.bytes = material.bytes;
      observed.sha256 = material.sha256;
    } else if (outcome.status === 'failed') this.failWith(run, 'TOOL_FAILED');
    return outcome;
  }

  /** Records a material state observed by a real tool execution (Issue #17). */
  private trackMaterial(
    run: ActiveRun,
    path: string,
    state: 'read' | 'scanned' | 'changed' | 'unreadable',
    reason: RunMaterialReason | null = null,
  ): void {
    const record = run.trackedMaterials.get(path);
    if (record === undefined) return;
    if (record.state === 'changed') return;
    if (state === 'unreadable') {
      // The executor read the bytes but could not use them as text. Keep the
      // approved state and explain why nothing was analysed.
      if (record.state === 'approved')
        record.reason = reason ?? 'BINARY_CONTENT';
      return;
    }
    if (state === 'read' || state === 'scanned') {
      // A full read outranks a search scan; neither downgrades the other.
      if (record.state === 'read') return;
      if (record.state === 'scanned' && state === 'scanned') return;
      record.state = state;
      record.reason = null;
      record.readAt = new Date().toISOString();
      return;
    }
    // A later change must not erase a confirmed read or scan: keep the fact
    // and attach the reason so the panel can show both.
    if (record.state === 'read' || record.state === 'scanned') {
      record.reason = reason ?? 'CONTENT_NOT_ALLOWED';
      return;
    }
    record.state = 'changed';
    record.reason = reason ?? 'CONTENT_NOT_ALLOWED';
    record.readAt = null;
  }

  private trackOutcome(
    run: ActiveRun,
    request: HarnessToolRequest,
    target: string | null,
    outcome: ToolOutcome,
  ): void {
    if (outcome.status === 'succeeded') {
      // A successful read is already reported by the executor's observer,
      // which fires only after the bytes were read and hash-checked. Inferring
      // it here would also mark a replaced executor that never read anything.
      return;
    }
    if (outcome.status === 'failed') {
      // A later failure must not erase an earlier confirmed read: keep the
      // read fact and let the call log carry the failure.
      if (request.tool === 'read_file' && target !== null) {
        const record = run.trackedMaterials.get(target);
        if (
          record !== undefined &&
          record.state !== 'read' &&
          record.state !== 'scanned' &&
          record.state !== 'changed'
        ) {
          record.state = 'missing';
          record.reason = 'READ_FAILED';
        }
      }
      return;
    }
    if (outcome.status !== 'rejected' || target === null) return;
    if (run.trackedMaterials.get(target) === undefined) return;
    if (outcome.code === 'CONTENT_NOT_ALLOWED') {
      this.trackMaterial(run, target, 'changed', 'CONTENT_NOT_ALLOWED');
      return;
    }
    const reason = materialReasonOf(outcome.code);
    if (reason === null) return;
    const record = run.trackedMaterials.get(target);
    if (
      record === undefined ||
      record.state === 'read' ||
      record.state === 'scanned' ||
      record.state === 'changed'
    )
      return;
    record.state = 'missing';
    record.reason = reason;
  }

  /**
   * Read-only context projection for the workbench panels. Same ownership and
   * identity checks as getRun; tombstoned or evicted runs answer RUN_NOT_FOUND
   * so the panel can say the context is unavailable instead of inventing one.
   */
  getContext(input: {
    sessionId: string;
    projectId: string;
    runId: string;
    revision: number;
    webContentsId: number;
    windowEpoch: number;
  }): RunContext | null {
    const run = this.runs.get(input.runId);
    if (run === undefined) return null;
    if (!this.ownsRun(run, input)) return null;
    return {
      identity: run.identity,
      status: run.status,
      materials: [...run.trackedMaterials.values()].map(
        (material): RunContextMaterial => ({ ...material }),
      ),
      calls: structuredClone(run.calls),
      ...(run.edit ? { edit: { ...run.edit } } : {}),
    };
  }

  requestStop(
    run: ActiveRun,
    reason: NonNullable<ActiveRun['stopReason']>,
  ): boolean {
    if (this.isTerminal(run)) return false;
    if (run.stopRequestedAt !== null) return false;
    if (reason === 'deadline') run.pendingFailure ??= 'RUN_DEADLINE';
    if (reason === 'authorization_revoked')
      run.pendingFailure ??= 'AUTHORIZATION_REVOKED';
    run.stopRequestedAt = this.now();
    run.stopRequestedWallAt = new Date().toISOString();
    run.stopReason = reason;
    if (run.status !== 'starting') run.status = 'stopping';
    this.emit(run, { type: 'run.stop_requested', reason }, 'host');
    run.abort.abort();
    run.handle?.requestStop();
    if (run.deadlineTimer !== null) clearTimeout(run.deadlineTimer);
    if (run.grantTimer !== null) {
      clearTimeout(run.grantTimer);
      run.grantTimer = null;
    }
    // While the accept journal write is still in flight, start() owns the
    // terminal transition once admission settles; arming stopTimer early would
    // let forceEnd emit or journal a terminal record before accept completes.
    if (!run.admissionPending) {
      run.stopTimer = setTimeout(() => {
        void this.forceEnd(run).catch(() => undefined);
      }, this.limits.stopGraceMs);
    }
    return true;
  }

  /** Stop-grace expiry: the stopping path must converge to a fixed code. */
  private async forceEnd(run: ActiveRun): Promise<void> {
    if (run.admission !== null) {
      const accepted = await run.admission;
      if (!accepted) return;
    }
    if (this.isTerminal(run)) return;
    if (this.runs.get(run.identity.runId) !== run) return;
    const code =
      run.pendingFailure ??
      (run.disconnected ? 'ADAPTER_DISCONNECTED' : 'STOP_TIMEOUT');
    try {
      await this.terminate(run, 'failed', code);
    } finally {
      // Disposal may still be waiting for the tool that exhausted the grace
      // period. Let it drain without blocking shutdown.
      void this.disposeAdapter(run).catch(() => undefined);
    }
  }

  /**
   * First confirmed failure wins (contract §4): a later budget or protocol
   * overflow must not rewrite the reason the run is already stopping for, and
   * a stop the user requested stays `stopped` rather than being upgraded to a
   * failure after the fact.
   */
  private failWith(run: ActiveRun, code: RunFailureCode): void {
    if (run.stopRequestedAt !== null) return;
    run.pendingFailure ??= code;
    this.requestStop(run, 'host_failure');
  }

  private matchesIdentity(
    identity: RunIdentity,
    input: { sessionId: string; projectId: string; revision: number },
  ): boolean {
    return (
      identity.sessionId === input.sessionId &&
      identity.projectId === input.projectId &&
      identity.revision === input.revision
    );
  }

  private ownsRun(
    run: {
      webContentsId: number;
      windowEpoch: number;
      identity: RunIdentity;
    },
    input: RunOwner,
  ): boolean {
    return (
      run.webContentsId === input.webContentsId &&
      run.windowEpoch === input.windowEpoch &&
      this.matchesIdentity(run.identity, input)
    );
  }

  stop(input: {
    sessionId: string;
    projectId: string;
    runId: string;
    revision: number;
    webContentsId: number;
    windowEpoch: number;
  }):
    | { ok: true; status: RunStatus }
    | { ok: false; code: 'RUN_NOT_FOUND' | 'BINDING_MISMATCH' } {
    const run = this.runs.get(input.runId);
    if (run === undefined) {
      const tomb = this.tombstones.get(input.runId);
      if (tomb === undefined) return { ok: false, code: 'RUN_NOT_FOUND' };
      if (!this.matchesIdentity(tomb.identity, input))
        return { ok: false, code: 'BINDING_MISMATCH' };
      return { ok: true, status: 'unknown' };
    }
    if (!this.ownsRun(run, input))
      return { ok: false, code: 'BINDING_MISMATCH' };
    if (this.isTerminal(run)) return { ok: true, status: run.status };
    this.requestStop(run, 'user');
    return { ok: true, status: run.status };
  }

  /**
   * Read-only event snapshot for experiment capture export. Returns null when
   * the run is not retained in memory (evicted or tombstoned).
   */
  getRunEventsSnapshot(runId: string): RunEvent[] | null {
    const run = this.runs.get(runId);
    if (run === undefined) return null;
    return structuredClone(run.events);
  }

  getRun(input: {
    sessionId: string;
    projectId: string;
    runId: string;
    revision: number;
    afterSeq: number;
    webContentsId: number;
    windowEpoch: number;
  }): RunPage | null {
    const run = this.runs.get(input.runId);
    if (run === undefined) {
      const tomb = this.tombstones.get(input.runId);
      if (tomb === undefined) return null;
      if (!this.matchesIdentity(tomb.identity, input)) return null;
      return {
        identity: tomb.identity,
        status: 'unknown',
        lastSeq: 0,
        oldestSeq: 0,
        gap: false,
        events: [],
        nextAfterSeq: 0,
        hasMore: false,
      };
    }
    if (!this.ownsRun(run, input)) return null;
    return this.buildPage(run, input.afterSeq);
  }

  private buildPage(run: ActiveRun, afterSeq: number): RunPage {
    const lastSeq = run.events.at(-1)?.seq ?? 0;
    const oldestSeq = run.events[0]?.seq ?? lastSeq + 1;
    const gap = afterSeq < oldestSeq - 1 || afterSeq > lastSeq;
    const pending = run.events.filter((event) => event.seq > afterSeq);
    const page = pending.slice(0, this.limits.subscriberBatch);
    const nextAfterSeq = page.at(-1)?.seq ?? afterSeq;
    return {
      identity: run.identity,
      status: run.status,
      lastSeq,
      oldestSeq,
      gap,
      events: structuredClone(page),
      nextAfterSeq,
      hasMore: pending.length > page.length,
    };
  }

  subscribe(input: {
    sessionId: string;
    projectId: string;
    runId: string;
    revision: number;
    afterSeq: number;
    webContentsId: number;
    windowEpoch: number;
  }): boolean {
    const run = this.runs.get(input.runId);
    if (run === undefined) return false;
    if (!this.ownsRun(run, input)) return false;
    // A stale cursor past the newest seq must still receive future events
    // instead of waiting for a page that can never exist.
    const startSeq = Math.min(input.afterSeq, run.events.at(-1)?.seq ?? 0);
    run.subscribers.set(input.webContentsId, {
      webContentsId: input.webContentsId,
      windowEpoch: input.windowEpoch,
      afterSeq: startSeq,
      ackedSeq: startSeq,
      deliveredSeq: startSeq,
      awaitingBatch: false,
      lastActivityAt: this.now(),
    });
    this.flushSubscribers(run);
    return true;
  }

  acknowledge(input: {
    sessionId: string;
    projectId: string;
    runId: string;
    revision: number;
    webContentsId: number;
    windowEpoch: number;
    afterSeq: number;
  }): void {
    const run = this.runs.get(input.runId);
    if (run === undefined) return;
    if (!this.ownsRun(run, input)) return;
    const subscriber = run.subscribers.get(input.webContentsId);
    if (subscriber === undefined) return;
    subscriber.lastActivityAt = this.now();
    // Only an ACK for the batch that is actually outstanding may release the
    // next batch; a stale or duplicated ACK must not exceed one unacked batch.
    if (input.afterSeq >= subscriber.deliveredSeq) {
      subscriber.awaitingBatch = false;
    }
    // ACKs are a cursor, never a promise: clamp to the last seq actually sent
    // to this subscriber. Clamping to the newest published seq would let an
    // over-claiming ACK skip the pages still queued for delivery.
    subscriber.ackedSeq = Math.min(
      Math.max(subscriber.ackedSeq, input.afterSeq),
      subscriber.deliveredSeq,
    );
    this.flushSubscribers(run);
  }

  unsubscribe(input: {
    sessionId: string;
    projectId: string;
    runId: string;
    revision: number;
    webContentsId: number;
    windowEpoch: number;
  }): void {
    const run = this.runs.get(input.runId);
    if (run === undefined) return;
    if (!this.ownsRun(run, input)) return;
    run.subscribers.delete(input.webContentsId);
  }

  private flushSubscribers(run: ActiveRun): void {
    if (run.flushTimer !== null) return;
    run.flushTimer = setTimeout(() => {
      run.flushTimer = null;
      this.deliverBatches(run);
    }, 0);
  }

  private deliverBatches(run: ActiveRun): void {
    // Terminal events are held until the journal owns the terminal record, so
    // a durable-write failure cannot be reported as a converged run.
    if (run.publishHeld) return;
    const now = this.now();
    for (const subscriber of [...run.subscribers.values()]) {
      // The run keeps the epoch it started with. A rebuilt/navigated window
      // gets a new epoch for the same webContentsId; drop the old subscriber
      // instead of delivering the pre-rebuild run's batches to it.
      const currentEpoch = this.dependencies.windowBindings.epochFor(
        subscriber.webContentsId,
      );
      if (currentEpoch !== subscriber.windowEpoch) {
        run.subscribers.delete(subscriber.webContentsId);
        continue;
      }
      if (now - subscriber.lastActivityAt > this.limits.subscriberAckMs) {
        if (subscriber.awaitingBatch) {
          run.subscribers.delete(subscriber.webContentsId);
          continue;
        }
        subscriber.lastActivityAt = now;
      }
      if (subscriber.awaitingBatch) continue;
      const page = this.buildPage(run, subscriber.ackedSeq);
      if (page.events.length === 0) continue;
      subscriber.awaitingBatch = true;
      subscriber.deliveredSeq = page.nextAfterSeq;
      try {
        this.dependencies.sender.send(subscriber.webContentsId, { page });
      } catch {
        // A dead renderer must not break the delivery loop or the flush timer;
        // drop the subscriber and let the run continue for the others.
        run.subscribers.delete(subscriber.webContentsId);
      }
    }
  }

  private emit(
    run: ActiveRun,
    body: RunEventBody,
    source: 'host' | 'model' | 'tool',
  ): void {
    if (run.terminalEmitted) return;
    const seq = (run.events.at(-1)?.seq ?? 0) + 1;
    const event: RunEvent = {
      ...run.identity,
      version: 1,
      seq,
      at: new Date().toISOString(),
      source,
      adapter: run.adapterKind,
      body,
    };
    const size = bytesOf(JSON.stringify(event));
    if (size > this.limits.eventBytes) {
      // Contract §5: the wire-event ceiling converges to OUTPUT_LIMIT, the same
      // budget family as the 4 KiB chunk rule.
      this.failWith(run, 'OUTPUT_LIMIT');
      return;
    }
    run.events.push(event);
    run.eventBytes += size;
    while (
      run.events.length > this.limits.retainedEvents ||
      run.eventBytes > this.limits.retainedBytes
    ) {
      const removed = run.events.shift();
      if (removed) run.eventBytes -= bytesOf(JSON.stringify(removed));
    }
    this.flushSubscribers(run);
  }

  private async terminate(
    run: ActiveRun,
    status: 'completed' | 'failed' | 'stopped',
    code: RunFailureCode | null,
    usage?: { inputTokens: number | null; outputTokens: number | null },
  ): Promise<void> {
    if (this.isTerminal(run)) return;
    // Normal completion already awaits adapter quiescence, including tools.
    // Forced termination must stay bounded even if a write cannot settle. Its
    // effects are unknown, not rolled back; ignore any later receipt.
    if (run.edit?.state === 'pending') {
      run.abort.abort();
      run.edit = { ...run.edit, state: 'unverified', code: code ?? 'UNKNOWN' };
    }
    if (run.deadlineTimer !== null) clearTimeout(run.deadlineTimer);
    if (run.grantTimer !== null) {
      clearTimeout(run.grantTimer);
      run.grantTimer = null;
    }
    if (run.stopTimer !== null) clearTimeout(run.stopTimer);
    // Hold delivery until the terminal record is durable (contract §4): a
    // write failure must not look like a converged run to the renderer.
    run.publishHeld = true;
    // Contract §4: a stop can land while a tool is in flight. Every published
    // tool.requested gets exactly one result before the terminal event; the
    // late real result is dropped instead of rewriting history.
    for (const callId of run.pendingToolCalls) {
      const pending = run.calls.find((call) => call.callId === callId);
      if (pending?.state === 'requested') {
        pending.state = 'cancelled';
        pending.code = 'CANCELLED';
      }
      this.emit(
        run,
        {
          type: 'tool.result',
          callId,
          result: { status: 'cancelled', code: 'CANCELLED' },
        },
        'tool',
      );
    }
    run.pendingToolCalls.clear();
    run.status = status;
    run.terminalAt = this.now();
    if (status === 'completed') {
      this.emit(
        run,
        {
          type: 'run.completed',
          usage: usage ?? { inputTokens: null, outputTokens: null },
        },
        'host',
      );
    } else if (status === 'failed' && code !== null) {
      this.emit(run, { type: 'run.failed', code }, 'host');
    } else {
      this.emit(run, { type: 'run.stopped' }, 'host');
    }
    run.terminalEmitted = true;
    for (const subscriber of run.subscribers.values()) {
      subscriber.awaitingBatch = false;
    }
    // A throwing or failing append must never strand the hold or the release
    // bookkeeping: the renderer has to see a terminal state even when the
    // journal write itself failed, and the slot must still be released.
    // The boolean is deliberately ignored here (unlike the accept path): the
    // write failure already marked the journal unavailable, so the next run is
    // rejected with JOURNAL_UNAVAILABLE while this run keeps its real outcome.
    try {
      await this.dependencies.journal.appendTerminal({
        kind: 'terminal',
        runId: run.identity.runId,
        status,
        code,
        at: new Date().toISOString(),
        lastSeq: run.events.at(-1)?.seq ?? 0,
        stopRequestedAt: run.stopRequestedWallAt,
      });
    } catch {
      // Bookkeeping below still runs; the journal marks itself unhealthy.
    } finally {
      run.publishHeld = false;
      try {
        // deliverBatches already drops a subscriber whose send throws; this
        // layer only guarantees the slot release if delivery itself fails.
        this.deliverBatches(run);
      } finally {
        this.releaseSlot(run);
      }
    }
  }

  private releaseSlot(run: ActiveRun): void {
    // Terminal runs stay readable for the retention window, then are dropped.
    const retention = setTimeout(() => {
      this.runs.delete(run.identity.runId);
      this.grants.delete(run.grant.grantId);
      this.unindexRun(run);
    }, this.limits.terminalRetentionMs);
    retention.unref();
    // Bounded terminal history: at most `terminalRuns` finished runs retained.
    const terminalRuns = [...this.runs.values()].filter((candidate) =>
      this.isTerminal(candidate),
    );
    if (terminalRuns.length > this.limits.terminalRuns) {
      terminalRuns
        .sort((a, b) => (a.terminalAt ?? 0) - (b.terminalAt ?? 0))
        .slice(0, terminalRuns.length - this.limits.terminalRuns)
        .forEach((evicted) => {
          this.runs.delete(evicted.identity.runId);
          this.unindexRun(evicted);
        });
    }
  }

  private indexRun(run: ActiveRun): void {
    let bySession = this.runsBySession.get(run.identity.sessionId);
    if (bySession === undefined) {
      bySession = new Set();
      this.runsBySession.set(run.identity.sessionId, bySession);
    }
    bySession.add(run.identity.runId);
    const windowKey = String(run.webContentsId);
    let byWindow = this.runsByWindow.get(windowKey);
    if (byWindow === undefined) {
      byWindow = new Set();
      this.runsByWindow.set(windowKey, byWindow);
    }
    byWindow.add(run.identity.runId);
  }

  private unindexRun(run: ActiveRun): void {
    this.runsBySession.get(run.identity.sessionId)?.delete(run.identity.runId);
    this.runsByWindow
      .get(String(run.webContentsId))
      ?.delete(run.identity.runId);
  }

  private isTerminal(run: ActiveRun): boolean {
    return (
      run.status === 'completed' ||
      run.status === 'failed' ||
      run.status === 'stopped'
    );
  }

  /**
   * Opaque read for paths after an await: TypeScript narrows a direct
   * property comparison to the pre-await value, but the stop flag can change
   * while a tool promise is pending.
   */
  private hasStopRequest(run: ActiveRun): boolean {
    return run.stopRequestedAt !== null;
  }

  private activeRunCountForSession(sessionId: string): number {
    let count = 0;
    for (const runId of this.runsBySession.get(sessionId) ?? []) {
      const run = this.runs.get(runId);
      if (run && !this.isTerminal(run)) count += 1;
    }
    return count;
  }

  /** Window closed, navigated away, or its renderer died (contract §4). */
  abandonWindow(webContentsId: number): void {
    for (const runId of [
      ...(this.runsByWindow.get(String(webContentsId)) ?? []),
    ]) {
      const run = this.runs.get(runId);
      if (run === undefined) continue;
      // The window that owned this subscription is gone. Revoke it now; the
      // 2s ACK sweep is a fallback, not the revocation path.
      run.subscribers.delete(webContentsId);
      if (this.isTerminal(run)) continue;
      this.requestStop(run, 'window_closed');
    }
  }

  /** Keeps only unspent, unexpired grants so the table stays bounded. */
  private pruneGrants(now: number): void {
    for (const [grantId, record] of this.grants) {
      if (record.consumed || record.revoked || record.expiresAt <= now)
        this.grants.delete(grantId);
    }
  }

  private sessionRevisionOf(sessionId: string): number {
    const revision = this.sessionLastRevision.get(sessionId);
    if (revision === undefined) return 0;
    // Refresh insertion order so the cap evicts the least recently used.
    this.sessionLastRevision.delete(sessionId);
    this.sessionLastRevision.set(sessionId, revision);
    return revision;
  }

  private hasPendingGrantForSession(sessionId: string, now: number): boolean {
    for (const record of this.grants.values()) {
      if (
        record.sessionId === sessionId &&
        !record.consumed &&
        !record.revoked &&
        record.expiresAt > now
      )
        return true;
    }
    return false;
  }

  private rememberSessionRevision(
    sessionId: string,
    revision: number,
    now: number,
  ): void {
    this.sessionLastRevision.delete(sessionId);
    this.sessionLastRevision.set(sessionId, revision);
    if (this.sessionLastRevision.size <= MAX_SESSION_REVISIONS) return;
    for (const candidate of [...this.sessionLastRevision.keys()]) {
      if (this.sessionLastRevision.size <= MAX_SESSION_REVISIONS) break;
      if (candidate === sessionId) continue;
      // Never drop the watermark of a session with a live run or an unspent
      // grant, so a late stale authorize/start cannot slip past monotonicity.
      if (this.activeRunCountForSession(candidate) > 0) continue;
      if (this.hasPendingGrantForSession(candidate, now)) continue;
      this.sessionLastRevision.delete(candidate);
    }
  }

  private activeRunsForWindow(webContentsId: number): ActiveRun[] {
    return [...(this.runsByWindow.get(String(webContentsId)) ?? [])]
      .map((runId) => this.runs.get(runId))
      .filter(
        (run): run is ActiveRun => run !== undefined && !this.isTerminal(run),
      );
  }

  private activeRunCount(): number {
    let count = 0;
    for (const run of this.runs.values()) {
      if (!this.isTerminal(run)) count++;
    }
    return count;
  }

  /** App shutdown: bounded stop wait, then force end (contract §4). */
  async shutdown(): Promise<void> {
    for (const run of this.runs.values()) {
      if (!this.isTerminal(run)) this.requestStop(run, 'window_closed');
    }
    const deadline = this.now() + this.limits.stopGraceMs;
    while (this.now() < deadline) {
      if (![...this.runs.values()].some((run) => !this.isTerminal(run))) break;
      await new Promise((resolve) => {
        setTimeout(resolve, 25);
      });
    }
    for (const run of this.runs.values()) {
      // Do not block bounded shutdown on a hung accept journal write; start()
      // already observes stopRequestedAt once admission settles, and no adapter
      // has been constructed yet.
      if (run.admissionPending) continue;
      await this.forceEnd(run);
    }
  }

  /** Contract §2: dispose is the normal release path after quiescence. */
  private async disposeAdapter(run: ActiveRun): Promise<void> {
    if (run.disposed) return;
    run.disposed = true;
    await run.handle?.dispose().catch(() => undefined);
  }
}
