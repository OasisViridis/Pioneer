import type { Dispatch } from 'react';
import { useEffect, useRef, useState } from 'react';

import type { DemoAction } from '../engine/reducer';
import type {
  DemoCheckStatus,
  DemoContextItem,
  DemoLogEntry,
  DemoPreviewData,
  DemoSession,
  DemoWorkspace,
  RightPanelSurfaceKind,
} from '../engine/types';
import { WsIcon } from './ApprovalCard';

export interface InspectorDrawerProps {
  session: DemoSession;
  workspace: DemoWorkspace;
  dispatch: Dispatch<DemoAction>;
}

const SURFACE_META: Record<
  RightPanelSurfaceKind,
  { label: string; menuLabel: string }
> = {
  diff: { label: '改动', menuLabel: '改动 Diff' },
  preview: { label: '预览', menuLabel: '产物预览' },
  deliver: { label: '验收交付', menuLabel: '验收交付' },
  context: { label: '上下文', menuLabel: '上下文管理' },
  logs: { label: '日志', menuLabel: '运行日志' },
  capabilities: { label: '能力', menuLabel: '离线能力与授权' },
};

const ALL_SURFACES: RightPanelSurfaceKind[] = [
  'diff',
  'preview',
  'deliver',
  'context',
  'logs',
  'capabilities',
];

const CONTEXT_GROUPS: { id: DemoContextItem['group']; label: string }[] = [
  { id: 'attached', label: '已加入上下文' },
  { id: 'suggested', label: '建议加入' },
  { id: 'removed', label: '已移出' },
];

const CHECK_STATUS_LABEL: Record<DemoCheckStatus, string> = {
  idle: '待执行',
  running: '执行中',
  pass: '通过',
  fail: '未通过',
};

const LEVEL_LABEL: Record<DemoLogEntry['level'], string> = {
  info: 'INFO',
  tool: 'TOOL',
  ok: 'OK',
  warn: 'WARN',
};

function baseName(path: string): string {
  const parts = path.split('/');
  return parts[parts.length - 1] ?? path;
}

function dirHint(path: string): string {
  const index = path.lastIndexOf('/');
  return index > 0 ? path.slice(0, index) : '';
}

function percentOf(value: string): number {
  const match = /([\d.]+)/.exec(value);
  if (!match) return 0;
  const parsed = Number.parseFloat(match[1] ?? '0');
  if (Number.isNaN(parsed)) return 0;
  return Math.max(0, Math.min(100, parsed));
}

function toggleLabel(item: DemoContextItem): string {
  if (item.group === 'attached') return '移出';
  if (item.group === 'removed') return '加回';
  return '加入';
}

