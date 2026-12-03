import type {
  DemoAgentBlock,
  DemoBlock,
  DemoContextItem,
  DemoDividerBlock,
  DemoEnvironment,
  DemoGrant,
  DemoLogEntry,
  DemoModelId,
  DemoNoticeBlock,
  DemoPermissionBlock,
  DemoPermissionMode,
  DemoRunBlock,
  DemoRunStep,
  DemoScenarioId,
  DemoSession,
  DemoSpeed,
  DemoState,
  DemoTerminalEntry,
  DemoToast,
  DemoUserBlock,
  DemoWorkspace,
  NavEntry,
  RightPanelSurfaceKind,
} from './types';
import type { DemoRunbook, InitialExhibitionStateOptions } from './scenarios';
import {
  ALLOWED_TERMINAL_COMMANDS,
  GENERIC_RUNBOOK,
  SCENARIO_DEFINITIONS,
  SUPPORTED_SLASH_COMMANDS,
  cloneDiffFiles,
  clonePreview,
  createBlankRunSteps,
  createChecks,
  createInitialExhibitionState,
  fullTextFor,
  getRunbook,
  projectCodeForWorkspace,
  resolveEnvHostLabel,
  segmentBoundaries,
} from './scenarios';

export {
  ALLOWED_TERMINAL_COMMANDS,
  SCENARIO_DEFINITIONS,
  SNOOZE_PRESET_LABELS,
  SUPPORTED_SLASH_COMMANDS,
  createInitialDemoState,
  createInitialExhibitionState,
  type InitialExhibitionStateOptions,
} from './scenarios';

export type DemoAction =
  | { type: 'GO_HOME' }
  | { type: 'OPEN_THREAD'; sessionId: string }
  | { type: 'NAV_BACK' }
  | { type: 'NAV_FORWARD' }
  | { type: 'TOGGLE_SIDEBAR' }
  | { type: 'TOGGLE_WORKSPACE_COLLAPSE'; workspaceId: string }
  | { type: 'SET_SIDEBAR_SEARCH'; query: string }
  | { type: 'TOGGLE_SIDEBAR_GROUPING' }
  | { type: 'TOGGLE_SNOOZED_SECTION' }
  | { type: 'TOGGLE_SETTLED_SECTION' }
  | { type: 'EXPAND_SETTLED_LIST'; step?: number }
  | {
      type: 'SNOOZE_SESSION';
      sessionId?: string;
      snoozeLabel?: string;
    }
  | { type: 'UNSNOOZE_SESSION'; sessionId?: string }
  | { type: 'SETTLE_SESSION'; sessionId?: string }
  | { type: 'UNSETTLE_SESSION'; sessionId?: string }
  | { type: 'UNDO_TRIAGE' }
  | { type: 'DISMISS_UNDO' }
  | {
      type: 'OPEN_RIGHT_SURFACE';
      surface: RightPanelSurfaceKind;
      sessionId?: string;
    }
  | {
      type: 'CLOSE_RIGHT_SURFACE';
      surface: RightPanelSurfaceKind;
      sessionId?: string;
    }
  | {
      type: 'SET_ACTIVE_RIGHT_SURFACE';
      surface: RightPanelSurfaceKind;
      sessionId?: string;
    }
  | {
      type: 'TOGGLE_RIGHT_PANEL';
      surface?: RightPanelSurfaceKind;
      sessionId?: string;
    }
  | { type: 'TOGGLE_RIGHT_PANEL_MAXIMIZE'; sessionId?: string }
  | { type: 'SET_RIGHT_PANEL_WIDTH'; width: number; sessionId?: string }
  | { type: 'TOGGLE_TERMINAL'; sessionId?: string }
  | { type: 'SET_TERMINAL_HEIGHT'; height: number; sessionId?: string }
  | {
      type: 'SET_ENVIRONMENT';
      environment: DemoEnvironment;
      sessionId?: string;
    }
  | {
      type: 'CREATE_SESSION';
      workspaceId?: string;
      title?: string;
      scenarioId?: DemoScenarioId;
    }
  | { type: 'RENAME_SESSION'; sessionId: string; title: string }
  | {
      type: 'FORK_FROM_MESSAGE';
      sessionId: string;
      messageIndex: number;
      title?: string;
    }
  | { type: 'SELECT_WORKSPACE'; workspaceId: string }
  | { type: 'TOGGLE_PIN_WORKSPACE'; workspaceId: string }
  | { type: 'TOGGLE_READONLY_WORKSPACE'; workspaceId: string }
  | { type: 'SET_LIBRARY_QUERY'; query: string }
  | { type: 'SEND_MESSAGE'; text: string; sessionId?: string }
  | { type: 'UPDATE_DRAFT'; draft: string; sessionId?: string }
  | { type: 'PLAY_SCENARIO'; scenarioId: DemoScenarioId }
  | { type: 'TICK_STREAM' }
  | {
      type: 'DECIDE_PERMISSION';
      permissionId: string;
      decision: 'once' | 'session' | 'deny' | 'recheck';
      sessionId?: string;
    }
  | { type: 'STOP_RUN'; sessionId?: string }
  | {
      type: 'SET_PERMISSION_MODE';
      mode: DemoPermissionMode;
      sessionId?: string;
    }
  | { type: 'SET_MODEL'; model: DemoModelId; sessionId?: string }
  | { type: 'TOGGLE_CONTEXT_ITEM'; itemId: string; sessionId?: string }
  | { type: 'REVOKE_GRANT'; grantId: string; sessionId?: string }
  | { type: 'RUN_TERMINAL_COMMAND'; command: string; sessionId?: string }
  | { type: 'START_AUTO_VERIFY'; sessionId?: string }
  | { type: 'TICK_VERIFY'; sessionId?: string }
  | { type: 'TOGGLE_MANUAL_CHECK'; checkId: string; sessionId?: string }
  | { type: 'CONFIRM_DELIVER'; sessionId?: string }
  | { type: 'TOGGLE_RUN_CARD'; blockId: string; sessionId?: string }
  | { type: 'SET_ACTIVE_DIFF_FILE'; path: string | null; sessionId?: string }
  | { type: 'SET_DEMO_SPEED'; speed: DemoSpeed }
  | { type: 'SET_MOTION'; motion: 'system' | 'reduce' }
  | { type: 'SET_SEND_SHORTCUT'; shortcut: 'ctrl-enter' | 'enter' }
  | { type: 'DISMISS_TOAST'; toastId: string }
  | { type: 'RESET_ALL'; options?: InitialExhibitionStateOptions };

const DEMO_EPOCH_MS = Date.UTC(2026, 11, 9, 9, 0, 0);
const HOUR_MS = 60 * 60 * 1000;

const SNOOZE_OFFSETS_MS: Record<string, number> = {
  '1 小时后': HOUR_MS,
  '今天 18:00': 9 * HOUR_MS,
  '明天 09:00': 24 * HOUR_MS,
  '22 小时': 22 * HOUR_MS,
};

const timestampFor = (counter: number): string =>
  new Date(DEMO_EPOCH_MS + counter * 1000).toISOString();

const clockFor = (counter: number): number => DEMO_EPOCH_MS + counter * 1000;

const computeSnoozedUntilIso = (counter: number, label: string): string => {
  const offsetMs = SNOOZE_OFFSETS_MS[label] ?? HOUR_MS;
  return new Date(clockFor(counter) + offsetMs).toISOString();
};

const clamp = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, value));

const workspaceFor = (
  state: DemoState,
  workspaceId: string,
): DemoWorkspace | undefined =>
  state.workspaces.find((workspace) => workspace.id === workspaceId);

const sessionFor = (
  state: DemoState,
  sessionId: string,
): DemoSession | undefined =>
  state.sessions.find((session) => session.id === sessionId);

