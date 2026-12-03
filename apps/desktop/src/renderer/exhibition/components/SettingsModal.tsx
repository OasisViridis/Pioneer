import { useEffect, useState } from 'react';
import type { Dispatch } from 'react';

import type { DemoAction } from '../engine/reducer';
import type { DemoSpeed, DemoState } from '../engine/types';
import { Icon } from './icons';

export interface SettingsModalProps {
  open: boolean;
  state: DemoState;
  dispatch: Dispatch<DemoAction>;
  onClose: () => void;
}

const SPEED_OPTIONS: readonly { id: DemoSpeed; label: string }[] = [
  { id: 'slow', label: '慢速 2.2x' },
  { id: 'normal', label: '标准 1.0x' },
  { id: 'fast', label: '快速 0.45x' },
];

const SHORTCUTS: readonly { keys: string[]; label: string }[] = [
  { keys: ['Ctrl', 'B'], label: '收起/展开侧栏' },
  { keys: ['Ctrl', 'K'], label: '命令面板' },
  { keys: ['Ctrl', 'I'], label: '右侧检查器' },
  { keys: ['Ctrl', 'J'], label: '底部终端' },
  { keys: ['Ctrl', 'N'], label: '新建线程' },
  { keys: ['Alt', '0'], label: '返回主页' },
  { keys: ['Alt', '←/→'], label: '后退/前进' },
  { keys: ['Alt', ','], label: '设置' },
];

function SettingsDialog({
  state,
  dispatch,
  onClose,
}: Omit<SettingsModalProps, 'open'>): React.JSX.Element {
  const [confirmReset, setConfirmReset] = useState(false);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        event.preventDefault();
        if (confirmReset) setConfirmReset(false);
        else onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [confirmReset, onClose]);

  return (
    <div
      className="pi-scrim"
      data-align="center"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
      role="presentation"
    >
      <section
        aria-labelledby="pi-settings-title"
        aria-modal="true"
        className="pi-modal"
        role="dialog"
      >
        <header className="pi-modal__head">
          <h2 id="pi-settings-title">设置</h2>
          <button
            aria-label="关闭设置"
            className="pi-icon-btn"
            onClick={onClose}
            type="button"
          >
            <Icon name="close" size={15} />
          </button>
        </header>

        <div className="pi-modal__body">
          <div className="pi-modal__section">外观与交互</div>

          <div className="pi-field">
            <span className="pi-field__label">动效偏好</span>
            <p className="pi-field__hint">
              减少动效会停用脉冲、入场与面板过渡动画。
            </p>
            <div className="pi-field__control">
              <div aria-label="动效偏好" className="pi-segment" role="group">
                <button
                  aria-pressed={state.motion === 'system'}
                  onClick={() => {
                    dispatch({ type: 'SET_MOTION', motion: 'system' });
                  }}
                  type="button"
                >
                  跟随系统
                </button>
                <button
                  aria-pressed={state.motion === 'reduce'}
                  onClick={() => {
                    dispatch({ type: 'SET_MOTION', motion: 'reduce' });
                  }}
                  type="button"
                >
                  减少动效
                </button>
              </div>
            </div>
          </div>

          <div className="pi-field">
            <span className="pi-field__label">发送快捷键</span>
            <p className="pi-field__hint">决定消息输入框如何提交发送。</p>
            <div className="pi-field__control">
              <div aria-label="发送快捷键" className="pi-segment" role="group">
                <button
                  aria-pressed={state.sendShortcut === 'ctrl-enter'}
                  onClick={() => {
                    dispatch({
                      type: 'SET_SEND_SHORTCUT',
                      shortcut: 'ctrl-enter',
                    });
                  }}
                  type="button"
                >
                  Ctrl+Enter
                </button>
                <button
                  aria-pressed={state.sendShortcut === 'enter'}
                  onClick={() => {
                    dispatch({
                      type: 'SET_SEND_SHORTCUT',
                      shortcut: 'enter',
                    });
                  }}
                  type="button"
                >
                  Enter
                </button>
              </div>
            </div>
          </div>

          <div className="pi-modal__section">离线演示引擎</div>

          <div className="pi-field">
            <span className="pi-field__label">流式播放速度</span>
            <p className="pi-field__hint">调整本地剧本的流式输出与校验节奏。</p>
            <div className="pi-field__control">
              <div
                aria-label="流式播放速度"
                className="pi-segment"
                role="group"
              >
                {SPEED_OPTIONS.map((option) => (
                  <button
                    aria-pressed={state.demoSpeed === option.id}
                    key={option.id}
                    onClick={() => {
                      dispatch({ type: 'SET_DEMO_SPEED', speed: option.id });
                    }}
                    type="button"
                  >
                    {option.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="pi-field">
            <span className="pi-field__label">快捷键速览</span>
            <p className="pi-field__hint">
              所有操作均在本地沙箱运行，零外网请求与真实进程。
            </p>
            <div style={{ gridColumn: '1 / -1' }}>
              <div className="pi-shortcuts">
                {SHORTCUTS.map((item) => (
                  <span className="pi-shortcut" key={item.label}>
                    <span className="pi-kbd">
                      {item.keys.map((keyLabel) => (
                        <kbd key={keyLabel}>{keyLabel}</kbd>
                      ))}
                    </span>
                    <span>{item.label}</span>
                  </span>
                ))}
              </div>
            </div>
          </div>

          <div className="pi-field" data-tone="danger">
            <span className="pi-field__label">重置演示数据</span>
            <p className="pi-field__hint">
              恢复工作区、线程、审批与剧本至初始演示状态。
            </p>
            <div className="pi-field__control">
              {confirmReset ? (
                <div className="pi-confirm__actions">
                  <button
                    className="pi-btn"
                    data-tone="quiet"
                    onClick={() => {
                      setConfirmReset(false);
                    }}
                    type="button"
                  >
                    取消
                  </button>
                  <button
                    className="pi-btn"
                    data-tone="danger"
                    onClick={() => {
                      dispatch({ type: 'RESET_ALL' });
                      setConfirmReset(false);
                      onClose();
                    }}
                    type="button"
                  >
                    确认重置
                  </button>
                </div>
              ) : (
                <button
                  className="pi-btn"
                  data-tone="danger"
                  onClick={() => {
                    setConfirmReset(true);
                  }}
                  type="button"
                >
                  重置全部数据
                </button>
              )}
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}

export function SettingsModal({
  open,
  state,
  dispatch,
  onClose,
}: SettingsModalProps): React.JSX.Element | null {
  if (!open) return null;
  return <SettingsDialog dispatch={dispatch} onClose={onClose} state={state} />;
}
