import type {
  DemoBlock,
  DemoContextItem,
  DemoGrant,
  DemoLayoutPresetId,
  DemoLogEntry,
  DemoModelId,
  DemoModuleId,
  DemoPermissionMode,
  DemoScenarioId,
  DemoSession,
  DemoSideModuleId,
  DemoSpeed,
  DemoState,
  DemoTerminalEntry,
  DemoToast,
  DemoWorkspace,
  DemoAgentBlock,
  DemoDividerBlock,
  DemoNoticeBlock,
  DemoPermissionBlock,
  DemoRunBlock,
  DemoRunStep,
  DemoUserBlock,
} from './types';
import type { DemoRunbook } from './scenarios';
import {
  ALLOWED_TERMINAL_COMMANDS,
  GENERIC_RUNBOOK,
  PET_BUBBLE_LINES,
  SCENARIO_DEFINITIONS,
  SUPPORTED_SLASH_COMMANDS,
  cloneDiffFiles,
  clonePreview,
  createBlankRunSteps,
  createChecks,
  createInitialDemoState,
  fullTextFor,
  getRunbook,
  segmentBoundaries,
} from './scenarios';

export { createInitialDemoState } from './scenarios';
export { SUPPORTED_SLASH_COMMANDS } from './scenarios';

export type DemoAction =
  | { type: 'SET_ACTIVE_VIEW'; view: string }
  | { type: 'OPEN_SESSION'; sessionId: string }
  | { type: 'CLOSE_SESSION_TAB'; sessionId: string }
  | { type: 'REOPEN_LAST_CLOSED' }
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
  | { type: 'SEND_MESSAGE'; text: string }
  | { type: 'PLAY_SCENARIO'; scenarioId: DemoScenarioId }
  | { type: 'TICK_STREAM' }
  | {
      type: 'DECIDE_PERMISSION';
      permissionId: string;
      decision: 'once' | 'session' | 'deny' | 'recheck';
    }
  | { type: 'STOP_RUN' }
  | { type: 'SET_PERMISSION_MODE'; mode: DemoPermissionMode }
  | { type: 'SET_MODEL'; model: DemoModelId }
  | { type: 'TOGGLE_MODULE'; module: DemoModuleId }
  | { type: 'OPEN_MODULE'; module: DemoModuleId }
  | { type: 'CLOSE_MODULE'; module: DemoSideModuleId }
  | { type: 'SET_ACTIVE_SIDE_MODULE'; module: DemoSideModuleId | null }
  | { type: 'APPLY_LAYOUT_PRESET'; preset: DemoLayoutPresetId }
  | { type: 'SAVE_CUSTOM_LAYOUT' }
  | { type: 'RESTORE_CUSTOM_LAYOUT' }
  | { type: 'SET_SPLIT_RATIO'; ratio: number }
  | { type: 'TOGGLE_TERM_DRAWER' }
  | { type: 'TOGGLE_CONTEXT_ITEM'; itemId: string }
  | { type: 'REVOKE_GRANT'; grantId: string }
  | { type: 'RUN_TERMINAL_COMMAND'; command: string }
  | { type: 'START_AUTO_VERIFY' }
  | { type: 'TICK_VERIFY' }
  | { type: 'TOGGLE_MANUAL_CHECK'; checkId: string }
  | { type: 'CONFIRM_DELIVER' }
  | { type: 'TOGGLE_RUN_CARD'; blockId: string }
  | { type: 'SET_ACTIVE_DIFF_FILE'; path: string | null }
  | { type: 'SNOOZE_INBOX_ITEM'; sessionId?: string }
  | { type: 'UN_SNOOZE_INBOX_ITEM'; sessionId?: string }
  | { type: 'TOGGLE_PET_VISIBLE' }
  | { type: 'TOGGLE_PET_TUCKED' }
  | { type: 'CLICK_PET_BUBBLE' }
  | { type: 'DISMISS_PET_BUBBLE' }
  | { type: 'SET_PET_POSITION'; xOffset: number; yOffset: number }
  | { type: 'SET_DEMO_SPEED'; speed: DemoSpeed }
  | { type: 'SET_MOTION'; motion: 'system' | 'reduce' }
  | { type: 'SET_SEND_SHORTCUT'; shortcut: 'ctrl-enter' | 'enter' }
  | { type: 'DISMISS_TOAST'; toastId: string }
  | { type: 'RESET_ALL' };