export const getActiveSessionId = (state: DemoState): string | null => {
  if (
    state.activeView === 'thread' &&
    state.activeSessionId !== null &&
    sessionFor(state, state.activeSessionId) !== undefined
  ) {
    return state.activeSessionId;
  }
  return null;
};

export const getActiveSession = (state: DemoState): DemoSession | undefined => {
  const id = getActiveSessionId(state);
  return id ? sessionFor(state, id) : undefined;
};

export const canGoBack = (state: DemoState): boolean =>
  state.navHistoryIndex > 0;

export const canGoForward = (state: DemoState): boolean =>
  state.navHistoryIndex >= 0 &&
  state.navHistoryIndex < state.navHistory.length - 1;

const resolveTargetSession = (
  state: DemoState,
  explicitSessionId?: string,
): DemoSession | undefined => {
  if (explicitSessionId !== undefined) {
    return sessionFor(state, explicitSessionId);
  }
  return getActiveSession(state);
};

const sameNavEntry = (left: NavEntry, right: NavEntry): boolean => {
  if (left.view !== right.view) return false;
  if (left.view === 'home') return true;
  return right.view === 'thread' && left.sessionId === right.sessionId;
};

const applyNavEntry = (
  state: DemoState,
  entry: NavEntry,
  navHistory: NavEntry[],
  navHistoryIndex: number,
): DemoState => {
  if (entry.view === 'home') {
    return {
      ...state,
      activeView: 'home',
      activeSessionId: null,
      navHistory,
      navHistoryIndex,
    };
  }
  const session = sessionFor(state, entry.sessionId);
  if (!session) {
    return {
      ...state,
      activeView: 'home',
      activeSessionId: null,
      navHistory,
      navHistoryIndex,
    };
  }
  return {
    ...state,
    activeView: 'thread',
    activeSessionId: session.id,
    selectedWorkspaceId: session.workspaceId,
    navHistory,
    navHistoryIndex,
  };
};

const pushNavigation = (state: DemoState, entry: NavEntry): DemoState => {
  if (
    entry.view === 'thread' &&
    sessionFor(state, entry.sessionId) === undefined
  ) {
    return state;
  }
  const current = state.navHistory[state.navHistoryIndex];
  if (current && sameNavEntry(current, entry)) {
    return applyNavEntry(state, entry, state.navHistory, state.navHistoryIndex);
  }
  const truncated = state.navHistory.slice(0, state.navHistoryIndex + 1);
  const nextHistory = [...truncated, entry];
  return applyNavEntry(state, entry, nextHistory, nextHistory.length - 1);
};

const updateSession = (
  state: DemoState,
  sessionId: string,
  updater: (session: DemoSession) => DemoSession,
): DemoState => ({
  ...state,
  sessions: state.sessions.map((session) =>
    session.id === sessionId ? updater(session) : session,
  ),
});

const buildToast = (
  state: DemoState,
  text: string,
  tone: DemoToast['tone'],
): { toast: DemoToast; state: DemoState } => {
  const id = `toast-${String(state.nextIdCounter)}`;
  return {
    toast: { id, text, tone },
    state: { ...state, nextIdCounter: state.nextIdCounter + 1 },
  };
};

const appendToast = (
  state: DemoState,
  text: string,
  tone: DemoToast['tone'],
): DemoState => {
  const built = buildToast(state, text, tone);
  return { ...built.state, toasts: [...built.state.toasts, built.toast] };
};

const createBlankSession = (
  workspace: DemoWorkspace,
  title: string,
  id: string,
): DemoSession => ({
  id,
  workspaceId: workspace.id,
  projectCode: projectCodeForWorkspace(workspace.id),
  envHostLabel: resolveEnvHostLabel('local', workspace.readOnly),
  title,
  customTitle: false,
  branchOrigin: null,
  triageState: 'active',
  snoozedUntil: null,
  snoozeLabel: null,
  updatedAtLabel: '刚刚',
  phase: 'empty',
  model: 'Claude Sonnet 5.5',
  permMode: workspace.readOnly ? 'read' : 'ask',
  blocks: [],
  draft: '',
  queuedFollowUps: [],
  stepCursor: 0,
  totalSteps: 0,
  contextUsagePct: 0,
  environment: 'local',
  rightPanelOpen: false,
  rightPanelTabs: [],
  activeRightPanelTab: null,
  rightPanelWidth: 440,
  rightPanelMaximized: false,
  termOpen: false,
  termHeight: 220,
  contextItems: [],
  grants: [],
  diffFiles: [],
  activeDiffPath: null,
  preview: null,
  checks: [],
  manualConfirmed: false,
  deliveredVersion: 0,
  logs: [],
  terminalHistory: [],
  needsYouReason: null,
  lastActivityLabel: '新建会话',
});

const isModificationRequest = (text: string): boolean => {
  const pattern =
    /(修改|修复|写入|编辑|删除|新增|重构|实现|补丁|更新|替换|apply|edit|write|delete)/i;
  return pattern.test(text);
};

const fileChipsFor = (runbook: DemoRunbook, textLength: number): string[] => {
  const chips: string[] = [];
  let cursor = 0;
  for (const segment of runbook.segments) {
    cursor += segment.text.length;
    if (cursor > textLength) break;
    for (const chip of segment.fileChips ?? []) {
      if (!chips.includes(chip)) chips.push(chip);
    }
  }
  return chips;
};

const TERMINAL_OUTPUTS: Record<string, string> = {
  'pnpm check':
    '（离线演示）命令已通过白名单校验，未启动真实进程。\n契约、原型与 E2E 检查按脚本回放通过。',
  'pnpm exhibition:verify':
    '展览构建隔离校验通过：演示脚本与假数据没有进入工程构建。',
  'pnpm test:contract': '契约测试通过：共享契约与 reducer 状态投影一致。',
  'git status':
    'On branch readonly-audit\nnothing to commit, working tree clean',
  help: `允许的命令：${ALLOWED_TERMINAL_COMMANDS.join('、')}`,
};

const terminalResponse = (
  command: string,
): { status: DemoTerminalEntry['status']; output: string } => {
  const allowed = TERMINAL_OUTPUTS[command];
  if (allowed !== undefined) {
    return { status: command === 'help' ? 'info' : 'ok', output: allowed };
  }
  const destructive = /^(rm|del|format|rd|shutdown|git push|git reset)/i.test(
    command,
  );
  const suffix = destructive
    ? '\n该命令可能删除文件或改写远端历史，只读巡检不会执行。'
    : '';
  return {
    status: 'blocked',
    output: `已拒绝：命令「${command}」不在离线演示的白名单内。${suffix}\n允许的命令：${ALLOWED_TERMINAL_COMMANDS.join('、')}`,
  };
};

