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
  EGRESS_FILE_BYTES,
  type EgressCandidate,
} from '../../shared/contracts/egress';
import type {
  PanelId,
  Session,
  SessionId,
} from '../../shared/contracts/session-workspace';
import {
  applyMentionSelection,
  computeContextRingUsage,
  filterMentionCandidates,
  isSlashCommandExcluded,
  parseMentionTrigger,
  parseSlashTrigger,
  shouldIgnoreComposerShortcut,
  type EngineeringPermissionMode,
  type SlashCommand,
} from '../state/composer-commands';
import type { InspectorSurface } from '../state/inspector-state';
import {
  callCodeText,
  callStateText,
  capabilityCalls,
  formatUtcTime,
  toolLabel,
} from '../state/run-panels';
import { failureText, rejectionText } from '../state/run-view';
import { runViews } from '../state/run-view-instance';
import type { SessionWorkspaceAction } from '../state/session-workspace-reducer';
import { HazelCompanion } from './HazelCompanion';
import { projectCoverKind } from './library-model';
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
  '/产物': 'eye',
  '/日志': 'logs',
  '/上下文': 'layers',
  '/能力': 'bolt',
  '/只读': 'eye',
  '/写入前询问': 'shield',
  '/分叉': 'fork',
};

interface PendingWritePermission {
  id: string;
  task: string;
  targetPath: string;
  status: 'open' | 'approved' | 'denied';
}

function editReceiptLabel(
  state: 'pending' | 'applied' | 'not_applied' | 'unverified',
  filePath: string,
): string {
  if (state === 'applied') return `已修改文件：${filePath}`;
  if (state === 'not_applied') return `未写入文件：${filePath}`;
  if (state === 'pending') return `待写入文件：${filePath}`;
  return `文件结果待核对：${filePath}`;
}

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

