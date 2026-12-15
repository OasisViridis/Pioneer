import type { ReactNode } from 'react';
import type { ProjectCoverKind } from './library-model';

const ICONS: Record<string, ReactNode> = {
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
  forward: <path d="M3 8h9.5M8.5 4l4 4-4 4" />,
  compose: (
    <>
      <path d="M13.5 8.5v4a1 1 0 01-1 1h-9a1 1 0 01-1-1v-9a1 1 0 011-1h4" />
      <path d="M11 2.5l2.5 2.5L8 10.5H5.5V8z" />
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
  gear: (
    <>
      <circle cx="8" cy="8" r="2" />
      <path d="M8 1.8v1.6M8 12.6v1.6M1.8 8h1.6M12.6 8h1.6M3.6 3.6l1.1 1.1M11.3 11.3l1.1 1.1M3.6 12.4l1.1-1.1M11.3 4.7l1.1-1.1" />
    </>
  ),
  folder: (
    <path d="M2.5 4.5A1 1 0 013.5 3.5H6l1.5 1.5h5a1 1 0 011 1v6a1 1 0 01-1 1h-9a1 1 0 01-1-1z" />
  ),
  chevron: <path d="M6 4l4 4-4 4" />,
  down: <path d="M4 6l4 4 4-4" />,
  pin: <path d="M6 2.5h4l-.5 4 2 2H4.5l2-2zM8 8.5V14" />,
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
  edit: <path d="M3 13l1-3.5 6.5-6.5 2.5 2.5L6.5 12z M9.5 4l2.5 2.5" />,
  clock: (
    <>
      <circle cx="8" cy="8" r="5.5" />
      <path d="M8 5v3.2l2 1.3" />
    </>
  ),
  shield: <path d="M8 2l5 2v4c0 3-2.2 5-5 6-2.8-1-5-3-5-6V4z" />,
  eye: (
    <>
      <path d="M1.5 8S4 3.5 8 3.5 14.5 8 14.5 8 12 12.5 8 12.5 1.5 8 1.5 8z" />
      <circle cx="8" cy="8" r="2" />
    </>
  ),
  file: (
    <>
      <path d="M4 2.5h5l3 3v8H4z" />
      <path d="M9 2.5v3h3" />
    </>
  ),
  diff: (
    <>
      <path d="M5 2.5v7M2.5 6h5M8.5 13h5" />
      <circle cx="11" cy="5" r="2" />
    </>
  ),
  logs: <path d="M3 4h10M3 8h10M3 12h6" />,
  layers: (
    <>
      <path d="M8 2.5l5.5 3L8 8.5 2.5 5.5z" />
      <path d="M2.5 8.5L8 11.5l5.5-3" />
    </>
  ),
  bolt: <path d="M9 2L4 9h4l-1 5 5-7H8z" />,
  copy: (
    <>
      <rect x="5.5" y="5.5" width="8" height="8" rx="1.5" />
      <path d="M10.5 5.5V3.5a1 1 0 00-1-1h-6a1 1 0 00-1 1v6a1 1 0 001 1h2" />
    </>
  ),
  info: (
    <>
      <circle cx="8" cy="8" r="5.5" />
      <path d="M8 7.2v3.5" />
      <circle cx="8" cy="5.2" r=".6" fill="currentColor" />
    </>
  ),
  alert: (
    <>
      <path d="M8 2.5l6 10.5H2z" />
      <path d="M8 7v2.5" />
      <circle cx="8" cy="11.2" r=".6" fill="currentColor" />
    </>
  ),
  replay: <path d="M3 8a5 5 0 109-3M12 2.5V5H9.5" />,
  sparkle: (
    <path d="M8 2.5l1.3 4.2 4.2 1.3-4.2 1.3L8 13.5l-1.3-4.2L2.5 8l4.2-1.3z" />
  ),
  slash: <path d="M10.5 2.5l-5 11" />,
  at: (
    <>
      <circle cx="8" cy="8" r="2.2" />
      <path d="M10.2 8v1.3a1.5 1.5 0 003 0V8a5.2 5.2 0 10-2.5 4.4" />
    </>
  ),
  panel: (
    <>
      <rect x="2" y="2.75" width="12" height="10.5" rx="2" />
      <path d="M10 2.75v10.5" />
    </>
  ),
  bell: <path d="M4 11V7.5a4 4 0 018 0V11l1 1.5H3zM6.5 13.5a1.6 1.6 0 003 0" />,
  command: (
    <path d="M5.5 5.5h5v5h-5zM5.5 5.5V4a1.5 1.5 0 10-1.5 1.5zM10.5 5.5V4A1.5 1.5 0 1112 5.5zM5.5 10.5V12A1.5 1.5 0 114 10.5zM10.5 10.5V12a1.5 1.5 0 101.5-1.5z" />
  ),
  maximize: <path d="M9.5 2.5h4v4M6.5 13.5h-4v-4M13.5 2.5L9 7M2.5 13.5L7 9" />,
  minimize: <path d="M13 3L9.5 6.5M9.5 3v3.5H13M3 13l3.5-3.5M6.5 13V9.5H3" />,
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
  globe: (
    <>
      <circle cx="8" cy="8" r="5.5" />
      <path d="M2.7 8h10.6M8 2.5c1.8 1.8 1.8 9.2 0 11M8 2.5c-1.8 1.8-1.8 9.2 0 11" />
    </>
  ),
  terminal: (
    <>
      <rect x="2" y="3" width="12" height="10" rx="1.75" />
      <path d="M4.75 6.5l2 1.5-2 1.5M8.25 10h3" />
    </>
  ),
};

export type V22IconName = keyof typeof ICONS;

/** Minimal 16x16 line icon matching the Pioneer V22 stroke kit. */
export function V22Icon({
  name,
  size = 16,
  className = '',
}: {
  name: V22IconName;
  size?: number;
  className?: string;
}): React.JSX.Element {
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
      className={className ? `v22-icon ${className}` : 'v22-icon'}
      aria-hidden="true"
      focusable="false"
    >
      {ICONS[name]}
    </svg>
  );
}

