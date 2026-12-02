import { useEffect, useRef, useState } from 'react';
import type { Dispatch } from 'react';

import { EXHIBITION_CORNER_BADGE_LABEL } from '../markers';
import type { DemoAction } from '../engine/reducer';
import type { DemoSession, DemoSpeed, DemoState } from '../engine/types';

import '../styles/exhibition.css';

export interface ExhibitionStatusBarProps {
  state: DemoState;
  dispatch: Dispatch<DemoAction>;
  onMenuOpenChange?: (open: boolean) => void;
}

const speedOptions: readonly { id: DemoSpeed; label: string }[] = [
  { id: 'slow', label: '慢速 2.2x' },
  { id: 'normal', label: '标准 1.0x' },
  { id: 'fast', label: '快速 0.45x' },
];

function activeSession(state: DemoState): DemoSession | undefined {
  return state.sessions.find((session) => session.id === state.activeView);
}

export function ExhibitionStatusBar({
  state,
  dispatch,
  onMenuOpenChange,
}: ExhibitionStatusBarProps): React.JSX.Element {
  const menuRef = useRef<HTMLDetailsElement>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const session = activeSession(state);
  const workspace = session
    ? state.workspaces.find((candidate) => candidate.id === session.workspaceId)
    : state.workspaces.find(
        (candidate) => candidate.id === state.selectedWorkspaceId,
      );
  const viewLabel =
    state.activeView === 'library'
      ? '首页'
      : state.activeView === 'settings'
        ? '设置'
        : (workspace?.name ?? '工作区');
  const needsYouCount = state.sessions.filter(
    (item) => item.needsYouReason !== null && item.snoozedUntil === null,
  ).length;
  const runningCount = state.sessions.filter(
    (item) => item.phase === 'running' || item.phase === 'verifying',
  ).length;

  useEffect(() => {
    return () => {
      onMenuOpenChange?.(false);
    };
  }, [onMenuOpenChange]);

  const closeMenu = (): void => {
    setConfirmReset(false);
    if (menuRef.current) menuRef.current.open = false;
    onMenuOpenChange?.(false);
  };

  const chooseSpeed = (speed: DemoSpeed): void => {
    dispatch({ type: 'SET_DEMO_SPEED', speed });
    closeMenu();
  };

  const resetAll = (): void => {
    dispatch({ type: 'RESET_ALL' });
    closeMenu();
  };

  return (
    <footer className="exhibition-statusbar">
      <div className="exhibition-statusbar__left">
        <span className="exhibition-statusbar__offline">
          <span aria-hidden="true" className="exhibition-statusbar__dot" />
          离线沙箱
        </span>
        <span className="exhibition-statusbar__divider" aria-hidden="true" />
        <span className="exhibition-statusbar__active">{viewLabel}</span>
        <span className="exhibition-statusbar__stat">
          {String(needsYouCount)} 待处理 · {String(runningCount)} 运行中
        </span>
        {session ? (
          <span className="exhibition-statusbar__context">
            上下文 {String(session.contextUsagePct)}% · {session.model}
          </span>
        ) : null}
      </div>
      <div className="exhibition-statusbar__right">
        <span className="exhibition-statusbar__shortcuts">
          <kbd className="exhibition-kbd">Ctrl+K</kbd> 命令 ·{' '}
          <kbd className="exhibition-kbd">Alt+0</kbd> 首页 ·{' '}
          <kbd className="exhibition-kbd">Alt+1-4</kbd> 布局
        </span>
        <details
          className="exhibition-statusbar__corner"
          ref={menuRef}
          onToggle={(event) => {
            const open = event.currentTarget.open;
            onMenuOpenChange?.(open);
            setConfirmReset(false);
          }}
        >
          <summary className="exhibition-statusbar__badge" title="演示设置">
            <span
              aria-hidden="true"
              className="exhibition-statusbar__badge-dot"
            />
            {EXHIBITION_CORNER_BADGE_LABEL}
          </summary>
          <div className="exhibition-menu exhibition-menu--up">
            <p className="exhibition-menu__label">演示速度</p>
            {speedOptions.map((option) => (
              <button
                aria-pressed={state.demoSpeed === option.id}
                className={
                  'exhibition-menu__item' +
                  (state.demoSpeed === option.id
                    ? ' exhibition-menu__item--selected'
                    : '')
                }
                key={option.id}
                onClick={() => {
                  chooseSpeed(option.id);
                }}
                type="button"
              >
                {option.label}
                {state.demoSpeed === option.id ? (
                  <span aria-hidden="true">✓</span>
                ) : null}
              </button>
            ))}
            <p className="exhibition-menu__label">演示数据</p>
            {confirmReset ? (
              <div className="exhibition-menu__confirm">
                <p>确定要重置全部演示进度吗？</p>
                <div className="exhibition-menu__confirm-actions">
                  <button
                    className="exhibition-danger-button exhibition-primary-button--small"
                    onClick={resetAll}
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
                    取消
                  </button>
                </div>
              </div>
            ) : (
              <button
                className="exhibition-menu__item exhibition-menu__item--danger"
                onClick={() => {
                  setConfirmReset(true);
                }}
                type="button"
              >
                一键重置初始剧本
              </button>
            )}
          </div>
        </details>
      </div>
    </footer>
  );
}
