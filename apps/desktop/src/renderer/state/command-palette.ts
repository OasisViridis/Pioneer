import type { ThemePreference } from '../../shared/contracts/settings';

export type PaletteCommandGroup =
  'threads' | 'navigation' | 'inspector' | 'workspace';

export const PALETTE_GROUP_ORDER: readonly PaletteCommandGroup[] = [
  'threads',
  'navigation',
  'inspector',
  'workspace',
];

export interface PaletteCommand {
  readonly id: string;
  readonly group: PaletteCommandGroup;
  readonly label: string;
  readonly hint?: string | null;
  readonly keywords?: readonly string[];
}

export type InboxPhase =
  | 'empty'
  | 'running'
  | 'permission'
  | 'denied'
  | 'stopping'
  | 'stopped'
  | 'applied'
  | 'verifying'
  | 'verified'
  | 'delivered';

export type InboxTriageState = 'active' | 'snoozed' | 'settled';

export interface InboxItem {
  readonly id: string;
  readonly phase: InboxPhase;
  readonly triageState: InboxTriageState;
  readonly updatedAt: number;
}

export interface PrioritizedInbox<T extends InboxItem = InboxItem> {
  readonly attention: readonly T[];
  readonly snoozed: readonly T[];
}

export function matchesSearchTokens(
  query: string,
  fields: readonly (string | null | undefined)[],
): boolean {
  const tokens = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return true;
  const haystack = fields
    .filter((field): field is string => typeof field === 'string')
    .join(' ')
    .toLowerCase();
  return tokens.every((token) => haystack.includes(token));
}

function paletteGroupRank(group: string): number {
  const rank = (PALETTE_GROUP_ORDER as readonly string[]).indexOf(group);
  return rank < 0 ? PALETTE_GROUP_ORDER.length : rank;
}

export function filterPaletteCommands<T extends PaletteCommand>(
  commands: readonly T[],
  query: string,
): readonly T[] {
  const filtered = commands
    .map((command, index) => ({ command, index }))
    .filter(({ command }) =>
      matchesSearchTokens(query, [
        command.label,
        command.hint,
        command.id,
        ...(command.keywords ?? []),
      ]),
    );
  filtered.sort((left, right) => {
    const rankDifference =
      paletteGroupRank(left.command.group) -
      paletteGroupRank(right.command.group);
    return rankDifference !== 0 ? rankDifference : left.index - right.index;
  });
  return filtered.map(({ command }) => command);
}

export type PaletteToastTone = 'neutral' | 'ok' | 'warn';

export interface PaletteThemeCommand {
  readonly id: string;
  readonly theme: ThemePreference;
  readonly label: string;
  readonly toast: string;
  readonly keywords: readonly string[];
  readonly execute: () => void;
}

const THEME_COMMAND_SPECS: readonly Omit<PaletteThemeCommand, 'execute'>[] = [
  {
    id: 'theme-dark',
    theme: 'dark',
    label: '切换为深色模式',
    toast: '已切换为深色模式',
    keywords: ['theme', 'dark', '深色', '暗色', '主题'],
  },
  {
    id: 'theme-light',
    theme: 'light',
    label: '切换为浅色模式',
    toast: '已切换为浅色模式',
    keywords: ['theme', 'light', '浅色', '亮色', '主题'],
  },
  {
    id: 'theme-system',
    theme: 'system',
    label: '主题跟随系统',
    toast: '主题已设为跟随系统',
    keywords: ['theme', 'system', '自动', '跟随系统', '主题'],
  },
];

export function createPaletteThemeCommands(options: {
  onSetTheme: (theme: ThemePreference) => void;
  onToast: (text: string, tone?: PaletteToastTone) => void;
  onClose: (suppressRestore?: boolean) => void;
}): readonly PaletteThemeCommand[] {
  return THEME_COMMAND_SPECS.map((item) => ({
    ...item,
    execute: () => {
      options.onSetTheme(item.theme);
      options.onToast(item.toast, 'ok');
      options.onClose();
    },
  }));
}

export function inboxPriority(phase: InboxPhase): 1 | 2 | 3 {
  if (phase === 'permission' || phase === 'denied') return 1;
  if (phase === 'running' || phase === 'stopping') return 2;
  return 3;
}

export function prioritizeInboxItems<T extends InboxItem>(
  items: readonly T[],
): PrioritizedInbox<T> {
  const attention = items
    .map((item, index) => ({ item, index }))
    .filter(({ item }) => item.triageState === 'active')
    .sort((left, right) => {
      const priorityDifference =
        inboxPriority(left.item.phase) - inboxPriority(right.item.phase);
      if (priorityDifference !== 0) return priorityDifference;
      const leftTime = Number.isFinite(left.item.updatedAt)
        ? left.item.updatedAt
        : 0;
      const rightTime = Number.isFinite(right.item.updatedAt)
        ? right.item.updatedAt
        : 0;
      if (leftTime !== rightTime) return rightTime - leftTime;
      return left.index - right.index;
    })
    .map(({ item }) => item);
  const snoozed = items.filter((item) => item.triageState === 'snoozed');
  return { attention, snoozed };
}
