import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type Dispatch,
} from 'react';
import type { ProjectSummary } from '../../shared/contracts/catalog';
import type { ThemePreference } from '../../shared/contracts/settings';
import type {
  PanelId,
  Session,
  SessionId,
  SessionWorkspaceState,
} from '../../shared/contracts/session-workspace';
import {
  filterPaletteCommands,
  prioritizeInboxItems,
  type InboxItem,
  type InboxPhase,
  type PaletteCommand,
} from '../state/command-palette';
import { shouldIgnoreComposerShortcut } from '../state/composer-commands';
import {
  INBOX_ANCHOR_SELECTOR,
  focusFirstPopoverControl,
  focusInboxAnchor,
  shouldRestorePopoverFocus,
} from '../state/overlay-focus';
import type { RunViewState } from '../state/run-view';
import type { SessionWorkspaceAction } from '../state/session-workspace-reducer';
import { createTriageUndoSnapshot, triageStatusOf } from '../state/triage';
import {
  projectCoverKind,
  relativeTime,
  sessionStatusView,
} from './library-model';
import {
  V22_COVER_TINT,
  V22Icon,
  workspaceMonogram,
  type V22IconName,
} from './V22Primitives';
import '../styles/v22-overlays.css';

export interface V22Toast {
  readonly id: string;
  readonly text: string;
  readonly tone: 'neutral' | 'ok' | 'warn';
  readonly actionLabel?: string;
  readonly onAction?: () => void;
}

export interface RealInboxEntry extends InboxItem {
  readonly session: Session;
  readonly reason: string | null;
  readonly dotTone: 'run' | 'ok' | 'warn' | 'bad' | 'neutral' | 'local';
}

function sessionInboxState(
  session: Session,
  run: RunViewState,
): {
  phase: InboxPhase;
  reason: string | null;
  dotTone: RealInboxEntry['dotTone'];
} {
  if (run.phase === 'authorizing') {
    return { phase: 'permission', reason: '等待运行授权', dotTone: 'warn' };
  }
  if (run.phase === 'stopping' || run.status === 'stopping') {
    return { phase: 'stopping', reason: '正在停止运行', dotTone: 'run' };
  }
  if (run.status === 'starting' || run.status === 'running') {
    return { phase: 'running', reason: '运行进行中', dotTone: 'run' };
  }
  if (
    run.status === 'failed' ||
    (run.runId === null && session.lastRunView?.status === 'failed')
  ) {
    return {
      phase: 'denied',
      reason: '上次运行失败',
      dotTone: 'bad',
    };
  }
  if (
    run.status === 'completed' ||
    (run.runId === null && session.lastRunView?.status === 'completed')
  ) {
    return { phase: 'applied', reason: null, dotTone: 'ok' };
  }
  if (
    run.status === 'stopped' ||
    (run.runId === null && session.lastRunView?.status === 'stopped')
  ) {
    return { phase: 'stopped', reason: null, dotTone: 'neutral' };
  }
  return { phase: 'empty', reason: null, dotTone: 'neutral' };
}

export function buildPrioritizedInbox(
  sessions: readonly Session[],
  getRun: (sessionId: SessionId) => RunViewState,
): {
  readonly attention: readonly RealInboxEntry[];
  readonly snoozed: readonly RealInboxEntry[];
} {
  const candidates: RealInboxEntry[] = [];
  for (const session of sessions) {
    const triageState = triageStatusOf(session);
    const derived = sessionInboxState(session, getRun(session.id));
    if (
      triageState === 'snoozed' ||
      (triageState === 'active' && derived.reason !== null)
    ) {
      candidates.push({
        id: session.id,
        phase: derived.phase,
        triageState,
        updatedAt: session.lastActivityAt ?? 0,
        session,
        reason: derived.reason,
        dotTone: derived.dotTone,
      });
    }
  }
  return prioritizeInboxItems(candidates);
}

const GROUP_TITLES: Record<PaletteCommand['group'], string> = {
  threads: '切换线程',
  navigation: '视图与历史',
  inspector: '检查器面板',
  workspace: '新建线程',
};

