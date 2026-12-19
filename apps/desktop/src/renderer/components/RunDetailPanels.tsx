import { useSyncExternalStore } from 'react';

import { EGRESS_FILE_BYTES } from '../../shared/contracts/egress';
import type { RunEvent } from '../../shared/contracts/pioneer-run';
import type { Session } from '../../shared/contracts/session-workspace';
import type {
  RunContextCall,
  RunContextMaterial,
} from '../../shared/contracts/run-context';
import type { SessionRunStatus } from '../../shared/contracts/session-run-history';
import { computeContextRingUsage } from '../state/composer-commands';
import { runViews } from '../state/run-view-instance';
import {
  describe,
  visibleStatus,
  type RunDisplayEvent,
  type RunViewState,
} from '../state/run-view';
import {
  callCodeText,
  callStateText,
  eventContextCalls,
  formatRunIdentity,
  formatUtcTime,
  materialReasonText,
  materialStateText,
  runSummaryMissing,
  snapshotOutOfDate,
  toolLabel,
  visibleMaterials,
} from '../state/run-panels';
import { ProjectOverview } from './ProjectOverview';
import { V22Icon, type V22IconName } from './V22Primitives';

/**
 * P3-A workbench panels: the current run's context, capability use and event
 * log. Every panel reads the per-session run view; with no live run it falls
 * back to the bounded summary persisted with that session, so the panel still
 * names the correct Session/Run after a restart. Result arrival only updates
 * data; it never opens a panel, moves focus or scrolls the conversation.
 */

interface PanelRun {
  runId: string | null;
  revision: number | null;
  status: string | null;
  tools: readonly string[];
  materials: RunContextMaterial[];
  calls: RunContextCall[];
  /** True when the data comes from the persisted terminal summary. */
  fromSnapshot: boolean;
  contextState: RunViewState['contextState'];
  /** True when earlier events were dropped by the display cap or a gap. */
  omittedHistory: boolean;
  /** A run started in this session but left no terminal snapshot. */
  summaryMissing: boolean;
}

const SNAPSHOT_STATUS: Record<SessionRunStatus, string> = {
  completed: '已完成',
  stopped: '已停止',
  failed: '失败',
};

function panelRun(session: Session, state: RunViewState): PanelRun {
  if (state.runId !== null) {
    // When main cannot answer, do not fall back to the approved list: marking
    // materials "未读取" would be a conclusion the query did not confirm.
    const materials =
      state.contextState === 'unavailable' ? [] : visibleMaterials(state);
    return {
      runId: state.runId,
      revision: state.revision,
      status: visibleStatus(state),
      tools: state.authorization?.tools ?? [],
      materials,
      calls: state.context?.calls ?? eventContextCalls(state.events),
      fromSnapshot: false,
      contextState: state.contextState,
      omittedHistory: state.omittedHistory,
      summaryMissing: false,
    };
  }
  const snapshot = session.lastRunView;
  if (snapshot === null) {
    return {
      runId: null,
      revision: null,
      status: null,
      tools: [],
      materials: [],
      calls: [],
      fromSnapshot: false,
      contextState: 'idle',
      omittedHistory: false,
      summaryMissing: runSummaryMissing(session),
    };
  }
  return {
    runId: snapshot.identity.runId,
    revision: snapshot.identity.revision,
    status: SNAPSHOT_STATUS[snapshot.status],
    tools: snapshot.tools,
    materials: snapshot.materials,
    calls: snapshot.calls,
    fromSnapshot: true,
    contextState: 'ready',
    omittedHistory: false,
    summaryMissing: false,
  };
}

function RunIdentity({
  session,
  run,
}: {
  session: Session;
  run: PanelRun;
}): React.JSX.Element {
  return (
    <header className="module-run-identity">
      <p className="eyebrow">会话 · {session.title}</p>
      <p className="metadata">
        {run.runId === null
          ? run.summaryMissing
            ? '上次运行无摘要'
            : '尚未运行'
          : formatRunIdentity(run.runId, run.revision, run.status)}
      </p>
      {run.fromSnapshot ? <p className="metadata">上次运行摘要</p> : null}
      {run.fromSnapshot && snapshotOutOfDate(session) ? (
        <p role="alert" className="form-error">
          {`当前显示较早运行的摘要（修订 ${String(run.revision ?? '—')}），最近一次运行（修订 ${String(session.runRevision)}）未保存摘要。`}
        </p>
      ) : null}
    </header>
  );
}

function useRun(session: Session): RunViewState {
  return useSyncExternalStore(runViews.subscribe, () =>
    runViews.get(session.id),
  );
}

