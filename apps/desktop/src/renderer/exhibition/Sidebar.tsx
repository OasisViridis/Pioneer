import {
  useMemo,
  useRef,
  useState,
  type Dispatch,
  type MouseEvent as RME,
} from 'react';
import {
  SNOOZE_PRESET_LABELS,
  canGoBack,
  canGoForward,
  type DemoAction,
} from './engine/reducer';
import type {
  DemoSession,
  DemoSpeed,
  DemoState,
  DemoWorkspace,
} from './engine/types';
import { EXHIBITION_CORNER_BADGE_LABEL } from './markers';
import type { ExhibitionWindowTarget } from './window-protocol';
import {
  DiffStat,
  Icon,
  IconBtn,
  Kbd,
  Mark,
  Menu,
  MenuItem,
  ProjectBadge,
  StatusDot,
  diffTotals,
  statusOf,
  useDismiss,
} from './ui';

interface Props {
  state: DemoState;
  dispatch: Dispatch<DemoAction>;
  inboxOpen: boolean;
  onToggleInbox: () => void;
  onOpenPalette: () => void;
  onOpenSettings: () => void;
  onOpenWindow: (t?: ExhibitionWindowTarget) => void;
}

const QUICK_SNOOZE = SNOOZE_PRESET_LABELS.slice(0, 3);
const SPEEDS: { id: DemoSpeed; label: string }[] = [
  { id: 'slow', label: '慢' },
  { id: 'normal', label: '标准' },
  { id: 'fast', label: '快' },
];

const matches = (s: DemoSession, ws: string, q: string) => {
  const tokens = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (!tokens.length) return true;
  const hay = [s.title, s.projectCode, s.envHostLabel, ws]
    .join(' ')
    .toLowerCase();
  return tokens.every((t) => hay.includes(t));
};

interface Pop {
  kind: 'snooze' | 'context';
  id: string;
  x: number;
  y: number;
}

