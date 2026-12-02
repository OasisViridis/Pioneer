import type { Dispatch } from 'react';

import type { DemoAction } from '../engine/reducer';
import type {
  DemoContextItem,
  DemoLogEntry,
  DemoPreviewData,
  DemoSession,
  DemoSideModuleId,
  DemoWorkspace,
} from '../engine/types';
import { ExhibitionDeliverPanel } from './ExhibitionDeliverPanel';
import { ExhibitionDiffPanel } from './ExhibitionDiffPanel';

export interface ExhibitionModulesProps {
  session: DemoSession;
  workspace: DemoWorkspace;
  dispatch: Dispatch<DemoAction>;
}

const MODULE_NAMES: Record<DemoSideModuleId, string> = {
  changes: '改动',
  preview: '产物',
  deliver: '验收',
  log: '日志',
  caps: '能力',
  context: '上下文',
  term: '终端',
};

const CONTEXT_GROUPS: {
  id: DemoContextItem['group'];
  label: string;
}[] = [
  { id: 'attached', label: '已加入上下文' },
  { id: 'suggested', label: '建议加入' },
  { id: 'removed', label: '已移出' },
];

const LEVEL_LABEL: Record<DemoLogEntry['level'], string> = {
  info: 'INFO',
  tool: 'TOOL',
  ok: 'OK',
  warn: 'WARN',
};

interface CapabilityEntry {
  id: string;
  label: string;
  state: string;
  tone: 'ok' | 'warn' | 'bad';
}

