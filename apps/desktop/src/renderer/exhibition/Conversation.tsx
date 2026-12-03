import { Fragment, useEffect, useRef, useState, type Dispatch } from 'react';
import { HazelCompanion } from '../components/HazelCompanion';
import { SCENARIO_DEFINITIONS, type DemoAction } from './engine/reducer';
import type {
  DemoBlock,
  DemoPermissionBlock,
  DemoRunBlock,
  DemoRunStep,
  DemoSession,
  DemoWorkspace,
} from './engine/types';
import { Button, Icon, Kbd, Mark } from './ui';

interface Props {
  session: DemoSession;
  workspace: DemoWorkspace;
  dispatch: Dispatch<DemoAction>;
  keyboardActive: boolean;
  focusComposer: () => void;
}

const TOOL_LABEL: Record<string, string> = {
  read_file: '读取',
  list_directory: '列目录',
  search_in_files: '检索',
  edit_file: '编辑',
  run_verify: '验证',
};
const fmtMs = (ms?: number) =>
  ms === undefined
    ? ''
    : ms >= 1000
      ? `${(ms / 1000).toFixed(1)}s`
      : `${String(ms)}ms`;
const resolveChip = (s: DemoSession, chip: string) =>
  s.diffFiles.find((f) => f.path === chip || f.path.endsWith(`/${chip}`))
    ?.path ?? null;

export default function Conversation(p: Props) {
  const { session: s } = p;
  const ref = useRef<HTMLDivElement>(null);
  const pinned = useRef(true);
  const [unseenSessionId, setUnseenSessionId] = useState<string | null>(null);
  const unseen = unseenSessionId === s.id;
  const lastAgent = [...s.blocks].reverse().find((b) => b.kind === 'agent');
  const sig = `${String(s.blocks.length)}:${String(lastAgent?.text.length ?? 0)}:${s.phase}`;
  // follow new output only while the reader is already at the bottom
  useEffect(() => {
    if (pinned.current) {
      ref.current?.scrollTo({ top: ref.current.scrollHeight });
    } else {
      setUnseenSessionId(s.id);
    }
  }, [sig, s.id]);
  useEffect(() => {
    pinned.current = true;
    requestAnimationFrame(() =>
      ref.current?.scrollTo({ top: ref.current.scrollHeight }),
    );
  }, [s.id]);

  if (!s.blocks.length) return <Empty {...p} />;
  return (
    <div className="relative flex-1 min-h-0 flex flex-col">
      <div
        ref={ref}
        aria-label="对话流"
        role="log"
        onScroll={(e) => {
          const t = e.currentTarget;
          pinned.current = t.scrollHeight - t.scrollTop - t.clientHeight < 96;
          if (pinned.current) setUnseenSessionId(null);
        }}
        className="flex-1 min-h-0 overflow-y-auto"
      >
        <ol className="mx-auto w-full max-w-[760px] px-6 max-md:px-4 pt-8 pb-44 flex flex-col gap-5">
          {s.blocks.map((b, i) => (
            <Fragment key={b.id}>
              <Block b={b} i={i} {...p} />
            </Fragment>
          ))}
        </ol>
      </div>
      {unseen && (
        <button
          type="button"
          onClick={() => {
            ref.current?.scrollTo({
              top: ref.current.scrollHeight,
              behavior: 'smooth',
            });
            setUnseenSessionId(null);
          }}
          className="pi-focus pi-rise absolute bottom-40 left-1/2 -translate-x-1/2 z-10 h-8 pl-2.5 pr-3 rounded-full bg-navy text-paper text-[12px] inline-flex items-center gap-1.5 shadow-[0_8px_20px_-8px_rgba(37,44,59,.6)]"
        >
          <Icon name="down" size={12} />
          {s.phase === 'running' ? '有新的进展' : '有新内容'}
        </button>
      )}
    </div>
  );
}