export default function Sidebar({
  state,
  dispatch,
  inboxOpen,
  onToggleInbox,
  onOpenPalette,
  onOpenSettings,
  onOpenWindow,
}: Props) {
  const [pop, setPop] = useState<Pop | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [demoOpen, setDemoOpen] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const popRef = useRef<HTMLDivElement>(null);
  const demoRef = useRef<HTMLDivElement>(null);
  const demoBtn = useRef<HTMLButtonElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  useDismiss(!!pop, [popRef], () => {
    setPop(null);
  });
  useDismiss(demoOpen, [demoRef, demoBtn], () => {
    setDemoOpen(false);
    setConfirmReset(false);
  });

  const wsMap = useMemo(
    () => new Map(state.workspaces.map((w) => [w.id, w])),
    [state.workspaces],
  );
  const filtered = state.sessions.filter((s) =>
    matches(s, wsMap.get(s.workspaceId)?.name ?? '', state.sidebarSearch),
  );
  const active = filtered.filter((s) => s.triageState === 'active');
  const snoozed = filtered.filter((s) => s.triageState === 'snoozed');
  const settled = filtered.filter((s) => s.triageState === 'settled');
  const pending = state.sessions.filter(
    (s) => s.triageState === 'active' && s.needsYouReason !== null,
  ).length;
  const activeId = state.activeView === 'thread' ? state.activeSessionId : null;
  const visibleSettled = settled.slice(0, state.settledVisibleLimit);
  const hiddenSettled = settled.length - visibleSettled.length;

  if (state.sidebarCollapsed) return null;

  const open = (id: string, e?: RME) => {
    if (e?.shiftKey) {
      onOpenWindow({ view: 'thread', sessionId: id });
      return;
    }
    dispatch({ type: 'OPEN_THREAD', sessionId: id });
  };
  const anchor = (kind: Pop['kind'], id: string, e: RME) => {
    e.preventDefault();
    e.stopPropagation();
    if (kind === 'snooze') {
      const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
      setPop((p) =>
        p?.id === id && p.kind === 'snooze'
          ? null
          : {
              kind,
              id,
              x: Math.min(r.left, window.innerWidth - 200),
              y: Math.min(r.bottom + 4, window.innerHeight - 170),
            },
      );
    } else
      setPop({
        kind,
        id,
        x: Math.min(e.clientX, window.innerWidth - 220),
        y: Math.min(e.clientY, window.innerHeight - 260),
      });
  };
  const popSession = pop && state.sessions.find((s) => s.id === pop.id);

  const row = (s: DemoSession, opts: { hideWs?: boolean } = {}) => (
    <ActiveRow
      key={s.id}
      s={s}
      ws={wsMap.get(s.workspaceId)}
      active={s.id === activeId}
      hideWs={opts.hideWs}
      editing={editing === s.id}
      menuOpen={pop?.id === s.id}
      onOpen={(e) => {
        open(s.id, e);
      }}
      onSnooze={(e) => {
        anchor('snooze', s.id, e);
      }}
      onContext={(e) => {
        anchor('context', s.id, e);
      }}
      onSettle={() => {
        dispatch({ type: 'SETTLE_SESSION', sessionId: s.id });
      }}
      onWindow={() => {
        onOpenWindow({ view: 'thread', sessionId: s.id });
      }}
      onRename={() => {
        setEditing(s.id);
      }}
      onRenamed={(t) => {
        if (t && t !== s.title)
          dispatch({ type: 'RENAME_SESSION', sessionId: s.id, title: t });
        setEditing(null);
      }}
    />
  );

  const grouped = [...state.workspaces]
    .sort((a, b) => Number(b.pinned) - Number(a.pinned))
    .map((w) => ({ w, items: active.filter((s) => s.workspaceId === w.id) }))
    .filter((g) => g.items.length > 0);

  return (
    <aside
      aria-label="工作区与线程侧栏"
      className="relative w-[284px] shrink-0 h-full flex flex-col bg-rail border-r border-silver/70 select-none"
    >
      {/* toolbar */}
      <header className="shrink-0 h-12 flex items-center gap-1 pl-2.5 pr-2">
        <IconBtn
          icon="sidebar"
          label="收起侧栏"
          title="收起侧栏 (Ctrl+B)"
          onClick={() => {
            dispatch({ type: 'TOGGLE_SIDEBAR' });
          }}
        />
        <span className="inline-flex items-center gap-1.5 ml-1 text-[13.5px] font-semibold tracking-[.01em] text-ink">
          <Mark size={16} />
          Pioneer
        </span>
        <span className="flex-1" />
        <IconBtn
          icon="left"
          label="后退"
          title="后退 (Alt+←)"
          size={26}
          iconSize={14}
          disabled={!canGoBack(state)}
          onClick={() => {
            dispatch({ type: 'NAV_BACK' });
          }}
        />
        <IconBtn
          icon="right"
          label="前进"
          title="前进 (Alt+→)"
          size={26}
          iconSize={14}
          disabled={!canGoForward(state)}
          onClick={() => {
            dispatch({ type: 'NAV_FORWARD' });
          }}
        />
        <IconBtn
          icon="compose"
          label="新建线程"
          title="新建线程 (Ctrl+N)"
          size={26}
          iconSize={14}
          onClick={() => {
            dispatch({
              type: 'CREATE_SESSION',
              workspaceId: state.selectedWorkspaceId,
            });
          }}
        />
        <IconBtn
          icon="window"
          label="新建独立窗口"
          title="新建独立窗口 (Ctrl+Shift+N)"
          size={26}
          iconSize={14}
          onClick={() => {
            onOpenWindow({ view: 'home' });
          }}
        />
      </header>

      {/* primary nav */}
      <nav aria-label="主导航" className="shrink-0 px-2">
        <button
          type="button"
          onClick={() => {
            dispatch({ type: 'GO_HOME' });
          }}
          aria-current={state.activeView === 'home' ? 'page' : undefined}
          className={`pi-focus w-full h-8 px-2.5 rounded-lg flex items-center gap-2.5 text-[13px] transition-colors ${state.activeView === 'home' ? 'bg-paper text-ink font-medium shadow-[0_0_0_1px_var(--color-silver),0_1px_2px_rgba(44,53,71,.05)]' : 'text-ink-2 hover:bg-ink/[.04] hover:text-ink'}`}
        >
          <Icon name="home" size={15} />
          主页
          <span className="flex-1" />
          {pending > 0 && (
            <span
              className="h-[18px] min-w-[18px] px-1.5 rounded-full bg-gold-soft text-[#7a5f3e] text-[10.5px] font-medium grid place-items-center tabular-nums"
              title={`${String(pending)} 个线程等你处理`}
            >
              {pending}
            </span>
          )}
          <Kbd className="opacity-70">Alt 0</Kbd>
        </button>
      </nav>

      {/* search + grouping */}
      <div className="shrink-0 px-2 pt-2.5 pb-1.5 flex items-center gap-1">
        <label className="relative flex-1 min-w-0">
          <Icon
            name="search"
            size={13}
            className="absolute left-2.5 top-1/2 -translate-y-1/2 text-control"
          />
          <input
            ref={searchRef}
            value={state.sidebarSearch}
            onChange={(e) => {
              dispatch({ type: 'SET_SIDEBAR_SEARCH', query: e.target.value });
            }}
            aria-label="搜索线程"
            placeholder="搜索线程"
            onKeyDown={(e) => {
              if (e.key === 'Escape' && state.sidebarSearch) {
                e.stopPropagation();
                dispatch({ type: 'SET_SIDEBAR_SEARCH', query: '' });
              }
            }}
            className="w-full h-7 pl-7 pr-6 rounded-lg bg-ink/[.04] hover:bg-ink/[.06] focus:bg-paper focus:shadow-[0_0_0_1px_var(--color-silver)] text-[12.5px] placeholder:text-control transition-colors"
          />
          {state.sidebarSearch && (
            <button
              type="button"
              aria-label="清除搜索"
              onClick={() => {
                dispatch({ type: 'SET_SIDEBAR_SEARCH', query: '' });
              }}
              className="pi-focus absolute right-1 top-1/2 -translate-y-1/2 size-5 grid place-items-center rounded text-control hover:text-ink"
            >
              <Icon name="x" size={10} />
            </button>
          )}
        </label>
        <IconBtn
          icon={state.sidebarGroupByProject ? 'group' : 'list'}
          label="按工作区分组"
          title={
            state.sidebarGroupByProject
              ? '当前：按工作区分组 · 切换为混排'
              : '当前：混排 · 切换为按工作区分组'
          }
          active={state.sidebarGroupByProject}
          aria-pressed={state.sidebarGroupByProject}
          size={28}
          iconSize={14}
          onClick={() => {
            dispatch({ type: 'TOGGLE_SIDEBAR_GROUPING' });
          }}
        />
        <IconBtn
          icon="plus"
          label="快速新建线程"
          size={28}
          iconSize={14}
          onClick={() => {
            dispatch({
              type: 'CREATE_SESSION',
              workspaceId: state.selectedWorkspaceId,
            });
          }}
        />
      </div>

      {/* buckets */}
      <div className="flex-1 min-h-0 overflow-y-auto px-2 pb-2 flex flex-col">
        <section aria-label="进行中线程">
          <h2 className="h-7 px-2 flex items-center text-[11px] font-medium text-ink-2 tracking-[.06em]">
            进行中
            <span className="ml-1.5 tabular-nums opacity-70">
              {active.length}
            </span>
          </h2>
          {active.length === 0 && (
            <p className="px-2 py-3 text-[12px] text-ink-2">
              {state.sidebarSearch ? '没有匹配的线程' : '没有进行中的线程'}
            </p>
          )}
          {state.sidebarGroupByProject ? (
            grouped.map(({ w, items }) => {
              const collapsed = state.collapsedWorkspaceIds.includes(w.id);
              return (
                <div key={w.id} className="mb-1">
                  <button
                    type="button"
                    onClick={() => {
                      dispatch({
                        type: 'TOGGLE_WORKSPACE_COLLAPSE',
                        workspaceId: w.id,
                      });
                    }}
                    aria-expanded={!collapsed}
                    className="pi-focus w-full h-7 px-2 rounded-md flex items-center gap-1.5 text-[11.5px] text-ink-2 hover:text-ink hover:bg-ink/[.03]"
                  >
                    <Icon
                      name="chevron"
                      size={10}
                      className={`transition-transform ${collapsed ? '' : 'rotate-90'}`}
                    />
                    <span className="font-medium truncate">{w.name}</span>
                    {w.readOnly && <Icon name="lock" size={10} />}
                    <span className="ml-auto tabular-nums opacity-70">
                      {items.length}
                    </span>
                  </button>
                  {!collapsed && (
                    <ul className="flex flex-col gap-0.5">
                      {items.map((s) => row(s, { hideWs: true }))}
                    </ul>
                  )}
                </div>
              );
            })
          ) : (
            <ul className="flex flex-col gap-0.5">
              {active.map((s) => row(s))}
            </ul>
          )}
        </section>

        {/* resting buckets sink to the bottom */}
        <div className="mt-auto pt-3 flex flex-col gap-1">
          {snoozed.length > 0 && (
            <section aria-label="已暂缓">
              <SectionHead
                label="已暂缓"
                count={snoozed.length}
                open={state.snoozedSectionExpanded}
                onToggle={() => {
                  dispatch({ type: 'TOGGLE_SNOOZED_SECTION' });
                }}
              />
              {state.snoozedSectionExpanded && (
                <ul className="flex flex-col">
                  {snoozed.map((s) => (
                    <li
                      key={s.id}
                      className="group relative"
                      onContextMenu={(e) => {
                        anchor('context', s.id, e);
                      }}
                    >
                      <button
                        type="button"
                        onClick={(e) => {
                          open(s.id, e);
                        }}
                        className={`pi-focus w-full h-8 pl-2 pr-20 rounded-lg flex items-center gap-2 text-left text-[12.5px] ${s.id === activeId ? 'bg-paper shadow-[0_0_0_1px_var(--color-silver)]' : 'hover:bg-ink/[.04]'}`}
                      >
                        <ProjectBadge
                          code={s.projectCode}
                          wsId={s.workspaceId}
                          size={18}
                        />
                        <span className="truncate text-ink">{s.title}</span>
                      </button>
                      <span className="absolute right-2 top-1/2 -translate-y-1/2 inline-flex items-center gap-1 text-[11px] text-[#7a5f3e] tabular-nums group-hover:opacity-0 transition-opacity pointer-events-none">
                        <Icon name="alarm" size={11} />
                        {s.snoozeLabel ?? '稍后'}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          dispatch({
                            type: 'UNSNOOZE_SESSION',
                            sessionId: s.id,
                          });
                        }}
                        aria-label={`恢复活跃 ${s.title}`}
                        className="pi-focus absolute right-1.5 top-1/2 -translate-y-1/2 h-6 px-2 rounded-md bg-paper border border-silver text-[11px] text-ink opacity-0 group-hover:opacity-100 focus-visible:opacity-100 transition-opacity"
                      >
                        现在唤醒
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )}
          {settled.length > 0 && (
            <section aria-label="已收尾">
              <SectionHead
                label="已收尾"
                count={settled.length}
                open={state.settledSectionExpanded}
                onToggle={() => {
                  dispatch({ type: 'TOGGLE_SETTLED_SECTION' });
                }}
              />
              {state.settledSectionExpanded && (
                <ul className="flex flex-col">
                  {visibleSettled.map((s) => (
                    <li
                      key={s.id}
                      className="group relative"
                      onContextMenu={(e) => {
                        anchor('context', s.id, e);
                      }}
                    >
                      <button
                        type="button"
                        onClick={(e) => {
                          open(s.id, e);
                        }}
                        title={`${s.title} · ${statusOf(s).label}`}
                        className={`pi-focus w-full h-7 pl-2 pr-2 rounded-lg flex items-center gap-2 text-left text-[12px] transition-[filter,opacity] ${s.id === activeId ? 'bg-paper shadow-[0_0_0_1px_var(--color-silver)]' : 'opacity-60 grayscale-[.6] hover:opacity-100 hover:grayscale-0 hover:bg-ink/[.04]'}`}
                      >
                        <Icon
                          name="check"
                          size={11}
                          className="text-mint-ink shrink-0"
                        />
                        <span className="truncate text-ink">{s.title}</span>
                        <span className="ml-auto shrink-0 whitespace-nowrap text-[10.5px] text-ink-2 tabular-nums group-hover:opacity-0">
                          {s.updatedAtLabel}
                        </span>
                      </button>
                      <span className="absolute right-1 top-1/2 -translate-y-1/2 flex gap-0.5 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity">
                        <IconBtn
                          icon="undo"
                          label={`重新打开线程 ${s.title}`}
                          title="移回进行中"
                          size={22}
                          iconSize={12}
                          onClick={() => {
                            dispatch({
                              type: 'UNSETTLE_SESSION',
                              sessionId: s.id,
                            });
                          }}
                        />
                        <IconBtn
                          icon="external"
                          label={`在新窗口打开 ${s.title}`}
                          title="在新窗口打开"
                          size={22}
                          iconSize={12}
                          onClick={() => {
                            onOpenWindow({ view: 'thread', sessionId: s.id });
                          }}
                        />
                      </span>
                    </li>
                  ))}
                  {hiddenSettled > 0 && (
                    <li>
                      <button
                        type="button"
                        onClick={() => {
                          dispatch({ type: 'EXPAND_SETTLED_LIST' });
                        }}
                        className="pi-focus w-full h-7 px-2 rounded-lg text-left text-[11.5px] text-ink-2 hover:text-ink hover:bg-ink/[.04]"
                      >
                        再显示 {Math.min(hiddenSettled, 3)} 个 · 共{' '}
                        {hiddenSettled} 个
                      </button>
                    </li>
                  )}
                </ul>
              )}
            </section>
          )}
        </div>
      </div>

      {/* one-step undo after triage */}
      {state.undoTriage && (
        <div
          role="status"
          className="pi-slide-u shrink-0 mx-2 mb-1.5 h-9 pl-3 pr-1 rounded-[10px] bg-navy text-paper flex items-center gap-2 text-[12px] shadow-[0_8px_20px_-12px_rgba(37,44,59,.6)]"
        >
          <span className="truncate flex-1">{state.undoTriage.label}</span>
          <button
            type="button"
            onClick={() => {
              dispatch({ type: 'UNDO_TRIAGE' });
            }}
            className="pi-focus h-7 px-2.5 rounded-md bg-paper/10 hover:bg-paper/20 font-medium"
          >
            撤回
          </button>
          <button
            type="button"
            aria-label="忽略撤回提示"
            onClick={() => {
              dispatch({ type: 'DISMISS_UNDO' });
            }}
            className="pi-focus size-7 grid place-items-center rounded-md text-paper/70 hover:text-paper"
          >
            <Icon name="x" size={11} />
          </button>
        </div>
      )}

      {/* footer icon bar */}
      <footer className="shrink-0 h-11 px-2 flex items-center gap-0.5 border-t border-silver/60">
        <IconBtn
          icon="gear"
          label="设置"
          title="设置 (Alt+,)"
          onClick={onOpenSettings}
        />
        <IconBtn
          icon="command"
          label="命令面板"
          title="命令面板 (Ctrl+K)"
          onClick={onOpenPalette}
        />
        <span className="relative" data-inbox-anchor>
          <IconBtn
            icon="bell"
            label="收件箱"
            title="收件箱"
            active={inboxOpen}
            aria-expanded={inboxOpen}
            onClick={onToggleInbox}
          />
          {pending > 0 && (
            <span
              aria-hidden
              className="pointer-events-none absolute top-0.5 right-0.5 min-w-[14px] h-[14px] px-[3px] rounded-full bg-seal text-paper text-[9px] font-semibold grid place-items-center tabular-nums ring-2 ring-rail"
            >
              {pending}
            </span>
          )}
        </span>
        <IconBtn
          icon="window"
          label="新建独立窗口"
          title="新建独立窗口"
          onClick={() => {
            onOpenWindow({ view: 'home' });
          }}
        />
        <span className="flex-1" />
        <button
          ref={demoBtn}
          type="button"
          onClick={() => {
            setDemoOpen((o) => !o);
          }}
          aria-expanded={demoOpen}
          aria-label="离线演示控制"
          className="pi-focus h-6 pl-1.5 pr-2 rounded-full border border-dashed border-control/50 text-[10.5px] text-ink-2 hover:text-ink hover:border-control inline-flex items-center gap-1.5"
        >
          <span className="size-1.5 rounded-full bg-mint-ink" />
          {EXHIBITION_CORNER_BADGE_LABEL}
        </button>
      </footer>

      {demoOpen && (
        <div
          ref={demoRef}
          className="absolute bottom-12 right-2 z-50 w-[248px]"
        >
          <Menu label="离线演示控制" className="p-3">
            <div className="text-[12.5px] font-medium">离线演示模式</div>
            <p className="text-[11.5px] leading-[17px] text-ink-2 mt-0.5">
              全部数据、路径与执行结果均为脱敏离线样本，不访问网络或磁盘。
            </p>
            <div className="mt-3 text-[11px] text-ink-2 mb-1">流式播放速度</div>
            <div
              role="radiogroup"
              aria-label="流式播放速度"
              className="grid grid-cols-3 gap-0.5 p-0.5 rounded-lg bg-ink/[.05]"
            >
              {SPEEDS.map((o) => (
                <button
                  key={o.id}
                  type="button"
                  role="radio"
                  aria-checked={state.demoSpeed === o.id}
                  onClick={() => {
                    dispatch({ type: 'SET_DEMO_SPEED', speed: o.id });
                  }}
                  className={`pi-focus h-6 rounded-md text-[11.5px] ${state.demoSpeed === o.id ? 'bg-paper text-ink shadow-[0_1px_2px_rgba(44,53,71,.12)]' : 'text-ink-2 hover:text-ink'}`}
                >
                  {o.label}
                </button>
              ))}
            </div>
            <div className="mt-3 pt-2.5 border-t border-silver/70">
              {confirmReset ? (
                <div className="flex items-center gap-1.5">
                  <span className="text-[11.5px] text-berry flex-1">
                    确定恢复全部样本？
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setConfirmReset(false);
                    }}
                    className="pi-focus h-6 px-2 rounded-md text-[11.5px] text-ink-2 hover:bg-ink/[.05]"
                  >
                    取消
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      dispatch({ type: 'RESET_ALL' });
                      setConfirmReset(false);
                      setDemoOpen(false);
                    }}
                    className="pi-focus h-6 px-2 rounded-md bg-berry text-paper text-[11.5px]"
                  >
                    重置
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setConfirmReset(true);
                  }}
                  className="pi-focus h-6 px-2 -ml-2 rounded-md text-[11.5px] text-ink-2 hover:text-berry hover:bg-rose/40 inline-flex items-center gap-1.5"
                >
                  <Icon name="replay" size={11} />
                  重置演示数据…
                </button>
              )}
            </div>
          </Menu>
        </div>
      )}

      {/* snooze presets / context menu */}
      {pop && popSession && (
        <div
          ref={popRef}
          className="fixed z-[60]"
          style={{ left: pop.x, top: pop.y }}
        >
          {pop.kind === 'snooze' ? (
            <Menu label="选择暂缓时长" className="w-[188px]">
              <div className="px-2.5 pt-1.5 pb-1 text-[11px] text-ink-2">
                暂缓到
              </div>
              {QUICK_SNOOZE.map((l) => (
                <MenuItem
                  key={l}
                  icon="alarm"
                  onClick={() => {
                    dispatch({
                      type: 'SNOOZE_SESSION',
                      sessionId: pop.id,
                      snoozeLabel: l,
                    });
                    setPop(null);
                  }}
                >
                  {l}
                </MenuItem>
              ))}
            </Menu>
          ) : (
            <Menu label={`线程操作：${popSession.title}`} className="w-[208px]">
              <MenuItem
                icon="chevron"
                onClick={() => {
                  open(popSession.id);
                  setPop(null);
                }}
              >
                打开
              </MenuItem>
              <MenuItem
                icon="external"
                hint="⇧ 点击"
                onClick={() => {
                  onOpenWindow({ view: 'thread', sessionId: popSession.id });
                  setPop(null);
                }}
              >
                在新窗口打开
              </MenuItem>
              <MenuItem
                icon="edit"
                hint="F2"
                onClick={() => {
                  setEditing(popSession.id);
                  setPop(null);
                }}
                disabled={popSession.triageState !== 'active'}
              >
                重命名
              </MenuItem>
              <div className="my-1 h-px bg-silver/70 mx-1" />
              {popSession.triageState === 'active' &&
                QUICK_SNOOZE.map((l) => (
                  <MenuItem
                    key={l}
                    icon="alarm"
                    onClick={() => {
                      dispatch({
                        type: 'SNOOZE_SESSION',
                        sessionId: popSession.id,
                        snoozeLabel: l,
                      });
                      setPop(null);
                    }}
                  >
                    暂缓 · {l}
                  </MenuItem>
                ))}
              {popSession.triageState === 'snoozed' && (
                <MenuItem
                  icon="undo"
                  onClick={() => {
                    dispatch({
                      type: 'UNSNOOZE_SESSION',
                      sessionId: popSession.id,
                    });
                    setPop(null);
                  }}
                >
                  现在唤醒
                </MenuItem>
              )}
              {popSession.triageState === 'settled' ? (
                <MenuItem
                  icon="undo"
                  onClick={() => {
                    dispatch({
                      type: 'UNSETTLE_SESSION',
                      sessionId: popSession.id,
                    });
                    setPop(null);
                  }}
                >
                  移回进行中
                </MenuItem>
              ) : (
                <MenuItem
                  icon="archive"
                  onClick={() => {
                    dispatch({
                      type: 'SETTLE_SESSION',
                      sessionId: popSession.id,
                    });
                    setPop(null);
                  }}
                >
                  收尾归档
                </MenuItem>
              )}
            </Menu>
          )}
        </div>
      )}
    </aside>
  );
}

