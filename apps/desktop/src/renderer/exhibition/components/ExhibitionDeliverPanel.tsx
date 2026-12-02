import type { Dispatch } from 'react';

import type { DemoAction } from '../engine/reducer';
import type { DemoCheckStatus, DemoSession } from '../engine/types';

export interface ExhibitionDeliverPanelProps {
  session: DemoSession;
  dispatch: Dispatch<DemoAction>;
}

const CHECK_STATUS_LABEL: Record<DemoCheckStatus, string> = {
  idle: '待执行',
  running: '执行中',
  pass: '通过',
  fail: '未通过',
};

interface StageMeta {
  id: string;
  label: string;
  detail: string;
}

const STAGES: StageMeta[] = [
  { id: 'applied', label: '已应用', detail: '改动已落到沙箱快照' },
  { id: 'verified', label: '验收', detail: '自动与人工核验' },
  { id: 'delivered', label: '交付', detail: '生成交付记录版本' },
];

export function ExhibitionDeliverPanel({
  session,
  dispatch,
}: ExhibitionDeliverPanelProps): React.JSX.Element {
  const autoChecks = session.checks.filter((check) => check.kind === 'auto');
  const manualChecks = session.checks.filter(
    (check) => check.kind === 'manual',
  );
  const autoAllPass =
    autoChecks.length > 0 &&
    autoChecks.every((check) => check.status === 'pass');
  const anyAutoRunning = autoChecks.some((check) => check.status === 'running');
  const allPass =
    session.checks.length > 0 &&
    session.checks.every((check) => check.status === 'pass');
  const delivered = session.phase === 'delivered';
  const applied = session.checks.length > 0 || session.diffFiles.length > 0;

  const stageState = (id: string): 'done' | 'active' | 'todo' => {
    if (id === 'applied') return applied ? 'done' : 'active';
    if (id === 'verified') {
      if (allPass) return 'done';
      return applied ? 'active' : 'todo';
    }
    if (delivered) return 'done';
    return allPass ? 'active' : 'todo';
  };

  return (
    <div className="exb-deliver">
      <ol className="exb-flow" aria-label="交付阶段">
        {STAGES.map((stage) => (
          <li
            className={`exb-flow__stage exb-flow__stage--${stageState(stage.id)}`}
            key={stage.id}
          >
            <span className="exb-flow__marker" aria-hidden="true" />
            <div className="exb-flow__body">
              <span className="exb-flow__label">{stage.label}</span>
              <span className="exb-flow__detail">{stage.detail}</span>
            </div>
          </li>
        ))}
      </ol>

      {session.checks.length === 0 ? (
        <div className="exb-module-empty">
          <strong>暂无验收项</strong>
          <p>运行并应用改动后，这里会出现自动与人工验收清单。</p>
        </div>
      ) : (
        <>
          <section className="exb-deliver__section">
            <div className="exb-deliver__section-head">
              <h4>自动验收</h4>
              <button
                type="button"
                className="exb-btn exb-btn--small"
                disabled={
                  autoChecks.length === 0 || anyAutoRunning || autoAllPass
                }
                onClick={() => {
                  dispatch({ type: 'START_AUTO_VERIFY' });
                }}
              >
                执行自动验收
              </button>
            </div>
            <ul className="exb-checks">
              {autoChecks.map((check) => (
                <li
                  className={`exb-check exb-check--${check.status}`}
                  key={check.id}
                >
                  <span className="exb-check__status">
                    {check.status === 'running' ? (
                      <span className="exb-pulse exb-pulse--small" />
                    ) : (
                      <span className="exb-check__mark" aria-hidden="true" />
                    )}
                    {CHECK_STATUS_LABEL[check.status]}
                  </span>
                  <span className="exb-check__label">{check.label}</span>
                  <span className="exb-check__detail">{check.detail}</span>
                </li>
              ))}
            </ul>
          </section>

          <section className="exb-deliver__section">
            <h4>人工确认</h4>
            <ul className="exb-checks">
              {manualChecks.map((check) => {
                const checked = check.status === 'pass';
                return (
                  <li className="exb-check exb-check--manual" key={check.id}>
                    <label className="exb-check__toggle">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => {
                          dispatch({
                            type: 'TOGGLE_MANUAL_CHECK',
                            checkId: check.id,
                          });
                        }}
                      />
                      <span className="exb-check__label">{check.label}</span>
                    </label>
                    <span className="exb-check__detail">{check.detail}</span>
                  </li>
                );
              })}
            </ul>
          </section>

          <div className="exb-deliver__footer">
            <p className="exb-deliver__note">
              {delivered
                ? `已生成 v${String(session.deliveredVersion)} 交付记录，全部验收项通过。`
                : '已应用 ≠ 已验收，需完成全部自动与人工核验后方可交付。'}
            </p>
            <button
              type="button"
              className="exb-btn exb-btn--primary"
              disabled={!allPass || delivered}
              onClick={() => {
                dispatch({ type: 'CONFIRM_DELIVER' });
              }}
            >
              {delivered
                ? `已交付 v${String(session.deliveredVersion)}`
                : `确认交付 v${String(session.deliveredVersion + 1)}`}
            </button>
          </div>
        </>
      )}
    </div>
  );
}
