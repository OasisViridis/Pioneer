import type { Dispatch, KeyboardEvent as ReactKeyboardEvent } from 'react';
import { useEffect, useRef, useState } from 'react';

import type { DemoAction } from '../engine/reducer';
import { ALLOWED_TERMINAL_COMMANDS } from '../engine/scenarios';
import type { DemoSession } from '../engine/types';

export interface ExhibitionTerminalPanelProps {
  session: DemoSession;
  dispatch: Dispatch<DemoAction>;
}

export function ExhibitionTerminalPanel({
  session,
  dispatch,
}: ExhibitionTerminalPanelProps): React.JSX.Element {
  const [input, setInput] = useState('');
  const [historyIndex, setHistoryIndex] = useState(-1);
  const scrollRef = useRef<HTMLDivElement>(null);
  const entryCount = session.terminalHistory.length;
  const history = session.terminalHistory.map((entry) => entry.command);

  useEffect(() => {
    const element = scrollRef.current;
    if (element) element.scrollTop = element.scrollHeight;
  }, [entryCount]);

  const run = (command: string): void => {
    const trimmed = command.trim();
    if (!trimmed) return;
    dispatch({ type: 'RUN_TERMINAL_COMMAND', command: trimmed });
    setInput('');
    setHistoryIndex(-1);
  };

  const handleKeyDown = (event: ReactKeyboardEvent<HTMLInputElement>): void => {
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
      const command = history[next];
      if (command !== undefined) setInput(command);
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
      const command = history[next];
      if (command !== undefined) setInput(command);
    }
  };

  return (
    <section className="exb-term" aria-label="受限终端">
      <header className="exb-term__head">
        <span className="exb-term__title">受限终端 · 只读白名单</span>
        <button
          type="button"
          className="exb-link"
          onClick={() => {
            dispatch({ type: 'CLOSE_MODULE', module: 'term' });
          }}
        >
          收起
        </button>
      </header>
      <div className="exb-term__quick" role="group" aria-label="推荐只读脚本">
        {ALLOWED_TERMINAL_COMMANDS.map((command) => (
          <button
            key={command}
            type="button"
            className="exb-term__script"
            onClick={() => {
              run(command);
            }}
          >
            {command}
          </button>
        ))}
      </div>
      <div className="exb-term__scroll" ref={scrollRef}>
        {session.terminalHistory.length === 0 ? (
          <p className="exb-term__empty">
            输入白名单命令并按 Enter
            执行；越界命令会被安全拒绝，不会触碰真实文件。
          </p>
        ) : (
          <ol className="exb-term__entries">
            {session.terminalHistory.map((entry) => (
              <li
                className={`exb-term__entry exb-term__entry--${entry.status}`}
                key={entry.id}
                role={entry.status === 'blocked' ? 'alert' : undefined}
              >
                <div className="exb-term__cmd">
                  <span className="exb-term__prompt" aria-hidden="true">
                    $
                  </span>
                  <span className="exb-term__command">{entry.command}</span>
                  <span className="exb-term__stamp">
                    {entry.timestamp.slice(11, 19)}
                  </span>
                </div>
                <pre className="exb-term__out">{entry.output}</pre>
              </li>
            ))}
          </ol>
        )}
      </div>
      <div className="exb-term__inputrow">
        <span className="exb-term__prompt" aria-hidden="true">
          $
        </span>
        <input
          className="exb-term__input"
          aria-label="终端命令"
          value={input}
          spellCheck={false}
          placeholder="输入白名单命令，Enter 执行，↑↓ 翻阅历史"
          onChange={(event) => {
            setInput(event.currentTarget.value);
          }}
          onKeyDown={handleKeyDown}
        />
        <button
          type="button"
          className="exb-btn exb-btn--small"
          onClick={() => {
            run(input);
          }}
        >
          执行
        </button>
      </div>
    </section>
  );
}
