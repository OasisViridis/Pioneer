import {
  useEffect,
  useRef,
  type ButtonHTMLAttributes,
  type ReactNode,
  type RefObject,
} from 'react';
import type { DemoPhase, DemoSession } from './engine/types';

/* Shared primitives. Icons keep the 16px / 1.4 stroke language of the earlier Pioneer kit. */

const P: Record<string, ReactNode> = {
  plus: <path d="M8 3v10M3 8h10" />,
  x: <path d="M4 4l8 8M12 4l-8 8" />,
  search: (
    <>
      <circle cx="7" cy="7" r="4.25" />
      <path d="M10.2 10.2L13.5 13.5" />
    </>
  ),
  send: <path d="M8 13V3M4 7l4-4 4 4" />,
  stop: <rect x="4.5" y="4.5" width="7" height="7" rx="1.4" />,
  sidebar: (
    <>
      <rect x="2" y="2.75" width="12" height="10.5" rx="2" />
      <path d="M6 2.75v10.5" />
    </>
  ),
  left: <path d="M9.5 3.5L5 8l4.5 4.5" />,
  right: <path d="M6.5 3.5L11 8l-4.5 4.5" />,
  back: <path d="M13 8H3.5M7.5 4L3.5 8l4 4" />,
  forward: <path d="M3 8h9.5M8.5 4l4 4-4 4" />,
  compose: (
    <>
      <path d="M13.5 8.5v4a1 1 0 01-1 1h-9a1 1 0 01-1-1v-9a1 1 0 011-1h4" />
      <path d="M11 2.5l2.5 2.5L8 10.5H5.5V8z" />
    </>
  ),
  external: (
    <>
      <path d="M9 2.5h4.5V7M13.5 2.5L7.5 8.5" />
      <path d="M12 9.5v3a1 1 0 01-1 1H3.5a1 1 0 01-1-1V5a1 1 0 011-1h3" />
    </>
  ),
  window: (
    <>
      <rect x="2" y="3" width="12" height="10" rx="2" />
      <path d="M2 6h12" />
      <circle cx="4.2" cy="4.5" r=".5" fill="currentColor" />
    </>
  ),
  clock: (
    <>
      <circle cx="8" cy="8" r="5.5" />
      <path d="M8 5v3.2l2 1.3" />
    </>
  ),
  alarm: (
    <>
      <circle cx="8" cy="8.75" r="4.75" />
      <path d="M8 6.25v2.5l1.5 1M3 3.5l1.75-1.25M13 3.5l-1.75-1.25" />
    </>
  ),
  check: <path d="M3.5 8.5l3 3 6-7" />,
  archive: (
    <>
      <rect x="2" y="3" width="12" height="3" rx="1" />
      <path d="M3 6v6.5a1 1 0 001 1h8a1 1 0 001-1V6M6.5 8.75h3" />
    </>
  ),
  bell: <path d="M4 11V7.5a4 4 0 018 0V11l1 1.5H3zM6.5 13.5a1.6 1.6 0 003 0" />,
  gear: (
    <>
      <circle cx="8" cy="8" r="2" />
      <path d="M8 1.8v1.6M8 12.6v1.6M1.8 8h1.6M12.6 8h1.6M3.6 3.6l1.1 1.1M11.3 11.3l1.1 1.1M3.6 12.4l1.1-1.1M11.3 4.7l1.1-1.1" />
    </>
  ),
  command: (
    <path d="M5.5 5.5h5v5h-5zM5.5 5.5V4a1.5 1.5 0 10-1.5 1.5zM10.5 5.5V4A1.5 1.5 0 1112 5.5zM5.5 10.5V12A1.5 1.5 0 114 10.5zM10.5 10.5V12a1.5 1.5 0 101.5-1.5z" />
  ),
  branch: (
    <>
      <circle cx="5" cy="3.5" r="1.5" />
      <circle cx="5" cy="12.5" r="1.5" />
      <circle cx="11.5" cy="6" r="1.5" />
      <path d="M5 5v6M11.5 7.5c0 2.5-6.5 1.5-6.5 3.5" />
    </>
  ),
  folder: (
    <path d="M2.5 4.5A1 1 0 013.5 3.5H6l1.5 1.5h5a1 1 0 011 1v6a1 1 0 01-1 1h-9a1 1 0 01-1-1z" />
  ),
  terminal: (
    <>
      <rect x="2" y="3" width="12" height="10" rx="1.75" />
      <path d="M4.75 6.5l2 1.5-2 1.5M8.25 10h3" />
    </>
  ),
  panel: (
    <>
      <rect x="2" y="2.75" width="12" height="10.5" rx="2" />
      <path d="M10 2.75v10.5" />
    </>
  ),
  diff: (
    <>
      <path d="M5 2.5v7M2.5 6h5M8.5 13h5" />
      <circle cx="11" cy="5" r="2" />
    </>
  ),
  file: (
    <>
      <path d="M4 2.5h5l3 3v8H4z" />
      <path d="M9 2.5v3h3" />
    </>
  ),
  layers: (
    <>
      <path d="M8 2.5l5.5 3L8 8.5 2.5 5.5z" />
      <path d="M2.5 8.5L8 11.5l5.5-3" />
    </>
  ),
  bolt: <path d="M9 2L4 9h4l-1 5 5-7H8z" />,
  flask: (
    <path d="M6.5 2.5h3M7 2.5v4L3.5 12.5a.8.8 0 00.7 1h7.6a.8.8 0 00.7-1L9 6.5v-4" />
  ),
  logs: <path d="M3 4h10M3 8h10M3 12h6" />,
  eye: (
    <>
      <path d="M1.5 8S4 3.5 8 3.5 14.5 8 14.5 8 12 12.5 8 12.5 1.5 8 1.5 8z" />
      <circle cx="8" cy="8" r="2" />
    </>
  ),
  chevron: <path d="M6 4l4 4-4 4" />,
  down: <path d="M4 6l4 4 4-4" />,
  up: <path d="M4 10l4-4 4 4" />,
  dots: (
    <>
      <circle cx="4" cy="8" r=".9" fill="currentColor" />
      <circle cx="8" cy="8" r=".9" fill="currentColor" />
      <circle cx="12" cy="8" r=".9" fill="currentColor" />
    </>
  ),
  pin: <path d="M6 2.5h4l-.5 4 2 2H4.5l2-2zM8 8.5V14" />,
  copy: (
    <>
      <rect x="5.5" y="5.5" width="8" height="8" rx="1.5" />
      <path d="M10.5 5.5V3.5a1 1 0 00-1-1h-6a1 1 0 00-1 1v6a1 1 0 001 1h2" />
    </>
  ),
  fork: (
    <>
      <circle cx="4.5" cy="3.5" r="1.5" />
      <circle cx="11.5" cy="3.5" r="1.5" />
      <circle cx="8" cy="12.5" r="1.5" />
      <path d="M4.5 5c0 3 3.5 2.5 3.5 6M11.5 5c0 3-3.5 2.5-3.5 6" />
    </>
  ),
  undo: <path d="M5 6H10a3 3 0 010 6H7M5 6l2.5-2.5M5 6l2.5 2.5" />,
  lock: (
    <>
      <rect x="3.5" y="7" width="9" height="6.5" rx="1.2" />
      <path d="M5.5 7V5a2.5 2.5 0 015 0v2" />
    </>
  ),
  shield: <path d="M8 2l5 2v4c0 3-2.2 5-5 6-2.8-1-5-3-5-6V4z" />,
  sparkle: (
    <path d="M8 2.5l1.3 4.2 4.2 1.3-4.2 1.3L8 13.5l-1.3-4.2L2.5 8l4.2-1.3z" />
  ),
  alert: (
    <>
      <path d="M8 2.5l6 10.5H2z" />
      <path d="M8 7v2.5" />
      <circle cx="8" cy="11.2" r=".6" fill="currentColor" />
    </>
  ),
  info: (
    <>
      <circle cx="8" cy="8" r="5.5" />
      <path d="M8 7.2v3.5" />
      <circle cx="8" cy="5.2" r=".6" fill="currentColor" />
    </>
  ),
  maximize: <path d="M9.5 2.5h4v4M6.5 13.5h-4v-4M13.5 2.5L9 7M2.5 13.5L7 9" />,
  minimize: <path d="M13 3L9.5 6.5M9.5 3v3.5H13M3 13l3.5-3.5M6.5 13V9.5H3" />,
  replay: <path d="M3 8a5 5 0 109-3M12 2.5V5H9.5" />,
  home: (
    <path d="M2.5 7.5L8 3l5.5 4.5V13a.5.5 0 01-.5.5H9.5V10h-3v3.5H3a.5.5 0 01-.5-.5z" />
  ),
  list: <path d="M5.5 4h8M5.5 8h8M5.5 12h8M2.5 4h.01M2.5 8h.01M2.5 12h.01" />,
  group: (
    <>
      <rect x="2.5" y="2.5" width="11" height="4" rx="1" />
      <rect x="2.5" y="9.5" width="11" height="4" rx="1" />
    </>
  ),
  expand: <path d="M5 6l3-3 3 3M5 10l3 3 3-3" />,
  collapse: <path d="M5 3l3 3 3-3M5 13l3-3 3 3" />,
  split: (
    <>
      <rect x="2" y="3" width="12" height="10" rx="1.5" />
      <path d="M8 3v10" />
    </>
  ),
  rows: (
    <>
      <rect x="2" y="3" width="12" height="10" rx="1.5" />
      <path d="M2 8h12" />
    </>
  ),
  cpu: (
    <>
      <rect x="4" y="4" width="8" height="8" rx="1.5" />
      <path d="M6.5 1.5v2.5M9.5 1.5v2.5M6.5 12v2.5M9.5 12v2.5M1.5 6.5H4M1.5 9.5H4M12 6.5h2.5M12 9.5h2.5" />
    </>
  ),
  globe: (
    <>
      <circle cx="8" cy="8" r="5.5" />
      <path d="M2.5 8h11M8 2.5c2 2 2 9 0 11M8 2.5c-2 2-2 9 0 11" />
    </>
  ),
  play: <path d="M5 3.5v9l7.5-4.5z" />,
  slash: <path d="M10.5 2.5l-5 11" />,
  at: (
    <>
      <circle cx="8" cy="8" r="2.3" />
      <path d="M10.3 8v1a1.7 1.7 0 003.4 0V8A5.7 5.7 0 108 13.7h2" />
    </>
  ),
  edit: <path d="M3 13l1-3.5 6.5-6.5 2.5 2.5L6.5 12z M9.5 4l2.5 2.5" />,
};