interface ResolvedPaletteCommand extends PaletteCommand {
  readonly icon?: V22IconName;
  readonly kbd?: string;
  readonly badge?: {
    readonly code: string;
    readonly bg: string;
    readonly ink: string;
  };
  readonly execute: () => void;
}

export function CommandPalette({
  open,
  suppressFocusRestore = false,
  state,
  projects,
  readOnlyProjectIds,
  sidebarCollapsed,
  canGoBack,
  canGoForward,
  onClose,
  onToggleSidebar,
  onNavBack,
  onNavForward,
  onOpenSession,
  onOpenTab,
  onCreateSession,
  onOpenInspectorPanel,
  onToggleInspector,
  currentTheme,
  onSetTheme,
  onToast,
}: {
  open: boolean;
  suppressFocusRestore?: boolean;
  state: SessionWorkspaceState;
  projects: readonly ProjectSummary[];
  readOnlyProjectIds: readonly string[];
  sidebarCollapsed: boolean;
  canGoBack: boolean;
  canGoForward: boolean;
  onClose: (suppressRestore?: boolean) => void;
  onToggleSidebar: () => void;
  onNavBack: () => void;
  onNavForward: () => void;
  onOpenSession: (id: SessionId) => void;
  onOpenTab: (tabId: 'library' | 'settings') => void;
  onCreateSession: (project: ProjectSummary) => void;
  onOpenInspectorPanel: (sessionId: SessionId, panel: PanelId) => void;
  onToggleInspector: (sessionId: SessionId) => void;
  currentTheme?: ThemePreference;
  onSetTheme?: (theme: ThemePreference) => void;
  onToast: (text: string, tone?: V22Toast['tone']) => void;
}): React.JSX.Element | null {
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const wasOpenRef = useRef(false);
  const suppressFocusRestoreRef = useRef(false);

  useEffect(() => {
    if (open && !wasOpenRef.current) {
      suppressFocusRestoreRef.current = false;
      previousFocusRef.current =
        document.activeElement instanceof HTMLElement
          ? document.activeElement
          : null;
      searchInputRef.current?.focus();
    } else if (!open && wasOpenRef.current) {
      if (
        !suppressFocusRestoreRef.current &&
        !suppressFocusRestore &&
        previousFocusRef.current?.isConnected
      ) {
        previousFocusRef.current.focus();
      }
      suppressFocusRestoreRef.current = false;
      previousFocusRef.current = null;
    }
    wasOpenRef.current = open;
  }, [open, suppressFocusRestore]);

  if (!open) return null;

  return (
    <CommandPaletteDialog
      searchInputRef={searchInputRef}
      state={state}
      projects={projects}
      readOnlyProjectIds={readOnlyProjectIds}
      sidebarCollapsed={sidebarCollapsed}
      canGoBack={canGoBack}
      canGoForward={canGoForward}
      onClose={(suppressRestore = false) => {
        if (suppressRestore) suppressFocusRestoreRef.current = true;
        onClose(suppressRestore);
      }}
      onToggleSidebar={onToggleSidebar}
      onNavBack={onNavBack}
      onNavForward={onNavForward}
      onOpenSession={onOpenSession}
      onOpenTab={onOpenTab}
      onCreateSession={onCreateSession}
      onOpenInspectorPanel={onOpenInspectorPanel}
      onToggleInspector={onToggleInspector}
      currentTheme={currentTheme}
      onSetTheme={onSetTheme}
      onToast={onToast}
    />
  );
}

