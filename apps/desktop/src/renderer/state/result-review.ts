import {
  resultReviewVerdict,
  type ResultReview,
  type ResultReviewCurrentStatus,
  type ResultReviewRecordedState,
  type ResultReviewVerdict,
} from '../../shared/contracts/result-review';
import type { RunEdit } from '../../shared/contracts/agent-edit';
import type { Session } from '../../shared/contracts/session-workspace';
import type { RunViewState } from './run-view';

/**
 * Display copy for the result review. The verdict is derived from main's
 * recorded versions and the fresh current hash; no copy may call a changed or
 * unreadable target a success.
 */

const VERDICT_TEXT: Record<ResultReviewVerdict, string> = {
  matches_applied: '当前文件与本次运行已核对的写入一致。',
  changed_after_run:
    '当前文件在本次运行后已变化；下面的 Diff 和核对只描述当时的内容，不能证明当前文件。',
  unchanged_not_applied: '本次写入未应用；当前文件仍是运行前的内容。',
  changed_since_attempt:
    '本次写入未应用，但当前文件在尝试后已变化；旧记录不再对应当前文件。',
  matches_unverified: '当前文件内容与未确认的写入尝试一致；写入结果仍未确认。',
  unchanged_unverified: '当前文件仍是运行前的内容；写入结果未确认。',
  changed_unverified:
    '当前文件与运行前和尝试写入的内容都不同；写入结果未确认。',
  pending: '写入仍在进行或等待核对；当前文件可能正在变化。',
  missing: '目标文件已不存在；记录中的内容和 Diff 无法与当前文件核对。',
  unsupported:
    '当前目标不是可读取的普通 UTF-8 文本文件；不提供预览，也不判定一致。',
  too_large: '当前文件超过 64 KiB 审阅上限；不提供预览，也不判定一致。',
  unreadable: '当前文件不是可读取的 UTF-8 文本或无法稳定读取；不判定一致。',
};

const VERDICT_TONE: Record<ResultReviewVerdict, 'ok' | 'warn' | 'alert'> = {
  matches_applied: 'ok',
  changed_after_run: 'alert',
  unchanged_not_applied: 'warn',
  changed_since_attempt: 'alert',
  matches_unverified: 'warn',
  unchanged_unverified: 'warn',
  changed_unverified: 'alert',
  pending: 'warn',
  missing: 'alert',
  unsupported: 'alert',
  too_large: 'alert',
  unreadable: 'alert',
};

const RECORDED_STATE_TEXT: Record<ResultReviewRecordedState, string> = {
  pending: '写入待核对',
  applied: '已写入并核对',
  not_applied: '未写入 · 尝试的改动',
  unverified: '写入未确认',
};

export const verdictText = (verdict: ResultReviewVerdict): string =>
  VERDICT_TEXT[verdict];

export const verdictTone = (
  verdict: ResultReviewVerdict,
): 'ok' | 'warn' | 'alert' => VERDICT_TONE[verdict];

export const recordedStateText = (state: ResultReviewRecordedState): string =>
  RECORDED_STATE_TEXT[state];

export const reviewVerdict = (review: ResultReview): ResultReviewVerdict =>
  resultReviewVerdict(review);

/** `abcdef...` -> `abcdef␣…` for compact version labels. */
export const shortSha = (sha256: string): string => `${sha256.slice(0, 12)}…`;

export const currentVersionText = (review: ResultReview): string => {
  const current = review.current;
  if (current.status !== 'available') return '当前文件不可读取';
  return `${String(current.bytes)} B · SHA-256 ${shortSha(current.sha256)}`;
};

const CURRENT_STATUS_TEXT: Record<ResultReviewCurrentStatus, string> = {
  available: '可读取',
  missing: '文件已不存在',
  unsupported: '不是可读取的文本文件',
  too_large: '超过 64 KiB 审阅上限',
  unreadable: '无法稳定读取',
};

export const currentStatusText = (status: ResultReviewCurrentStatus): string =>
  CURRENT_STATUS_TEXT[status];

/**
 * The edit recorded by the live run, or by a terminal summary that still
 * belongs to the session's latest revision. Never falls back to an older run.
 */
export function recordedEditOf(
  session: Session,
  live: Pick<RunViewState, 'runId' | 'context'>,
): RunEdit | null {
  if (live.runId !== null) return live.context?.edit ?? null;
  const snapshot = session.lastRunView;
  if (snapshot === null) return null;
  if (snapshot.edit === undefined) return null;
  if (
    snapshot.identity.sessionId !== session.id ||
    snapshot.identity.projectId !== session.project.id ||
    snapshot.identity.revision !== session.runRevision
  )
    return null;
  return snapshot.edit;
}