export function Icon({
  name,
  size = 16,
  className = '',
}: {
  name: string;
  size?: number;
  className?: string;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.4}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={`shrink-0 ${className}`}
      aria-hidden
      focusable="false"
    >
      {P[name]}
    </svg>
  );
}

type BtnProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'quiet' | 'outline' | 'danger' | 'mint';
  size?: 'xs' | 'sm' | 'md';
  icon?: string;
  ref?: React.Ref<HTMLButtonElement>;
};
export function Button({
  variant = 'outline',
  size = 'sm',
  icon,
  className = '',
  children,
  type = 'button',
  ...rest
}: BtnProps) {
  const v = {
    primary:
      'bg-navy text-paper hover:bg-navy-deep shadow-[0_1px_0_rgba(255,255,255,.08)_inset,0_1px_2px_rgba(37,44,59,.25)]',
    quiet: 'text-ink-2 hover:bg-ink/[.05] hover:text-ink',
    outline:
      'border border-silver bg-paper text-ink hover:border-control/70 hover:bg-white',
    danger: 'border border-berry/35 text-berry bg-paper hover:bg-rose/50',
    mint: 'bg-mint text-mint-ink hover:bg-mint-2',
  }[variant];
  const s =
    size === 'xs'
      ? 'h-6 px-2 text-[11.5px] gap-1 rounded-md'
      : size === 'sm'
        ? 'h-7 px-2.5 text-[12.5px] gap-1.5 rounded-lg'
        : 'h-9 px-3.5 text-[13.5px] gap-2 rounded-[10px]';
  return (
    <button
      type={type}
      {...rest}
      className={`pi-focus inline-flex items-center justify-center font-medium whitespace-nowrap transition-colors disabled:opacity-40 disabled:pointer-events-none ${v} ${s} ${className}`}
    >
      {icon && <Icon name={icon} size={size === 'md' ? 15 : 13} />}
      {children}
    </button>
  );
}