export function RunContextPanel({
  session,
}: {
  session: Session;
}): React.JSX.Element {
  const state = useRun(session);
  const run = panelRun(session, state);
  const totalBytes = run.materials.reduce((sum, item) => sum + item.bytes, 0);
  const usage = computeContextRingUsage(totalBytes, EGRESS_FILE_BYTES);
  return (
    <div className="module-content run-detail v22-panel-body">
      <RunIdentity session={session} run={run} />
      {run.runId !== null && run.materials.length > 0 ? (
        <div className="v22-ctx-meter">
          <span className="v22-ctx-meter__label">上下文占用</span>
          <span className="v22-ctx-meter__track" aria-hidden="true">
            <span
              className={
                'v22-ctx-meter__fill' +
                (usage.warn ? ' v22-ctx-meter__fill--warn' : '')
              }
              style={{ width: `${String(usage.percent)}%` }}
            />
          </span>
          <span className="v22-ctx-meter__pct">{String(usage.percent)}%</span>
        </div>
      ) : null}
      {run.runId === null ? (
        <div className="module-empty v22-panel-empty">
          <h3>{run.summaryMissing ? '上次运行无摘要' : '暂无上下文'}</h3>
          <p>
            {run.summaryMissing
              ? '已记录曾启动运行，但缺少终态摘要。'
              : '运行后将在此显示授权读取的文件。'}
          </p>
        </div>
      ) : run.contextState === 'unavailable' ? (
        <p role="status" className="form-error">
          {state.contextError
            ? '获取运行上下文失败，请重试。'
            : '本次运行记录已过期，无法查看上下文。'}
        </p>
      ) : run.contextState === 'loading' ? (
        <p className="metadata" role="status">
          正在加载上下文…
        </p>
      ) : null}
      {run.runId !== null &&
      run.contextState !== 'unavailable' &&
      run.materials.length === 0 ? (
        <p className="metadata">本次运行未选择文件。</p>
      ) : null}
      {run.materials.length > 0 ? (
        <section className="v22-panel-section">
          <h3 className="run-detail__heading">
            上下文文件{' '}
            <span className="v22-count-num">{run.materials.length}</span>
          </h3>
          <ul className="run-material-list" aria-label="运行上下文材料">
            {run.materials.map((material) => {
              const reason = materialReasonText(
                material.reason,
                material.state,
              );
              return (
                <li key={material.path} className="run-material">
                  <div className="run-material__head">
                    <span className="v22-material-id">
                      <V22Icon
                        name="file"
                        size={12}
                        className="v22-material-icon"
                      />
                      <span
                        className="run-material__path"
                        title={material.path}
                      >
                        {material.path}
                      </span>
                    </span>
                    <span
                      className={`run-material__state run-material__state--${material.state}`}
                    >
                      {materialStateText(material.state)}
                    </span>
                  </div>
                  <p className="metadata">
                    {material.bytes} B · SHA-256 {material.sha256.slice(0, 12)}…
                    {material.readAt
                      ? ` · ${material.state === 'scanned' ? '扫描于' : '读取于'} ${formatUtcTime(material.readAt)} UTC`
                      : ''}
                  </p>
                  {reason ? <p className="form-error">{reason}</p> : null}
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}
      <details className="run-overview v22-panel-details">
        <summary>项目信息</summary>
        <ProjectOverview project={session.project} />
      </details>
      {state.authorization !== null ? (
        <details className="run-authorization v22-panel-details">
          <summary>本次授权摘要</summary>
          <dl className="metadata-list">
            <div>
              <dt>模型</dt>
              <dd>{state.authorization.model ?? '受控运行器'}</dd>
            </div>
            <div>
              <dt>运行器</dt>
              <dd>{state.authorization.adapter}</dd>
            </div>
            <div>
              <dt>到期</dt>
              <dd>{state.authorization.expiresAt}</dd>
            </div>
            <div>
              <dt>任务摘要</dt>
              <dd className="path-text">{state.authorization.taskDigest}</dd>
            </div>
          </dl>
        </details>
      ) : null}
    </div>
  );
}

const TOOL_ROWS: readonly {
  tool: 'read_file' | 'list_directory' | 'search_in_files';
  icon: V22IconName;
  detail: string;
}[] = [
  {
    tool: 'read_file',
    icon: 'eye',
    detail: '读取授权路径下的文件',
  },
  {
    tool: 'list_directory',
    icon: 'folder',
    detail: '列出工作区目录',
  },
  {
    tool: 'search_in_files',
    icon: 'search',
    detail: '在授权文件中搜索文本',
  },
];

export function RunCapabilitiesPanel({
  session,
}: {
  session: Session;
}): React.JSX.Element {
  const state = useRun(session);
  const run = panelRun(session, state);
  const authorized = run.tools;
  const writeAuthorized = authorized.includes('edit_file');
  return (
    <div className="module-content run-detail v22-panel-body">
      <RunIdentity session={session} run={run} />
      {run.summaryMissing ? (
        <p className="metadata" role="status">
          上次运行缺少终态摘要，无法查看调用记录。
        </p>
      ) : null}
      <section className="v22-panel-section">
        <h3 className="run-detail__heading">可用能力</h3>
        <ul className="capability-list v22-cap-list">
          {TOOL_ROWS.map(({ tool, icon, detail }) => {
            const ok = run.runId !== null && authorized.includes(tool);
            return (
              <li key={tool} className="v22-cap-row">
                <span className="v22-cap-icon" aria-hidden="true">
                  <V22Icon name={icon} size={13} />
                </span>
                <div className="v22-cap-copy">
                  <span className="v22-cap-label">{toolLabel(tool)}</span>
                  <span className="v22-cap-detail">{detail}</span>
                </div>
                <span
                  className="v22-cap-pill"
                  data-tone={ok ? 'ok' : 'neutral'}
                >
                  {run.runId === null
                    ? run.summaryMissing
                      ? '无摘要'
                      : '未运行'
                    : ok
                      ? '已授权 · 只读'
                      : '未授权'}
                </span>
              </li>
            );
          })}
          <li className="v22-cap-row">
            <span className="v22-cap-icon" aria-hidden="true">
              <V22Icon name="edit" size={13} />
            </span>
            <div className="v22-cap-copy">
              <span className="v22-cap-label">写入工作区</span>
              <span className="v22-cap-detail">单文件 ≤64 KiB · 逐次确认</span>
            </div>
            <span
              className="v22-cap-pill"
              data-tone={writeAuthorized ? 'warn' : 'neutral'}
            >
              {writeAuthorized ? '已授权（单文件）' : '未授权'}
            </span>
          </li>
          <li className="v22-cap-row">
            <span className="v22-cap-icon" aria-hidden="true">
              <V22Icon name="terminal" size={13} />
            </span>
            <div className="v22-cap-copy">
              <span className="v22-cap-label">执行命令</span>
              <span className="v22-cap-detail">当前版本未开放</span>
            </div>
            <span className="v22-cap-pill" data-tone="bad">
              未开放
            </span>
          </li>
        </ul>
      </section>
      {state.authorization !== null ? (
        <p className="metadata">
          {`授权有效期至 ${state.authorization.expiresAt}`}
        </p>
      ) : null}
      <section className="v22-panel-section">
        <h3 className="run-detail__heading">
          本次调用的工具{' '}
          {run.calls.length > 0 ? (
            <span className="v22-count-num">{run.calls.length}</span>
          ) : null}
        </h3>
        {run.calls.length === 0 ? (
          <p className="metadata">
            {run.runId === null
              ? run.summaryMissing
                ? '上次运行缺少终态摘要。'
                : '尚未运行。'
              : run.omittedHistory
                ? '部分历史记录已省略。'
                : '本次未调用工具。'}
          </p>
        ) : (
          <>
            <ol className="capability-calls" aria-label="工具调用记录">
              {run.calls.map((call) => (
                <li
                  key={call.callId}
                  className={`capability-call capability-call--${call.state}`}
                >
                  <div className="capability-call__head">
                    <span className="v22-cap-call-tool">
                      {toolLabel(call.tool)}
                    </span>
                    <span
                      className={`capability-state capability-state--${call.state}`}
                    >
                      {callStateText(call.state)}
                    </span>
                  </div>
                  <p className="metadata v22-cap-call-meta">
                    {call.callId}
                    {call.target === null
                      ? call.tool === null
                        ? ''
                        : ' · 路径受限'
                      : ` · ${call.target}`}
                  </p>
                  {call.code === null ? null : (
                    <p className="capability-call__reason">
                      {callCodeText(call.code)}
                      <code className="capability-call__code">{call.code}</code>
                    </p>
                  )}
                </li>
              ))}
            </ol>
            {run.omittedHistory ? (
              <p className="metadata" role="status">
                部分较早记录已省略。
              </p>
            ) : null}
          </>
        )}
      </section>
    </div>
  );
}

function logLevelOf(
  event: RunEvent,
  display: RunDisplayEvent,
): {
  label: 'INFO' | 'TOOL' | 'OK' | 'WARN';
  tone: 'info' | 'tool' | 'ok' | 'warn';
} {
  if (display.tone === 'error') return { label: 'WARN', tone: 'warn' };
  if (display.tone === 'tool') return { label: 'TOOL', tone: 'tool' };
  if (event.body.type === 'run.completed') return { label: 'OK', tone: 'ok' };
  return { label: 'INFO', tone: 'info' };
}

export function RunLogPanel({
  session,
}: {
  session: Session;
}): React.JSX.Element {
  const state = useRun(session);
  const run = panelRun(session, state);
  const entries = state.events
    .map((event) => ({ event, display: describe(event) }))
    .filter(
      (
        item,
      ): item is {
        event: (typeof state.events)[number];
        display: NonNullable<ReturnType<typeof describe>>;
      } => item.display !== null,
    );
  const live = run.runId !== null && !run.fromSnapshot;
  return (
    <div className="module-content run-detail v22-panel-body">
      <RunIdentity session={session} run={run} />
      {state.ignoredEvents > 0 ? (
        <p role="alert" className="form-error">
          {`已忽略 ${String(state.ignoredEvents)} 条异常事件。`}
        </p>
      ) : null}
      {state.ignoredPages > 0 ? (
        <p role="alert" className="form-error">
          {`已忽略 ${String(state.ignoredPages)} 个不匹配的事件页。`}
        </p>
      ) : null}
      {state.omittedHistory ? (
        <p className="metadata" role="status">
          部分较早日志已省略。
        </p>
      ) : null}
      {live && entries.length > 0 ? (
        <div role="log" aria-live="polite" aria-label="运行事件">
          <ol className="run-log-entries v22-log-list" aria-label="运行事件">
            {entries.map(({ event, display }) => {
              const level = logLevelOf(event, display);
              return (
                <li
                  key={event.seq}
                  className={`run-event run-event--${display.tone} v22-log-row`}
                  title={`#${String(event.seq)} · ${formatUtcTime(event.at)} UTC · ${event.source}`}
                >
                  <span className="v22-log-time">
                    {formatUtcTime(event.at)}
                  </span>
                  <span
                    className={`v22-log-level v22-log-level--${level.tone}`}
                  >
                    {level.label}
                  </span>
                  <span className="v22-log-body">
                    {display.kind === 'text' ? (
                      <span>{display.text}</span>
                    ) : (
                      <span>
                        {display.kind === 'tool-requested'
                          ? `工具请求：${display.text}`
                          : display.kind === 'tool-result'
                            ? `工具结果：${display.text}`
                            : display.text}
                      </span>
                    )}
                    {event.body.type === 'tool.result' ? (
                      <span className="v22-log-status">
                        {` · ${event.body.result.status}`}
                      </span>
                    ) : null}
                  </span>
                </li>
              );
            })}
          </ol>
        </div>
      ) : run.fromSnapshot && run.calls.length > 0 ? (
        <>
          <h3 className="run-detail__heading">调用摘要</h3>
          <ol
            className="run-log-entries v22-log-list"
            aria-label="运行调用摘要"
          >
            {run.calls.map((call) => {
              const bad = call.state === 'rejected' || call.state === 'failed';
              return (
                <li
                  key={call.callId}
                  className="run-event run-event--tool v22-log-row"
                  title={`${call.callId} · ${formatUtcTime(call.at)} UTC`}
                >
                  <span className="v22-log-time">{formatUtcTime(call.at)}</span>
                  <span
                    className={`v22-log-level v22-log-level--${bad ? 'warn' : 'tool'}`}
                  >
                    {bad ? 'WARN' : 'TOOL'}
                  </span>
                  <span className="v22-log-body">
                    <span>
                      {`${toolLabel(call.tool)} · ${callStateText(call.state)}`}
                    </span>
                    {call.code === null ? null : (
                      <span className="capability-call__reason">
                        {` · ${callCodeText(call.code)} `}
                        <code className="capability-call__code">
                          {call.code}
                        </code>
                      </span>
                    )}
                  </span>
                </li>
              );
            })}
          </ol>
          <p className="metadata">重启后仅保留调用摘要。</p>
        </>
      ) : (
        <div className="module-empty v22-panel-empty">
          <h3>
            {run.runId === null
              ? run.summaryMissing
                ? '上次运行无日志'
                : '暂无运行日志'
              : run.fromSnapshot
                ? '上次运行未调用工具'
                : '等待事件…'}
          </h3>
          <p>
            {run.runId === null
              ? '启动运行后，这里会显示实时事件与工具调用。'
              : run.fromSnapshot
                ? '本次仅记录了摘要，未调用工具。'
                : '运行事件将按顺序显示在此处。'}
          </p>
        </div>
      )}
    </div>
  );
}
