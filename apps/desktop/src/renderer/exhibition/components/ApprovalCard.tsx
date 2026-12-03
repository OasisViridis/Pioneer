import type { Dispatch } from 'react';
import { useEffect } from 'react';

import type { DemoAction } from '../engine/reducer';
import type { DemoPermissionBlock } from '../engine/types';

/* ------------------------------------------------------------------ */
/* Thread workspace icon set: 1.5px stroke, currentColor, no emoji.    */
/* ------------------------------------------------------------------ */

export type WsIconName =
  | 'diff'
  | 'terminal'
  | 'inspector'
  | 'close'
  | 'branch'
  | 'worktree'
  | 'lock'
  | 'copy'
  | 'fork'
  | 'chevron'
  | 'file'
  | 'check'
  | 'cross'
  | 'shield'
  | 'send'
  | 'stop'
  | 'replay'
  | 'model'
  | 'laptop'
  | 'arrowDown'
  | 'newWindow'
  | 'plus'
  | 'maximize'
  | 'restore'
  | 'clock'
  | 'archive';

const ICON_PATHS: Record<WsIconName, React.JSX.Element> = {
  diff: (
    <>
      <path d="M5 3v5M2.5 5.5h5" />
      <path d="M8.5 11.5h5" />
    </>
  ),
  terminal: (
    <>
      <rect x="2" y="3" width="12" height="10" rx="2" />
      <path d="M4.75 6.25L6.75 8l-2 1.75M8.5 10h2.75" />
    </>
  ),
  inspector: (
    <>
      <rect x="2.5" y="3" width="11" height="10" rx="2" />
      <path d="M9.5 3v10" />
    </>
  ),
  close: <path d="M4.5 4.5l7 7M11.5 4.5l-7 7" />,
  branch: (
    <>
      <circle cx="4.5" cy="4" r="1.5" />
      <circle cx="4.5" cy="12" r="1.5" />
      <circle cx="11.5" cy="5.5" r="1.5" />
      <path d="M4.5 5.5v5M11.5 7c0 2.5-2 3-7 3.5" />
    </>
  ),
  worktree: (
    <>
      <path d="M2.5 5a1.5 1.5 0 011.5-1.5h2.5L8 5h4a1.5 1.5 0 011.5 1.5v4.5A1.5 1.5 0 0112 12.5H4A1.5 1.5 0 012.5 11z" />
      <path d="M8 7.5v3M6.5 9h3" />
    </>
  ),
  lock: (
    <>
      <rect x="3.5" y="7" width="9" height="6.5" rx="1.5" />
      <path d="M5.5 7V5a2.5 2.5 0 015 0v2" />
    </>
  ),
  copy: (
    <>
      <rect x="5.5" y="5.5" width="8" height="8" rx="1.5" />
      <path d="M10.5 5.5V4A1.5 1.5 0 009 2.5H4A1.5 1.5 0 002.5 4v5A1.5 1.5 0 004 10.5h1.5" />
    </>
  ),
  fork: (
    <>
      <circle cx="4" cy="3.5" r="1.5" />
      <circle cx="12" cy="3.5" r="1.5" />
      <circle cx="8" cy="12.5" r="1.5" />
      <path d="M4 5v1.5A1.5 1.5 0 005.5 8h5A1.5 1.5 0 0012 6.5V5M8 8v3" />
    </>
  ),
  chevron: <path d="M6 4l4 4-4 4" />,
  file: (
    <>
      <path d="M9 2.5H5A1.5 1.5 0 003.5 4v8A1.5 1.5 0 005 13.5h6a1.5 1.5 0 001.5-1.5V6z" />
      <path d="M9 2.5V6h3.5" />
    </>
  ),
  check: <path d="M3.5 8.5l3 3 6-7" />,
  cross: <path d="M4.5 4.5l7 7M11.5 4.5l-7 7" />,
  shield: (
    <>
      <path d="M8 2l5 2v4c0 3-2.2 5-5 6-2.8-1-5-3-5-6V4z" />
      <path d="M6 8l1.5 1.5L10.5 6.5" />
    </>
  ),
  send: <path d="M8 13V3.5M4 7.5l4-4 4 4" />,
  stop: <rect x="4.5" y="4.5" width="7" height="7" rx="1.25" />,
  replay: (
    <>
      <path d="M3 8a5 5 0 105-5c-1.6 0-3 .7-4 1.8" />
      <path d="M3.5 2.5v2.75h2.75" />
    </>
  ),
  model: (
    <>
      <path d="M8 2.5l1.4 3.1 3.1 1.4-3.1 1.4L8 11.5 6.6 8.4 3.5 7l3.1-1.4z" />
      <path d="M12.5 11v3M11 12.5h3" />
    </>
  ),
  laptop: (
    <>
      <rect x="3.5" y="3.5" width="9" height="6.5" rx="1" />
      <path d="M2 12.5h12" />
    </>
  ),
  arrowDown: <path d="M8 3v9.5M4 8.5l4 4 4-4" />,
  newWindow: (
    <>
      <path d="M9.5 2.5h4v4M13.5 2.5l-6 6" />
      <path d="M7 3.5H4A1.5 1.5 0 002.5 5v7A1.5 1.5 0 004 13.5h7A1.5 1.5 0 0012.5 12V9" />
    </>
  ),
  plus: <path d="M8 3.5v9M3.5 8h9" />,
  maximize: (
    <>
      <path d="M9.5 2.5h4v4M13.5 2.5l-4 4" />
      <path d="M6.5 13.5h-4v-4M2.5 13.5l4-4" />
    </>
  ),
  restore: (
    <>
      <path d="M10 2.5V6h3.5M10 6l3.5-3.5" />
      <path d="M6 13.5V10H2.5M6 10l-3.5 3.5" />
    </>
  ),
  clock: (
    <>
      <circle cx="8" cy="8" r="5.5" />
      <path d="M8 5v3l2 1.25" />
    </>
  ),
  archive: (
    <>
      <circle cx="8" cy="8" r="5.5" />
      <path d="M5.75 8.25l1.5 1.5 3-3.5" />
    </>
  ),
};