/** square, quiet icon button used across chrome */
export function IconBtn({
  icon,
  label,
  size = 28,
  iconSize = 15,
  active,
  className = '',
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  icon: string;
  label: string;
  size?: number;
  iconSize?: number;
  active?: boolean;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={rest.title ?? label}
      {...rest}
      className={`pi-focus relative grid place-items-center rounded-lg transition-colors disabled:opacity-30 disabled:pointer-events-none ${active ? 'bg-ink/[.07] text-ink' : 'text-ink-2 hover:bg-ink/[.05] hover:text-ink'} ${className}`}
      style={{ width: size, height: size }}
    >
      <Icon name={icon} size={iconSize} />
    </button>
  );
}

export function Kbd({
  children,
  className = '',
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <kbd
      className={`font-mono text-[10px] leading-none px-[5px] py-[3px] rounded-[5px] border border-silver bg-paper text-ink-2 shadow-[0_1px_0_var(--color-silver)] ${className}`}
    >
      {children}
    </kbd>
  );
}

/** brand mark: a bound page with a vermilion seal */
export function Mark({ size = 16 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <rect x="2.25" y="2.25" width="11.5" height="11.5" rx="2.5" />
      <path d="M5.5 10.5V5.5h3a1.75 1.75 0 010 3.5h-3" />
      <circle
        cx="10.75"
        cy="10.75"
        r="1.35"
        fill="var(--color-seal)"
        stroke="none"
      />
    </svg>
  );
}