function ChangesPanel({
  session,
  dispatch,
}: {
  session: DemoSession;
  dispatch: Dispatch<DemoAction>;
}): React.JSX.Element {
  const firstPath =
    session.activeDiffPath ?? session.diffFiles[0]?.path ?? null;
  const [prevKey, setPrevKey] = useState(
    `${session.id}:${firstPath ?? ''}:${String(session.diffFiles.length)}`,
  );
  const [expanded, setExpanded] = useState<string[]>(() =>
    firstPath ? [firstPath] : [],
  );

  const currentKey = `${session.id}:${session.activeDiffPath ?? ''}:${String(session.diffFiles.length)}`;
  if (prevKey !== currentKey) {
    setPrevKey(currentKey);
    if (session.activeDiffPath && !expanded.includes(session.activeDiffPath)) {
      setExpanded((prev) =>
        session.activeDiffPath ? [...prev, session.activeDiffPath] : prev,
      );
    } else if (expanded.length === 0 && firstPath) {
      setExpanded([firstPath]);
    }
  }

  if (session.diffFiles.length === 0) {
    return (
      <div className="tw-empty">
        <strong>暂无改动</strong>
        <p>离线沙箱尚未产生文件变更，或该工作区采用只读策略。</p>
      </div>
    );
  }

  const totalAdditions = session.diffFiles.reduce(
    (sum, file) => sum + file.additions,
    0,
  );
  const totalDeletions = session.diffFiles.reduce(
    (sum, file) => sum + file.deletions,
    0,
  );
  const allExpanded = session.diffFiles.every((file) =>
    expanded.includes(file.path),
  );

  const toggleFile = (path: string): void => {
    setExpanded((prev) =>
      prev.includes(path)
        ? prev.filter((item) => item !== path)
        : [...prev, path],
    );
    dispatch({
      type: 'SET_ACTIVE_DIFF_FILE',
      path,
      sessionId: session.id,
    });
  };

  return (
    <div>
      <div className="tw-diff-bar">
        <span className="tw-diff-bar__summary">
          {String(session.diffFiles.length)} 个文件 ·{' '}
          <span className="tw-add">+{String(totalAdditions)}</span>{' '}
          <span className="tw-del">-{String(totalDeletions)}</span>
        </span>
        <button
          type="button"
          className="tw-ghost"
          onClick={() => {
            setExpanded(
              allExpanded ? [] : session.diffFiles.map((file) => file.path),
            );
          }}
        >
          {allExpanded ? '全部折叠' : '全部展开'}
        </button>
      </div>

      <div className="tw-diff-list">
        {session.diffFiles.map((file) => {
          const isExpanded = expanded.includes(file.path);
          const dir = dirHint(file.path);
          return (
            <section className="tw-diff-file" key={file.path}>
              <button
                type="button"
                className="tw-diff-file__head"
                aria-expanded={isExpanded}
                title={file.path}
                onClick={() => {
                  toggleFile(file.path);
                }}
              >
                <WsIcon
                  name="chevron"
                  className={
                    isExpanded
                      ? 'tw-diff-file__chev is-open'
                      : 'tw-diff-file__chev'
                  }
                />
                <span className="tw-diff-file__name">
                  {baseName(file.path)}
                </span>
                {dir ? <span className="tw-diff-file__dir">{dir}</span> : null}
                <span className="tw-diff-file__stat">
                  <span className="tw-add">+{String(file.additions)}</span>
                  <span className="tw-del">-{String(file.deletions)}</span>
                </span>
              </button>

              {isExpanded ? (
                <div className="tw-diff-file__body">
                  <p className="tw-diff-file__reason">{file.reason}</p>
                  <div
                    className="tw-diff__code"
                    role="table"
                    aria-label={`${baseName(file.path)} 代码差异`}
                  >
                    {file.hunks.map((line, index) => (
                      <div
                        className={`tw-diff__line tw-diff__line--${line.type}`}
                        role="row"
                        key={`${file.path}-${String(index)}`}
                      >
                        <span className="tw-diff__ln" role="cell">
                          {line.oldLine !== undefined
                            ? String(line.oldLine)
                            : ''}
                        </span>
                        <span className="tw-diff__ln" role="cell">
                          {line.newLine !== undefined
                            ? String(line.newLine)
                            : ''}
                        </span>
                        <span className="tw-diff__sign" aria-hidden="true">
                          {line.type === 'add'
                            ? '+'
                            : line.type === 'del'
                              ? '-'
                              : ' '}
                        </span>
                        <code className="tw-diff__text" role="cell">
                          {line.text}
                        </code>
                      </div>
                    ))}
                  </div>
                </div>
              ) : null}
            </section>
          );
        })}
      </div>

      <p className="tw-footnote">
        以上改动仅在离线沙箱快照中演示，不触碰真实工作区；完成验收后生成交付记录。
      </p>
    </div>
  );
}

