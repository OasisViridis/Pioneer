import type { RunEvent } from '../../shared/contracts/pioneer-run';
import type {
  RunContextCall,
  RunContextMaterial,
  RunMaterialReason,
  RunMaterialState,
  RunSnapshot,
  RunToolCallState,
} from '../../shared/contracts/run-context';
import type { RunAuthorizationSummary } from '../../shared/contracts/run-ipc';
import type { HarnessToolRequest } from '../../shared/contracts/agent-edit';
import type { SessionRunRecord } from '../../shared/contracts/session-run-history';
import type { RunViewState } from './run-view';

type HarnessToolName = HarnessToolRequest['tool'];

/**
 * Pure projections for the P3-A workbench panels. The panel components render
 * these results; contract tests exercise them without React or Electron.
 */

export interface CapabilityCallView {
  callId: string;
  tool: HarnessToolName | null;
  state: RunToolCallState;
  code: string | null;
  seq: number;
  at: string;
}

/** Joins tool.requested / tool.result by main's callId, in seq order. */
export function capabilityCalls(events: RunEvent[]): CapabilityCallView[] {
  const calls = new Map<string, CapabilityCallView>();
  for (const event of events) {
    const body = event.body;
    if (body.type === 'tool.requested') {
      calls.set(body.callId, {
        callId: body.callId,
        tool: body.tool,
        state: 'requested',
        code: null,
        seq: event.seq,
        at: event.at,
      });
      continue;
    }
    if (body.type !== 'tool.result') continue;
    const existing = calls.get(body.callId);
    const code = body.result.status === 'succeeded' ? null : body.result.code;
    if (existing === undefined) {
      calls.set(body.callId, {
        callId: body.callId,
        tool: null,
        state: body.result.status,
        code,
        seq: event.seq,
        at: event.at,
      });
      continue;
    }
    existing.state = body.result.status;
    existing.code = code;
  }
  return [...calls.values()].sort((left, right) => left.seq - right.seq);
}

/**
 * Snapshot projection: the same call log without a target (targets live only
 * in main's context query and never enter the event wire).
 */
export function eventContextCalls(events: RunEvent[]): RunContextCall[] {
  return capabilityCalls(events).map((call) => ({
    callId: call.callId,
    tool: call.tool,
    target: null,
    state: call.state,
    code: call.code,
    at: call.at,
  }));
}

/**
 * Materials the panels may show. Main's context projection is authoritative
 * once it arrives; before that the authorization summary proves the approved
 * list, but nothing is presented as read.
 */
export function visibleMaterials(state: RunViewState): RunContextMaterial[] {
  if (state.context !== null) return state.context.materials;
  return approvedMaterials(state.authorization);
}

export function approvedMaterials(
  authorization: RunAuthorizationSummary | null,
): RunContextMaterial[] {
  if (authorization === null) return [];
  return authorization.materials.map((material) => ({
    path: material.path,
    bytes: material.bytes,
    sha256: material.sha256,
    state: 'approved' as const,
    reason: null,
    readAt: null,
  }));
}

const MATERIAL_STATE_TEXT: Record<RunMaterialState, string> = {
  approved: '待读取',
  read: '已读取',
  scanned: '已扫描',
  changed: '内容已变化',
  missing: '不可用',
};

export const materialStateText = (state: RunMaterialState): string =>
  MATERIAL_STATE_TEXT[state];

const MATERIAL_REASON_TEXT: Record<RunMaterialReason, string> = {
  CONTENT_NOT_ALLOWED: '文件内容已变更，需重新授权',
  MATERIAL_NOT_ALLOWED: '文件不在授权范围内',
  PATH_UNAVAILABLE: '路径不存在或不可读',
  PATH_TYPE_NOT_ALLOWED: '不是可读取的文本文件',
  LINK_NOT_ALLOWED: '不支持读取链接文件',
  SENSITIVE_PATH: '敏感路径已拦截',
  PATH_OUTSIDE_PROJECT: '路径超出工作区范围',
  INVALID_PATH: '路径无效',
  BINARY_CONTENT: '二进制文件，已跳过文本扫描',
  TRUNCATED: '超出单文件读取上限',
  READ_FAILED: '文件读取失败',
};

