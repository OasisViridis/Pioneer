import {
  useMemo,
  useRef,
  useState,
  type Dispatch,
  type MouseEvent as RME,
} from 'react';
import { SCENARIO_DEFINITIONS, type DemoAction } from './engine/reducer';
import type { DemoSession, DemoState, DemoWorkspace } from './engine/types';
import { EXHIBITION_CORNER_BADGE_LABEL } from './markers';
import type { ExhibitionWindowTarget } from './window-protocol';
import {
  Icon,
  IconBtn,
  Kbd,
  Menu,
  MenuItem,
  ProjectBadge,
  StatusDot,
  WS_TINT,
  statusOf,
  useDismiss,
} from './ui';

interface Props {
  state: DemoState;
  dispatch: Dispatch<DemoAction>;
  onOpenWindow: (t?: ExhibitionWindowTarget) => void;
}

const matches = (text: string, q: string) => {
  const t = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const h = text.toLowerCase();
  return t.every((x) => h.includes(x));
};
const priority = (s: DemoSession) =>
  s.phase === 'permission' || s.phase === 'denied'
    ? 0
    : s.needsYouReason !== null
      ? 1
      : s.phase === 'running' || s.phase === 'verifying'
        ? 2
        : 3;
const SCENARIO_ICON: Record<string, string> = {
  'perm-code-edit': 'shield',
  'metrics-report': 'flask',
  'readonly-audit': 'lock',
};