function SectionHead({
  label,
  count,
  open,
  onToggle,
}: {
  label: string;
  count: number;
  open: boolean;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-expanded={open}
      className="pi-focus w-full h-7 px-2 rounded-md flex items-center gap-1.5 text-[11px] font-medium text-ink-2 tracking-[.06em] hover:text-ink"
    >
      <Icon
        name="chevron"
        size={10}
        className={`transition-transform ${open ? 'rotate-90' : ''}`}
      />
      {label}
      <span className="tabular-nums opacity-70">{count}</span>
    </button>
  );
}

/** three-line rich row: workspace + time / title / environment + diff + status. Hover reveals quick triage. */
function ActiveRow({
  s,
  ws,
  active,
  hideWs,
  editing,
  menuOpen,
  onOpen,
  onSnooze,
  onContext,
  onSettle,
  onWindow,
  onRename,
  onRenamed,
}: {
  s: DemoSession;
  ws?: DemoWorkspace;
  active: boolean;
  hideWs?: boolean;
  editing: boolean;
  menuOpen: boolean;
  onOpen: (e: RME) => void;
  onSnooze: (e: RME) => void;
  onContext: (e: RME) => void;
  onSettle: () => void;
  onWindow: () => void;
  onRename: () => void;
  onRenamed: (t: string) => void;
}) {
  const st = statusOf(s);
  const d = diffTotals(s);
  const needs = s.needsYouReason !== null;
  return (
    <li
      className="group relative"
      onContextMenu={onContext}
      data-menu-open={menuOpen}
    >
      <button
        type="button"
        onClick={onOpen}
        onKeyDown={(e) => {
          if (e.key === 'F2') {
            e.preventDefault();
            onRename();
          }
        }}
        aria-current={active ? 'true' : undefined}
        title={`${s.title} · ${ws?.name ?? ''} · ${st.label}（Shift+点击在新窗口打开）`}
        className={`pi-focus w-full text-left rounded-[10px] px-2.5 py-2 flex flex-col gap-[3px] transition-[background,box-shadow] ${active ? 'bg-paper shadow-[0_0_0_1px_var(--color-silver),0_1px_3px_rgba(44,53,71,.06)]' : 'hover:bg-ink/[.035]'}`}
      >
        <span className="flex items-center gap-1.5 h-[18px] text-[11px] text-ink-2 min-w-0">
          <ProjectBadge code={s.projectCode} wsId={s.workspaceId} size={18} />
          {!hideWs && <span className="truncate">{ws?.name}</span>}
          <span
            className={`ml-auto tabular-nums shrink-0 transition-opacity ${menuOpen ? 'opacity-0' : 'group-hover:opacity-0'}`}
          >
            {s.updatedAtLabel}
          </span>
        </span>
        {editing ? (
          <input
            autoFocus
            defaultValue={s.title}
            aria-label="线程标题"
            maxLength={60}
            onClick={(e) => {
              e.stopPropagation();
            }}
            onBlur={(e) => {
              onRenamed(e.target.value.trim());
            }}
            onKeyDown={(e) => {
              e.stopPropagation();
              if (e.nativeEvent.isComposing) return;
              if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
              if (e.key === 'Escape') onRenamed(s.title);
            }}
            className="h-[22px] -mx-1 px-1 rounded-md bg-paper shadow-[0_0_0_1px_var(--color-control)] text-[13px] font-semibold text-ink"
          />
        ) : (
          <span
            onDoubleClick={(e) => {
              e.stopPropagation();
              onRename();
            }}
            className="flex items-center gap-1 text-[13px] font-semibold text-ink leading-[20px] min-w-0"
          >
            {s.branchOrigin && (
              <Icon name="fork" size={11} className="text-control shrink-0" />
            )}
            <span className="truncate">{s.title}</span>
          </span>
        )}
        <span className="flex items-center gap-2 h-[18px] text-[11px] text-ink-2 min-w-0">
          <span
            className={`inline-flex items-center gap-1 h-[17px] px-1.5 rounded-[5px] border text-[10.5px] shrink-0 ${s.envHostLabel === '只读归档' ? 'border-silver bg-muted/70' : s.envHostLabel === '独立工作树' ? 'border-navy/15 bg-navy/[.04] text-navy' : 'border-silver bg-paper'}`}
          >
            <Icon
              name={
                s.envHostLabel === '只读归档'
                  ? 'lock'
                  : s.envHostLabel === '独立工作树'
                    ? 'branch'
                    : 'folder'
              }
              size={9}
            />
            {s.envHostLabel}
          </span>
          {(d.add > 0 || d.del > 0) && (
            <DiffStat add={d.add} del={d.del} className="text-[10.5px]" />
          )}
          <span
            className={`ml-auto inline-flex items-center gap-1.5 shrink-0 ${needs ? 'text-[#7a5f3e]' : ''}`}
          >
            <StatusDot dot={st.dot} />
            {st.label}
          </span>
        </span>
      </button>
      {!editing && (
        <span
          className={`absolute right-1.5 top-1.5 flex items-center gap-0.5 rounded-lg bg-paper/95 backdrop-blur shadow-[0_0_0_1px_var(--color-silver),0_4px_10px_-6px_rgba(37,44,59,.3)] p-0.5 transition-opacity ${menuOpen ? 'opacity-100' : 'opacity-0 group-hover:opacity-100 focus-within:opacity-100'}`}
        >
          <IconBtn
            icon="alarm"
            label={`暂缓 ${s.title}`}
            title="暂缓"
            size={22}
            iconSize={12}
            onClick={onSnooze}
            aria-haspopup="menu"
            aria-expanded={menuOpen}
          />
          <IconBtn
            icon="archive"
            label={`收尾 ${s.title}`}
            title="收尾归档"
            size={22}
            iconSize={12}
            onClick={(e) => {
              e.stopPropagation();
              onSettle();
            }}
          />
          <IconBtn
            icon="external"
            label={`在新窗口打开 ${s.title}`}
            title="在新窗口打开"
            size={22}
            iconSize={12}
            onClick={(e) => {
              e.stopPropagation();
              onWindow();
            }}
          />
        </span>
      )}
    </li>
  );
}
