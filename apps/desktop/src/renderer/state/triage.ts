import type {
  Session,
  SessionId,
  SessionTriageStatus,
  SessionWorkspaceState,
} from '../../shared/contracts/session-workspace';
import { isActivityTimestamp } from '../../shared/session-activity';

export const SESSION_TRIAGE_STATUSES: readonly SessionTriageStatus[] = [
  'active',
  'snoozed',
  'settled',
];
export const DEFAULT_SESSION_TRIAGE_STATUS: SessionTriageStatus = 'active';

export function isSessionTriageStatus(
  value: unknown,
): value is SessionTriageStatus {
  return value === 'active' || value === 'snoozed' || value === 'settled';
}

export function triageStatusOf(session: Session): SessionTriageStatus {
  return session.triage ?? DEFAULT_SESSION_TRIAGE_STATUS;
}

export function triageUpdatedAtOf(session: Session): number | null {
  return session.triageUpdatedAt ?? null;
}

export function applyTriageStatus(
  session: Session,
  status: SessionTriageStatus,
  updatedAt: number,
): Session {
  if (!isSessionTriageStatus(status) || !isActivityTimestamp(updatedAt))
    return session;
  if (
    triageStatusOf(session) === status &&
    triageUpdatedAtOf(session) === updatedAt
  )
    return session;
  return { ...session, triage: status, triageUpdatedAt: updatedAt };
}

export interface TriageUndoSnapshot {
  sessionId: SessionId;
  previousTriage: SessionTriageStatus;
  previousTriageUpdatedAt: number | null;
}

export function createTriageUndoSnapshot(session: Session): TriageUndoSnapshot {
  return {
    sessionId: session.id,
    previousTriage: triageStatusOf(session),
    previousTriageUpdatedAt: triageUpdatedAtOf(session),
  };
}

export const captureTriageUndo = createTriageUndoSnapshot;

export interface TriageTransition {
  state: SessionWorkspaceState;
  snapshot: TriageUndoSnapshot;
}

export function transitionSessionTriage(
  state: SessionWorkspaceState,
  sessionId: SessionId,
  status: SessionTriageStatus,
  updatedAt: number,
): TriageTransition | null {
  if (!isSessionTriageStatus(status) || !isActivityTimestamp(updatedAt))
    return null;
  const session = state.sessions.find(
    (candidate) => candidate.id === sessionId,
  );
  if (!session) return null;
  const snapshot = createTriageUndoSnapshot(session);
  const next = applyTriageStatus(session, status, updatedAt);
  if (next === session) return { state, snapshot };
  return {
    state: {
      ...state,
      sessions: state.sessions.map((candidate) =>
        candidate === session ? next : candidate,
      ),
    },
    snapshot,
  };
}

export function setSessionTriage(
  state: SessionWorkspaceState,
  sessionId: SessionId,
  status: SessionTriageStatus,
  updatedAt: number,
): SessionWorkspaceState {
  return (
    transitionSessionTriage(state, sessionId, status, updatedAt)?.state ?? state
  );
}

function restoreTriageSnapshot(
  session: Session,
  snapshot: TriageUndoSnapshot,
): Session {
  if (
    !isSessionTriageStatus(snapshot.previousTriage) ||
    (snapshot.previousTriageUpdatedAt !== null &&
      !isActivityTimestamp(snapshot.previousTriageUpdatedAt))
  )
    return session;
  if (
    triageStatusOf(session) === snapshot.previousTriage &&
    triageUpdatedAtOf(session) === snapshot.previousTriageUpdatedAt
  )
    return session;
  return {
    ...session,
    triage: snapshot.previousTriage,
    triageUpdatedAt: snapshot.previousTriageUpdatedAt,
  };
}

export function undoLastTriage(
  state: SessionWorkspaceState,
  snapshot: TriageUndoSnapshot,
): SessionWorkspaceState {
  const session = state.sessions.find(
    (candidate) => candidate.id === snapshot.sessionId,
  );
  if (!session) return state;
  const restored = restoreTriageSnapshot(session, snapshot);
  if (restored === session) return state;
  return {
    ...state,
    sessions: state.sessions.map((candidate) =>
      candidate === session ? restored : candidate,
    ),
  };
}

export type TriageBuckets = Record<SessionTriageStatus, Session[]>;

export function groupSessionsByTriage(
  sessions: readonly Session[],
): TriageBuckets {
  const buckets: TriageBuckets = { active: [], snoozed: [], settled: [] };
  for (const session of sessions)
    buckets[triageStatusOf(session)].push(session);
  return buckets;
}

export function groupWorkspaceByTriage(
  state: SessionWorkspaceState,
): TriageBuckets {
  return groupSessionsByTriage(state.sessions);
}

export function filterSessionsByTriage(
  sessions: readonly Session[],
  status: SessionTriageStatus,
): Session[] {
  if (!isSessionTriageStatus(status)) return [];
  return sessions.filter((session) => triageStatusOf(session) === status);
}