export function WsIcon({
  name,
  className,
}: {
  name: WsIconName;
  className?: string;
}): React.JSX.Element {
  return (
    <svg
      className={className ? `tw-icon ${className}` : 'tw-icon'}
      viewBox="0 0 16 16"
      aria-hidden="true"
      focusable="false"
    >
      {ICON_PATHS[name]}
    </svg>
  );
}

/* ------------------------------------------------------------------ */
/* In-place approval card                                              */
/* ------------------------------------------------------------------ */

export interface ApprovalCardProps {
  block: DemoPermissionBlock;
  dispatch: Dispatch<DemoAction>;
  /** Y / S / N shortcuts listen when this thread is waiting for approval. */
  keyboardActive: boolean;
  sessionId?: string;
}

const DECISION_LABEL: Record<
  Exclude<DemoPermissionBlock['status'], 'open'>,
  string
> = {
  'approved-once': '已允许本次',
  'approved-session': '本会话已允许',
  denied: '已拒绝，讨论保留',
};

function isEditingField(element: Element | null): boolean {
  if (!element) return false;
  if (
    element.tagName === 'INPUT' ||
    element.tagName === 'TEXTAREA' ||
    element.tagName === 'SELECT'
  ) {
    return true;
  }
  return element instanceof HTMLElement && element.isContentEditable;
}

export function ApprovalCard({
  block,
  dispatch,
  keyboardActive,
  sessionId,
}: ApprovalCardProps): React.JSX.Element {
  useEffect(() => {
    if (!keyboardActive || block.status !== 'open') return;
    const handleKeyDown = (event: KeyboardEvent): void => {
      if (event.defaultPrevented) return;
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      if (isEditingField(document.activeElement)) return;
      if (document.querySelector('[role="dialog"]') !== null) return;
      const key = event.key.toLowerCase();
      const decision =
        key === 'y'
          ? 'once'
          : key === 's'
            ? 'session'
            : key === 'n'
              ? 'deny'
              : null;
      if (decision === null) return;
      event.preventDefault();
      dispatch({
        type: 'DECIDE_PERMISSION',
        permissionId: block.permissionId,
        decision,
        sessionId,
      });
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [block.permissionId, block.status, dispatch, keyboardActive, sessionId]);

  const decide = (decision: 'once' | 'session' | 'deny'): void => {
    dispatch({
      type: 'DECIDE_PERMISSION',
      permissionId: block.permissionId,
      decision,
      sessionId,
    });
  };

  if (block.status === 'open') {
    return (
      <section className="tw-approval" aria-label="就地授权">
        <h3 className="tw-approval__head">
          <WsIcon name="shield" />
          需要你允许：{block.operation}
        </h3>
        <p className="tw-approval__reason">{block.reason}</p>
        <dl className="tw-approval__grid">
          <dt>操作</dt>
          <dd>{block.operation}</dd>
          <dt>目标文件</dt>
          <dd className="is-mono">{block.target}</dd>
          <dt>安全范围</dt>
          <dd>{block.scope}</dd>
          <dt>有效期</dt>
          <dd>{block.expiry}</dd>
        </dl>
        <div className="tw-approval__actions">
          <button
            type="button"
            className="tw-btn tw-btn--primary"
            onClick={() => {
              decide('once');
            }}
          >
            允许本次 <kbd>Y</kbd>
          </button>
          <button
            type="button"
            className="tw-btn"
            onClick={() => {
              decide('session');
            }}
          >
            本会话允许 <kbd>S</kbd>
          </button>
          <button
            type="button"
            className="tw-btn tw-btn--quiet"
            onClick={() => {
              decide('deny');
            }}
          >
            拒绝 <kbd>N</kbd>
          </button>
        </div>
      </section>
    );
  }

  return (
    <div className={`tw-audit tw-audit--${block.status}`} role="status">
      <WsIcon name={block.status === 'denied' ? 'cross' : 'check'} />
      <span className="tw-audit__label">
        {block.decidedLabel ?? DECISION_LABEL[block.status]}
      </span>
      <span>{block.operation}</span>
      <span className="tw-audit__target" title={block.target}>
        {block.target}
      </span>
      {block.status === 'denied' ? (
        <button
          type="button"
          className="tw-ghost"
          onClick={() => {
            dispatch({
              type: 'DECIDE_PERMISSION',
              permissionId: block.permissionId,
              decision: 'recheck',
              sessionId,
            });
          }}
        >
          重新核对范围
        </button>
      ) : null}
    </div>
  );
}
