/**
 * Pioneer exhibition icon set.
 *
 * One drawing grid (16 × 16), one stroke weight (1.5px, non-scaling), one
 * colour source (`currentColor`). State such as hover, selected or disabled is
 * expressed through CSS `color` / `opacity` on the parent, never with a second
 * drawing. Filled variants are reserved for the active state (`filled`).
 */

export type IconName =
  | 'sidebar'
  | 'external'
  | 'diff'
  | 'terminal'
  | 'preview'
  | 'deliver'
  | 'context'
  | 'log'
  | 'capability'
  | 'inbox'
  | 'bell'
  | 'search'
  | 'settings'
  | 'lock'
  | 'branch'
  | 'worktree'
  | 'local'
  | 'plus'
  | 'close'
  | 'pin'
  | 'chevron-right'
  | 'chevron-down'
  | 'posters'
  | 'command'
  | 'compose'
  | 'replay'
  | 'reset'
  | 'clock'
  | 'speed'
  | 'folder'
  | 'arrow-up'
  | 'arrow-left'
  | 'arrow-right'
  | 'stop'
  | 'check'
  | 'layers'
  | 'more'
  | 'inspector';

export interface IconProps {
  name: IconName;
  /** Rendered edge length in px. Stroke stays 1.5px at every size. */
  size?: number;
  /** Accessible label. Without it the icon is decorative (`aria-hidden`). */
  title?: string;
  /** Active-state variant: closes and fills the main shape where defined. */
  filled?: boolean;
  className?: string;
}

