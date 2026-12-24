import { EDIT_FILE_BYTES, type RunEdit } from '../shared/contracts/agent-edit';
import type { RunIdentity } from '../shared/contracts/pioneer-run';
import type {
  ResultReview,
  ResultReviewCurrent,
  ResultReviewRecorded,
} from '../shared/contracts/result-review';
import type { SessionWorkspaceState } from '../shared/contracts/session-workspace';
import {
  WritePermissionSchema,
  WriteTargetPathSchema,
  type WriteTargetState,
} from '../shared/contracts/write-permission';
import { sha256OfBytes } from './harness/write-permission/file-state';
import type { RunContext } from '../shared/contracts/run-context';
import { readProjectTarget } from './write-execution';

/**
 * Main-owned lookup for the file a Run recorded (Issue #21). The path is
 * always taken from main's live Run record or from the session summary main
 * itself persisted; a renderer request cannot name another file. The current
 * target is read through the same path, link and size guards as a write, so a
 * missing, binary, oversized or replaced file is reported as its real state
 * instead of being previewed as the run's verified content.
 */

export interface ResultReviewOwner {
  webContentsId: number;
  windowEpoch: number;
}

export interface ResultReviewDependencies {
  /** Main's live run projection; null for an evicted or unknown run. */
  liveContext(
    identity: RunIdentity,
    owner: ResultReviewOwner,
  ): RunContext | null;
  loadSessionState(): Promise<SessionWorkspaceState | null>;
  resolveProject(projectId: string): Promise<{ root: string } | null>;
  /** Electron's shell in production; a probe seam in tests. */
  reveal?: (absolutePath: string) => void;
  /**
   * Main-owned proof that the identity belongs to a real accepted run. When
   * supplied, a persisted session summary without a matching journal accept
   * record is refused; live main contexts already carry that ownership.
   */
  hasRunProvenance?: (identity: RunIdentity) => boolean;
  now?: () => Date;
}

export type ResultReviewLookup =
  | { ok: true; review: ResultReview }
  | { ok: false; code: 'RESULT_NOT_FOUND' | 'PROJECT_UNAVAILABLE' };

interface RecordedSource {
  edit: RunEdit;
  calls: RunContext['calls'];
  recordedAt: string | null;
}

const bytesOf = (value: string): Buffer => Buffer.from(value, 'utf8');

function recordedOf(
  edit: RunEdit,
  calls: RunContext['calls'],
): ResultReviewRecorded {
  const before = bytesOf(edit.before);
  const after = bytesOf(edit.after);
  return {
    state: edit.state,
    code: edit.code,
    beforeBytes: before.byteLength,
    afterBytes: after.byteLength,
    beforeSha256: sha256OfBytes(before),
    afterSha256: sha256OfBytes(after),
    // A pending/unverified receipt after an earlier verified edit preserves
    // that earlier content in `after`; the after hash is not this attempt.
    preserved:
      edit.state !== 'applied' &&
      calls.some(
        (call) => call.tool === 'edit_file' && call.state === 'succeeded',
      ),
  };
}

function currentOfState(state: WriteTargetState): ResultReviewCurrent {
  switch (state) {
    case 'missing':
      return { status: 'missing' };
    case 'too_large':
      return { status: 'too_large' };
    case 'not_regular_file':
    case 'link_not_allowed':
      return { status: 'unsupported' };
    default:
      return { status: 'unreadable' };
  }
}

export class ResultReviewService {
  private readonly now: () => Date;

  constructor(private readonly dependencies: ResultReviewDependencies) {
    this.now = dependencies.now ?? ((): Date => new Date());
  }

  private async persistedSource(
    identity: RunIdentity,
  ): Promise<RecordedSource | null> {
    if (
      this.dependencies.hasRunProvenance !== undefined &&
      !this.dependencies.hasRunProvenance(identity)
    )
      return null;
    let state: SessionWorkspaceState | null;
    try {
      state = await this.dependencies.loadSessionState();
    } catch {
      // A corrupt or unreadable record is not proof of any result.
      return null;
    }
    const session = state?.sessions.find(
      (candidate) => candidate.id === identity.sessionId,
    );
    const snapshot = session?.lastRunView;
    if (snapshot === null || snapshot === undefined) return null;
    if (
      snapshot.identity.sessionId !== identity.sessionId ||
      snapshot.identity.projectId !== identity.projectId ||
      snapshot.identity.runId !== identity.runId ||
      snapshot.identity.revision !== identity.revision
    )
      return null;
    if (snapshot.edit === undefined) return null;
    return {
      edit: snapshot.edit,
      calls: snapshot.calls,
      recordedAt: snapshot.recordedAt,
    };
  }