function Block({
  b,
  i,
  session: s,
  dispatch,
  keyboardActive,
  focusComposer,
}: Props & { b: DemoBlock; i: number }) {
  switch (b.kind) {
    case 'user':
      return (
        <li className="group self-end max-w-[82%] flex flex-col items-end gap-1">
          {b.queued && (
            <span className="text-[11px] text-[#7a5f3e] inline-flex items-center gap-1">
              <Icon name="clock" size={11} />
              已排队 · 本轮结束后处理
            </span>
          )}
          <div className="rounded-[18px] rounded-br-[6px] bg-[#efe9df] text-ink px-4 py-2.5 text-[14px] leading-[23px] whitespace-pre-wrap break-words shadow-[inset_0_0_0_1px_rgba(122,95,62,.08)]">
            {b.text}
          </div>
          <div className="flex gap-0.5 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity">
            <Ghost
              icon="copy"
              label="复制"
              onClick={() => {
                void navigator.clipboard
                  .writeText(b.text)
                  .catch(() => undefined);
              }}
            />
            <Ghost
              icon="fork"
              label="分叉"
              onClick={() => {
                dispatch({
                  type: 'FORK_FROM_MESSAGE',
                  sessionId: s.id,
                  messageIndex: i,
                });
              }}
            />
          </div>
        </li>
      );
    case 'agent':
      return (
        <li className="group flex flex-col gap-1.5">
          <div className="flex items-center gap-1.5 text-[11.5px] text-ink-2">
            <span className="text-ink">
              <Mark size={15} />
            </span>
            <span className="font-medium text-ink">Pioneer</span>
            <span>· {b.model}</span>
            {b.streaming && (
              <span className="inline-flex items-center gap-1 text-navy">
                <span className="size-1 rounded-full bg-navy pi-pulse" />
                生成中
              </span>
            )}
          </div>
          <div className="pl-[21px] text-[15px] leading-[27px] tracking-[.005em] text-ink whitespace-pre-wrap break-words max-w-[66ch]">
            {b.text.trimEnd()}
            {b.streaming && (
              <span className="pi-caret inline-block w-[2px] h-[1.05em] ml-0.5 align-[-3px] bg-navy/70" />
            )}
          </div>
          {b.fileChips && b.fileChips.length > 0 && (
            <div className="pl-[21px] flex flex-wrap gap-1.5">
              {b.fileChips.map((c) => (
                <button
                  key={c}
                  type="button"
                  title={`在检查器中查看 ${c}`}
                  onClick={() => {
                    dispatch({
                      type: 'OPEN_RIGHT_SURFACE',
                      surface: 'diff',
                      sessionId: s.id,
                    });
                    const t = resolveChip(s, c);
                    if (t)
                      dispatch({
                        type: 'SET_ACTIVE_DIFF_FILE',
                        path: t,
                        sessionId: s.id,
                      });
                  }}
                  className="pi-focus h-6 pl-1.5 pr-2 rounded-md bg-paper shadow-[0_0_0_1px_var(--color-silver)] hover:shadow-[0_0_0_1px_var(--color-control)] inline-flex items-center gap-1 font-mono text-[11.5px] text-ink"
                >
                  <Icon name="file" size={11} className="text-control" />
                  {c}
                </button>
              ))}
            </div>
          )}
          {!b.streaming && (
            <div className="pl-[17px] flex gap-0.5 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity">
              <Ghost
                icon="copy"
                label="复制"
                onClick={() => {
                  void navigator.clipboard
                    .writeText(b.fullText)
                    .catch(() => undefined);
                }}
              />
              <Ghost
                icon="fork"
                label="从这里分叉"
                onClick={() => {
                  dispatch({
                    type: 'FORK_FROM_MESSAGE',
                    sessionId: s.id,
                    messageIndex: i,
                  });
                }}
              />
            </div>
          )}
        </li>
      );
    case 'notice': {
      if (b.tone === 'neutral' || b.tone === 'ok')
        return (
          <li
            className={`flex gap-2 text-[12.5px] leading-5 pl-0.5 ${b.tone === 'ok' ? 'text-mint-ink' : 'text-ink-2'}`}
          >
            <Icon
              name={b.tone === 'ok' ? 'check' : 'info'}
              size={13}
              className="mt-[3px]"
            />
            <span>
              <span className="font-medium">{b.title}</span>
              {b.text && <span className="opacity-90"> · {b.text}</span>}
            </span>
          </li>
        );
      const warn = b.tone === 'warn';
      return (
        <li
          role={warn ? undefined : 'alert'}
          className={`rounded-xl px-3.5 py-2.5 flex gap-2.5 text-[12.5px] leading-[19px] ${warn ? 'bg-gold-soft/60 shadow-[inset_0_0_0_1px_rgba(198,175,148,.55)] text-[#5f4a2f]' : 'bg-rose/45 shadow-[inset_0_0_0_1px_rgba(148,75,89,.22)] text-berry'}`}
        >
          <Icon name="alert" size={14} className="mt-[2px]" />
          <span>
            <span className="font-medium block">{b.title}</span>
            {b.text}
          </span>
        </li>
      );
    }
    case 'divider':
      return (
        <li
          role="separator"
          className="flex items-center gap-3 text-[11px] text-ink-2 py-0.5"
        >
          <span className="flex-1 h-px bg-silver/80" />
          {b.label}
          <span className="flex-1 h-px bg-silver/80" />
        </li>
      );
    case 'permission':
      return (
        <Approval
          b={b}
          s={s}
          dispatch={dispatch}
          keyboardActive={keyboardActive}
          focusComposer={focusComposer}
        />
      );
    case 'run':
      return <Run b={b} s={s} dispatch={dispatch} />;
  }
}