const DEMO_EPOCH_MS = Date.UTC(2026, 11, 9, 9, 0, 0);

const timestampFor = (counter: number): string =>
  new Date(DEMO_EPOCH_MS + counter * 1000).toISOString();

const clockFor = (counter: number): number => DEMO_EPOCH_MS + counter * 1000;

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

const activeSessionId = (state: DemoState): string | null => {
  const view = state.activeView;
  if (
    view !== 'library' &&
    view !== 'settings' &&
    sessionFor(state, view) !== undefined
  ) {
    return view;
  }
  const lastOpen = state.openSessionIds[state.openSessionIds.length - 1];
  return lastOpen ?? null;
};

const activeSession = (state: DemoState): DemoSession | undefined => {
  const id = activeSessionId(state);
  return id ? sessionFor(state, id) : undefined;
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
  title,
  customTitle: false,
  branchOrigin: null,
  phase: 'empty',
  model: 'Claude Sonnet 5.5',
  permMode: workspace.readOnly ? 'read' : 'ask',
  blocks: [],
  draft: '',
  queuedFollowUps: [],
  stepCursor: 0,
  totalSteps: 0,
  contextUsagePct: 0,
  sideModules: [],
  activeSideModule: null,
  splitRatio: 50,
  termDrawerOpen: false,
  layoutPreset: 'focus',
  savedLayout: null,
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
  snoozedUntil: null,
  lastActivityLabel: '新建会话',
});