export function Conversation({
  session,
  dispatch,
  workspaceReadOnly,
  onBranch,
  onOpenInspectorPanel,
  allowDecoration,
}: {
  session: Session;
  dispatch: Dispatch<SessionWorkspaceAction>;
  workspaceReadOnly: boolean;
  onBranch: (sourceId: SessionId, messageIndex: number) => boolean;
  onOpenInspectorPanel: (panel: PanelId) => void;
  allowDecoration: boolean;
}): React.JSX.Element {
  const transcriptRef = useRef<HTMLDivElement>(null);
  const composerInputRef = useRef<HTMLTextAreaElement>(null);
  const approveButtonRef = useRef<HTMLButtonElement>(null);
  const composerMenuRef = useRef<HTMLDivElement>(null);
  const pinnedRef = useRef(true);
  const initialMountRef = useRef(true);

  const [branchError, setBranchError] = useState(false);
  const [composerNotice, setComposerNotice] = useState<string | null>(null);
  const [sendShortcut, setSendShortcut] = useState<'ctrl-enter' | 'enter'>(
    'ctrl-enter',
  );
  const [permMode, setPermMode] =
    useState<EngineeringPermissionMode>('read_only');
  const [loadedMaterials, setLoadedMaterials] = useState<{
    projectId: string;
    candidates: EgressCandidate[];
    loadFailed: boolean;
  } | null>(null);
  const [selectedPaths, setSelectedPaths] = useState<string[] | null>(null);
  const [writeTargetPath, setWriteTargetPath] = useState<string | null>(null);
  const [cursorIndex, setCursorIndex] = useState(0);
  const [slashIndex, setSlashIndex] = useState(0);
  const [mentionIndex, setMentionIndex] = useState(0);
  const [dismissedMentionKey, setDismissedMentionKey] = useState<string | null>(
    null,
  );
  const [openMenu, setOpenMenu] = useState<'mode' | 'files' | null>(null);
  const [pendingPermission, setPendingPermission] =
    useState<PendingWritePermission | null>(null);
  const [stepsExpanded, setStepsExpanded] = useState(false);
  const [expandedStepId, setExpandedStepId] = useState<string | null>(null);
  const [unseenSessionId, setUnseenSessionId] = useState<SessionId | null>(
    null,
  );
  const hasUnseenProgress = unseenSessionId === session.id;
  const [copiedId, setCopiedId] = useState<string | null>(null);

  useEffect(() => {
    let current = true;
    void window.pioneer.settings
      .loadSettings()
      .then((snapshot) => {
        if (current) setSendShortcut(snapshot.preferences.sendShortcut);
      })
      .catch(() => undefined);
    return () => {
      current = false;
    };
  }, []);

  useEffect(() => {
    let current = true;
    void runViews
      .materials(session.project.id)
      .then((list) => {
        if (!current) return;
        setLoadedMaterials({
          projectId: session.project.id,
          candidates: list,
          loadFailed: false,
        });
        setSelectedPaths((prev) => prev ?? list.map((item) => item.path));
        setWriteTargetPath((prev) => {
          if (
            prev !== null &&
            list.some(
              (item) => item.path === prev && item.bytes <= EGRESS_FILE_BYTES,
            )
          ) {
            return prev;
          }
          return (
            list.find((item) => item.bytes <= EGRESS_FILE_BYTES)?.path ?? null
          );
        });
      })
      .catch(() => {
        if (!current) return;
        setLoadedMaterials({
          projectId: session.project.id,
          candidates: [],
          loadFailed: true,
        });
        setSelectedPaths((prev) => prev ?? []);
      });
    return () => {
      current = false;
    };
  }, [session.project.id]);

  const materialsLoaded = loadedMaterials?.projectId === session.project.id;
  const materialsLoadFailed = materialsLoaded && loadedMaterials.loadFailed;
  const candidates = useMemo(
    () => (materialsLoaded ? loadedMaterials.candidates : []),
    [loadedMaterials, materialsLoaded],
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
      if (event.key === 'Escape') {
        setOpenMenu(null);
      }
    };
    document.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [openMenu]);

  const run = useSyncExternalStore(runViews.subscribe, () =>
    runViews.get(session.id),
  );

  const effectivePermMode: EngineeringPermissionMode = workspaceReadOnly
    ? 'read_only'
    : permMode;

  const isRunActive =
    run.phase === 'authorizing' ||
    run.phase === 'starting' ||
    run.phase === 'active' ||
    run.phase === 'stopping';
  const stopping = run.phase === 'stopping' || run.status === 'stopping';

  const streamText = useMemo(() => {
    let out = '';
    for (const event of run.events) {
      if (event.body.type === 'text.delta') out += event.body.text;
    }
    return out;
  }, [run.events]);

  const toolCalls = useMemo(() => {
    const baseCalls = capabilityCalls(run.events);
    const contextById = new Map(
      (run.context?.calls ?? []).map((item) => [item.callId, item]),
    );
    const resultTextById = new Map<string, string>();
    for (const event of run.events) {
      if (
        event.body.type === 'tool.result' &&
        event.body.result.status === 'succeeded'
      ) {
        resultTextById.set(
          event.body.callId,
          event.body.result.truncated
            ? `${event.body.result.text}\n…（已截断）`
            : event.body.result.text,
        );
      }
    }
    return baseCalls.map((call) => {
      const ctx = contextById.get(call.callId);
      return {
        callId: call.callId,
        tool: call.tool ?? ctx?.tool ?? null,
        target: ctx?.target ?? null,
        state: ctx?.state ?? call.state,
        code: ctx?.code ?? call.code,
        at: ctx?.at ?? call.at,
        resultText: resultTextById.get(call.callId) ?? null,
      };
    });
  }, [run.context?.calls, run.events]);

  const latestPersistedRecord = session.runHistory.at(-1) ?? null;
  const persistedSnapshot =
    run.runId === null &&
    session.lastRunView !== null &&
    session.lastRunView.identity.sessionId === session.id &&
    session.lastRunView.identity.projectId === session.project.id
      ? session.lastRunView
      : null;

  const hasRunContent =
    run.phase !== 'idle' ||
    run.runId !== null ||
    run.rejectionCode !== null ||
    persistedSnapshot !== null ||
    latestPersistedRecord !== null ||
    pendingPermission !== null;

  const showDecoration = allowDecoration && run.phase === 'idle';

  const launchRealRun = useCallback(
    (input: {
      task: string;
      materials: string[];
      editMode: 'read_only' | 'workspace_write';
    }): void => {
      const revision = session.runRevision + 1;
      void runViews.launch({
        sessionId: session.id,
        projectId: session.project.id,
        revision,
        task: input.task,
        materials: input.materials,
        editMode: input.editMode,
        summaryText: session.project.name,
        onTerminal: (record) => {
          dispatch({ type: 'RECORD_RUN', id: session.id, record });
        },
        onSnapshot: (snapshot) => {
          dispatch({ type: 'RECORD_RUN_SNAPSHOT', id: session.id, snapshot });
        },
        onStarted: (nextRevision) => {
          dispatch({
            type: 'BUMP_RUN_REVISION',
            id: session.id,
            revision: nextRevision,
          });
        },
      });
    },
    [
      dispatch,
      session.id,
      session.project.id,
      session.project.name,
      session.runRevision,
    ],
  );

  const approvePendingPermission = useCallback((): void => {
    if (pendingPermission?.status !== 'open') return;
    launchRealRun({
      task: pendingPermission.task,
      materials: [pendingPermission.targetPath],
      editMode: 'workspace_write',
    });
    setPendingPermission({ ...pendingPermission, status: 'approved' });
    requestAnimationFrame(() => {
      composerInputRef.current?.focus();
    });
  }, [launchRealRun, pendingPermission]);

  const denyPendingPermission = useCallback((): void => {
    if (pendingPermission?.status !== 'open') return;
    setPendingPermission({ ...pendingPermission, status: 'denied' });
    requestAnimationFrame(() => {
      composerInputRef.current?.focus();
    });
  }, [pendingPermission]);

  useEffect(() => {
    if (pendingPermission?.status !== 'open') return;
    if (!isEditableElement(document.activeElement)) {
      approveButtonRef.current?.focus({ preventScroll: true });
    }
    approveButtonRef.current
      ?.closest('li')
      ?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [pendingPermission]);

  useEffect(() => {
    if (pendingPermission?.status !== 'open') return;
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
      if (event.key === 'Escape') {
        event.preventDefault();
        composerInputRef.current?.focus();
        return;
      }
      const lower = event.key.toLowerCase();
      if (lower === 'y') {
        event.preventDefault();
        approvePendingPermission();
      } else if (lower === 'n') {
        event.preventDefault();
        denyPendingPermission();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [approvePendingPermission, denyPendingPermission, pendingPermission]);

  // Reset scroll pinning when switching sessions
  useEffect(() => {
    initialMountRef.current = true;
    pinnedRef.current = true;
    const el = transcriptRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [session.id]);

  // Smart scroll-follow contract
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
      requestAnimationFrame(() => {
        setUnseenSessionId(session.id);
      });
    }
  }, [
    session.id,
    session.messages.length,
    streamText.length,
    toolCalls.length,
    run.status,
    pendingPermission?.id,
    pendingPermission?.status,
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

  const saveMessage = (): void => {
    const trimmed = session.draft.trim();
    if (!trimmed) return;
    if (isSlashCommandExcluded(trimmed)) {
      setComposerNotice('当前版本暂不支持该命令。');
      return;
    }
    setComposerNotice(null);
    dispatch({ type: 'SAVE_MESSAGE', id: session.id });
  };

  const executeSlashCommand = (command: SlashCommand): void => {
    setComposerNotice(null);
    if (command.kind === 'panel' && command.surface) {
      onOpenInspectorPanel(SURFACE_TO_PANEL[command.surface]);
      setDraft('');
      return;
    }
    if (command.kind === 'permission' && command.permissionMode) {
      if (command.permissionMode === 'workspace_write' && workspaceReadOnly) {
        setComposerNotice('只读工作区无法切换为写入模式。');
        return;
      }
      setPermMode(command.permissionMode);
      setDraft('');
      return;
    }
    if (command.kind === 'thread' && command.action === 'branch') {
      if (session.messages.length === 0) {
        setComposerNotice('发送首条消息后才能分叉。');
        setDraft('');
        return;
      }
      setBranchError(!onBranch(session.id, session.messages.length - 1));
      setDraft('');
    }
  };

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

  const mentionCandidates = useMemo(
    () =>
      candidates.map((item) => ({
        path: item.path,
        bytes: item.bytes,
        summary: `${String(item.bytes)} B`,
      })),
    [candidates],
  );

  const mentionResults = useMemo(
    () =>
      mentionTrigger
        ? filterMentionCandidates(mentionCandidates, mentionTrigger.query)
        : [],
    [mentionCandidates, mentionTrigger],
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
    if (effectivePermMode === 'workspace_write') {
      setWriteTargetPath(candidatePath);
    } else {
      setSelectedPaths((prev) => {
        const base = prev ?? [];
        return base.includes(candidatePath) ? base : [...base, candidatePath];
      });
    }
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

  const invokeRunFromComposer = (): void => {
    if (isRunActive) return;
    const trimmed = session.draft.trim();
    if (trimmed && isSlashCommandExcluded(trimmed)) {
      setComposerNotice('当前版本暂不支持该命令。');
      return;
    }
    const taskText = trimmed || (session.messages.at(-1) ?? '');
    if (!taskText) return;

    if (effectivePermMode === 'workspace_write') {
      if (!writeTargetPath) {
        setComposerNotice('请先选择一个目标文件（≤64 KiB）。');
        setOpenMenu('files');
        return;
      }
      const targetCandidate = candidates.find(
        (item) => item.path === writeTargetPath,
      );
      if (targetCandidate && targetCandidate.bytes > EGRESS_FILE_BYTES) {
        setComposerNotice(`${writeTargetPath} 超过 64 KiB 写入上限。`);
        return;
      }
      if (trimmed && session.messages.length < 100) {
        dispatch({ type: 'SAVE_MESSAGE', id: session.id });
      }
      setComposerNotice(null);
      setPendingPermission({
        id: crypto.randomUUID(),
        task: taskText,
        targetPath: writeTargetPath,
        status: 'open',
      });
      return;
    }

    if (trimmed && session.messages.length < 100) {
      dispatch({ type: 'SAVE_MESSAGE', id: session.id });
    }
    setComposerNotice(null);
    launchRealRun({
      task: taskText,
      materials: selectedPaths ?? [],
      editMode: 'read_only',
    });
  };

  const copyText = (id: string, text: string): void => {
    void navigator.clipboard.writeText(text).catch(() => undefined);
    setCopiedId(id);
    window.setTimeout(() => {
      setCopiedId((current) => (current === id ? null : current));
    }, 1200);
  };

  const usedContextBytes = useMemo(() => {
    const activeMaterials =
      run.runId !== null
        ? (run.context?.materials ?? run.authorization?.materials ?? null)
        : null;
    if (activeMaterials) {
      return activeMaterials.reduce((sum, item) => sum + item.bytes, 0);
    }
    if (effectivePermMode === 'workspace_write') {
      const target = candidates.find((item) => item.path === writeTargetPath);
      return target?.bytes ?? 0;
    }
    const chosen = new Set(selectedPaths ?? []);
    return candidates.reduce(
      (sum, item) => (chosen.has(item.path) ? sum + item.bytes : sum),
      0,
    );
  }, [
    candidates,
    effectivePermMode,
    run.authorization?.materials,
    run.context?.materials,
    run.runId,
    selectedPaths,
    writeTargetPath,
  ]);

  const contextRing = computeContextRingUsage(
    usedContextBytes,
    EGRESS_FILE_BYTES,
  );
  const limited = session.messages.length >= 100;

  const liveEdit = run.context?.edit ?? null;
  const liveEditedPath = liveEdit?.path ?? null;
  const coverTint = V22_COVER_TINT[projectCoverKind(session.project)];
  const liveReadPaths = useMemo(() => {
    const paths = (run.context?.materials ?? [])
      .filter((item) => item.state === 'read' || item.state === 'changed')
      .map((item) => item.path)
      .filter((item) => item !== liveEditedPath);
    return [...new Set(paths)];
  }, [liveEditedPath, run.context?.materials]);

  const ringRadius = 7;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const modelLabel =
    run.authorization?.model ??
    (run.authorization?.adapter === 'controlled' ? '受控运行器' : 'Pi Harness');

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
          if (atBottom && hasUnseenProgress) setUnseenSessionId(null);
        }}
      >
        <div className="conversation__column">
          {session.messages.length === 0 && !hasRunContent ? (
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
              <p>输入任务即可开始，用 @ 引用文件。</p>
              {showDecoration ? (
                <HazelCompanion sessionId={session.id} />
              ) : null}
            </div>
          ) : (
            <>
              {session.messages.length > 0 ? (
                <ol className="message-list">
                  {session.messages.map((message, index) => (
                    <li key={index} className="v22-user-msg">
                      <div className="v22-user-msg__bubble">
                        <p>{message}</p>
                      </div>
                      <div className="v22-user-msg__meta">
                        <div className="v22-msg-actions">
                          <button
                            type="button"
                            className="v22-ghost-btn"
                            aria-label={`复制第 ${String(index + 1)} 条消息`}
                            onClick={() => {
                              copyText(`user-${String(index)}`, message);
                            }}
                          >
                            <V22Icon
                              name={
                                copiedId === `user-${String(index)}`
                                  ? 'check'
                                  : 'copy'
                              }
                              size={12}
                            />
                            <span>
                              {copiedId === `user-${String(index)}`
                                ? '已复制'
                                : '复制'}
                            </span>
                          </button>
                          <button
                            type="button"
                            className="quiet-button branch-message-action v22-ghost-btn"
                            aria-label={`从第 ${String(index + 1)} 条消息创建分支`}
                            onClick={() => {
                              setBranchError(!onBranch(session.id, index));
                            }}
                          >
                            <V22Icon name="fork" size={12} />
                            <span>从这里分叉</span>
                          </button>
                        </div>
                      </div>
                    </li>
                  ))}
                </ol>
              ) : null}

              {branchError ? (
                <p role="alert" className="v22-banner v22-banner--bad">
                  无法创建分支，请检查消息状态或存储上限。
                </p>
              ) : null}

              {hasRunContent ? (
                <>
                  {run.rejectionCode !== null ? (
                    <p role="alert" className="v22-banner v22-banner--bad">
                      <V22Icon name="alert" size={14} />
                      <span>{rejectionText(run.rejectionCode)}</span>
                    </p>
                  ) : null}
                  <div role="log" aria-live="polite" aria-label="运行流">
                    <ol className="v22-run-stream" aria-label="运行流">
                      {run.phase === 'authorizing' ? (
                        <li className="v22-notice v22-notice--neutral">
                          <span
                            className="v22-status-dot v22-status-dot--pulse"
                            aria-hidden="true"
                          />
                          <span>正在准备运行…</span>
                        </li>
                      ) : null}

                      {run.runId !== null ? (
                        <>
                          {toolCalls.length > 0 ? (
                            <li className="v22-run-block">
                              <button
                                type="button"
                                className="v22-run-block__toggle"
                                aria-expanded={stepsExpanded}
                                onClick={() => {
                                  setStepsExpanded((open) => !open);
                                }}
                              >
                                <span
                                  className="v22-run-block__icon"
                                  aria-hidden="true"
                                >
                                  {toolCalls.some(
                                    (item) => item.state === 'requested',
                                  ) ? (
                                    <span className="v22-status-dot v22-status-dot--pulse" />
                                  ) : toolCalls.some(
                                      (item) =>
                                        item.state === 'rejected' ||
                                        item.state === 'failed',
                                    ) ? (
                                    <V22Icon name="alert" size={13} />
                                  ) : (
                                    <V22Icon name="check" size={13} />
                                  )}
                                </span>
                                <span className="v22-run-block__title">
                                  {toolCalls.some(
                                    (item) => item.state === 'requested',
                                  )
                                    ? `正在执行 · ${toolLabel(toolCalls.at(-1)?.tool ?? null)}`
                                    : `工具步骤 · ${String(toolCalls.filter((item) => item.state === 'succeeded').length)}/${String(toolCalls.length)} 完成`}
                                </span>
                                <span className="v22-spacer" />
                                <V22Icon
                                  name="down"
                                  size={12}
                                  className={
                                    'v22-run-block__chevron' +
                                    (stepsExpanded
                                      ? ' v22-run-block__chevron--open'
                                      : '')
                                  }
                                />
                              </button>
                              {stepsExpanded ? (
                                <ol className="v22-step-timeline">
                                  {toolCalls.map((step) => {
                                    const open = expandedStepId === step.callId;
                                    return (
                                      <li
                                        key={step.callId}
                                        className="v22-step-item"
                                      >
                                        <button
                                          type="button"
                                          className="v22-step-item__row"
                                          aria-expanded={open}
                                          onClick={() => {
                                            setExpandedStepId(
                                              open ? null : step.callId,
                                            );
                                          }}
                                        >
                                          <span className="v22-step-item__tool">
                                            {toolLabel(step.tool)}
                                          </span>
                                          <span className="v22-step-item__target">
                                            {step.target ?? step.callId}
                                          </span>
                                          <span
                                            className={`v22-step-item__state v22-step-item__state--${step.state}`}
                                          >
                                            {callStateText(step.state)}
                                          </span>
                                        </button>
                                        {open ? (
                                          <div className="v22-step-item__detail">
                                            <div>
                                              {formatUtcTime(step.at)} UTC ·{' '}
                                              {step.tool ?? 'tool'}(
                                              {step.target ?? '目标受限'})
                                            </div>
                                            {step.code ? (
                                              <div className="v22-step-item__code">
                                                {callCodeText(step.code)}（
                                                {step.code}）
                                              </div>
                                            ) : null}
                                            {step.resultText ? (
                                              <pre className="v22-step-item__result">
                                                {step.resultText}
                                              </pre>
                                            ) : null}
                                          </div>
                                        ) : null}
                                      </li>
                                    );
                                  })}
                                </ol>
                              ) : null}
                            </li>
                          ) : null}

                          {streamText.length > 0 ||
                          isRunActive ||
                          run.status === 'failed' ||
                          run.status === 'stopped' ||
                          run.status === 'completed' ? (
                            <li className="v22-agent-msg">
                              <div className="v22-agent-msg__head">
                                <span className="v22-agent-msg__mark">
                                  <V22Mark size={15} />
                                </span>
                                <span className="v22-agent-msg__brand">
                                  Pioneer
                                </span>
                                <span className="v22-agent-msg__model">
                                  · {modelLabel}
                                </span>
                                {isRunActive ? (
                                  <span className="v22-agent-msg__streaming">
                                    <span
                                      className="v22-status-dot v22-status-dot--pulse"
                                      aria-hidden="true"
                                    />
                                    {stopping ? '停止中' : '生成中'}
                                  </span>
                                ) : null}
                              </div>
                              {streamText.length > 0 || isRunActive ? (
                                <div className="v22-agent-msg__body">
                                  {streamText.length > 0
                                    ? streamText.trimEnd()
                                    : '思考中…'}
                                  {isRunActive ? (
                                    <span
                                      className="v22-caret"
                                      aria-hidden="true"
                                    />
                                  ) : null}
                                </div>
                              ) : null}
                              {run.status === 'failed' ? (
                                <div
                                  role="alert"
                                  className="v22-banner v22-banner--bad"
                                >
                                  <V22Icon name="alert" size={14} />
                                  <span>
                                    {run.failureCode
                                      ? failureText(run.failureCode)
                                      : '运行失败'}
                                  </span>
                                </div>
                              ) : run.status === 'stopped' ? (
                                <div className="v22-notice v22-notice--neutral">
                                  <V22Icon name="stop" size={13} />
                                  <span>运行已停止</span>
                                </div>
                              ) : null}
                              {liveEdit || liveReadPaths.length > 0 ? (
                                <div className="v22-file-chips">
                                  {liveEdit ? (
                                    <button
                                      type="button"
                                      className="v22-file-chip v22-file-chip--edited"
                                      title={`查看改动 Diff：${liveEdit.path}`}
                                      onClick={() => {
                                        onOpenInspectorPanel('diff');
                                      }}
                                    >
                                      <V22Icon name="diff" size={11} />
                                      <span>
                                        {editReceiptLabel(
                                          liveEdit.state,
                                          liveEdit.path,
                                        )}
                                      </span>
                                    </button>
                                  ) : null}
                                  {liveReadPaths.map((filePath) => (
                                    <button
                                      key={filePath}
                                      type="button"
                                      className="v22-file-chip"
                                      title={`在上下文面板查看：${filePath}`}
                                      onClick={() => {
                                        onOpenInspectorPanel('context');
                                      }}
                                    >
                                      <V22Icon name="file" size={11} />
                                      <span>{filePath}</span>
                                    </button>
                                  ))}
                                </div>
                              ) : null}
                              {!isRunActive && streamText.trim().length > 0 ? (
                                <div className="v22-msg-actions v22-msg-actions--agent">
                                  <button
                                    type="button"
                                    className="v22-ghost-btn"
                                    aria-label="复制回复"
                                    onClick={() => {
                                      copyText('agent-live', streamText);
                                    }}
                                  >
                                    <V22Icon
                                      name={
                                        copiedId === 'agent-live'
                                          ? 'check'
                                          : 'copy'
                                      }
                                      size={12}
                                    />
                                    <span>
                                      {copiedId === 'agent-live'
                                        ? '已复制'
                                        : '复制'}
                                    </span>
                                  </button>
                                  {session.messages.length > 0 ? (
                                    <button
                                      type="button"
                                      className="v22-ghost-btn"
                                      aria-label="从这条回复创建分支"
                                      onClick={() => {
                                        setBranchError(
                                          !onBranch(
                                            session.id,
                                            session.messages.length - 1,
                                          ),
                                        );
                                      }}
                                    >
                                      <V22Icon name="fork" size={12} />
                                      <span>从这里分叉</span>
                                    </button>
                                  ) : null}
                                </div>
                              ) : null}
                            </li>
                          ) : null}
                        </>
                      ) : (
                        <>
                          {persistedSnapshot &&
                          persistedSnapshot.calls.length > 0 ? (
                            <li className="v22-run-block">
                              <button
                                type="button"
                                className="v22-run-block__toggle"
                                aria-expanded={stepsExpanded}
                                onClick={() => {
                                  setStepsExpanded((open) => !open);
                                }}
                              >
                                <span
                                  className="v22-run-block__icon"
                                  aria-hidden="true"
                                >
                                  <V22Icon name="check" size={13} />
                                </span>
                                <span className="v22-run-block__title">
                                  上次运行调用摘要 ·{' '}
                                  {persistedSnapshot.calls.length} 步
                                </span>
                                <span className="v22-spacer" />
                                <V22Icon
                                  name="down"
                                  size={12}
                                  className={
                                    'v22-run-block__chevron' +
                                    (stepsExpanded
                                      ? ' v22-run-block__chevron--open'
                                      : '')
                                  }
                                />
                              </button>
                              {stepsExpanded ? (
                                <ol className="v22-step-timeline">
                                  {persistedSnapshot.calls.map((step) => (
                                    <li
                                      key={step.callId}
                                      className="v22-step-item"
                                    >
                                      <div className="v22-step-item__row">
                                        <span className="v22-step-item__tool">
                                          {toolLabel(step.tool)}
                                        </span>
                                        <span className="v22-step-item__target">
                                          {step.target ?? step.callId}
                                        </span>
                                        <span
                                          className={`v22-step-item__state v22-step-item__state--${step.state}`}
                                        >
                                          {callStateText(step.state)}
                                        </span>
                                      </div>
                                    </li>
                                  ))}
                                </ol>
                              ) : null}
                            </li>
                          ) : null}

                          {latestPersistedRecord ? (
                            <li className="v22-agent-msg">
                              <div className="v22-agent-msg__head">
                                <span className="v22-agent-msg__mark">
                                  <V22Mark size={15} />
                                </span>
                                <span className="v22-agent-msg__brand">
                                  Pioneer
                                </span>
                                <span className="v22-agent-msg__model">
                                  · 上次运行（
                                  {latestPersistedRecord.status === 'completed'
                                    ? '已完成'
                                    : latestPersistedRecord.status === 'stopped'
                                      ? '已停止'
                                      : latestPersistedRecord.failureCode
                                        ? failureText(
                                            latestPersistedRecord.failureCode,
                                          )
                                        : '失败'}
                                  ）
                                </span>
                              </div>
                              <div className="v22-agent-msg__body">
                                {latestPersistedRecord.resultText.length > 0
                                  ? latestPersistedRecord.resultText
                                  : '无文本输出。'}
                              </div>
                              {persistedSnapshot?.edit ? (
                                <div className="v22-file-chips">
                                  <button
                                    type="button"
                                    className="v22-file-chip v22-file-chip--edited"
                                    title={`查看改动 Diff：${persistedSnapshot.edit.path}`}
                                    onClick={() => {
                                      onOpenInspectorPanel('diff');
                                    }}
                                  >
                                    <V22Icon name="diff" size={11} />
                                    <span>
                                      {editReceiptLabel(
                                        persistedSnapshot.edit.state,
                                        persistedSnapshot.edit.path,
                                      )}
                                    </span>
                                  </button>
                                </div>
                              ) : null}
                              {latestPersistedRecord.resultText.length > 0 ? (
                                <div className="v22-msg-actions v22-msg-actions--agent">
                                  <button
                                    type="button"
                                    className="v22-ghost-btn"
                                    aria-label="复制上次运行输出"
                                    onClick={() => {
                                      copyText(
                                        'agent-history',
                                        latestPersistedRecord.resultText,
                                      );
                                    }}
                                  >
                                    <V22Icon
                                      name={
                                        copiedId === 'agent-history'
                                          ? 'check'
                                          : 'copy'
                                      }
                                      size={12}
                                    />
                                    <span>
                                      {copiedId === 'agent-history'
                                        ? '已复制'
                                        : '复制'}
                                    </span>
                                  </button>
                                </div>
                              ) : null}
                            </li>
                          ) : null}
                        </>
                      )}

                      {pendingPermission ? (
                        <li>
                          {pendingPermission.status === 'open' ? (
                            <section
                              role="group"
                              aria-label="写入授权"
                              className="v22-permission-card"
                            >
                              <div className="v22-permission-card__head">
                                <span
                                  className="v22-permission-card__shield"
                                  aria-hidden="true"
                                >
                                  <V22Icon name="shield" size={15} />
                                </span>
                                <div className="v22-permission-card__title-wrap">
                                  <h3>允许写入该文件？</h3>
                                  <p>仅对本次运行的单次修改生效。</p>
                                </div>
                              </div>
                              <dl className="v22-permission-card__facts">
                                <div>
                                  <dt>操作</dt>
                                  <dd className="v22-mono">edit_file</dd>
                                </div>
                                <div>
                                  <dt>目标文件</dt>
                                  <dd className="v22-mono">
                                    {pendingPermission.targetPath}
                                  </dd>
                                </div>
                                <div>
                                  <dt>限制</dt>
                                  <dd className="v22-mono">单文件 ≤64 KiB</dd>
                                </div>
                                <div>
                                  <dt>有效期</dt>
                                  <dd>仅本次运行</dd>
                                </div>
                              </dl>
                              <div className="v22-permission-card__actions">
                                <button
                                  ref={approveButtonRef}
                                  type="button"
                                  className="v22-btn v22-btn--primary"
                                  onClick={approvePendingPermission}
                                >
                                  允许本次{' '}
                                  <kbd className="v22-kbd-inline">Y</kbd>
                                </button>
                                <span className="v22-spacer" />
                                <button
                                  type="button"
                                  className="v22-btn v22-btn--quiet"
                                  onClick={denyPendingPermission}
                                >
                                  拒绝 <kbd className="v22-kbd-inline">N</kbd>
                                </button>
                              </div>
                              <div className="v22-permission-card__hint">
                                <kbd className="v22-kbd">Y</kbd> 允许 ·{' '}
                                <kbd className="v22-kbd">N</kbd> 拒绝 ·{' '}
                                <kbd className="v22-kbd">Esc</kbd> 返回
                              </div>
                            </section>
                          ) : pendingPermission.status === 'approved' ? (
                            <div className="v22-notice v22-notice--ok">
                              <V22Icon name="shield" size={13} />
                              <span>
                                已允许写入 ·{' '}
                                <span className="v22-mono">
                                  {pendingPermission.targetPath}
                                </span>
                              </span>
                            </div>
                          ) : (
                            <div className="v22-notice v22-notice--bad">
                              <V22Icon name="x" size={13} />
                              <span>
                                已拒绝写入 ·{' '}
                                <span className="v22-mono">
                                  {pendingPermission.targetPath}
                                </span>
                              </span>
                              <button
                                type="button"
                                className="v22-btn v22-btn--outline v22-btn--xs"
                                onClick={() => {
                                  setPendingPermission({
                                    ...pendingPermission,
                                    status: 'open',
                                  });
                                }}
                              >
                                <V22Icon name="replay" size={11} />
                                <span>重新授权</span>
                              </button>
                            </div>
                          )}
                        </li>
                      ) : null}
                    </ol>
                  </div>
                </>
              ) : null}
            </>
          )}
        </div>
      </div>

      <div className="v22-composer-dock">
        {hasUnseenProgress ? (
          <button
            type="button"
            className="v22-scroll-pill"
            onClick={() => {
              const el = transcriptRef.current;
              if (el) el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
              pinnedRef.current = true;
              setUnseenSessionId(null);
            }}
          >
            <V22Icon name="down" size={12} />
            <span>{isRunActive ? '有新的进展' : '有新内容'}</span>
          </button>
        ) : null}

        <div className="v22-composer-wrap">
          {slashTrigger && slashTrigger.commands.length > 0 ? (
            <div
              role="listbox"
              aria-label="斜杠命令"
              className="v22-composer-popover"
            >
              <div className="v22-composer-popover__head">
                <span>命令</span>
                <span>↑↓ 选择 · Enter/Tab 执行 · Esc 关闭</span>
              </div>
              {slashTrigger.commands.map((command, index) => (
                <button
                  key={command.id}
                  type="button"
                  role="option"
                  aria-selected={index === activeSlashIdx}
                  className={
                    'v22-composer-option' +
                    (index === activeSlashIdx
                      ? ' v22-composer-option--active'
                      : '')
                  }
                  onMouseEnter={() => {
                    setSlashIndex(index);
                  }}
                  onMouseDown={(event) => {
                    event.preventDefault();
                    executeSlashCommand(command);
                  }}
                >
                  <V22Icon
                    name={SLASH_ICONS[command.command] ?? 'slash'}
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
          ) : null}

          {mentionTrigger ? (
            <div
              role="listbox"
              aria-label="引用上下文"
              className="v22-composer-popover"
            >
              <div className="v22-composer-popover__head">
                <span>引用工作区文件</span>
                <span>↑↓ 选择 · Enter/Tab 插入 · Esc 关闭</span>
              </div>
              {mentionResults.length === 0 ? (
                <div className="v22-composer-popover__empty">
                  没有匹配的工作区文件
                </div>
              ) : (
                mentionResults.map((candidate, index) => {
                  const selected =
                    effectivePermMode === 'workspace_write'
                      ? writeTargetPath === candidate.path
                      : (selectedPaths?.includes(candidate.path) ?? false);
                  return (
                    <button
                      key={candidate.path}
                      type="button"
                      role="option"
                      aria-selected={index === activeMentionIdx}
                      className={
                        'v22-composer-option' +
                        (index === activeMentionIdx
                          ? ' v22-composer-option--active'
                          : '')
                      }
                      onMouseEnter={() => {
                        setMentionIndex(index);
                      }}
                      onMouseDown={(event) => {
                        event.preventDefault();
                        insertMention(candidate.path);
                      }}
                    >
                      <V22Icon
                        name="file"
                        size={13}
                        className="v22-composer-option__icon"
                      />
                      <span className="v22-composer-option__path">
                        {candidate.path}
                      </span>
                      <span className="v22-composer-option__label">
                        {selected ? '已选 · ' : ''}
                        {candidate.summary}
                      </span>
                    </button>
                  );
                })
              )}
            </div>
          ) : null}

          <form
            className="composer v22-composer"
            onSubmit={(event) => {
              event.preventDefault();
              saveMessage();
            }}
          >
            {isRunActive ? (
              <div className="v22-composer__banner">
                <span
                  className="v22-status-dot v22-status-dot--pulse"
                  aria-hidden="true"
                />
                <span>
                  {stopping ? '正在停止…' : '运行中 · 停止后可开始新任务'}
                </span>
              </div>
            ) : composerNotice ? (
              <div className="v22-composer__banner v22-composer__banner--warn">
                <V22Icon name="alert" size={12} />
                <span>{composerNotice}</span>
                <button
                  type="button"
                  className="v22-composer__banner-close"
                  aria-label="关闭提示"
                  onClick={() => {
                    setComposerNotice(null);
                  }}
                >
                  <V22Icon name="x" size={10} />
                </button>
              </div>
            ) : effectivePermMode === 'workspace_write' && writeTargetPath ? (
              <div className="v22-composer__chips">
                <span
                  className="v22-composer__target-chip"
                  title={writeTargetPath}
                >
                  <V22Icon name="shield" size={11} />
                  <span className="v22-mono">
                    目标：{writeTargetPath.split('/').pop()}
                  </span>
                </span>
              </div>
            ) : null}

            <label className="sr-only" htmlFor="session-message">
              给 Agent 的消息
            </label>
            <textarea
              ref={composerInputRef}
              id="session-message"
              aria-label="给 Agent 的消息"
              maxLength={8000}
              rows={1}
              placeholder={
                workspaceReadOnly
                  ? '只读工作区：输入分析问题，/ 命令，@ 文件…'
                  : '输入任务，/ 命令，@ 文件…'
              }
              value={session.draft}
              onChange={(event) => {
                setComposerNotice(null);
                setDismissedMentionKey(null);
                setCursorIndex(event.currentTarget.selectionStart);
                setDraft(event.currentTarget.value);
              }}
              onClick={(event) => {
                setCursorIndex(event.currentTarget.selectionStart);
              }}
              onKeyUp={(event) => {
                setCursorIndex(event.currentTarget.selectionStart);
              }}
              onKeyDown={(event) => {
                if (shouldIgnoreComposerShortcut(event.nativeEvent)) return;
                if (slashTrigger && slashTrigger.commands.length > 0) {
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
                  if (
                    (event.key === 'Enter' && !event.shiftKey) ||
                    event.key === 'Tab'
                  ) {
                    event.preventDefault();
                    const cmd = slashTrigger.commands[activeSlashIdx];
                    if (cmd) executeSlashCommand(cmd);
                    return;
                  }
                  if (event.key === 'Escape') {
                    event.preventDefault();
                    setDraft('');
                    return;
                  }
                }
                if (mentionTrigger) {
                  if (mentionResults.length > 0) {
                    if (event.key === 'ArrowDown') {
                      event.preventDefault();
                      setMentionIndex(
                        (idx) => (idx + 1) % mentionResults.length,
                      );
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
                    if (
                      (event.key === 'Enter' && !event.shiftKey) ||
                      event.key === 'Tab'
                    ) {
                      event.preventDefault();
                      const candidate = mentionResults[activeMentionIdx];
                      if (candidate) insertMention(candidate.path);
                      return;
                    }
                  }
                  if (event.key === 'Escape') {
                    event.preventDefault();
                    setDismissedMentionKey(mentionTriggerKey);
                    return;
                  }
                }
                if (event.key === 'Escape') {
                  event.currentTarget.blur();
                  return;
                }
                if (
                  event.key === 'Enter' &&
                  !event.shiftKey &&
                  (sendShortcut === 'enter'
                    ? !event.ctrlKey && !event.metaKey
                    : event.ctrlKey || event.metaKey)
                ) {
                  event.preventDefault();
                  saveMessage();
                }
              }}
            />

            <footer ref={composerMenuRef} className="v22-composer__footer">
              <div className="v22-composer__controls">
                <button
                  type="button"
                  className={
                    'v22-chip-btn' +
                    (openMenu === 'mode' ? ' v22-chip-btn--open' : '') +
                    (effectivePermMode === 'workspace_write'
                      ? ' v22-chip-btn--ask'
                      : '')
                  }
                  aria-label="权限档位"
                  aria-haspopup="menu"
                  aria-expanded={openMenu === 'mode'}
                  disabled={workspaceReadOnly || isRunActive}
                  title={
                    workspaceReadOnly
                      ? '只读工作区锁定为只读'
                      : '切换只读或写入前询问'
                  }
                  onClick={() => {
                    setOpenMenu(openMenu === 'mode' ? null : 'mode');
                  }}
                >
                  <V22Icon
                    name={
                      effectivePermMode === 'workspace_write' ? 'shield' : 'eye'
                    }
                    size={12}
                  />
                  <span>
                    {effectivePermMode === 'workspace_write'
                      ? '写入前询问'
                      : '只读'}
                  </span>
                  {!workspaceReadOnly ? (
                    <V22Icon name="down" size={10} />
                  ) : null}
                </button>

                {candidates.length > 0 || materialsLoadFailed ? (
                  <button
                    type="button"
                    className={
                      'v22-chip-btn' +
                      (openMenu === 'files' ? ' v22-chip-btn--open' : '')
                    }
                    aria-label={
                      effectivePermMode === 'workspace_write'
                        ? '选择写入目标文件'
                        : '选择参考文件'
                    }
                    aria-haspopup="menu"
                    aria-expanded={openMenu === 'files'}
                    disabled={isRunActive}
                    onClick={() => {
                      setOpenMenu(openMenu === 'files' ? null : 'files');
                    }}
                  >
                    <V22Icon name="file" size={12} />
                    <span>
                      {materialsLoadFailed
                        ? '材料加载失败'
                        : effectivePermMode === 'workspace_write'
                          ? writeTargetPath
                            ? `目标 ${writeTargetPath.split('/').pop() ?? writeTargetPath}`
                            : '选择目标'
                          : `材料 ${String(selectedPaths?.length ?? 0)}/${String(candidates.length)}`}
                    </span>
                    <V22Icon name="down" size={10} />
                  </button>
                ) : null}

                {openMenu === 'mode' ? (
                  <div
                    role="menu"
                    aria-label="权限档位"
                    className="v22-composer-menu"
                  >
                    <button
                      type="button"
                      role="menuitemradio"
                      aria-checked={effectivePermMode === 'read_only'}
                      className="v22-composer-menu__item"
                      onClick={() => {
                        setPermMode('read_only');
                        setOpenMenu(null);
                      }}
                    >
                      <V22Icon name="eye" size={13} />
                      <span>只读</span>
                      <span className="v22-composer-menu__hint">
                        仅读取与分析
                      </span>
                    </button>
                    <button
                      type="button"
                      role="menuitemradio"
                      aria-checked={effectivePermMode === 'workspace_write'}
                      className="v22-composer-menu__item"
                      onClick={() => {
                        setPermMode('workspace_write');
                        setOpenMenu(null);
                      }}
                    >
                      <V22Icon name="shield" size={13} />
                      <span>写入前询问</span>
                      <span className="v22-composer-menu__hint">
                        修改前逐次确认（≤64 KiB）
                      </span>
                    </button>
                  </div>
                ) : null}

                {openMenu === 'files' ? (
                  <div
                    role="menu"
                    aria-label="外发材料选择"
                    className="v22-composer-menu v22-composer-menu--files"
                  >
                    {materialsLoadFailed ? (
                      <p role="alert" className="v22-composer-popover__empty">
                        读取可选文件失败，请稍后重试。
                      </p>
                    ) : (
                      candidates.map((item) => {
                        const oversized =
                          effectivePermMode === 'workspace_write' &&
                          item.bytes > EGRESS_FILE_BYTES;
                        const checked =
                          effectivePermMode === 'workspace_write'
                            ? writeTargetPath === item.path
                            : (selectedPaths?.includes(item.path) ?? false);
                        return (
                          <button
                            key={item.path}
                            type="button"
                            role={
                              effectivePermMode === 'workspace_write'
                                ? 'menuitemradio'
                                : 'menuitemcheckbox'
                            }
                            aria-checked={checked}
                            disabled={oversized}
                            className="v22-composer-menu__item"
                            onClick={() => {
                              if (effectivePermMode === 'workspace_write') {
                                setWriteTargetPath(item.path);
                                setOpenMenu(null);
                              } else {
                                setSelectedPaths((prev) => {
                                  const list = prev ?? [];
                                  return list.includes(item.path)
                                    ? list.filter(
                                        (entry) => entry !== item.path,
                                      )
                                    : [...list, item.path];
                                });
                              }
                            }}
                          >
                            <V22Icon
                              name={checked ? 'check' : 'file'}
                              size={12}
                            />
                            <span className="v22-composer-menu__path">
                              {item.path}
                            </span>
                            <span className="v22-composer-menu__hint">
                              {item.bytes} B{oversized ? ' (超 64 KiB)' : ''}
                            </span>
                          </button>
                        );
                      })
                    )}
                  </div>
                ) : null}
              </div>

              <div className="v22-composer__submit">
                <span className="metadata v22-composer__hint">
                  {limited
                    ? '消息已满 100 条，请新建会话'
                    : sendShortcut === 'enter'
                      ? 'Enter 保存'
                      : 'Ctrl+Enter 保存'}
                </span>

                <button
                  type="button"
                  className={
                    'v22-context-ring' +
                    (contextRing.warn ? ' v22-context-ring--warn' : '')
                  }
                  aria-label={`上下文占用 ${String(contextRing.percent)}%`}
                  title={`上下文占用 ${String(contextRing.percent)}% · 点击打开上下文面板`}
                  onClick={() => {
                    onOpenInspectorPanel('context');
                  }}
                >
                  <svg
                    width="18"
                    height="18"
                    viewBox="0 0 18 18"
                    aria-hidden="true"
                    className="v22-context-ring__svg"
                  >
                    <circle
                      cx="9"
                      cy="9"
                      r={ringRadius}
                      fill="none"
                      stroke="var(--pioneer-border)"
                      strokeWidth="2"
                    />
                    <circle
                      cx="9"
                      cy="9"
                      r={ringRadius}
                      fill="none"
                      stroke={
                        contextRing.warn
                          ? 'var(--hazel-berry)'
                          : 'var(--hazel-navy)'
                      }
                      strokeOpacity={contextRing.warn ? 1 : 0.72}
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeDasharray={ringCircumference}
                      strokeDashoffset={
                        ringCircumference * (1 - contextRing.percent / 100)
                      }
                    />
                  </svg>
                  <span>{contextRing.percent}%</span>
                </button>

                {isRunActive ? (
                  <button
                    type="button"
                    className="v22-btn v22-btn--outline v22-btn--sm"
                    title={stopping ? '正在停止运行' : '停止当前运行'}
                    disabled={stopping}
                    onClick={() => {
                      if (run.revision === null) return;
                      void runViews.stop({
                        sessionId: session.id,
                        projectId: session.project.id,
                        revision: run.revision,
                      });
                    }}
                  >
                    <V22Icon name="stop" size={12} />
                    <span>{stopping ? '停止中…' : '停止'}</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    className="v22-btn v22-btn--outline v22-btn--sm"
                    title={
                      effectivePermMode === 'workspace_write'
                        ? '发起写入授权请求'
                        : '发起只读运行'
                    }
                    disabled={
                      !materialsLoaded ||
                      (!session.draft.trim() && session.messages.length === 0)
                    }
                    onClick={invokeRunFromComposer}
                  >
                    <V22Icon name="send" size={12} />
                    <span>
                      {effectivePermMode === 'workspace_write'
                        ? '请求写入'
                        : '发起运行'}
                    </span>
                  </button>
                )}

                <button
                  type="submit"
                  className="button button--primary v22-save-btn"
                  disabled={!session.draft.trim() || limited}
                >
                  保存到会话
                </button>
              </div>
            </footer>
          </form>
        </div>
      </div>
    </section>
  );
}