function Ghost({
  icon,
  label,
  onClick,
}: {
  icon: string;
  label: string;
  onClick: () => void;
}) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      onClick={() => {
        onClick();
        setDone(true);
        setTimeout(() => {
          setDone(false);
        }, 1100);
      }}
      aria-label={label}
      title={label}
      className="pi-focus h-6 px-1.5 rounded-md inline-flex items-center gap-1 text-[11px] text-ink-2 hover:text-ink hover:bg-ink/[.05]"
    >
      <Icon name={done && icon === 'copy' ? 'check' : icon} size={12} />
      {label}
    </button>
  );
}

/* ───── tool steps: one line when folded, a hairline timeline when open ───── */
function Run({
  b,
  s,
  dispatch,
}: {
  b: DemoRunBlock;
  s: DemoSession;
  dispatch: Dispatch<DemoAction>;
}) {
  const done = b.steps.filter((x) => x.status === 'done').length;
  const running = b.steps.some((x) => x.status === 'running');
  const waiting = b.steps.some((x) => x.status === 'waiting');
  const stopped = b.steps.some((x) => x.status === 'stopped');
  const total = b.steps.reduce(
    (n, x) => n + (x.status === 'done' ? (x.durationMs ?? 0) : 0),
    0,
  );
  const cur = b.steps.find(
    (x) => x.status === 'running' || x.status === 'waiting',
  );
  const head = running
    ? `正在${TOOL_LABEL[cur?.tool ?? ''] ?? '执行'} · ${cur?.title ?? ''}`
    : waiting
      ? `等待授权 · ${cur?.title ?? ''}`
      : stopped
        ? `已停止 · 完成 ${String(done)}/${String(b.steps.length)} 步`
        : done === b.steps.length
          ? `已完成 ${String(b.steps.length)} 步`
          : b.title;
  const [sel, setSel] = useState<string | null>(null);
  return (
    <li aria-label={b.title}>
      <button
        type="button"
        onClick={() => {
          dispatch({ type: 'TOGGLE_RUN_CARD', blockId: b.id, sessionId: s.id });
        }}
        aria-expanded={!b.collapsed}
        className="pi-focus group w-full h-8 -mx-2 px-2 rounded-lg flex items-center gap-2 text-left hover:bg-ink/[.035]"
        style={{ width: 'calc(100% + 16px)' }}
      >
        <span className="size-[18px] grid place-items-center shrink-0">
          {running ? (
            <span className="size-2 rounded-full bg-navy pi-pulse" />
          ) : waiting ? (
            <Icon name="shield" size={13} className="text-[#a07f55]" />
          ) : stopped ? (
            <Icon name="stop" size={12} className="text-control" />
          ) : (
            <Icon name="check" size={13} className="text-mint-ink" />
          )}
        </span>
        <span className="text-[13px] font-medium text-ink truncate">
          {head}
        </span>
        <span className="text-[11.5px] text-ink-2 shrink-0 tabular-nums">
          {done}/{b.steps.length}
          {total > 0 && ` · ${fmtMs(total)}`}
        </span>
        <span className="flex-1" />
        <Icon
          name="down"
          size={12}
          className={`text-control transition-transform ${b.collapsed ? '' : 'rotate-180'}`}
        />
      </button>
      {!b.collapsed && (
        <ol className="ml-[8px] pl-[18px] border-l border-silver/90 mt-1 flex flex-col">
          {b.steps.map((st) => (
            <Step
              key={st.id}
              st={st}
              open={sel === st.id}
              toggle={() => {
                setSel(sel === st.id ? null : st.id);
              }}
            />
          ))}
        </ol>
      )}
    </li>
  );
}

