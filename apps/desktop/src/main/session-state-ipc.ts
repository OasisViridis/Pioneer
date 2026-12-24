import { z } from 'zod';
import {
  SESSION_IPC_CHANNELS,
  type CloseDecision,
} from '../shared/contracts/session-ipc';
import { SessionStateSchema } from '../shared/session-state';
import { EmptyIpcRequestSchema } from '../shared/validation';
import {
  isTrustedSender,
  type CatalogIpcDependencies,
  type IpcInvokeEventLike,
} from './ipc';
import type { SessionWorkspaceState } from '../shared/contracts/session-workspace';
import { querySessionActivity } from '../shared/session-activity';
import type { RunIdentity } from '../shared/contracts/pioneer-run';
import type { RunContext, RunSnapshot } from '../shared/contracts/run-context';

interface SessionStateIpcDependencies extends Pick<
  CatalogIpcDependencies,
  'ipcMain' | 'mainWindow' | 'expectedRendererUrl'
> {
  store: {
    load(): Promise<SessionWorkspaceState | null>;
    save(state: SessionWorkspaceState): Promise<void>;
  };
  lifecycle: { connect(): void; finish(decision: CloseDecision): void };
  /**
   * Launch preference. When it returns false, only the Library tab is restored;
   * stored sessions stay untouched and remain reachable from "全部会话".
   */
  restoreTabs?: () => Promise<boolean>;
  /**
   * Main-owned live run projection for a persisted-summary identity. A
   * renderer-supplied `lastRunView` is trusted only when it matches this exact
   * context or the summary already trusted on disk; anything else is stripped.
   */
  liveRunContext?: (
    identity: RunIdentity,
  ) => RunContext | null | Promise<RunContext | null>;
}
const SaveRequestSchema = z.tuple([SessionStateSchema]);

function sameValue(left: unknown, right: unknown): boolean {
  if (Object.is(left, right)) return true;
  if (
    typeof left !== 'object' ||
    left === null ||
    typeof right !== 'object' ||
    right === null
  )
    return false;
  if (Array.isArray(left) !== Array.isArray(right)) return false;
  if (Array.isArray(left) && Array.isArray(right)) {
    return (
      left.length === right.length &&
      left.every((item, index) => sameValue(item, right[index]))
    );
  }
  const leftRecord = left as Record<string, unknown>;
  const rightRecord = right as Record<string, unknown>;
  const leftKeys = Object.keys(leftRecord).filter(
    (key) => leftRecord[key] !== undefined,
  );
  const rightKeys = Object.keys(rightRecord).filter(
    (key) => rightRecord[key] !== undefined,
  );
  return (
    leftKeys.length === rightKeys.length &&
    leftKeys.every(
      (key) =>
        Object.prototype.hasOwnProperty.call(rightRecord, key) &&
        sameValue(leftRecord[key], rightRecord[key]),
    )
  );
}

/**
 * A renderer snapshot may only restate what main itself recorded for the run:
 * identity, terminal status, approved/read materials, tool calls and the
 * verified edit. The free-form recordedAt/tools labels are display-only.
 */
export function snapshotMatchesRunContext(
  snapshot: RunSnapshot,
  context: RunContext,
): boolean {
  return (
    sameValue(snapshot.identity, context.identity) &&
    snapshot.status === context.status &&
    sameValue(snapshot.materials, context.materials) &&
    sameValue(snapshot.calls, context.calls) &&
    sameValue(snapshot.edit, context.edit)
  );
}
export function registerSessionStateIpc(
  dependencies: SessionStateIpcDependencies,
): void {
  const trusted = (event: IpcInvokeEventLike): void => {
    if (
      !isTrustedSender(
        event,
        dependencies.mainWindow,
        dependencies.expectedRendererUrl,
      )
    )
      throw new Error('Untrusted IPC sender');
  };
  dependencies.ipcMain.handle(
    SESSION_IPC_CHANNELS.activity,
    async (event, ...args) => {
      trusted(event);
      if (!EmptyIpcRequestSchema.safeParse(args).success)
        throw new Error('Invalid activity query');
      const state = await dependencies.store.load();
      return state === null
        ? { sessions: [], workspaces: [] }
        : querySessionActivity(SessionStateSchema.parse(state));
    },
  );
  dependencies.ipcMain.handle(
    SESSION_IPC_CHANNELS.load,
    async (event, ...args) => {
      trusted(event);
      if (!EmptyIpcRequestSchema.safeParse(args).success)
        throw new Error('Invalid session load request');
      dependencies.lifecycle.connect();
      const state = await dependencies.store.load();
      if (state === null) return null;
      const restoreTabs =
        dependencies.restoreTabs === undefined
          ? true
          : await dependencies.restoreTabs().catch(() => true);
      if (restoreTabs) return SessionStateSchema.parse(state);
      return SessionStateSchema.parse({
        ...state,
        openSessionIds: [],
        activeTabId: 'library',
        mruTabIds: ['library'],
      });
    },
  );
  dependencies.ipcMain.handle(
    SESSION_IPC_CHANNELS.save,
    async (event, ...args) => {
      trusted(event);
      const request = SaveRequestSchema.safeParse(args);
      if (!request.success) throw new Error('Invalid session save request');
      const incoming = request.data[0];
      const hasSnapshot = incoming.sessions.some(
        (session) => session.lastRunView !== null,
      );
      if (!hasSnapshot) {
        await dependencies.store.save(incoming);
        return;
      }
      // A persisted summary can point main at a project file for result
      // review/reveal, so the renderer may neither invent one nor retarget an
      // existing one at another path. Trust only an identical on-disk summary
      // or an exact match for a run main currently owns.
      const previous = await dependencies.store.load().catch(() => null);
      const previousSnapshotOf = (sessionId: string): RunSnapshot | null =>
        previous?.sessions.find((session) => session.id === sessionId)
          ?.lastRunView ?? null;
      const sessions: SessionWorkspaceState['sessions'] = [];
      for (const session of incoming.sessions) {
        const snapshot = session.lastRunView;
        if (snapshot === null) {
          sessions.push(session);
          continue;
        }
        const previousSnapshot = previousSnapshotOf(session.id);
        if (
          previousSnapshot !== null &&
          sameValue(snapshot, previousSnapshot)
        ) {
          sessions.push(session);
          continue;
        }
        let context: RunContext | null = null;
        try {
          context =
            (await dependencies.liveRunContext?.(snapshot.identity)) ?? null;
        } catch {
          context = null;
        }
        if (context !== null && snapshotMatchesRunContext(snapshot, context)) {
          sessions.push(session);
          continue;
        }
        sessions.push({ ...session, lastRunView: previousSnapshot });
      }
      await dependencies.store.save({ ...incoming, sessions });
    },
  );
  dependencies.ipcMain.handle(
    SESSION_IPC_CHANNELS.closeResult,
    (event, ...args) =>
      Promise.resolve().then(() => {
        trusted(event);
        const request = z
          .tuple([z.enum(['saved', 'cancel', 'discard', 'failed'])])
          .safeParse(args);
        if (!request.success) throw new Error('Invalid close result');
        dependencies.lifecycle.finish(request.data[0]);
      }),
  );
}
