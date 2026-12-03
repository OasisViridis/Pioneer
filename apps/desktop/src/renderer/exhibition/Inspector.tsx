import { useEffect, useRef, useState, type Dispatch } from 'react';
import type { DemoAction } from './engine/reducer';
import type {
  DemoCheckStatus,
  DemoDiffFile,
  DemoDiffHunkLine,
  DemoLogEntry,
  DemoPreviewData,
  DemoSession,
  DemoWorkspace,
  RightPanelSurfaceKind,
} from './engine/types';
import {
  Button,
  DiffStat,
  Icon,
  IconBtn,
  Menu,
  MenuItem,
  diffTotals,
  useDismiss,
} from './ui';

export const SURFACES: Record<
  RightPanelSurfaceKind,
  { label: string; icon: string }
> = {
  diff: { label: '改动 Diff', icon: 'diff' },
  preview: { label: '预览', icon: 'eye' },
  deliver: { label: '验收交付', icon: 'flask' },
  context: { label: '上下文', icon: 'layers' },
  logs: { label: '运行日志', icon: 'logs' },
  capabilities: { label: '能力与授权', icon: 'bolt' },
};
const ORDER: RightPanelSurfaceKind[] = [
  'diff',
  'preview',
  'deliver',
  'context',
  'logs',
  'capabilities',
];

interface Props {
  session: DemoSession;
  workspace: DemoWorkspace;
  dispatch: Dispatch<DemoAction>;
  onResizeStart: (e: React.PointerEvent) => void;
  sheetWidth?: number;
}