function CommandPaletteDialog({
  searchInputRef,
  state,
  projects,
  readOnlyProjectIds,
  sidebarCollapsed,
  canGoBack,
  canGoForward,
  onClose,
  onToggleSidebar,
  onNavBack,
  onNavForward,
  onOpenSession,
  onOpenTab,
  onCreateSession,
  onOpenInspectorPanel,
  onToggleInspector,
  currentTheme,
  onSetTheme,
  onToast,
}: {
  searchInputRef: React.RefObject<HTMLInputElement | null>;
  state: SessionWorkspaceState;
  projects: readonly ProjectSummary[];
  readOnlyProjectIds: readonly string[];
  sidebarCollapsed: boolean;
  canGoBack: boolean;
  canGoForward: boolean;
  onClose: (suppressRestore?: boolean) => void;
  onToggleSidebar: () => void;
  onNavBack: () => void;
  onNavForward: () => void;
  onOpenSession: (id: SessionId) => void;
  onOpenTab: (tabId: 'library' | 'settings') => void;
  onCreateSession: (project: ProjectSummary) => void;
  onOpenInspectorPanel: (sessionId: SessionId, panel: PanelId) => void;
  onToggleInspector: (sessionId: SessionId) => void;
  currentTheme?: ThemePreference;
  onSetTheme?: (theme: ThemePreference) => void;
  onToast: (text: string, tone?: V22Toast['tone']) => void;
}): React.JSX.Element {
  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const listboxId = useId();
  const listRef = useRef<HTMLDivElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);

  useEffect(() => {
    closeRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (shouldIgnoreComposerShortcut(event)) return;
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        closeRef.current(false);
        return;
      }
      if (event.key === 'Tab') {
        const container = dialogRef.current;
        if (!container) return;
        const focusables = Array.from(
          container.querySelectorAll<HTMLElement>(
            'button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])',
          ),
        ).filter((el) => el.offsetParent !== null);
        if (focusables.length === 0) {
          event.preventDefault();
          return;
        }
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        const active = document.activeElement;
        if (event.shiftKey) {
          if (!active || active === first || !container.contains(active)) {
            event.preventDefault();
            last?.focus();
          }
        } else if (!active || active === last || !container.contains(active)) {
          event.preventDefault();
          first?.focus();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => {
      window.removeEventListener('keydown', onKeyDown, true);
    };
  }, []);

  const activeSession = useMemo(
    () => state.sessions.find((session) => session.id === state.activeTabId),
    [state.activeTabId, state.sessions],
  );

  const commands = useMemo<readonly ResolvedPaletteCommand[]>(() => {
    const readOnlySet = new Set(readOnlyProjectIds);
    const list: ResolvedPaletteCommand[] = [];

    for (const session of state.sessions) {
      if (session.id === activeSession?.id) continue;
      const tint = V22_COVER_TINT[projectCoverKind(session.project)];
      const status = sessionStatusView(session);
      list.push({
        id: `thread-${session.id}`,
        group: 'threads',
        label: session.title,
        hint: `${session.project.name} · ${status.label}`,
        keywords: [session.project.name, triageStatusOf(session), '线程'],
        badge: {
          code: workspaceMonogram(session.project.name),
          bg: tint.bg,
          ink: tint.ink,
        },
        execute: () => {
          onOpenSession(session.id);
          onClose(true);
        },
      });
    }

    list.push({
      id: 'nav-home',
      group: 'navigation',
      label: '返回主页',
      hint: '工作区首页',
      keywords: ['home', 'library', '主页'],
      icon: 'home',
      kbd: 'Alt 0',
      execute: () => {
        onOpenTab('library');
        onClose(true);
      },
    });
    if (canGoBack) {
      list.push({
        id: 'nav-back',
        group: 'navigation',
        label: '历史后退',
        keywords: ['back', '后退'],
        icon: 'left',
        kbd: 'Alt ←',
        execute: () => {
          onNavBack();
          onClose(true);
        },
      });
    }
    if (canGoForward) {
      list.push({
        id: 'nav-forward',
        group: 'navigation',
        label: '历史前进',
        keywords: ['forward', '前进'],
        icon: 'right',
        kbd: 'Alt →',
        execute: () => {
          onNavForward();
          onClose(true);
        },
      });
    }
    list.push({
      id: 'nav-sidebar',
      group: 'navigation',
      label: sidebarCollapsed ? '展开侧栏' : '收起侧栏',
      keywords: ['sidebar', '侧栏'],
      icon: 'sidebar',
      kbd: 'Ctrl B',
      execute: () => {
        onToggleSidebar();
        onClose();
      },
    });
    list.push({
      id: 'nav-settings',
      group: 'navigation',
      label: '打开设置',
      hint: '偏好与快捷键',
      keywords: ['settings', '偏好', '设置'],
      icon: 'gear',
      kbd: 'Alt ,',
      execute: () => {
        onOpenTab('settings');
        onClose(true);
      },
    });
    if (onSetTheme) {
      const themeCommands: readonly {
        id: string;
        theme: ThemePreference;
        label: string;
        toast: string;
        keywords: readonly string[];
      }[] = [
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
      for (const item of themeCommands) {
        list.push({
          id: item.id,
          group: 'navigation',
          label: item.label,
          hint: currentTheme === item.theme ? '当前' : undefined,
          keywords: item.keywords,
          icon: 'sparkle',
          execute: () => {
            onSetTheme(item.theme);
            onToast(item.toast, 'ok');
            onClose();
          },
        });
      }
    }

    if (activeSession) {
      const surfaces: {
        panel: PanelId;
        label: string;
        icon: V22IconName;
        kw: string[];
      }[] = [
        {
          panel: 'diff',
          label: '检查器：改动 Diff',
          icon: 'diff',
          kw: ['diff', '改动'],
        },
        {
          panel: 'outputs',
          label: '检查器：产物 / 预览',
          icon: 'eye',
          kw: ['outputs', 'preview', '预览', '产物'],
        },
        {
          panel: 'context',
          label: '检查器：上下文',
          icon: 'layers',
          kw: ['context', '上下文'],
        },
        {
          panel: 'runlog',
          label: '检查器：运行日志',
          icon: 'logs',
          kw: ['runlog', 'logs', '运行日志'],
        },
        {
          panel: 'capabilities',
          label: '检查器：能力与授权',
          icon: 'bolt',
          kw: ['capabilities', '能力', '授权'],
        },
      ];
      for (const item of surfaces) {
        list.push({
          id: `inspector-${item.panel}`,
          group: 'inspector',
          label: item.label,
          keywords: item.kw,
          icon: item.icon,
          execute: () => {
            onOpenInspectorPanel(activeSession.id, item.panel);
            onClose(true);
          },
        });
      }
      list.push({
        id: 'inspector-toggle',
        group: 'inspector',
        label: '展开 / 收起右侧检查器',
        keywords: ['inspector', '检查器'],
        icon: 'panel',
        kbd: 'Ctrl I',
        execute: () => {
          onToggleInspector(activeSession.id);
          onClose();
        },
      });
    }

    for (const project of projects) {
      const isReadOnly = readOnlySet.has(project.id);
      list.push({
        id: `workspace-new-${project.id}`,
        group: 'workspace',
        label: `在 ${project.name} 新建线程`,
        hint: isReadOnly ? '只读工作区' : '新建会话',
        keywords: [project.name, ...project.technologies, '新建'],
        icon: isReadOnly ? 'lock' : 'compose',
        execute: () => {
          onCreateSession(project);
          onToast(`已在 ${project.name} 新建线程`, 'ok');
          onClose(true);
        },
      });
    }

    return filterPaletteCommands(list, query);
  }, [
    activeSession,
    canGoBack,
    canGoForward,
    currentTheme,
    onClose,
    onCreateSession,
    onNavBack,
    onNavForward,
    onOpenInspectorPanel,
    onOpenSession,
    onOpenTab,
    onSetTheme,
    onToast,
    onToggleInspector,
    onToggleSidebar,
    projects,
    readOnlyProjectIds,
    sidebarCollapsed,
    state.sessions,
    query,
  ]);

  const groupedCommands = useMemo(() => {
    const groups: {
      group: PaletteCommand['group'];
      items: { command: ResolvedPaletteCommand; index: number }[];
    }[] = [];
    commands.forEach((command, index) => {
      const current = groups.at(-1);
      if (current?.group === command.group) {
        current.items.push({ command, index });
      } else {
        groups.push({ group: command.group, items: [{ command, index }] });
      }
    });
    return groups;
  }, [commands]);

  const hasResults = commands.length > 0;
  const activeIndex = Math.min(selectedIndex, Math.max(0, commands.length - 1));
  const activeCommand = commands[activeIndex];
  const activeOptionId = activeCommand
    ? `${listboxId}-opt-${activeCommand.id}`
    : undefined;

  useEffect(() => {
    listRef.current
      ?.querySelector('[aria-selected="true"]')
      ?.scrollIntoView({ block: 'nearest' });
  }, [activeIndex, query]);

  return (
    <div
      className="v22-palette-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label="命令面板"
        className="v22-palette"
      >
        <div className="v22-palette__search">
          <V22Icon
            name="search"
            size={15}
            className="v22-palette__search-icon"
          />
          <input
            ref={searchInputRef}
            type="text"
            role="combobox"
            aria-expanded={hasResults}
            aria-controls={hasResults ? listboxId : undefined}
            aria-autocomplete="list"
            aria-activedescendant={activeOptionId}
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setSelectedIndex(0);
            }}
            aria-label="搜索命令或线程"
            placeholder="搜索命令或线程…"
            onKeyDown={(event) => {
              if (shouldIgnoreComposerShortcut(event.nativeEvent)) return;
              if (event.key === 'ArrowDown') {
                event.preventDefault();
                setSelectedIndex((current) =>
                  Math.min(commands.length - 1, current + 1),
                );
              } else if (event.key === 'ArrowUp') {
                event.preventDefault();
                setSelectedIndex((current) => Math.max(0, current - 1));
              } else if (event.key === 'Enter') {
                event.preventDefault();
                commands[activeIndex]?.execute();
              } else if (event.key === 'Escape') {
                event.preventDefault();
                event.stopPropagation();
                onClose();
              }
            }}
          />
          <kbd className="v22-kbd">Esc</kbd>
        </div>

        {hasResults ? (
          <div
            id={listboxId}
            ref={listRef}
            role="listbox"
            aria-label="命令与线程选项"
            className="v22-palette__list"
          >
            {groupedCommands.map(({ group, items }) => {
              const groupLabelId = `${listboxId}-group-${group}`;
              return (
                <div key={group} role="group" aria-labelledby={groupLabelId}>
                  <div
                    id={groupLabelId}
                    role="presentation"
                    className="v22-palette__group"
                  >
                    {GROUP_TITLES[group]}
                  </div>
                  {items.map(({ command, index }) => {
                    const selected = index === activeIndex;
                    const optionId = `${listboxId}-opt-${command.id}`;
                    return (
                      <button
                        key={command.id}
                        id={optionId}
                        type="button"
                        role="option"
                        aria-selected={selected}
                        className={
                          'v22-palette__item' +
                          (selected ? ' v22-palette__item--selected' : '')
                        }
                        onMouseMove={() => {
                          if (activeIndex !== index) setSelectedIndex(index);
                        }}
                        onClick={() => {
                          command.execute();
                        }}
                      >
                        {command.badge ? (
                          <span
                            className="v22-ws-badge"
                            style={
                              {
                                '--v22-badge-bg': command.badge.bg,
                                '--v22-badge-ink': command.badge.ink,
                              } as CSSProperties
                            }
                            aria-hidden="true"
                          >
                            {command.badge.code}
                          </span>
                        ) : (
                          <V22Icon
                            name={command.icon ?? 'chevron'}
                            size={14}
                            className="v22-palette__item-icon"
                          />
                        )}
                        <span className="v22-palette__item-label">
                          {command.label}
                        </span>
                        {command.hint ? (
                          <span className="v22-palette__item-hint">
                            {command.hint}
                          </span>
                        ) : null}
                        <span className="v22-spacer" />
                        {command.kbd ? (
                          <kbd className="v22-kbd">{command.kbd}</kbd>
                        ) : null}
                      </button>
                    );
                  })}
                </div>
              );
            })}
          </div>
        ) : (
          <div ref={listRef} className="v22-palette__list">
            <div className="v22-palette__empty" role="status">
              没有匹配的命令或线程
            </div>
          </div>
        )}

        <div className="v22-palette__footer">
          <span>
            <kbd className="v22-kbd">↑↓</kbd> 选择
          </span>
          <span>
            <kbd className="v22-kbd">Enter</kbd> 执行
          </span>
          <span>
            <kbd className="v22-kbd">Esc</kbd> 关闭
          </span>
          <span className="v22-spacer" />
          <span className="v22-palette__count">{commands.length} 项</span>
        </div>
      </div>
    </div>
  );
}