export default function Home({ state, dispatch, onOpenWindow }: Props) {
  const [draft, setDraft] = useState('');
  const [wsMenu, setWsMenu] = useState(false);
  const wsRef = useRef<HTMLDivElement>(null);
  useDismiss(wsMenu, [wsRef], () => {
    setWsMenu(false);
  });
  const q = state.libraryQuery;
  const byWs = useMemo(() => {
    const m = new Map<string, DemoSession[]>();
    for (const s of state.sessions)
      m.set(s.workspaceId, [...(m.get(s.workspaceId) ?? []), s]);
    return m;
  }, [state.sessions]);
  const posters = state.workspaces
    .filter((w) =>
      matches(
        [
          w.name,
          w.summary,
          w.pathLabel,
          w.branch,
          w.technologies.join(' '),
          ...(byWs.get(w.id) ?? []).map((s) => s.title),
        ].join(' '),
        q,
      ),
    )
    .sort((a, b) => Number(b.pinned) - Number(a.pinned));
  const attention = state.sessions
    .filter((s) => s.triageState === 'active' && s.needsYouReason !== null)
    .sort((a, b) => priority(a) - priority(b));
  const top = attention[0];
  const selected = state.workspaces.find(
    (w) => w.id === state.selectedWorkspaceId,
  ) ??
    state.workspaces[0] ?? {
      id: 'ws-pioneer',
      name: 'Pioneer-Desktop',
      kind: 'code' as const,
      summary: '',
      pathLabel: '',
      branch: 'main',
      technologies: [],
      pinned: true,
      readOnly: false,
      starterPrompts: [],
    };

  const enter = (w: DemoWorkspace, e?: RME) => {
    dispatch({ type: 'SELECT_WORKSPACE', workspaceId: w.id });
    const list = byWs.get(w.id) ?? [];
    const latest =
      list.find((s) => s.triageState === 'active') ?? list[list.length - 1];
    if (latest) {
      if (e?.shiftKey) {
        onOpenWindow({ view: 'thread', sessionId: latest.id });
        return;
      }
      dispatch({ type: 'OPEN_THREAD', sessionId: latest.id });
    } else dispatch({ type: 'CREATE_SESSION', workspaceId: w.id });
  };
  const windowFor = (w: DemoWorkspace) => {
    const list = byWs.get(w.id) ?? [];
    const latest =
      list.find((s) => s.triageState === 'active') ?? list[list.length - 1];
    onOpenWindow(
      latest ? { view: 'thread', sessionId: latest.id } : { view: 'home' },
    );
  };
  const launch = () => {
    const t = draft.trim();
    if (!t) return;
    dispatch({ type: 'SEND_MESSAGE', text: t });
    setDraft('');
  };

  return (
    <div className="flex-1 min-w-0 h-full overflow-y-auto">
      <div className="mx-auto max-w-[1180px] px-10 max-md:px-5 pt-10 pb-8">
        {/* masthead */}
        <header className="flex items-end gap-6 mb-6">
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 text-[11.5px] text-ink-2 tracking-[.04em] mb-2">
              <span className="size-1.5 rounded-full bg-seal" />
              主页 · 4 个工作区 ·{' '}
              {
                state.sessions.filter((s) => s.triageState === 'active').length
              }{' '}
              个进行中
            </div>
            <h1 className="font-serif text-[30px] leading-[40px] font-medium tracking-[.01em] text-ink">
              今天想推进哪一件事？
            </h1>
          </div>
          <label className="relative w-[280px] max-md:w-[200px]">
            <Icon
              name="search"
              size={14}
              className="absolute left-3 top-1/2 -translate-y-1/2 text-control"
            />
            <input
              value={q}
              onChange={(e) => {
                dispatch({ type: 'SET_LIBRARY_QUERY', query: e.target.value });
              }}
              aria-label="搜索项目与线程"
              placeholder="搜索项目与线程"
              onKeyDown={(e) => {
                if (e.key === 'Escape' && q) {
                  e.stopPropagation();
                  dispatch({ type: 'SET_LIBRARY_QUERY', query: '' });
                }
              }}
              className="w-full h-9 pl-9 pr-8 rounded-[10px] bg-paper shadow-[0_0_0_1px_var(--color-silver)] focus:shadow-[0_0_0_1px_var(--color-control),0_0_0_4px_rgba(51,60,80,.06)] text-[13px] placeholder:text-control transition-shadow"
            />
            {q && (
              <button
                type="button"
                aria-label="清除搜索"
                onClick={() => {
                  dispatch({ type: 'SET_LIBRARY_QUERY', query: '' });
                }}
                className="pi-focus absolute right-2 top-1/2 -translate-y-1/2 size-5 grid place-items-center rounded text-control hover:text-ink"
              >
                <Icon name="x" size={10} />
              </button>
            )}
          </label>
        </header>

        {/* one quiet line about what needs you */}
        {top && (
          <button
            type="button"
            onClick={() => {
              dispatch({ type: 'OPEN_THREAD', sessionId: top.id });
            }}
            className="pi-focus group w-full mb-7 h-11 px-3.5 rounded-xl bg-paper shadow-[0_0_0_1px_var(--color-silver)] hover:shadow-[0_0_0_1px_var(--color-control),0_6px_16px_-12px_rgba(37,44,59,.35)] flex items-center gap-3 text-left transition-shadow"
          >
            <StatusDot dot={statusOf(top).dot} />
            <span className="text-[11.5px] font-medium text-[#7a5f3e] shrink-0">
              此刻待处理
            </span>
            <ProjectBadge
              code={top.projectCode}
              wsId={top.workspaceId}
              size={18}
            />
            <span className="text-[13px] font-medium text-ink truncate">
              {top.title}
            </span>
            <span className="text-[12.5px] text-ink-2 truncate">
              · {top.needsYouReason}
            </span>
            <span className="flex-1" />
            {attention.length > 1 && (
              <span className="text-[11.5px] text-ink-2 shrink-0">
                还有 {attention.length - 1} 项
              </span>
            )}
            <span className="inline-flex items-center gap-1 text-[12px] text-ink shrink-0 group-hover:translate-x-0.5 transition-transform">
              前往
              <Icon name="forward" size={12} />
            </span>
          </button>
        )}

        {/* centred quick launch */}
        <section
          aria-label="在新线程中直接发起任务"
          className="mx-auto max-w-[760px] mb-10"
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              launch();
            }}
            className="flex items-center gap-1.5 h-[54px] pl-1.5 pr-1.5 rounded-2xl bg-paper shadow-[0_0_0_1px_var(--color-silver),0_10px_30px_-20px_rgba(37,44,59,.4)] focus-within:shadow-[0_0_0_1px_var(--color-control),0_0_0_5px_rgba(51,60,80,.05),0_10px_30px_-20px_rgba(37,44,59,.4)] transition-shadow"
          >
            <div ref={wsRef} className="relative">
              <button
                type="button"
                onClick={() => {
                  setWsMenu((o) => !o);
                }}
                aria-haspopup="menu"
                aria-expanded={wsMenu}
                aria-label="选择发起任务的工作区"
                className="pi-focus h-[42px] pl-2 pr-2.5 rounded-xl hover:bg-ink/[.04] flex items-center gap-2 text-[12.5px] text-ink"
              >
                <ProjectBadge
                  code={projectCode(selected.id)}
                  wsId={selected.id}
                  size={22}
                />
                <span className="max-w-[120px] truncate font-medium">
                  {selected.name}
                </span>
                <Icon name="down" size={11} className="text-control" />
              </button>
              {wsMenu && (
                <div className="absolute left-0 top-full mt-1.5 z-40">
                  <Menu label="选择工作区" className="w-[240px]">
                    {state.workspaces.map((w) => (
                      <MenuItem
                        key={w.id}
                        icon={w.readOnly ? 'lock' : 'folder'}
                        checked={w.id === selected.id}
                        onClick={() => {
                          dispatch({
                            type: 'SELECT_WORKSPACE',
                            workspaceId: w.id,
                          });
                          setWsMenu(false);
                        }}
                      >
                        {w.name}
                      </MenuItem>
                    ))}
                  </Menu>
                </div>
              )}
            </div>
            <span className="w-px h-6 bg-silver/80" aria-hidden />
            <input
              value={draft}
              onChange={(e) => {
                setDraft(e.target.value);
              }}
              aria-label="发起新线程"
              placeholder={
                selected.readOnly
                  ? `在 ${selected.name} 中只读巡检…`
                  : `在 ${selected.name} 中开始一件事…`
              }
              className="flex-1 min-w-0 h-full px-2 bg-transparent text-[14.5px] placeholder:text-control"
            />
            <span className="hidden md:inline text-[11px] text-ink-2 mr-1">
              <Kbd>Enter</Kbd>
            </span>
            <button
              type="submit"
              disabled={!draft.trim()}
              aria-label="发送"
              className="pi-focus size-[38px] rounded-xl bg-navy text-paper grid place-items-center hover:bg-navy-deep disabled:opacity-30 transition-colors"
            >
              <Icon name="send" size={15} />
            </button>
          </form>
          <div className="mt-3 flex flex-wrap justify-center gap-1.5">
            {SCENARIO_DEFINITIONS.map((d) => (
              <button
                key={d.id}
                type="button"
                onClick={() => {
                  dispatch({ type: 'PLAY_SCENARIO', scenarioId: d.id });
                }}
                title={d.subtitle}
                className="pi-focus h-8 pl-2 pr-3 rounded-full bg-paper/70 shadow-[0_0_0_1px_var(--color-silver)] hover:bg-paper hover:shadow-[0_0_0_1px_var(--color-control)] inline-flex items-center gap-2 text-[12.5px] text-ink-2 hover:text-ink transition-[box-shadow,background]"
              >
                <span className="size-5 rounded-full bg-canvas grid place-items-center">
                  <Icon name={SCENARIO_ICON[d.id] ?? 'play'} size={11} />
                </span>
                {d.title}
              </button>
            ))}
          </div>
        </section>

        {/* poster wall */}
        <section aria-label="工作区项目">
          <div className="flex items-baseline justify-between mb-4">
            <h2 className="text-[11.5px] font-medium text-ink-2 tracking-[.08em]">
              工作区
            </h2>
            <span className="text-[11.5px] text-ink-2">
              单击进入最近线程 · <Kbd>Shift</Kbd> 点击在新窗口打开
            </span>
          </div>
          {posters.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-silver px-6 py-10 text-center text-[13px] text-ink-2">
              没有匹配「{q}」的工作区或线程。
            </div>
          ) : (
            <div
              className="grid gap-6"
              style={{
                gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))',
              }}
            >
              {posters.map((w) => {
                const list = byWs.get(w.id) ?? [];
                const live = list.filter((s) => s.triageState === 'active');
                return (
                  <article key={w.id} className="group relative flex flex-col">
                    <button
                      type="button"
                      onClick={(e) => {
                        enter(w, e);
                      }}
                      aria-label={`进入 ${w.name}`}
                      className="pi-focus relative block rounded-[14px] transition-transform duration-300 group-hover:-translate-y-1"
                    >
                      <Cover w={w} />
                    </button>
                    <span className="absolute top-3 right-3 flex gap-1 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity">
                      <IconBtn
                        icon="pin"
                        label={
                          w.pinned ? `取消置顶 ${w.name}` : `置顶 ${w.name}`
                        }
                        title={w.pinned ? '取消置顶' : '置顶'}
                        size={26}
                        iconSize={12}
                        active={w.pinned}
                        className="bg-paper/90 backdrop-blur shadow-[0_0_0_1px_rgba(44,53,71,.08)]"
                        onClick={() => {
                          dispatch({
                            type: 'TOGGLE_PIN_WORKSPACE',
                            workspaceId: w.id,
                          });
                        }}
                      />
                      <IconBtn
                        icon="external"
                        label={`在新窗口打开 ${w.name}`}
                        title="在新窗口打开"
                        size={26}
                        iconSize={12}
                        className="bg-paper/90 backdrop-blur shadow-[0_0_0_1px_rgba(44,53,71,.08)]"
                        onClick={() => {
                          windowFor(w);
                        }}
                      />
                    </span>
                    <div className="pt-3 px-0.5">
                      <div className="flex items-center gap-1.5">
                        <h3 className="text-[14.5px] font-semibold text-ink truncate">
                          {w.name}
                        </h3>
                        {w.readOnly && (
                          <span className="h-[17px] px-1.5 rounded-[5px] border border-silver text-[10px] text-ink-2 inline-flex items-center gap-1">
                            <Icon name="lock" size={9} />
                            只读
                          </span>
                        )}
                        {w.pinned && (
                          <Icon name="pin" size={11} className="text-navy" />
                        )}
                      </div>
                      <p className="mt-1 text-[12px] leading-[18px] text-ink-2 line-clamp-2 min-h-[36px]">
                        {w.summary}
                      </p>
                      <div className="mt-2 flex items-center gap-2 text-[11px] text-ink-2">
                        <span className="flex gap-[3px]" aria-hidden>
                          {list.slice(0, 6).map((s) => (
                            <StatusDot
                              key={s.id}
                              dot={statusOf(s).dot}
                              className="!ring-0 !size-[6px]"
                            />
                          ))}
                        </span>
                        <span>
                          {live.length
                            ? `${String(live.length)} 进行中 · `
                            : ''}
                          {list.length} 线程
                        </span>
                        <span
                          className="ml-auto font-mono text-[10.5px] truncate max-w-[110px]"
                          title={w.pathLabel}
                        >
                          ⎇ {w.branch}
                        </span>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>

        <footer className="mt-14 pt-5 border-t border-silver/60 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-ink-2/80">
          <span className="inline-flex items-center gap-1.5">
            <span className="size-1.5 rounded-full bg-mint-ink" />
            {EXHIBITION_CORNER_BADGE_LABEL}
          </span>
          <span>
            所有工作区、路径、主机与执行结果均为脱敏离线样本，不发起网络请求，也不读写本机文件。
          </span>
        </footer>
      </div>
    </div>
  );
}

const projectCode = (id: string) =>
  (
    ({
      'ws-pioneer': 'PD',
      'ws-orbital': 'OA',
      'ws-lantern': 'LA',
      'ws-prism': 'PT',
    }) as Record<string, string>
  )[id] ?? 'WS';

/** cloth-bound book cover: serif title block, fine-line plate by content kind, vermilion seal */
function Cover({ w }: { w: DemoWorkspace }) {
  const tint = WS_TINT[w.id] ?? { bg: '#e7e5e0', ink: '#2c3547' };
  return (
    <div
      className="relative aspect-[3/4] rounded-[14px] overflow-hidden shadow-[0_1px_0_rgba(255,255,255,.6)_inset,0_0_0_1px_rgba(44,53,71,.08),0_14px_30px_-18px_rgba(37,44,59,.45),0_2px_4px_-2px_rgba(37,44,59,.12)] group-hover:shadow-[0_1px_0_rgba(255,255,255,.6)_inset,0_0_0_1px_rgba(44,53,71,.1),0_24px_40px_-20px_rgba(37,44,59,.5)] transition-shadow duration-300"
      style={{
        background: `linear-gradient(160deg, color-mix(in oklab, ${tint.bg} 82%, white) 0%, ${tint.bg} 60%, color-mix(in oklab, ${tint.bg} 88%, #2c3547) 100%)`,
      }}
    >
      <div className="absolute inset-0 pi-grain opacity-70" aria-hidden />
      {/* binding shade — a soft gradient fold, not a coloured bar */}
      <div
        className="absolute inset-y-0 left-0 w-5 bg-gradient-to-r from-black/[.07] via-black/[.02] to-transparent"
        aria-hidden
      />
      <div
        className="absolute inset-[10px] rounded-[8px] border border-ink/[.09]"
        aria-hidden
      />
      <div className="absolute left-6 right-6 top-6">
        <div
          className="font-mono text-[9.5px] tracking-[.18em] uppercase"
          style={{ color: tint.ink, opacity: 0.6 }}
        >
          {w.technologies.join(' · ')}
        </div>
        <div
          className="mt-2 font-serif text-[21px] leading-[26px] font-medium"
          style={{ color: tint.ink }}
        >
          {w.name}
        </div>
        <div
          className="mt-2 h-px w-8"
          style={{ background: tint.ink, opacity: 0.3 }}
        />
      </div>
      <div
        className="absolute inset-x-6 bottom-[54px] top-[46%]"
        style={{ color: tint.ink }}
      >
        <Plate kind={w.kind} />
      </div>
      <div
        className="absolute left-6 bottom-5 font-mono text-[9.5px] tracking-[.06em]"
        style={{ color: tint.ink, opacity: 0.55 }}
      >
        {w.pathLabel}
      </div>
      <span
        className="absolute right-5 bottom-4 size-[30px] rounded-[5px] grid place-items-center font-serif text-[12px] text-paper rotate-[-4deg] shadow-[0_1px_2px_rgba(120,30,20,.35)]"
        style={{
          background:
            'radial-gradient(circle at 35% 30%, #c95a3e, var(--color-seal) 70%)',
        }}
      >
        {projectCode(w.id)}
      </span>
      {w.readOnly && (
        <span className="absolute right-4 top-4 size-6 rounded-full bg-paper/80 grid place-items-center text-ink-2">
          <Icon name="lock" size={11} />
        </span>
      )}
    </div>
  );
}

function Plate({ kind }: { kind: DemoWorkspace['kind'] }) {
  const common = {
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 0.8,
    vectorEffect: 'non-scaling-stroke' as const,
  };
  return (
    <svg
      viewBox="0 0 160 110"
      className="w-full h-full opacity-55"
      preserveAspectRatio="xMidYMid meet"
      aria-hidden
    >
      {kind === 'code' && (
        <g {...common}>
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <path
              key={i}
              d={`M${String(18 + i * 4)} ${String(18 + i * 12)}h${String([60, 92, 44, 78, 30, 66][i] ?? 48)}`}
              strokeOpacity={i === 2 ? 1 : 0.55}
            />
          ))}
          <path d="M120 30l-10 25 10 25M136 30l10 25-10 25" strokeWidth={1.1} />
          <circle cx="128" cy="55" r="34" strokeOpacity=".35" />
        </g>
      )}
      {kind === 'doc' && (
        <g {...common}>
          <ellipse
            cx="80"
            cy="56"
            rx="64"
            ry="20"
            strokeOpacity=".5"
            transform="rotate(-12 80 56)"
          />
          <ellipse
            cx="80"
            cy="56"
            rx="44"
            ry="34"
            strokeOpacity=".4"
            transform="rotate(24 80 56)"
          />
          <circle cx="80" cy="56" r="11" />
          <circle cx="132" cy="38" r="3" fill="currentColor" stroke="none" />
          <circle
            cx="44"
            cy="84"
            r="2"
            fill="currentColor"
            stroke="none"
            fillOpacity=".7"
          />
        </g>
      )}
      {kind === 'map' && (
        <g {...common}>
          {[0, 1, 2, 3, 4].map((i) => (
            <path
              key={i}
              d={`M10 ${String(86 - i * 13)} C 50 ${String(70 - i * 14)}, 90 ${String(100 - i * 15)}, 150 ${String(76 - i * 12)}`}
              strokeOpacity={0.3 + i * 0.12}
            />
          ))}
          <path d="M80 18v20M72 38h16l-3 22h-10z" strokeWidth={1} />
          <path d="M75 46h10" />
        </g>
      )}
      {kind === 'image' && (
        <g {...common}>
          <path d="M80 14L126 94H34z" strokeWidth={1} />
          <path
            d="M80 14L80 94M80 14L57 54M80 14L103 54M34 94L103 54M126 94L57 54"
            strokeOpacity=".4"
          />
          <path d="M126 70h28M126 76h22M126 82h16" strokeOpacity=".6" />
        </g>
      )}
    </svg>
  );
}