function drawing(name: IconName, filled: boolean): React.JSX.Element {
  const fill = filled ? 'currentColor' : 'none';
  switch (name) {
    case 'sidebar':
      return (
        <>
          <rect height="11" rx="2.25" width="12" x="2" y="2.5" />
          <path d="M6.25 2.5v11" />
          {filled ? (
            <path
              d="M2 4.75a2.25 2.25 0 0 1 2.25-2.25h2v11h-2A2.25 2.25 0 0 1 2 11.25z"
              fill="currentColor"
            />
          ) : null}
        </>
      );
    case 'external':
      return (
        <>
          <path d="M9.5 2.5h4v4" />
          <path d="M7.5 8.5l6-6" />
          <path d="M13 9.25v3a1.5 1.5 0 0 1-1.5 1.5h-7.75a1.5 1.5 0 0 1-1.5-1.5V4.5A1.5 1.5 0 0 1 3.75 3h3" />
        </>
      );
    case 'diff':
      return (
        <>
          <path d="M5 2.5v5M2.5 5h5" />
          <path d="M8.5 11.5h5" />
          <path d="M12.5 3.25l-9 9.5" opacity="0.55" />
        </>
      );
    case 'terminal':
      return (
        <>
          <rect
            fill={fill}
            fillOpacity={filled ? 0.16 : 0}
            height="11"
            rx="2.25"
            width="12"
            x="2"
            y="2.5"
          />
          <path d="M4.75 6.25L6.75 8l-2 1.75M8.5 10h2.75" />
        </>
      );
    case 'preview':
      return (
        <>
          <path d="M1.75 8s2.25-4.25 6.25-4.25S14.25 8 14.25 8 12 12.25 8 12.25 1.75 8 1.75 8z" />
          <circle cx="8" cy="8" fill={fill} r="1.9" />
        </>
      );
    case 'deliver':
      return (
        <>
          <path
            d="M8 1.75l5.25 2.5v3.5c0 3.25-2.25 5.5-5.25 6.5-3-1-5.25-3.25-5.25-6.5v-3.5z"
            fill={fill}
            fillOpacity={filled ? 0.16 : 0}
          />
          <path d="M5.75 8l1.5 1.5 3-3" />
        </>
      );
    case 'context':
      return (
        <>
          <path d="M3.25 2.75h6l3.5 3.5v7H3.25z" />
          <path d="M9 2.75v3.75h3.75M5.5 9h5M5.5 11h3" />
        </>
      );
    case 'log':
      return (
        <path d="M2.75 4h1M6.25 4h7M2.75 8h1M6.25 8h7M2.75 12h1M6.25 12h4.5" />
      );
    case 'capability':
      return (
        <>
          <rect
            fill={fill}
            height="4.5"
            rx="1.25"
            width="4.5"
            x="2.25"
            y="2.25"
          />
          <rect height="4.5" rx="1.25" width="4.5" x="9.25" y="2.25" />
          <rect height="4.5" rx="1.25" width="4.5" x="2.25" y="9.25" />
          <path d="M11.5 9.25v4.5M9.25 11.5h4.5" />
        </>
      );
    case 'inbox':
      return (
        <>
          <path d="M2 9.25l1.75-5.5h8.5L14 9.25v3a1.25 1.25 0 0 1-1.25 1.25h-9.5A1.25 1.25 0 0 1 2 12.25z" />
          <path d="M2 9.25h3.25l.75 1.5h4l.75-1.5H14" />
        </>
      );
    case 'bell':
      return (
        <>
          <path
            d="M4.25 6.75a3.75 3.75 0 1 1 7.5 0c0 3 1.25 4.25 1.25 4.25H3s1.25-1.25 1.25-4.25"
            fill={fill}
            fillOpacity={filled ? 0.16 : 0}
          />
          <path d="M6.5 13a1.5 1.5 0 0 0 3 0" />
        </>
      );
    case 'search':
      return (
        <>
          <circle cx="7" cy="7" r="4.25" />
          <path d="M10.25 10.25l3.25 3.25" />
        </>
      );
    case 'settings':
      return (
        <>
          <path d="M2.5 4.5h6.75M12.25 4.5h1.25M2.5 11.5h1.25M6.75 11.5h6.75" />
          <circle cx="10.75" cy="4.5" fill={fill} r="1.5" />
          <circle cx="5.25" cy="11.5" fill={fill} r="1.5" />
        </>
      );
    case 'lock':
      return (
        <>
          <rect fill={fill} height="6.5" rx="1.5" width="9" x="3.5" y="7" />
          <path d="M5.5 7V5a2.5 2.5 0 0 1 5 0v2" />
        </>
      );
    case 'branch':
      return (
        <>
          <circle cx="4.5" cy="3.75" r="1.5" />
          <circle cx="4.5" cy="12.25" r="1.5" />
          <circle cx="11.5" cy="5.25" r="1.5" />
          <path d="M4.5 5.25v5.5M11.5 6.75c0 2.5-2 3.25-7 4" />
        </>
      );
    case 'worktree':
      return (
        <>
          <path d="M2.25 4.25a1.5 1.5 0 0 1 1.5-1.5h2.5l1.5 1.5h4.5a1.5 1.5 0 0 1 1.5 1.5v6a1.5 1.5 0 0 1-1.5 1.5h-8.5a1.5 1.5 0 0 1-1.5-1.5z" />
          <path d="M6.5 8.75h3M8 7.25v3" />
        </>
      );
    case 'local':
      return (
        <>
          <rect height="7.5" rx="1.5" width="11" x="2.5" y="2.75" />
          <path d="M6 13.25h4M8 10.25v3" />
        </>
      );
    case 'plus':
      return <path d="M8 3v10M3 8h10" />;
    case 'close':
      return <path d="M4 4l8 8M12 4l-8 8" />;
    case 'pin':
      return (
        <>
          <path
            d="M6 2.5h4l-.5 3.75 2.25 2.25v1H4.25v-1L6.5 6.25z"
            fill={fill}
          />
          <path d="M8 9.5v4" />
        </>
      );
    case 'chevron-right':
      return <path d="M6.25 4l3.75 4-3.75 4" />;
    case 'chevron-down':
      return <path d="M4 6.25l4 3.75 4-3.75" />;
    case 'posters':
      return (
        <>
          <rect
            fill={fill}
            height="5.5"
            rx="1.25"
            width="4.5"
            x="2.25"
            y="2.25"
          />
          <rect height="5.5" rx="1.25" width="4.5" x="9.25" y="2.25" />
          <rect height="3.5" rx="1.25" width="4.5" x="2.25" y="10.25" />
          <rect height="3.5" rx="1.25" width="4.5" x="9.25" y="10.25" />
        </>
      );
    case 'command':
      return (
        <path d="M6 6V4.5A1.75 1.75 0 1 0 4.25 6.25H6zm0 0h4m-4 0v4m4-4V4.5a1.75 1.75 0 1 1 1.75 1.75H10zm0 0v4m0 0h1.75A1.75 1.75 0 1 1 10 11.75zm0 0H6m0 0v1.75A1.75 1.75 0 1 1 4.25 10H6z" />
      );
    case 'compose':
      return (
        <>
          <path d="M13.25 8.75v3.5a1.5 1.5 0 0 1-1.5 1.5h-8a1.5 1.5 0 0 1-1.5-1.5v-8a1.5 1.5 0 0 1 1.5-1.5h3.5" />
          <path d="M11.75 2.25l2 2-5.5 5.5H6.25v-2z" fill={fill} />
        </>
      );
    case 'replay':
      return (
        <>
          <path d="M2.75 8a5.25 5.25 0 1 0 1.6-3.77" />
          <path d="M2.75 2.75v2.75H5.5" />
          <path d="M7 6v4l3-2z" fill={fill} />
        </>
      );
    case 'reset':
      return (
        <>
          <path d="M13.25 8a5.25 5.25 0 1 1-1.6-3.77" />
          <path d="M13.25 2.75v2.75H10.5" />
        </>
      );
    case 'clock':
      return (
        <>
          <circle cx="8" cy="8" r="5.75" />
          <path d="M8 4.75V8l2.25 1.5" />
        </>
      );
    case 'speed':
      return (
        <>
          <path d="M2.5 11.5a5.5 5.5 0 1 1 11 0" />
          <path d="M8 11.5l2.75-3.5" />
        </>
      );
    case 'folder':
      return (
        <path
          d="M2.25 4.25a1.5 1.5 0 0 1 1.5-1.5h2.5l1.5 1.5h4.5a1.5 1.5 0 0 1 1.5 1.5v6a1.5 1.5 0 0 1-1.5 1.5h-8.5a1.5 1.5 0 0 1-1.5-1.5z"
          fill={fill}
        />
      );
    case 'arrow-up':
      return <path d="M8 13V3.5M4 7.25L8 3.25l4 4" />;
    case 'arrow-left':
      return <path d="M13 8H3.5M7.25 4L3.25 8l4 4" />;
    case 'arrow-right':
      return <path d="M3 8h9.5M8.75 4L12.75 8l-4 4" />;
    case 'stop':
      return (
        <rect
          fill="currentColor"
          height="7"
          rx="1.25"
          width="7"
          x="4.5"
          y="4.5"
        />
      );
    case 'check':
      return <path d="M3.25 8.25l3 3 6.5-6.5" />;
    case 'layers':
      return (
        <>
          <path
            d="M2.5 5.25L8 2.5l5.5 2.75L8 8z"
            fill={fill}
            fillOpacity={filled ? 0.16 : 0}
          />
          <path d="M2.5 8.25L8 11l5.5-2.75M2.5 11L8 13.75 13.5 11" />
        </>
      );
    case 'more':
      return (
        <>
          <circle cx="3.5" cy="8" fill="currentColor" r=".6" />
          <circle cx="8" cy="8" fill="currentColor" r=".6" />
          <circle cx="12.5" cy="8" fill="currentColor" r=".6" />
        </>
      );
    case 'inspector':
      return (
        <>
          <rect height="11" rx="2.25" width="12" x="2" y="2.5" />
          <path d="M9.75 2.5v11" />
          {filled ? (
            <path
              d="M9.75 2.5h2A2.25 2.25 0 0 1 14 4.75v6.5a2.25 2.25 0 0 1-2.25 2.25h-2z"
              fill="currentColor"
            />
          ) : null}
        </>
      );
  }
}

