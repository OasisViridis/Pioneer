import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
  type Dispatch,
} from 'react';

import {
  RUNTIME_MODE_OPTIONS,
  type PanelId,
  type RuntimeMode,
  type Session,
  type SessionId,
} from '../../shared/contracts/workspace';
import type { WireProjectEntry } from '../client/pioneer-server-client';
import {
  applyMentionSelection,
  computeContextRingUsage,
  filterMentionCandidates,
  parseMentionTrigger,
  parseSlashTrigger,
  shouldIgnoreComposerShortcut,
  type SlashCommand,
} from '../state/composer-commands';
import type { InspectorSurface } from '../state/inspector-state';
import { pioneerStore } from '../state/pioneer-store';
import type { SessionWorkspaceAction } from '../state/session-workspace-reducer';
import { HazelCompanion } from './HazelCompanion';
import { projectCoverKind } from './library-model';
import { PermissionCard } from './PermissionCard';
import {
  V22_COVER_TINT,
  V22Icon,
  V22Mark,
  workspaceMonogram,
} from './V22Primitives';

const SURFACE_TO_PANEL: Record<InspectorSurface, PanelId> = {
  diff: 'diff',
  preview: 'outputs',
  context: 'context',
  logs: 'runlog',
  capabilities: 'capabilities',
};

const SLASH_ICONS: Record<string, Parameters<typeof V22Icon>[0]['name']> = {
  '/改动': 'diff',
  '/预览': 'eye',
  '/文件': 'eye',
  '/日志': 'logs',
  '/上下文': 'layers',
  '/能力': 'bolt',
  '/终端': 'terminal',
  '/完全访问': 'bolt',
  '/自动审查': 'shield',
  '/逐次询问': 'shield',
  '/分叉': 'fork',
};

function isEditableElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return (
    tag === 'INPUT' ||
    tag === 'TEXTAREA' ||
    tag === 'SELECT' ||
    target.isContentEditable
  );
}

function runtimeRequestCopy(kind: string): {
  titleOverride?: string;
  messageOverride?: string;
} {
  switch (kind) {
    case 'command':
      return {
        titleOverride: '允许执行该命令？',
        messageOverride: '仅本次命令执行有效，拒绝后可继续对话',
      };
    case 'file-change':
      return {
        titleOverride: '允许修改该文件？',
        messageOverride: '仅本次文件修改有效，拒绝后可继续对话',
      };
    case 'permission':
      return {
        titleOverride: '允许此次操作？',
        messageOverride: '仅本次请求有效，拒绝后可继续对话',
      };
    case 'mcp-elicitation':
      return {
        titleOverride: '允许调用外部工具？',
        messageOverride: '仅本次工具调用有效，拒绝后可继续对话',
      };
    case 'user_input':
      return {
        titleOverride: '等待你的确认',
        messageOverride: '请确认下方信息后继续对话',
      };
    default:
      return {};
  }
}

