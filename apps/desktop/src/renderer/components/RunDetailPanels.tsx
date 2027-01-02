import {
  useEffect,
  useState,
  useSyncExternalStore,
  type Dispatch,
} from 'react';

import {
  RUNTIME_MODE_OPTIONS,
  type OutputTab,
  type Session,
} from '../../shared/contracts/workspace';
import type {
  WireProjectEntry,
  WireReadFileResult,
} from '../client/pioneer-server-client';
import { computeContextRingUsage } from '../state/composer-commands';
import { pioneerStore } from '../state/pioneer-store';
import type { SessionWorkspaceAction } from '../state/session-workspace-reducer';
import { LocalTabs } from './LocalTabs';
import { V22Icon } from './V22Primitives';

function formatTime(iso: string): string {
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return iso;
  return new Date(ts).toTimeString().slice(0, 8);
}

export function RunContextPanel({
  session,
}: {
  session: Session;
}): React.JSX.Element {
  const detail = useSyncExternalStore(pioneerStore.subscribe, () =>
    pioneerStore.getThreadDetail(session.id),
  );
  const usage = detail.tokenUsage;
  const maxTokens = usage?.maxTokens ?? 0;
  const ring =
    usage !== null && maxTokens > 0
      ? computeContextRingUsage(usage.usedTokens, maxTokens)
      : null;

  return (
    <div className="module-content run-detail v22-panel-body">
      <header className="module-run-identity">
        <p className="eyebrow">会话 · {session.title}</p>
        <p className="metadata">
          驱动 {session.modelSelection.instanceId} · 模型{' '}
          {session.modelSelection.model}
        </p>
      </header>

      {ring !== null && usage !== null ? (
        <div className="v22-ctx-meter">
          <span className="v22-ctx-meter__label">上下文窗口</span>
          <span className="v22-ctx-meter__track" aria-hidden="true">
            <span
              className={
                'v22-ctx-meter__fill' +
                (ring.warn ? ' v22-ctx-meter__fill--warn' : '')
              }
              style={{ width: `${String(ring.percent)}%` }}
            />
          </span>
          <span className="v22-ctx-meter__pct">{String(ring.percent)}%</span>
        </div>
      ) : null}

      <section className="v22-panel-section">
        <h3 className="run-detail__heading">工作区与版本控制</h3>
        <dl className="metadata-list">
          <div>
            <dt>项目目录</dt>
            <dd className="path-text">{session.project.absolutePath || '—'}</dd>
          </div>
          <div>
            <dt>工作树</dt>
            <dd className="path-text">
              {session.worktreePath ?? '使用主工作区目录'}
            </dd>
          </div>
          <div>
            <dt>Git 状态</dt>
            <dd>
              {detail.vcsStatus?.isRepo
                ? `${detail.vcsStatus.branch ?? 'HEAD'}${detail.vcsStatus.dirty ? ' · 有未提交改动' : ' · 工作树干净'}`
                : '非 Git 仓库'}
            </dd>
          </div>
          <div>
            <dt>Token 用量</dt>
            <dd>
              {usage
                ? `输入 ${String(usage.inputTokens)} · 输出 ${String(usage.outputTokens)}`
                : '尚无模型用量回报'}
            </dd>
          </div>
        </dl>
      </section>
    </div>
  );
}

