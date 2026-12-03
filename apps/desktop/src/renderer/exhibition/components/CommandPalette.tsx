import { useEffect, useMemo, useRef, useState } from 'react';
import type { Dispatch } from 'react';

import {
  SCENARIO_DEFINITIONS,
  getActiveSession,
  type DemoAction,
} from '../engine/reducer';
import type { DemoInspectorTab, DemoState } from '../engine/types';
import { Icon, type IconName } from './icons';

export interface CommandPaletteProps {
  open: boolean;
  state: DemoState;
  dispatch: Dispatch<DemoAction>;
  onClose: () => void;
  onOpenSettings?: () => void;
}

interface PaletteCommand {
  id: string;
  group: string;
  icon: IconName;
  label: string;
  meta: string;
  kbd?: string[];
  tone?: 'danger';
  keywords: string;
  run: () => void;
}

const INSPECTOR_TABS: readonly {
  tab: DemoInspectorTab;
  icon: IconName;
  label: string;
}[] = [
  { tab: 'changes', icon: 'diff', label: '检查器：改动 Diff' },
  { tab: 'preview', icon: 'preview', label: '检查器：预览' },
  { tab: 'deliver', icon: 'deliver', label: '检查器：验收交付' },
  { tab: 'context', icon: 'context', label: '检查器：上下文' },
  { tab: 'log', icon: 'log', label: '检查器：运行日志' },
  { tab: 'caps', icon: 'capability', label: '检查器：能力与授权' },
];

