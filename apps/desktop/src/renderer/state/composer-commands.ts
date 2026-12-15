import type { InspectorSurface } from './inspector-state';

export type SlashCommandKind = 'panel' | 'permission' | 'thread';

export type ComposerSlashCommandId =
  | 'panel.diff'
  | 'panel.preview'
  | 'panel.outputs'
  | 'panel.logs'
  | 'panel.context'
  | 'panel.capabilities'
  | 'permission.read_only'
  | 'permission.workspace_write'
  | 'thread.branch';

export type EngineeringPermissionMode = 'read_only' | 'workspace_write';

export interface SlashCommand {
  readonly id: ComposerSlashCommandId;
  readonly command: string;
  readonly label: string;
  readonly kind: SlashCommandKind;
  readonly surface?: InspectorSurface;
  readonly permissionMode?: EngineeringPermissionMode;
  readonly action?: 'branch';
}

/**
 * Engineering build command palette. `/自动`, `/终端` and `/验收` from the
 * exhibition demo stay excluded: no auto-write, no shell execution and no
 * fabricated acceptance/deliver state machine.
 */
export const ENGINEERING_EXCLUDED_SLASH_COMMANDS = [
  '/自动',
  '/终端',
  '/验收',
] as const;

export const SLASH_COMMANDS: readonly SlashCommand[] = [
  {
    id: 'panel.diff',
    command: '/改动',
    label: '打开改动 Diff',
    kind: 'panel',
    surface: 'diff',
  },
  {
    id: 'panel.preview',
    command: '/预览',
    label: '打开产物预览',
    kind: 'panel',
    surface: 'preview',
  },
  {
    id: 'panel.outputs',
    command: '/产物',
    label: '打开产物预览',
    kind: 'panel',
    surface: 'preview',
  },
  {
    id: 'panel.logs',
    command: '/日志',
    label: '打开运行日志',
    kind: 'panel',
    surface: 'logs',
  },
  {
    id: 'panel.context',
    command: '/上下文',
    label: '管理上下文文件',
    kind: 'panel',
    surface: 'context',
  },
  {
    id: 'panel.capabilities',
    command: '/能力',
    label: '查看能力与授权',
    kind: 'panel',
    surface: 'capabilities',
  },
  {
    id: 'permission.read_only',
    command: '/只读',
    label: '权限切到只读',
    kind: 'permission',
    permissionMode: 'read_only',
  },
  {
    id: 'permission.workspace_write',
    command: '/写入前询问',
    label: '权限切到写入前询问',
    kind: 'permission',
    permissionMode: 'workspace_write',
  },
  {
    id: 'thread.branch',
    command: '/分叉',
    label: '从最近消息分叉出新线程',
    kind: 'thread',
    action: 'branch',
  },
];

export interface SlashTrigger {
  readonly kind: 'slash';
  readonly start: number;
  readonly end: number;
  readonly query: string;
  readonly commands: readonly SlashCommand[];
}

export interface MentionCandidate {
  readonly path: string;
  readonly summary?: string | null;
}

export interface MentionTrigger {
  readonly start: number;
  readonly end: number;
  readonly query: string;
}

export interface ContextRingUsage {
  readonly percent: number;
  readonly warn: boolean;
}

export const CONTEXT_RING_WARN_PERCENT = 80;

export function isSlashCommandExcluded(input: string): boolean {
  const token = input.trim().split(/\s+/)[0] ?? '';
  return (ENGINEERING_EXCLUDED_SLASH_COMMANDS as readonly string[]).includes(
    token,
  );
}

export function filterSlashCommands(query: string): readonly SlashCommand[] {
  const normalized = query.trim();
  if (normalized === '' || normalized === '/') return SLASH_COMMANDS;
  if (!normalized.startsWith('/')) return [];
  return SLASH_COMMANDS.filter((command) =>
    command.command.startsWith(normalized),
  );
}

export function resolveSlashCommand(input: string): SlashCommand | null {
  const token = input.trim().split(/\s+/)[0] ?? '';
  return SLASH_COMMANDS.find((command) => command.command === token) ?? null;
}

export function parseSlashTrigger(
  text: string,
  cursorIndex: number,
): SlashTrigger | null {
  if (text.includes('\n') || !text.startsWith('/')) return null;
  const cursor = Math.max(0, Math.min(text.length, cursorIndex));
  if (cursor === 0) return null;
  const query = text.slice(0, cursor);
  if (/\s/.test(query)) return null;
  const commands = filterSlashCommands(query);
  if (commands.length === 0) return null;
  return {
    kind: 'slash',
    start: 0,
    end: cursor,
    query,
    commands,
  };
}

export function parseMentionTrigger(
  text: string,
  cursorIndex: number,
): MentionTrigger | null {
  const cursor = Math.max(0, Math.min(text.length, cursorIndex));
  const before = text.slice(0, cursor);
  const start = before.lastIndexOf('@');
  if (start < 0) return null;
  if (start > 0 && !/\s/.test(text[start - 1] ?? '')) return null;
  const query = before.slice(start + 1);
  if (/\s/.test(query)) return null;
  return { start, end: cursor, query };
}

export function filterMentionCandidates<T extends MentionCandidate>(
  candidates: readonly T[],
  query: string,
): readonly T[] {
  const normalized = query.trim().replace(/^@/, '').toLowerCase();
  if (normalized === '') return candidates;
  return candidates.filter(
    (candidate) =>
      candidate.path.toLowerCase().includes(normalized) ||
      (candidate.summary ?? '').toLowerCase().includes(normalized),
  );
}

export function applyMentionSelection(
  text: string,
  trigger: MentionTrigger,
  path: string,
): string {
  const normalizedPath = path.trim().replace(/^@+/, '');
  const before = text.slice(0, trigger.start);
  const after = text.slice(trigger.end);
  const separator = after.length === 0 || !/^\s/.test(after) ? ' ' : '';
  return `${before}@${normalizedPath}${separator}${after}`;
}

export function computeContextRingUsage(
  usedBytes: number,
  budgetBytes: number,
): ContextRingUsage {
  const used = Number.isFinite(usedBytes) ? Math.max(0, usedBytes) : 0;
  if (!Number.isFinite(budgetBytes) || budgetBytes <= 0) {
    const full = used > 0;
    return { percent: full ? 100 : 0, warn: full };
  }
  const raw = Math.min(100, Math.max(0, (used / budgetBytes) * 100));
  const percent = Math.round(raw);
  return { percent, warn: percent >= CONTEXT_RING_WARN_PERCENT };
}

export function shouldIgnoreComposerShortcut(event: {
  isComposing?: boolean;
  keyCode?: number;
}): boolean {
  return event.isComposing === true || event.keyCode === 229;
}