export function Conversation({
  session,
  dispatch,
  workspaceReadOnly,
  sendShortcut,
  onBranch,
  onOpenInspectorPanel,
  onToggleTerminal,
  allowDecoration,
}: {
  session: Session;
  dispatch: Dispatch<SessionWorkspaceAction>;
  workspaceReadOnly: boolean;
  sendShortcut: 'ctrl-enter' | 'enter';
  onBranch: (sourceId: SessionId, messageIndex: number) => boolean;
  onOpenInspectorPanel: (panel: PanelId) => void;
  onToggleTerminal: () => void;
  allowDecoration: boolean;
}): React.JSX.Element {
  const transcriptRef = useRef<HTMLDivElement>(null);
  const composerInputRef = useRef<HTMLTextAreaElement>(null);
  const composerMenuRef = useRef<HTMLDivElement>(null);
  const pinnedRef = useRef(true);
  const initialMountRef = useRef(true);

  const appSnapshot = useSyncExternalStore(
    pioneerStore.subscribe,
    pioneerStore.getSnapshot,
  );
  const detail = useSyncExternalStore(pioneerStore.subscribe, () =>
    pioneerStore.getThreadDetail(session.id),
  );

  const [composerNotice, setComposerNotice] = useState<string | null>(null);
  const [cursorIndex, setCursorIndex] = useState(0);
  const [slashIndex, setSlashIndex] = useState(0);
  const [mentionIndex, setMentionIndex] = useState(0);
  const [dismissedMentionKey, setDismissedMentionKey] = useState<string | null>(
    null,
  );
  const [mentionEntries, setMentionEntries] = useState<WireProjectEntry[]>([]);
  const [openMenu, setOpenMenu] = useState<'mode' | 'model' | null>(null);
  const [stepsExpanded, setStepsExpanded] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [unseenForSessionId, setUnseenForSessionId] =
    useState<SessionId | null>(null);
  const hasUnseenProgress = unseenForSessionId === session.id;

  const cwd = session.worktreePath ?? session.project.absolutePath;

  const isRunActive =
    session.serverStatus === 'queued' ||
    session.serverStatus === 'preparing' ||
    session.serverStatus === 'starting' ||
    session.serverStatus === 'running';

  const pendingRequest = useMemo(
    () =>
      detail.runtimeRequests.find((req) => req.status === 'pending') ?? null,
    [detail.runtimeRequests],
  );

  useEffect(() => {
    if (!openMenu) return;
    const onPointerDown = (event: PointerEvent): void => {
      if (
        event.target instanceof Node &&
        !composerMenuRef.current?.contains(event.target)
      ) {
        setOpenMenu(null);
      }
    };
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') setOpenMenu(null);
    };
    document.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [openMenu]);

  useEffect(() => {
    if (!pendingRequest) return;
    const onKeyDown = (event: KeyboardEvent): void => {
      if (
        event.defaultPrevented ||
        event.ctrlKey ||
        event.metaKey ||
        event.altKey ||
        shouldIgnoreComposerShortcut(event)
      ) {
        return;
      }
      if (isEditableElement(document.activeElement)) return;
      if (document.querySelector('[role="dialog"], dialog[open]')) return;
      const lower = event.key.toLowerCase();
      if (lower === 'y') {
        event.preventDefault();
        void pioneerStore
          .respondToRuntimeRequest(session.id, pendingRequest.id, 'accept')
          .catch((error: unknown) => {
            setComposerNotice(
              error instanceof Error ? error.message : '提交权限决策失败',
            );
          });
      } else if (lower === 'n') {
        event.preventDefault();
        void pioneerStore
          .respondToRuntimeRequest(session.id, pendingRequest.id, 'decline')
          .catch((error: unknown) => {
            setComposerNotice(
              error instanceof Error ? error.message : '提交权限决策失败',
            );
          });
      } else if (event.key === 'Escape') {
        event.preventDefault();
        composerInputRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [pendingRequest, session.id]);

  useEffect(() => {
    initialMountRef.current = true;
    pinnedRef.current = true;
    const el = transcriptRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [session.id]);

  const lastMessageLen = detail.messages.at(-1)?.text.length ?? 0;

  useEffect(() => {
    const el = transcriptRef.current;
    if (!el) return;
    if (initialMountRef.current) {
      initialMountRef.current = false;
      el.scrollTop = el.scrollHeight;
      return;
    }
    if (pinnedRef.current) {
      el.scrollTop = el.scrollHeight;
    } else {
      queueMicrotask(() => {
        setUnseenForSessionId(session.id);
      });
    }
  }, [
    detail.messages.length,
    lastMessageLen,
    detail.toolItems.length,
    pendingRequest?.id,
    session.id,
  ]);

  useLayoutEffect(() => {
    const el = composerInputRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${String(Math.min(200, Math.max(48, el.scrollHeight)))}px`;
  }, [session.draft, session.id]);

  const setDraft = useCallback(
    (value: string): void => {
      dispatch({ type: 'UPDATE_DRAFT', id: session.id, value });
    },
    [dispatch, session.id],
  );

  const slashTrigger = useMemo(
    () => parseSlashTrigger(session.draft, cursorIndex),
    [cursorIndex, session.draft],
  );
  const rawMentionTrigger = useMemo(
    () =>
      slashTrigger ? null : parseMentionTrigger(session.draft, cursorIndex),
    [cursorIndex, session.draft, slashTrigger],
  );
  const mentionTriggerKey = rawMentionTrigger
    ? `${session.id}:${String(rawMentionTrigger.start)}:${rawMentionTrigger.query}`
    : null;
  const mentionTrigger =
    rawMentionTrigger && mentionTriggerKey !== dismissedMentionKey
      ? rawMentionTrigger
      : null;

  useEffect(() => {
    if (!mentionTrigger || !cwd) return;
    let active = true;
    void pioneerStore.client
      .searchProjectEntries(cwd, mentionTrigger.query, 25)
      .then((entries) => {
        if (active) setMentionEntries(entries);
      })
      .catch(() => {
        if (active) setMentionEntries([]);
      });
    return () => {
      active = false;
    };
  }, [cwd, mentionTrigger]);

  const mentionResults = useMemo(
    () =>
      mentionTrigger
        ? filterMentionCandidates(
            mentionEntries.map((entry) => ({
              path: entry.path,
              summary: entry.kind === 'directory' ? '目录' : '文件',
            })),
            mentionTrigger.query,
          )
        : [],
    [mentionEntries, mentionTrigger],
  );

  const activeSlashIdx = slashTrigger
    ? Math.min(slashIndex, Math.max(0, slashTrigger.commands.length - 1))
    : 0;
  const activeMentionIdx = mentionTrigger
    ? Math.min(mentionIndex, Math.max(0, mentionResults.length - 1))
    : 0;

  const insertMention = (candidatePath: string): void => {
    if (!mentionTrigger) return;
    const nextDraft = applyMentionSelection(
      session.draft,
      mentionTrigger,
      candidatePath,
    );
    setDraft(nextDraft);
    const nextCaret = mentionTrigger.start + candidatePath.length + 2;
    setCursorIndex(nextCaret);
    setMentionIndex(0);
    setDismissedMentionKey(null);
    requestAnimationFrame(() => {
      const el = composerInputRef.current;
      if (el) {
        el.focus();
        el.setSelectionRange(nextCaret, nextCaret);
      }
    });
  };

  const executeSlashCommand = (command: SlashCommand): void => {
    setComposerNotice(null);
    if (command.kind === 'panel' && command.surface) {
      onOpenInspectorPanel(SURFACE_TO_PANEL[command.surface]);
      setDraft('');
      return;
    }
    if (command.kind === 'terminal') {
      onToggleTerminal();
      setDraft('');
      return;
    }
    if (command.kind === 'permission' && command.runtimeMode) {
      if (workspaceReadOnly && command.runtimeMode !== 'approval-required') {
        setComposerNotice('当前工作区已设为只读保护，已保持询问确认模式。');
        setDraft('');
        return;
      }
      void pioneerStore
        .setRuntimeMode(session.id, command.runtimeMode)
        .catch((error: unknown) => {
          setComposerNotice(
            error instanceof Error ? error.message : '切换运行权限模式失败',
          );
        });
      setDraft('');
      return;
    }
    if (command.kind === 'thread' && command.action === 'branch') {
      onBranch(session.id, Math.max(0, detail.messages.length - 1));
      setDraft('');
    }
  };

  const submitPrompt = async (): Promise<void> => {
    const trimmed = session.draft.trim();
    if (!trimmed || sending) return;
    setSending(true);
    setComposerNotice(null);
    try {
      await pioneerStore.sendMessage(session.id, trimmed);
    } catch (error: unknown) {
      setComposerNotice(
        error instanceof Error ? error.message : '发送消息失败',
      );
    } finally {
      setSending(false);
    }
  };

  const copyText = (id: string, text: string): void => {
    void navigator.clipboard.writeText(text).catch(() => undefined);
    setCopiedId(id);
    window.setTimeout(() => {
      setCopiedId((current) => (current === id ? null : current));
    }, 1200);
  };

  const coverTint = V22_COVER_TINT[projectCoverKind(session.project)];
  const currentProvider = appSnapshot.providers.find(
    (provider) => provider.instanceId === session.providerInstanceId,
  );
  const supportedRuntimeModes = currentProvider?.supportedRuntimeModes;
  const modelLabel =
    currentProvider?.models.find(
      (model) => model.slug === session.modelSelection.model,
    )?.shortName ??
    currentProvider?.models.find(
      (model) => model.slug === session.modelSelection.model,
    )?.name ??
    session.modelSelection.model;

  const effectiveMode: RuntimeMode = workspaceReadOnly
    ? 'approval-required'
    : session.runtimeMode;
  const modeLabel = workspaceReadOnly
    ? '只读保护'
    : (RUNTIME_MODE_OPTIONS.find((item) => item.value === effectiveMode)
        ?.label ?? effectiveMode);

  const tokenUsage = detail.tokenUsage;
  const maxTokens = tokenUsage?.maxTokens ?? 0;
  const contextRing =
    tokenUsage !== null && maxTokens > 0
      ? computeContextRingUsage(tokenUsage.usedTokens, maxTokens)
      : { percent: 0, warn: false };
  const ringRadius = 7;
  const ringCircumference = 2 * Math.PI * ringRadius;

  const hasContent =
    detail.messages.length > 0 ||
    detail.toolItems.length > 0 ||
    pendingRequest !== null ||
    session.lastError !== null;
  const showDecoration = allowDecoration && !hasContent && !isRunActive;

  return (
    <section className="conversation" aria-label="Agent 对话">
      <div
        className="conversation__scroll"
        ref={transcriptRef}
        onScroll={(event) => {
          const el = event.currentTarget;
          const atBottom =
            el.scrollHeight - el.scrollTop - el.clientHeight < 96;
          pinnedRef.current = atBottom;
          if (atBottom && hasUnseenProgress) setUnseenForSessionId(null);
        }}
      >
        <div className="conversation__column">
          {!hasContent ? (
            <div className="conversation-welcome">
              <span
                className="workspace-mark workspace-mark--large"
                style={
                  {
                    '--v22-badge-bg': coverTint.bg,
                    '--v22-badge-ink': coverTint.ink,
                  } as CSSProperties
                }
                aria-hidden="true"
              >
                {workspaceMonogram(session.project.name)}
              </span>
              <h2>在 {session.project.name} 里，想先做什么？</h2>
              <p>
                输入任务即可开始，用 @ 引用工作区文件，输入 / 调出快捷命令。
              </p>
              {showDecoration ? (
                <HazelCompanion sessionId={session.id} />
              ) : null}
            </div>
          ) : (
            <div role="log" aria-live="polite" aria-label="运行流">
              <ol className="v22-run-stream" aria-label="对话消息流">
                {detail.messages.map((message, index) =>
                  message.role === 'user' ? (
                    <li key={message.id} className="v22-user-msg">
                      <div className="v22-user-msg__bubble">
                        <p>{message.text}</p>
                      </div>
                      <div className="v22-user-msg__meta">
                        <div className="v22-msg-actions">
                          <button
                            type="button"
                            className="v22-ghost-btn"
                            aria-label={`复制第 ${String(index + 1)} 条消息`}
                            onClick={() => {
                              copyText(message.id, message.text);
                            }}
                          >
                            <V22Icon
                              name={copiedId === message.id ? 'check' : 'copy'}
                              size={12}
                            />
                            <span>
                              {copiedId === message.id ? '已复制' : '复制'}
                            </span>
                          </button>
                          <button
                            type="button"
                            className="quiet-button branch-message-action v22-ghost-btn"
                            aria-label={`从第 ${String(index + 1)} 条消息创建分支`}
                            onClick={() => {
                              onBranch(session.id, index);
                            }}
                          >
                            <V22Icon name="fork" size={12} />
                            <span>从这里分叉</span>
                          </button>
                        </div>
                      </div>
                    </li>
                  ) : (
                    <li key={message.id} className="v22-agent-msg">
                      <div className="v22-agent-msg__head">
                        <V22Mark size={14} />
                        <span className="v22-agent-msg__label">
                          {currentProvider?.displayName ?? 'Pioneer'} ·{' '}
                          {modelLabel}
                        </span>
                        {message.streaming ? (
                          <span className="v22-agent-msg__badge">生成中…</span>
                        ) : null}
                      </div>
                      <div className="v22-agent-msg__body">
                        <p style={{ whiteSpace: 'pre-wrap' }}>{message.text}</p>
                      </div>
                      <div className="v22-msg-actions">
                        <button
                          type="button"
                          className="v22-ghost-btn"
                          onClick={() => {
                            copyText(message.id, message.text);
                          }}
                        >
                          <V22Icon
                            name={copiedId === message.id ? 'check' : 'copy'}
                            size={12}
                          />
                          <span>
                            {copiedId === message.id ? '已复制' : '复制'}
                          </span>
                        </button>
                      </div>
                    </li>
                  ),
                )}

                {detail.toolItems.length > 0 ? (
                  <li className="v22-run-block">
                    <button
                      type="button"
                      className="v22-run-block__toggle"
                      aria-expanded={stepsExpanded}
                      onClick={() => {
                        setStepsExpanded((open) => !open);
                      }}
                    >
                      <V22Icon
                        name="chevron"
                        size={11}
                        className={
                          'v22-chevron' +
                          (stepsExpanded ? ' v22-chevron--open' : '')
                        }
                      />
                      <span>
                        已记录 {String(detail.toolItems.length)} 项工具活动
                      </span>
                    </button>
                    {stepsExpanded ? (
                      <ol className="v22-run-steps">
                        {detail.toolItems.map((step) => (
                          <li key={step.id} className="v22-run-step">
                            <span className="v22-run-step__title">
                              {step.title}
                            </span>
                            {step.detail ? (
                              <span className="v22-run-step__detail">
                                {step.detail}
                              </span>
                            ) : null}
                          </li>
                        ))}
                      </ol>
                    ) : null}
                  </li>
                ) : null}

                {pendingRequest !== null ? (
                  <li className="v22-permission-slot">
                    <PermissionCard
                      operation={pendingRequest.operation}
                      scope={pendingRequest.scope}
                      recipient={pendingRequest.recipient}
                      expiry={pendingRequest.expiry}
                      state="Awaiting"
                      {...runtimeRequestCopy(pendingRequest.kind)}
                      onAction={(action) => {
                        if (action === 'approve') {
                          void pioneerStore
                            .respondToRuntimeRequest(
                              session.id,
                              pendingRequest.id,
                              'accept',
                            )
                            .catch((error: unknown) => {
                              setComposerNotice(
                                error instanceof Error
                                  ? error.message
                                  : '提交权限决策失败',
                              );
                            });
                        } else if (action === 'deny') {
                          void pioneerStore
                            .respondToRuntimeRequest(
                              session.id,
                              pendingRequest.id,
                              'decline',
                            )
                            .catch((error: unknown) => {
                              setComposerNotice(
                                error instanceof Error
                                  ? error.message
                                  : '提交权限决策失败',
                              );
                            });
                        }
                      }}
                    />
                  </li>
                ) : null}

                {session.lastError ? (
                  <li role="alert" className="v22-banner v22-banner--bad">
                    <V22Icon name="alert" size={14} />
                    <span>{session.lastError}</span>
                  </li>
                ) : null}
              </ol>
            </div>
          )}
        </div>
      </div>

      {hasUnseenProgress ? (
        <button
          type="button"
          className="v22-jump-bottom"
          onClick={() => {
            const el = transcriptRef.current;
            if (el) el.scrollTop = el.scrollHeight;
            pinnedRef.current = true;
            setUnseenForSessionId(null);
          }}
        >
          回到底部查看最新输出
        </button>
      ) : null}

      <div className="v22-composer-dock">
        <div className="v22-composer-wrap" ref={composerMenuRef}>
          {composerNotice ? (
            <p role="alert" className="v22-banner v22-banner--warn">
              {composerNotice}
            </p>
          ) : null}

          {slashTrigger ? (
            <div
              className="v22-composer-popover"
              role="listbox"
              aria-label="斜杠命令"
            >
              {slashTrigger.commands.map((command, idx) => (
                <button
                  key={command.id}
                  type="button"
                  role="option"
                  aria-selected={idx === activeSlashIdx}
                  className={
                    'v22-composer-option' +
                    (idx === activeSlashIdx
                      ? ' v22-composer-option--active'
                      : '')
                  }
                  onMouseDown={(event) => {
                    event.preventDefault();
                    executeSlashCommand(command);
                  }}
                >
                  <V22Icon
                    name={SLASH_ICONS[command.command] ?? 'sparkle'}
                    size={13}
                    className="v22-composer-option__icon"
                  />
                  <span className="v22-composer-option__cmd">
                    {command.command}
                  </span>
                  <span className="v22-composer-option__label">
                    {command.label}
                  </span>
                </button>
              ))}
            </div>
          ) : mentionTrigger && mentionResults.length > 0 ? (
            <div
              className="v22-composer-popover"
              role="listbox"
              aria-label="引用工作区文件"
            >
              {mentionResults.slice(0, 10).map((item, idx) => (
                <button
                  key={item.path}
                  type="button"
                  role="option"
                  aria-selected={idx === activeMentionIdx}
                  className={
                    'v22-composer-option' +
                    (idx === activeMentionIdx
                      ? ' v22-composer-option--active'
                      : '')
                  }
                  onMouseDown={(event) => {
                    event.preventDefault();
                    insertMention(item.path);
                  }}
                >
                  <V22Icon
                    name="file"
                    size={13}
                    className="v22-composer-option__icon"
                  />
                  <span className="v22-composer-option__path">{item.path}</span>
                  {item.summary ? (
                    <span className="v22-composer-option__label">
                      {item.summary}
                    </span>
                  ) : null}
                </button>
              ))}
            </div>
          ) : null}

          <div className="composer v22-composer">
            <textarea
              ref={composerInputRef}
              aria-label="给 Agent 的消息"
              className="v22-composer__input"
              placeholder={
                workspaceReadOnly
                  ? `在 ${session.project.name} 中提问或分析（只读保护）…`
                  : `在 ${session.project.name} 中描述任务…`
              }
              value={session.draft}
              rows={2}
              onChange={(event) => {
                setDraft(event.currentTarget.value);
                setCursorIndex(event.currentTarget.selectionStart);
                setSlashIndex(0);
                setMentionIndex(0);
              }}
              onClick={(event) => {
                setCursorIndex(event.currentTarget.selectionStart);
              }}
              onKeyUp={(event) => {
                setCursorIndex(event.currentTarget.selectionStart);
              }}
              onKeyDown={(event) => {
                if (shouldIgnoreComposerShortcut(event.nativeEvent)) return;
                if (slashTrigger) {
                  if (event.key === 'ArrowDown') {
                    event.preventDefault();
                    setSlashIndex(
                      (idx) => (idx + 1) % slashTrigger.commands.length,
                    );
                    return;
                  }
                  if (event.key === 'ArrowUp') {
                    event.preventDefault();
                    setSlashIndex(
                      (idx) =>
                        (idx - 1 + slashTrigger.commands.length) %
                        slashTrigger.commands.length,
                    );
                    return;
                  }
                  if (event.key === 'Enter' || event.key === 'Tab') {
                    event.preventDefault();
                    const cmd = slashTrigger.commands[activeSlashIdx];
                    if (cmd) executeSlashCommand(cmd);
                    return;
                  }
                }
                if (mentionTrigger && mentionResults.length > 0) {
                  if (event.key === 'ArrowDown') {
                    event.preventDefault();
                    setMentionIndex((idx) => (idx + 1) % mentionResults.length);
                    return;
                  }
                  if (event.key === 'ArrowUp') {
                    event.preventDefault();
                    setMentionIndex(
                      (idx) =>
                        (idx - 1 + mentionResults.length) %
                        mentionResults.length,
                    );
                    return;
                  }
                  if (event.key === 'Enter' || event.key === 'Tab') {
                    event.preventDefault();
                    const picked = mentionResults[activeMentionIdx];
                    if (picked) insertMention(picked.path);
                    return;
                  }
                  if (event.key === 'Escape') {
                    event.preventDefault();
                    setDismissedMentionKey(mentionTriggerKey);
                    return;
                  }
                }
                const shouldSubmit =
                  sendShortcut === 'enter'
                    ? event.key === 'Enter' &&
                      !event.shiftKey &&
                      !event.ctrlKey &&
                      !event.metaKey
                    : event.key === 'Enter' && (event.ctrlKey || event.metaKey);
                if (shouldSubmit) {
                  event.preventDefault();
                  void submitPrompt();
                }
              }}
            />

            <footer className="v22-composer__footer">
              <div className="v22-composer__controls">
                <div className="v22-menu-anchor">
                  <button
                    type="button"
                    className={
                      'v22-chip-btn' +
                      (openMenu === 'model' ? ' v22-chip-btn--open' : '')
                    }
                    aria-haspopup="menu"
                    aria-expanded={openMenu === 'model'}
                    onClick={() => {
                      setOpenMenu((current) =>
                        current === 'model' ? null : 'model',
                      );
                    }}
                  >
                    <V22Icon name="sparkle" size={12} />
                    <span>
                      {currentProvider?.displayName ??
                        session.providerInstanceId}{' '}
                      · {modelLabel}
                    </span>
                    <V22Icon name="down" size={10} />
                  </button>
                  {openMenu === 'model' ? (
                    <div
                      role="menu"
                      aria-label="选择驱动与模型"
                      className="v22-composer-menu"
                    >
                      {appSnapshot.providers.map((provider) => (
                        <div key={provider.instanceId}>
                          <div className="v22-composer-menu__group">
                            {provider.displayName}（{provider.driver}）
                          </div>
                          {provider.models.slice(0, 8).map((model) => {
                            const selected =
                              provider.instanceId ===
                                session.modelSelection.instanceId &&
                              model.slug === session.modelSelection.model;
                            return (
                              <button
                                key={`${provider.instanceId}:${model.slug}`}
                                type="button"
                                role="menuitemradio"
                                aria-checked={selected}
                                className="v22-composer-menu__item"
                                onClick={() => {
                                  void pioneerStore
                                    .setModelSelection(session.id, {
                                      instanceId: provider.instanceId,
                                      model: model.slug,
                                    })
                                    .catch((error: unknown) => {
                                      setComposerNotice(
                                        error instanceof Error
                                          ? error.message
                                          : '切换模型失败',
                                      );
                                    });
                                  setOpenMenu(null);
                                }}
                              >
                                <span>{model.shortName ?? model.name}</span>
                                {selected ? (
                                  <V22Icon name="check" size={12} />
                                ) : null}
                              </button>
                            );
                          })}
                        </div>
                      ))}
                    </div>
                  ) : null}
                </div>

                <div className="v22-menu-anchor">
                  <button
                    type="button"
                    className={
                      'v22-chip-btn' +
                      (openMenu === 'mode' ? ' v22-chip-btn--open' : '') +
                      (effectiveMode === 'approval-required'
                        ? ' v22-chip-btn--ask'
                        : '')
                    }
                    aria-haspopup="menu"
                    aria-expanded={openMenu === 'mode'}
                    disabled={workspaceReadOnly}
                    title={
                      workspaceReadOnly
                        ? '只读工作区不允许切换为自动写入模式'
                        : '切换运行权限模式'
                    }
                    onClick={() => {
                      setOpenMenu((current) =>
                        current === 'mode' ? null : 'mode',
                      );
                    }}
                  >
                    <V22Icon
                      name={workspaceReadOnly ? 'lock' : 'shield'}
                      size={12}
                    />
                    <span>{modeLabel}</span>
                    {!workspaceReadOnly ? (
                      <V22Icon name="down" size={10} />
                    ) : null}
                  </button>
                  {openMenu === 'mode' && !workspaceReadOnly ? (
                    <div
                      role="menu"
                      aria-label="选择运行权限模式"
                      className="v22-composer-menu"
                    >
                      {RUNTIME_MODE_OPTIONS.map((option) => {
                        const supported =
                          supportedRuntimeModes === undefined ||
                          supportedRuntimeModes.length === 0 ||
                          supportedRuntimeModes.includes(option.value);
                        return (
                          <button
                            key={option.value}
                            type="button"
                            role="menuitemradio"
                            aria-checked={session.runtimeMode === option.value}
                            disabled={!supported}
                            title={
                              supported ? option.detail : '当前驱动不支持此模式'
                            }
                            className="v22-composer-menu__item"
                            onClick={() => {
                              if (!supported) return;
                              void pioneerStore
                                .setRuntimeMode(session.id, option.value)
                                .catch((error: unknown) => {
                                  setComposerNotice(
                                    error instanceof Error
                                      ? error.message
                                      : '切换运行权限模式失败',
                                  );
                                });
                              setOpenMenu(null);
                            }}
                          >
                            <span>
                              <strong>{option.label}</strong>
                              <small>
                                {' '}
                                ·{' '}
                                {supported
                                  ? option.detail
                                  : '当前驱动不支持此模式'}
                              </small>
                            </span>
                            {session.runtimeMode === option.value ? (
                              <V22Icon name="check" size={12} />
                            ) : null}
                          </button>
                        );
                      })}
                    </div>
                  ) : null}
                </div>

                <span
                  className={
                    'v22-context-ring' +
                    (contextRing.warn ? ' v22-context-ring--warn' : '')
                  }
                  title={`上下文占用 ${String(contextRing.percent)}%`}
                >
                  <svg
                    width="18"
                    height="18"
                    viewBox="0 0 18 18"
                    className="v22-context-ring__svg"
                    aria-hidden="true"
                  >
                    <circle
                      cx="9"
                      cy="9"
                      r={ringRadius}
                      fill="none"
                      stroke="currentColor"
                      strokeOpacity="0.2"
                      strokeWidth="2"
                    />
                    <circle
                      cx="9"
                      cy="9"
                      r={ringRadius}
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeDasharray={ringCircumference}
                      strokeDashoffset={
                        ringCircumference * (1 - contextRing.percent / 100)
                      }
                    />
                  </svg>
                </span>
              </div>

              <div className="v22-composer__submit">
                {isRunActive ? (
                  <button
                    type="button"
                    className="button v22-stop-btn"
                    onClick={() => {
                      void pioneerStore
                        .stopThread(session.id)
                        .catch((error: unknown) => {
                          setComposerNotice(
                            error instanceof Error
                              ? error.message
                              : '停止运行失败',
                          );
                        });
                    }}
                  >
                    停止
                  </button>
                ) : (
                  <button
                    type="button"
                    className="button button--primary v22-save-btn"
                    disabled={sending || session.draft.trim().length === 0}
                    onClick={() => {
                      void submitPrompt();
                    }}
                  >
                    <V22Icon name="send" size={13} />
                    <span>{sending ? '发送中…' : '发送'}</span>
                  </button>
                )}
              </div>
            </footer>
          </div>
        </div>
      </div>
    </section>
  );
}
