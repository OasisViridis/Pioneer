import { useEffect, useRef, useState } from 'react';

import type { Session } from '../../shared/contracts/workspace';
import { pioneerStore } from '../state/pioneer-store';
import { V22Icon } from './V22Primitives';
import '../styles/terminal.css';

const TERMINAL_ID = 'term-1';
const MAX_OUTPUT_CHARS = 120_000;

function stripAnsi(input: string): string {
  // Remove ANSI CSI/OSC escape sequences while preserving readable line breaks.
  return input
    .replace(/\u001b\][^\u0007\u001b]*(?:\u0007|\u001b\\)/g, '')
    .replace(/\u001b\[[0-?]*[ -/]*[@-~]/g, '')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n');
}

function appendBounded(current: string, addition: string): string {
  const combined = current + addition;
  return combined.length > MAX_OUTPUT_CHARS
    ? combined.slice(combined.length - MAX_OUTPUT_CHARS)
    : combined;
}

export function TerminalDrawer({
  session,
  onClose,
}: {
  session: Session;
  onClose: () => void;
}): React.JSX.Element {
  const [height, setHeight] = useState(240);
  const [output, setOutput] = useState('');
  const [status, setStatus] = useState<
    'connecting' | 'running' | 'exited' | 'error'
  >('connecting');
  const [errorText, setErrorText] = useState<string | null>(null);
  const [command, setCommand] = useState('');
  const [history, setHistory] = useState<string[]>([]);
  const [historyIndex, setHistoryIndex] = useState(-1);
  const [attachNonce, setAttachNonce] = useState(0);
  const logRef = useRef<HTMLPreElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const isRunningRef = useRef(false);
  const statusRef = useRef<'connecting' | 'running' | 'exited' | 'error'>(
    'connecting',
  );
  const resizeCleanupRef = useRef<(() => void) | null>(null);
  const pendingWritesRef = useRef<string[]>([]);

  useEffect(() => {
    statusRef.current = status;
  }, [status]);

  useEffect(() => {
    return () => {
      resizeCleanupRef.current?.();
      resizeCleanupRef.current = null;
      pendingWritesRef.current = [];
    };
  }, []);

  const cwd = session.worktreePath ?? session.project.absolutePath;
  const effectiveStatus = cwd ? status : 'error';
  const effectiveError = cwd ? errorText : '工作区路径为空，无法启动终端。';

  useEffect(() => {
    pendingWritesRef.current = [];
    inputRef.current?.focus({ preventScroll: true });
  }, [cwd, session.id]);

  useEffect(() => {
    if (!cwd) return;
    isRunningRef.current = false;
    statusRef.current = 'connecting';

    const flushPendingWrites = (): void => {
      if (!isRunningRef.current || pendingWritesRef.current.length === 0) {
        return;
      }
      const queued = pendingWritesRef.current.splice(0);
      for (const line of queued) {
        void pioneerStore.client
          .writeTerminal(session.id, TERMINAL_ID, `${line}\r`)
          .catch((error: unknown) => {
            setErrorText(
              error instanceof Error ? error.message : '终端写入失败',
            );
          });
      }
    };

    const unsubscribe = pioneerStore.client.attachTerminal(
      {
        threadId: session.id,
        terminalId: TERMINAL_ID,
        cwd,
        cols: 110,
        rows: 22,
      },
      (event) => {
        if (event.type === 'snapshot' && event.snapshot) {
          setOutput(stripAnsi(event.snapshot.history));
          const nextStatus =
            event.snapshot.status === 'exited'
              ? 'exited'
              : event.snapshot.status === 'error'
                ? 'error'
                : 'running';
          isRunningRef.current = nextStatus === 'running';
          statusRef.current = nextStatus;
          setStatus(nextStatus);
          setErrorText(event.snapshot.error ?? null);
          flushPendingWrites();
          return;
        }
        if (event.type === 'output' && typeof event.data === 'string') {
          isRunningRef.current = true;
          statusRef.current = 'running';
          setStatus('running');
          setOutput((prev) => appendBounded(prev, stripAnsi(event.data ?? '')));
          flushPendingWrites();
          return;
        }
        if (event.type === 'cleared') {
          setOutput('');
          return;
        }
        if (event.type === 'exited') {
          isRunningRef.current = false;
          statusRef.current = 'exited';
          setStatus('exited');
          return;
        }
        if (event.type === 'error') {
          isRunningRef.current = false;
          statusRef.current = 'error';
          setStatus('error');
          setErrorText(event.message ?? '终端连接异常');
        }
      },
      (error) => {
        isRunningRef.current = false;
        statusRef.current = 'error';
        setStatus('error');
        setErrorText(error.message);
      },
    );

    return () => {
      isRunningRef.current = false;
      unsubscribe();
    };
  }, [attachNonce, cwd, session.id]);

  useEffect(() => {
    const el = logRef.current;
    if (el) {
      el.scrollTop = el.scrollHeight;
    }
  }, [output]);

  const restartTerminal = (): void => {
    if (!cwd) return;
    isRunningRef.current = false;
    statusRef.current = 'connecting';
    setStatus('connecting');
    setErrorText(null);
    setAttachNonce((current) => current + 1);
  };

  const sendCommand = (raw: string): void => {
    const text = raw.trimEnd();
    if (!text) return;
    setHistory((prev) => [text, ...prev.slice(0, 49)]);
    setHistoryIndex(-1);
    setCommand('');
    if (!isRunningRef.current) {
      if (!cwd) return;
      pendingWritesRef.current.push(text);
      if (statusRef.current === 'exited' || statusRef.current === 'error') {
        restartTerminal();
      }
      return;
    }
    void pioneerStore.client
      .writeTerminal(session.id, TERMINAL_ID, `${text}\r`)
      .catch((error: unknown) => {
        setErrorText(error instanceof Error ? error.message : '终端写入失败');
      });
  };

  const sendCtrlC = (): void => {
    void pioneerStore.client
      .writeTerminal(session.id, TERMINAL_ID, '\x03')
      .catch(() => undefined);
  };

  const clearTerminal = (): void => {
    setOutput('');
    void pioneerStore.client
      .clearTerminal(session.id, TERMINAL_ID)
      .catch(() => undefined);
  };

  const startResize = (event: React.PointerEvent): void => {
    const startY = event.clientY;
    const startHeight = height;
    const onMove = (moveEvent: PointerEvent): void => {
      const next = Math.max(
        140,
        Math.min(520, startHeight + (startY - moveEvent.clientY)),
      );
      setHeight(next);
    };
    const onUp = (): void => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      document.body.style.cursor = '';
      resizeCleanupRef.current = null;
    };
    resizeCleanupRef.current?.();
    resizeCleanupRef.current = onUp;
    document.body.style.cursor = 'row-resize';
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  return (
    <section
      aria-label="工作区终端"
      className="v22-terminal"
      style={{ height: `${String(height)}px` }}
    >
      <div
        role="separator"
        aria-orientation="horizontal"
        aria-label="调整终端高度"
        tabIndex={0}
        className="v22-terminal__resize"
        onPointerDown={startResize}
        onKeyDown={(event) => {
          if (event.key === 'ArrowUp')
            setHeight((current) => Math.min(520, current + 20));
          if (event.key === 'ArrowDown')
            setHeight((current) => Math.max(140, current - 20));
        }}
      />
      <header className="v22-terminal__header">
        <V22Icon name="terminal" size={13} className="v22-terminal__icon" />
        <span className="v22-terminal__title">工作区终端</span>
        <span className="v22-terminal__meta">
          · {session.project.name} ·{' '}
          {effectiveStatus === 'running'
            ? 'PTY 运行中'
            : effectiveStatus === 'connecting'
              ? '正在连接…'
              : effectiveStatus === 'exited'
                ? '已退出'
                : '异常'}
        </span>
        <span className="v22-spacer" />
        {cwd &&
        (effectiveStatus === 'exited' || effectiveStatus === 'error') ? (
          <button
            type="button"
            className="v22-terminal__action"
            onClick={restartTerminal}
            title="重新启动终端会话"
          >
            重启终端
          </button>
        ) : null}
        <button
          type="button"
          className="v22-terminal__action"
          onClick={sendCtrlC}
          title="发送中断信号 (Ctrl+C)"
        >
          Ctrl+C
        </button>
        <button
          type="button"
          className="v22-terminal__action"
          onClick={clearTerminal}
          title="清空输出"
        >
          清屏
        </button>
        <button
          type="button"
          className="v22-terminal__close"
          aria-label="收起终端"
          title="收起终端 (Ctrl+J)"
          onClick={onClose}
        >
          <V22Icon name="down" size={13} />
        </button>
      </header>
      <pre
        ref={logRef}
        className="v22-terminal__log"
        role="log"
        aria-live="off"
        aria-label="终端输出"
      >
        {effectiveError !== null ? (
          <span className="v22-terminal__error">{effectiveError}</span>
        ) : output.length > 0 ? (
          output
        ) : (
          <span className="v22-terminal__placeholder">
            已挂载本机 PTY（{cwd}）。在下方输入命令并回车。
          </span>
        )}
      </pre>
      <form
        className="v22-terminal__form"
        onSubmit={(event) => {
          event.preventDefault();
          sendCommand(command);
        }}
      >
        <span className="v22-terminal__prompt" aria-hidden="true">
          ❯
        </span>
        <input
          ref={inputRef}
          type="text"
          className="v22-terminal__input"
          aria-label="终端命令"
          placeholder="输入命令，例如 git status"
          value={command}
          spellCheck={false}
          autoComplete="off"
          onChange={(event) => {
            setCommand(event.currentTarget.value);
          }}
          onKeyDown={(event) => {
            if (event.key === 'ArrowUp' && history.length > 0) {
              event.preventDefault();
              const next = Math.min(historyIndex + 1, history.length - 1);
              setHistoryIndex(next);
              setCommand(history[next] ?? '');
            } else if (event.key === 'ArrowDown') {
              event.preventDefault();
              const next = Math.max(-1, historyIndex - 1);
              setHistoryIndex(next);
              setCommand(next < 0 ? '' : (history[next] ?? ''));
            } else if (event.key === 'Escape') {
              event.preventDefault();
              onClose();
            }
          }}
        />
        <button
          type="submit"
          className="v22-terminal__run"
          disabled={command.trim().length === 0}
        >
          运行
        </button>
      </form>
    </section>
  );
}
