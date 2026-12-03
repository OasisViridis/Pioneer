import { useEffect, useMemo, useRef, useState, type Dispatch } from 'react';
import {
  SCENARIO_DEFINITIONS,
  canGoBack,
  canGoForward,
  getActiveSession,
  type DemoAction,
} from './engine/reducer';
import type {
  DemoSpeed,
  DemoState,
  DemoToast,
  RightPanelSurfaceKind,
} from './engine/types';
import type { ExhibitionWindowTarget } from './window-protocol';
import { SURFACES } from './Inspector';
import {
  Button,
  Icon,
  IconBtn,
  Kbd,
  ProjectBadge,
  StatusDot,
  statusOf,
} from './ui';

/* ───── Command palette ───── */
interface Cmd {
  id: string;
  group: string;
  label: string;
  hint?: string;
  icon?: string;
  kbd?: string;
  badge?: { code: string; ws: string };
  run: (shift: boolean) => void;
  danger?: boolean;
}

export function CommandPalette({
  open,
  state,
  dispatch,
  onClose,
  onOpenWindow,
  onOpenSettings,
}: {
  open: boolean;
  state: DemoState;
  dispatch: Dispatch<DemoAction>;
  onClose: () => void;
  onOpenWindow: (t?: ExhibitionWindowTarget) => void;
  onOpenSettings: () => void;
}) {
  const back = useRef<HTMLElement | null>(null);
  const wasOpen = useRef(false);
  useEffect(() => {
    if (open && !wasOpen.current) {
      back.current = document.activeElement as HTMLElement | null;
    } else if (!open && wasOpen.current) {
      back.current?.focus();
    }
    wasOpen.current = open;
  }, [open]);
  if (!open) return null;
  return (
    <CommandPaletteBody
      state={state}
      dispatch={dispatch}
      onClose={onClose}
      onOpenWindow={onOpenWindow}
      onOpenSettings={onOpenSettings}
    />
  );
}