function Step({
  st,
  open,
  toggle,
}: {
  st: DemoRunStep;
  open: boolean;
  toggle: () => void;
}) {
  const dot = {
    done: <Icon name="check" size={9} className="text-mint-ink" />,
    running: <span className="size-1.5 rounded-full bg-navy pi-pulse" />,
    waiting: <span className="size-1.5 rounded-full bg-gold" />,
    stopped: <span className="size-1.5 rounded-sm bg-control" />,
    pending: <span className="size-1 rounded-full bg-silver" />,
  }[st.status];
  return (
    <li className="relative py-[3px]">
      <span className="absolute -left-[26px] top-[8px] size-4 rounded-full bg-canvas grid place-items-center">
        {dot}
      </span>
      <button
        type="button"
        onClick={toggle}
        aria-expanded={open}
        className="pi-focus group w-full text-left flex items-baseline gap-2 rounded-md px-1 -mx-1 hover:bg-ink/[.03]"
      >
        <span
          className={`shrink-0 w-8 font-mono text-[10.5px] ${st.tool === 'edit_file' ? 'text-[#8a6a42]' : st.tool === 'run_verify' ? 'text-navy' : 'text-ink-2'}`}
        >
          {TOOL_LABEL[st.tool ?? ''] ?? '步骤'}
        </span>
        <span
          className={`text-[13px] ${st.status === 'pending' ? 'text-ink-2' : 'text-ink'} ${st.status === 'running' ? 'font-medium' : ''}`}
        >
          {st.title}
        </span>
        {st.target && (
          <span className="font-mono text-[11px] text-ink-2 truncate min-w-0">
            {st.target.split('/').pop()}
          </span>
        )}
        <span className="ml-auto shrink-0 font-mono text-[10.5px] text-ink-2 tabular-nums">
          {st.status === 'done'
            ? fmtMs(st.durationMs)
            : st.status === 'running'
              ? '…'
              : st.status === 'waiting'
                ? '待授权'
                : ''}
        </span>
      </button>
      {open && (
        <div className="pi-rise mt-1 mb-1.5 ml-10 rounded-lg bg-paper shadow-[0_0_0_1px_var(--color-silver)] px-3 py-2 text-[12px] leading-[18px]">
          <div className="text-ink-2">{st.detail}</div>
          {st.target && (
            <div className="mt-1.5 font-mono text-[11px] text-ink break-all">
              <span className="text-control select-none">
                {st.tool ?? 'target'}(
              </span>
              {st.target}
              <span className="text-control select-none">)</span>
            </div>
          )}
          {st.durationMs !== undefined && (
            <div className="mt-1 font-mono text-[10.5px] text-ink-2">
              耗时 {fmtMs(st.durationMs)} · 状态 {st.status}
            </div>
          )}
        </div>
      )}
    </li>
  );
}