const startScenarioSession = (
  session: DemoSession,
  runbook: DemoRunbook,
  workspaceReadOnly: boolean,
  startingCounter: number,
): { session: DemoSession; counter: number } => {
  let counter = startingCounter;
  const userBlock: DemoUserBlock = {
    id: `user-${String(counter)}`,
    kind: 'user',
    text: runbook.prompt,
    createdAt: timestampFor(counter),
  };
  counter += 1;
  const agentBlock: DemoAgentBlock = {
    id: `agent-${String(counter)}`,
    kind: 'agent',
    model: runbook.model,
    text: '',
    fullText: fullTextFor(runbook),
    streaming: true,
    fileChips: [],
    createdAt: timestampFor(counter),
  };
  counter += 1;
  const runBlock: DemoRunBlock = {
    id: `run-${String(counter)}`,
    kind: 'run',
    runId: `run-${String(counter)}`,
    title: runbook.title,
    steps: createBlankRunSteps(runbook),
    collapsed: true,
  };
  counter += 1;
  const keepReadPerm = workspaceReadOnly || session.permMode === 'read';
  const environment = workspaceReadOnly ? 'local' : runbook.drawer.environment;
  const nextSession: DemoSession = {
    ...session,
    title: session.customTitle ? session.title : runbook.title,
    triageState: 'active',
    snoozedUntil: null,
    snoozeLabel: null,
    updatedAtLabel: '刚刚',
    phase: 'running',
    model: runbook.model,
    permMode: keepReadPerm ? 'read' : runbook.permMode,
    scenarioId:
      runbook.scenarioId === 'generic' ? undefined : runbook.scenarioId,
    blocks: [userBlock, agentBlock, runBlock],
    draft: '',
    queuedFollowUps: [],
    stepCursor: 0,
    totalSteps: runbook.steps.length,
    contextUsagePct: 16,
    environment,
    envHostLabel: resolveEnvHostLabel(environment, workspaceReadOnly),
    rightPanelOpen: runbook.drawer.rightPanelOpen,
    rightPanelTabs: [...runbook.drawer.rightPanelTabs],
    activeRightPanelTab: runbook.drawer.activeRightPanelTab,
    rightPanelWidth: runbook.drawer.rightPanelWidth,
    rightPanelMaximized: runbook.drawer.rightPanelMaximized,
    termOpen: runbook.drawer.termOpen,
    termHeight: runbook.drawer.termHeight,
    diffFiles: [],
    activeDiffPath: null,
    preview: null,
    checks: [],
    manualConfirmed: false,
    deliveredVersion: 0,
    logs: [
      {
        time: '09:00',
        level: 'info',
        text: `剧本已启动：${runbook.title}`,
      },
    ],
    needsYouReason: null,
    lastActivityLabel: '运行中',
  };
  return { session: nextSession, counter };
};

const setStepStatus = (
  steps: DemoRunStep[],
  completed: number,
  intercepted: boolean,
): DemoRunStep[] =>
  steps.map((step, index) => {
    let status: DemoRunStep['status'] = 'pending';
    if (index < completed) status = 'done';
    else if (index === completed) status = intercepted ? 'waiting' : 'running';
    return { ...step, status };
  });

const tickSession = (
  session: DemoSession,
  speed: DemoSpeed,
  startingCounter: number,
): { session: DemoSession; counter: number } => {
  let counter = startingCounter;
  const runbook = session.scenarioId
    ? getRunbook(session.scenarioId)
    : GENERIC_RUNBOOK;
  if (!runbook) return { session, counter };

  const streamIndex = session.blocks.findLastIndex(
    (block) => block.kind === 'agent' && block.streaming === true,
  );
  const streamBlock =
    streamIndex >= 0 ? session.blocks[streamIndex] : undefined;
  if (streamBlock?.kind !== 'agent') {
    return { session, counter };
  }

  const chunk = speed === 'slow' ? 6 : speed === 'fast' ? 26 : 12;
  const fullText = fullTextFor(runbook);
  const boundaries = segmentBoundaries(runbook);
  const permission = runbook.permission;
  const hasPermissionBlock = session.blocks.some(
    (block) => block.kind === 'permission',
  );
  const hasSessionGrant = session.grants.some(
    (grant) => grant.mode === 'session',
  );
  const needsPermission =
    permission !== undefined &&
    session.permMode === 'ask' &&
    !hasPermissionBlock &&
    !hasSessionGrant;
  const permissionPrefix =
    permission !== undefined
      ? (boundaries[permission.atStep - 1] ?? fullText.length)
      : null;

  const previousLength = streamBlock.text.length;
  let nextLength = Math.min(fullText.length, previousLength + chunk);
  let intercepted = false;
  if (
    needsPermission &&
    permissionPrefix !== null &&
    nextLength >= permissionPrefix
  ) {
    nextLength = permissionPrefix;
    intercepted = true;
  }

  const completed = boundaries.filter(
    (boundary) => boundary <= nextLength,
  ).length;
  const nextText = fullText.slice(0, nextLength);
  const fileChips = fileChipsFor(runbook, nextLength);

  const runIndex = session.blocks.findLastIndex(
    (block) => block.kind === 'run',
  );
  const runBlock = runIndex >= 0 ? session.blocks[runIndex] : undefined;
  const updatedSteps =
    runBlock?.kind === 'run'
      ? setStepStatus(runBlock.steps, completed, intercepted)
      : null;

  let blocks: DemoBlock[] = session.blocks.map((block, index) => {
    if (index === streamIndex && block.kind === 'agent') {
      return {
        ...block,
        text: nextText,
        streaming: !intercepted && nextLength < fullText.length,
        fileChips,
      };
    }
    if (index === runIndex && block.kind === 'run' && updatedSteps) {
      return { ...block, steps: updatedSteps };
    }
    return block;
  });

  let phase = session.phase;
  let needsYouReason = session.needsYouReason;
  let lastActivityLabel = session.lastActivityLabel;

  if (intercepted && permission) {
    const permissionId = `perm-${session.id}-${String(counter)}`;
    counter += 1;
    const permissionBlock: DemoPermissionBlock = {
      id: permissionId,
      kind: 'permission',
      permissionId,
      operation: permission.operation,
      target: permission.target,
      scope: permission.scope,
      expiry: permission.expiry,
      reason: permission.reason,
      status: 'open',
    };
    blocks = [...blocks, permissionBlock];
    phase = 'permission';
    needsYouReason = `等待你批准 ${permission.operation}`;
    lastActivityLabel = '等待授权';
  }

  const complete =
    !intercepted &&
    nextLength >= fullText.length &&
    completed >= runbook.steps.length;

  let diffFiles = session.diffFiles;
  let activeDiffPath = session.activeDiffPath;
  let preview = session.preview;
  let checks = session.checks;
  let logs = session.logs;

  if (complete) {
    blocks = [
      ...blocks,
      ...runbook.notices.map((notice, index): DemoNoticeBlock => ({
        id: `notice-${String(counter)}-${String(index)}`,
        kind: 'notice',
        tone: notice.tone,
        title: notice.title,
        text: notice.text,
        createdAt: timestampFor(counter + index),
      })),
    ];
    counter += runbook.notices.length;
    phase = 'applied';
    needsYouReason = session.needsYouReason ?? '结果已就绪，可进行验收';
    lastActivityLabel = '待验收';
    diffFiles = session.diffFiles.length
      ? session.diffFiles
      : cloneDiffFiles(runbook.diffs);
    activeDiffPath = session.activeDiffPath ?? runbook.diffs[0]?.path ?? null;
    preview = session.preview ?? clonePreview(runbook.preview);
    checks = session.checks.length ? session.checks : createChecks(runbook);
    logs = [
      ...session.logs,
      ...runbook.logs.map((entry): DemoLogEntry => ({
        time: entry.time,
        level: entry.level,
        text: entry.text,
      })),
    ];
  }

  return {
    session: {
      ...session,
      phase,
      needsYouReason,
      lastActivityLabel,
      blocks,
      stepCursor: complete ? runbook.steps.length : completed,
      totalSteps: runbook.steps.length,
      contextUsagePct: Math.min(
        88,
        Math.max(session.contextUsagePct, 18 + completed * 4),
      ),
      diffFiles,
      activeDiffPath,
      preview,
      checks,
      logs,
    },
    counter,
  };
};

const tickSessionVerify = (session: DemoSession): DemoSession => {
  if (session.checks.length === 0) return session;
  let advanced = false;
  const checks = session.checks.map((check) => {
    if (!advanced && check.kind === 'auto' && check.status === 'running') {
      advanced = true;
      return { ...check, status: 'pass' as const };
    }
    return check;
  });
  const allPass = checks.every((check) => check.status === 'pass');
  return {
    ...session,
    checks,
    phase:
      session.phase === 'delivered'
        ? session.phase
        : allPass
          ? 'verified'
          : 'verifying',
    lastActivityLabel: allPass ? '验收通过' : '自动验收中',
  };
};