function CommandPaletteBody({
  state,
  dispatch,
  onClose,
  onOpenWindow,
  onOpenSettings,
}: {
  state: DemoState;
  dispatch: Dispatch<DemoAction>;
  onClose: () => void;
  onOpenWindow: (t?: ExhibitionWindowTarget) => void;
  onOpenSettings: () => void;
}) {
  const [q, setQ] = useState('');
  const [i, setI] = useState(0);
  const [confirm, setConfirm] = useState(false);
  const listRef = useRef<HTMLUListElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const closeRef = useRef(onClose);
  useEffect(() => {
    closeRef.current = onClose;
  }, [onClose]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        closeRef.current();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => {
      window.removeEventListener('keydown', onKey, true);
    };
  }, []);
  const cur = getActiveSession(state);
  const cmds = useMemo<Cmd[]>(() => {
    const ws = new Map(state.workspaces.map((w) => [w.id, w]));
    const go = (f: () => void) => () => {
      f();
      onClose();
    };
    const out: Cmd[] = [
      ...state.sessions
        .filter((s) => s.id !== cur?.id)
        .map((s) => ({
          id: `t-${s.id}`,
          group: '切换线程',
          label: s.title,
          hint: `${ws.get(s.workspaceId)?.name ?? ''} · ${statusOf(s).label}`,
          badge: { code: s.projectCode, ws: s.workspaceId },
          run: (shift: boolean) => {
            if (shift) {
              onOpenWindow({ view: 'thread', sessionId: s.id });
            } else {
              dispatch({ type: 'OPEN_THREAD', sessionId: s.id });
            }
            onClose();
          },
        })),
      {
        id: 'nav-home',
        group: '视图与历史',
        label: '返回主页',
        icon: 'home',
        kbd: 'Alt 0',
        run: go(() => {
          dispatch({ type: 'GO_HOME' });
        }),
      },
      ...(canGoBack(state)
        ? [
            {
              id: 'nav-back',
              group: '视图与历史',
              label: '历史后退',
              icon: 'left',
              kbd: 'Alt ←',
              run: go(() => {
                dispatch({ type: 'NAV_BACK' });
              }),
            },
          ]
        : []),
      ...(canGoForward(state)
        ? [
            {
              id: 'nav-fwd',
              group: '视图与历史',
              label: '历史前进',
              icon: 'right',
              kbd: 'Alt →',
              run: go(() => {
                dispatch({ type: 'NAV_FORWARD' });
              }),
            },
          ]
        : []),
      {
        id: 'nav-side',
        group: '视图与历史',
        label: state.sidebarCollapsed ? '展开侧栏' : '收起侧栏',
        icon: 'sidebar',
        kbd: 'Ctrl B',
        run: go(() => {
          dispatch({ type: 'TOGGLE_SIDEBAR' });
        }),
      },
      {
        id: 'win-home',
        group: '在新窗口打开',
        label: '在新窗口打开主页',
        icon: 'window',
        run: go(() => {
          onOpenWindow({ view: 'home' });
        }),
      },
      ...(cur
        ? [
            {
              id: 'win-cur',
              group: '在新窗口打开',
              label: `在新窗口打开「${cur.title}」`,
              icon: 'external',
              kbd: 'Ctrl ⇧ N',
              run: go(() => {
                onOpenWindow({ view: 'thread', sessionId: cur.id });
              }),
            },
          ]
        : []),
      {
        id: 'side-group',
        group: '侧栏整理',
        label: state.sidebarGroupByProject
          ? '侧栏改为混排'
          : '侧栏按工作区分组',
        icon: 'group',
        run: go(() => {
          dispatch({ type: 'TOGGLE_SIDEBAR_GROUPING' });
        }),
      },
      ...(cur?.triageState === 'active'
        ? [
            {
              id: 'tri-snooze',
              group: '侧栏整理',
              label: '暂缓当前线程（1 小时后）',
              icon: 'alarm',
              run: go(() => {
                dispatch({
                  type: 'SNOOZE_SESSION',
                  sessionId: cur.id,
                  snoozeLabel: '1 小时后',
                });
              }),
            },
            {
              id: 'tri-settle',
              group: '侧栏整理',
              label: '收尾归档当前线程',
              icon: 'archive',
              run: go(() => {
                dispatch({ type: 'SETTLE_SESSION', sessionId: cur.id });
              }),
            },
          ]
        : []),
      ...(cur?.triageState === 'snoozed'
        ? [
            {
              id: 'tri-wake',
              group: '侧栏整理',
              label: '唤醒当前线程',
              icon: 'alarm',
              run: go(() => {
                dispatch({ type: 'UNSNOOZE_SESSION', sessionId: cur.id });
              }),
            },
          ]
        : []),
      ...(cur?.triageState === 'settled'
        ? [
            {
              id: 'tri-reopen',
              group: '侧栏整理',
              label: '重新打开当前线程',
              icon: 'undo',
              run: go(() => {
                dispatch({ type: 'UNSETTLE_SESSION', sessionId: cur.id });
              }),
            },
          ]
        : []),
      ...(state.undoTriage
        ? [
            {
              id: 'tri-undo',
              group: '侧栏整理',
              label: `撤回：${state.undoTriage.label}`,
              icon: 'undo',
              run: go(() => {
                dispatch({ type: 'UNDO_TRIAGE' });
              }),
            },
          ]
        : []),
      ...(cur
        ? [
            ...(Object.keys(SURFACES) as RightPanelSurfaceKind[]).map((k) => ({
              id: `rp-${k}`,
              group: '检查器与终端',
              label: `右侧面板：${SURFACES[k].label}`,
              icon: SURFACES[k].icon,
              run: go(() => {
                dispatch({
                  type: 'OPEN_RIGHT_SURFACE',
                  surface: k,
                  sessionId: cur.id,
                });
              }),
            })),
            {
              id: 'rp-toggle',
              group: '检查器与终端',
              label: cur.rightPanelOpen ? '收起检查器' : '展开检查器',
              icon: 'panel',
              kbd: 'Ctrl I',
              run: go(() => {
                dispatch({ type: 'TOGGLE_RIGHT_PANEL', sessionId: cur.id });
              }),
            },
            {
              id: 'term',
              group: '检查器与终端',
              label: cur.termOpen ? '收起终端' : '展开受限终端',
              icon: 'terminal',
              kbd: 'Ctrl J',
              run: go(() => {
                dispatch({ type: 'TOGGLE_TERMINAL', sessionId: cur.id });
              }),
            },
          ]
        : []),
      ...state.workspaces.map((w) => ({
        id: `new-${w.id}`,
        group: '新建线程',
        label: `在 ${w.name} 新建线程`,
        icon: w.readOnly ? 'lock' : 'compose',
        run: go(() => {
          dispatch({ type: 'CREATE_SESSION', workspaceId: w.id });
        }),
      })),
      ...SCENARIO_DEFINITIONS.map((d) => ({
        id: `sc-${d.id}`,
        group: '剧本演练',
        label: `播放剧本：${d.title}`,
        hint: d.subtitle,
        icon: 'play',
        run: go(() => {
          dispatch({ type: 'PLAY_SCENARIO', scenarioId: d.id });
        }),
      })),
      {
        id: 'sys-settings',
        group: '系统与演示',
        label: '打开设置',
        icon: 'gear',
        kbd: 'Alt ,',
        run: go(onOpenSettings),
      },
      {
        id: 'sys-reset',
        group: '系统与演示',
        label: '重置所有演示数据',
        icon: 'replay',
        danger: true,
        run: () => {
          setConfirm(true);
        },
      },
    ];
    const t = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
    return t.length
      ? out.filter((c) =>
          t.every((x) =>
            `${c.label} ${c.hint ?? ''} ${c.group}`.toLowerCase().includes(x),
          ),
        )
      : out;
  }, [q, state, cur, dispatch, onClose, onOpenWindow, onOpenSettings]);
  useEffect(() => {
    listRef.current
      ?.querySelector('[aria-selected="true"]')
      ?.scrollIntoView({ block: 'nearest' });
  }, [i]);
  let last = '';
  return (
    <div
      className="fixed inset-0 z-[80] bg-ink/20 backdrop-blur-[1px] pi-fade flex justify-center pt-[12vh] px-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal
        aria-label="命令面板"
        className="pi-rise w-full max-w-[600px] h-fit max-h-[70vh] flex flex-col rounded-2xl bg-paper shadow-[0_0_0_1px_var(--color-silver),0_30px_70px_-24px_rgba(37,44,59,.55)] overflow-hidden"
      >
        <div className="flex items-center gap-2.5 px-4 h-[52px] border-b border-silver/70">
          <Icon name="search" size={15} className="text-control" />
          <input
            ref={inputRef}
            autoFocus
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setI(0);
              setConfirm(false);
            }}
            aria-label="搜索命令或线程"
            placeholder="搜索命令或线程…"
            onKeyDown={(e) => {
              if (e.nativeEvent.isComposing) return;
              if (e.key === 'ArrowDown') {
                e.preventDefault();
                setI((x) => Math.min(cmds.length - 1, x + 1));
              }
              if (e.key === 'ArrowUp') {
                e.preventDefault();
                setI((x) => Math.max(0, x - 1));
              }
              if (e.key === 'Enter') {
                e.preventDefault();
                cmds[i]?.run(e.shiftKey);
              }
              if (e.key === 'Escape') {
                e.preventDefault();
                e.stopPropagation();
                onClose();
              }
            }}
            className="flex-1 bg-transparent text-[15px] placeholder:text-control"
          />
          <Kbd>Esc</Kbd>
        </div>
        {confirm && (
          <div className="flex items-center gap-2 px-4 py-2.5 bg-rose/40 border-b border-berry/15 text-[12.5px] text-berry">
            <Icon name="alert" size={13} />
            <span className="flex-1">
              恢复全部离线样本？当前演示进度会丢失。
            </span>
            <Button
              size="xs"
              variant="quiet"
              onClick={() => {
                setConfirm(false);
                inputRef.current?.focus();
              }}
            >
              取消
            </Button>
            <Button
              size="xs"
              variant="danger"
              onClick={() => {
                dispatch({ type: 'RESET_ALL' });
                onClose();
              }}
            >
              确认重置
            </Button>
          </div>
        )}
        <ul
          ref={listRef}
          role="listbox"
          className="flex-1 overflow-y-auto p-1.5"
        >
          {cmds.map((c, k) => {
            const head = c.group !== last ? (last = c.group) : null;
            return (
              <li key={c.id}>
                {head && (
                  <div className="px-2.5 pt-2.5 pb-1 text-[10.5px] font-medium text-ink-2 tracking-[.06em]">
                    {head}
                  </div>
                )}
                <button
                  type="button"
                  role="option"
                  aria-selected={k === i}
                  onMouseMove={() => {
                    setI(k);
                  }}
                  onClick={(e) => {
                    c.run(e.shiftKey);
                  }}
                  className={`w-full h-9 px-2.5 rounded-lg flex items-center gap-2.5 text-left text-[13px] ${k === i ? 'bg-ink/[.06]' : ''} ${c.danger ? 'text-berry' : 'text-ink'}`}
                >
                  {c.badge ? (
                    <ProjectBadge
                      code={c.badge.code}
                      wsId={c.badge.ws}
                      size={18}
                    />
                  ) : (
                    <Icon
                      name={c.icon ?? 'chevron'}
                      size={14}
                      className={c.danger ? '' : 'text-ink-2'}
                    />
                  )}
                  <span className="truncate">{c.label}</span>
                  {c.hint && (
                    <span className="text-[11.5px] text-ink-2 truncate">
                      {c.hint}
                    </span>
                  )}
                  <span className="flex-1" />
                  {c.kbd && <Kbd>{c.kbd}</Kbd>}
                  {k === i && c.badge && (
                    <span className="text-[10.5px] text-ink-2 shrink-0">
                      ⇧ 新窗口
                    </span>
                  )}
                </button>
              </li>
            );
          })}
          {!cmds.length && (
            <li className="px-3 py-10 text-center text-[13px] text-ink-2">
              没有匹配的命令或线程
            </li>
          )}
        </ul>
        <div className="shrink-0 h-8 px-4 flex items-center gap-3 border-t border-silver/70 bg-canvas/70 text-[10.5px] text-ink-2">
          <span>
            <Kbd>↑↓</Kbd> 选择
          </span>
          <span>
            <Kbd>Enter</Kbd> 执行
          </span>
          <span>
            <Kbd>⇧ Enter</Kbd> 新窗口
          </span>
          <span className="flex-1" />
          <span className="tabular-nums">{cmds.length} 项</span>
        </div>
      </div>
    </div>
  );
}