export function RunCapabilitiesPanel({
  session,
}: {
  session: Session;
}): React.JSX.Element {
  const snapshot = useSyncExternalStore(
    pioneerStore.subscribe,
    pioneerStore.getSnapshot,
  );
  const currentProvider = snapshot.providers.find(
    (provider) => provider.instanceId === session.providerInstanceId,
  );
  const modeLabel =
    RUNTIME_MODE_OPTIONS.find((item) => item.value === session.runtimeMode)
      ?.label ?? session.runtimeMode;

  return (
    <div className="module-content run-detail v22-panel-body">
      <header className="module-run-identity">
        <p className="eyebrow">能力与驱动 · {session.title}</p>
        <p className="metadata">运行模式：{modeLabel}</p>
      </header>

      <section className="v22-panel-section">
        <h3 className="run-detail__heading">
          已接入驱动{' '}
          <span className="v22-count-num">{snapshot.providers.length}</span>
        </h3>
        <ul className="capability-list v22-cap-list">
          {snapshot.providers.map((provider) => {
            const active = provider.instanceId === session.providerInstanceId;
            return (
              <li key={provider.instanceId} className="v22-cap-row">
                <span className="v22-cap-icon" aria-hidden="true">
                  <V22Icon name="bolt" size={13} />
                </span>
                <div className="v22-cap-copy">
                  <span className="v22-cap-label">
                    {provider.displayName}
                    {active ? '（当前）' : ''}
                  </span>
                  <span className="v22-cap-detail">
                    {provider.driver} · {String(provider.models.length)} 个模型
                    {provider.version ? ` · v${provider.version}` : ''}
                  </span>
                </div>
                <span
                  className="v22-cap-pill"
                  data-tone={
                    provider.status === 'ready'
                      ? 'ok'
                      : provider.status === 'warning'
                        ? 'warn'
                        : 'neutral'
                  }
                >
                  {provider.status === 'ready'
                    ? '就绪'
                    : provider.authStatus === 'unauthenticated'
                      ? '未登录'
                      : provider.installed
                        ? '待配置'
                        : '未安装'}
                </span>
              </li>
            );
          })}
        </ul>
      </section>

      {currentProvider && currentProvider.skills.length > 0 ? (
        <section className="v22-panel-section">
          <h3 className="run-detail__heading">
            已发现技能{' '}
            <span className="v22-count-num">
              {currentProvider.skills.length}
            </span>
          </h3>
          <ul className="capability-list v22-cap-list">
            {currentProvider.skills.slice(0, 12).map((skill) => (
              <li key={skill.path} className="v22-cap-row">
                <span className="v22-cap-icon" aria-hidden="true">
                  <V22Icon name="sparkle" size={13} />
                </span>
                <div className="v22-cap-copy">
                  <span className="v22-cap-label">{skill.name}</span>
                  {skill.description ? (
                    <span className="v22-cap-detail">{skill.description}</span>
                  ) : null}
                </div>
                <span
                  className="v22-cap-pill"
                  data-tone={skill.enabled ? 'ok' : 'neutral'}
                >
                  {skill.enabled ? '启用' : '停用'}
                </span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}

export function RunLogPanel({
  session,
}: {
  session: Session;
}): React.JSX.Element {
  const detail = useSyncExternalStore(pioneerStore.subscribe, () =>
    pioneerStore.getThreadDetail(session.id),
  );

  return (
    <div className="module-content run-detail v22-panel-body">
      <header className="module-run-identity">
        <p className="eyebrow">会话 · {session.title}</p>
        <p className="metadata">
          共 {String(detail.runCount)} 轮运行 ·{' '}
          {String(detail.toolItems.length)} 条工具记录
        </p>
      </header>
      {detail.toolItems.length === 0 ? (
        <div className="module-empty v22-panel-empty">
          <h3>暂无运行日志</h3>
          <p>Agent 调用读写、搜索或终端工具后，这里会按顺序记录轨迹。</p>
        </div>
      ) : (
        <div role="log" aria-live="polite" aria-label="运行事件">
          <ol className="run-log-entries v22-log-list" aria-label="运行事件">
            {detail.toolItems.map((item) => (
              <li key={item.id} className="run-event v22-log-row">
                <span className="v22-log-time">
                  {formatTime(item.createdAt)}
                </span>
                <span
                  className={`v22-log-level v22-log-level--${
                    item.status === 'failed'
                      ? 'warn'
                      : item.status === 'completed'
                        ? 'ok'
                        : 'tool'
                  }`}
                >
                  {item.status === 'failed' ? 'WARN' : 'TOOL'}
                </span>
                <span className="v22-log-body">
                  <span>{item.title}</span>
                  {item.detail ? (
                    <span className="v22-log-status"> · {item.detail}</span>
                  ) : null}
                </span>
              </li>
            ))}
          </ol>
        </div>
      )}
    </div>
  );
}

const fileTabs: { id: OutputTab; label: string }[] = [
  { id: 'files', label: '文件列表' },
  { id: 'preview', label: '文件预览' },
];

export function WorkspaceFilesPanel({
  session,
  dispatch,
}: {
  session: Session;
  dispatch: Dispatch<SessionWorkspaceAction>;
}): React.JSX.Element {
  const cwd = session.worktreePath ?? session.project.absolutePath;
  const [entries, setEntries] = useState<WireProjectEntry[]>([]);
  const [loadedCwd, setLoadedCwd] = useState<string | null>(null);
  const loadingList = cwd.length > 0 && loadedCwd !== cwd;
  const [selectedPath, setSelectedPath] = useState<string | null>(null);
  const [fileData, setFileData] = useState<WireReadFileResult | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);

  useEffect(() => {
    if (!cwd) return;
    let active = true;
    void pioneerStore.client
      .listProjectEntries(cwd)
      .then((list) => {
        if (!active) return;
        setEntries(list);
      })
      .catch(() => {
        if (active) setEntries([]);
      })
      .finally(() => {
        if (active) setLoadedCwd(cwd);
      });
    return () => {
      active = false;
    };
  }, [cwd]);

  const openFile = (relativePath: string): void => {
    setSelectedPath(relativePath);
    setFileError(null);
    dispatch({ type: 'SET_OUTPUT_TAB', id: session.id, tab: 'preview' });
    void pioneerStore.client
      .readProjectFile(cwd, relativePath)
      .then((result) => {
        setFileData(result);
      })
      .catch((error: unknown) => {
        setFileData(null);
        setFileError(error instanceof Error ? error.message : '无法读取该文件');
      });
  };

  const activeTab: OutputTab =
    session.outputTab === 'preview' && selectedPath !== null
      ? 'preview'
      : 'files';

  return (
    <div className="module-content run-detail run-outputs v22-panel-body">
      <LocalTabs
        items={fileTabs}
        value={activeTab}
        label="工作区文件视图"
        className="local-tabs"
        panelId="output-panel"
        onChange={(tab) => {
          dispatch({ type: 'SET_OUTPUT_TAB', id: session.id, tab });
        }}
      />
      <div
        role="tabpanel"
        id="output-panel"
        aria-labelledby={`output-panel-tab-${activeTab}`}
      >
        {activeTab === 'files' ? (
          loadingList ? (
            <p className="metadata">正在读取目录…</p>
          ) : entries.length === 0 ? (
            <div className="module-empty v22-panel-empty">
              <h3>目录为空</h3>
              <p>{cwd || '未关联工作区路径'}</p>
            </div>
          ) : (
            <ul className="run-material-list" aria-label="工作区文件">
              {entries.slice(0, 80).map((entry) => (
                <li key={entry.path} className="run-material">
                  <div className="run-material__head">
                    <button
                      type="button"
                      className="quiet-button"
                      disabled={entry.kind === 'directory'}
                      onClick={() => {
                        if (entry.kind === 'file') openFile(entry.path);
                      }}
                    >
                      <V22Icon
                        name={entry.kind === 'directory' ? 'folder' : 'file'}
                        size={12}
                      />{' '}
                      {entry.path}
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )
        ) : selectedPath === null ? (
          <div className="module-empty v22-panel-empty">
            <h3>尚未选择文件</h3>
            <p>在「文件列表」点击任意文本文件即可预览。</p>
          </div>
        ) : fileError !== null ? (
          <p className="form-error" role="alert">
            {fileError}
          </p>
        ) : fileData === null ? (
          <p className="metadata">正在读取 {selectedPath}…</p>
        ) : (
          <section aria-label="文件内容预览">
            <div className="run-material__head">
              <strong className="path-text">{fileData.relativePath}</strong>
              {window.pioneerDesktop ? (
                <button
                  type="button"
                  className="quiet-button"
                  onClick={() => {
                    const sep = cwd.includes('\\') ? '\\' : '/';
                    void window.pioneerDesktop?.revealPath(
                      `${cwd}${sep}${fileData.relativePath}`,
                    );
                  }}
                >
                  在文件夹中显示
                </button>
              ) : null}
            </div>
            <p className="metadata">
              {String(fileData.byteLength)} B
              {fileData.truncated ? ' · 已截断' : ''}
            </p>
            <pre className="change-review__lines">{fileData.contents}</pre>
          </section>
        )}
      </div>
    </div>
  );
}