export default function Inspector({
  session: s,
  workspace: w,
  dispatch,
  onResizeStart,
  sheetWidth,
}: Props) {
  const [launcher, setLauncher] = useState(false);
  const lRef = useRef<HTMLDivElement>(null);
  useDismiss(launcher, [lRef], () => {
    setLauncher(false);
  });
  const active = s.activeRightPanelTab ?? s.rightPanelTabs[0] ?? null;
  const sid = s.id;
  return (
    <aside
      aria-label="检查器"
      className={`pi-slide-r h-full flex flex-col bg-paper border-l border-silver/80 ${sheetWidth ? 'absolute right-0 inset-y-0 z-30 shadow-[-24px_0_48px_-28px_rgba(37,44,59,.45)]' : 'relative'} ${s.rightPanelMaximized ? 'flex-1 min-w-0' : 'shrink-0'}`}
      style={
        s.rightPanelMaximized
          ? undefined
          : { width: sheetWidth ?? s.rightPanelWidth }
      }
    >
      {!s.rightPanelMaximized && !sheetWidth && (
        <div
          role="separator"
          aria-orientation="vertical"
          aria-label="调整检查器宽度"
          tabIndex={0}
          onPointerDown={onResizeStart}
          onKeyDown={(e) => {
            if (e.key === 'ArrowLeft')
              dispatch({
                type: 'SET_RIGHT_PANEL_WIDTH',
                width: s.rightPanelWidth + 24,
                sessionId: sid,
              });
            if (e.key === 'ArrowRight')
              dispatch({
                type: 'SET_RIGHT_PANEL_WIDTH',
                width: s.rightPanelWidth - 24,
                sessionId: sid,
              });
          }}
          className="pi-focus group absolute -left-[3px] top-0 bottom-0 w-[6px] z-10 cursor-col-resize"
        >
          <span className="absolute left-[2px] inset-y-0 w-px bg-transparent group-hover:bg-control/50 group-focus-visible:bg-navy transition-colors" />
        </div>
      )}
      <header className="shrink-0 h-11 flex items-center gap-1 pl-2 pr-1.5 border-b border-silver/70">
        <div
          role="tablist"
          aria-label="已打开检查器面板"
          className="flex-1 min-w-0 flex items-center gap-0.5 overflow-x-auto"
        >
          {s.rightPanelTabs.map((t) => {
            const on = t === active;
            return (
              <div
                key={t}
                className={`group shrink-0 h-7 pl-2 pr-0.5 rounded-lg flex items-center gap-1.5 text-[12px] transition-colors ${on ? 'bg-ink/[.06] text-ink font-medium' : 'text-ink-2 hover:text-ink hover:bg-ink/[.035]'}`}
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={on}
                  onClick={() => {
                    dispatch({
                      type: 'SET_ACTIVE_RIGHT_SURFACE',
                      surface: t,
                      sessionId: sid,
                    });
                  }}
                  className="pi-focus inline-flex items-center gap-1.5 h-full rounded"
                >
                  <Icon name={SURFACES[t].icon} size={12} />
                  {SURFACES[t].label}
                  {t === 'diff' && s.diffFiles.length > 0 && (
                    <span className="font-mono text-[10px] text-ink-2 font-normal">
                      {s.diffFiles.length}
                    </span>
                  )}
                </button>
                <button
                  type="button"
                  aria-label={`关闭 ${SURFACES[t].label}`}
                  onClick={() => {
                    dispatch({
                      type: 'CLOSE_RIGHT_SURFACE',
                      surface: t,
                      sessionId: sid,
                    });
                  }}
                  className={`pi-focus size-5 rounded-md grid place-items-center text-ink-2 hover:text-ink hover:bg-ink/[.07] ${on ? 'opacity-80' : 'opacity-0 group-hover:opacity-80 focus-visible:opacity-100'}`}
                >
                  <Icon name="x" size={9} />
                </button>
              </div>
            );
          })}
          <div ref={lRef} className="relative shrink-0">
            <IconBtn
              icon="plus"
              label="添加面板"
              title="打开面板"
              size={26}
              iconSize={13}
              active={launcher}
              aria-haspopup="menu"
              aria-expanded={launcher}
              onClick={() => {
                setLauncher((o) => !o);
              }}
            />
            {launcher && (
              <div className="absolute left-0 top-full mt-1 z-40">
                <Menu label="检查器面板列表" className="w-[200px]">
                  {ORDER.map((k) => (
                    <MenuItem
                      key={k}
                      icon={SURFACES[k].icon}
                      checked={s.rightPanelTabs.includes(k) || undefined}
                      onClick={() => {
                        dispatch({
                          type: 'OPEN_RIGHT_SURFACE',
                          surface: k,
                          sessionId: sid,
                        });
                        setLauncher(false);
                      }}
                    >
                      {SURFACES[k].label}
                    </MenuItem>
                  ))}
                </Menu>
              </div>
            )}
          </div>
        </div>
        <IconBtn
          icon={s.rightPanelMaximized ? 'minimize' : 'maximize'}
          label={s.rightPanelMaximized ? '还原检查器' : '最大化检查器'}
          size={26}
          iconSize={13}
          onClick={() => {
            dispatch({ type: 'TOGGLE_RIGHT_PANEL_MAXIMIZE', sessionId: sid });
          }}
        />
        <IconBtn
          icon="x"
          label="收起检查器"
          title="收起检查器 (Ctrl+I)"
          size={26}
          iconSize={13}
          onClick={() => {
            dispatch({ type: 'TOGGLE_RIGHT_PANEL', sessionId: sid });
          }}
        />
      </header>
      <div className="flex-1 min-h-0 overflow-y-auto">
        {!active && (
          <Empty
            title="还没有打开面板"
            text="点上方 + 按需打开：改动、预览、验收交付、上下文、运行日志、能力与授权。"
          />
        )}
        {active === 'diff' && <DiffPanel s={s} dispatch={dispatch} />}
        {active === 'preview' && <Preview p={s.preview} />}
        {active === 'deliver' && <Deliver s={s} dispatch={dispatch} />}
        {active === 'context' && <Context s={s} dispatch={dispatch} />}
        {active === 'logs' && <Logs logs={s.logs} />}
        {active === 'capabilities' && <Caps s={s} w={w} dispatch={dispatch} />}
      </div>
    </aside>
  );
}

function Empty({ title, text }: { title: string; text: string }) {
  return (
    <div className="h-full min-h-[240px] grid place-items-center px-8 text-center">
      <div>
        <div className="text-[13px] font-medium text-ink">{title}</div>
        <p className="mt-1 text-[12px] leading-[19px] text-ink-2">{text}</p>
      </div>
    </div>
  );
}
const Section = ({
  title,
  aside,
  children,
}: {
  title: React.ReactNode;
  aside?: React.ReactNode;
  children: React.ReactNode;
}) => (
  <section className="px-4 py-3.5 border-b border-silver/60 last:border-0">
    <div className="flex items-center gap-2 mb-2">
      <h4 className="text-[11.5px] font-medium text-ink-2 tracking-[.06em]">
        {title}
      </h4>
      <span className="flex-1" />
      {aside}
    </div>
    {children}
  </section>
);

/* ───── Diff ───── */
const isTest = (p: string) => /(\.test\.|\.spec\.|\/tests?\/)/.test(p);
interface SplitRow {
  l?: DemoDiffHunkLine;
  r?: DemoDiffHunkLine;
}
function toSplit(lines: DemoDiffHunkLine[]): SplitRow[] {
  const out: SplitRow[] = [];
  let dels: DemoDiffHunkLine[] = [];
  const flush = () => {
    dels.forEach((d) => out.push({ l: d }));
    dels = [];
  };
  for (const ln of lines) {
    if (ln.type === 'del') dels.push(ln);
    else if (ln.type === 'add') {
      const d = dels.shift();
      out.push({ l: d, r: ln });
    } else {
      flush();
      out.push({ l: ln, r: ln });
    }
  }
  flush();
  return out;
}

