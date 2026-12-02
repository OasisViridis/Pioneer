import { useMemo, useRef, useState } from 'react';

import type {
  CatalogResult,
  ProjectSummary,
} from '../../shared/contracts/catalog';
import type {
  Session,
  SessionId,
} from '../../shared/contracts/session-workspace';
import type { CatalogStatus } from '../hooks/use-catalog';
import { CatalogNotice } from './CatalogNotice';
import { ProjectPoster } from './ProjectPoster';
import {
  projectSessions,
  recentSessions,
  relativeTime,
  sessionNeedsYou,
  workspaceInitial,
} from './library-model';
import { SessionList } from './SessionList';
import { workspaceIdentity } from './workspace-identity';
import '../styles/library.css';

export interface ProjectLibraryProps {
  status: CatalogStatus;
  result: CatalogResult | null;
  stale: boolean;
  error: string | null;
  busy: boolean;
  operation: 'loading' | 'choosing' | 'rescanning' | null;
  chooseRoot: () => Promise<void>;
  rescan: () => Promise<void>;
  sessions: Session[];
  openIds: SessionId[];
  pinnedProjectIds: string[];
  readOnlyProjectIds: string[];
  onOpenSession: (id: SessionId) => void;
  onCreateSession: (project: ProjectSummary, draft?: string) => void;
  onTogglePin: (project: ProjectSummary, pinned: boolean) => void;
  onToggleReadOnly: (project: ProjectSummary, readOnly: boolean) => void;
}

const weekday = (): string =>
  new Intl.DateTimeFormat('zh-CN', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
  }).format(new Date());