/* ───── in-place approval: four facts, three decisions, keyboard Y / S / N ───── */
function Approval({
  b,
  s,
  dispatch,
  keyboardActive,
  focusComposer,
}: {
  b: DemoPermissionBlock;
  s: DemoSession;
  dispatch: Dispatch<DemoAction>;
  keyboardActive: boolean;
  focusComposer: () => void;
}) {
  const primary = useRef<HTMLButtonElement>(null);
  const focusRef = useRef(focusComposer);
  useEffect(() => {
    focusRef.current = focusComposer;
  }, [focusComposer]);
  const decide = (decision: 'once' | 'session' | 'deny' | 'recheck') => {
    dispatch({
      type: 'DECIDE_PERMISSION',
      permissionId: b.permissionId,
      decision,
      sessionId: s.id,
    });
    if (decision !== 'recheck')
      requestAnimationFrame(() => {
        focusRef.current();
      });
  };
  const isOpen = b.status === 'open';
  // bring the card into view and onto the keyboard path when it appears, without stealing focus from typing
  useEffect(() => {
    if (!isOpen || !keyboardActive) return;
    const ae = document.activeElement as HTMLElement | null;
    if (!ae || (ae.tagName !== 'TEXTAREA' && ae.tagName !== 'INPUT'))
      primary.current?.focus({ preventScroll: true });
    primary.current
      ?.closest('li')
      ?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [isOpen, keyboardActive]);
  useEffect(() => {
    if (!isOpen || !keyboardActive) return;
    const h = (e: KeyboardEvent) => {
      if (
        e.defaultPrevented ||
        e.ctrlKey ||
        e.metaKey ||
        e.altKey ||
        e.isComposing
      )
        return;
      const t = document.activeElement as HTMLElement | null;
      if (
        t &&
        (t.tagName === 'INPUT' ||
          t.tagName === 'TEXTAREA' ||
          t.isContentEditable)
      )
        return;
      if (document.querySelector('[role="dialog"]')) return;
      const k = e.key.toLowerCase();
      if (e.key === 'Escape') {
        e.preventDefault();
        focusRef.current();
        return;
      }
      const d =
        k === 'y' ? 'once' : k === 's' ? 'session' : k === 'n' ? 'deny' : null;
      if (d) {
        e.preventDefault();
        dispatch({
          type: 'DECIDE_PERMISSION',
          permissionId: b.permissionId,
          decision: d,
          sessionId: s.id,
        });
        requestAnimationFrame(() => {
          focusRef.current();
        });
      }
    };
    window.addEventListener('keydown', h);
    return () => {
      window.removeEventListener('keydown', h);
    };
  }, [isOpen, keyboardActive, b.permissionId, s.id, dispatch]);

  if (!isOpen)
    return (
      <li className="flex flex-wrap items-center gap-2 text-[12px] text-ink-2 pl-0.5">
        <Icon
          name={b.status === 'denied' ? 'x' : 'shield'}
          size={12}
          className={b.status === 'denied' ? 'text-berry' : 'text-mint-ink'}
        />
        <span>
          {b.decidedLabel ?? (b.status === 'denied' ? '已拒绝' : '已授权')} ·{' '}
          <span className="font-mono text-[11.5px]">
            {b.target.split('/').pop()}
          </span>
        </span>
        {b.status === 'denied' && (
          <Button
            size="xs"
            variant="outline"
            icon="replay"
            onClick={() => {
              decide('recheck');
            }}
          >
            重新核查
          </Button>
        )}
      </li>
    );
  const rows: [string, string, boolean?][] = [
    ['操作', b.operation, true],
    ['目标文件', b.target, true],
    ['安全范围', b.scope, true],
    ['有效期', b.expiry],
  ];
  const key = (k: string) => (
    <span className="ml-1 font-mono text-[10px] opacity-60">{k}</span>
  );
  return (
    <li>
      <section
        role="group"
        aria-label="就地授权"
        className="pi-rise rounded-2xl bg-paper overflow-hidden shadow-[0_0_0_1px_rgba(198,175,148,.75),0_16px_36px_-24px_rgba(122,95,62,.55),0_2px_4px_-2px_rgba(37,44,59,.08)]"
      >
        <div className="flex items-start gap-3 px-4 pt-3.5">
          <span className="size-8 rounded-[10px] bg-gold-soft text-[#7a5f3e] grid place-items-center shrink-0 shadow-[inset_0_0_0_1px_rgba(198,175,148,.5)]">
            <Icon name="shield" size={15} />
          </span>
          <div className="min-w-0">
            <h3 className="text-[14px] font-semibold text-ink">
              允许写入这个文件吗？
            </h3>
            <p className="text-[12.5px] leading-[19px] text-ink-2 mt-0.5">
              {b.reason}
            </p>
          </div>
        </div>
        <dl className="mx-4 mt-3 rounded-xl bg-canvas/80 shadow-[inset_0_0_0_1px_rgba(44,53,71,.05)] divide-y divide-silver/60">
          {rows.map(([k, v, mono]) => (
            <div
              key={k}
              className="grid grid-cols-[72px_1fr] gap-3 px-3 py-[7px] text-[12px]"
            >
              <dt className="text-ink-2">{k}</dt>
              <dd
                className={`text-ink break-all ${mono ? 'font-mono text-[11.5px]' : ''}`}
              >
                {v}
              </dd>
            </div>
          ))}
        </dl>
        <div className="flex flex-wrap items-center gap-1.5 px-4 py-3">
          <Button
            ref={primary}
            variant="primary"
            onClick={() => {
              decide('once');
            }}
          >
            允许本次{key('Y')}
          </Button>
          <Button
            variant="outline"
            onClick={() => {
              decide('session');
            }}
          >
            本会话允许{key('S')}
          </Button>
          <span className="flex-1" />
          <Button
            variant="quiet"
            onClick={() => {
              decide('deny');
            }}
          >
            拒绝{key('N')}
          </Button>
        </div>
        {keyboardActive && (
          <div className="px-4 pb-2.5 -mt-1 text-[10.5px] text-ink-2">
            按 <Kbd>Y</Kbd> <Kbd>S</Kbd> <Kbd>N</Kbd> 直接决定 · <Kbd>Esc</Kbd>{' '}
            回到输入框
          </div>
        )}
      </section>
    </li>
  );
}

/* ───── empty thread: Hazel appears once, quietly, and never over the composer ───── */
function Empty({ session: s, workspace: w, dispatch }: Props) {
  const sc = SCENARIO_DEFINITIONS.find((d) => d.workspaceId === w.id);
  return (
    <div className="flex-1 min-h-0 overflow-y-auto flex">
      <div className="m-auto w-full max-w-[640px] px-6 pt-10 pb-48 flex flex-col items-center text-center">
        <div className="w-[84px] h-[84px] flex items-center justify-center opacity-90 select-none pointer-events-none">
          <HazelCompanion pose="reading" />
        </div>
        <h2 className="mt-3 font-serif text-[24px] leading-9 font-medium text-ink">
          在 {w.name} 里，想先做什么？
        </h2>
        <p className="mt-1 text-[12.5px] text-ink-2">{w.summary}</p>
        <div className="mt-6 w-full flex flex-col gap-1.5">
          {w.starterPrompts.map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => {
                dispatch({ type: 'UPDATE_DRAFT', draft: t, sessionId: s.id });
              }}
              className="pi-focus group w-full h-11 px-4 rounded-xl bg-paper shadow-[0_0_0_1px_var(--color-silver)] hover:shadow-[0_0_0_1px_var(--color-control)] flex items-center gap-3 text-left text-[13.5px] text-ink"
            >
              <Icon name="sparkle" size={13} className="text-control" />
              <span className="flex-1 truncate">{t}</span>
              <Icon
                name="forward"
                size={12}
                className="text-control opacity-0 group-hover:opacity-100 transition-opacity"
              />
            </button>
          ))}
          {sc && (
            <button
              type="button"
              onClick={() => {
                dispatch({ type: 'PLAY_SCENARIO', scenarioId: sc.id });
              }}
              className="pi-focus w-full h-11 px-4 rounded-xl border border-dashed border-control/50 hover:border-control flex items-center gap-3 text-left text-[13px] text-ink-2 hover:text-ink"
            >
              <Icon name="play" size={12} />
              <span className="flex-1 truncate">播放剧本：{sc.title}</span>
              <span className="text-[11px]">{sc.subtitle}</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