function PaletteDialog({
  state,
  dispatch,
  onClose,
  onOpenSettings,
}: Omit<CommandPaletteProps, 'open'>): React.JSX.Element {
  const [query, setQuery] = useState('');
  const [highlight, setHighlight] = useState(0);
  const [confirmReset, setConfirmReset] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      inputRef.current?.focus();
    }, 0);
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        event.preventDefault();
        if (confirmReset) {
          setConfirmReset(false);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [confirmReset, onClose]);

  const activeSession = getActiveSession(state);

  const commands = useMemo<PaletteCommand[]>(() => {
    const sessionSwitch: PaletteCommand[] = state.sessions.map((session) => {
      const workspace = state.workspaces.find(
        (candidate) => candidate.id === session.workspaceId,
      );
      return {
        id: `open-${session.id}`,
        group: '切换线程',
        icon: 'compose',
        label: session.title,
        meta: `${workspace?.name ?? '工作区'} · ${
          session.needsYouReason ?? session.lastActivityLabel
        }`,
        keywords: `thread session 线程 ${workspace?.name ?? ''}`,
        run: () => {
          dispatch({ type: 'OPEN_VIEW', view: session.id });
        },
      };
    });

    const splitSwitch: PaletteCommand[] = state.sessions.map((session) => {
      const workspace = state.workspaces.find(
        (candidate) => candidate.id === session.workspaceId,
      );
      return {
        id: `split-${session.id}`,
        group: '分屏并排打开',
        icon: 'split',
        label: `在分屏打开 · ${session.title}`,
        meta: `${workspace?.name ?? '工作区'} · 双栏并排`,
        keywords: `split 分屏 并排 多开 ${workspace?.name ?? ''}`,
        run: () => {
          dispatch({ type: 'OPEN_IN_SPLIT', view: session.id });
        },
      };
    });

    const workspaceControls: PaletteCommand[] = [
      {
        id: 'toggle-sidebar',
        group: '视图与分屏',
        icon: 'sidebar',
        label: state.sidebarCollapsed
          ? '展开左侧 Workflow 侧栏'
          : '收起左侧 Workflow 侧栏',
        meta: '侧栏开关',
        kbd: ['Ctrl', 'B'],
        keywords: 'sidebar 侧栏 折叠',
        run: () => {
          dispatch({ type: 'TOGGLE_SIDEBAR' });
        },
      },
      {
        id: 'open-posters',
        group: '视图与分屏',
        icon: 'posters',
        label: '返回海报墙首页',
        meta: '项目与工作区总览',
        kbd: ['Alt', '0'],
        keywords: 'home library 海报墙 首页',
        run: () => {
          dispatch({ type: 'OPEN_VIEW', view: 'library' });
        },
      },
    ];

    if (state.panes.length > 1) {
      workspaceControls.push(
        {
          id: 'swap-panes',
          group: '视图与分屏',
          icon: 'swap',
          label: '交换左右分屏位置',
          meta: '双栏布局',
          keywords: 'swap split 交换 分屏',
          run: () => {
            dispatch({ type: 'SWAP_PANES' });
          },
        },
        {
          id: 'close-pane',
          group: '视图与分屏',
          icon: 'close',
          label: '关闭当前分屏窗格',
          meta: '恢复单栏，保留线程记录',
          keywords: 'close pane 关闭 分屏',
          run: () => {
            dispatch({ type: 'CLOSE_PANE' });
          },
        },
      );
    }

    if (activeSession !== undefined) {
      workspaceControls.push(
        {
          id: 'toggle-inspector',
          group: '检查器与终端',
          icon: 'inspector',
          label: activeSession.inspectorOpen
            ? '关闭右侧检查器'
            : '打开右侧检查器',
          meta: activeSession.title,
          keywords: 'inspector 检查器 面板',
          run: () => {
            dispatch({
              type: 'TOGGLE_INSPECTOR',
              sessionId: activeSession.id,
            });
          },
        },
        {
          id: 'toggle-terminal',
          group: '检查器与终端',
          icon: 'terminal',
          label: activeSession.termOpen ? '收起底部终端' : '展开底部终端',
          meta: activeSession.title,
          kbd: ['Ctrl', 'J'],
          keywords: 'terminal 终端 console',
          run: () => {
            dispatch({
              type: 'TOGGLE_TERMINAL',
              sessionId: activeSession.id,
            });
          },
        },
        ...INSPECTOR_TABS.map<PaletteCommand>((entry) => ({
          id: `inspector-${entry.tab}`,
          group: '检查器与终端',
          icon: entry.icon,
          label: entry.label,
          meta: activeSession.title,
          keywords: `inspector ${entry.tab} ${entry.label}`,
          run: () => {
            dispatch({
              type: 'OPEN_INSPECTOR',
              tab: entry.tab,
              sessionId: activeSession.id,
            });
          },
        })),
      );
    }

    const createCommands: PaletteCommand[] = state.workspaces.map(
      (workspace) => ({
        id: `new-${workspace.id}`,
        group: '新建线程',
        icon: 'plus',
        label: `在 ${workspace.name} 新建线程`,
        meta: workspace.pathLabel,
        keywords: `new create 新建 ${workspace.technologies.join(' ')}`,
        run: () => {
          dispatch({ type: 'CREATE_SESSION', workspaceId: workspace.id });
        },
      }),
    );

    const scenarioCommands: PaletteCommand[] = SCENARIO_DEFINITIONS.map(
      (definition) => ({
        id: `scenario-${definition.id}`,
        group: '剧本演练',
        icon: 'replay',
        label: `重演 · ${definition.title}`,
        meta: definition.subtitle,
        keywords: `scenario 剧本 演练 ${definition.id}`,
        run: () => {
          dispatch({ type: 'PLAY_SCENARIO', scenarioId: definition.id });
        },
      }),
    );

    const systemCommands: PaletteCommand[] = [
      {
        id: 'open-settings',
        group: '系统与演示',
        icon: 'settings',
        label: '打开设置',
        meta: '动效、快捷键与演示速度',
        kbd: ['Alt', ','],
        keywords: 'settings 设置 偏好',
        run: () => {
          if (onOpenSettings) onOpenSettings();
          else dispatch({ type: 'OPEN_VIEW', view: 'settings' });
        },
      },
      {
        id: 'reset-all',
        group: '系统与演示',
        icon: 'reset',
        label: '重置所有演示数据',
        meta: '恢复初始剧本与工作区',
        tone: 'danger',
        keywords: 'reset 重置 恢复',
        run: () => {
          dispatch({ type: 'RESET_ALL' });
        },
      },
    ];

    return [
      ...sessionSwitch,
      ...splitSwitch,
      ...workspaceControls,
      ...createCommands,
      ...scenarioCommands,
      ...systemCommands,
    ];
  }, [activeSession, dispatch, onOpenSettings, state]);

  const filtered = useMemo(() => {
    const tokens = query
      .trim()
      .toLocaleLowerCase()
      .split(/\s+/)
      .filter(Boolean);
    if (tokens.length === 0) return commands;
    return commands.filter((command) => {
      const haystack =
        `${command.group} ${command.label} ${command.meta} ${command.keywords}`.toLocaleLowerCase();
      return tokens.every((token) => haystack.includes(token));
    });
  }, [commands, query]);

  const safeHighlight = Math.min(highlight, Math.max(filtered.length - 1, 0));
  const current = filtered[safeHighlight];

  useEffect(() => {
    if (!current) return;
    listRef.current
      ?.querySelector<HTMLElement>('[aria-selected="true"]')
      ?.scrollIntoView({ block: 'nearest' });
  }, [current]);

  const confirmResetAll = (): void => {
    dispatch({ type: 'RESET_ALL' });
    onClose();
  };

  const execute = (command: PaletteCommand): void => {
    if (command.id === 'reset-all') {
      setConfirmReset(true);
      return;
    }
    command.run();
    onClose();
  };

  return (
    <div
      className="pi-scrim"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
      role="presentation"
    >
      <div
        aria-labelledby="pi-palette-title"
        aria-modal="true"
        className="pi-palette"
        onKeyDown={(event) => {
          if (!(event.target instanceof HTMLInputElement)) return;
          if (event.key === 'ArrowDown') {
            event.preventDefault();
            setHighlight(
              filtered.length > 0 ? (safeHighlight + 1) % filtered.length : 0,
            );
          } else if (event.key === 'ArrowUp') {
            event.preventDefault();
            setHighlight(
              filtered.length > 0
                ? (safeHighlight - 1 + filtered.length) % filtered.length
                : 0,
            );
          } else if (event.key === 'Enter') {
            event.preventDefault();
            if (confirmReset) {
              confirmResetAll();
              return;
            }
            if (current) execute(current);
          }
        }}
        role="dialog"
      >
        <h2 className="pi-visually-hidden" id="pi-palette-title">
          命令面板
        </h2>
        <div className="pi-palette__field">
          <Icon name="search" size={16} />
          <input
            aria-label="搜索命令或线程"
            onChange={(event) => {
              setQuery(event.currentTarget.value);
              setHighlight(0);
              setConfirmReset(false);
            }}
            placeholder="搜索线程、分屏打开、检查器、剧本或命令…"
            ref={inputRef}
            type="text"
            value={query}
          />
          <span className="pi-kbd">
            <kbd>Esc</kbd>
          </span>
        </div>

        <div className="pi-palette__list" ref={listRef} role="listbox">
          {filtered.length === 0 ? (
            <p className="pi-palette__empty">
              没有匹配「{query.trim()}」的命令。
            </p>
          ) : (
            filtered.map((command, index) => {
              const previous = filtered[index - 1];
              const showGroup =
                index === 0 || previous?.group !== command.group;
              const selected = index === safeHighlight;
              return (
                <div key={command.id}>
                  {showGroup ? (
                    <div className="pi-palette__group">{command.group}</div>
                  ) : null}
                  <button
                    aria-selected={selected}
                    className="pi-palette__item"
                    data-tone={command.tone}
                    onClick={() => {
                      execute(command);
                    }}
                    onMouseEnter={() => {
                      setHighlight(index);
                    }}
                    role="option"
                    type="button"
                  >
                    <Icon name={command.icon} size={15} />
                    <span className="pi-row__label">{command.label}</span>
                    <span className="pi-palette__meta">{command.meta}</span>
                    {command.kbd !== undefined ? (
                      <span className="pi-kbd">
                        {command.kbd.map((keyLabel) => (
                          <kbd key={keyLabel}>{keyLabel}</kbd>
                        ))}
                      </span>
                    ) : null}
                  </button>
                </div>
              );
            })
          )}
        </div>

        {confirmReset ? (
          <div className="pi-confirm" role="alert">
            <p>再次按 Enter 或点击确认，将重置所有工作区、线程与剧本进度。</p>
            <div className="pi-confirm__actions">
              <button
                className="pi-btn"
                data-tone="quiet"
                onClick={() => {
                  setConfirmReset(false);
                }}
                type="button"
              >
                返回
              </button>
              <button
                className="pi-btn"
                data-tone="danger"
                onClick={confirmResetAll}
                type="button"
              >
                确认重置
              </button>
            </div>
          </div>
        ) : null}

        <footer className="pi-palette__foot">
          <span className="pi-kbd">
            <kbd>↑</kbd>
            <kbd>↓</kbd>
            <span>选择</span>
          </span>
          <span className="pi-kbd">
            <kbd>Enter</kbd>
            <span>执行</span>
          </span>
          <span className="pi-kbd">
            <kbd>Esc</kbd>
            <span>关闭</span>
          </span>
          <span className="pi-kbd" style={{ marginLeft: 'auto' }}>
            {String(filtered.length)} 项
          </span>
        </footer>
      </div>
    </div>
  );
}

export function CommandPalette({
  open,
  state,
  dispatch,
  onClose,
  onOpenSettings,
}: CommandPaletteProps): React.JSX.Element | null {
  if (!open) return null;
  return (
    <PaletteDialog
      dispatch={dispatch}
      onClose={onClose}
      onOpenSettings={onOpenSettings}
      state={state}
    />
  );
}