function DiffPanel({
  s,
  dispatch,
}: {
  s: DemoSession;
  dispatch: Dispatch<DemoAction>;
}) {
  const [open, setOpen] = useState<Set<string>>(
    () =>
      new Set(
        s.activeDiffPath
          ? [s.activeDiffPath]
          : s.diffFiles.slice(0, 2).map((f) => f.path),
      ),
  );
  const [split, setSplit] = useState(false);
  const [hideTests, setHideTests] = useState(false);
  const refs = useRef<Record<string, HTMLElement | null>>({});
  const [prevDiffPath, setPrevDiffPath] = useState(s.activeDiffPath);
  if (s.activeDiffPath !== prevDiffPath) {
    setPrevDiffPath(s.activeDiffPath);
    if (s.activeDiffPath && !open.has(s.activeDiffPath)) {
      setOpen((o) => new Set([...o, s.activeDiffPath ?? '']));
    }
  }
  useEffect(() => {
    const path = s.activeDiffPath;
    if (!path) return;
    requestAnimationFrame(() =>
      refs.current[path]?.scrollIntoView({
        block: 'start',
        behavior: 'smooth',
      }),
    );
  }, [s.activeDiffPath]);
  if (!s.diffFiles.length)
    return (
      <Empty
        title="还没有改动"
        text="运行并应用改动后，这里按文件列出 Diff。只读工作区不会产生改动。"
      />
    );
  const files = s.diffFiles.filter((f) => !hideTests || !isTest(f.path));
  const t = diffTotals(s);
  const allOpen = files.every((f) => open.has(f.path));
  const toggle = (p: string) => {
    setOpen((o) => {
      const n = new Set(o);
      if (n.has(p)) n.delete(p);
      else n.add(p);
      return n;
    });
  };
  const seg = (on: boolean) =>
    `pi-focus h-6 px-2 rounded-md text-[11px] inline-flex items-center gap-1 ${on ? 'bg-paper text-ink shadow-[0_1px_2px_rgba(44,53,71,.12)]' : 'text-ink-2 hover:text-ink'}`;
  return (
    <div aria-label="改动">
      <div className="sticky top-0 z-10 bg-paper/95 backdrop-blur flex items-center gap-2 px-3 h-10 border-b border-silver/60 text-[12px]">
        <span className="text-ink font-medium">
          {s.diffFiles.length} 个文件
        </span>
        <DiffStat add={t.add} del={t.del} />
        <span className="flex-1" />
        <label className="inline-flex items-center gap-1 text-[11px] text-ink-2 cursor-pointer select-none">
          <input
            type="checkbox"
            checked={hideTests}
            onChange={(e) => {
              setHideTests(e.target.checked);
            }}
            className="size-3 accent-[#333c50]"
          />
          隐藏测试
        </label>
        <div
          className="inline-flex p-0.5 rounded-lg bg-ink/[.05]"
          role="radiogroup"
          aria-label="Diff 视图"
        >
          <button
            type="button"
            role="radio"
            aria-checked={!split}
            onClick={() => {
              setSplit(false);
            }}
            className={seg(!split)}
          >
            <Icon name="rows" size={11} />
            行内
          </button>
          <button
            type="button"
            role="radio"
            aria-checked={split}
            onClick={() => {
              setSplit(true);
            }}
            className={seg(split)}
          >
            <Icon name="split" size={11} />
            并排
          </button>
        </div>
        <IconBtn
          icon={allOpen ? 'collapse' : 'expand'}
          label={allOpen ? '全部折叠' : '全部展开'}
          size={24}
          iconSize={12}
          onClick={() => {
            setOpen(allOpen ? new Set() : new Set(files.map((f) => f.path)));
          }}
        />
      </div>
      <ul>
        {files.map((f) => (
          <FileRow
            key={f.path}
            f={f}
            open={open.has(f.path)}
            active={s.activeDiffPath === f.path}
            split={split}
            toggle={() => {
              toggle(f.path);
              dispatch({
                type: 'SET_ACTIVE_DIFF_FILE',
                path: f.path,
                sessionId: s.id,
              });
            }}
            refFn={(el) => {
              refs.current[f.path] = el;
            }}
          />
        ))}
      </ul>
      {hideTests && files.length < s.diffFiles.length && (
        <p className="px-4 py-3 text-[11.5px] text-ink-2">
          已隐藏 {s.diffFiles.length - files.length} 个测试文件
        </p>
      )}
    </div>
  );
}