export function InboxPopover({
  open,
  attention,
  snoozed,
  sidebarCollapsed,
  dispatch,
  onClose,
  onToast,
}: {
  open: boolean;
  attention: readonly RealInboxEntry[];
  snoozed: readonly RealInboxEntry[];
  sidebarCollapsed: boolean;
  dispatch: Dispatch<SessionWorkspaceAction>;
  onClose: () => void;
  onToast: (
    text: string,
    tone?: V22Toast['tone'],
    options?: Pick<V22Toast, 'actionLabel' | 'onAction'>,
  ) => void;
}): React.JSX.Element | null {
  const ref = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);

  useEffect(() => {
    closeRef.current = onClose;
  }, [onClose]);

  const closeAndRestoreFocus = (): void => {
    closeRef.current();
    focusInboxAnchor();
  };

  useEffect(() => {
    if (!open) return;
    focusFirstPopoverControl(ref.current);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onMouseDown = (event: MouseEvent): void => {
      const target = event.target;
      const node = target instanceof Node ? target : null;
      const element = target instanceof Element ? target : null;
      if (
        !ref.current?.contains(node) &&
        !element?.closest(INBOX_ANCHOR_SELECTOR)
      ) {
        const restoreFocus = shouldRestorePopoverFocus(
          ref.current,
          document.activeElement,
        );
        closeRef.current();
        if (restoreFocus) focusInboxAnchor();
      }
    };
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        closeRef.current();
        focusInboxAnchor();
      }
    };
    window.addEventListener('mousedown', onMouseDown);
    window.addEventListener('keydown', onKeyDown, true);
    return () => {
      window.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('keydown', onKeyDown, true);
    };
  }, [open]);

  if (!open) return null;

  const leftOffset = sidebarCollapsed ? 12 : 72;

  return (
    <div
      ref={ref}
      role="dialog"
      aria-label="收件箱"
      className="v22-inbox"
      style={{ left: `${String(leftOffset)}px` }}
    >
      <header className="v22-inbox__header">
        <V22Icon name="bell" size={14} className="v22-inbox__bell" />
        <h2>收件箱</h2>
        <span className="v22-inbox__count">{attention.length} 项等你处理</span>
        <span className="v22-spacer" />
        <button
          type="button"
          className="v22-icon-btn v22-icon-btn--sm"
          aria-label="关闭收件箱"
          onClick={closeAndRestoreFocus}
        >
          <V22Icon name="x" size={12} />
        </button>
      </header>

      <div className="v22-inbox__body">
        {attention.length > 0 ? (
          <div className="v22-inbox__section-head">等你处理</div>
        ) : null}
        {attention.length === 0 ? (
          <div className="v22-inbox__empty">暂无待处理事项</div>
        ) : (
          <ul className="v22-inbox__list" aria-label="等你处理">
            {attention.map((entry) => {
              const { session } = entry;
              const tint = V22_COVER_TINT[projectCoverKind(session.project)];
              return (
                <li key={session.id} className="v22-inbox__row">
                  <button
                    type="button"
                    className="v22-inbox__item"
                    onClick={() => {
                      dispatch({ type: 'OPEN_SESSION', id: session.id });
                      closeAndRestoreFocus();
                    }}
                  >
                    <span
                      className="v22-ws-badge"
                      style={
                        {
                          '--v22-badge-bg': tint.bg,
                          '--v22-badge-ink': tint.ink,
                        } as CSSProperties
                      }
                      aria-hidden="true"
                    >
                      {workspaceMonogram(session.project.name)}
                    </span>
                    <span className="v22-inbox__item-copy">
                      <span className="v22-inbox__item-top">
                        <span className="v22-inbox__item-title">
                          {session.title}
                        </span>
                        <span className="v22-inbox__item-time">
                          {relativeTime(session.lastActivityAt)}
                        </span>
                      </span>
                      <span
                        className="v22-inbox__item-reason"
                        data-tone={entry.dotTone}
                      >
                        <span className="v22-status-dot" aria-hidden="true" />
                        <span>{entry.reason}</span>
                      </span>
                      <span className="v22-inbox__item-ws">
                        {session.project.name}
                      </span>
                    </span>
                  </button>
                  <button
                    type="button"
                    className="v22-inbox__snooze"
                    aria-label={`暂缓 ${session.title}`}
                    onClick={() => {
                      const snapshot = createTriageUndoSnapshot(session);
                      dispatch({
                        type: 'SET_SESSION_TRIAGE',
                        id: session.id,
                        status: 'snoozed',
                      });
                      onToast(`已暂缓 ${session.title}`, 'neutral', {
                        actionLabel: '撤回',
                        onAction: () => {
                          dispatch({ type: 'UNDO_TRIAGE', snapshot });
                        },
                      });
                    }}
                  >
                    暂缓
                  </button>
                </li>
              );
            })}
          </ul>
        )}

        {snoozed.length > 0 ? (
          <>
            <div className="v22-inbox__section-head">
              已暂缓 · {snoozed.length}
            </div>
            <ul className="v22-inbox__list" aria-label="已暂缓">
              {snoozed.map((entry) => (
                <li key={entry.id} className="v22-inbox__snoozed-row">
                  <V22Icon
                    name="alarm"
                    size={12}
                    className="v22-inbox__snoozed-icon"
                  />
                  <button
                    type="button"
                    className="v22-inbox__snoozed-title"
                    onClick={() => {
                      dispatch({ type: 'OPEN_SESSION', id: entry.session.id });
                      closeAndRestoreFocus();
                    }}
                  >
                    {entry.session.title}
                  </button>
                  <button
                    type="button"
                    className="v22-inbox__wake"
                    aria-label={`现在唤醒 ${entry.session.title}`}
                    onClick={() => {
                      const snapshot = createTriageUndoSnapshot(entry.session);
                      dispatch({
                        type: 'SET_SESSION_TRIAGE',
                        id: entry.session.id,
                        status: 'active',
                      });
                      onToast(`已唤醒 ${entry.session.title}`, 'ok', {
                        actionLabel: '撤回',
                        onAction: () => {
                          dispatch({ type: 'UNDO_TRIAGE', snapshot });
                        },
                      });
                    }}
                  >
                    现在唤醒
                  </button>
                </li>
              ))}
            </ul>
          </>
        ) : null}
      </div>
    </div>
  );
}

export function Toasts({
  toasts,
  onDismiss,
}: {
  toasts: readonly V22Toast[];
  onDismiss: (id: string) => void;
}): React.JSX.Element | null {
  if (toasts.length === 0) return null;
  return (
    <div role="region" aria-label="通知" className="v22-toasts">
      {toasts.map((toast) => (
        <div key={toast.id} role="status" className="v22-toast">
          <V22Icon
            name={
              toast.tone === 'ok'
                ? 'check'
                : toast.tone === 'warn'
                  ? 'alert'
                  : 'info'
            }
            size={14}
            className={`v22-toast__icon v22-toast__icon--${toast.tone}`}
          />
          <p className="v22-toast__text">{toast.text}</p>
          {toast.actionLabel && toast.onAction ? (
            <button
              type="button"
              className="v22-toast__action"
              onClick={() => {
                toast.onAction?.();
                onDismiss(toast.id);
              }}
            >
              {toast.actionLabel}
            </button>
          ) : null}
          <button
            type="button"
            className="v22-icon-btn v22-icon-btn--sm"
            aria-label="关闭通知"
            onClick={() => {
              onDismiss(toast.id);
            }}
          >
            <V22Icon name="x" size={11} />
          </button>
        </div>
      ))}
    </div>
  );
}