/* ───── status ───── */

export type Dot =
  | 'permission'
  | 'running'
  | 'verify'
  | 'delivered'
  | 'stopped'
  | 'idle'
  | 'denied';
const PHASE_LABEL: Record<DemoPhase, string> = {
  empty: '空白',
  running: '运行中',
  permission: '待授权',
  denied: '已拒绝',
  stopping: '停止中',
  stopped: '已停止',
  applied: '待验收',
  verifying: '验收中',
  verified: '已验收',
  delivered: '已交付',
};
export function statusOf(s: DemoSession): { dot: Dot; label: string } {
  if (s.phase === 'permission')
    return { dot: 'permission', label: PHASE_LABEL[s.phase] };
  if (s.phase === 'denied')
    return { dot: 'denied', label: PHASE_LABEL[s.phase] };
  if (s.phase === 'running' || s.phase === 'stopping')
    return {
      dot: 'running',
      label:
        s.phase === 'running' && s.totalSteps
          ? `运行中 ${String(Math.min(s.stepCursor, s.totalSteps))}/${String(s.totalSteps)}`
          : PHASE_LABEL[s.phase],
    };
  if (s.phase === 'verifying' || s.phase === 'applied')
    return { dot: 'verify', label: PHASE_LABEL[s.phase] };
  if (s.phase === 'verified' || s.phase === 'delivered')
    return {
      dot: 'delivered',
      label:
        s.phase === 'delivered' && s.deliveredVersion > 0
          ? `已交付 v${String(s.deliveredVersion)}`
          : PHASE_LABEL[s.phase],
    };
  if (s.phase === 'stopped')
    return { dot: 'stopped', label: PHASE_LABEL[s.phase] };
  return { dot: 'idle', label: PHASE_LABEL[s.phase] };
}
const DOT_CLS: Record<Dot, string> = {
  permission: 'bg-gold ring-gold/25',
  running: 'bg-navy ring-navy/15 pi-pulse',
  verify: 'bg-[#b08a5c] ring-gold/20',
  delivered: 'bg-mint-ink ring-mint-2/60',
  stopped: 'bg-control ring-silver',
  idle: 'bg-silver ring-transparent',
  denied: 'bg-berry ring-rose',
};
export function StatusDot({
  dot,
  className = '',
}: {
  dot: Dot;
  className?: string;
}) {
  return (
    <span
      aria-hidden
      className={`inline-block size-[7px] rounded-full ring-[3px] ${DOT_CLS[dot]} ${className}`}
    />
  );
}

