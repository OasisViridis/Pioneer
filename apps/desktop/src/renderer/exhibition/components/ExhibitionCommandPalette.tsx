import { useEffect, useMemo, useRef, useState } from 'react';
import type { Dispatch } from 'react';

import type { DemoAction } from '../engine/reducer';
import { SCENARIO_DEFINITIONS } from '../engine/scenarios';
import type {
  DemoLayoutPresetId,
  DemoModuleId,
  DemoState,
} from '../engine/types';

import '../styles/exhibition.css';

export interface ExhibitionCommandPaletteProps {
  open: boolean;
  state: DemoState;
  dispatch: Dispatch<DemoAction>;
  onClose: () => void;
}

interface PaletteCommand {
  id: string;
  group: string;
  label: string;
  hint: string;
  keywords: string;
  disabled?: boolean;
  run: () => void;
}

const layoutPresets: readonly {
  id: DemoLayoutPresetId;
  label: string;
  hint: string;
}[] = [
  { id: 'focus', label: '聚焦布局', hint: 'Alt+1 · 单栏对话' },
  { id: 'review', label: '评审布局', hint: 'Alt+2 · 对话 + 改动' },
  { id: 'deliver', label: '交付布局', hint: 'Alt+3 · 预览 + 验收' },
  { id: 'console', label: '控制台布局', hint: 'Alt+4 · 日志 + 终端' },
];

const modules: readonly { id: DemoModuleId; label: string }[] = [
  { id: 'context', label: '上下文模块' },
  { id: 'changes', label: '改动模块' },
  { id: 'preview', label: '预览模块' },
  { id: 'deliver', label: '交付模块' },
  { id: 'log', label: '日志模块' },
  { id: 'caps', label: '能力模块' },
  { id: 'term', label: '终端模块' },
];

function phaseHint(state: DemoState, sessionId: string): string {
  const session = state.sessions.find(
    (candidate) => candidate.id === sessionId,
  );
  if (!session) return '会话';
  return session.needsYouReason ?? session.lastActivityLabel;
}

