import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
} from 'react';

import type { RunIdentity } from '../../shared/contracts/pioneer-run';
import type { ResultReview } from '../../shared/contracts/result-review';
import type { Session } from '../../shared/contracts/session-workspace';
import { runViews } from '../state/run-view-instance';

/**
 * Loads the main-owned review of the session's latest recorded file result.
 * The identity comes from the live run view or the persisted terminal summary;
 * an out-of-date summary is not queried, so one run's file is never shown for
 * another. Re-checks on explicit refresh, identity changes and window focus,
 * and only ever updates data: no focus, layout or draft side effects.
 */

export type ResultReviewLoadState =
  'idle' | 'loading' | 'ready' | 'unavailable' | 'error';

export interface ResultReviewView {
  state: ResultReviewLoadState;
  review: ResultReview | null;
  /** A review from the same identity is still displayed while re-checking. */
  refreshing: boolean;
  code: string | null;
  refresh: () => void;
}

interface QueryResult {
  key: string;
  tick: number;
  state: ResultReviewLoadState;
  review: ResultReview | null;
  code: string | null;
}

const IDLE: QueryResult = {
  key: '',
  tick: -1,
  state: 'idle',
  review: null,
  code: null,
};

export function useResultReview(session: Session): ResultReviewView {
  const live = useSyncExternalStore(runViews.subscribe, () =>
    runViews.get(session.id),
  );
  const identity = useMemo<RunIdentity | null>(() => {
    if (
      live.runId !== null &&
      live.projectId !== null &&
      live.revision !== null
    )
      return {
        sessionId: session.id,
        projectId: live.projectId,
        runId: live.runId,
        revision: live.revision,
      };
    const snapshot = session.lastRunView;
    if (
      snapshot !== null &&
      snapshot.identity.sessionId === session.id &&
      snapshot.identity.projectId === session.project.id &&
      snapshot.identity.revision === session.runRevision
    )
      return snapshot.identity;
    return null;
  }, [
    live.projectId,
    live.revision,
    live.runId,
    session.id,
    session.lastRunView,
    session.project.id,
    session.runRevision,
  ]);
  const identityKey =
    identity === null
      ? ''
      : `${identity.sessionId}|${identity.projectId}|${identity.runId}|${String(identity.revision)}`;
  const liveEdit =
    live.runId !== null
      ? (live.context?.edit ?? null)
      : (session.lastRunView?.edit ?? null);
  const [result, setResult] = useState<QueryResult>(IDLE);
  const [tick, setTick] = useState(0);
  const refresh = useCallback((): void => {
    setTick((value) => value + 1);
  }, []);

  useEffect(() => {
    if (identity === null) return;
    let active = true;
    void runViews
      .resultReview(identity)
      .then((reply) => {
        if (!active) return;
        setResult(
          reply.ok
            ? {
                key: identityKey,
                tick,
                state: 'ready',
                review: reply.review,
                code: null,
              }
            : {
                key: identityKey,
                tick,
                state: 'unavailable',
                review: null,
                code: reply.code,
              },
        );
      })
      .catch(() => {
        if (!active) return;
        setResult({
          key: identityKey,
          tick,
          state: 'error',
          review: null,
          code: null,
        });
      });
    return () => {
      active = false;
    };
  }, [identity, identityKey, tick, liveEdit]);

  useEffect(() => {
    if (identityKey === '') return;
    const recheck = (): void => {
      setTick((value) => value + 1);
    };
    window.addEventListener('focus', recheck);
    return () => {
      window.removeEventListener('focus', recheck);
    };
  }, [identityKey]);

  if (identityKey === '') {
    return {
      state: 'idle',
      review: null,
      refreshing: false,
      code: null,
      refresh,
    };
  }
  if (result.key !== identityKey) {
    return {
      state: 'loading',
      review: null,
      refreshing: false,
      code: null,
      refresh,
    };
  }
  return {
    state: result.state,
    review: result.review,
    refreshing: result.tick !== tick,
    code: result.code,
    refresh,
  };
}
