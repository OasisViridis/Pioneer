import { useEffect, useMemo, useRef, useState } from 'react';
import type { Dispatch } from 'react';

import {
  SCENARIO_DEFINITIONS,
  canGoBack,
  canGoForward,
  getActiveSession,
  type DemoAction,
} from '../engine/reducer';
import type { DemoState, RightPanelSurfaceKind } from '../engine/types';
import { Icon, type IconName } from './icons';
import type { NewWindowTarget } from './WorkflowSidebar';

export interface CommandPaletteProps {
  open: boolean;
  state: DemoState;
  dispatch: Dispatch<DemoAction>;
  onClose: () => void;
  onOpenSettings?: () => void;
  onOpenInNewWindow?: (target?: NewWindowTarget) => void;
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

const RIGHT_SURFACES: readonly {
  surface: RightPanelSurfaceKind;
  icon: IconName;
  label: string;
}[] = [
  { surface: 'diff', icon: 'diff', label: '右侧面板：改动 Diff' },
  { surface: 'preview', icon: 'preview', label: '右侧面板：预览' },
  { surface: 'deliver', icon: 'deliver', label: '右侧面板：验收交付' },
  { surface: 'context', icon: 'context', label: '右侧面板：上下文' },
  { surface: 'logs', icon: 'log', label: '右侧面板：运行日志' },
  {
    surface: 'capabilities',
    icon: 'capability',
    label: '右侧面板：能力与授权',
  },
];

function PaletteDialog({
  state,
  dispatch,
  onClose,
  onOpenSettings,
  onOpenInNewWindow,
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
        keywords: `thread session 线程 ${session.projectCode} ${workspace?.name ?? ''}`,
        run: () => {
          dispatch({ type: 'OPEN_THREAD', sessionId: session.id });
        },
      };
    });

    const newWindowCommands: PaletteCommand[] = [
      {
        id: 'new-window-home',
        group: '在新窗口打开',
        icon: 'external',
        label: '在新窗口打开主页',
        meta: '独立演示窗口',
        keywords: 'new window home 主页 新窗口',
        run: () => {
          onOpenInNewWindow?.({ view: 'home' });
        },
      },
      ...state.sessions.map<PaletteCommand>((session) => {
        const workspace = state.workspaces.find(
          (candidate) => candidate.id === session.workspaceId,
        );
        return {
          id: `window-${session.id}`,
          group: '在新窗口打开',
          icon: 'external',
          label: `在新窗口打开 · ${session.title}`,
          meta: `${workspace?.name ?? '工作区'} · 独立窗口`,
          keywords: `new window 新窗口 线程 ${session.projectCode} ${workspace?.name ?? ''}`,
          run: () => {
            onOpenInNewWindow?.({ view: 'thread', sessionId: session.id });
          },
        };
      }),
    ];

    const navigationCommands: PaletteCommand[] = [
      {
        id: 'toggle-sidebar',
        group: '视图与历史',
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
        id: 'go-home',
        group: '视图与历史',
        icon: 'posters',
        label: '返回主页',
        meta: '项目与工作区总览',
        kbd: ['Alt', '0'],
        keywords: 'home 主页 首页',
        run: () => {
          dispatch({ type: 'GO_HOME' });
        },
      },
    ];

    if (canGoBack(state)) {
      navigationCommands.push({
        id: 'nav-back',
        group: '视图与历史',
        icon: 'arrow-left',
        label: '历史后退',
        meta: '返回上一个视图',
        kbd: ['Alt', '←'],
        keywords: 'back 后退 历史',
        run: () => {
          dispatch({ type: 'NAV_BACK' });
        },
      });
    }

    if (canGoForward(state)) {
      navigationCommands.push({
        id: 'nav-forward',
        group: '视图与历史',
        icon: 'arrow-right',
        label: '历史前进',
        meta: '前往下一个视图',
        kbd: ['Alt', '→'],
        keywords: 'forward 前进 历史',
        run: () => {
          dispatch({ type: 'NAV_FORWARD' });
        },
      });
    }

    const triageCommands: PaletteCommand[] = [
      {
        id: 'toggle-grouping',
        group: '侧栏整理',
        icon: 'layers',
        label: state.sidebarGroupByProject
          ? '切换为混合收件箱列表'
          : '切换为按工作区分组',
        meta: state.sidebarGroupByProject ? '当前：按工作区' : '当前：混合视图',
        keywords: 'group sidebar 分组 收件箱 侧栏整理',
        run: () => {
          dispatch({ type: 'TOGGLE_SIDEBAR_GROUPING' });
        },
      },
    ];

    if (activeSession !== undefined) {
      if (activeSession.triageState === 'snoozed') {
        triageCommands.push({
          id: 'unsnooze-current',
          group: '侧栏整理',
          icon: 'clock',
          label: '唤醒当前线程',
          meta: activeSession.title,
          keywords: 'unsnooze wake 唤醒 暂缓',
          run: () => {
            dispatch({
              type: 'UNSNOOZE_SESSION',
              sessionId: activeSession.id,
            });
          },
        });
      } else {
        triageCommands.push({
          id: 'snooze-current',
          group: '侧栏整理',
          icon: 'clock',
          label: '暂缓当前线程（1 小时后）',
          meta: activeSession.title,
          keywords: 'snooze 暂缓 提醒',
          run: () => {
            dispatch({
              type: 'SNOOZE_SESSION',
              sessionId: activeSession.id,
              snoozeLabel: '1 小时后',
            });
          },
        });
      }

      if (activeSession.triageState === 'settled') {
        triageCommands.push({
          id: 'unsettle-current',
          group: '侧栏整理',
          icon: 'reset',
          label: '重新打开当前线程',
          meta: activeSession.title,
          keywords: 'unsettle reopen 重新打开 恢复',
          run: () => {
            dispatch({
              type: 'UNSETTLE_SESSION',
              sessionId: activeSession.id,
            });
          },
        });
      } else {
        triageCommands.push({
          id: 'settle-current',
          group: '侧栏整理',
          icon: 'check',
          label: '收尾归档当前线程',
          meta: activeSession.title,
          keywords: 'settle archive 收尾 归档',
          run: () => {
            dispatch({
              type: 'SETTLE_SESSION',
              sessionId: activeSession.id,
            });
          },
        });
      }
    }

    if (state.undoTriage !== null) {
      triageCommands.push({
        id: 'undo-triage',
        group: '侧栏整理',
        icon: 'reset',
        label: `撤回整理 · ${state.undoTriage.label}`,
        meta: '恢复线程先前状态',
        keywords: 'undo 撤回',
        run: () => {
          dispatch({ type: 'UNDO_TRIAGE' });
        },
      });
    }

    const drawerCommands: PaletteCommand[] = [];
    if (activeSession !== undefined) {
      drawerCommands.push(
        {
          id: 'toggle-right-panel',
          group: '检查器与终端',
          icon: 'inspector',
          label: activeSession.rightPanelOpen
            ? '收起右侧检查器'
            : '展开右侧检查器',
          meta: activeSession.title,
          kbd: ['Ctrl', 'I'],
          keywords: 'inspector panel 检查器 右侧面板',
          run: () => {
            dispatch({
              type: 'TOGGLE_RIGHT_PANEL',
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
        ...RIGHT_SURFACES.map<PaletteCommand>((entry) => ({
          id: `surface-${entry.surface}`,
          group: '检查器与终端',
          icon: entry.icon,
          label: entry.label,
          meta: activeSession.title,
          keywords: `inspector ${entry.surface} ${entry.label}`,
          run: () => {
            dispatch({
              type: 'OPEN_RIGHT_SURFACE',
              surface: entry.surface,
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
          onOpenSettings?.();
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
      ...newWindowCommands,
      ...navigationCommands,
      ...triageCommands,
      ...drawerCommands,
      ...createCommands,
      ...scenarioCommands,
      ...systemCommands,
    ];
  }, [activeSession, dispatch, onOpenInNewWindow, onOpenSettings, state]);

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
            placeholder="搜索线程、新窗口打开、侧栏整理、右侧面板或命令…"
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
  onOpenInNewWindow,
}: CommandPaletteProps): React.JSX.Element | null {
  if (!open) return null;
  return (
    <PaletteDialog
      dispatch={dispatch}
      onClose={onClose}
      onOpenInNewWindow={onOpenInNewWindow}
      onOpenSettings={onOpenSettings}
      state={state}
    />
  );
}
