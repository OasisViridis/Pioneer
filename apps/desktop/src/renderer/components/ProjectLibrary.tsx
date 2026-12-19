import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from 'react';

import type {
  CatalogResult,
  ProjectSummary,
} from '../../shared/contracts/catalog';
import type {
  Session,
  SessionId,
} from '../../shared/contracts/session-workspace';
import type { CatalogStatus } from '../hooks/use-catalog';
import { shouldIgnoreComposerShortcut } from '../state/composer-commands';
import { matchesSearchTokens } from '../state/command-palette';
import { triageStatusOf } from '../state/triage';
import { CatalogNotice } from './CatalogNotice';
import { ProjectPoster } from './ProjectPoster';
import { SessionList } from './SessionList';
import type { RealInboxEntry } from './V22Overlays';
import { V22_COVER_TINT, V22Icon, workspaceMonogram } from './V22Primitives';
import {
  projectCoverKind,
  projectSessions,
  recentSessions,
} from './library-model';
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
  attention: readonly RealInboxEntry[];
  openIds: SessionId[];
  pinnedProjectIds: string[];
  readOnlyProjectIds: string[];
  onOpenSession: (id: SessionId) => void;
  onCreateSession: (project: ProjectSummary, draft?: string) => void;
  onTogglePin: (project: ProjectSummary, pinned: boolean) => void;
  onToggleReadOnly: (project: ProjectSummary, readOnly: boolean) => void;
}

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
  attention,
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
  const [quickLaunchDraft, setQuickLaunchDraft] = useState('');
  const [quick, setQuick] = useState('');
  const [wsMenuOpen, setWsMenuOpen] = useState(false);
  const quickLaunchInputRef = useRef<HTMLInputElement>(null);
  const wsMenuRef = useRef<HTMLDivElement>(null);
  const wsMenuTriggerRef = useRef<HTMLButtonElement>(null);
  const wsMenuItemRefs = useRef(new Map<string, HTMLButtonElement>());

  useEffect(() => {
    if (!wsMenuOpen) return;
    const items = Array.from(
      wsMenuRef.current?.querySelectorAll<HTMLButtonElement>(
        '[role="menuitemradio"]',
      ) ?? [],
    );
    const checked = items.find(
      (item) => item.getAttribute('aria-checked') === 'true',
    );
    (checked ?? items[0])?.focus();
    const onPointerDown = (event: MouseEvent) => {
      if (
        event.target instanceof Node &&
        !wsMenuRef.current?.contains(event.target)
      ) {
        setWsMenuOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        setWsMenuOpen(false);
        wsMenuTriggerRef.current?.focus();
      }
    };
    window.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown, true);
    return () => {
      window.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown, true);
    };
  }, [wsMenuOpen]);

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

  const hasQuery = query.trim().length > 0;

  const filteredProjects = useMemo(() => {
    if (!hasQuery) return projects;
    return projects.filter((project) => {
      const wsSessions = projectSessions(sessions, project.id);
      return matchesSearchTokens(query, [
        project.name,
        project.description,
        project.absolutePath,
        ...project.technologies,
        ...wsSessions.map((session) => session.title),
      ]);
    });
  }, [hasQuery, projects, query, sessions]);

  const searchResults = useMemo(() => {
    if (!hasQuery) return null;
    return sessions.filter((session) =>
      matchesSearchTokens(query, [session.title, session.project.name]),
    );
  }, [hasQuery, query, sessions]);

  const selected =
    projects.find((project) => project.id === selectedId) ?? projects[0];
  const selectedSessions = selected
    ? projectSessions(sessions, selected.id)
    : [];
  const recent = recentSessions(sessions);

  const activeTriageCount = useMemo(
    () =>
      sessions.filter((session) => triageStatusOf(session) === 'active').length,
    [sessions],
  );

  const attentionItems = attention;

  if (status === 'loading' && result === null)
    return <p role="status">正在加载工作区…</p>;

  if (result?.rootPath == null) {
    return (
      <section aria-busy={busy} className="library library-first-use">
        <h1>选择工作区文件夹</h1>
        <p>将所选文件夹下的子目录作为工作区管理。</p>
        <button
          className="button button--primary"
          disabled={busy}
          onClick={() => void chooseRoot()}
          type="button"
        >
          选择文件夹…
        </button>
        {busy ? (
          <p aria-live="polite" role="status">
            正在扫描文件夹…
          </p>
        ) : null}
        {error ? <p role="alert">{error}</p> : null}
      </section>
    );
  }

  const topAttention = attentionItems[0];
  const topTint = topAttention
    ? V22_COVER_TINT[projectCoverKind(topAttention.session.project)]
    : null;
  const selectedReadOnly = selected
    ? readOnlyProjectIds.includes(selected.id)
    : false;
  const selectedTint = selected
    ? V22_COVER_TINT[projectCoverKind(selected)]
    : null;

  return (
    <section
      aria-busy={busy}
      aria-labelledby="library-title"
      className="library library-home"
    >
      <header className="library-masthead">
        <div className="library-masthead__copy">
          <p className="library-eyebrow">
            <span className="v22-seal-dot" aria-hidden="true" />
            {result.projects.length} 个工作区 · {activeTriageCount} 个进行中
          </p>
          <h1 id="library-title">今天想推进哪一件事？</h1>
        </div>
        <div className="library-masthead__controls">
          <label className="library-search">
            <V22Icon name="search" size={14} className="library-search__icon" />
            <span className="sr-only">搜索会话与工作区</span>
            <input
              aria-label="搜索会话与工作区"
              onChange={(event) => {
                setQuery(event.currentTarget.value);
              }}
              onKeyDown={(event) => {
                if (shouldIgnoreComposerShortcut(event.nativeEvent)) return;
                if (event.key === 'Escape' && query) {
                  event.stopPropagation();
                  setQuery('');
                }
              }}
              placeholder="搜索项目与线程"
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
                <V22Icon name="x" size={10} />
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
              更换文件夹…
            </button>
          </div>
        </div>
      </header>

      {busy ? (
        <p aria-live="polite" role="status">
          {operation === 'choosing'
            ? '正在切换文件夹…'
            : operation === 'rescanning'
              ? '正在刷新项目…'
              : '正在加载项目…'}
        </p>
      ) : null}

      <CatalogNotice error={error} stale={stale} warnings={result.warnings} />

      {!hasQuery && topAttention?.reason && topTint ? (
        <button
          type="button"
          className="v22-attention-strip"
          onClick={() => {
            onOpenSession(topAttention.session.id);
          }}
        >
          <span className="v22-attention-strip__dot" aria-hidden="true" />
          <span className="v22-attention-strip__label">此刻待处理</span>
          <span
            className="v22-ws-badge v22-ws-badge--sm"
            style={
              {
                '--v22-badge-bg': topTint.bg,
                '--v22-badge-ink': topTint.ink,
              } as CSSProperties
            }
            aria-hidden="true"
          >
            {workspaceMonogram(topAttention.session.project.name)}
          </span>
          <span className="v22-attention-strip__title">
            {topAttention.session.title}
          </span>
          <span className="v22-attention-strip__reason">
            · {topAttention.reason}
          </span>
          <span className="v22-spacer" />
          {attentionItems.length > 1 ? (
            <span className="v22-attention-strip__more">
              还有 {attentionItems.length - 1} 项
            </span>
          ) : null}
          <span className="v22-attention-strip__cta">
            前往
            <V22Icon name="forward" size={12} />
          </span>
        </button>
      ) : null}

      {!hasQuery && !stale && selected && selectedTint ? (
        <section
          aria-label="在新线程中直接发起任务"
          className="v22-quick-launch"
        >
          <form
            className="v22-quick-launch__form"
            onSubmit={(event) => {
              event.preventDefault();
              const text = quickLaunchDraft.trim();
              if (!text) return;
              onCreateSession(selected, text);
              setQuickLaunchDraft('');
            }}
          >
            <div ref={wsMenuRef} className="v22-quick-launch__ws-wrap">
              <button
                ref={wsMenuTriggerRef}
                type="button"
                aria-haspopup="menu"
                aria-expanded={wsMenuOpen}
                aria-label="选择发起任务的工作区"
                className="v22-quick-launch__ws-btn"
                onClick={() => {
                  setWsMenuOpen((open) => !open);
                }}
              >
                <span
                  className="v22-ws-badge v22-ws-badge--md"
                  style={
                    {
                      '--v22-badge-bg': selectedTint.bg,
                      '--v22-badge-ink': selectedTint.ink,
                    } as CSSProperties
                  }
                  aria-hidden="true"
                >
                  {workspaceMonogram(selected.name)}
                </span>
                <span className="v22-quick-launch__ws-name">
                  {selected.name}
                </span>
                {selectedReadOnly ? (
                  <V22Icon
                    name="lock"
                    size={11}
                    className="v22-quick-launch__lock"
                  />
                ) : null}
                <V22Icon
                  name="down"
                  size={11}
                  className="v22-quick-launch__down"
                />
              </button>
              {wsMenuOpen ? (
                <div
                  role="menu"
                  aria-label="选择工作区"
                  className="v22-ws-menu"
                >
                  {projects.map((project, index) => {
                    const isReadOnly = readOnlyProjectIds.includes(project.id);
                    const isCurrent = project.id === selected.id;
                    return (
                      <button
                        ref={(node) => {
                          if (node)
                            wsMenuItemRefs.current.set(project.id, node);
                          else wsMenuItemRefs.current.delete(project.id);
                        }}
                        key={project.id}
                        type="button"
                        role="menuitemradio"
                        aria-checked={isCurrent}
                        className="v22-ws-menu__item"
                        onClick={() => {
                          setSelectedId(project.id);
                          setWsMenuOpen(false);
                          wsMenuTriggerRef.current?.focus();
                        }}
                        onKeyDown={(event) => {
                          let nextIndex: number | undefined;
                          if (event.key === 'ArrowDown') {
                            nextIndex = (index + 1) % projects.length;
                          } else if (event.key === 'ArrowUp') {
                            nextIndex =
                              (index - 1 + projects.length) % projects.length;
                          } else if (event.key === 'Home') {
                            nextIndex = 0;
                          } else if (event.key === 'End') {
                            nextIndex = projects.length - 1;
                          }
                          if (nextIndex === undefined) return;
                          event.preventDefault();
                          const target = projects[nextIndex];
                          if (target) {
                            wsMenuItemRefs.current.get(target.id)?.focus();
                          }
                        }}
                      >
                        <V22Icon
                          name={isReadOnly ? 'lock' : 'folder'}
                          size={13}
                          className="v22-ws-menu__icon"
                        />
                        <span className="v22-ws-menu__label">
                          {project.name}
                        </span>
                        {isReadOnly ? (
                          <span className="v22-ws-menu__ro">只读</span>
                        ) : null}
                        {isCurrent ? (
                          <V22Icon
                            name="check"
                            size={12}
                            className="v22-ws-menu__check"
                          />
                        ) : null}
                      </button>
                    );
                  })}
                </div>
              ) : null}
            </div>
            <span className="v22-quick-launch__sep" aria-hidden="true" />
            <input
              ref={quickLaunchInputRef}
              aria-label="发起新线程"
              className="v22-quick-launch__input"
              placeholder={
                selectedReadOnly
                  ? `在 ${selected.name} 中提问或分析（只读）…`
                  : `在 ${selected.name} 中描述任务…`
              }
              value={quickLaunchDraft}
              onChange={(event) => {
                setQuickLaunchDraft(event.currentTarget.value);
              }}
              onKeyDown={(event) => {
                if (shouldIgnoreComposerShortcut(event.nativeEvent)) {
                  if (event.key === 'Enter') event.preventDefault();
                }
              }}
            />
            <kbd className="v22-kbd v22-quick-launch__kbd">Enter</kbd>
            <button
              type="submit"
              aria-label="发送"
              className="v22-quick-launch__send"
              disabled={!quickLaunchDraft.trim()}
            >
              <V22Icon name="send" size={15} />
            </button>
          </form>
        </section>
      ) : null}

      {hasQuery && searchResults ? (
        <section aria-label="搜索结果" className="library-search-results">
          <h2 className="library-section-title">
            {searchResults.length > 0 || filteredProjects.length > 0
              ? `匹配结果 · ${String(filteredProjects.length)} 个工作区 · ${String(searchResults.length)} 个线程`
              : '没有结果'}
          </h2>
          {searchResults.length > 0 ? (
            <SessionList
              sessions={searchResults}
              openIds={openIds}
              onOpen={onOpenSession}
              showWorkspace
            />
          ) : null}
          {searchResults.length === 0 && filteredProjects.length === 0 ? (
            <div className="library-empty-search">
              <p>未找到与「{query.trim()}」相关的结果。</p>
              <button
                className="button button--primary"
                onClick={() => {
                  setQuickLaunchDraft(query);
                  setQuery('');
                  quickLaunchInputRef.current?.focus();
                }}
                type="button"
              >
                用它新建任务
              </button>
            </div>
          ) : null}
        </section>
      ) : null}

      {!hasQuery || filteredProjects.length > 0 ? (
        <section aria-label="项目海报墙" className="library-wall">
          <div className="library-wall__header">
            <h2 className="library-section-title">
              工作区 · {filteredProjects.length}
            </h2>
            <span className="library-wall__hint">双击打开最近会话</span>
          </div>
          {filteredProjects.length === 0 ? (
            <p className="library-empty-search">
              当前文件夹下没有子目录，请切换文件夹或添加项目后刷新。
            </p>
          ) : (
            <div aria-label="项目" className="poster-grid">
              {filteredProjects.map((project) => (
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
                    stale ? '目录已失效，请刷新后重试。' : undefined
                  }
                />
              ))}
            </div>
          )}
        </section>
      ) : null}

      {!hasQuery && selected ? (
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
                <strong>目录暂不可用</strong>
                <p>请刷新工作区后再开始新任务。</p>
                <button
                  className="button"
                  disabled={busy}
                  onClick={() => void rescan()}
                  type="button"
                >
                  刷新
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
                  ? '目录暂不可用，可查看历史会话。'
                  : readOnlyProjectIds.includes(selected.id)
                    ? '只读工作区，仅支持读取与分析。'
                    : '在上方输入任务即可开始。'
              }
              onOpen={onOpenSession}
              openIds={openIds}
              sessions={selectedSessions}
            />
          </section>

          <aside aria-label="最近" className="library-recent">
            <h2 className="library-section-title">最近 · 全部项目</h2>
            <SessionList
              emptyCopy="暂无历史会话。"
              onOpen={onOpenSession}
              openIds={openIds}
              sessions={recent}
              showWorkspace
            />
          </aside>
        </div>
      ) : null}
    </section>
  );
}