const openSurfaceOnSession = (
  session: DemoSession,
  surface: RightPanelSurfaceKind,
): DemoSession => {
  const rightPanelTabs = session.rightPanelTabs.includes(surface)
    ? session.rightPanelTabs
    : [...session.rightPanelTabs, surface];
  return {
    ...session,
    rightPanelOpen: true,
    rightPanelTabs,
    activeRightPanelTab: surface,
  };
};

const handleSlashCommand = (
  state: DemoState,
  session: DemoSession,
  command: string,
): DemoState => {
  const sessionId = session.id;
  const clearDraft = (next: DemoState): DemoState =>
    updateSession(next, sessionId, (current) => ({ ...current, draft: '' }));

  switch (command) {
    case '/改动':
      return clearDraft(
        exhibitionDemoReducer(state, {
          type: 'OPEN_RIGHT_SURFACE',
          surface: 'diff',
          sessionId,
        }),
      );
    case '/预览':
    case '/产物':
      return clearDraft(
        exhibitionDemoReducer(state, {
          type: 'OPEN_RIGHT_SURFACE',
          surface: 'preview',
          sessionId,
        }),
      );
    case '/验收':
      return clearDraft(
        exhibitionDemoReducer(state, {
          type: 'OPEN_RIGHT_SURFACE',
          surface: 'deliver',
          sessionId,
        }),
      );
    case '/日志':
      return clearDraft(
        exhibitionDemoReducer(state, {
          type: 'OPEN_RIGHT_SURFACE',
          surface: 'logs',
          sessionId,
        }),
      );
    case '/上下文':
      return clearDraft(
        exhibitionDemoReducer(state, {
          type: 'OPEN_RIGHT_SURFACE',
          surface: 'context',
          sessionId,
        }),
      );
    case '/能力':
      return clearDraft(
        exhibitionDemoReducer(state, {
          type: 'OPEN_RIGHT_SURFACE',
          surface: 'capabilities',
          sessionId,
        }),
      );
    case '/终端':
      return updateSession(state, sessionId, (current) => ({
        ...current,
        termOpen: true,
        draft: '',
      }));
    case '/只读':
      return clearDraft(
        exhibitionDemoReducer(state, {
          type: 'SET_PERMISSION_MODE',
          mode: 'read',
          sessionId,
        }),
      );
    case '/写入前询问':
      return clearDraft(
        exhibitionDemoReducer(state, {
          type: 'SET_PERMISSION_MODE',
          mode: 'ask',
          sessionId,
        }),
      );
    case '/自动':
      return clearDraft(
        exhibitionDemoReducer(state, {
          type: 'SET_PERMISSION_MODE',
          mode: 'auto',
          sessionId,
        }),
      );
    case '/分叉': {
      const lastUserIndex = session.blocks.findLastIndex(
        (block) => block.kind === 'user',
      );
      const messageIndex = lastUserIndex >= 0 ? lastUserIndex : 0;
      return clearDraft(
        exhibitionDemoReducer(state, {
          type: 'FORK_FROM_MESSAGE',
          sessionId,
          messageIndex,
        }),
      );
    }
    default:
      return appendToast(
        state,
        `未识别的命令：${command}。可用命令：${SUPPORTED_SLASH_COMMANDS.join('、')}`,
        'warn',
      );
  }
};

