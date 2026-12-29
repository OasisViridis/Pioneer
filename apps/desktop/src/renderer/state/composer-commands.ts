import type { InspectorSurface } from './inspector-state';
import type { RuntimeMode } from '../../shared/contracts/workspace';

export type SlashCommandKind = 'panel' | 'permission' | 'thread' | 'terminal';

export type ComposerSlashCommandId =
  | 'panel.diff'
  | 'panel.preview'
  | 'panel.outputs'
  | 'panel.logs'
  | 'panel.context'
  | 'panel.capabilities'
  | 'terminal.toggle'
  | 'permission.full_access'
  | 'permission.auto'
  | 'permission.approval_required'
  | 'thread.branch';

export interface SlashCommand {
  readonly id: ComposerSlashCommandId;
  readonly command: string;
  readonly label: string;
  readonly kind: SlashCommandKind;
  readonly surface?: InspectorSurface;
  readonly runtimeMode?: RuntimeMode;
  readonly action?: 'branch' | 'terminal';
}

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
    label: '打开工作区文件预览',
    kind: 'panel',
    surface: 'preview',
  },
  {
    id: 'panel.outputs',
    command: '/文件',
    label: '打开工作区文件列表',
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
    label: '查看工作区与上下文用量',
    kind: 'panel',
    surface: 'context',
  },
  {
    id: 'panel.capabilities',
    command: '/能力',
    label: '查看驱动与能力',
    kind: 'panel',
    surface: 'capabilities',
  },
  {
    id: 'terminal.toggle',
    command: '/终端',
    label: '展开或收起工作区终端 (Ctrl+J)',
    kind: 'terminal',
    action: 'terminal',
  },
  {
    id: 'permission.full_access',
    command: '/完全访问',
    label: '切到完全访问模式',
    kind: 'permission',
    runtimeMode: 'full-access',
  },
  {
    id: 'permission.auto',
    command: '/自动审查',
    label: '切到自动审查模式',
    kind: 'permission',
    runtimeMode: 'auto',
  },
  {
    id: 'permission.approval_required',
    command: '/逐次询问',
    label: '切到逐次询问模式',
    kind: 'permission',
    runtimeMode: 'approval-required',
  },
  {
    id: 'thread.branch',
    command: '/分叉',
    label: '从当前线程分叉出新线程',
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
  used: number,
  budget: number,
): ContextRingUsage {
  const safeUsed = Number.isFinite(used) ? Math.max(0, used) : 0;
  if (!Number.isFinite(budget) || budget <= 0) {
    const full = safeUsed > 0;
    return { percent: full ? 100 : 0, warn: full };
  }
  const raw = Math.min(100, Math.max(0, (safeUsed / budget) * 100));
  const percent = Math.round(raw);
  return { percent, warn: percent >= CONTEXT_RING_WARN_PERCENT };
}

export function shouldIgnoreComposerShortcut(event: {
  isComposing?: boolean;
  keyCode?: number;
}): boolean {
  return event.isComposing === true || event.keyCode === 229;
}
