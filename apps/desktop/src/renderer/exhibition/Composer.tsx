import {
  useLayoutEffect,
  useRef,
  useState,
  type Dispatch,
  type RefObject,
} from 'react';
import { SUPPORTED_SLASH_COMMANDS, type DemoAction } from './engine/reducer';
import type {
  DemoEnvironment,
  DemoModelId,
  DemoPermissionMode,
  DemoSession,
  DemoState,
  DemoWorkspace,
} from './engine/types';
import { Icon, Kbd, Menu, MenuItem, useDismiss } from './ui';

const MODELS: { id: DemoModelId; note: string }[] = [
  { id: 'Claude Opus 5.5', note: '最强 · 复杂改动' },
  { id: 'Claude Sonnet 5.5', note: '均衡 · 日常' },
  { id: 'DeepSeek V4.1', note: '长上下文' },
  { id: 'Qwen3-Coder 32B', note: '本机离线' },
];
const MODES: {
  id: DemoPermissionMode;
  label: string;
  note: string;
  icon: string;
}[] = [
  { id: 'read', label: '只读', note: '只读取与分析，不写入', icon: 'eye' },
  {
    id: 'ask',
    label: '写入前询问',
    note: '每次写入前就地确认',
    icon: 'shield',
  },
  { id: 'auto', label: '自动', note: '离线沙箱内自动允许', icon: 'bolt' },
];
const ENVS: { id: DemoEnvironment; label: string; icon: string }[] = [
  { id: 'local', label: '本地沙箱', icon: 'folder' },
  { id: 'worktree', label: '独立工作树', icon: 'branch' },
];
const SLASH_HINT: Record<string, [string, string]> = {
  '/改动': ['打开改动 Diff', 'diff'],
  '/预览': ['打开产物预览', 'eye'],
  '/产物': ['打开产物预览', 'eye'],
  '/验收': ['打开验收与交付', 'flask'],
  '/日志': ['打开运行日志', 'logs'],
  '/终端': ['展开受限终端', 'terminal'],
  '/上下文': ['管理上下文文件', 'layers'],
  '/能力': ['查看能力与授权', 'bolt'],
  '/只读': ['权限切到只读', 'eye'],
  '/写入前询问': ['权限切到写入前询问', 'shield'],
  '/自动': ['权限切到自动', 'bolt'],
  '/分叉': ['从最近消息分叉出新线程', 'fork'],
};

interface Props {
  state: DemoState;
  session: DemoSession;
  workspace: DemoWorkspace;
  dispatch: Dispatch<DemoAction>;
  inputRef: RefObject<HTMLTextAreaElement | null>;
}