/** two-letter project badge, tinted per workspace */
export const WS_TINT: Record<string, { bg: string; ink: string }> = {
  'ws-pioneer': { bg: '#dfe6ec', ink: '#2c3547' },
  'ws-orbital': { bg: '#e6e1d4', ink: '#5b4a2f' },
  'ws-lantern': { bg: '#e3e5e1', ink: '#3f4a45' },
  'ws-prism': { bg: '#ecdfe0', ink: '#6e3b46' },
};
export function ProjectBadge({
  code,
  wsId,
  size = 20,
}: {
  code: string;
  wsId: string;
  size?: number;
}) {
  const t = WS_TINT[wsId] ?? {
    bg: 'var(--color-muted)',
    ink: 'var(--color-ink-2)',
  };
  return (
    <span
      aria-hidden
      className="inline-grid place-items-center rounded-[6px] font-mono font-medium tracking-[-.02em] shrink-0 shadow-[inset_0_0_0_1px_rgba(44,53,71,.06)]"
      style={{
        width: size,
        height: size,
        background: t.bg,
        color: t.ink,
        fontSize: size * 0.46,
      }}
    >
      {code}
    </span>
  );
}

export function DiffStat({
  add,
  del,
  className = '',
}: {
  add: number;
  del: number;
  className?: string;
}) {
  return (
    <span
      className={`font-mono text-[11px] tabular-nums whitespace-nowrap ${className}`}
    >
      <span className="text-mint-ink">+{add}</span>{' '}
      <span className="text-berry">−{del}</span>
    </span>
  );
}

export const diffTotals = (s: DemoSession) =>
  s.diffFiles.reduce(
    (a, f) => ({ add: a.add + f.additions, del: a.del + f.deletions }),
    { add: 0, del: 0 },
  );

export const clock = (iso: string) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toISOString().slice(11, 19);
};

/** close on outside pointer and Escape — shared by small popovers */
export function useDismiss(
  open: boolean,
  refs: RefObject<HTMLElement | null>[],
  close: () => void,
) {
  const latestRef = useRef({ refs, close });
  useEffect(() => {
    latestRef.current = { refs, close };
  });
  useEffect(() => {
    if (!open) return;
    const down = (e: MouseEvent) => {
      const target = e.target instanceof Node ? e.target : null;
      if (!latestRef.current.refs.some((r) => r.current?.contains(target))) {
        latestRef.current.close();
      }
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        latestRef.current.close();
      }
    };
    window.addEventListener('mousedown', down);
    window.addEventListener('keydown', key, true);
    return () => {
      window.removeEventListener('mousedown', down);
      window.removeEventListener('keydown', key, true);
    };
  }, [open]);
}

export function Menu({
  children,
  className = '',
  label,
}: {
  children: ReactNode;
  className?: string;
  label: string;
}) {
  return (
    <div
      role="menu"
      aria-label={label}
      className={`pi-rise z-50 min-w-[180px] rounded-xl bg-paper/95 backdrop-blur-md border border-silver/80 p-1 shadow-[0_18px_40px_-16px_rgba(37,44,59,.35),0_2px_6px_-2px_rgba(37,44,59,.12)] ${className}`}
    >
      {children}
    </div>
  );
}
export function MenuItem({
  icon,
  children,
  hint,
  onClick,
  danger,
  disabled,
  checked,
}: {
  icon?: string;
  children: ReactNode;
  hint?: ReactNode;
  onClick: () => void;
  danger?: boolean;
  disabled?: boolean;
  checked?: boolean;
}) {
  return (
    <button
      type="button"
      role={checked === undefined ? 'menuitem' : 'menuitemradio'}
      aria-checked={checked}
      disabled={disabled}
      onClick={onClick}
      className={`pi-focus w-full h-8 px-2.5 rounded-lg flex items-center gap-2.5 text-left text-[12.5px] disabled:opacity-40 ${danger ? 'text-berry hover:bg-rose/50' : 'text-ink hover:bg-ink/[.05]'}`}
    >
      {icon && (
        <Icon name={icon} size={13} className={danger ? '' : 'text-ink-2'} />
      )}
      <span className="flex-1 truncate">{children}</span>
      {checked && <Icon name="check" size={12} className="text-mint-ink" />}
      {hint && <span className="text-[11px] text-ink-2">{hint}</span>}
    </button>
  );
}