const closeSideModule = (
  session: DemoSession,
  module: DemoSideModuleId,
): DemoSession => {
  const sideModules = session.sideModules.filter(
    (candidate) => candidate !== module,
  );
  const activeSideModule =
    session.activeSideModule === module
      ? (sideModules[sideModules.length - 1] ?? null)
      : session.activeSideModule;
  return { ...session, sideModules, activeSideModule };
};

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
    collapsed: false,
  };
  counter += 1;
  const workspaceReadOnly = session.permMode === 'read';
  const nextSession: DemoSession = {
    ...session,
    title: session.customTitle ? session.title : runbook.title,
    phase: 'running',
    model: runbook.model,
    permMode: workspaceReadOnly ? 'read' : runbook.permMode,
    scenarioId:
      runbook.scenarioId === 'generic' ? undefined : runbook.scenarioId,
    blocks: [userBlock, agentBlock, runBlock],
    queuedFollowUps: [],
    stepCursor: 0,
    totalSteps: runbook.steps.length,
    contextUsagePct: 16,
    sideModules: [...runbook.layout.sideModules],
    activeSideModule: runbook.layout.activeSideModule,
    splitRatio: runbook.layout.splitRatio,
    termDrawerOpen: runbook.layout.termDrawerOpen,
    layoutPreset: runbook.layout.layoutPreset,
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
    snoozedUntil: null,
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

const layoutForPreset = (
  preset: DemoLayoutPresetId,
): {
  sideModules: DemoSideModuleId[];
  activeSideModule: DemoSideModuleId | null;
  splitRatio: number;
  termDrawerOpen: boolean;
} => {
  if (preset === 'review') {
    return {
      sideModules: ['changes', 'log'],
      activeSideModule: 'changes',
      splitRatio: 56,
      termDrawerOpen: false,
    };
  }
  if (preset === 'deliver') {
    return {
      sideModules: ['preview', 'deliver'],
      activeSideModule: 'deliver',
      splitRatio: 54,
      termDrawerOpen: false,
    };
  }
  if (preset === 'console') {
    return {
      sideModules: ['context', 'caps', 'changes'],
      activeSideModule: 'context',
      splitRatio: 56,
      termDrawerOpen: true,
    };
  }
  return {
    sideModules: [],
    activeSideModule: null,
    splitRatio: 50,
    termDrawerOpen: false,
  };
};

export function exhibitionDemoReducer(
  state: DemoState,
  action: DemoAction,
): DemoState {
  switch (action.type) {
    case 'SET_ACTIVE_VIEW': {
      return { ...state, activeView: action.view };
    }
    case 'OPEN_SESSION': {
      const session = sessionFor(state, action.sessionId);
      if (!session) return state;
      const openSessionIds = state.openSessionIds.includes(action.sessionId)
        ? state.openSessionIds
        : [...state.openSessionIds, action.sessionId];
      return {
        ...state,
        openSessionIds,
        closedSessionIds: state.closedSessionIds.filter(
          (id) => id !== action.sessionId,
        ),
        activeView: action.sessionId,
        selectedWorkspaceId: session.workspaceId,
      };
    }
    case 'CLOSE_SESSION_TAB': {
      if (!state.openSessionIds.includes(action.sessionId)) return state;
      const openSessionIds = state.openSessionIds.filter(
        (id) => id !== action.sessionId,
      );
      const closedSessionIds = [...state.closedSessionIds, action.sessionId];
      const activeView =
        state.activeView === action.sessionId
          ? (openSessionIds[openSessionIds.length - 1] ?? 'library')
          : state.activeView;
      return { ...state, openSessionIds, closedSessionIds, activeView };
    }
    case 'REOPEN_LAST_CLOSED': {
      const sessionId =
        state.closedSessionIds[state.closedSessionIds.length - 1];
      if (!sessionId) return state;
      const session = sessionFor(state, sessionId);
      if (!session) {
        return {
          ...state,
          closedSessionIds: state.closedSessionIds.slice(0, -1),
        };
      }
      return {
        ...state,
        openSessionIds: state.openSessionIds.includes(sessionId)
          ? state.openSessionIds
          : [...state.openSessionIds, sessionId],
        closedSessionIds: state.closedSessionIds.slice(0, -1),
        activeView: sessionId,
        selectedWorkspaceId: session.workspaceId,
      };
    }
    case 'CREATE_SESSION': {
      const workspaceId = action.workspaceId ?? state.selectedWorkspaceId;
      const workspace = workspaceFor(state, workspaceId);
      if (!workspace) return state;
      const counter = state.nextIdCounter;
      const id = `sess-${String(counter)}`;
      const created = createBlankSession(
        workspace,
        action.title ?? '新会话',
        id,
      );
      return {
        ...state,
        sessions: [...state.sessions, created],
        openSessionIds: [...state.openSessionIds, id],
        closedSessionIds: state.closedSessionIds.filter(
          (closedId) => closedId !== id,
        ),
        activeView: id,
        selectedWorkspaceId: workspaceId,
        nextIdCounter: counter + 1,
      };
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
      )
        return state;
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
        phase: 'stopped',
        scenarioId: undefined,
        blocks: [...inherited],
        queuedFollowUps: [],
        diffFiles: [],
        activeDiffPath: null,
        preview: null,
        checks: [],
        manualConfirmed: false,
        deliveredVersion: 0,
        needsYouReason: null,
        snoozedUntil: null,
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
      return {
        ...state,
        sessions: [...state.sessions, fork],
        openSessionIds: [...state.openSessionIds, id],
        closedSessionIds: state.closedSessionIds.filter(
          (closedId) => closedId !== id,
        ),
        activeView: id,
        nextIdCounter: counter + 1,
      };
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
      const sessions =
        toggled?.readOnly === true
          ? state.sessions.map((session) =>
              session.workspaceId === action.workspaceId
                ? { ...session, permMode: 'read' as const }
                : session,
            )
          : state.sessions;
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
      let session = activeSession(working);
      if (!session) {
        const workspace = workspaceFor(working, working.selectedWorkspaceId);
        if (!workspace) return state;
        const id = `sess-${String(counter)}`;
        const created = createBlankSession(workspace, '新会话', id);
        counter += 1;
        working = {
          ...working,
          sessions: [...working.sessions, created],
          openSessionIds: [...working.openSessionIds, id],
          activeView: id,
          nextIdCounter: counter,
        };
        session = created;
      }

      if (trimmed.startsWith('/')) {
        const sessionId = session.id;
        if (trimmed === '/改动')
          return exhibitionDemoReducer(working, {
            type: 'OPEN_MODULE',
            module: 'changes',
          });
        if (trimmed === '/产物')
          return exhibitionDemoReducer(working, {
            type: 'OPEN_MODULE',
            module: 'preview',
          });
        if (trimmed === '/验收')
          return exhibitionDemoReducer(working, {
            type: 'OPEN_MODULE',
            module: 'deliver',
          });
        if (trimmed === '/日志')
          return exhibitionDemoReducer(working, {
            type: 'OPEN_MODULE',
            module: 'log',
          });
        if (trimmed === '/终端')
          return exhibitionDemoReducer(working, {
            type: 'OPEN_MODULE',
            module: 'term',
          });
        if (trimmed === '/上下文')
          return exhibitionDemoReducer(working, {
            type: 'OPEN_MODULE',
            module: 'context',
          });
        if (trimmed === '/能力')
          return exhibitionDemoReducer(working, {
            type: 'OPEN_MODULE',
            module: 'caps',
          });
        if (trimmed === '/只读')
          return exhibitionDemoReducer(working, {
            type: 'SET_PERMISSION_MODE',
            mode: 'read',
          });
        if (trimmed === '/写入前询问')
          return exhibitionDemoReducer(working, {
            type: 'SET_PERMISSION_MODE',
            mode: 'ask',
          });
        if (trimmed === '/自动')
          return exhibitionDemoReducer(working, {
            type: 'SET_PERMISSION_MODE',
            mode: 'auto',
          });
        if (trimmed === '/分叉') {
          const lastUserIndex = session.blocks.findLastIndex(
            (block) => block.kind === 'user',
          );
          const index = lastUserIndex >= 0 ? lastUserIndex : 0;
          return exhibitionDemoReducer(working, {
            type: 'FORK_FROM_MESSAGE',
            sessionId,
            messageIndex: index,
          });
        }
        return appendToast(
          working,
          `未识别的命令：${trimmed}。可用命令：${SUPPORTED_SLASH_COMMANDS.join('、')}`,
          'warn',
        );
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
            phase: current.phase === 'empty' ? 'applied' : current.phase,
            scenarioId: undefined,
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
        collapsed: false,
      };
      counter += 1;
      return updateSession(
        { ...working, nextIdCounter: counter },
        session.id,
        (current) => ({
          ...current,
          phase: 'running',
          scenarioId: undefined,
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
        const result = startScenarioSession(blank, definition.runbook, counter);
        counter = result.counter;
        started = result.session;
        sessions = [...state.sessions, started];
      }
      const openSessionIds = state.openSessionIds.includes(started.id)
        ? state.openSessionIds
        : [...state.openSessionIds, started.id];
      return {
        ...state,
        sessions,
        openSessionIds,
        closedSessionIds: state.closedSessionIds.filter(
          (id) => id !== started.id,
        ),
        activeView: started.id,
        selectedWorkspaceId: definition.workspaceId,
        nextIdCounter: counter,
      };
    }
    case 'TICK_STREAM': {
      const activeId = activeSessionId(state);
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
      const session = activeSession(state);
      if (!session) return state;
      const target = session.blocks.find(
        (block): block is DemoPermissionBlock =>
          block.kind === 'permission' &&
          block.permissionId === action.permissionId,
      );
      if (!target) return state;
      let counter = state.nextIdCounter;
      let status: DemoPermissionBlock['status'] = target.status;
      let decidedLabel = target.decidedLabel;
      let phase = session.phase;
      let needsYouReason = session.needsYouReason;
      let lastActivityLabel = session.lastActivityLabel;
      let grants = session.grants;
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
        grants = [...session.grants, grant];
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
        session.id,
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
      const session = activeSession(state);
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
      const session = activeSession(state);
      if (!session) return state;
      const workspace = workspaceFor(state, session.workspaceId);
      if (workspace?.readOnly === true && action.mode !== 'read') {
        const built = buildToast(
          state,
          '只读工作区只能保持只读权限；写入请求会被安全拦截。',
          'warn',
        );
        return {
          ...built.state,
          toasts: [...built.state.toasts, built.toast],
        };
      }
      return updateSession(state, session.id, (current) => ({
        ...current,
        permMode: action.mode,
        lastActivityLabel: `权限模式：${action.mode}`,
      }));
    }
    case 'SET_MODEL': {
      const session = activeSession(state);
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
    case 'TOGGLE_MODULE': {
      const session = activeSession(state);
      if (!session) return state;
      const module = action.module;
      if (module === 'chat') return state;
      if (module === 'term') {
        return updateSession(state, session.id, (current) => ({
          ...current,
          termDrawerOpen: !current.termDrawerOpen,
        }));
      }
      const hasModule = session.sideModules.includes(module);
      return updateSession(state, session.id, (current) =>
        hasModule
          ? closeSideModule(current, module)
          : {
              ...current,
              sideModules: [...current.sideModules, module],
              activeSideModule: current.activeSideModule ?? module,
            },
      );
    }
    case 'OPEN_MODULE': {
      const session = activeSession(state);
      if (!session) return state;
      const module = action.module;
      if (module === 'term') {
        return updateSession(state, session.id, (current) => ({
          ...current,
          termDrawerOpen: true,
        }));
      }
      if (module === 'chat') return state;
      return updateSession(state, session.id, (current) => ({
        ...current,
        sideModules: current.sideModules.includes(module)
          ? current.sideModules
          : [...current.sideModules, module],
        activeSideModule: module,
      }));
    }
    case 'CLOSE_MODULE': {
      const session = activeSession(state);
      if (!session) return state;
      const module = action.module;
      if (module === 'term') {
        return updateSession(state, session.id, (current) => ({
          ...current,
          termDrawerOpen: false,
        }));
      }
      return updateSession(state, session.id, (current) =>
        closeSideModule(current, module),
      );
    }
    case 'SET_ACTIVE_SIDE_MODULE': {
      const session = activeSession(state);
      if (!session) return state;
      const module = action.module;
      if (module === null) {
        return updateSession(state, session.id, (current) => ({
          ...current,
          activeSideModule: null,
        }));
      }
      return updateSession(state, session.id, (current) => ({
        ...current,
        sideModules: current.sideModules.includes(module)
          ? current.sideModules
          : [...current.sideModules, module],
        activeSideModule: module,
      }));
    }
    case 'APPLY_LAYOUT_PRESET': {
      const session = activeSession(state);
      if (!session) return state;
      const preset = layoutForPreset(action.preset);
      return updateSession(state, session.id, (current) => ({
        ...current,
        sideModules: [...preset.sideModules],
        activeSideModule: preset.activeSideModule,
        splitRatio: preset.splitRatio,
        termDrawerOpen: preset.termDrawerOpen,
        layoutPreset: action.preset,
      }));
    }
    case 'SAVE_CUSTOM_LAYOUT': {
      const session = activeSession(state);
      if (!session) return state;
      return updateSession(state, session.id, (current) => ({
        ...current,
        savedLayout: {
          sideModules: [...current.sideModules],
          activeSideModule: current.activeSideModule,
          splitRatio: current.splitRatio,
          termDrawerOpen: current.termDrawerOpen,
          layoutPreset: current.layoutPreset,
        },
      }));
    }
    case 'RESTORE_CUSTOM_LAYOUT': {
      const session = activeSession(state);
      if (!session) return state;
      const saved = session.savedLayout;
      if (!saved) return state;
      return updateSession(state, session.id, (current) => ({
        ...current,
        sideModules: [...saved.sideModules],
        activeSideModule: saved.activeSideModule,
        splitRatio: saved.splitRatio,
        termDrawerOpen: saved.termDrawerOpen,
        layoutPreset: saved.layoutPreset,
      }));
    }
    case 'SET_SPLIT_RATIO': {
      const session = activeSession(state);
      if (!session) return state;
      return updateSession(state, session.id, (current) => ({
        ...current,
        splitRatio: clamp(Math.round(action.ratio), 22, 78),
        layoutPreset: 'custom',
      }));
    }
    case 'TOGGLE_TERM_DRAWER': {
      const session = activeSession(state);
      if (!session) return state;
      return updateSession(state, session.id, (current) => ({
        ...current,
        termDrawerOpen: !current.termDrawerOpen,
      }));
    }
    case 'TOGGLE_CONTEXT_ITEM': {
      const session = activeSession(state);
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
      const session = activeSession(state);
      if (!session) return state;
      return updateSession(state, session.id, (current) => ({
        ...current,
        grants: current.grants.filter((grant) => grant.id !== action.grantId),
      }));
    }
    case 'RUN_TERMINAL_COMMAND': {
      const session = activeSession(state);
      if (!session) return state;
      const command = action.command.trim();
      if (!command) return state;
      if (command === 'clear') {
        return updateSession(state, session.id, (current) => ({
          ...current,
          terminalHistory: [],
          termDrawerOpen: true,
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
          termDrawerOpen: true,
          terminalHistory: [...current.terminalHistory, entry],
        }),
      );
    }
    case 'START_AUTO_VERIFY': {
      const session = activeSession(state);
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
      const session = activeSession(state);
      if (!session) return state;
      if (session.checks.length === 0) return state;
      let advanced = false;
      const checks = session.checks.map((check) => {
        if (!advanced && check.kind === 'auto' && check.status === 'running') {
          advanced = true;
          return { ...check, status: 'pass' as const };
        }
        return check;
      });
      const allPass = checks.every((check) => check.status === 'pass');
      return updateSession(state, session.id, (current) => ({
        ...current,
        checks,
        phase:
          current.phase === 'delivered'
            ? current.phase
            : allPass
              ? 'verified'
              : 'verifying',
        lastActivityLabel: allPass ? '验收通过' : '自动验收中',
        manualConfirmed: current.manualConfirmed,
      }));
    }
    case 'TOGGLE_MANUAL_CHECK': {
      const session = activeSession(state);
      if (!session) return state;
      const checks = session.checks.map((check) => {
        if (check.id !== action.checkId || check.kind !== 'manual')
          return check;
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
      const session = activeSession(state);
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
      const session = activeSession(state);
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
      const session = activeSession(state);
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
    case 'SNOOZE_INBOX_ITEM': {
      const sessionId = action.sessionId ?? activeSessionId(state);
      if (!sessionId) return state;
      const counter = state.nextIdCounter;
      return updateSession(
        { ...state, nextIdCounter: counter + 1 },
        sessionId,
        (current) => ({
          ...current,
          snoozedUntil: clockFor(counter) + 15 * 60 * 1000,
          lastActivityLabel: '稍后提醒',
        }),
      );
    }
    case 'UN_SNOOZE_INBOX_ITEM': {
      const sessionId = action.sessionId ?? activeSessionId(state);
      if (!sessionId) return state;
      return updateSession(state, sessionId, (current) => ({
        ...current,
        snoozedUntil: null,
        lastActivityLabel: '已取消提醒',
      }));
    }
    case 'TOGGLE_PET_VISIBLE': {
      return { ...state, pet: { ...state.pet, visible: !state.pet.visible } };
    }
    case 'TOGGLE_PET_TUCKED': {
      return { ...state, pet: { ...state.pet, tucked: !state.pet.tucked } };
    }
    case 'CLICK_PET_BUBBLE': {
      const nextIndex = (state.pet.bubbleIndex + 1) % PET_BUBBLE_LINES.length;
      const line = PET_BUBBLE_LINES[nextIndex] ?? null;
      return {
        ...state,
        pet: {
          ...state.pet,
          bubbleIndex: nextIndex,
          bubbleText: line,
          pose: 'listening',
        },
      };
    }
    case 'DISMISS_PET_BUBBLE': {
      return {
        ...state,
        pet: { ...state.pet, bubbleText: null, pose: 'quiet' },
      };
    }
    case 'SET_PET_POSITION': {
      return {
        ...state,
        pet: {
          ...state.pet,
          xOffset: clamp(action.xOffset, -800, 800),
          yOffset: clamp(action.yOffset, -800, 800),
        },
      };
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
      return createInitialDemoState();
    }
    default:
      return state;
  }
}