function PaletteDialog({
  state,
  dispatch,
  onClose,
}: {
  state: DemoState;
  dispatch: Dispatch<DemoAction>;
  onClose: () => void;
}): React.JSX.Element {
  const [query, setQuery] = useState('');
  const [highlight, setHighlight] = useState(0);
  const [confirmReset, setConfirmReset] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      inputRef.current?.focus();
    }, 0);
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [onClose]);

  const isSessionView = state.sessions.some(
    (session) => session.id === state.activeView,
  );

  const commands = useMemo<PaletteCommand[]>(() => {
    const sessionCommands = state.sessions.map<PaletteCommand>((session) => {
      const workspace = state.workspaces.find(
        (candidate) => candidate.id === session.workspaceId,
      );
      return {
        id: `session-${session.id}`,
        group: '会话切换',
        label: session.title,
        hint: `${workspace?.name ?? '未知工作区'} · ${phaseHint(
          state,
          session.id,
        )}`,
        keywords: `session 会话 ${workspace?.name ?? ''}`,
        run: () => {
          dispatch({ type: 'OPEN_SESSION', sessionId: session.id });
        },
      };
    });

    const layoutCommands = layoutPresets.map<PaletteCommand>((preset) => ({
      id: `layout-${preset.id}`,
      group: '预设布局与模块',
      label: preset.label,
      hint: isSessionView ? preset.hint : '请先打开一个会话',
      keywords: `layout 布局 ${preset.label}`,
      disabled: !isSessionView,
      run: () => {
        dispatch({ type: 'APPLY_LAYOUT_PRESET', preset: preset.id });
      },
    }));

    const moduleCommands = modules.map<PaletteCommand>((module) => ({
      id: `module-${module.id}`,
      group: '预设布局与模块',
      label: module.label,
      hint: isSessionView ? '打开或切换到该模块' : '请先打开一个会话',
      keywords: `module 模块 ${module.label}`,
      disabled: !isSessionView,
      run: () => {
        dispatch({ type: 'TOGGLE_MODULE', module: module.id });
      },
    }));

    const workspaceCommands = state.workspaces.map<PaletteCommand>(
      (workspace) => ({
        id: `workspace-${workspace.id}`,
        group: '工作区',
        label: `在 ${workspace.name} 新建会话`,
        hint: workspace.pathLabel,
        keywords: `workspace 工作区 ${workspace.technologies.join(' ')}`,
        run: () => {
          dispatch({ type: 'CREATE_SESSION', workspaceId: workspace.id });
        },
      }),
    );

    const scenarioCommands = SCENARIO_DEFINITIONS.map<PaletteCommand>(
      (definition) => ({
        id: `scenario-${definition.id}`,
        group: '演练与系统命令',
        label: `重演 · ${definition.title}`,
        hint: definition.subtitle,
        keywords: `scenario 演练 剧本 ${definition.id}`,
        run: () => {
          dispatch({ type: 'PLAY_SCENARIO', scenarioId: definition.id });
        },
      }),
    );

    const systemCommands: PaletteCommand[] = [
      {
        id: 'toggle-pet',
        group: '演练与系统命令',
        label: state.pet.visible ? '隐藏桌宠' : '显示桌宠',
        hint: state.pet.visible ? '当前显示' : '当前隐藏',
        keywords: 'pet 桌宠 companion',
        run: () => {
          dispatch({ type: 'TOGGLE_PET_VISIBLE' });
        },
      },
      {
        id: 'open-settings',
        group: '演练与系统命令',
        label: '打开设置',
        hint: 'Alt+,',
        keywords: 'settings 设置 偏好',
        run: () => {
          dispatch({ type: 'SET_ACTIVE_VIEW', view: 'settings' });
        },
      },
      {
        id: 'reset-all',
        group: '演练与系统命令',
        label: '一键重置演示数据',
        hint: '回到初始剧本状态',
        keywords: 'reset 重置 恢复',
        run: () => {
          dispatch({ type: 'RESET_ALL' });
        },
      },
    ];

    return [
      ...sessionCommands,
      ...layoutCommands,
      ...moduleCommands,
      ...workspaceCommands,
      ...scenarioCommands,
      ...systemCommands,
    ];
  }, [dispatch, isSessionView, state]);

  const filtered = useMemo(() => {
    const tokens = query
      .trim()
      .toLocaleLowerCase()
      .split(/\s+/)
      .filter(Boolean);
    if (tokens.length === 0) return commands;
    return commands.filter((command) => {
      const haystack =
        `${command.group} ${command.label} ${command.hint} ${command.keywords}`.toLocaleLowerCase();
      return tokens.every((token) => haystack.includes(token));
    });
  }, [commands, query]);

  const safeHighlight = Math.min(highlight, Math.max(filtered.length - 1, 0));
  const current = filtered[safeHighlight];

  const confirmResetAll = (): void => {
    dispatch({ type: 'RESET_ALL' });
    onClose();
  };

  const runCommand = (command: PaletteCommand): void => {
    if (command.disabled) return;
    if (command.id === 'reset-all') {
      setConfirmReset(true);
      return;
    }
    command.run();
    onClose();
  };

  return (
    <div
      className="exhibition-palette__overlay"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
      role="presentation"
    >
      <div
        aria-labelledby="exhibition-palette-title"
        aria-modal="true"
        className="exhibition-palette"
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
            if (current) runCommand(current);
          }
        }}
        role="dialog"
      >
        <header className="exhibition-palette__header">
          <svg
            aria-hidden="true"
            className="exhibition-palette__icon"
            fill="none"
            viewBox="0 0 20 20"
          >
            <circle
              cx="9"
              cy="9"
              r="5.5"
              stroke="currentColor"
              strokeWidth="1.4"
            />
            <line
              stroke="currentColor"
              strokeLinecap="round"
              strokeWidth="1.4"
              x1="13.5"
              x2="17"
              y1="13.5"
              y2="17"
            />
          </svg>
          <input
            aria-label="搜索命令"
            onChange={(event) => {
              setQuery(event.currentTarget.value);
              setHighlight(0);
              setConfirmReset(false);
            }}
            placeholder="搜索会话、布局、工作区或命令…"
            ref={inputRef}
            type="text"
            value={query}
          />
          <kbd className="exhibition-kbd">Esc</kbd>
        </header>
        <h2 className="exhibition-sr-only" id="exhibition-palette-title">
          命令面板
        </h2>
        <div className="exhibition-palette__list">
          {filtered.length === 0 ? (
            <p className="exhibition-palette__empty">
              没有匹配「{query.trim()}」的命令。
            </p>
          ) : (
            filtered.map((command, index) => {
              const previous = filtered[index - 1];
              const showGroup =
                index === 0 || previous?.group !== command.group;
              return (
                <div key={command.id}>
                  {showGroup ? (
                    <p className="exhibition-palette__group">{command.group}</p>
                  ) : null}
                  <button
                    aria-current={index === safeHighlight}
                    className={
                      'exhibition-palette__item' +
                      (index === safeHighlight
                        ? ' exhibition-palette__item--active'
                        : '') +
                      (command.disabled
                        ? ' exhibition-palette__item--disabled'
                        : '')
                    }
                    disabled={command.disabled === true}
                    onMouseEnter={() => {
                      setHighlight(index);
                    }}
                    onClick={() => {
                      runCommand(command);
                    }}
                    type="button"
                  >
                    <span className="exhibition-palette__label">
                      {command.label}
                    </span>
                    <span className="exhibition-palette__hint">
                      {command.hint}
                    </span>
                  </button>
                </div>
              );
            })
          )}
        </div>
        {confirmReset ? (
          <div className="exhibition-palette__confirm" role="alert">
            <span className="exhibition-palette__confirm-text">
              再次按 Enter 或点击确认重置所有演示数据
            </span>
            <div className="exhibition-palette__confirm-actions">
              <button
                className="exhibition-danger-button"
                onClick={confirmResetAll}
                type="button"
              >
                确认重置
              </button>
              <button
                className="exhibition-quiet-button"
                onClick={() => {
                  setConfirmReset(false);
                }}
                type="button"
              >
                返回
              </button>
            </div>
          </div>
        ) : null}
        <footer className="exhibition-palette__footer">
          <span>
            <kbd className="exhibition-kbd">↑</kbd>
            <kbd className="exhibition-kbd">↓</kbd> 选择
          </span>
          <span>
            <kbd className="exhibition-kbd">Enter</kbd> 执行
          </span>
          <span>
            <kbd className="exhibition-kbd">Esc</kbd> 关闭
          </span>
          <span className="exhibition-palette__count">
            {String(filtered.length)} 项
          </span>
        </footer>
      </div>
    </div>
  );
}

export function ExhibitionCommandPalette({
  open,
  state,
  dispatch,
  onClose,
}: ExhibitionCommandPaletteProps): React.JSX.Element | null {
  if (!open) return null;
  return <PaletteDialog dispatch={dispatch} onClose={onClose} state={state} />;
}