function FileRow({
  f,
  open,
  active,
  split,
  toggle,
  refFn,
}: {
  f: DemoDiffFile;
  open: boolean;
  active: boolean;
  split: boolean;
  toggle: () => void;
  refFn: (el: HTMLElement | null) => void;
}) {
  const name = f.path.split('/').pop();
  const dir = f.path.slice(0, f.path.length - (name?.length ?? 0));
  const num =
    'w-9 shrink-0 pr-2 text-right select-none text-ink-2/60 tabular-nums';
  const bg = (t?: string) =>
    t === 'add' ? 'bg-mint/55' : t === 'del' ? 'bg-rose/55' : '';
  return (
    <li ref={refFn} className="border-b border-silver/50 scroll-mt-10">
      <button
        type="button"
        onClick={toggle}
        aria-expanded={open}
        className={`pi-focus group w-full h-8 px-3 flex items-center gap-2 text-left hover:bg-ink/[.025] ${active ? 'bg-ink/[.03]' : ''}`}
      >
        <Icon
          name="chevron"
          size={10}
          className={`text-control transition-transform duration-200 ${open ? 'rotate-90' : ''}`}
        />
        <span className="min-w-0 truncate font-mono text-[11.5px]">
          <span className="text-ink-2">{dir}</span>
          <span className="text-ink font-medium">{name}</span>
        </span>
        {isTest(f.path) && (
          <span className="shrink-0 h-4 px-1 rounded text-[9.5px] bg-muted text-ink-2 inline-flex items-center">
            测试
          </span>
        )}
        <span className="flex-1" />
        <DiffStat add={f.additions} del={f.deletions} className="shrink-0" />
      </button>
      {open && (
        <div className="pi-fade pb-2">
          <p className="px-4 pb-1.5 pt-0.5 text-[11.5px] text-ink-2 pl-[30px]">
            {f.reason}
          </p>
          <div className="mx-3 rounded-lg overflow-x-auto bg-canvas/60 shadow-[inset_0_0_0_1px_rgba(44,53,71,.06)] font-mono text-[11.5px] leading-[19px] py-1">
            {split
              ? toSplit(f.hunks).map((r, i) => (
                  <div key={i} className="grid grid-cols-2 min-w-[520px]">
                    {[r.l, r.r].map((ln, j) => (
                      <div
                        key={j}
                        className={`flex ${ln && ln.type !== 'ctx' ? bg(ln.type) : ''} ${j === 1 ? 'border-l border-silver/60' : ''}`}
                      >
                        <span className={num}>
                          {ln
                            ? j === 0
                              ? (ln.oldLine ?? '')
                              : (ln.newLine ?? '')
                            : ''}
                        </span>
                        <span
                          className={`whitespace-pre pr-3 ${ln?.type === 'add' ? 'text-mint-ink' : ln?.type === 'del' ? 'text-berry' : 'text-ink/80'}`}
                        >
                          {ln?.text ?? ''}
                        </span>
                      </div>
                    ))}
                  </div>
                ))
              : f.hunks.map((ln, i) => (
                  <div key={i} className={`flex min-w-max ${bg(ln.type)}`}>
                    <span className={num}>{ln.oldLine ?? ''}</span>
                    <span className={num}>{ln.newLine ?? ''}</span>
                    <span
                      className={`w-4 shrink-0 select-none ${ln.type === 'add' ? 'text-mint-ink' : ln.type === 'del' ? 'text-berry' : 'text-transparent'}`}
                    >
                      {ln.type === 'add' ? '+' : ln.type === 'del' ? '−' : ' '}
                    </span>
                    <span
                      className={`whitespace-pre pr-4 ${ln.type === 'add' ? 'text-mint-ink' : ln.type === 'del' ? 'text-berry' : 'text-ink/80'}`}
                    >
                      {ln.text}
                    </span>
                  </div>
                ))}
          </div>
        </div>
      )}
    </li>
  );
}