export function ProjectLibrary({
  status,
  result,
  stale,
  error,
  busy,
  operation,
  chooseRoot,
  rescan,
  sessions,
  openIds,
  pinnedProjectIds,
  readOnlyProjectIds,
  onOpenSession,
  onCreateSession,
  onTogglePin,
  onToggleReadOnly,
}: ProjectLibraryProps): React.JSX.Element {
  const [query, setQuery] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [quick, setQuick] = useState('');
  const quickInput = useRef<HTMLInputElement>(null);
  const projects = useMemo(
    () =>
      [...(result?.projects ?? [])].sort(
        (left, right) =>
          Number(pinnedProjectIds.includes(right.id)) -
            Number(pinnedProjectIds.includes(left.id)) ||
          right.lastModifiedAt.localeCompare(left.lastModifiedAt) ||
          left.name.localeCompare(right.name),
      ),
    [pinnedProjectIds, result],
  );
  const normalizedQuery = query.trim().toLocaleLowerCase();
  const searchResults = normalizedQuery
    ? sessions.filter((session) =>
        `${session.title} ${session.project.name}`
          .toLocaleLowerCase()
          .includes(normalizedQuery),
      )
    : null;
  const selected =
    projects.find((project) => project.id === selectedId) ?? projects[0];
  const selectedSessions = selected
    ? projectSessions(sessions, selected.id)
    : [];
  const recent = recentSessions(sessions);
  const needsYou = sessions.flatMap((session) => {
    const reason = sessionNeedsYou(session);
    return reason ? [{ session, reason }] : [];
  });

  if (status === 'loading' && result === null)
    return <p role="status">正在读取本机工作区…</p>;

  if (result?.rootPath == null) {
    return (
      <section aria-busy={busy} className="library library-first-use">
        <h1>先选一个文件夹</h1>
        <p>
          Pioneer
          以文件夹为工作区。它会把你选择的文件夹中的即时子文件夹登记为工作区；在你确认之前不会读取任何磁盘内容。
        </p>
        <p className="library-first-use__note">
          只读文件夹也可以登记，历史会话仍然可以查看。
        </p>
        <button
          className="button button--primary"
          disabled={busy}
          onClick={() => void chooseRoot()}
          type="button"
        >
          添加工作区…
        </button>
        {busy ? (
          <p aria-live="polite" role="status">
            正在读取工作区文件夹…
          </p>
        ) : null}
        {error ? <p role="alert">{error}</p> : null}
      </section>
    );
  }

  return (
    <section
      aria-busy={busy}
      aria-labelledby="library-title"
      className="library library-home"
    >
      <header className="library-masthead">
        <div className="library-masthead__copy">
          <p className="library-eyebrow">
            {weekday()} · 本机 · {result.projects.length} 个项目
          </p>
          <h1 id="library-title">从哪个项目继续？</h1>
        </div>
        <label className="library-search">
          <span className="sr-only">搜索会话与工作区</span>
          <input
            aria-label="搜索会话与工作区"
            onChange={(event) => {
              setQuery(event.currentTarget.value);
            }}
            onKeyDown={(event) => {
              if (event.key === 'Escape' && query) {
                event.stopPropagation();
                setQuery('');
              }
            }}
            placeholder="搜索会话与项目"
            type="search"
            value={query}
          />
          {query ? (
            <button
              aria-label="清除搜索"
              className="library-search__clear"
              onClick={() => {
                setQuery('');
              }}
              type="button"
            >
              ×
            </button>
          ) : null}
        </label>
        <div className="library-actions">
          <button
            className="button"
            disabled={busy}
            onClick={() => void rescan()}
            type="button"
          >
            刷新项目
          </button>
          <button
            className="button"
            disabled={busy}
            onClick={() => void chooseRoot()}
            type="button"
          >
            更换扫描文件夹…
          </button>
        </div>
      </header>

      {busy ? (
        <p aria-live="polite" role="status">
          {operation === 'choosing'
            ? '正在切换扫描文件夹…'
            : operation === 'rescanning'
              ? '正在刷新项目…'
              : '正在读取项目…'}
        </p>
      ) : null}

      <CatalogNotice error={error} stale={stale} warnings={result.warnings} />

      {searchResults ? (
        <section aria-label="搜索结果" className="library-search-results">
          <h2 className="library-section-title">
            {searchResults.length > 0
              ? `${String(searchResults.length)} 个结果`
              : '没有结果'}
          </h2>
          {searchResults.length > 0 ? (
            <SessionList
              sessions={searchResults}
              openIds={openIds}
              onOpen={onOpenSession}
              showWorkspace
            />
          ) : (
            <div className="library-empty-search">
              <p>没有标题或项目包含「{query.trim()}」。</p>
              <p>试试更短的词，或者直接用它开始新任务。</p>
              <button
                className="button button--primary"
                onClick={() => {
                  setQuick(query);
                  setQuery('');
                  quickInput.current?.focus();
                }}
                type="button"
              >
                以它开始新任务
              </button>
            </div>
          )}
        </section>
      ) : (
        <>
          {needsYou.length > 0 ? (
            <section aria-label="进行中与待处理" className="library-pulse">
              <h2 className="library-section-title">此刻</h2>
              <div className="library-pulse__grid">
                {needsYou.map(({ session, reason }) => (
                  <button
                    aria-label={`查看会话 ${session.title}`}
                    className="library-pulse__card"
                    key={session.id}
                    onClick={() => {
                      onOpenSession(session.id);
                    }}
                    type="button"
                  >
                    <span
                      aria-hidden="true"
                      className="workspace-mark workspace-mark--small"
                      style={workspaceIdentity(session.project.coverSeed)}
                    >
                      {workspaceInitial(session.project.name)}
                    </span>
                    <span className="library-pulse__body">
                      <strong>{session.title}</strong>
                      <span>{reason}</span>
                      <span>
                        {session.project.name} ·{' '}
                        {relativeTime(session.lastActivityAt)}
                      </span>
                    </span>
                  </button>
                ))}
              </div>
            </section>
          ) : null}

          <section aria-label="项目海报墙" className="library-wall">
            <div className="library-wall__header">
              <h2 className="library-section-title">
                项目 · {result.projects.length}
              </h2>
              <span className="library-wall__hint">
                单击选中 · 双击进入最近会话
              </span>
            </div>
            {projects.length === 0 ? (
              <p className="library-empty-search">
                这个文件夹里还没有工作区。换一个扫描文件夹，或把项目文件夹放进来后刷新。
              </p>
            ) : (
              <div aria-label="项目" className="poster-grid">
                {projects.map((project) => (
                  <ProjectPoster
                    key={project.id}
                    onOpenRecent={(target) => {
                      const latest = projectSessions(sessions, target.id)[0];
                      if (latest) onOpenSession(latest.id);
                      else onCreateSession(target);
                    }}
                    onSelect={(target) => {
                      setSelectedId(target.id);
                    }}
                    onTogglePin={onTogglePin}
                    pinned={pinnedProjectIds.includes(project.id)}
                    project={project}
                    readOnly={readOnlyProjectIds.includes(project.id)}
                    selected={selected?.id === project.id}
                    sessions={projectSessions(sessions, project.id)}
                    unavailableReason={
                      stale ? '目录状态已过期，请重新扫描后打开。' : undefined
                    }
                  />
                ))}
              </div>
            )}
          </section>

          {selected ? (
            <div className="library-detail-grid">
              <section
                aria-label={`${selected.name} 的会话`}
                className="library-detail"
              >
                <header className="library-detail__header">
                  <div>
                    <h2>{selected.name}</h2>
                    <p className="path-text" title={selected.absolutePath}>
                      {selected.absolutePath}
                    </p>
                  </div>
                  <button
                    aria-pressed={readOnlyProjectIds.includes(selected.id)}
                    className="quiet-button library-detail__readonly"
                    onClick={() => {
                      onToggleReadOnly(
                        selected,
                        !readOnlyProjectIds.includes(selected.id),
                      );
                    }}
                    type="button"
                  >
                    {readOnlyProjectIds.includes(selected.id)
                      ? '只读工作区'
                      : '设为只读'}
                  </button>
                </header>

                {stale ? (
                  <div className="library-unavailable" role="alert">
                    <strong>这个文件夹暂时不可用</strong>
                    <p>目录状态已过期。已有会话仍可查看，但无法开始新任务。</p>
                    <button
                      className="button"
                      disabled={busy}
                      onClick={() => void rescan()}
                      type="button"
                    >
                      重新检测
                    </button>
                  </div>
                ) : (
                  <form
                    className="library-quick"
                    onSubmit={(event) => {
                      event.preventDefault();
                      onCreateSession(selected, quick);
                      setQuick('');
                    }}
                  >
                    <input
                      aria-label="新任务"
                      onChange={(event) => {
                        setQuick(event.currentTarget.value);
                      }}
                      placeholder={
                        readOnlyProjectIds.includes(selected.id)
                          ? `在 ${selected.name} 中提问（只读）…`
                          : `在 ${selected.name} 中开始新任务…`
                      }
                      ref={quickInput}
                      value={quick}
                    />
                    <button className="button button--primary" type="submit">
                      新建会话
                    </button>
                  </form>
                )}

                <SessionList
                  emptyCopy={
                    stale
                      ? '这个文件夹暂时不可用，历史会话仍会显示在这里。'
                      : readOnlyProjectIds.includes(selected.id)
                        ? '这个文件夹只读，Agent 可以阅读与总结，但不会写入。'
                        : '在上方写一句具体的任务，就能开始。'
                  }
                  onOpen={onOpenSession}
                  openIds={openIds}
                  sessions={selectedSessions}
                />
              </section>

              <aside aria-label="最近" className="library-recent">
                <h2 className="library-section-title">最近 · 全部项目</h2>
                <SessionList
                  emptyCopy="还没有会话。选一个项目开始。"
                  onOpen={onOpenSession}
                  openIds={openIds}
                  sessions={recent}
                  showWorkspace
                />
              </aside>
            </div>
          ) : null}
        </>
      )}
    </section>
  );
}
