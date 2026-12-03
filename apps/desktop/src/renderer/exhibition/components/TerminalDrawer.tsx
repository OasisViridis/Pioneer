import type { Dispatch, KeyboardEvent as ReactKeyboardEvent } from 'react';
import { useEffect, useRef, useState } from 'react';

import type { DemoAction } from '../engine/reducer';
import { ALLOWED_TERMINAL_COMMANDS } from '../engine/reducer';
import type { DemoSession } from '../engine/types';
import { WsIcon } from './ApprovalCard';

export interface TerminalDrawerProps {
  session: DemoSession;
  dispatch: Dispatch<DemoAction>;
}

export function TerminalDrawer({
  session,
  dispatch,
}: TerminalDrawerProps): React.JSX.Element {
  const [prevSessionId, setPrevSessionId] = useState(session.id);
  const [input, setInput] = useState('');
  const [historyIndex, setHistoryIndex] = useState(-1);
  if (prevSessionId !== session.id) {
    setPrevSessionId(session.id);
    setInput('');
    setHistoryIndex(-1);
  }
  const [dragging, setDragging] = useState(false);
  const drawerRef = useRef<HTMLElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<number | null>(null);

  const entryCount = session.terminalHistory.length;
  const history = session.terminalHistory.map((entry) => entry.command);

  useEffect(() => {
    const element = scrollRef.current;
    if (element) element.scrollTop = element.scrollHeight;
  }, [entryCount]);

  const run = (command: string): void => {
    const trimmed = command.trim();
    if (!trimmed) return;
    dispatch({
      type: 'RUN_TERMINAL_COMMAND',
      command: trimmed,
      sessionId: session.id,
    });
    setInput('');
    setHistoryIndex(-1);
  };

  const handleInputKeyDown = (
    event: ReactKeyboardEvent<HTMLInputElement>,
  ): void => {
    if (event.nativeEvent.isComposing) return;
    if (event.key === 'Enter') {
      event.preventDefault();
      run(input);
      return;
    }
    if (event.key === 'ArrowUp') {
      event.preventDefault();
      if (history.length === 0) return;
      const next =
        historyIndex === -1
          ? history.length - 1
          : Math.max(0, historyIndex - 1);
      setHistoryIndex(next);
      const cmd = history[next];
      if (cmd !== undefined) setInput(cmd);
      return;
    }
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      if (historyIndex === -1) return;
      const next = historyIndex + 1;
      if (next >= history.length) {
        setHistoryIndex(-1);
        setInput('');
        return;
      }
      setHistoryIndex(next);
      const cmd = history[next];
      if (cmd !== undefined) setInput(cmd);
    }
  };

  const applyHeightFromPointer = (clientY: number): void => {
    const drawer = drawerRef.current;
    if (!drawer) return;
    const rect = drawer.getBoundingClientRect();
    const height = rect.bottom - clientY;
    dispatch({
      type: 'SET_TERMINAL_HEIGHT',
      height,
      sessionId: session.id,
    });
  };

  return (
    <section
      ref={drawerRef}
      className="tw-term"
      aria-label="受限终端"
      style={{ height: `${String(session.termHeight)}px` }}
    >
      <div
        role="separator"
        aria-label="调整终端高度"
        aria-orientation="horizontal"
        aria-valuemin={160}
        aria-valuemax={360}
        aria-valuenow={session.termHeight}
        aria-valuetext={`${String(session.termHeight)} 像素`}
        tabIndex={0}
        className={dragging ? 'tw-term__grip is-dragging' : 'tw-term__grip'}
        onPointerDown={(event) => {
          if (event.button !== 0) return;
          event.preventDefault();
          event.currentTarget.focus();
          event.currentTarget.setPointerCapture(event.pointerId);
          dragRef.current = event.pointerId;
          setDragging(true);
        }}
        onPointerMove={(event) => {
          if (dragRef.current === null) return;
          applyHeightFromPointer(event.clientY);
        }}
        onPointerUp={() => {
          dragRef.current = null;
          setDragging(false);
        }}
        onPointerCancel={() => {
          dragRef.current = null;
          setDragging(false);
        }}
        onLostPointerCapture={() => {
          dragRef.current = null;
          setDragging(false);
        }}
        onKeyDown={(event) => {
          const step = event.shiftKey ? 40 : 16;
          let next: number | null = null;
          if (event.key === 'ArrowUp') next = session.termHeight + step;
          else if (event.key === 'ArrowDown') next = session.termHeight - step;
          else if (event.key === 'Home') next = 160;
          else if (event.key === 'End') next = 360;
          if (next === null) return;
          event.preventDefault();
          dispatch({
            type: 'SET_TERMINAL_HEIGHT',
            height: next,
            sessionId: session.id,
          });
        }}
      />

      <header className="tw-term__head">
        <span className="tw-term__title">
          <WsIcon name="terminal" />
          受限终端
        </span>
        <span className="tw-term__sub">只读白名单 · Ctrl+J</span>
        <span className="tw-term__spacer" />
        <button
          type="button"
          className="tw-term__icon"
          aria-label="收起终端"
          title="收起终端 (Ctrl+J)"
          onClick={() => {
            dispatch({ type: 'TOGGLE_TERMINAL', sessionId: session.id });
          }}
        >
          <WsIcon name="close" />
        </button>
      </header>

      <div className="tw-term__chips" role="group" aria-label="推荐只读脚本">
        {ALLOWED_TERMINAL_COMMANDS.map((command) => (
          <button
            key={command}
            type="button"
            className="tw-term__chip"
            onClick={() => {
              run(command);
            }}
          >
            {command}
          </button>
        ))}
      </div>

      <div className="tw-term__scroll" ref={scrollRef}>
        {session.terminalHistory.length === 0 ? (
          <p className="tw-term__empty">
            输入白名单命令并按 Enter
            执行；越界命令会被安全拦截，不触碰真实文件。
          </p>
        ) : (
          <ol className="tw-term__entries">
            {session.terminalHistory.map((entry) => (
              <li
                key={entry.id}
                className={`tw-term__entry tw-term__entry--${entry.status}`}
                role={entry.status === 'blocked' ? 'alert' : undefined}
              >
                <div className="tw-term__cmd">
                  <span className="tw-term__prompt" aria-hidden="true">
                    $
                  </span>
                  <span>{entry.command}</span>
                  <span className="tw-term__stamp">
                    {entry.timestamp.slice(11, 19)}
                  </span>
                </div>
                <pre className="tw-term__out">{entry.output}</pre>
              </li>
            ))}
          </ol>
        )}
      </div>

      <div className="tw-term__inputrow">
        <span className="tw-term__prompt" aria-hidden="true">
          $
        </span>
        <input
          className="tw-term__input"
          aria-label="终端命令"
          value={input}
          spellCheck={false}
          placeholder="输入白名单命令，Enter 执行，↑↓ 翻阅历史"
          onChange={(event) => {
            setInput(event.currentTarget.value);
          }}
          onKeyDown={handleInputKeyDown}
        />
      </div>
    </section>
  );
}