/* ───── Preview ───── */
const pctOf = (v: string) => {
  const m = /([\d.]+)/.exec(v);
  const n = m?.[1] ? Number.parseFloat(m[1]) : 0;
  return Number.isNaN(n) ? 0 : Math.max(0, Math.min(100, n));
};
function Preview({ p }: { p: DemoPreviewData | null }) {
  if (!p)
    return (
      <Empty
        title="暂无预览产物"
        text="运行并应用改动后，这里展示代码摘要或对比实验报表。"
      />
    );
  if (p.kind === 'code')
    return (
      <div className="p-4">
        <h3 className="font-serif text-[18px] leading-7 font-medium">
          {p.title}
        </h3>
        <p className="text-[12px] text-ink-2">{p.subtitle}</p>
        <div className="mt-3 grid grid-cols-3 gap-2">
          {p.stats.map((x) => (
            <div
              key={x.label}
              className="rounded-xl bg-canvas px-3 py-2 shadow-[inset_0_0_0_1px_rgba(44,53,71,.05)]"
            >
              <div className="text-[10.5px] text-ink-2">{x.label}</div>
              <div className="font-mono text-[15px] text-ink tabular-nums">
                {x.value}
              </div>
            </div>
          ))}
        </div>
        <pre className="mt-3 rounded-xl bg-term text-[#e6e4de] font-mono text-[11.5px] leading-[19px] px-3.5 py-3 overflow-x-auto">
          <code>{p.snippet}</code>
        </pre>
        <p className="mt-2 font-mono text-[10.5px] text-ink-2 break-all">
          {p.codePath}
        </p>
      </div>
    );
  return (
    <div className="p-4">
      <h3 className="font-serif text-[18px] leading-7 font-medium">
        {p.title}
      </h3>
      <p className="text-[12px] text-ink-2">{p.subtitle}</p>
      <table className="mt-3 w-full text-[12px] border-separate border-spacing-0">
        <thead>
          <tr>
            {['指标', '对照组', '实验组', '变化'].map((h, i) => (
              <th
                key={h}
                scope="col"
                className={`h-8 px-2 font-medium text-[11px] text-ink-2 border-b border-silver ${i ? 'text-right' : 'text-left'}`}
              >
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {p.summaryRows.map((r) => (
            <tr key={r.metric} className="hover:bg-canvas/70">
              <th
                scope="row"
                className="h-8 px-2 text-left font-normal text-ink border-b border-silver/50"
              >
                {r.metric}
              </th>
              <td className="px-2 text-right font-mono tabular-nums text-ink-2 border-b border-silver/50">
                {r.baseline}
              </td>
              <td className="px-2 text-right font-mono tabular-nums text-ink border-b border-silver/50">
                {r.pioneer}
              </td>
              <td className="px-2 text-right font-mono tabular-nums text-mint-ink border-b border-silver/50">
                {r.delta}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="mt-5">
        <div className="flex items-center gap-3 text-[10.5px] text-ink-2 mb-2">
          <span className="inline-flex items-center gap-1">
            <span className="size-2 rounded-sm bg-silver" />
            对照组
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="size-2 rounded-sm bg-navy/80" />
            实验组
          </span>
        </div>
        <div className="relative h-[168px] flex items-end gap-2 px-1 pb-6 border-b border-silver/80">
          {[25, 50, 75].map((g) => (
            <span
              key={g}
              aria-hidden
              className="absolute inset-x-0 border-t border-dashed border-silver/60"
              style={{ bottom: `calc(24px + ${String((g / 100) * 144)}px)` }}
            />
          ))}
          {p.summaryRows.map((r) => {
            const base = pctOf(r.baseline);
            const exp = Math.max(0, Math.min(100, Math.round(r.ratio * 100)));
            return (
              <div
                key={r.metric}
                className="relative flex-1 min-w-0 h-full flex flex-col justify-end"
              >
                {/* a missing baseline renders no placeholder: the single bar centres in its slot */}
                <div className="flex items-end justify-center gap-1 h-[144px]">
                  {base > 0 && (
                    <span
                      className="w-[38%] max-w-[18px] rounded-t-[3px] bg-silver"
                      style={{ height: `${String(base)}%` }}
                      title={`对照组 ${r.baseline}`}
                    />
                  )}
                  <span
                    className="w-[38%] max-w-[18px] rounded-t-[3px] bg-navy/80"
                    style={{ height: `${String(exp)}%` }}
                    title={`实验组 ${r.pioneer}`}
                  />
                </div>
                <span className="absolute -bottom-5 inset-x-0 text-center text-[10px] text-ink-2 truncate">
                  {r.metric}
                </span>
              </div>
            );
          })}
        </div>
      </div>
      <p className="mt-4 text-[11px] text-ink-2">{p.footnote}</p>
    </div>
  );
}

/* ───── Verify & deliver ───── */
const CHECK_LABEL: Record<DemoCheckStatus, string> = {
  idle: '待执行',
  running: '执行中',
  pass: '通过',
  fail: '未通过',
};
function Deliver({
  s,
  dispatch,
}: {
  s: DemoSession;
  dispatch: Dispatch<DemoAction>;
}) {
  const auto = s.checks.filter((c) => c.kind === 'auto'),
    manual = s.checks.filter((c) => c.kind === 'manual');
  const autoPass = auto.length > 0 && auto.every((c) => c.status === 'pass');
  const anyRun = auto.some((c) => c.status === 'running');
  const allPass =
    s.checks.length > 0 && s.checks.every((c) => c.status === 'pass');
  const delivered = s.phase === 'delivered';
  const applied = s.checks.length > 0 || s.diffFiles.length > 0;
  const stages = [
    { id: 'applied', label: '已应用', st: applied ? 'done' : 'now' },
    {
      id: 'verified',
      label: '验收',
      st: allPass ? 'done' : applied ? 'now' : 'todo',
    },
    {
      id: 'delivered',
      label: delivered ? `已交付 v${String(s.deliveredVersion)}` : '交付',
      st: delivered ? 'done' : allPass ? 'now' : 'todo',
    },
  ];
  return (
    <div>
      <ol
        aria-label="交付阶段"
        className="flex items-center px-4 h-12 border-b border-silver/60"
      >
        {stages.map((x, i) => (
          <li
            key={x.id}
            className="flex items-center flex-1 last:flex-none min-w-0"
          >
            <span className="flex items-center gap-1.5 shrink-0">
              <span
                className={`size-4 rounded-full grid place-items-center ${x.st === 'done' ? 'bg-mint text-mint-ink' : x.st === 'now' ? 'border-[1.5px] border-navy' : 'border border-silver'}`}
              >
                {x.st === 'done' ? (
                  <Icon name="check" size={9} />
                ) : x.st === 'now' ? (
                  <span className="size-1.5 rounded-full bg-navy" />
                ) : null}
              </span>
              <span
                className={`text-[12px] ${x.st === 'todo' ? 'text-ink-2' : 'text-ink'} ${x.st === 'now' ? 'font-medium' : ''}`}
              >
                {x.label}
              </span>
            </span>
            {i < stages.length - 1 && (
              <span
                className={`mx-2 h-px flex-1 ${x.st === 'done' ? 'bg-mint-ink/40' : 'bg-silver'}`}
              />
            )}
          </li>
        ))}
      </ol>
      {!s.checks.length ? (
        <Empty
          title="暂无验收项"
          text="运行并应用改动后，这里会出现自动检查与人工复核清单。"
        />
      ) : (
        <>
          <Section
            title="自动验收"
            aside={
              <Button
                size="xs"
                variant={autoPass ? 'quiet' : 'outline'}
                icon={autoPass ? 'check' : 'play'}
                disabled={!auto.length || anyRun || autoPass}
                onClick={() => {
                  dispatch({ type: 'START_AUTO_VERIFY', sessionId: s.id });
                }}
              >
                {autoPass ? '已通过' : anyRun ? '执行中…' : '执行自动验收'}
              </Button>
            }
          >
            <ul className="flex flex-col gap-1">
              {auto.map((c) => (
                <li
                  key={c.id}
                  className={`rounded-lg px-2.5 py-2 flex items-start gap-2.5 transition-colors ${c.status === 'running' ? 'bg-navy/[.04]' : ''}`}
                >
                  <span
                    className={`mt-0.5 size-[18px] rounded-full grid place-items-center shrink-0 transition-colors ${c.status === 'pass' ? 'bg-mint text-mint-ink' : c.status === 'fail' ? 'bg-rose text-berry' : 'bg-muted'}`}
                  >
                    {c.status === 'pass' ? (
                      <Icon name="check" size={10} />
                    ) : c.status === 'fail' ? (
                      <Icon name="x" size={10} />
                    ) : c.status === 'running' ? (
                      <span className="size-1.5 rounded-full bg-navy pi-pulse" />
                    ) : (
                      <span className="size-1 rounded-full bg-control" />
                    )}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[12.5px] text-ink">
                      {c.label}
                    </span>
                    <span className="block text-[11.5px] text-ink-2">
                      {c.detail}
                    </span>
                  </span>
                  <span
                    className={`text-[11px] shrink-0 ${c.status === 'pass' ? 'text-mint-ink' : c.status === 'fail' ? 'text-berry' : 'text-ink-2'}`}
                  >
                    {CHECK_LABEL[c.status]}
                  </span>
                </li>
              ))}
            </ul>
          </Section>
          <Section title="人工确认">
            <ul className="flex flex-col gap-1">
              {manual.map((c) => (
                <li key={c.id}>
                  <label className="rounded-lg px-2.5 py-2 flex items-start gap-2.5 cursor-pointer hover:bg-ink/[.025]">
                    <input
                      type="checkbox"
                      checked={c.status === 'pass'}
                      onChange={() => {
                        dispatch({
                          type: 'TOGGLE_MANUAL_CHECK',
                          checkId: c.id,
                          sessionId: s.id,
                        });
                      }}
                      className="mt-1 size-3.5 accent-[#333c50]"
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block text-[12.5px] text-ink">
                        {c.label}
                      </span>
                      <span className="block text-[11.5px] text-ink-2">
                        {c.detail}
                      </span>
                    </span>
                    <span
                      className={`text-[11px] shrink-0 ${c.status === 'pass' ? 'text-mint-ink' : 'text-ink-2'}`}
                    >
                      {c.status === 'pass' ? '已确认' : '待确认'}
                    </span>
                  </label>
                </li>
              ))}
            </ul>
          </Section>
          <div className="px-4 py-3.5 flex items-center gap-3">
            <p className="flex-1 text-[11.5px] leading-[18px] text-ink-2">
              {delivered
                ? `已生成 v${String(s.deliveredVersion)} 交付记录，全部验收项通过。再次交付会生成 v${String(s.deliveredVersion + 1)}。`
                : '已应用不等于已验收：完成全部自动与人工核验后方可交付。'}
            </p>
            <Button
              variant="primary"
              icon="archive"
              disabled={!allPass || delivered}
              onClick={() => {
                dispatch({ type: 'CONFIRM_DELIVER', sessionId: s.id });
              }}
            >
              {delivered
                ? `v${String(s.deliveredVersion)} 已交付`
                : `生成交付 v${String(s.deliveredVersion + 1)}`}
            </Button>
          </div>
        </>
      )}
    </div>
  );
}

/* ───── Context / Logs / Capabilities ───── */
function Context({
  s,
  dispatch,
}: {
  s: DemoSession;
  dispatch: Dispatch<DemoAction>;
}) {
  const groups = [
    ['attached', '已加入上下文'],
    ['suggested', '建议加入'],
    ['removed', '已移出'],
  ] as const;
  return (
    <div>
      <div className="px-4 pt-3.5 pb-1 flex items-center gap-2 text-[12px]">
        <span className="text-ink-2">上下文占用</span>
        <span className="flex-1 h-1.5 rounded-full bg-muted overflow-hidden">
          <span
            className={`block h-full rounded-full ${s.contextUsagePct >= 80 ? 'bg-berry' : 'bg-navy/70'}`}
            style={{ width: `${String(s.contextUsagePct)}%` }}
          />
        </span>
        <span className="font-mono text-[11px] tabular-nums">
          {s.contextUsagePct}%
        </span>
      </div>
      {groups.map(([g, l]) => {
        const items = s.contextItems.filter((c) => c.group === g);
        if (!items.length) return null;
        return (
          <Section
            key={g}
            title={
              <>
                {l}{' '}
                <span className="tabular-nums opacity-70">{items.length}</span>
              </>
            }
          >
            <ul className="flex flex-col gap-0.5">
              {items.map((c) => (
                <li
                  key={c.id}
                  className={`group rounded-lg px-2 py-1.5 flex items-start gap-2.5 hover:bg-ink/[.025] ${g === 'removed' ? 'opacity-60' : ''}`}
                >
                  <Icon
                    name={
                      c.kind === 'log'
                        ? 'logs'
                        : c.kind === 'spec'
                          ? 'layers'
                          : 'file'
                    }
                    size={13}
                    className="mt-0.5 text-control"
                  />
                  <span className="min-w-0 flex-1">
                    <span
                      className={`block font-mono text-[11.5px] text-ink truncate ${g === 'removed' ? 'line-through' : ''}`}
                      title={c.path}
                    >
                      {c.path}
                    </span>
                    <span className="block text-[11px] text-ink-2 truncate">
                      {c.summary} · {c.sizeLabel}
                    </span>
                  </span>
                  <Button
                    size="xs"
                    variant={g === 'attached' ? 'quiet' : 'outline'}
                    onClick={() => {
                      dispatch({
                        type: 'TOGGLE_CONTEXT_ITEM',
                        itemId: c.id,
                        sessionId: s.id,
                      });
                    }}
                  >
                    {g === 'attached'
                      ? '移出'
                      : g === 'removed'
                        ? '加回'
                        : '加入'}
                  </Button>
                </li>
              ))}
            </ul>
          </Section>
        );
      })}
    </div>
  );
}

const LEVEL: Record<DemoLogEntry['level'], string> = {
  info: 'text-ink-2',
  tool: 'text-navy',
  ok: 'text-mint-ink',
  warn: 'text-[#8a6a42]',
};
function Logs({ logs }: { logs: DemoLogEntry[] }) {
  if (!logs.length)
    return (
      <Empty
        title="暂无运行日志"
        text="运行开始后，工具调用与结果会按时间记录在这里。"
      />
    );
  return (
    <ol
      aria-label="运行日志"
      className="p-3 font-mono text-[11.5px] leading-[19px]"
    >
      {logs.map((l, i) => (
        <li
          key={i}
          className="grid grid-cols-[62px_40px_1fr] gap-2 px-1.5 py-0.5 rounded hover:bg-ink/[.03]"
        >
          <span className="text-ink-2 tabular-nums">{l.time}</span>
          <span className={`uppercase text-[10px] pt-px ${LEVEL[l.level]}`}>
            {l.level}
          </span>
          <span className="text-ink break-words">{l.text}</span>
        </li>
      ))}
    </ol>
  );
}

function Caps({
  s,
  w,
  dispatch,
}: {
  s: DemoSession;
  w: DemoWorkspace;
  dispatch: Dispatch<DemoAction>;
}) {
  const caps = [
    {
      id: 'read',
      icon: 'eye',
      label: '文件读取',
      detail: '工作区目录扫描与全文检索',
      state: '可用',
      tone: 'ok',
    },
    {
      id: 'write',
      icon: 'edit',
      label: '沙箱写入',
      detail: w.readOnly
        ? '只读工作区禁止一切写入'
        : '按当前权限档位授权后写入',
      state: w.readOnly ? '已锁定' : '需授权',
      tone: w.readOnly ? 'bad' : 'warn',
    },
    {
      id: 'env',
      icon: s.environment === 'worktree' ? 'branch' : 'folder',
      label: '执行环境',
      detail:
        s.environment === 'worktree' ? '独立工作树隔离改动' : '本地沙箱副本',
      state: s.environment === 'worktree' ? 'Worktree' : 'Local',
      tone: 'ok',
    },
    {
      id: 'term',
      icon: 'terminal',
      label: '受限终端',
      detail: '仅允许只读安全脚本白名单',
      state: '白名单',
      tone: 'ok',
    },
    {
      id: 'net',
      icon: 'globe',
      label: '网络访问',
      detail: '离线演示模式不发起外网请求',
      state: '离线禁用',
      tone: 'bad',
    },
  ];
  const tone = {
    ok: 'bg-mint text-mint-ink',
    warn: 'bg-gold-soft text-[#7a5f3e]',
    bad: 'bg-rose text-berry',
  } as Record<string, string>;
  return (
    <div>
      <Section title="离线能力边界">
        <ul className="flex flex-col gap-0.5">
          {caps.map((c) => (
            <li
              key={c.id}
              className="rounded-lg px-2 py-1.5 flex items-center gap-2.5"
            >
              <span className="size-7 rounded-lg bg-canvas grid place-items-center text-ink-2 shrink-0">
                <Icon name={c.icon} size={13} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-[12.5px] text-ink">{c.label}</span>
                <span className="block text-[11px] text-ink-2 truncate">
                  {c.detail}
                </span>
              </span>
              <span
                className={`h-5 px-1.5 rounded-md text-[10.5px] inline-flex items-center shrink-0 ${tone[c.tone] ?? ''}`}
              >
                {c.state}
              </span>
            </li>
          ))}
        </ul>
      </Section>
      <Section
        title={
          <>
            已签发授权{' '}
            <span className="tabular-nums opacity-70">{s.grants.length}</span>
          </>
        }
      >
        {s.grants.length === 0 ? (
          <p className="text-[11.5px] text-ink-2 px-2">
            暂无已签发授权；写入前会先向你确认。
          </p>
        ) : (
          <ul className="flex flex-col gap-0.5">
            {s.grants.map((g) => (
              <li
                key={g.id}
                className="rounded-lg px-2 py-1.5 flex items-center gap-2.5 hover:bg-ink/[.025]"
              >
                <Icon name="shield" size={13} className="text-mint-ink" />
                <span className="min-w-0 flex-1">
                  <span className="block font-mono text-[11.5px] text-ink">
                    {g.operation}
                  </span>
                  <span
                    className="block text-[11px] text-ink-2 truncate"
                    title={g.scope}
                  >
                    {g.scope}
                  </span>
                </span>
                <span className="text-[10.5px] text-ink-2">
                  {g.mode === 'session' ? '本会话' : '本次'}
                </span>
                <Button
                  size="xs"
                  variant="quiet"
                  onClick={() => {
                    dispatch({
                      type: 'REVOKE_GRANT',
                      grantId: g.id,
                      sessionId: s.id,
                    });
                  }}
                >
                  撤销
                </Button>
              </li>
            ))}
          </ul>
        )}
      </Section>
    </div>
  );
}