  /** Resolves the recorded result the identity points at, or null. */
  private source(
    identity: RunIdentity,
    owner: ResultReviewOwner,
  ): RecordedSource | null | Promise<RecordedSource | null> {
    const context = this.dependencies.liveContext(identity, owner);
    if (context !== null) {
      if (context.edit === undefined) return null;
      return { edit: context.edit, calls: context.calls, recordedAt: null };
    }
    return this.persistedSource(identity);
  }

  private async observe(
    projectRoot: string,
    identity: RunIdentity,
    owner: ResultReviewOwner,
    path: string,
  ): Promise<ResultReviewCurrent> {
    const parsedPath = WriteTargetPathSchema.safeParse(path);
    if (!parsedPath.success) return { status: 'unsupported' };
    const permission = WritePermissionSchema.safeParse({
      version: 1,
      sessionId: identity.sessionId,
      projectId: identity.projectId,
      mode: 'workspace_write',
      scope: [parsedPath.data],
      protectedPaths: ['.git'],
      webContentsId: owner.webContentsId,
      windowEpoch: owner.windowEpoch,
      grantedAt: this.now().toISOString(),
      riskAcknowledged: false,
    });
    if (!permission.success) return { status: 'unsupported' };
    // Read-only reuse of the write path resolver: no write is attempted, but
    // the same containment, link, link-count and stable-read guards apply.
    const read = await readProjectTarget(
      projectRoot,
      parsedPath.data,
      permission.data,
    );
    if (!read.ok) return currentOfState(read.state);
    if (read.value.state.bytes > EDIT_FILE_BYTES)
      return { status: 'too_large' };
    return {
      status: 'available',
      bytes: read.value.state.bytes,
      sha256: read.value.state.sha256,
      text: read.value.text,
    };
  }

  async get(
    identity: RunIdentity,
    owner: ResultReviewOwner,
  ): Promise<ResultReviewLookup> {
    const source = await this.source(identity, owner);
    if (source === null) return { ok: false, code: 'RESULT_NOT_FOUND' };
    const path = WriteTargetPathSchema.safeParse(source.edit.path);
    if (!path.success) return { ok: false, code: 'RESULT_NOT_FOUND' };
    const project = await this.dependencies.resolveProject(identity.projectId);
    if (project === null) return { ok: false, code: 'PROJECT_UNAVAILABLE' };
    return {
      ok: true,
      review: {
        identity,
        path: path.data,
        recordedAt: source.recordedAt,
        observedAt: this.now().toISOString(),
        recorded: recordedOf(source.edit, source.calls),
        current: await this.observe(project.root, identity, owner, path.data),
      },
    };
  }

  /**
   * Reveals the recorded target in the OS file manager. It never opens the
   * file and never executes it, so a text result cannot become a command by
   * being reviewed.
   */
  async reveal(
    identity: RunIdentity,
    owner: ResultReviewOwner,
  ): Promise<
    | { ok: true }
    | { ok: false; code: 'RESULT_NOT_FOUND' | 'PROJECT_UNAVAILABLE' }
  > {
    const source = await this.source(identity, owner);
    if (source === null) return { ok: false, code: 'RESULT_NOT_FOUND' };
    const path = WriteTargetPathSchema.safeParse(source.edit.path);
    if (!path.success) return { ok: false, code: 'RESULT_NOT_FOUND' };
    const project = await this.dependencies.resolveProject(identity.projectId);
    if (project === null) return { ok: false, code: 'PROJECT_UNAVAILABLE' };
    const permission = WritePermissionSchema.safeParse({
      version: 1,
      sessionId: identity.sessionId,
      projectId: identity.projectId,
      mode: 'workspace_write',
      scope: [path.data],
      protectedPaths: ['.git'],
      webContentsId: owner.webContentsId,
      windowEpoch: owner.windowEpoch,
      grantedAt: this.now().toISOString(),
      riskAcknowledged: false,
    });
    if (!permission.success) return { ok: false, code: 'RESULT_NOT_FOUND' };
    const read = await readProjectTarget(
      project.root,
      path.data,
      permission.data,
    );
    if (!read.ok) return { ok: false, code: 'RESULT_NOT_FOUND' };
    this.dependencies.reveal?.(read.value.absolutePath);
    return { ok: true };
  }
}
