import type { Dispatch } from 'react';
import { useEffect } from 'react';

import type { DemoAction } from '../engine/reducer';
import type { DemoPermissionBlock } from '../engine/types';

export interface ExhibitionPermissionCardProps {
  block: DemoPermissionBlock;
  dispatch: Dispatch<DemoAction>;
  keyboardActive: boolean;
}

const DECISION_LABEL: Record<
  Exclude<DemoPermissionBlock['status'], 'open'>,
  string
> = {
  'approved-once': '已允许本次',
  'approved-session': '本会话已允许',
  denied: '已拒绝，保留讨论',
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

export function ExhibitionPermissionCard({
  block,
  dispatch,
  keyboardActive,
}: ExhibitionPermissionCardProps): React.JSX.Element {
  useEffect(() => {
    if (!keyboardActive || block.status !== 'open') return;
    const handleKeyDown = (event: KeyboardEvent): void => {
      if (event.defaultPrevented) return;
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      if (isEditingField(document.activeElement)) return;
      const key = event.key.toLowerCase();
      if (key === 'y') {
        event.preventDefault();
        dispatch({
          type: 'DECIDE_PERMISSION',
          permissionId: block.permissionId,
          decision: 'once',
        });
      } else if (key === 's') {
        event.preventDefault();
        dispatch({
          type: 'DECIDE_PERMISSION',
          permissionId: block.permissionId,
          decision: 'session',
        });
      } else if (key === 'n') {
        event.preventDefault();
        dispatch({
          type: 'DECIDE_PERMISSION',
          permissionId: block.permissionId,
          decision: 'deny',
        });
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [block.permissionId, block.status, dispatch, keyboardActive]);

  if (block.status === 'open') {
    return (
      <div className="exb-permission" aria-label="就地授权">
        <div className="exb-permission__head">
          <p className="exb-permission__eyebrow">就地授权 · 需要你的确认</p>
          <h2 className="exb-permission__title">
            <span className="exb-permission__op">{block.operation}</span>
            <span className="exb-permission__target">{block.target}</span>
          </h2>
        </div>
        <dl className="exb-permission__details">
          <div>
            <dt>操作</dt>
            <dd>{block.operation}</dd>
          </div>
          <div>
            <dt>目标</dt>
            <dd>{block.target}</dd>
          </div>
          <div>
            <dt>安全范围</dt>
            <dd>{block.scope}</dd>
          </div>
          <div>
            <dt>有效期</dt>
            <dd>{block.expiry}</dd>
          </div>
          <div>
            <dt>原因</dt>
            <dd>{block.reason}</dd>
          </div>
        </dl>
        <div className="exb-permission__actions">
          <button
            type="button"
            className="exb-btn exb-btn--primary"
            onClick={() => {
              dispatch({
                type: 'DECIDE_PERMISSION',
                permissionId: block.permissionId,
                decision: 'once',
              });
            }}
          >
            允许本次 <kbd>Y</kbd>
          </button>
          <button
            type="button"
            className="exb-btn"
            onClick={() => {
              dispatch({
                type: 'DECIDE_PERMISSION',
                permissionId: block.permissionId,
                decision: 'session',
              });
            }}
          >
            本会话允许 <kbd>S</kbd>
          </button>
          <button
            type="button"
            className="exb-btn exb-btn--quiet"
            onClick={() => {
              dispatch({
                type: 'DECIDE_PERMISSION',
                permissionId: block.permissionId,
                decision: 'deny',
              });
            }}
          >
            拒绝并保留讨论 <kbd>N</kbd>
          </button>
        </div>
        <p className="exb-permission__note">
          拒绝不会丢失当前讨论与已读取结果；授权仅覆盖上述范围与有效期。
        </p>
      </div>
    );
  }

  return (
    <div
      className={`exb-permission-brief exb-permission-brief--${block.status}`}
    >
      <span className="exb-permission-brief__dot" aria-hidden="true" />
      <span className="exb-permission-brief__label">
        {block.decidedLabel ?? DECISION_LABEL[block.status]}
      </span>
      <span className="exb-permission-brief__op">{block.operation}</span>
      <span className="exb-permission-brief__target" title={block.target}>
        {block.target}
      </span>
      {block.status === 'denied' ? (
        <button
          type="button"
          className="exb-link"
          onClick={() => {
            dispatch({
              type: 'DECIDE_PERMISSION',
              permissionId: block.permissionId,
              decision: 'recheck',
            });
          }}
        >
          重新核对范围
        </button>
      ) : null}
    </div>
  );
}
