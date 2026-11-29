import {
  resultReviewVerdict,
  type ResultReview,
  type ResultReviewCurrentStatus,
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
  applied_with_later_attempt:
    '此前写入已核对，后续写入未应用或未确认；当前文件仍与已核对内容一致。',
  changed_after_run:
    '当前文件在本次运行后已变化；下面的 Diff 和核对只描述当时的内容，不能证明当前文件。',
  unchanged_not_applied: '本次写入未应用；当前文件仍是运行前的内容。',
  changed_since_attempt:
    '本次写入未应用，但当前文件在尝试后已变化；旧记录不再对应当前文件。',
  matches_unverified: '当前内容与本次运行记录的内容一致；最新写入仍未确认。',
  unchanged_unverified: '当前内容仍是运行前的内容；最新写入未确认。',
  changed_unverified: '当前内容与运行前和记录的内容都不同；最新写入仍未确认。',
  pending: '写入仍在进行或等待核对；当前文件可能正在变化。',
  missing: '目标文件已不存在；记录中的内容和 Diff 无法与当前文件核对。',
  unsupported:
    '当前目标不是可读取的普通 UTF-8 文本文件；不提供预览，也不判定一致。',
  too_large: '当前文件超过 64 KiB 审阅上限；不提供预览，也不判定一致。',
  unreadable: '当前文件不是可读取的 UTF-8 文本或无法稳定读取；不判定一致。',
};

const VERDICT_TONE: Record<ResultReviewVerdict, 'ok' | 'warn' | 'alert'> = {
  matches_applied: 'ok',
  applied_with_later_attempt: 'warn',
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

const WRITE_CODE_TEXT: Record<string, string> = {
  TARGET_CHANGED: '目标在写入前已变化，未覆盖',
  TARGET_MISSING: '目标文件已不存在，未覆盖',
  TARGET_REPLACED: '目标文件已被替换，未覆盖',
  TARGET_IDENTITY_UNAVAILABLE: '无法确认目标身份，未覆盖',
  TARGET_NOT_REGULAR_FILE: '目标不是普通文件',
  TARGET_LINK_NOT_ALLOWED: '目标链接不允许',
  TARGET_TOO_LARGE: '目标超过写入上限',
  TARGET_UNREADABLE: '目标无法读取',
  TARGET_UNSTABLE: '目标读取不稳定',
  WRITE_FAILED: '写入失败',
  VERIFY_FAILED: '写入后读回不匹配',
  CANCELLED: '写入已取消',
  RECOVERY_CONFLICT: '恢复冲突',
  PERMISSION_DENIED: '权限被拒绝',
  PERMISSION_READ_ONLY: '只读权限，未写入',
  PERMISSION_OUT_OF_SCOPE: '超出写入范围',
  PERMISSION_PROTECTED_PATH: '受保护路径，未写入',
  UNKNOWN: '写入结果未知',
  INVALID_REQUEST: '写入请求无效',
  UNTRUSTED_SENDER: '来源不受信任',
  BINDING_MISMATCH: '窗口或会话绑定已变化',
  PROJECT_UNAVAILABLE: '项目不可用',
  CONTENT_MISMATCH: '内容与批准时不一致',
};

export const verdictText = (verdict: ResultReviewVerdict): string =>
  VERDICT_TEXT[verdict];

export const verdictTone = (
  verdict: ResultReviewVerdict,
): 'ok' | 'warn' | 'alert' => VERDICT_TONE[verdict];

/** Friendly write-result copy; the raw code stays visible beside it. */
export const writeCodeText = (code: string): string =>
  WRITE_CODE_TEXT[code] ?? code;

/**
 * The recorded state as a sentence. A later failed attempt is preserved beside
 * the earlier verified content, so a non-null code on an `applied` record must
 * not read as a clean success.
 */
export function recordedResultText(
  recorded: Pick<ResultReview['recorded'], 'state' | 'code' | 'preserved'>,
): string {
  if (recorded.state === 'applied')
    return recorded.code === null
      ? '已写入并核对'
      : '此前写入已核对 · 后续写入未应用或未确认';
  if (recorded.preserved)
    return recorded.state === 'pending'
      ? '此前写入已核对 · 最新写入待核对'
      : '此前写入已核对 · 最新写入未确认';
  if (recorded.state === 'not_applied') return '未写入 · 尝试的改动';
  if (recorded.state === 'unverified') return '写入未确认';
  return '写入待核对';
}

/** The after-version label depends on whether the write was verified. */
export function recordedVersionLabel(
  recorded: Pick<ResultReview['recorded'], 'state' | 'code' | 'preserved'>,
): string {
  if (recorded.state === 'applied')
    return recorded.code === null ? '运行后版本' : '此前已核对版本';
  if (recorded.preserved) return '此前已核对版本';
  if (recorded.state === 'not_applied') return '尝试内容版本';
  if (recorded.state === 'unverified') return '记录内容版本（未确认）';
  return '待写入内容版本';
}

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