export default function Composer({
  state,
  session: s,
  workspace: w,
  dispatch,
  inputRef,
}: Props) {
  const [slashI, setSlashI] = useState(0);
  const [ctxI, setCtxI] = useState(0);
  const [menu, setMenu] = useState<null | 'model' | 'mode' | 'env'>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  useDismiss(!!menu, [menuRef], () => {
    setMenu(null);
  });
  const draft = s.draft;
  useLayoutEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${String(Math.min(220, Math.max(48, el.scrollHeight)))}px`;
  }, [draft, inputRef, s.id]);

  const slashTok = draft.startsWith('/')
    ? (draft.split(/\s+/)[0] ?? draft)
    : '';
  const slashOpen = slashTok !== '' && !draft.includes('\n');
  const slash = slashOpen
    ? SUPPORTED_SLASH_COMMANDS.filter((c) => c.startsWith(slashTok))
    : [];
  const ctxM = /(^|\s)@([^\s]*)$/.exec(draft);
  const ctxOpen = !slashOpen && ctxM !== null;
  const ctxQ = ctxM?.[2] ?? '';
  const ctxStart = ctxM ? ctxM.index + (ctxM[1] ?? '').length : -1;
  const ctxItems = ctxOpen
    ? s.contextItems.filter(
        (c) =>
          c.path.toLowerCase().includes(ctxQ.toLowerCase()) ||
          c.summary.toLowerCase().includes(ctxQ.toLowerCase()),
      )
    : [];
  const aSlash = Math.min(slashI, Math.max(0, slash.length - 1));
  const aCtx = Math.min(ctxI, Math.max(0, ctxItems.length - 1));
  const running = s.phase === 'running';
  const stopping = s.phase === 'stopping';
  const setDraft = (d: string) => {
    dispatch({ type: 'UPDATE_DRAFT', draft: d, sessionId: s.id });
  };
  const exec = (t: string) => {
    dispatch({ type: 'SEND_MESSAGE', text: t, sessionId: s.id });
    setSlashI(0);
    setCtxI(0);
    inputRef.current?.focus();
  };
  const send = () => {
    const t = draft.trim();
    if (t) exec(t);
  };
  const insertCtx = (path: string) => {
    if (ctxStart >= 0) setDraft(`${draft.slice(0, ctxStart)}@${path} `);
    setCtxI(0);
    inputRef.current?.focus();
  };
  const ctxPct = Math.max(0, Math.min(100, s.contextUsagePct));
  const mode = MODES.find((m) => m.id === s.permMode) ??
    MODES[1] ?? {
      id: 'ask' as DemoPermissionMode,
      label: '写入前询问',
      note: '每次写入前就地确认',
      icon: 'shield',
    };
  const env = ENVS.find((e) => e.id === s.environment) ??
    ENVS[0] ?? {
      id: 'local' as DemoEnvironment,
      label: '本地沙箱',
      icon: 'folder',
    };
  const attached = s.contextItems.filter((c) => c.group === 'attached');

  return (
    <div className="pointer-events-none absolute inset-x-0 bottom-0 z-20 px-6 max-md:px-3 pb-4 pt-10 bg-gradient-to-t from-canvas via-canvas/90 to-transparent">
      <div className="pointer-events-auto relative mx-auto max-w-[760px]">
        {slashOpen && slash.length > 0 && (
          <Popover label="斜杠命令" title="命令">
            {slash.map((c, i) => (
              <button
                key={c}
                type="button"
                role="option"
                aria-selected={i === aSlash}
                onMouseEnter={() => {
                  setSlashI(i);
                }}
                onMouseDown={(e) => {
                  e.preventDefault();
                  exec(c);
                }}
                className={`w-full h-8 px-2.5 rounded-lg flex items-center gap-2.5 text-left text-[12.5px] ${i === aSlash ? 'bg-ink/[.06]' : ''}`}
              >
                <Icon
                  name={SLASH_HINT[c]?.[1] ?? 'slash'}
                  size={13}
                  className="text-control"
                />
                <span className="font-medium text-ink">{c}</span>
                <span className="ml-auto text-[11.5px] text-ink-2 truncate">
                  {SLASH_HINT[c]?.[0]}
                </span>
              </button>
            ))}
          </Popover>
        )}
        {ctxOpen && (
          <Popover label="引用上下文" title="引用上下文">
            {ctxItems.length === 0 && (
              <div className="px-2.5 py-3 text-[12px] text-ink-2">
                没有匹配的文件
              </div>
            )}
            {ctxItems.map((c, i) => (
              <button
                key={c.id}
                type="button"
                role="option"
                aria-selected={i === aCtx}
                onMouseEnter={() => {
                  setCtxI(i);
                }}
                onMouseDown={(e) => {
                  e.preventDefault();
                  insertCtx(c.path);
                }}
                className={`w-full min-h-8 py-1 px-2.5 rounded-lg flex items-center gap-2.5 text-left ${i === aCtx ? 'bg-ink/[.06]' : ''}`}
              >
                <Icon
                  name={c.kind === 'log' ? 'logs' : 'file'}
                  size={13}
                  className="text-control"
                />
                <span className="min-w-0 flex-1">
                  <span className="block font-mono text-[11.5px] text-ink truncate">
                    {c.path}
                  </span>
                  <span className="block text-[11px] text-ink-2 truncate">
                    {c.summary}
                  </span>
                </span>
                <span className="text-[10.5px] text-ink-2 shrink-0">
                  {c.group === 'attached' ? '已加入' : c.sizeLabel}
                </span>
              </button>
            ))}
          </Popover>
        )}

        <div
          className={`rounded-[20px] bg-paper/95 backdrop-blur-md transition-shadow ${running ? 'shadow-[0_0_0_1px_rgba(51,60,80,.22),0_18px_44px_-22px_rgba(37,44,59,.5)]' : 'shadow-[0_0_0_1px_var(--color-silver),0_18px_44px_-24px_rgba(37,44,59,.45)]'} focus-within:shadow-[0_0_0_1px_var(--color-control),0_0_0_5px_rgba(51,60,80,.05),0_18px_44px_-22px_rgba(37,44,59,.5)]`}
        >
          {(s.queuedFollowUps.length > 0 || running) && (
            <div className="flex items-center gap-2 h-8 px-4 border-b border-silver/60 text-[11.5px] text-ink-2">
              {running && (
                <>
                  <span className="size-1.5 rounded-full bg-navy pi-pulse" />
                  <span className="text-ink font-medium">
                    运行中 {Math.min(s.stepCursor, s.totalSteps)}/{s.totalSteps}
                  </span>
                  <span>· 现在发送会排队，本轮结束后处理</span>
                </>
              )}
              <span className="flex-1" />
              {s.queuedFollowUps.length > 0 && (
                <span className="inline-flex items-center gap-1 text-[#7a5f3e]">
                  <Icon name="clock" size={11} />
                  已排队 {s.queuedFollowUps.length} 条补充
                </span>
              )}
            </div>
          )}
          {attached.length > 0 && !running && (
            <div className="flex flex-wrap items-center gap-1 px-3 pt-2.5">
              {attached.slice(0, 4).map((c) => (
                <span
                  key={c.id}
                  className="h-6 pl-1.5 pr-0.5 rounded-md bg-canvas shadow-[inset_0_0_0_1px_rgba(44,53,71,.07)] inline-flex items-center gap-1 text-[11px] max-w-[200px]"
                  title={`${c.path} · ${c.summary}`}
                >
                  <Icon name="file" size={10} className="text-control" />
                  <span className="font-mono truncate">
                    {c.path.split('/').pop()}
                  </span>
                  <button
                    type="button"
                    aria-label={`移出上下文 ${c.path}`}
                    onClick={() => {
                      dispatch({
                        type: 'TOGGLE_CONTEXT_ITEM',
                        itemId: c.id,
                        sessionId: s.id,
                      });
                    }}
                    className="pi-focus size-4 rounded grid place-items-center text-ink-2 hover:text-berry hover:bg-paper"
                  >
                    <Icon name="x" size={8} />
                  </button>
                </span>
              ))}
              {attached.length > 4 && (
                <button
                  type="button"
                  onClick={() => {
                    dispatch({
                      type: 'OPEN_RIGHT_SURFACE',
                      surface: 'context',
                      sessionId: s.id,
                    });
                  }}
                  className="pi-focus h-6 px-1.5 rounded-md text-[11px] text-ink-2 hover:text-ink"
                >
                  +{attached.length - 4}
                </button>
              )}
            </div>
          )}
          <textarea
            ref={inputRef}
            value={draft}
            rows={1}
            aria-label="输入消息"
            spellCheck={false}
            placeholder={
              running
                ? '补充说明，会在本轮结束后处理…'
                : w.readOnly
                  ? '只读工作区：提问或巡检，输入 / 查看命令，@ 引用文件'
                  : '描述任务，输入 / 查看命令，@ 引用文件'
            }
            onChange={(e) => {
              setDraft(e.target.value);
            }}
            onKeyDown={(e) => {
              if (e.nativeEvent.isComposing) return;
              if (slashOpen && slash.length) {
                if (e.key === 'ArrowDown') {
                  e.preventDefault();
                  setSlashI((i) => (i + 1) % slash.length);
                  return;
                }
                if (e.key === 'ArrowUp') {
                  e.preventDefault();
                  setSlashI((i) => (i - 1 + slash.length) % slash.length);
                  return;
                }
                if ((e.key === 'Enter' && !e.shiftKey) || e.key === 'Tab') {
                  e.preventDefault();
                  const c = slash[aSlash];
                  if (c) exec(c);
                  return;
                }
                if (e.key === 'Escape') {
                  e.preventDefault();
                  setDraft('');
                  return;
                }
              }
              if (ctxOpen && ctxItems.length) {
                if (e.key === 'ArrowDown') {
                  e.preventDefault();
                  setCtxI((i) => (i + 1) % ctxItems.length);
                  return;
                }
                if (e.key === 'ArrowUp') {
                  e.preventDefault();
                  setCtxI((i) => (i - 1 + ctxItems.length) % ctxItems.length);
                  return;
                }
                if ((e.key === 'Enter' && !e.shiftKey) || e.key === 'Tab') {
                  e.preventDefault();
                  const c = ctxItems[aCtx];
                  if (c) insertCtx(c.path);
                  return;
                }
                if (e.key === 'Escape') {
                  e.preventDefault();
                  setDraft(draft.slice(0, ctxStart));
                  return;
                }
              }
              if (e.key === 'Escape') {
                (e.target as HTMLTextAreaElement).blur();
                return;
              }
              if (e.key !== 'Enter') return;
              const go =
                state.sendShortcut === 'enter'
                  ? !e.shiftKey && !e.ctrlKey && !e.metaKey
                  : e.ctrlKey || e.metaKey;
              if (go) {
                e.preventDefault();
                send();
              }
            }}
            className="block w-full resize-none bg-transparent px-4 pt-3 pb-1 text-[14.5px] leading-[23px] placeholder:text-control max-h-[220px]"
          />

          <div
            ref={menuRef}
            className="relative flex items-center gap-1 px-2 pb-2 pt-1 min-w-0"
          >
            <Chip
              label="选择模型"
              onClick={() => {
                setMenu(menu === 'model' ? null : 'model');
              }}
              open={menu === 'model'}
            >
              <Icon name="sparkle" size={12} />
              {s.model}
            </Chip>
            <Chip
              label="权限档位"
              onClick={() => {
                setMenu(menu === 'mode' ? null : 'mode');
              }}
              open={menu === 'mode'}
              tone={s.permMode === 'auto' ? 'warn' : undefined}
            >
              <Icon name={mode.icon} size={12} />
              {mode.label}
            </Chip>
            <Chip
              label="执行环境"
              onClick={() => {
                if (!w.readOnly) setMenu(menu === 'env' ? null : 'env');
              }}
              open={menu === 'env'}
              disabled={w.readOnly}
            >
              <Icon name={w.readOnly ? 'lock' : env.icon} size={12} />
              {w.readOnly ? '只读归档' : env.label}
            </Chip>
            {s.scenarioId && (
              <button
                type="button"
                disabled={running}
                onClick={() => {
                  if (s.scenarioId) {
                    dispatch({
                      type: 'PLAY_SCENARIO',
                      scenarioId: s.scenarioId,
                    });
                  }
                }}
                title="从头重演这个剧本"
                className="pi-focus h-7 px-2 rounded-lg inline-flex items-center gap-1 text-[11.5px] text-ink-2 hover:text-ink hover:bg-ink/[.05] disabled:opacity-35"
              >
                <Icon name="replay" size={12} />
                <span className="max-xl:hidden">重演剧本</span>
              </button>
            )}
            <span className="flex-1" />
            <span className="hidden 2xl:inline-flex items-center gap-1 whitespace-nowrap text-[10.5px] text-ink-2 mr-1">
              {state.sendShortcut === 'enter' ? (
                <>
                  <Kbd>Enter</Kbd> 发送
                </>
              ) : (
                <>
                  <Kbd>Ctrl</Kbd> <Kbd>Enter</Kbd> 发送
                </>
              )}
            </span>
            <Ring
              pct={ctxPct}
              onClick={() => {
                dispatch({
                  type: 'OPEN_RIGHT_SURFACE',
                  surface: 'context',
                  sessionId: s.id,
                });
              }}
            />
            {(running || stopping) && (
              <button
                type="button"
                aria-label="停止运行"
                title="停止运行"
                disabled={stopping}
                onClick={() => {
                  dispatch({ type: 'STOP_RUN', sessionId: s.id });
                }}
                className="pi-focus h-8 px-2.5 rounded-[10px] border border-silver bg-paper text-[12px] text-ink inline-flex items-center gap-1.5 hover:border-control disabled:opacity-50"
              >
                <Icon name="stop" size={12} />
                {stopping ? '停止中…' : '停止'}
              </button>
            )}
            <button
              type="button"
              onClick={send}
              disabled={!draft.trim()}
              aria-label={running ? '排队补充' : '发送消息'}
              title={running ? '排队补充' : '发送'}
              className="pi-focus h-8 min-w-8 px-2 rounded-[10px] bg-navy text-paper inline-flex items-center justify-center gap-1 text-[12px] font-medium hover:bg-navy-deep disabled:opacity-30 transition-colors"
            >
              <Icon name="send" size={14} />
              {running && '排队'}
            </button>

            {menu && (
              <div className="absolute left-2 bottom-full mb-2 z-30">
                {menu === 'model' && (
                  <Menu label="选择模型" className="w-[240px]">
                    {MODELS.map((m) => (
                      <MenuItem
                        key={m.id}
                        checked={s.model === m.id}
                        hint={m.note}
                        onClick={() => {
                          dispatch({
                            type: 'SET_MODEL',
                            model: m.id,
                            sessionId: s.id,
                          });
                          setMenu(null);
                        }}
                      >
                        {m.id}
                      </MenuItem>
                    ))}
                    <div className="px-2.5 pt-1.5 pb-1 mt-1 border-t border-silver/60 text-[10.5px] text-ink-2">
                      离线演示 · 不调用任何模型
                    </div>
                  </Menu>
                )}
                {menu === 'mode' && (
                  <Menu label="权限档位" className="w-[248px]">
                    {MODES.map((m) => (
                      <MenuItem
                        key={m.id}
                        icon={m.icon}
                        checked={s.permMode === m.id}
                        hint={m.note}
                        onClick={() => {
                          dispatch({
                            type: 'SET_PERMISSION_MODE',
                            mode: m.id,
                            sessionId: s.id,
                          });
                          setMenu(null);
                        }}
                      >
                        {m.label}
                      </MenuItem>
                    ))}
                  </Menu>
                )}
                {menu === 'env' && (
                  <Menu label="执行环境" className="w-[220px]">
                    {ENVS.map((e) => (
                      <MenuItem
                        key={e.id}
                        icon={e.icon}
                        checked={s.environment === e.id}
                        disabled={running}
                        onClick={() => {
                          dispatch({
                            type: 'SET_ENVIRONMENT',
                            environment: e.id,
                            sessionId: s.id,
                          });
                          setMenu(null);
                        }}
                      >
                        {e.label}
                      </MenuItem>
                    ))}
                  </Menu>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function Popover({
  label,
  title,
  children,
}: {
  label: string;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <div
      role="listbox"
      aria-label={label}
      className="pi-rise absolute bottom-full left-0 right-0 mb-2 z-30 rounded-2xl bg-paper/97 backdrop-blur-md shadow-[0_0_0_1px_var(--color-silver),0_20px_44px_-20px_rgba(37,44,59,.45)] p-1 max-h-[300px] overflow-y-auto"
    >
      <div className="px-2.5 pt-1.5 pb-1 flex text-[10.5px] text-ink-2">
        {title}
        <span className="ml-auto">
          <Kbd>↑↓</Kbd> 选择 · <Kbd>Enter</Kbd> 执行 · <Kbd>Esc</Kbd> 关闭
        </span>
      </div>
      {children}
    </div>
  );
}

function Chip({
  children,
  onClick,
  open,
  label,
  tone,
  disabled,
}: {
  children: React.ReactNode;
  onClick: () => void;
  open: boolean;
  label: string;
  tone?: 'warn';
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-haspopup="menu"
      aria-expanded={open}
      onClick={onClick}
      disabled={disabled}
      className={`pi-focus h-7 px-2 rounded-lg inline-flex items-center gap-1.5 text-[11.5px] whitespace-nowrap transition-colors disabled:cursor-default ${tone === 'warn' ? 'bg-gold-soft/80 text-[#6d5436]' : open ? 'bg-ink/[.07] text-ink' : 'text-ink-2 hover:text-ink hover:bg-ink/[.05]'} disabled:hover:bg-transparent disabled:hover:text-ink-2`}
    >
      {children}
      {!disabled && <Icon name="down" size={10} className="opacity-50" />}
    </button>
  );
}

/** context usage ring — click to manage context */
function Ring({ pct, onClick }: { pct: number; onClick: () => void }) {
  const r = 7,
    c = 2 * Math.PI * r;
  const hot = pct >= 80;
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={`上下文占用 ${String(pct)}%`}
      title={`上下文占用 ${String(pct)}% · 点击管理`}
      className="pi-focus h-8 px-1.5 rounded-lg inline-flex items-center gap-1 text-[10.5px] text-ink-2 hover:bg-ink/[.05] tabular-nums"
    >
      <svg
        width="18"
        height="18"
        viewBox="0 0 18 18"
        aria-hidden
        className="-rotate-90"
      >
        <circle
          cx="9"
          cy="9"
          r={r}
          fill="none"
          stroke="var(--color-silver)"
          strokeWidth="2"
        />
        <circle
          cx="9"
          cy="9"
          r={r}
          fill="none"
          stroke={hot ? 'var(--color-berry)' : 'var(--color-navy)'}
          strokeOpacity={hot ? 1 : 0.7}
          strokeWidth="2"
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - pct / 100)}
          style={{ transition: 'stroke-dashoffset .4s ease' }}
        />
      </svg>
      {pct}%
    </button>
  );
}