function PreviewPanel({
  preview,
}: {
  preview: DemoPreviewData | null;
}): React.JSX.Element {
  if (!preview) {
    return (
      <div className="tw-empty">
        <strong>暂无预览产物</strong>
        <p>运行并应用改动后，这里会展示可审阅的代码摘要或对比实验报表。</p>
      </div>
    );
  }

  if (preview.kind === 'report') {
    return (
      <div>
        <h3 className="tw-preview__title">{preview.title}</h3>
        <p className="tw-preview__sub">{preview.subtitle}</p>
        <table className="tw-table">
          <thead>
            <tr>
              <th scope="col">指标</th>
              <th scope="col">对照组</th>
              <th scope="col">实验组</th>
              <th scope="col">变化</th>
            </tr>
          </thead>
          <tbody>
            {preview.summaryRows.map((row) => (
              <tr key={row.metric}>
                <th scope="row">{row.metric}</th>
                <td>{row.baseline}</td>
                <td>{row.pioneer}</td>
                <td className="tw-table__delta">{row.delta}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="tw-bars">
          <div className="tw-legend">
            <span className="is-base">对照组</span>
            <span className="is-pioneer">实验组</span>
          </div>
          {preview.summaryRows.map((row) => (
            <div className="tw-bar-row" key={row.metric}>
              <span className="tw-bar-row__label">{row.metric}</span>
              <div className="tw-bar-row__track">
                {percentOf(row.baseline) > 0 ? (
                  <span
                    className="tw-bar tw-bar--base"
                    style={{ width: `${String(percentOf(row.baseline))}%` }}
                  />
                ) : null}
                <span
                  className="tw-bar tw-bar--pioneer"
                  style={{
                    width: `${String(
                      Math.max(0, Math.min(100, Math.round(row.ratio * 100))),
                    )}%`,
                  }}
                />
              </div>
            </div>
          ))}
        </div>
        <p className="tw-footnote">{preview.footnote}</p>
      </div>
    );
  }

  return (
    <div>
      <h3 className="tw-preview__title">{preview.title}</h3>
      <p className="tw-preview__sub">{preview.subtitle}</p>
      <div className="tw-stats">
        {preview.stats.map((stat) => (
          <div className="tw-stat" key={stat.label}>
            <span className="tw-stat__label">{stat.label}</span>
            <span className="tw-stat__value">{stat.value}</span>
          </div>
        ))}
      </div>
      <pre className="tw-code">
        <code>{preview.snippet}</code>
      </pre>
      <p className="tw-footnote">{preview.codePath}</p>
    </div>
  );
}

function DeliverPanel({
  session,
  dispatch,
}: {
  session: DemoSession;
  dispatch: Dispatch<DemoAction>;
}): React.JSX.Element {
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

  const stageState = (id: 'applied' | 'verified' | 'delivered'): string => {
    if (id === 'applied') return applied ? 'done' : 'active';
    if (id === 'verified') {
      if (allPass) return 'done';
      return applied ? 'active' : 'todo';
    }
    if (delivered) return 'done';
    return allPass ? 'active' : 'todo';
  };

  const stages: {
    id: 'applied' | 'verified' | 'delivered';
    label: string;
    detail: string;
  }[] = [
    { id: 'applied', label: '已应用', detail: '改动已落到沙箱' },
    { id: 'verified', label: '验收', detail: '自动与人工核验' },
    { id: 'delivered', label: '交付', detail: '生成交付版本' },
  ];

  return (
    <div>
      <ol className="tw-flow" aria-label="交付阶段">
        {stages.map((stage) => (
          <li
            key={stage.id}
            className={`tw-flow__stage tw-flow__stage--${stageState(stage.id)}`}
          >
            <span className="tw-flow__bar" aria-hidden="true" />
            <span className="tw-flow__label">{stage.label}</span>
            <span className="tw-flow__detail">{stage.detail}</span>
          </li>
        ))}
      </ol>

      {session.checks.length === 0 ? (
        <div className="tw-empty">
          <strong>暂无验收项</strong>
          <p>运行并应用改动后，这里会出现自动检查与人工复核清单。</p>
        </div>
      ) : (
        <>
          <section className="tw-section">
            <div className="tw-section__head">
              <h4 className="tw-section__title">自动验收</h4>
              <button
                type="button"
                className="tw-btn tw-btn--small"
                disabled={
                  autoChecks.length === 0 || anyAutoRunning || autoAllPass
                }
                onClick={() => {
                  dispatch({
                    type: 'START_AUTO_VERIFY',
                    sessionId: session.id,
                  });
                }}
              >
                执行自动验收
              </button>
            </div>
            <ul className="tw-checks">
              {autoChecks.map((check) => (
                <li
                  key={check.id}
                  className={`tw-check tw-check--${check.status}`}
                >
                  <span className="tw-check__icon" aria-hidden="true">
                    {check.status === 'pass' ? <WsIcon name="check" /> : null}
                    {check.status === 'fail' ? <WsIcon name="cross" /> : null}
                  </span>
                  <span className="tw-check__label">{check.label}</span>
                  <span className="tw-check__state">
                    {CHECK_STATUS_LABEL[check.status]}
                  </span>
                  <span className="tw-check__detail">{check.detail}</span>
                </li>
              ))}
            </ul>
          </section>

          <section className="tw-section">
            <div className="tw-section__head">
              <h4 className="tw-section__title">人工确认</h4>
            </div>
            <ul className="tw-checks">
              {manualChecks.map((check) => {
                const checked = check.status === 'pass';
                return (
                  <li key={check.id} className="tw-check">
                    <input
                      id={`check-${session.id}-${check.id}`}
                      type="checkbox"
                      checked={checked}
                      onChange={() => {
                        dispatch({
                          type: 'TOGGLE_MANUAL_CHECK',
                          checkId: check.id,
                          sessionId: session.id,
                        });
                      }}
                    />
                    <label htmlFor={`check-${session.id}-${check.id}`}>
                      {check.label}
                    </label>
                    <span className="tw-check__state">
                      {checked ? '已确认' : '待确认'}
                    </span>
                    <span className="tw-check__detail">{check.detail}</span>
                  </li>
                );
              })}
            </ul>
          </section>

          <div className="tw-deliver-foot">
            <p>
              {delivered
                ? `已生成 v${String(session.deliveredVersion)} 交付记录，全部验收项通过。`
                : '已应用不等于已验收，需完成全部自动与人工核验后方可交付。'}
            </p>
            <button
              type="button"
              className="tw-btn tw-btn--primary"
              disabled={!allPass || delivered}
              onClick={() => {
                dispatch({ type: 'CONFIRM_DELIVER', sessionId: session.id });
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

function ContextPanel({
  session,
  dispatch,
}: {
  session: DemoSession;
  dispatch: Dispatch<DemoAction>;
}): React.JSX.Element {
  const pct = Math.max(0, Math.min(100, session.contextUsagePct));
  return (
    <div>
      <section className="tw-section">
        <div className="tw-section__head">
          <h4 className="tw-section__title">上下文占用</h4>
          <span className="tw-count">{String(pct)}%</span>
        </div>
        <div className="tw-meter" aria-hidden="true">
          <span style={{ width: `${String(pct)}%` }} />
        </div>
      </section>

      {CONTEXT_GROUPS.map((group) => {
        const items = session.contextItems.filter(
          (item) => item.group === group.id,
        );
        return (
          <section className="tw-section" key={group.id}>
            <div className="tw-section__head">
              <h4 className="tw-section__title">
                {group.label}
                <span className="tw-count">{String(items.length)}</span>
              </h4>
            </div>
            {items.length === 0 ? (
              <p className="tw-footnote">暂无条目</p>
            ) : (
              <ul className="tw-rows">
                {items.map((item) => (
                  <li className="tw-row" key={item.id}>
                    <div className="tw-row__main">
                      <span className="tw-row__title is-mono" title={item.path}>
                        {item.path}
                      </span>
                      <span className="tw-row__sub">{item.summary}</span>
                    </div>
                    <span className="tw-row__aside">{item.sizeLabel}</span>
                    <button
                      type="button"
                      className="tw-ghost"
                      onClick={() => {
                        dispatch({
                          type: 'TOGGLE_CONTEXT_ITEM',
                          itemId: item.id,
                          sessionId: session.id,
                        });
                      }}
                    >
                      {toggleLabel(item)}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        );
      })}
    </div>
  );
}

function LogPanel({ session }: { session: DemoSession }): React.JSX.Element {
  return (
    <div className="tw-log" aria-label="运行日志">
      {session.logs.length === 0 ? (
        <p>暂无运行日志</p>
      ) : (
        <ol>
          {session.logs.map((entry, index) => (
            <li key={`${entry.time}-${String(index)}`}>
              <span className="tw-log__time">{entry.time}</span>
              <span className={`tw-log__lvl--${entry.level}`}>
                [{LEVEL_LABEL[entry.level]}]
              </span>
              <span className="tw-log__text">{entry.text}</span>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

function CapsPanel({
  session,
  workspace,
  dispatch,
}: {
  session: DemoSession;
  workspace: DemoWorkspace;
  dispatch: Dispatch<DemoAction>;
}): React.JSX.Element {
  const capabilities: {
    id: string;
    label: string;
    detail: string;
    state: string;
    tone: 'ok' | 'warn' | 'bad';
  }[] = [
    {
      id: 'read',
      label: '文件读取',
      detail: '工作区目录扫描与全文检索',
      state: '可用',
      tone: 'ok',
    },
    {
      id: 'write',
      label: '沙箱写入',
      detail: workspace.readOnly
        ? '只读工作区禁止一切写入'
        : '按当前权限档位授权后写入',
      state: workspace.readOnly ? '已锁定' : '需授权',
      tone: workspace.readOnly ? 'bad' : 'warn',
    },
    {
      id: 'env',
      label: '执行环境',
      detail:
        session.environment === 'worktree'
          ? '独立工作树隔离改动'
          : '本地沙箱副本',
      state: session.environment === 'worktree' ? 'Worktree' : 'Local',
      tone: 'ok',
    },
    {
      id: 'term',
      label: '受限终端',
      detail: '仅允许只读安全脚本白名单',
      state: '白名单',
      tone: 'ok',
    },
    {
      id: 'net',
      label: '网络访问',
      detail: '离线展览模式不发起外网请求',
      state: '离线禁用',
      tone: 'bad',
    },
  ];

  return (
    <div>
      <section className="tw-section">
        <div className="tw-section__head">
          <h4 className="tw-section__title">离线能力边界</h4>
        </div>
        <ul className="tw-rows">
          {capabilities.map((cap) => (
            <li className="tw-row" key={cap.id}>
              <div className="tw-row__main">
                <span className="tw-row__title">{cap.label}</span>
                <span className="tw-row__sub">{cap.detail}</span>
              </div>
              <span className={`tw-tag tw-tag--${cap.tone}`}>{cap.state}</span>
            </li>
          ))}
        </ul>
      </section>

      <section className="tw-section">
        <div className="tw-section__head">
          <h4 className="tw-section__title">
            已签发授权
            <span className="tw-count">{String(session.grants.length)}</span>
          </h4>
        </div>
        {session.grants.length === 0 ? (
          <p className="tw-footnote">暂无已签发授权；写入前会先向你确认。</p>
        ) : (
          <ul className="tw-rows">
            {session.grants.map((grant) => (
              <li className="tw-row" key={grant.id}>
                <div className="tw-row__main">
                  <span className="tw-row__title is-mono">
                    {grant.operation}
                  </span>
                  <span className="tw-row__sub" title={grant.scope}>
                    {grant.scope}
                  </span>
                </div>
                <span className="tw-row__aside">
                  {grant.mode === 'session' ? '本会话' : '本次'}
                </span>
                <button
                  type="button"
                  className="tw-ghost"
                  onClick={() => {
                    dispatch({
                      type: 'REVOKE_GRANT',
                      grantId: grant.id,
                      sessionId: session.id,
                    });
                  }}
                >
                  撤销
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

export function InspectorDrawer({
  session,
  workspace,
  dispatch,
}: InspectorDrawerProps): React.JSX.Element {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuWrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const handlePointerDown = (event: PointerEvent): void => {
      const wrap = menuWrapRef.current;
      if (
        wrap &&
        event.target instanceof Node &&
        !wrap.contains(event.target)
      ) {
        setMenuOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        setMenuOpen(false);
      }
    };
    window.addEventListener('pointerdown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [menuOpen]);

  const attachedCount = session.contextItems.filter(
    (item) => item.group === 'attached',
  ).length;
  const passCount = session.checks.filter(
    (check) => check.status === 'pass',
  ).length;

  const badgeFor = (surface: RightPanelSurfaceKind): string | null => {
    if (surface === 'diff' && session.diffFiles.length > 0) {
      return String(session.diffFiles.length);
    }
    if (surface === 'deliver' && session.checks.length > 0) {
      return `${String(passCount)}/${String(session.checks.length)}`;
    }
    if (surface === 'context' && attachedCount > 0) {
      return String(attachedCount);
    }
    if (surface === 'capabilities' && session.grants.length > 0) {
      return String(session.grants.length);
    }
    return null;
  };

  const activeSurface = session.activeRightPanelTab;

  return (
    <aside
      className={
        session.rightPanelMaximized
          ? 'tw-inspector is-maximized'
          : 'tw-inspector'
      }
      aria-label="检查器"
      style={
        session.rightPanelMaximized
          ? undefined
          : { width: `${String(session.rightPanelWidth)}px` }
      }
    >
      <header className="tw-inspector__bar">
        <div
          className="tw-dyn-tabs"
          role="tablist"
          aria-label="已打开检查器面板"
        >
          {session.rightPanelTabs.map((surface) => {
            const count = badgeFor(surface);
            const selected = activeSurface === surface;
            return (
              <div
                key={surface}
                className={selected ? 'tw-dyn-tab is-active' : 'tw-dyn-tab'}
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  className="tw-dyn-tab__btn"
                  onClick={() => {
                    dispatch({
                      type: 'SET_ACTIVE_RIGHT_SURFACE',
                      surface,
                      sessionId: session.id,
                    });
                  }}
                >
                  <span>{SURFACE_META[surface].label}</span>
                  {count !== null ? (
                    <span className="tw-seg__count">{count}</span>
                  ) : null}
                </button>
                <button
                  type="button"
                  className="tw-dyn-tab__close"
                  aria-label={`关闭${SURFACE_META[surface].label}`}
                  title={`关闭${SURFACE_META[surface].label}`}
                  onClick={() => {
                    dispatch({
                      type: 'CLOSE_RIGHT_SURFACE',
                      surface,
                      sessionId: session.id,
                    });
                  }}
                >
                  <WsIcon name="close" />
                </button>
              </div>
            );
          })}
        </div>

        <div className="tw-inspector__controls">
          <div className="tw-insp-add" ref={menuWrapRef}>
            <button
              type="button"
              className="tw-insp-btn"
              aria-label="添加面板"
              aria-expanded={menuOpen}
              aria-haspopup="menu"
              title="打开检查器面板"
              onClick={() => {
                setMenuOpen((prev) => !prev);
              }}
            >
              <WsIcon name="plus" />
            </button>

            {menuOpen ? (
              <div
                className="tw-insp-menu"
                role="menu"
                aria-label="检查器面板列表"
              >
                {ALL_SURFACES.map((surface) => {
                  const isOpen = session.rightPanelTabs.includes(surface);
                  return (
                    <button
                      key={surface}
                      type="button"
                      role="menuitem"
                      className={
                        activeSurface === surface
                          ? 'tw-insp-menu__item is-active'
                          : 'tw-insp-menu__item'
                      }
                      onClick={() => {
                        dispatch({
                          type: 'OPEN_RIGHT_SURFACE',
                          surface,
                          sessionId: session.id,
                        });
                        setMenuOpen(false);
                      }}
                    >
                      <span>{SURFACE_META[surface].menuLabel}</span>
                      {isOpen ? (
                        <span className="tw-insp-menu__tag">已打开</span>
                      ) : null}
                    </button>
                  );
                })}
              </div>
            ) : null}
          </div>

          <button
            type="button"
            className="tw-insp-btn"
            aria-label={
              session.rightPanelMaximized ? '还原检查器宽度' : '最大化检查器'
            }
            aria-pressed={session.rightPanelMaximized}
            title={
              session.rightPanelMaximized ? '还原检查器宽度' : '最大化检查器'
            }
            onClick={() => {
              dispatch({
                type: 'TOGGLE_RIGHT_PANEL_MAXIMIZE',
                sessionId: session.id,
              });
            }}
          >
            <WsIcon
              name={session.rightPanelMaximized ? 'restore' : 'maximize'}
            />
          </button>

          <button
            type="button"
            className="tw-insp-btn"
            aria-label="收起检查器"
            title="收起检查器 (Ctrl+I)"
            onClick={() => {
              dispatch({ type: 'TOGGLE_RIGHT_PANEL', sessionId: session.id });
            }}
          >
            <WsIcon name="close" />
          </button>
        </div>
      </header>

      <div className="tw-inspector__body">
        {activeSurface === 'diff' ? (
          <ChangesPanel session={session} dispatch={dispatch} />
        ) : null}
        {activeSurface === 'preview' ? (
          <PreviewPanel preview={session.preview} />
        ) : null}
        {activeSurface === 'deliver' ? (
          <DeliverPanel session={session} dispatch={dispatch} />
        ) : null}
        {activeSurface === 'context' ? (
          <ContextPanel session={session} dispatch={dispatch} />
        ) : null}
        {activeSurface === 'logs' ? <LogPanel session={session} /> : null}
        {activeSurface === 'capabilities' ? (
          <CapsPanel
            session={session}
            workspace={workspace}
            dispatch={dispatch}
          />
        ) : null}
        {activeSurface === null ? (
          <div className="tw-empty">
            <strong>未选择面板</strong>
            <p>点击右上角 + 按钮选择要查看的检查器面板。</p>
          </div>
        ) : null}
      </div>
    </aside>
  );
}