/** V22 bound-page brand mark with lilac-gray seal dot (#B4A6BF). */
export function V22Mark({ size = 16 }: { size?: number }): React.JSX.Element {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.5}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <rect x="2.25" y="2.25" width="11.5" height="11.5" rx="2.5" />
      <path d="M5.5 10.5V5.5h3a1.75 1.75 0 010 3.5h-3" />
      <circle
        cx="10.75"
        cy="10.75"
        r="1.35"
        fill="var(--pioneer-seal)"
        stroke="none"
      />
    </svg>
  );
}

/** Production cover token pairs from tokens.css per content kind. */
export const V22_COVER_TINT: Record<
  ProjectCoverKind,
  { bg: string; ink: string }
> = {
  code: { bg: 'var(--hazel-cover-blue)', ink: 'var(--hazel-cover-blue-ink)' },
  doc: { bg: 'var(--hazel-cover-gold)', ink: 'var(--hazel-cover-gold-ink)' },
  map: { bg: 'var(--hazel-cover-mint)', ink: 'var(--hazel-cover-mint-ink)' },
  image: { bg: 'var(--hazel-cover-rose)', ink: 'var(--hazel-cover-rose-ink)' },
};

/** Non-interactive fine-line cover engraving per workspace content kind. */
export function V22CoverPlate({
  kind,
}: {
  kind: ProjectCoverKind;
}): React.JSX.Element {
  const common = {
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 0.8,
    vectorEffect: 'non-scaling-stroke' as const,
  };
  return (
    <svg
      viewBox="0 0 160 110"
      className="v22-cover__plate"
      preserveAspectRatio="xMidYMid meet"
      aria-hidden="true"
      focusable="false"
    >
      {kind === 'code' ? (
        <g {...common}>
          {[0, 1, 2, 3, 4, 5].map((index) => (
            <path
              key={index}
              d={`M${String(18 + index * 4)} ${String(18 + index * 12)}h${String([60, 92, 44, 78, 30, 66][index] ?? 48)}`}
              strokeOpacity={index === 2 ? 1 : 0.55}
            />
          ))}
          <path d="M120 30l-10 25 10 25M136 30l10 25-10 25" strokeWidth={1.1} />
          <circle cx="128" cy="55" r="34" strokeOpacity={0.35} />
        </g>
      ) : null}
      {kind === 'doc' ? (
        <g {...common}>
          <ellipse
            cx="80"
            cy="56"
            rx="64"
            ry="20"
            strokeOpacity={0.5}
            transform="rotate(-12 80 56)"
          />
          <ellipse
            cx="80"
            cy="56"
            rx="44"
            ry="34"
            strokeOpacity={0.4}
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
            fillOpacity={0.7}
          />
        </g>
      ) : null}
      {kind === 'map' ? (
        <g {...common}>
          {[0, 1, 2, 3, 4].map((index) => (
            <path
              key={index}
              d={`M10 ${String(86 - index * 13)} C 50 ${String(70 - index * 14)}, 90 ${String(100 - index * 15)}, 150 ${String(76 - index * 12)}`}
              strokeOpacity={0.3 + index * 0.12}
            />
          ))}
          <path d="M80 18v20M72 38h16l-3 22h-10z" strokeWidth={1} />
          <path d="M75 46h10" />
        </g>
      ) : null}
      {kind === 'image' ? (
        <g {...common}>
          <path d="M80 14L126 94H34z" strokeWidth={1} />
          <path
            d="M80 14L80 94M80 14L57 54M80 14L103 54M34 94L103 54M126 94L57 54"
            strokeOpacity={0.4}
          />
          <path d="M126 70h28M126 76h22M126 82h16" strokeOpacity={0.6} />
        </g>
      ) : null}
    </svg>
  );
}

/** Two-letter uppercase monogram for V22 book-cover seals and workspace badges. */
export function workspaceMonogram(name: string): string {
  const parts = name
    .trim()
    .split(/[-_\s.]+/)
    .map((part) => Array.from(part.replace(/[^\p{L}\p{N}]/gu, '')))
    .filter((chars) => chars.length > 0);
  if (parts.length >= 2) {
    const first = parts[0]?.[0] ?? '';
    const second = parts[1]?.[0] ?? '';
    return `${first}${second}`.toUpperCase();
  }
  const chars = Array.from(name.trim().replace(/[^\p{L}\p{N}]/gu, ''));
  if (chars.length >= 2)
    return `${chars[0] ?? ''}${chars[1] ?? ''}`.toUpperCase();
  return (chars[0] ?? '?').toUpperCase();
}
