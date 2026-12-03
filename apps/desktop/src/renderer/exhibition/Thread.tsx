import { useLayoutEffect, useRef, useState, type Dispatch } from 'react';
import { SNOOZE_PRESET_LABELS, type DemoAction } from './engine/reducer';
import type { DemoSession, DemoState, DemoWorkspace } from './engine/types';
import type { ExhibitionWindowTarget } from './window-protocol';
import Conversation from './Conversation';
import Composer from './Composer';
import Inspector from './Inspector';
import Terminal from './Terminal';
import {
  DiffStat,
  Icon,
  IconBtn,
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
  session: DemoSession;
  workspace: DemoWorkspace;
  dispatch: Dispatch<DemoAction>;
  onOpenWindow: (t?: ExhibitionWindowTarget) => void;
  overlayOpen: boolean;
}

export default function Thread({
  state,
  session: s,
  workspace: w,
  dispatch,
  onOpenWindow,
  overlayOpen,
}: Props) {
  const [editing, setEditing] = useState(false);
  const [menu, setMenu] = useState<null | 'snooze' | 'env'>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  useDismiss(!!menu, [menuRef], () => {
    setMenu(null);
  });
  // too narrow for side-by-side: the inspector slides over the conversation instead of crushing it
  const [bodyW, setBodyW] = useState(1200);
  useLayoutEffect(() => {
    const el = bodyRef.current;
    if (!el) return;
    const measure = () => {
      setBodyW(el.getBoundingClientRect().width);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    window.addEventListener('resize', measure);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, []);
  const sheet =
    s.rightPanelOpen &&
    !s.rightPanelMaximized &&
    bodyW - s.rightPanelWidth < 460;
  const st = statusOf(s);
  const d = diffTotals(s);
  const sid = s.id;
  const resizeInspector = (e: React.PointerEvent) => {
    e.preventDefault();
    const mv = (ev: PointerEvent) => {
      const r = bodyRef.current?.getBoundingClientRect();
      if (r)
        dispatch({
          type: 'SET_RIGHT_PANEL_WIDTH',
          width: r.right - ev.clientX,
          sessionId: sid,
        });
    };
    const up = () => {
      window.removeEventListener('pointermove', mv);
      window.removeEventListener('pointerup', up);
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
    };
    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';
    window.addEventListener('pointermove', mv);
    window.addEventListener('pointerup', up);
  };
  const tool = (on: boolean) =>
    `pi-focus h-7 px-2 rounded-lg inline-flex items-center gap-1.5 text-[12px] transition-colors ${on ? 'bg-ink/[.07] text-ink' : 'text-ink-2 hover:text-ink hover:bg-ink/[.05]'}`;

  return (
    <div className="flex-1 min-w-0 h-full flex flex-col">
      <header
        ref={menuRef}
        className={`relative shrink-0 h-11 flex items-center gap-2 pr-2 border-b border-silver/70 bg-canvas/80 backdrop-blur ${state.sidebarCollapsed ? 'pl-12' : 'pl-4'}`}
      >
        <ProjectBadge code={s.projectCode} wsId={s.workspaceId} size={20} />
        <span className="text-[12.5px] text-ink-2 truncate max-w-[140px] max-lg:hidden">
          {w.name}
        </span>
        <Icon name="chevron" size={10} className="text-control max-lg:hidden" />
        {editing ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              (e.currentTarget.elements[0] as HTMLInputElement).blur();
            }}
            className="min-w-0"
          >
            <input
              autoFocus
              defaultValue={s.title}
              aria-label="线程标题"
              maxLength={60}
              onBlur={(e) => {
                const t = e.target.value.trim();
                if (t && t !== s.title)
                  dispatch({
                    type: 'RENAME_SESSION',
                    sessionId: sid,
                    title: t,
                  });
                setEditing(false);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  e.stopPropagation();
                  setEditing(false);
                }
              }}
              className="h-7 w-[300px] max-w-full px-2 rounded-md bg-paper shadow-[0_0_0_1px_var(--color-control)] text-[13.5px] font-semibold"
            />
          </form>
        ) : (
          <button
            type="button"
            onDoubleClick={() => {
              setEditing(true);
            }}
            onKeyDown={(e) => {
              if (e.key === 'F2') setEditing(true);
            }}
            title="双击或 F2 重命名"
            className="pi-focus min-w-0 rounded-md px-1 -mx-1"
          >
            <h1 className="text-[13.5px] font-semibold text-ink truncate">
              {s.title}
            </h1>
          </button>
        )}
        {s.branchOrigin ? (
          <button
            type="button"
            onClick={() => {
              if (!s.branchOrigin) return;
              dispatch({
                type: 'OPEN_THREAD',
                sessionId: s.branchOrigin.sessionId,
              });
            }}
            title={`回到来源：${s.branchOrigin.title}`}
            className="pi-focus shrink min-w-0 h-6 px-2 rounded-full border border-dashed border-control/50 text-[11px] text-ink-2 hover:text-ink inline-flex items-center gap-1 max-xl:hidden"
          >
            <Icon name="fork" size={10} />
            <span className="truncate max-w-[120px]">
              {s.branchOrigin.title}
            </span>
          </button>
        ) : null}
        {/* branch + environment */}
        <div className="relative shrink-0">
          <button
            type="button"
            aria-label="顶栏执行环境"
            aria-haspopup="menu"
            aria-expanded={menu === 'env'}
            disabled={w.readOnly || s.phase === 'running'}
            onClick={() => {
              setMenu(menu === 'env' ? null : 'env');
            }}
            title={
              w.readOnly
                ? '只读工作区固定为只读归档'
                : s.phase === 'running'
                  ? '运行中不能切换环境'
                  : '切换执行环境'
            }
            className="pi-focus h-6 pl-1.5 pr-2 rounded-md inline-flex items-center gap-1.5 text-[11.5px] text-ink-2 hover:text-ink hover:bg-ink/[.05] disabled:hover:bg-transparent disabled:hover:text-ink-2"
          >
            <Icon
              name={
                w.readOnly
                  ? 'lock'
                  : s.environment === 'worktree'
                    ? 'branch'
                    : 'folder'
              }
              size={11}
            />
            <span className="font-mono text-[11px] max-lg:hidden">
              {w.branch}
            </span>
            <span className="text-silver max-lg:hidden">·</span>
            <span className="whitespace-nowrap">{s.envHostLabel}</span>
            {!w.readOnly && (
              <Icon name="down" size={9} className="opacity-50" />
            )}
          </button>
          {menu === 'env' && (
            <div className="absolute left-0 top-full mt-1 z-40">
              <Menu label="执行环境" className="w-[220px]">
                <MenuItem
                  icon="folder"
                  checked={s.environment === 'local'}
                  onClick={() => {
                    dispatch({
                      type: 'SET_ENVIRONMENT',
                      environment: 'local',
                      sessionId: sid,
                    });
                    setMenu(null);
                  }}
                >
                  本地沙箱
                </MenuItem>
                <MenuItem
                  icon="branch"
                  checked={s.environment === 'worktree'}
                  onClick={() => {
                    dispatch({
                      type: 'SET_ENVIRONMENT',
                      environment: 'worktree',
                      sessionId: sid,
                    });
                    setMenu(null);
                  }}
                >
                  独立工作树
                </MenuItem>
              </Menu>
            </div>
          )}
        </div>
        <span className="inline-flex items-center gap-1.5 text-[11.5px] text-ink-2 shrink-0 whitespace-nowrap">
          <StatusDot dot={st.dot} />
          {st.label}
        </span>
        <span className="flex-1" />

        {/* tools */}
        {s.triageState === 'active' ? (
          <div className="relative">
            <button
              type="button"
              aria-label="暂缓线程"
              aria-haspopup="menu"
              aria-expanded={menu === 'snooze'}
              onClick={() => {
                setMenu(menu === 'snooze' ? null : 'snooze');
              }}
              className={tool(menu === 'snooze')}
            >
              <Icon name="alarm" size={13} />
              <span className="max-xl:hidden">暂缓</span>
            </button>
            {menu === 'snooze' && (
              <div className="absolute right-0 top-full mt-1 z-40">
                <Menu label="选择暂缓时长" className="w-[180px]">
                  {SNOOZE_PRESET_LABELS.slice(0, 3).map((l) => (
                    <MenuItem
                      key={l}
                      icon="alarm"
                      onClick={() => {
                        dispatch({
                          type: 'SNOOZE_SESSION',
                          sessionId: sid,
                          snoozeLabel: l,
                        });
                        setMenu(null);
                      }}
                    >
                      {l}
                    </MenuItem>
                  ))}
                </Menu>
              </div>
            )}
          </div>
        ) : s.triageState === 'snoozed' ? (
          <button
            type="button"
            aria-label="恢复活跃"
            onClick={() => {
              dispatch({ type: 'UNSNOOZE_SESSION', sessionId: sid });
            }}
            className={tool(false)}
          >
            <Icon name="alarm" size={13} />
            {s.snoozeLabel ?? '已暂缓'} · 唤醒
          </button>
        ) : null}
        {s.triageState === 'settled' ? (
          <button
            type="button"
            aria-label="重新打开线程"
            onClick={() => {
              dispatch({ type: 'UNSETTLE_SESSION', sessionId: sid });
            }}
            className={tool(false)}
          >
            <Icon name="undo" size={13} />
            <span className="max-xl:hidden">移回进行中</span>
          </button>
        ) : (
          <button
            type="button"
            aria-label="收尾线程"
            onClick={() => {
              dispatch({ type: 'SETTLE_SESSION', sessionId: sid });
            }}
            className={tool(false)}
          >
            <Icon name="archive" size={13} />
            <span className="max-xl:hidden">收尾</span>
          </button>
        )}
        <span className="w-px h-4 bg-silver/90 mx-0.5" aria-hidden />
        {(d.add > 0 || d.del > 0) && (
          <button
            type="button"
            aria-label="改动"
            title="打开改动 Diff"
            onClick={() => {
              dispatch({
                type: 'TOGGLE_RIGHT_PANEL',
                surface: 'diff',
                sessionId: sid,
              });
            }}
            className={`pi-focus h-7 px-2 rounded-lg inline-flex items-center gap-1.5 shadow-[0_0_0_1px_var(--color-silver)] bg-paper hover:shadow-[0_0_0_1px_var(--color-control)] ${s.rightPanelOpen && s.activeRightPanelTab === 'diff' ? '!shadow-[0_0_0_1px_var(--color-navy)]' : ''}`}
          >
            <Icon name="diff" size={12} className="text-ink-2" />
            <DiffStat add={d.add} del={d.del} />
          </button>
        )}
        <button
          type="button"
          aria-label="终端"
          aria-pressed={s.termOpen}
          title="终端 (Ctrl+J)"
          onClick={() => {
            dispatch({ type: 'TOGGLE_TERMINAL', sessionId: sid });
          }}
          className={tool(s.termOpen)}
        >
          <Icon name="terminal" size={13} />
          <span className="max-xl:hidden">终端</span>
        </button>
        <button
          type="button"
          aria-label="检查器"
          aria-pressed={s.rightPanelOpen}
          title="检查器 (Ctrl+I)"
          onClick={() => {
            dispatch({ type: 'TOGGLE_RIGHT_PANEL', sessionId: sid });
          }}
          className={tool(s.rightPanelOpen)}
        >
          <Icon name="panel" size={13} />
          <span className="max-xl:hidden">检查器</span>
        </button>
        <IconBtn
          icon="external"
          label="新窗口打开"
          title="在新窗口打开 (Ctrl+Shift+N)"
          data-testid="open-in-new-window"
          onClick={() => {
            onOpenWindow({ view: 'thread', sessionId: sid });
          }}
        />
      </header>

      <div ref={bodyRef} className="relative flex-1 min-h-0 flex">
        {!(s.rightPanelOpen && s.rightPanelMaximized) && (
          <div className="flex-1 min-w-0 flex flex-col">
            <div className="relative flex-1 min-h-0 flex flex-col">
              <Conversation
                session={s}
                workspace={w}
                dispatch={dispatch}
                keyboardActive={!overlayOpen}
                focusComposer={() => inputRef.current?.focus()}
              />
              <Composer
                state={state}
                session={s}
                workspace={w}
                dispatch={dispatch}
                inputRef={inputRef}
              />
            </div>
            {s.termOpen && (
              <Terminal session={s} workspace={w} dispatch={dispatch} />
            )}
          </div>
        )}
        {sheet && (
          <button
            type="button"
            aria-label="收起检查器"
            tabIndex={-1}
            onClick={() => {
              dispatch({ type: 'TOGGLE_RIGHT_PANEL', sessionId: sid });
            }}
            className="absolute inset-0 z-20 bg-ink/[.08] cursor-default pi-fade"
          />
        )}
        {s.rightPanelOpen && (
          <Inspector
            session={s}
            workspace={w}
            dispatch={dispatch}
            onResizeStart={resizeInspector}
            sheetWidth={
              sheet ? Math.min(s.rightPanelWidth, bodyW - 32) : undefined
            }
          />
        )}
      </div>
    </div>
  );
}