/* ───── Inbox ───── */
export function InboxPopover({
  open,
  state,
  dispatch,
  onClose,
}: {
  open: boolean;
  state: DemoState;
  dispatch: Dispatch<DemoAction>;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  useEffect(() => {
    closeRef.current = onClose;
  }, [onClose]);
  useEffect(() => {
    if (!open) return;
    const down = (e: MouseEvent) => {
      const target = e.target;
      const node = target instanceof Node ? target : null;
      const el = target instanceof Element ? target : null;
      if (!ref.current?.contains(node) && !el?.closest('[data-inbox-anchor]'))
        closeRef.current();
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeRef.current();
    };
    window.addEventListener('mousedown', down);
    window.addEventListener('keydown', key);
    return () => {
      window.removeEventListener('mousedown', down);
      window.removeEventListener('keydown', key);
    };
  }, [open]);
  if (!open) return null;
  const wait = state.sessions.filter(
    (s) => s.triageState === 'active' && s.needsYouReason !== null,
  );
  const later = state.sessions.filter((s) => s.triageState === 'snoozed');
  const ws = new Map(state.workspaces.map((w) => [w.id, w]));
  const left = state.sidebarCollapsed ? 12 : 72;
  return (
    <div
      ref={ref}
      role="dialog"
      aria-label="收件箱"
      className="pi-rise fixed bottom-12 z-[70] w-[340px] max-h-[460px] flex flex-col rounded-2xl bg-paper shadow-[0_0_0_1px_var(--color-silver),0_24px_56px_-22px_rgba(37,44,59,.5)] overflow-hidden"
      style={{ left }}
    >
      <header className="h-11 shrink-0 flex items-center gap-2 pl-4 pr-1.5 border-b border-silver/70">
        <Icon name="bell" size={14} className="text-ink-2" />
        <h2 className="text-[13px] font-semibold">收件箱</h2>
        <span className="text-[11.5px] text-ink-2">
          {wait.length} 项等你处理
        </span>
        <span className="flex-1" />
        <IconBtn
          icon="x"
          label="关闭收件箱"
          size={26}
          iconSize={12}
          onClick={onClose}
        />
      </header>
      <div className="flex-1 overflow-y-auto p-1.5">
        {wait.length === 0 && (
          <div className="px-3 py-8 text-center text-[12.5px] text-ink-2">
            都处理完了。新的待办会在这里出现，不会弹窗打断你。
          </div>
        )}
        {wait.map((s) => (
          <div key={s.id} className="group relative">
            <button
              type="button"
              onClick={() => {
                dispatch({ type: 'OPEN_THREAD', sessionId: s.id });
                onClose();
              }}
              className="pi-focus w-full text-left px-2.5 py-2 rounded-xl hover:bg-ink/[.04] flex items-start gap-2.5"
            >
              <ProjectBadge
                code={s.projectCode}
                wsId={s.workspaceId}
                size={22}
              />
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-1.5">
                  <span className="text-[13px] font-medium text-ink truncate">
                    {s.title}
                  </span>
                  <span className="ml-auto text-[10.5px] text-ink-2 shrink-0 group-hover:opacity-0">
                    {s.updatedAtLabel}
                  </span>
                </span>
                <span className="flex items-center gap-1.5 text-[11.5px] text-[#7a5f3e]">
                  <StatusDot dot={statusOf(s).dot} className="!ring-0" />
                  <span className="truncate">{s.needsYouReason}</span>
                </span>
                <span className="block text-[10.5px] text-ink-2 truncate">
                  {ws.get(s.workspaceId)?.name} · {s.envHostLabel}
                </span>
              </span>
            </button>
            <button
              type="button"
              onClick={() => {
                dispatch({
                  type: 'SNOOZE_SESSION',
                  sessionId: s.id,
                  snoozeLabel: '1 小时后',
                });
              }}
              className="pi-focus absolute right-2 top-2 h-6 px-2 rounded-md bg-paper border border-silver text-[11px] text-ink-2 hover:text-ink opacity-0 group-hover:opacity-100 focus-visible:opacity-100"
            >
              1 小时后提醒
            </button>
          </div>
        ))}
        {later.length > 0 && (
          <>
            <div className="px-2.5 pt-3 pb-1 text-[10.5px] font-medium text-ink-2 tracking-[.06em]">
              已暂缓 · {later.length}
            </div>
            {later.map((s) => (
              <div
                key={s.id}
                className="flex items-center gap-2 px-2.5 h-9 rounded-lg hover:bg-ink/[.03]"
              >
                <Icon name="alarm" size={12} className="text-[#a07f55]" />
                <span className="text-[12.5px] truncate flex-1">{s.title}</span>
                <span className="text-[11px] text-ink-2">{s.snoozeLabel}</span>
                <Button
                  size="xs"
                  variant="quiet"
                  onClick={() => {
                    dispatch({ type: 'UNSNOOZE_SESSION', sessionId: s.id });
                  }}
                >
                  唤醒
                </Button>
              </div>
            ))}
          </>
        )}
      </div>
    </div>
  );
}

/* ───── Settings ───── */
const SPEEDS: { id: DemoSpeed; label: string }[] = [
  { id: 'slow', label: '慢速 2.2×' },
  { id: 'normal', label: '标准 1.0×' },
  { id: 'fast', label: '快速 0.45×' },
];
const SHORTCUTS: [string, string][] = [
  ['收起 / 展开侧栏', 'Ctrl B'],
  ['命令面板', 'Ctrl K'],
  ['右侧检查器', 'Ctrl I'],
  ['底部终端', 'Ctrl J'],
  ['新建线程', 'Ctrl N'],
  ['新窗口打开当前', 'Ctrl ⇧ N'],
  ['返回主页', 'Alt 0'],
  ['后退 / 前进', 'Alt ← / →'],
  ['设置', 'Alt ,'],
  ['授权：本次 / 本会话 / 拒绝', 'Y · S · N'],
];
export function SettingsModal({
  open,
  state,
  dispatch,
  onClose,
}: {
  open: boolean;
  state: DemoState;
  dispatch: Dispatch<DemoAction>;
  onClose: () => void;
}) {
  if (!open) return null;
  return (
    <SettingsModalBody state={state} dispatch={dispatch} onClose={onClose} />
  );
}

function SettingsModalBody({
  state,
  dispatch,
  onClose,
}: {
  state: DemoState;
  dispatch: Dispatch<DemoAction>;
  onClose: () => void;
}) {
  const [confirm, setConfirm] = useState(false);
  const closeRef = useRef(onClose);
  useEffect(() => {
    closeRef.current = onClose;
  }, [onClose]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        closeRef.current();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => {
      window.removeEventListener('keydown', onKey, true);
    };
  }, []);
  const seg = <T extends string>(
    label: string,
    value: T,
    opts: { id: T; label: string }[],
    set: (v: T) => void,
  ) => (
    <div
      role="radiogroup"
      aria-label={label}
      className="inline-flex p-0.5 rounded-[10px] bg-ink/[.05]"
    >
      {opts.map((o) => (
        <button
          key={o.id}
          type="button"
          role="radio"
          aria-checked={value === o.id}
          onClick={() => {
            set(o.id);
          }}
          className={`pi-focus h-7 px-3 rounded-lg text-[12px] ${value === o.id ? 'bg-paper text-ink shadow-[0_1px_2px_rgba(44,53,71,.14)]' : 'text-ink-2 hover:text-ink'}`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
  const row = (t: string, d: string, c: React.ReactNode) => (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3.5 border-b border-silver/60 last:border-0">
      <div className="flex-1 min-w-[200px]">
        <div className="text-[13px] text-ink">{t}</div>
        <div className="text-[11.5px] text-ink-2">{d}</div>
      </div>
      {c}
    </div>
  );
  return (
    <div
      className="fixed inset-0 z-[80] bg-ink/20 backdrop-blur-[1px] pi-fade grid place-items-center p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.stopPropagation();
          onClose();
        }
      }}
    >
      <div
        role="dialog"
        aria-modal
        aria-labelledby="pi-settings-title"
        className="pi-rise w-full max-w-[560px] max-h-[86vh] overflow-y-auto rounded-2xl bg-paper shadow-[0_0_0_1px_var(--color-silver),0_30px_70px_-24px_rgba(37,44,59,.55)]"
      >
        <header className="sticky top-0 bg-paper/95 backdrop-blur flex items-center gap-3 px-5 h-14 border-b border-silver/70">
          <h2
            id="pi-settings-title"
            className="text-[15px] font-semibold flex-1"
          >
            设置
          </h2>
          <IconBtn icon="x" label="关闭设置" autoFocus onClick={onClose} />
        </header>
        <div className="px-5 py-1">
          {row(
            '演示速度',
            '流式输出与自动验收的节奏',
            seg('演示速度', state.demoSpeed, SPEEDS, (v) => {
              dispatch({ type: 'SET_DEMO_SPEED', speed: v });
            }),
          )}
          {row(
            '动效偏好',
            '减弱后关闭过渡与脉冲动画',
            seg(
              '动效偏好',
              state.motion,
              [
                { id: 'system', label: '跟随系统' },
                { id: 'reduce', label: '减弱' },
              ],
              (v) => {
                dispatch({ type: 'SET_MOTION', motion: v });
              },
            ),
          )}
          {row(
            '发送快捷键',
            '输入法选词时不会误发送',
            seg(
              '发送快捷键',
              state.sendShortcut,
              [
                { id: 'ctrl-enter', label: 'Ctrl + Enter' },
                { id: 'enter', label: 'Enter' },
              ],
              (v) => {
                dispatch({ type: 'SET_SEND_SHORTCUT', shortcut: v });
              },
            ),
          )}
          <div className="py-3.5 border-b border-silver/60">
            <div className="text-[13px] text-ink mb-2">快捷键速览</div>
            <ul className="grid grid-cols-2 gap-x-5 gap-y-1">
              {SHORTCUTS.map(([l, k]) => (
                <li
                  key={l}
                  className="flex items-center justify-between h-7 text-[12px] text-ink-2"
                >
                  <span>{l}</span>
                  <Kbd>{k}</Kbd>
                </li>
              ))}
            </ul>
          </div>
          {row(
            '重置演示数据',
            '恢复 10 条离线线程样本与 3 套剧本的初始状态',
            confirm ? (
              <span className="inline-flex gap-1.5">
                <Button
                  variant="quiet"
                  onClick={() => {
                    setConfirm(false);
                  }}
                >
                  取消
                </Button>
                <Button
                  variant="danger"
                  onClick={() => {
                    dispatch({ type: 'RESET_ALL' });
                    onClose();
                  }}
                >
                  确认重置
                </Button>
              </span>
            ) : (
              <Button
                variant="outline"
                icon="replay"
                onClick={() => {
                  setConfirm(true);
                }}
              >
                重置…
              </Button>
            ),
          )}
        </div>
      </div>
    </div>
  );
}

/* ───── Toasts: 1px hairline + soft shadow, tone by icon only ───── */
export function Toasts({
  toasts,
  local,
  dispatch,
  dismissLocal,
}: {
  toasts: DemoToast[];
  local: DemoToast[];
  dispatch: Dispatch<DemoAction>;
  dismissLocal: (id: string) => void;
}) {
  const all = [...toasts, ...local];
  if (!all.length) return null;
  const localIds = new Set(local.map((t) => t.id));
  return (
    <div
      role="region"
      aria-label="通知"
      className="fixed right-4 bottom-4 z-[90] flex flex-col gap-2 items-end pointer-events-none"
    >
      {all.map((t) => (
        <div
          key={t.id}
          role="status"
          className="pi-slide-u pointer-events-auto max-w-[380px] min-h-10 pl-3 pr-1.5 py-1.5 rounded-xl bg-paper shadow-[0_0_0_1px_var(--color-silver),0_14px_32px_-16px_rgba(37,44,59,.45)] flex items-center gap-2.5"
        >
          <Icon
            name={
              t.tone === 'ok' ? 'check' : t.tone === 'warn' ? 'alert' : 'info'
            }
            size={14}
            className={
              t.tone === 'ok'
                ? 'text-mint-ink'
                : t.tone === 'warn'
                  ? 'text-[#a07f55]'
                  : 'text-ink-2'
            }
          />
          <p className="flex-1 text-[12.5px] leading-[18px] text-ink">
            {t.text}
          </p>
          {(() => {
            const actionSessionId = t.actionSessionId;
            if (!t.actionLabel || !actionSessionId) return null;
            return (
              <Button
                size="xs"
                variant="outline"
                onClick={() => {
                  dispatch({
                    type: 'OPEN_THREAD',
                    sessionId: actionSessionId,
                  });
                  dispatch({ type: 'DISMISS_TOAST', toastId: t.id });
                }}
              >
                {t.actionLabel}
              </Button>
            );
          })()}
          <IconBtn
            icon="x"
            label="关闭通知"
            size={24}
            iconSize={11}
            onClick={() => {
              if (localIds.has(t.id)) {
                dismissLocal(t.id);
              } else {
                dispatch({ type: 'DISMISS_TOAST', toastId: t.id });
              }
            }}
          />
        </div>
      ))}
    </div>
  );
}