export function Icon({
  name,
  size = 16,
  title,
  filled = false,
  className,
}: IconProps): React.JSX.Element {
  const labelled = title !== undefined && title.length > 0;
  return (
    <svg
      aria-hidden={labelled ? undefined : true}
      aria-label={labelled ? title : undefined}
      className={className === undefined ? 'pi-icon' : `pi-icon ${className}`}
      fill="none"
      focusable="false"
      height={size}
      role={labelled ? 'img' : undefined}
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth="1.5"
      viewBox="0 0 16 16"
      width={size}
    >
      {drawing(name, filled)}
    </svg>
  );
}

/** Every icon name, in display order; used by the palette and contract checks. */
export const ICON_NAMES: readonly IconName[] = [
  'sidebar',
  'external',
  'diff',
  'terminal',
  'preview',
  'deliver',
  'context',
  'log',
  'capability',
  'inbox',
  'bell',
  'search',
  'settings',
  'lock',
  'branch',
  'worktree',
  'local',
  'plus',
  'close',
  'pin',
  'chevron-right',
  'chevron-down',
  'posters',
  'command',
  'compose',
  'replay',
  'reset',
  'clock',
  'speed',
  'folder',
  'arrow-up',
  'arrow-left',
  'arrow-right',
  'stop',
  'check',
  'layers',
  'more',
  'inspector',
];