function capabilitiesFor(readOnly: boolean): CapabilityEntry[] {
  return [
    { id: 'read', label: '读取', state: '可用（只读）', tone: 'ok' },
    {
      id: 'write',
      label: '写入',
      state: readOnly ? '不可用（只读工作区）' : '需逐次授权',
      tone: readOnly ? 'bad' : 'warn',
    },
    {
      id: 'terminal',
      label: '受限终端',
      state: '可用（白名单）',
      tone: 'ok',
    },
    { id: 'network', label: '网络', state: '不可用（离线）', tone: 'bad' },
    { id: 'git', label: 'Git', state: '可用（只读）', tone: 'ok' },
  ];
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

function PreviewView({
  preview,
}: {
  preview: DemoPreviewData | null;
}): React.JSX.Element {
  if (!preview) {
    return (
      <div className="exb-module-empty">
        <strong>暂无产物</strong>
        <p>运行并应用改动后，这里会展示可审阅的预览与对比。</p>
      </div>
    );
  }
  if (preview.kind === 'report') {
    return (
      <div className="exb-preview">
        <header className="exb-preview__head">
          <h3>{preview.title}</h3>
          <p>{preview.subtitle}</p>
        </header>
        <table className="exb-table">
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
                <td className="exb-table__delta">{row.delta}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="exb-bars">
          <div className="exb-bars__legend">
            <span className="exb-legend exb-legend--baseline">对照组</span>
            <span className="exb-legend exb-legend--pioneer">实验组</span>
          </div>
          {preview.summaryRows.map((row) => (
            <div className="exb-bar-row" key={row.metric}>
              <span className="exb-bar-row__label">{row.metric}</span>
              <div className="exb-bar-row__track">
                <span
                  className="exb-bar exb-bar--baseline"
                  style={{ width: `${String(percentOf(row.baseline))}%` }}
                />
                <span
                  className="exb-bar exb-bar--pioneer"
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
        <p className="exb-preview__footnote">{preview.footnote}</p>
      </div>
    );
  }
  return (
    <div className="exb-preview">
      <header className="exb-preview__head">
        <h3>{preview.title}</h3>
        <p>{preview.subtitle}</p>
        <code className="exb-preview__path">{preview.codePath}</code>
      </header>
      <div className="exb-stat-cards">
        {preview.stats.map((stat) => (
          <div className="exb-stat-card" key={stat.label}>
            <span className="exb-stat-card__label">{stat.label}</span>
            <span className="exb-stat-card__value">{stat.value}</span>
          </div>
        ))}
      </div>
      <pre className="exb-code">
        <code>{preview.snippet}</code>
      </pre>
    </div>
  );
}

export function ExhibitionModules({
  session,
  workspace,
  dispatch,
}: ExhibitionModulesProps): React.JSX.Element {
  const active = session.activeSideModule ?? session.sideModules[0] ?? null;

  const renderContext = (): React.JSX.Element => (
    <div className="exb-context">
      <div className="exb-context__usage">
        <div className="exb-context__usage-head">
          <span>上下文占用</span>
          <span>{String(session.contextUsagePct)}%</span>
        </div>
        <div className="exb-meter">
          <span
            className="exb-meter__fill"
            style={{
              width: `${String(
                Math.max(0, Math.min(100, session.contextUsagePct)),
              )}%`,
            }}
          />
        </div>
      </div>
      {CONTEXT_GROUPS.map((group) => {
        const items = session.contextItems.filter(
          (item) => item.group === group.id,
        );
        return (
          <section className="exb-context__group" key={group.id}>
            <h4>
              {group.label}
              <span className="exb-count">{String(items.length)}</span>
            </h4>
            {items.length === 0 ? (
              <p className="exb-context__empty">暂无条目</p>
            ) : (
              <ul className="exb-context__list">
                {items.map((item) => (
                  <li className="exb-context__item" key={item.id}>
                    <div className="exb-context__item-main">
                      <span className="exb-context__path" title={item.path}>
                        {item.path}
                      </span>
                      <span className="exb-context__summary">
                        {item.summary}
                      </span>
                    </div>
                    <span className="exb-context__size">{item.sizeLabel}</span>
                    <button
                      type="button"
                      className="exb-link"
                      onClick={() => {
                        dispatch({
                          type: 'TOGGLE_CONTEXT_ITEM',
                          itemId: item.id,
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

  const renderCaps = (): React.JSX.Element => (
    <div className="exb-caps">
      <section className="exb-caps__section">
        <h4>离线能力</h4>
        <ul className="exb-caps__list">
          {capabilitiesFor(workspace.readOnly).map((capability) => (
            <li className="exb-caps__item" key={capability.id}>
              <span className="exb-caps__label">{capability.label}</span>
              <span
                className={`exb-caps__state exb-caps__state--${capability.tone}`}
              >
                {capability.state}
              </span>
            </li>
          ))}
        </ul>
      </section>
      <section className="exb-caps__section">
        <h4>
          已签发授权
          <span className="exb-count">{String(session.grants.length)}</span>
        </h4>
        {session.grants.length === 0 ? (
          <p className="exb-context__empty">暂无授权；写入前会先向你确认。</p>
        ) : (
          <ul className="exb-caps__grants">
            {session.grants.map((grant) => (
              <li className="exb-grant" key={grant.id}>
                <div className="exb-grant__main">
                  <span className="exb-grant__operation">
                    {grant.operation}
                  </span>
                  <span className="exb-grant__scope" title={grant.scope}>
                    {grant.scope}
                  </span>
                  <span className="exb-grant__mode">
                    {grant.mode === 'session' ? '本会话' : '本次'}
                  </span>
                </div>
                <button
                  type="button"
                  className="exb-link"
                  onClick={() => {
                    dispatch({ type: 'REVOKE_GRANT', grantId: grant.id });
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

  const renderLog = (): React.JSX.Element => (
    <div className="exb-log" aria-label="运行日志">
      {session.logs.length === 0 ? (
        <p className="exb-log__empty">暂无日志</p>
      ) : (
        <ol className="exb-log__list">
          {session.logs.map((entry, index) => (
            <li
              className="exb-log__line"
              key={`${entry.time}-${String(index)}`}
            >
              <span className="exb-log__time">{entry.time}</span>
              <span className={`exb-log__level exb-log__level--${entry.level}`}>
                [{LEVEL_LABEL[entry.level]}]
              </span>
              <span className="exb-log__text">{entry.text}</span>
            </li>
          ))}
        </ol>
      )}
    </div>
  );

  const renderBody = (): React.JSX.Element => {
    switch (active) {
      case 'changes':
        return <ExhibitionDiffPanel session={session} dispatch={dispatch} />;
      case 'preview':
        return <PreviewView preview={session.preview} />;
      case 'deliver':
        return <ExhibitionDeliverPanel session={session} dispatch={dispatch} />;
      case 'log':
        return renderLog();
      case 'caps':
        return renderCaps();
      case 'context':
        return renderContext();
      case 'term':
        return (
          <div className="exb-module-empty">
            <strong>终端在对话下方</strong>
            <p>受限终端以抽屉形式展开，可在对话主轴底部操作。</p>
          </div>
        );
      default:
        return (
          <div className="exb-module-empty">
            <strong>未选择模块</strong>
            <p>从顶部标签选择一个模块查看内容。</p>
          </div>
        );
    }
  };

  return (
    <div className="exb-modules-panel">
      <div className="exb-modules-tabs" role="tablist" aria-label="工作区模块">
        {session.sideModules.map((module) => (
          <div className="exb-modules-tabwrap" key={module}>
            <button
              type="button"
              role="tab"
              aria-selected={active === module}
              className={
                active === module
                  ? 'exb-modules-tab is-active'
                  : 'exb-modules-tab'
              }
              onClick={() => {
                dispatch({ type: 'SET_ACTIVE_SIDE_MODULE', module });
              }}
            >
              {MODULE_NAMES[module]}
            </button>
            <button
              type="button"
              className="exb-modules-close"
              aria-label={`关闭${MODULE_NAMES[module]}`}
              onClick={() => {
                dispatch({ type: 'CLOSE_MODULE', module });
              }}
            >
              ×
            </button>
          </div>
        ))}
      </div>
      <div className="exb-modules-body">{renderBody()}</div>
    </div>
  );
}
