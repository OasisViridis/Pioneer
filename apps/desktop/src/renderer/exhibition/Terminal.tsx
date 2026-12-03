import { useEffect, useRef, useState, type Dispatch } from 'react';
import { ALLOWED_TERMINAL_COMMANDS, type DemoAction } from './engine/reducer';
import type { DemoSession, DemoWorkspace } from './engine/types';
import { Icon, clock } from './ui';

/* Restricted terminal. Colours on #151A23 keep secondary text (#9AA3AD) and placeholders (#8B94A0) above 4.5:1. */
export default function Terminal({
  session: s,
  workspace: w,
  dispatch,
}: {
  session: DemoSession;
  workspace: DemoWorkspace;
  dispatch: Dispatch<DemoAction>;
}) {
  const [line, setLine] = useState('');
  const [hist, setHist] = useState(-1);
  const end = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    end.current?.scrollIntoView({ block: 'end' });
  }, [s.terminalHistory.length]);
  useEffect(() => {
    input.current?.focus({ preventScroll: true });
  }, []);
  const run = (cmd: string) => {
    const c = cmd.trim();
    if (!c) return;
    dispatch({ type: 'RUN_TERMINAL_COMMAND', command: c, sessionId: s.id });
    setLine('');
    setHist(-1);
  };
  const past = s.terminalHistory.map((e) => e.command).reverse();
  const resize = (e: React.PointerEvent) => {
    const y0 = e.clientY,
      h0 = s.termHeight;
    const mv = (ev: PointerEvent) => {
      dispatch({
        type: 'SET_TERMINAL_HEIGHT',
        height: h0 + (y0 - ev.clientY),
        sessionId: s.id,
      });
    };
    const up = () => {
      window.removeEventListener('pointermove', mv);
      window.removeEventListener('pointerup', up);
      document.body.style.cursor = '';
    };
    document.body.style.cursor = 'row-resize';
    window.addEventListener('pointermove', mv);
    window.addEventListener('pointerup', up);
  };
  return (
    <section
      aria-label="受限终端"
      className="pi-term pi-slide-u relative shrink-0 flex flex-col bg-term text-[#e6e8eb] border-t border-black/40"
      style={{ height: s.termHeight }}
    >
      <div
        role="separator"
        aria-orientation="horizontal"
        aria-label="调整终端高度"
        tabIndex={0}
        onPointerDown={resize}
        onKeyDown={(e) => {
          if (e.key === 'ArrowUp')
            dispatch({
              type: 'SET_TERMINAL_HEIGHT',
              height: s.termHeight + 20,
              sessionId: s.id,
            });
          if (e.key === 'ArrowDown')
            dispatch({
              type: 'SET_TERMINAL_HEIGHT',
              height: s.termHeight - 20,
              sessionId: s.id,
            });
        }}
        className="pi-focus group absolute -top-[3px] inset-x-0 h-[6px] cursor-row-resize z-10"
      >
        <span className="absolute top-[2px] inset-x-0 h-px group-hover:bg-white/25" />
      </div>
      <header className="shrink-0 h-9 flex items-center gap-1.5 pl-3 pr-1.5 border-b border-white/[.07]">
        <Icon name="terminal" size={13} className="text-[#9aa3ad]" />
        <span className="text-[12px] font-medium">受限终端</span>
        <span className="text-[11px] text-[#9aa3ad]">
          ·{' '}
          {w.readOnly
            ? '只读归档'
            : s.environment === 'worktree'
              ? '独立工作树'
              : '本地沙箱'}{' '}
          · 白名单
        </span>
        <div
          className="flex-1 min-w-0 flex items-center gap-1 overflow-x-auto ml-2"
          aria-label="推荐只读脚本"
        >
          {ALLOWED_TERMINAL_COMMANDS.map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => {
                run(c);
              }}
              className="pi-focus shrink-0 h-6 px-2 rounded-md bg-white/[.06] hover:bg-white/[.12] font-mono text-[11px] text-[#d5d9de] transition-colors"
            >
              {c}
            </button>
          ))}
        </div>
        <button
          type="button"
          aria-label="收起终端"
          title="收起终端 (Ctrl+J)"
          onClick={() => {
            dispatch({ type: 'TOGGLE_TERMINAL', sessionId: s.id });
          }}
          className="pi-focus size-7 grid place-items-center rounded-md text-[#9aa3ad] hover:text-white hover:bg-white/[.08]"
        >
          <Icon name="down" size={13} />
        </button>
      </header>
      <div
        className="flex-1 min-h-0 overflow-y-auto px-3 py-2 font-mono text-[12px] leading-[19px]"
        role="log"
        aria-label="终端"
      >
        {s.terminalHistory.length === 0 && (
          <div className="text-[#9aa3ad]">
            点击上方白名单命令或输入{' '}
            <span className="text-[#d5d9de]">help</span>。危险命令（如{' '}
            <span className="text-[#d5d9de]">rm -rf /</span>
            ）会被拦截，终端不会写入或联网。
          </div>
        )}
        {s.terminalHistory.map((e) => (
          <div key={e.id} className="mb-2">
            <div className="flex items-baseline gap-2">
              <span className="text-[#9aa3ad] tabular-nums text-[11px]">
                {clock(e.timestamp)}
              </span>
              <span
                className={
                  e.status === 'blocked' ? 'text-[#f2a3a3]' : 'text-[#9fd8b0]'
                }
              >
                ❯
              </span>
              <span className="text-white">{e.command}</span>
              {e.status === 'blocked' && (
                <span className="ml-1 h-[17px] px-1.5 rounded bg-[#f2a3a3]/15 text-[#f5b5b5] text-[10.5px] inline-flex items-center gap-1 font-sans">
                  <Icon name="lock" size={9} />
                  已拦截
                </span>
              )}
            </div>
            <div
              className={`pl-[74px] whitespace-pre-wrap break-words ${e.status === 'blocked' ? 'text-[#f5c2c2]' : e.status === 'info' ? 'text-[#c9ced4]' : 'text-[#d5d9de]'}`}
            >
              {e.output}
            </div>
          </div>
        ))}
        <div ref={end} />
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          run(line);
        }}
        className="shrink-0 h-10 flex items-center gap-2 px-3 border-t border-white/[.07]"
      >
        <span className="font-mono text-[12.5px] text-[#9fd8b0]">❯</span>
        <input
          ref={input}
          value={line}
          onChange={(e) => {
            setLine(e.target.value);
          }}
          aria-label="终端命令"
          placeholder="输入白名单命令，例如 pnpm check"
          spellCheck={false}
          autoComplete="off"
          onKeyDown={(e) => {
            if (e.key === 'ArrowUp' && past.length) {
              e.preventDefault();
              const h = Math.min(hist + 1, past.length - 1);
              setHist(h);
              setLine(past[h] ?? '');
            }
            if (e.key === 'ArrowDown') {
              e.preventDefault();
              const h = hist - 1;
              setHist(h);
              setLine(h < 0 ? '' : (past[h] ?? ''));
            }
            if (e.key === 'Escape') {
              e.preventDefault();
              dispatch({ type: 'TOGGLE_TERMINAL', sessionId: s.id });
            }
          }}
          className="flex-1 min-w-0 bg-transparent font-mono text-[12.5px] text-white placeholder:text-[#8b94a0] caret-[#9fd8b0]"
        />
      </form>
    </section>
  );
}