export function exhibitionDemoReducer(
  state: DemoState,
  action: DemoAction,
): DemoState {
  switch (action.type) {
    case 'GO_HOME': {
      return pushNavigation(state, { view: 'home' });
    }
    case 'OPEN_THREAD': {
      return pushNavigation(state, {
        view: 'thread',
        sessionId: action.sessionId,
      });
    }
    case 'NAV_BACK': {
      if (!canGoBack(state)) return state;
      const nextIndex = state.navHistoryIndex - 1;
      const entry = state.navHistory[nextIndex];
      if (!entry) return state;
      return applyNavEntry(state, entry, state.navHistory, nextIndex);
    }
    case 'NAV_FORWARD': {
      if (!canGoForward(state)) return state;
      const nextIndex = state.navHistoryIndex + 1;
      const entry = state.navHistory[nextIndex];
      if (!entry) return state;
      return applyNavEntry(state, entry, state.navHistory, nextIndex);
    }
    case 'TOGGLE_SIDEBAR': {
      return { ...state, sidebarCollapsed: !state.sidebarCollapsed };
    }
    case 'TOGGLE_WORKSPACE_COLLAPSE': {
      if (workspaceFor(state, action.workspaceId) === undefined) return state;
      const collapsed = state.collapsedWorkspaceIds.includes(
        action.workspaceId,
      );
      const collapsedWorkspaceIds = collapsed
        ? state.collapsedWorkspaceIds.filter((id) => id !== action.workspaceId)
        : [...state.collapsedWorkspaceIds, action.workspaceId];
      return { ...state, collapsedWorkspaceIds };
    }
    case 'SET_SIDEBAR_SEARCH': {
      return { ...state, sidebarSearch: action.query };
    }
    case 'TOGGLE_SIDEBAR_GROUPING': {
      return { ...state, sidebarGroupByProject: !state.sidebarGroupByProject };
    }
    case 'TOGGLE_SNOOZED_SECTION': {
      return {
        ...state,
        snoozedSectionExpanded: !state.snoozedSectionExpanded,
      };
    }
    case 'TOGGLE_SETTLED_SECTION': {
      return {
        ...state,
        settledSectionExpanded: !state.settledSectionExpanded,
      };
    }
    case 'EXPAND_SETTLED_LIST': {
      const step = Math.max(1, action.step ?? 6);
      return {
        ...state,
        settledVisibleLimit: state.settledVisibleLimit + step,
      };
    }
    case 'SNOOZE_SESSION': {
      const session = resolveTargetSession(state, action.sessionId);
      if (!session) return state;
      const trimmedLabel = action.snoozeLabel?.trim();
      const label =
        trimmedLabel !== undefined && trimmedLabel.length > 0
          ? trimmedLabel
          : '1 小时后';
      const counter = state.nextIdCounter;
      const snoozedUntil = computeSnoozedUntilIso(counter, label);
      const undoTriage = {
        label: `已暂缓（${label}）`,
        sessionId: session.id,
        previousTriage: session.triageState,
        previousSnoozeLabel: session.snoozeLabel,
      };
      return updateSession(
        {
          ...state,
          undoTriage,
          snoozedSectionExpanded: true,
          nextIdCounter: counter + 1,
        },
        session.id,
        (current) => ({
          ...current,
          triageState: 'snoozed',
          snoozedUntil,
          snoozeLabel: label,
          lastActivityLabel: `已暂缓 · ${label}`,
        }),
      );
    }
    case 'UNSNOOZE_SESSION': {
      const session = resolveTargetSession(state, action.sessionId);
      if (!session) return state;
      const undoTriage = {
        label: '已取消暂缓',
        sessionId: session.id,
        previousTriage: session.triageState,
        previousSnoozeLabel: session.snoozeLabel,
      };
      return updateSession({ ...state, undoTriage }, session.id, (current) => ({
        ...current,
        triageState: 'active',
        snoozedUntil: null,
        snoozeLabel: null,
        lastActivityLabel: '已恢复活跃',
      }));
    }
    case 'SETTLE_SESSION': {
      const session = resolveTargetSession(state, action.sessionId);
      if (!session) return state;
      const undoTriage = {
        label: '已收尾归档',
        sessionId: session.id,
        previousTriage: session.triageState,
        previousSnoozeLabel: session.snoozeLabel,
      };
      return updateSession({ ...state, undoTriage }, session.id, (current) => ({
        ...current,
        triageState: 'settled',
        snoozedUntil: null,
        snoozeLabel: null,
        needsYouReason: null,
        lastActivityLabel: '已收尾',
      }));
    }
    case 'UNSETTLE_SESSION': {
      const session = resolveTargetSession(state, action.sessionId);
      if (!session) return state;
      const undoTriage = {
        label: '已重新打开',
        sessionId: session.id,
        previousTriage: session.triageState,
        previousSnoozeLabel: session.snoozeLabel,
      };
      return updateSession({ ...state, undoTriage }, session.id, (current) => ({
        ...current,
        triageState: 'active',
        snoozedUntil: null,
        snoozeLabel: null,
        lastActivityLabel: '已恢复活跃',
      }));
    }
    case 'UNDO_TRIAGE': {
      const undo = state.undoTriage;
      if (!undo) return state;
      const target = sessionFor(state, undo.sessionId);
      if (!target) return { ...state, undoTriage: null };
      const counter = state.nextIdCounter;
      const restoredSnoozedUntil =
        undo.previousTriage === 'snoozed'
          ? computeSnoozedUntilIso(
              counter,
              undo.previousSnoozeLabel ?? '1 小时后',
            )
          : null;
      return updateSession(
        {
          ...state,
          undoTriage: null,
          nextIdCounter:
            undo.previousTriage === 'snoozed' ? counter + 1 : counter,
        },
        target.id,
        (current) => ({
          ...current,
          triageState: undo.previousTriage,
          snoozeLabel: undo.previousSnoozeLabel,
          snoozedUntil: restoredSnoozedUntil,
          lastActivityLabel:
            undo.previousTriage === 'snoozed'
              ? `已暂缓 · ${undo.previousSnoozeLabel ?? '1 小时后'}`
              : undo.previousTriage === 'settled'
                ? '已收尾'
                : '已恢复',
        }),
      );
    }
    case 'DISMISS_UNDO': {
      if (state.undoTriage === null) return state;
      return { ...state, undoTriage: null };
    }
    case 'OPEN_RIGHT_SURFACE': {
      const session = resolveTargetSession(state, action.sessionId);
      if (!session) return state;
      return updateSession(state, session.id, (current) =>
        openSurfaceOnSession(current, action.surface),
      );
    }
    case 'CLOSE_RIGHT_SURFACE': {
      const session = resolveTargetSession(state, action.sessionId);
      if (!session) return state;
      return updateSession(state, session.id, (current) => {
        const nextTabs = current.rightPanelTabs.filter(
          (tab) => tab !== action.surface,
        );
        if (nextTabs.length === 0) {
          return {
            ...current,
            rightPanelTabs: [],
            activeRightPanelTab: null,
            rightPanelOpen: false,
            rightPanelMaximized: false,
          };
        }
        const nextActive =
          current.activeRightPanelTab === action.surface
            ? (nextTabs[nextTabs.length - 1] ?? null)
            : current.activeRightPanelTab;
        return {
          ...current,
          rightPanelTabs: nextTabs,
          activeRightPanelTab: nextActive,
        };
      });
    }
    case 'SET_ACTIVE_RIGHT_SURFACE': {
      const session = resolveTargetSession(state, action.sessionId);
      if (!session) return state;
      return updateSession(state, session.id, (current) =>
        openSurfaceOnSession(current, action.surface),
      );
    }
    case 'TOGGLE_RIGHT_PANEL': {
      const session = resolveTargetSession(state, action.sessionId);
      if (!session) return state;
      return updateSession(state, session.id, (current) => {
        if (action.surface !== undefined) {
          const shouldClose =
            current.rightPanelOpen &&
            current.activeRightPanelTab === action.surface;
          if (shouldClose) {
            return {
              ...current,
              rightPanelOpen: false,
              rightPanelMaximized: false,
            };
          }
          return openSurfaceOnSession(current, action.surface);
        }
        if (current.rightPanelOpen) {
          return {
            ...current,
            rightPanelOpen: false,
            rightPanelMaximized: false,
          };
        }
        const surface =
          current.activeRightPanelTab ?? current.rightPanelTabs[0] ?? 'diff';
        return openSurfaceOnSession(current, surface);
      });
    }
    case 'TOGGLE_RIGHT_PANEL_MAXIMIZE': {
      const session = resolveTargetSession(state, action.sessionId);
      if (!session) return state;
      return updateSession(state, session.id, (current) => {
        if (!current.rightPanelOpen) {
          const surface =
            current.activeRightPanelTab ?? current.rightPanelTabs[0] ?? 'diff';
          return {
            ...openSurfaceOnSession(current, surface),
            rightPanelMaximized: true,
          };
        }
        return {
          ...current,
          rightPanelMaximized: !current.rightPanelMaximized,
        };
      });
    }
    case 'SET_RIGHT_PANEL_WIDTH': {
      const session = resolveTargetSession(state, action.sessionId);
      if (!session) return state;
      return updateSession(state, session.id, (current) => ({
        ...current,
        rightPanelWidth: clamp(Math.round(action.width), 340, 680),
      }));
    }
    case 'TOGGLE_TERMINAL': {
      const session = resolveTargetSession(state, action.sessionId);
      if (!session) return state;
      return updateSession(state, session.id, (current) => ({
        ...current,
        termOpen: !current.termOpen,
      }));
    }
    case 'SET_TERMINAL_HEIGHT': {
      const session = resolveTargetSession(state, action.sessionId);
      if (!session) return state;
      return updateSession(state, session.id, (current) => ({
        ...current,
        termHeight: clamp(Math.round(action.height), 160, 360),
      }));
    }
    case 'SET_ENVIRONMENT': {
      const session = resolveTargetSession(state, action.sessionId);
      if (!session) return state;
      const workspace = workspaceFor(state, session.workspaceId);
      const readOnly = workspace?.readOnly === true;
      if (readOnly && action.environment !== 'local') {
        return appendToast(
          state,
          '只读工作区固定使用本地沙箱，不支持切换为独立工作树。',
          'warn',
        );
      }
      return updateSession(state, session.id, (current) => ({
        ...current,
        environment: action.environment,
        envHostLabel: resolveEnvHostLabel(action.environment, readOnly),
        lastActivityLabel:
          action.environment === 'worktree'
            ? '环境：独立工作树'
            : '环境：本地沙箱',
      }));
    }
    case 'CREATE_SESSION': {
      const workspaceId = action.workspaceId ?? state.selectedWorkspaceId;
      const workspace = workspaceFor(state, workspaceId);
      if (!workspace) return state;
      let counter = state.nextIdCounter;
      const id = `sess-${String(counter)}`;
      counter += 1;
      const runbook = action.scenarioId
        ? getRunbook(action.scenarioId)
        : undefined;
      let created = createBlankSession(
        workspace,
        action.title ?? runbook?.title ?? '新会话',
        id,
      );
      if (action.title !== undefined) {
        created = { ...created, customTitle: true };
      }
      if (runbook) {
        const started = startScenarioSession(
          created,
          runbook,
          workspace.readOnly,
          counter,
        );
        created = started.session;
        counter = started.counter;
      }
      return pushNavigation(
        {
          ...state,
          sessions: [...state.sessions, created],
          nextIdCounter: counter,
        },
        { view: 'thread', sessionId: id },
      );
    }
    case 'RENAME_SESSION': {
      const title = action.title.trim();
      if (!title) return state;
      return updateSession(state, action.sessionId, (session) => ({
        ...session,
        title,
        customTitle: true,
      }));
    }
    case 'FORK_FROM_MESSAGE': {
      const source = sessionFor(state, action.sessionId);
      if (!source) return state;
      if (
        action.messageIndex < 0 ||
        action.messageIndex >= source.blocks.length
      ) {
        return state;
      }
      const counter = state.nextIdCounter;
      const id = `sess-${String(counter)}`;
      const inherited: DemoBlock[] = source.blocks.slice(
        0,
        action.messageIndex + 1,
      );
      const title = action.title ?? `分支自 ${source.title}`;
      const fork: DemoSession = {
        ...source,
        id,
        title,
        customTitle: action.title !== undefined,
        branchOrigin: {
          sessionId: source.id,
          title: source.title,
          messageIndex: action.messageIndex,
        },
        triageState: 'active',
        snoozedUntil: null,
        snoozeLabel: null,
        updatedAtLabel: '刚刚',
        phase: 'stopped',
        scenarioId: undefined,
        blocks: [...inherited],
        draft: '',
        queuedFollowUps: [],
        rightPanelOpen: false,
        rightPanelTabs: [],
        activeRightPanelTab: null,
        rightPanelWidth: 440,
        rightPanelMaximized: false,
        termOpen: false,
        diffFiles: [],
        activeDiffPath: null,
        preview: null,
        checks: [],
        manualConfirmed: false,
        deliveredVersion: 0,
        needsYouReason: null,
        lastActivityLabel: '分支会话',
        logs: [
          ...source.logs,
          {
            time: '09:00',
            level: 'info',
            text: `从「${source.title}」创建分支会话`,
          },
        ],
      };
      return pushNavigation(
        {
          ...state,
          sessions: [...state.sessions, fork],
          nextIdCounter: counter + 1,
        },
        { view: 'thread', sessionId: id },
      );
    }
    case 'SELECT_WORKSPACE': {
      if (workspaceFor(state, action.workspaceId) === undefined) return state;
      return { ...state, selectedWorkspaceId: action.workspaceId };
    }
    case 'TOGGLE_PIN_WORKSPACE': {
      return {
        ...state,
        workspaces: state.workspaces.map((workspace) =>
          workspace.id === action.workspaceId
            ? { ...workspace, pinned: !workspace.pinned }
            : workspace,
        ),
      };
    }
    case 'TOGGLE_READONLY_WORKSPACE': {
      const workspaces = state.workspaces.map((workspace) =>
        workspace.id === action.workspaceId
          ? { ...workspace, readOnly: !workspace.readOnly }
          : workspace,
      );
      const toggled = workspaces.find(
        (workspace) => workspace.id === action.workspaceId,
      );
      const isReadOnly = toggled?.readOnly === true;
      const sessions = state.sessions.map((session) => {
        if (session.workspaceId !== action.workspaceId) return session;
        const nextEnv = isReadOnly ? ('local' as const) : session.environment;
        return {
          ...session,
          permMode: isReadOnly ? ('read' as const) : session.permMode,
          environment: nextEnv,
          envHostLabel: resolveEnvHostLabel(nextEnv, isReadOnly),
        };
      });
      return { ...state, workspaces, sessions };
    }
    case 'SET_LIBRARY_QUERY': {
      return { ...state, libraryQuery: action.query };
    }
    case 'SEND_MESSAGE': {
      const trimmed = action.text.trim();
      if (!trimmed) return state;

      let working = state;
      let counter = state.nextIdCounter;
      let session =
        action.sessionId !== undefined
          ? sessionFor(working, action.sessionId)
          : getActiveSession(working);

      if (!session) {
        if (action.sessionId !== undefined) return state;
        const workspace = workspaceFor(working, working.selectedWorkspaceId);
        if (!workspace) return state;
        const id = `sess-${String(counter)}`;
        const created = createBlankSession(workspace, '新会话', id);
        counter += 1;
        working = pushNavigation(
          {
            ...working,
            sessions: [...working.sessions, created],
            nextIdCounter: counter,
          },
          { view: 'thread', sessionId: id },
        );
        session = created;
      }

      if (trimmed.startsWith('/')) {
        return handleSlashCommand(working, session, trimmed);
      }

      if (session.phase === 'running') {
        const userBlock: DemoUserBlock = {
          id: `user-${String(counter)}`,
          kind: 'user',
          text: trimmed,
          createdAt: timestampFor(counter),
          queued: true,
        };
        counter += 1;
        const notice: DemoNoticeBlock = {
          id: `notice-${String(counter)}`,
          kind: 'notice',
          tone: 'neutral',
          title: '补充消息已排队',
          text: '本轮运行结束后会继续处理这条补充，不会打断当前步骤。',
          createdAt: timestampFor(counter),
        };
        counter += 1;
        return updateSession(
          { ...working, nextIdCounter: counter },
          session.id,
          (current) => ({
            ...current,
            triageState: 'active',
            snoozedUntil: null,
            snoozeLabel: null,
            updatedAtLabel: '刚刚',
            draft: '',
            queuedFollowUps: [...current.queuedFollowUps, trimmed],
            blocks: [...current.blocks, userBlock, notice],
          }),
        );
      }

      const workspace = workspaceFor(working, session.workspaceId);
      const readOnly = workspace?.readOnly === true;
      if (
        (readOnly || session.permMode === 'read') &&
        isModificationRequest(trimmed)
      ) {
        const userBlock: DemoUserBlock = {
          id: `user-${String(counter)}`,
          kind: 'user',
          text: trimmed,
          createdAt: timestampFor(counter),
        };
        counter += 1;
        const reply: DemoAgentBlock = {
          id: `agent-${String(counter)}`,
          kind: 'agent',
          model: session.model,
          text: '当前工作区处于只读模式，我只能做检索、解释与核对，不会写入任何文件。你的需求已保留，但本轮没有创建变更，也没有弹出授权卡。需要写入时，请切换到可写工作区或获得授权后再试。',
          fullText:
            '当前工作区处于只读模式，我只能做检索、解释与核对，不会写入任何文件。你的需求已保留，但本轮没有创建变更，也没有弹出授权卡。需要写入时，请切换到可写工作区或获得授权后再试。',
          streaming: false,
          fileChips: [],
          createdAt: timestampFor(counter),
        };
        counter += 1;
        const notice: DemoNoticeBlock = {
          id: `notice-${String(counter)}`,
          kind: 'notice',
          tone: 'warn',
          title: '只读策略已拦截写入请求',
          text: readOnly
            ? '该工作区标记为只读，写入请求会在工作区检查处被拦截，不产生授权卡。'
            : '当前权限模式为只读，写入请求不会执行。可切换为「写入前询问」后重试。',
          createdAt: timestampFor(counter),
        };
        counter += 1;
        return updateSession(
          { ...working, nextIdCounter: counter },
          session.id,
          (current) => ({
            ...current,
            triageState: 'active',
            snoozedUntil: null,
            snoozeLabel: null,
            updatedAtLabel: '刚刚',
            phase: current.phase === 'empty' ? 'applied' : current.phase,
            scenarioId: undefined,
            draft: '',
            blocks: [...current.blocks, userBlock, reply, notice],
            needsYouReason: null,
            lastActivityLabel: '只读请求已拦截',
            logs: [
              ...current.logs,
              {
                time: '09:00',
                level: 'warn',
                text: '写入请求被只读策略拦截，未弹出授权卡',
              },
            ],
          }),
        );
      }

      const userBlock: DemoUserBlock = {
        id: `user-${String(counter)}`,
        kind: 'user',
        text: trimmed,
        createdAt: timestampFor(counter),
      };
      counter += 1;
      const agentBlock: DemoAgentBlock = {
        id: `agent-${String(counter)}`,
        kind: 'agent',
        model: session.model,
        text: '',
        fullText: fullTextFor(GENERIC_RUNBOOK),
        streaming: true,
        fileChips: [],
        createdAt: timestampFor(counter),
      };
      counter += 1;
      const runBlock: DemoRunBlock = {
        id: `run-${String(counter)}`,
        kind: 'run',
        runId: `run-${String(counter)}`,
        title: GENERIC_RUNBOOK.title,
        steps: createBlankRunSteps(GENERIC_RUNBOOK),
        collapsed: true,
      };
      counter += 1;
      return updateSession(
        { ...working, nextIdCounter: counter },
        session.id,
        (current) => ({
          ...current,
          triageState: 'active',
          snoozedUntil: null,
          snoozeLabel: null,
          updatedAtLabel: '刚刚',
          phase: 'running',
          scenarioId: undefined,
          draft: '',
          blocks: [...current.blocks, userBlock, agentBlock, runBlock],
          queuedFollowUps: [],
          stepCursor: 0,
          totalSteps: GENERIC_RUNBOOK.steps.length,
          diffFiles: [],
          activeDiffPath: null,
          preview: null,
          checks: [],
          manualConfirmed: false,
          needsYouReason: null,
          lastActivityLabel: '运行中',
          logs: [
            ...current.logs,
            { time: '09:00', level: 'info', text: '已接收新任务' },
          ],
        }),
      );
    }
    case 'UPDATE_DRAFT': {
      const session = resolveTargetSession(state, action.sessionId);
      if (!session) return state;
      return updateSession(state, session.id, (current) => ({
        ...current,
        draft: action.draft,
      }));
    }
    case 'PLAY_SCENARIO': {
      const definition = SCENARIO_DEFINITIONS.find(
        (candidate) => candidate.id === action.scenarioId,
      );
      if (!definition) return state;
      const workspace = workspaceFor(state, definition.workspaceId);
      if (!workspace) return state;
      const existing =
        sessionFor(state, definition.sessionId) ??
        state.sessions.find(
          (session) => session.scenarioId === action.scenarioId,
        );
      let counter = state.nextIdCounter;
      let started: DemoSession;
      let sessions: DemoSession[];
      if (existing) {
        const result = startScenarioSession(
          existing,
          definition.runbook,
          workspace.readOnly,
          counter,
        );
        counter = result.counter;
        started = result.session;
        sessions = state.sessions.map((session) =>
          session.id === started.id ? started : session,
        );
      } else {
        const id = `sess-${String(counter)}`;
        counter += 1;
        const blank = createBlankSession(
          workspace,
          definition.runbook.title,
          id,
        );
        const result = startScenarioSession(
          blank,
          definition.runbook,
          workspace.readOnly,
          counter,
        );
        counter = result.counter;
        started = result.session;
        sessions = [...state.sessions, started];
      }
      return pushNavigation(
        {
          ...state,
          sessions,
          nextIdCounter: counter,
        },
        { view: 'thread', sessionId: started.id },
      );
    }
    case 'TICK_STREAM': {
      const activeId = getActiveSessionId(state);
      let counter = state.nextIdCounter;
      let toasts = state.toasts;
      const sessions = state.sessions.map((session) => {
        if (session.phase !== 'running') return session;
        const result = tickSession(session, state.demoSpeed, counter);
        counter = result.counter;
        const next = result.session;
        if (
          next.id !== activeId &&
          session.needsYouReason === null &&
          next.needsYouReason !== null
        ) {
          toasts = [
            ...toasts,
            {
              id: `toast-${String(counter)}`,
              text: next.needsYouReason,
              tone: 'neutral',
              actionLabel: '查看',
              actionSessionId: next.id,
            },
          ];
          counter += 1;
        }
        return next;
      });
      return { ...state, sessions, toasts, nextIdCounter: counter };
    }
    case 'DECIDE_PERMISSION': {
      const fallbackSession = state.sessions.find((candidate) =>
        candidate.blocks.some(
          (block) =>
            block.kind === 'permission' &&
            block.permissionId === action.permissionId,
        ),
      );
      const session =
        resolveTargetSession(state, action.sessionId) ?? fallbackSession;
      if (!session) return state;
      const target =
        session.blocks.find(
          (block): block is DemoPermissionBlock =>
            block.kind === 'permission' &&
            block.permissionId === action.permissionId,
        ) ??
        fallbackSession?.blocks.find(
          (block): block is DemoPermissionBlock =>
            block.kind === 'permission' &&
            block.permissionId === action.permissionId,
        );
      const ownerSession = session.blocks.some(
        (block) =>
          block.kind === 'permission' &&
          block.permissionId === action.permissionId,
      )
        ? session
        : fallbackSession;
      if (!target || !ownerSession) return state;
      let counter = state.nextIdCounter;
      let status: DemoPermissionBlock['status'] = target.status;
      let decidedLabel = target.decidedLabel;
      let phase = ownerSession.phase;
      let needsYouReason = ownerSession.needsYouReason;
      let lastActivityLabel = ownerSession.lastActivityLabel;
      let grants = ownerSession.grants;
      if (action.decision === 'once' || action.decision === 'session') {
        status =
          action.decision === 'once' ? 'approved-once' : 'approved-session';
        decidedLabel =
          action.decision === 'once' ? '已允许本次' : '本会话已允许';
        const grant: DemoGrant = {
          id: `grant-${String(counter)}`,
          scope: target.scope,
          operation: target.operation,
          mode: action.decision === 'once' ? 'once' : 'session',
          createdAt: timestampFor(counter),
        };
        counter += 1;
        grants = [...ownerSession.grants, grant];
        phase = 'running';
        needsYouReason = null;
        lastActivityLabel = '运行中';
      } else if (action.decision === 'deny') {
        status = 'denied';
        decidedLabel = '已拒绝，保留讨论';
        phase = 'denied';
        needsYouReason = '已拒绝写入，可重新核对范围';
        lastActivityLabel = '已拒绝';
      } else if (target.status === 'denied') {
        status = 'open';
        decidedLabel = undefined;
        phase = 'permission';
        needsYouReason = '等待你重新核对授权范围';
        lastActivityLabel = '等待授权';
      }
      return updateSession(
        { ...state, nextIdCounter: counter },
        ownerSession.id,
        (current) => ({
          ...current,
          phase,
          needsYouReason,
          lastActivityLabel,
          grants,
          blocks: current.blocks.map((block) => {
            if (
              block.kind === 'permission' &&
              block.permissionId === action.permissionId
            ) {
              return { ...block, status, decidedLabel };
            }
            if (
              block.kind === 'agent' &&
              (action.decision === 'once' || action.decision === 'session') &&
              block.text.length < block.fullText.length
            ) {
              return { ...block, streaming: true };
            }
            return block;
          }),
        }),
      );
    }
    case 'STOP_RUN': {
      const session = resolveTargetSession(state, action.sessionId);
      if (!session) return state;
      if (
        session.phase !== 'running' &&
        session.phase !== 'permission' &&
        session.phase !== 'stopping'
      ) {
        return state;
      }
      const counter = state.nextIdCounter;
      const notice: DemoNoticeBlock = {
        id: `notice-${String(counter)}`,
        kind: 'notice',
        tone: 'neutral',
        title: '运行已停止',
        text: '已完成步骤与文件快照已保留，可以随时继续或重新开始。',
        createdAt: timestampFor(counter),
      };
      return updateSession(
        { ...state, nextIdCounter: counter + 1 },
        session.id,
        (current) => ({
          ...current,
          phase: 'stopped',
          needsYouReason: '运行已停止，已完成内容已保留',
          lastActivityLabel: '已停止',
          blocks: [
            ...current.blocks.map((block) => {
              if (block.kind === 'agent') {
                return { ...block, streaming: false };
              }
              if (block.kind === 'run') {
                return {
                  ...block,
                  steps: block.steps.map((step) => ({
                    ...step,
                    status:
                      step.status === 'running' || step.status === 'waiting'
                        ? 'stopped'
                        : step.status,
                  })),
                };
              }
              return block;
            }),
            notice,
          ],
          logs: [
            ...current.logs,
            { time: '09:00', level: 'warn', text: '运行已停止，快照保留' },
          ],
        }),
      );
    }
    case 'SET_PERMISSION_MODE': {
      const session = resolveTargetSession(state, action.sessionId);
      if (!session) return state;
      const workspace = workspaceFor(state, session.workspaceId);
      if (workspace?.readOnly === true && action.mode !== 'read') {
        return appendToast(
          state,
          '只读工作区只能保持只读权限；写入请求会被安全拦截。',
          'warn',
        );
      }
      return updateSession(state, session.id, (current) => ({
        ...current,
        permMode: action.mode,
        lastActivityLabel: `权限模式：${action.mode}`,
      }));
    }
    case 'SET_MODEL': {
      const session = resolveTargetSession(state, action.sessionId);
      if (!session) return state;
      if (session.model === action.model) return state;
      const counter = state.nextIdCounter;
      const divider: DemoDividerBlock = {
        id: `divider-${String(counter)}`,
        kind: 'divider',
        label: `模型切换：${session.model} → ${action.model}`,
      };
      return updateSession(
        { ...state, nextIdCounter: counter + 1 },
        session.id,
        (current) => ({
          ...current,
          model: action.model,
          blocks:
            current.blocks.length > 0
              ? [...current.blocks, divider]
              : current.blocks,
          lastActivityLabel: `模型：${action.model}`,
        }),
      );
    }
    case 'TOGGLE_CONTEXT_ITEM': {
      const session = resolveTargetSession(state, action.sessionId);
      if (!session) return state;
      return updateSession(state, session.id, (current) => ({
        ...current,
        contextItems: current.contextItems.map((item): DemoContextItem => {
          if (item.id !== action.itemId) return item;
          if (item.group === 'removed') return { ...item, group: 'attached' };
          if (item.group === 'attached') return { ...item, group: 'removed' };
          return { ...item, group: 'attached' };
        }),
      }));
    }
    case 'REVOKE_GRANT': {
      const session = resolveTargetSession(state, action.sessionId);
      if (!session) return state;
      return updateSession(state, session.id, (current) => ({
        ...current,
        grants: current.grants.filter((grant) => grant.id !== action.grantId),
      }));
    }
    case 'RUN_TERMINAL_COMMAND': {
      const session = resolveTargetSession(state, action.sessionId);
      if (!session) return state;
      const command = action.command.trim();
      if (!command) return state;
      if (command === 'clear') {
        return updateSession(state, session.id, (current) => ({
          ...current,
          terminalHistory: [],
          termOpen: true,
        }));
      }
      const counter = state.nextIdCounter;
      const response = terminalResponse(command);
      const entry: DemoTerminalEntry = {
        id: `term-${String(counter)}`,
        command,
        status: response.status,
        output: response.output,
        timestamp: timestampFor(counter),
      };
      return updateSession(
        { ...state, nextIdCounter: counter + 1 },
        session.id,
        (current) => ({
          ...current,
          termOpen: true,
          terminalHistory: [...current.terminalHistory, entry],
        }),
      );
    }
    case 'START_AUTO_VERIFY': {
      const session = resolveTargetSession(state, action.sessionId);
      if (!session) return state;
      if (session.checks.length === 0) return state;
      return updateSession(state, session.id, (current) => ({
        ...current,
        phase: 'verifying',
        lastActivityLabel: '自动验收中',
        checks: current.checks.map((check) =>
          check.kind === 'auto' && check.status === 'idle'
            ? { ...check, status: 'running' }
            : check,
        ),
      }));
    }
    case 'TICK_VERIFY': {
      if (action.sessionId !== undefined) {
        const target = sessionFor(state, action.sessionId);
        if (!target) return state;
        return updateSession(state, target.id, tickSessionVerify);
      }
      if (state.sessions.some((session) => session.phase === 'verifying')) {
        return {
          ...state,
          sessions: state.sessions.map((session) =>
            session.phase === 'verifying'
              ? tickSessionVerify(session)
              : session,
          ),
        };
      }
      const fallback = getActiveSession(state);
      if (!fallback || fallback.checks.length === 0) return state;
      return updateSession(state, fallback.id, tickSessionVerify);
    }
    case 'TOGGLE_MANUAL_CHECK': {
      const session = resolveTargetSession(state, action.sessionId);
      if (!session) return state;
      const checks = session.checks.map((check) => {
        if (check.id !== action.checkId || check.kind !== 'manual') {
          return check;
        }
        return {
          ...check,
          status:
            check.status === 'pass' ? ('idle' as const) : ('pass' as const),
        };
      });
      const allPass = checks.every((check) => check.status === 'pass');
      const manualChecks = checks.filter((check) => check.kind === 'manual');
      const manualConfirmed =
        manualChecks.length > 0 &&
        manualChecks.every((check) => check.status === 'pass');
      return updateSession(state, session.id, (current) => ({
        ...current,
        checks,
        manualConfirmed,
        phase:
          current.phase === 'delivered'
            ? current.phase
            : allPass
              ? 'verified'
              : 'verifying',
        lastActivityLabel: allPass ? '验收通过' : '等待人工确认',
      }));
    }
    case 'CONFIRM_DELIVER': {
      const session = resolveTargetSession(state, action.sessionId);
      if (!session) return state;
      const allPass =
        session.checks.length > 0 &&
        session.checks.every((check) => check.status === 'pass');
      if (!allPass) {
        return appendToast(
          state,
          '仍有验收项未通过，完成全部自动与人工检查后才能交付。',
          'warn',
        );
      }
      if (session.phase === 'delivered') return state;
      const counter = state.nextIdCounter;
      const version = session.deliveredVersion + 1;
      const notice: DemoNoticeBlock = {
        id: `notice-${String(counter)}`,
        kind: 'notice',
        tone: 'ok',
        title: '交付完成',
        text: `已生成 v${String(version)} 交付记录，全部验收项通过。`,
        createdAt: timestampFor(counter),
      };
      return updateSession(
        { ...state, nextIdCounter: counter + 1 },
        session.id,
        (current) => ({
          ...current,
          phase: 'delivered',
          deliveredVersion: version,
          needsYouReason: null,
          snoozedUntil: null,
          snoozeLabel: null,
          lastActivityLabel: `已交付 v${String(version)}`,
          blocks: [...current.blocks, notice],
          logs: [
            ...current.logs,
            {
              time: '09:00',
              level: 'ok',
              text: `交付 v${String(version)} 已完成`,
            },
          ],
        }),
      );
    }
    case 'TOGGLE_RUN_CARD': {
      const session = resolveTargetSession(state, action.sessionId);
      if (!session) return state;
      return updateSession(state, session.id, (current) => ({
        ...current,
        blocks: current.blocks.map((block): DemoBlock => {
          if (block.id !== action.blockId || block.kind !== 'run') return block;
          return { ...block, collapsed: !block.collapsed };
        }),
      }));
    }
    case 'SET_ACTIVE_DIFF_FILE': {
      const session = resolveTargetSession(state, action.sessionId);
      if (!session) return state;
      if (action.path !== null) {
        const exists = session.diffFiles.some(
          (file) => file.path === action.path,
        );
        if (!exists) return state;
      }
      return updateSession(state, session.id, (current) => ({
        ...current,
        activeDiffPath: action.path,
      }));
    }
    case 'SET_DEMO_SPEED': {
      return { ...state, demoSpeed: action.speed };
    }
    case 'SET_MOTION': {
      return { ...state, motion: action.motion };
    }
    case 'SET_SEND_SHORTCUT': {
      return { ...state, sendShortcut: action.shortcut };
    }
    case 'DISMISS_TOAST': {
      return {
        ...state,
        toasts: state.toasts.filter((toast) => toast.id !== action.toastId),
      };
    }
    case 'RESET_ALL': {
      return createInitialExhibitionState(action.options);
    }
    default:
      return state;
  }
}
