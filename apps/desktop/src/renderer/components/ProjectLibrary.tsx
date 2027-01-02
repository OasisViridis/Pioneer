import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from 'react';

import type {
  ProjectSummary,
  Session,
  SessionId,
} from '../../shared/contracts/workspace';
import { shouldIgnoreComposerShortcut } from '../state/composer-commands';
import { matchesSearchTokens } from '../state/command-palette';
import { triageStatusOf } from '../state/triage';
import { Modal } from './Modal';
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
  projects: readonly ProjectSummary[];
  busy: boolean;
  error: string | null;
  onAddProject: () => Promise<void>;
  onAddProjectPath: (workspaceRoot: string, title?: string) => Promise<void>;
  onRefresh: () => Promise<void>;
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
  projects: rawProjects,
  busy,
  error,
  onAddProject,
  onAddProjectPath,
  onRefresh,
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
  const [wsMenuOpen, setWsMenuOpen] = useState(false);
  const [pathModalOpen, setPathModalOpen] = useState(false);
  const [manualPath, setManualPath] = useState('');
  const [manualTitle, setManualTitle] = useState('');
  const [manualError, setManualError] = useState<string | null>(null);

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
    const onPointerDown = (event: MouseEvent): void => {
      if (
        event.target instanceof Node &&
        !wsMenuRef.current?.contains(event.target)
      ) {
        setWsMenuOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent): void => {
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
      [...rawProjects].sort(
        (left, right) =>
          Number(pinnedProjectIds.includes(right.id)) -
            Number(pinnedProjectIds.includes(left.id)) ||
          right.lastModifiedAt.localeCompare(left.lastModifiedAt) ||
          left.name.localeCompare(right.name),
      ),
    [pinnedProjectIds, rawProjects],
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

  const handleAddWorkspaceClick = (): void => {
    if (window.pioneerDesktop) {
      void onAddProject();
    } else {
      setManualError(null);
      setPathModalOpen(true);
    }
  };

  const submitManualProject = async (): Promise<void> => {
    const trimmed = manualPath.trim();
    if (!trimmed) {
      setManualError('请输入服务端主机上的绝对目录路径。');
      return;
    }
    setManualError(null);
    try {
      await onAddProjectPath(trimmed, manualTitle.trim() || undefined);
      setManualPath('');
      setManualTitle('');
      setPathModalOpen(false);
    } catch (err: unknown) {
      setManualError(err instanceof Error ? err.message : '添加工作区失败');
    }
  };

  if (projects.length === 0 && !busy) {
    return (
      <section aria-busy={busy} className="library library-first-use">
        <h1>添加你的第一个工作区</h1>
        <p>
          选择本机任意项目目录，即可创建多驱动智能体线程并复用真实终端与 Git
          Diff。
        </p>
        <div className="library-actions">
          <button
            className="button button--primary"
            disabled={busy}
            onClick={handleAddWorkspaceClick}
            type="button"
          >
            添加工作区…
          </button>
          <button
            className="button"
            disabled={busy}
            onClick={() => void onRefresh()}
            type="button"
          >
            刷新
          </button>
        </div>
        {error ? <p role="alert">{error}</p> : null}
        {pathModalOpen ? (
          <Modal
            title="添加工作区路径"
            onClose={() => {
              setPathModalOpen(false);
            }}
          >
            <form
              onSubmit={(event) => {
                event.preventDefault();
                void submitManualProject();
              }}
            >
              <label className="search-field">
                <span>目录路径（服务端主机绝对路径）</span>
                <input
                  type="text"
                  value={manualPath}
                  placeholder="例如 D:\Project\MyRepo 或 /home/user/repo"
                  onChange={(event) => {
                    setManualPath(event.currentTarget.value);
                  }}
                />
              </label>
              <label className="search-field">
                <span>显示名称（可选）</span>
                <input
                  type="text"
                  value={manualTitle}
                  placeholder="留空自动使用目录名"
                  onChange={(event) => {
                    setManualTitle(event.currentTarget.value);
                  }}
                />
              </label>
              {manualError ? (
                <p role="alert" className="form-error">
                  {manualError}
                </p>
              ) : null}
              <div className="modal-actions">
                <button type="submit" className="button button--primary">
                  添加
                </button>
                <button
                  type="button"
                  className="button"
                  onClick={() => {
                    setPathModalOpen(false);
                  }}
                >
                  取消
                </button>
              </div>
            </form>
          </Modal>
        ) : null}
      </section>
    );
  }

  const topAttention = attention[0];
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
            {projects.length} 个工作区 · {activeTriageCount} 个进行中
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
              onClick={() => void onRefresh()}
              type="button"
            >
              刷新项目
            </button>
            <button
              className="button button--primary"
              disabled={busy}
              onClick={handleAddWorkspaceClick}
              type="button"
            >
              添加工作区…
            </button>
          </div>
        </div>
      </header>

      {error ? (
        <p role="alert" className="v22-banner v22-banner--bad">
          {error}
        </p>
      ) : null}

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
          {attention.length > 1 ? (
            <span className="v22-attention-strip__more">
              还有 {attention.length - 1} 项
            </span>
          ) : null}
          <span className="v22-attention-strip__cta">
            前往
            <V22Icon name="forward" size={12} />
          </span>
        </button>
      ) : null}

      {!hasQuery && selected && selectedTint ? (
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
          <div aria-label="项目" className="poster-grid">
            {filteredProjects.map((project) => {
              const wsSessions = projectSessions(sessions, project.id);
              const runningCount = wsSessions.filter(
                (item) =>
                  item.serverStatus === 'running' ||
                  item.serverStatus === 'starting' ||
                  item.serverStatus === 'queued',
              ).length;
              return (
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
                  runningCount={runningCount}
                  selected={selected?.id === project.id}
                  sessions={wsSessions}
                />
              );
            })}
          </div>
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
              <div className="library-detail__actions">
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
                <button
                  className="button library-detail__new"
                  onClick={() => {
                    onCreateSession(selected);
                  }}
                  type="button"
                >
                  新建会话
                </button>
              </div>
            </header>

            <SessionList
              emptyCopy={
                readOnlyProjectIds.includes(selected.id)
                  ? '只读工作区，仅支持读取与分析。'
                  : '在上方快速发起输入任务，或点击「新建会话」开始。'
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

      {pathModalOpen ? (
        <Modal
          title="添加工作区路径"
          onClose={() => {
            setPathModalOpen(false);
          }}
        >
          <form
            onSubmit={(event) => {
              event.preventDefault();
              void submitManualProject();
            }}
          >
            <label className="search-field">
              <span>目录路径（服务端主机绝对路径）</span>
              <input
                type="text"
                value={manualPath}
                placeholder="例如 D:\Project\MyRepo"
                onChange={(event) => {
                  setManualPath(event.currentTarget.value);
                }}
              />
            </label>
            <label className="search-field">
              <span>显示名称（可选）</span>
              <input
                type="text"
                value={manualTitle}
                placeholder="留空自动使用目录名"
                onChange={(event) => {
                  setManualTitle(event.currentTarget.value);
                }}
              />
            </label>
            {manualError ? (
              <p role="alert" className="form-error">
                {manualError}
              </p>
            ) : null}
            <div className="modal-actions">
              <button type="submit" className="button button--primary">
                添加
              </button>
              <button
                type="button"
                className="button"
                onClick={() => {
                  setPathModalOpen(false);
                }}
              >
                取消
              </button>
            </div>
          </form>
        </Modal>
      ) : null}
    </section>
  );
}
