import { useId } from 'react';

export type PermissionCardState =
  'Awaiting' | 'Denied' | 'Expired' | 'Approved';

export type PermissionCardAction =
  'approve' | 'deny' | 'recheck' | 'back' | 'withdraw' | 'view-scope';

interface PermissionCardCopy {
  title: string;
  message: string;
  actions: readonly PermissionCardAction[];
}

const ACTIONS: Record<
  PermissionCardAction,
  { label: string; tone: 'primary' | 'secondary' }
> = {
  approve: { label: '允许本次', tone: 'primary' },
  deny: { label: '拒绝', tone: 'secondary' },
  recheck: { label: '重新核对', tone: 'secondary' },
  back: { label: '返回对话', tone: 'secondary' },
  withdraw: { label: '撤回授权', tone: 'secondary' },
  'view-scope': { label: '查看范围', tone: 'secondary' },
};

const STATES: Record<PermissionCardState, PermissionCardCopy> = {
  Awaiting: {
    title: '允许读取该内容？',
    message: '仅本次读取有效，拒绝后可继续对话',
    actions: ['approve', 'deny'],
  },
  Denied: {
    title: '已拒绝本次读取',
    message: '未读取目标内容，可调整后重新核对',
    actions: ['recheck', 'back'],
  },
  Expired: {
    title: '授权已失效',
    message: '请重新核对对象与范围后确认',
    actions: ['recheck', 'back'],
  },
  Approved: {
    title: '已批准读取',
    message: '等待执行读取',
    actions: ['withdraw', 'view-scope'],
  },
};

export interface PermissionCardProps {
  operation: string;
  scope: string;
  recipient: string;
  expiry: string;
  state: PermissionCardState;
  onAction?: (action: PermissionCardAction) => void;
  /** Design-only annotation; runtime cards must not claim they are inert. */
  note?: string;
  /** Preview surfaces disable the controls until a real approval flow exists. */
  disabled?: boolean;
  /** Optional title override for non-read runtime requests. */
  titleOverride?: string;
  /** Optional message override for non-read runtime requests. */
  messageOverride?: string;
}

/**
 * Visual permission review card. It renders the reviewed Figma states and
 * reports an action to its caller; it never grants, records or infers a
 * permission itself.
 */
export function PermissionCard({
  operation,
  scope,
  recipient,
  expiry,
  state,
  onAction,
  note,
  disabled = false,
  titleOverride,
  messageOverride,
}: PermissionCardProps) {
  const titleId = useId();
  const copy = STATES[state];
  return (
    <section
      className="permission-card"
      data-state={state}
      aria-labelledby={titleId}
    >
      {note ? <p className="permission-card__note">{note}</p> : null}
      <header className="permission-card__header">
        <p className="permission-card__eyebrow">权限确认</p>
        <h2 id={titleId}>{titleOverride ?? copy.title}</h2>
        <p className="permission-card__message" aria-live="polite">
          {messageOverride ?? copy.message}
        </p>
      </header>
      <dl className="permission-card__details">
        <div>
          <dt>操作</dt>
          <dd>{operation}</dd>
        </div>
        <div>
          <dt>范围</dt>
          <dd>{scope}</dd>
        </div>
        <div>
          <dt>接收方</dt>
          <dd>{recipient}</dd>
        </div>
        <div>
          <dt>有效期</dt>
          <dd>{expiry}</dd>
        </div>
      </dl>
      <div className="permission-card__actions">
        {copy.actions.map((action) => (
          <button
            key={action}
            type="button"
            className={`permission-card__action permission-card__action--${ACTIONS[action].tone}`}
            disabled={disabled}
            onClick={() => onAction?.(action)}
          >
            {ACTIONS[action].label}
          </button>
        ))}
      </div>
    </section>
  );
}