export const materialReasonText = (
  reason: RunMaterialReason | null,
  state?: RunMaterialState,
): string | null => {
  if (reason === null) return null;
  if (state === 'read' && reason === 'CONTENT_NOT_ALLOWED')
    return '读取后文件内容已变更，后续调用已拒绝';
  if (state === 'scanned' && reason === 'CONTENT_NOT_ALLOWED')
    return '扫描后文件内容已变更，后续调用已拒绝';
  return MATERIAL_REASON_TEXT[reason];
};

const CALL_STATE_TEXT: Record<RunToolCallState, string> = {
  requested: '请求中',
  succeeded: '已完成',
  rejected: '已拒绝',
  failed: '失败',
  cancelled: '已取消',
};

export const callStateText = (state: RunToolCallState): string =>
  CALL_STATE_TEXT[state];

/** Human copy for the fixed tool result codes; the raw code stays visible. */
const CALL_CODE_TEXT: Record<string, string> = {
  TOOL_NOT_ALLOWED: '工具未在允许列表中',
  INVALID_TOOL_REQUEST: '工具请求格式无效',
  INVALID_PATH: '路径无效',
  PROJECT_UNAVAILABLE: '项目不可用',
  PATH_UNAVAILABLE: '路径不存在或不可读',
  PATH_OUTSIDE_PROJECT: '路径超出工作区范围',
  LINK_NOT_ALLOWED: '不支持读取链接文件',
  PATH_TYPE_NOT_ALLOWED: '不是可读取的文本文件',
  SENSITIVE_PATH: '敏感路径已拦截',
  MATERIAL_NOT_ALLOWED: '文件不在授权范围内',
  CONTENT_NOT_ALLOWED: '内容已变更，需重新授权',
  BUDGET_EXCEEDED: '超出调用预算',
  TOOL_FAILED: '工具执行失败',
  CANCELLED: '已取消',
};

export const callCodeText = (code: string): string =>
  CALL_CODE_TEXT[code] ?? code;

export const TOOL_LABELS: Record<HarnessToolName, string> = {
  edit_file: '修改文本',
  read_file: '读取文件',
  list_directory: '列目录',
  search_in_files: '搜索文本',
};

export const toolLabel = (tool: HarnessToolName | null): string =>
  tool === null ? '未知工具' : TOOL_LABELS[tool];

/** `2026-10-27T10:00:00.000Z` -> `10:00:00`. */
export const formatUtcTime = (iso: string): string =>
  iso.replace('T', ' ').slice(11, 19);

/** Shared run-identity label used by RunDetailPanels and RunOutputs. */
export function formatRunIdentity(
  runId: string,
  revision: number | null,
  status?: string | null,
): string {
  const base = `运行 ${runId} · 修订 ${String(revision ?? '—')}`;
  return status === undefined ? base : `${base} · ${status ?? '未运行'}`;
}

/**
 * True when the session started a newer run than the one the persisted summary
 * describes. The summary then belongs to an earlier run, and the panel must say
 * so instead of presenting it as the latest result (Issue #17, restart).
 */
export function snapshotOutOfDate(session: {
  runRevision: number;
  lastRunView: RunSnapshot | null;
}): boolean {
  const snapshot = session.lastRunView;
  if (snapshot === null) return false;
  return session.runRevision > snapshot.identity.revision;
}

/** A run was started in this session but left no terminal summary. */
export function runSummaryMissing(session: {
  runRevision: number;
  lastRunView: RunSnapshot | null;
  runHistory?: readonly SessionRunRecord[];
}): boolean {
  return (
    (session.runRevision > 0 || (session.runHistory?.length ?? 0) > 0) &&
    session.lastRunView === null
  );
}
