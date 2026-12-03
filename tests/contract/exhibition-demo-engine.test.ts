import { describe, expect, it } from 'vitest';
import { createInitialDemoState } from '../../apps/desktop/src/renderer/exhibition/engine/scenarios';
import {
  exhibitionDemoReducer,
  getActiveSession,
  getActiveView,
  type DemoAction,
} from '../../apps/desktop/src/renderer/exhibition/engine/reducer';
import type {
  DemoInspectorTab,
  DemoPermissionBlock,
  DemoSession,
  DemoState,
  DemoViewTarget,
} from '../../apps/desktop/src/renderer/exhibition/engine/types';

const dispatch = (state: DemoState, action: DemoAction): DemoState =>
  exhibitionDemoReducer(state, action);

const openView = (state: DemoState, view: DemoViewTarget): DemoState =>
  dispatch(state, { type: 'OPEN_VIEW', view });

const sessionById = (state: DemoState, sessionId: string): DemoSession => {
  const session = state.sessions.find(
    (candidate) => candidate.id === sessionId,
  );
  if (!session) throw new Error(`missing session ${sessionId}`);
  return session;
};

const permissionBlockOf = (
  session: DemoSession,
): DemoPermissionBlock | undefined =>
  session.blocks.find(
    (block): block is DemoPermissionBlock => block.kind === 'permission',
  );

const tickStreamUntil = (
  state: DemoState,
  predicate: (current: DemoState) => boolean,
  max = 600,
): DemoState => {
  let current = state;
  for (let index = 0; index < max; index += 1) {
    if (predicate(current)) return current;
    current = dispatch(current, { type: 'TICK_STREAM' });
  }
  return current;
};

const tickVerifyUntil = (
  state: DemoState,
  predicate: (current: DemoState) => boolean,
  max = 20,
): DemoState => {
  let current = state;
  for (let index = 0; index < max; index += 1) {
    if (predicate(current)) return current;
    current = dispatch(current, { type: 'TICK_VERIFY' });
  }
  return current;
};

const autoChecksPass = (session: DemoSession): boolean =>
  session.checks
    .filter((check) => check.kind === 'auto')
    .every((check) => check.status === 'pass');

describe('exhibition demo engine · initial seed', () => {
  it('seeds four workspaces covering every cover kind with sanitized paths', () => {
    const state = createInitialDemoState();
    expect(state.workspaces.map((workspace) => workspace.id)).toEqual([
      'ws-pioneer',
      'ws-orbital',
      'ws-lantern',
      'ws-prism',
    ]);
    expect(state.workspaces.map((workspace) => workspace.kind)).toEqual([
      'code',
      'doc',
      'map',
      'image',
    ]);
    expect(
      state.workspaces.find((workspace) => workspace.id === 'ws-pioneer')
        ?.pinned,
    ).toBe(true);
    expect(
      state.workspaces.find((workspace) => workspace.id === 'ws-lantern')
        ?.readOnly,
    ).toBe(true);
    for (const workspace of state.workspaces) {
      expect(workspace.pathLabel.startsWith('~')).toBe(true);
      expect(workspace.pathLabel).not.toContain('C:\\Users\\');
      expect(workspace.pathLabel).not.toContain('D:\\Project\\');
    }
    const serialized = JSON.stringify(state);
    expect(/C:\\\\Users|D:\\\\Project/.test(serialized)).toBe(false);
  });

  it('seeds three sessions with T3 sidebar + single primary pane on library', () => {
    const state = createInitialDemoState();
    expect(state.sessions.map((session) => session.id)).toEqual([
      'sess-perm-fix',
      'sess-metrics',
      'sess-readonly',
    ]);
    expect(state.sidebarCollapsed).toBe(false);
    expect(state.collapsedWorkspaceIds).toEqual([]);
    expect(state.panes).toEqual([{ id: 'pane-primary', view: 'library' }]);
    expect(state.activePaneId).toBe('pane-primary');
    expect(state.paneSplitRatio).toBe(50);
    expect(state.openPageIds).toEqual([]);
    expect(state.closedSessionIds).toEqual([]);
    expect(state.activeView).toBe('library');
    expect(getActiveView(state)).toBe('library');
    expect('pet' in state).toBe(false);
    expect('openSessionIds' in state).toBe(false);
    expect(state.toasts).toEqual([]);
  });

  it('parks scenario 1 at an inline permission card with collapsed run summary', () => {
    const state = createInitialDemoState();
    const session = sessionById(state, 'sess-perm-fix');
    expect(session.phase).toBe('permission');
    expect(session.permMode).toBe('ask');
    expect(session.environment).toBe('worktree');
    expect(session.inspectorOpen).toBe(false);
    expect(session.inspectorTab).toBe('changes');
    expect(session.inspectorWidth).toBe(42);
    expect(session.termOpen).toBe(false);
    expect(session.termHeight).toBe(220);
    expect(session.stepCursor).toBe(2);
    const runBlock = session.blocks.find((block) => block.kind === 'run');
    expect(runBlock?.kind).toBe('run');
    if (runBlock?.kind === 'run') {
      expect(runBlock.collapsed).toBe(true);
    }
    const permission = permissionBlockOf(session);
    expect(permission?.status).toBe('open');
    expect(permission?.operation).toBe('edit_file');
    expect(permission?.scope).toContain('≤64 KiB');
  });

  it('seeds scenario 2 applied with report preview open in inspector', () => {
    const state = createInitialDemoState();
    const session = sessionById(state, 'sess-metrics');
    expect(session.phase).toBe('applied');
    expect(session.environment).toBe('local');
    expect(session.inspectorOpen).toBe(true);
    expect(session.inspectorTab).toBe('preview');
    expect(session.preview?.kind).toBe('report');
    expect(session.checks).toHaveLength(4);
    expect(session.grants).toHaveLength(1);
  });

  it('seeds scenario 3 on the readonly workspace with local env and terminal open', () => {
    const state = createInitialDemoState();
    const session = sessionById(state, 'sess-readonly');
    expect(session.workspaceId).toBe('ws-lantern');
    expect(session.permMode).toBe('read');
    expect(session.environment).toBe('local');
    expect(session.termOpen).toBe(true);
    expect(session.terminalHistory.length).toBeGreaterThan(0);
    expect(
      session.terminalHistory.some((entry) => entry.status === 'blocked'),
    ).toBe(true);
    expect(session.blocks.some((block) => block.kind === 'permission')).toBe(
      false,
    );
  });
});

describe('exhibition demo engine · sidebar and multi-pane split', () => {
  it('toggles sidebar and workspace collapse states', () => {
    let state = createInitialDemoState();
    state = dispatch(state, { type: 'TOGGLE_SIDEBAR' });
    expect(state.sidebarCollapsed).toBe(true);
    state = dispatch(state, { type: 'TOGGLE_SIDEBAR' });
    expect(state.sidebarCollapsed).toBe(false);

    state = dispatch(state, {
      type: 'TOGGLE_WORKSPACE_COLLAPSE',
      workspaceId: 'ws-pioneer',
    });
    expect(state.collapsedWorkspaceIds).toEqual(['ws-pioneer']);
    state = dispatch(state, {
      type: 'TOGGLE_WORKSPACE_COLLAPSE',
      workspaceId: 'ws-pioneer',
    });
    expect(state.collapsedWorkspaceIds).toEqual([]);
  });

  it('opens views in active pane, tracks openPageIds and splits side-by-side', () => {
    let state = openView(createInitialDemoState(), 'sess-perm-fix');
    expect(state.panes).toEqual([
      { id: 'pane-primary', view: 'sess-perm-fix' },
    ]);
    expect(state.activePaneId).toBe('pane-primary');
    expect(state.activeView).toBe('sess-perm-fix');
    expect(state.openPageIds).toEqual(['sess-perm-fix']);
    expect(state.selectedWorkspaceId).toBe('ws-pioneer');

    state = dispatch(state, {
      type: 'OPEN_IN_SPLIT',
      view: 'sess-metrics',
    });
    expect(state.panes).toEqual([
      { id: 'pane-primary', view: 'sess-perm-fix' },
      { id: 'pane-secondary', view: 'sess-metrics' },
    ]);
    expect(state.activePaneId).toBe('pane-secondary');
    expect(state.activeView).toBe('sess-metrics');
    expect(state.openPageIds).toEqual(['sess-perm-fix', 'sess-metrics']);
    expect(state.selectedWorkspaceId).toBe('ws-orbital');

    // Calling OPEN_IN_SPLIT for an already-visible pane focuses it instead of duplicating
    state = dispatch(state, {
      type: 'OPEN_IN_SPLIT',
      view: 'sess-perm-fix',
    });
    expect(state.panes).toHaveLength(2);
    expect(state.activePaneId).toBe('pane-primary');
    expect(state.activeView).toBe('sess-perm-fix');

    // Calling OPEN_IN_SPLIT for a third view replaces pane-secondary
    state = dispatch(state, {
      type: 'OPEN_IN_SPLIT',
      view: 'sess-readonly',
    });
    expect(state.panes).toEqual([
      { id: 'pane-primary', view: 'sess-perm-fix' },
      { id: 'pane-secondary', view: 'sess-readonly' },
    ]);
    expect(state.activePaneId).toBe('pane-secondary');
    expect(state.openPageIds).toEqual([
      'sess-perm-fix',
      'sess-metrics',
      'sess-readonly',
    ]);
  });

  it('focuses, swaps, clamps split ratio and closes panes without deleting sessions', () => {
    let state = openView(createInitialDemoState(), 'sess-perm-fix');
    state = dispatch(state, { type: 'OPEN_IN_SPLIT', view: 'sess-metrics' });
    state = dispatch(state, { type: 'FOCUS_PANE', paneId: 'pane-primary' });
    expect(state.activePaneId).toBe('pane-primary');
    expect(getActiveSession(state)?.id).toBe('sess-perm-fix');

    state = dispatch(state, { type: 'SWAP_PANES' });
    expect(state.panes).toEqual([
      { id: 'pane-primary', view: 'sess-metrics' },
      { id: 'pane-secondary', view: 'sess-perm-fix' },
    ]);
    expect(state.activePaneId).toBe('pane-secondary');
    expect(state.activeView).toBe('sess-perm-fix');

    state = dispatch(state, { type: 'SET_PANE_SPLIT_RATIO', ratio: 10 });
    expect(state.paneSplitRatio).toBe(28);
    state = dispatch(state, { type: 'SET_PANE_SPLIT_RATIO', ratio: 90 });
    expect(state.paneSplitRatio).toBe(72);

    // Closing one pane in 2-pane mode collapses back to pane-primary with survivor
    state = dispatch(state, { type: 'CLOSE_PANE', paneId: 'pane-primary' });
    expect(state.panes).toEqual([
      { id: 'pane-primary', view: 'sess-perm-fix' },
    ]);
    expect(state.activePaneId).toBe('pane-primary');
    expect(state.activeView).toBe('sess-perm-fix');
    expect(state.sessions).toHaveLength(3);

    // Closing the last pane keeps at least 1 pane and falls back to library
    state = dispatch(state, { type: 'CLOSE_PANE' });
    expect(state.panes).toEqual([{ id: 'pane-primary', view: 'library' }]);
    expect(state.activeView).toBe('library');
    expect(state.sessions).toHaveLength(3);
  });

  it('removes a page via CLOSE_OPEN_PAGE without deleting session data', () => {
    let state = openView(createInitialDemoState(), 'sess-perm-fix');
    state = openView(state, 'sess-metrics');
    expect(state.openPageIds).toEqual(['sess-perm-fix', 'sess-metrics']);

    state = dispatch(state, {
      type: 'CLOSE_OPEN_PAGE',
      pageId: 'sess-metrics',
    });
    expect(state.openPageIds).toEqual(['sess-perm-fix']);
    expect(state.closedSessionIds).toEqual(['sess-metrics']);
    expect(state.activeView).toBe('sess-perm-fix');
    expect(sessionById(state, 'sess-metrics').id).toBe('sess-metrics');

    state = dispatch(state, {
      type: 'CLOSE_OPEN_PAGE',
      pageId: 'sess-perm-fix',
    });
    expect(state.openPageIds).toEqual([]);
    expect(state.activeView).toBe('library');
    expect(state.sessions).toHaveLength(3);
  });
});

describe('exhibition demo engine · inspector, terminal and environment', () => {
  it('supports opening, toggling, switching all 6 inspector tabs and clamping width', () => {
    let state = openView(createInitialDemoState(), 'sess-perm-fix');
    const tabs: DemoInspectorTab[] = [
      'changes',
      'preview',
      'deliver',
      'context',
      'log',
      'caps',
    ];

    state = dispatch(state, { type: 'OPEN_INSPECTOR', tab: 'preview' });
    expect(sessionById(state, 'sess-perm-fix').inspectorOpen).toBe(true);
    expect(sessionById(state, 'sess-perm-fix').inspectorTab).toBe('preview');

    for (const tab of tabs) {
      state = dispatch(state, { type: 'SET_INSPECTOR_TAB', tab });
      expect(sessionById(state, 'sess-perm-fix').inspectorTab).toBe(tab);
      expect(sessionById(state, 'sess-perm-fix').inspectorOpen).toBe(true);
    }

    // Tab-targeted toggle switches tab when different and closes when already active
    state = dispatch(state, { type: 'TOGGLE_INSPECTOR', tab: 'changes' });
    expect(sessionById(state, 'sess-perm-fix').inspectorOpen).toBe(true);
    expect(sessionById(state, 'sess-perm-fix').inspectorTab).toBe('changes');
    state = dispatch(state, { type: 'TOGGLE_INSPECTOR', tab: 'changes' });
    expect(sessionById(state, 'sess-perm-fix').inspectorOpen).toBe(false);

    state = dispatch(state, { type: 'TOGGLE_INSPECTOR' });
    expect(sessionById(state, 'sess-perm-fix').inspectorOpen).toBe(true);
    state = dispatch(state, { type: 'CLOSE_INSPECTOR' });
    expect(sessionById(state, 'sess-perm-fix').inspectorOpen).toBe(false);

    state = dispatch(state, { type: 'SET_INSPECTOR_WIDTH', width: 10 });
    expect(sessionById(state, 'sess-perm-fix').inspectorWidth).toBe(28);
    state = dispatch(state, { type: 'SET_INSPECTOR_WIDTH', width: 80 });
    expect(sessionById(state, 'sess-perm-fix').inspectorWidth).toBe(58);
  });

  it('toggles terminal drawer, clamps height and isolates split-pane session targets', () => {
    let state = openView(createInitialDemoState(), 'sess-perm-fix');
    state = dispatch(state, { type: 'OPEN_IN_SPLIT', view: 'sess-metrics' });

    state = dispatch(state, {
      type: 'TOGGLE_TERMINAL',
      sessionId: 'sess-perm-fix',
    });
    expect(sessionById(state, 'sess-perm-fix').termOpen).toBe(true);
    expect(sessionById(state, 'sess-metrics').termOpen).toBe(false);

    state = dispatch(state, {
      type: 'SET_TERMINAL_HEIGHT',
      height: 80,
      sessionId: 'sess-perm-fix',
    });
    expect(sessionById(state, 'sess-perm-fix').termHeight).toBe(160);
    state = dispatch(state, {
      type: 'SET_TERMINAL_HEIGHT',
      height: 600,
      sessionId: 'sess-perm-fix',
    });
    expect(sessionById(state, 'sess-perm-fix').termHeight).toBe(360);
  });

  it('switches environment on writable workspaces and locks readonly workspaces to local', () => {
    let state = openView(createInitialDemoState(), 'sess-metrics');
    expect(sessionById(state, 'sess-metrics').environment).toBe('local');
    state = dispatch(state, {
      type: 'SET_ENVIRONMENT',
      environment: 'worktree',
    });
    expect(sessionById(state, 'sess-metrics').environment).toBe('worktree');

    state = openView(state, 'sess-readonly');
    const toastCount = state.toasts.length;
    state = dispatch(state, {
      type: 'SET_ENVIRONMENT',
      environment: 'worktree',
    });
    expect(sessionById(state, 'sess-readonly').environment).toBe('local');
    expect(state.toasts.length).toBe(toastCount + 1);
    expect(state.toasts[state.toasts.length - 1]?.tone).toBe('warn');

    // Toggling a writable workspace to readonly forces permMode=read and environment=local
    state = dispatch(state, {
      type: 'TOGGLE_READONLY_WORKSPACE',
      workspaceId: 'ws-orbital',
    });
    expect(sessionById(state, 'sess-metrics').permMode).toBe('read');
    expect(sessionById(state, 'sess-metrics').environment).toBe('local');
  });
});

describe('exhibition demo engine · scenarios 1, 2 and 3 close-out', () => {
  it('approves once, streams to applied, verifies and delivers v1 in scenario 1', () => {
    let state = openView(createInitialDemoState(), 'sess-perm-fix');
    const seeded = sessionById(state, 'sess-perm-fix');
    const permission = permissionBlockOf(seeded);
    if (!permission) throw new Error('expected a seeded permission card');

    state = dispatch(state, {
      type: 'DECIDE_PERMISSION',
      permissionId: permission.permissionId,
      decision: 'once',
    });
    expect(sessionById(state, 'sess-perm-fix').phase).toBe('running');

    state = tickStreamUntil(
      state,
      (current) => sessionById(current, 'sess-perm-fix').phase === 'applied',
    );
    const applied = sessionById(state, 'sess-perm-fix');
    expect(applied.phase).toBe('applied');
    expect(applied.diffFiles.map((file) => file.path)).toEqual([
      'apps/desktop/src/renderer/components/PermissionCard.tsx',
      'apps/desktop/src/renderer/components/permission-card.test.ts',
    ]);
    expect(applied.diffFiles[0]?.additions).toBe(18);
    expect(applied.diffFiles[0]?.deletions).toBe(4);
    expect(applied.preview?.kind).toBe('code');
    expect(applied.checks).toHaveLength(4);

    state = dispatch(state, {
      type: 'SET_ACTIVE_DIFF_FILE',
      path: 'apps/desktop/src/renderer/components/permission-card.test.ts',
    });
    expect(sessionById(state, 'sess-perm-fix').activeDiffPath).toBe(
      'apps/desktop/src/renderer/components/permission-card.test.ts',
    );

    state = dispatch(state, { type: 'START_AUTO_VERIFY' });
    state = tickVerifyUntil(state, (current) =>
      autoChecksPass(sessionById(current, 'sess-perm-fix')),
    );
    expect(autoChecksPass(sessionById(state, 'sess-perm-fix'))).toBe(true);

    const manual = sessionById(state, 'sess-perm-fix').checks.find(
      (check) => check.kind === 'manual',
    );
    if (!manual) throw new Error('expected a manual check');
    state = dispatch(state, {
      type: 'TOGGLE_MANUAL_CHECK',
      checkId: manual.id,
    });
    expect(sessionById(state, 'sess-perm-fix').phase).toBe('verified');

    state = dispatch(state, { type: 'CONFIRM_DELIVER' });
    const delivered = sessionById(state, 'sess-perm-fix');
    expect(delivered.phase).toBe('delivered');
    expect(delivered.deliveredVersion).toBe(1);
  });

  it('intercepts a replay after two read steps, toggles run card and supports stop', () => {
    let state = dispatch(createInitialDemoState(), {
      type: 'PLAY_SCENARIO',
      scenarioId: 'perm-code-edit',
    });
    expect(sessionById(state, 'sess-perm-fix').phase).toBe('running');

    state = tickStreamUntil(
      state,
      (current) => sessionById(current, 'sess-perm-fix').phase === 'permission',
    );
    const interrupted = sessionById(state, 'sess-perm-fix');
    expect(interrupted.phase).toBe('permission');
    expect(interrupted.stepCursor).toBe(2);
    const runBlock = interrupted.blocks.find((block) => block.kind === 'run');
    expect(runBlock?.kind).toBe('run');
    if (runBlock?.kind === 'run') {
      expect(runBlock.collapsed).toBe(true);
      expect(runBlock.steps[0]?.status).toBe('done');
      expect(runBlock.steps[1]?.status).toBe('done');
      expect(runBlock.steps[2]?.status).toBe('waiting');
      state = dispatch(state, {
        type: 'TOGGLE_RUN_CARD',
        blockId: runBlock.id,
      });
      const toggledRun = sessionById(state, 'sess-perm-fix').blocks.find(
        (block) => block.id === runBlock.id,
      );
      if (toggledRun?.kind === 'run') {
        expect(toggledRun.collapsed).toBe(false);
      }
    }

    state = dispatch(state, { type: 'STOP_RUN' });
    expect(sessionById(state, 'sess-perm-fix').phase).toBe('stopped');
  });

  it('keeps the discussion on deny and reopens on recheck', () => {
    let state = openView(createInitialDemoState(), 'sess-perm-fix');
    const before = sessionById(state, 'sess-perm-fix');
    const permission = permissionBlockOf(before);
    if (!permission) throw new Error('expected a seeded permission card');

    state = dispatch(state, {
      type: 'DECIDE_PERMISSION',
      permissionId: permission.permissionId,
      decision: 'deny',
    });
    const denied = sessionById(state, 'sess-perm-fix');
    expect(denied.phase).toBe('denied');
    expect(denied.blocks).toHaveLength(before.blocks.length);
    expect(permissionBlockOf(denied)?.status).toBe('denied');

    state = dispatch(state, {
      type: 'DECIDE_PERMISSION',
      permissionId: permission.permissionId,
      decision: 'recheck',
    });
    const reopened = sessionById(state, 'sess-perm-fix');
    expect(reopened.phase).toBe('permission');
    expect(permissionBlockOf(reopened)?.status).toBe('open');
  });

  it('runs scenario 2 through verify, grant revocation and delivery', () => {
    let state = openView(createInitialDemoState(), 'sess-metrics');
    state = dispatch(state, { type: 'START_AUTO_VERIFY' });
    state = tickVerifyUntil(state, (current) =>
      autoChecksPass(sessionById(current, 'sess-metrics')),
    );
    const manual = sessionById(state, 'sess-metrics').checks.find(
      (check) => check.kind === 'manual',
    );
    if (!manual) throw new Error('expected a manual check');
    state = dispatch(state, {
      type: 'TOGGLE_MANUAL_CHECK',
      checkId: manual.id,
    });
    state = dispatch(state, { type: 'CONFIRM_DELIVER' });
    const delivered = sessionById(state, 'sess-metrics');
    expect(delivered.phase).toBe('delivered');
    expect(delivered.deliveredVersion).toBe(1);

    const grant = delivered.grants[0];
    if (!grant) throw new Error('expected seeded session grant');
    state = dispatch(state, { type: 'REVOKE_GRANT', grantId: grant.id });
    expect(sessionById(state, 'sess-metrics').grants).toEqual([]);
  });

  it('enforces readonly boundaries and terminal whitelist in scenario 3', () => {
    let state = openView(createInitialDemoState(), 'sess-readonly');
    const before = sessionById(state, 'sess-readonly');

    state = dispatch(state, {
      type: 'SEND_MESSAGE',
      text: '帮我修改归档索引，补一条记录',
    });
    const after = sessionById(state, 'sess-readonly');
    expect(after.blocks.length).toBeGreaterThan(before.blocks.length);
    expect(after.blocks.some((block) => block.kind === 'permission')).toBe(
      false,
    );
    expect(
      after.blocks.some(
        (block) => block.kind === 'notice' && block.tone === 'warn',
      ),
    ).toBe(true);

    const toastCount = state.toasts.length;
    state = dispatch(state, { type: 'SET_PERMISSION_MODE', mode: 'auto' });
    expect(sessionById(state, 'sess-readonly').permMode).toBe('read');
    expect(state.toasts.length).toBe(toastCount + 1);

    state = dispatch(state, {
      type: 'RUN_TERMINAL_COMMAND',
      command: 'pnpm check',
    });
    let history = sessionById(state, 'sess-readonly').terminalHistory;
    expect(history[history.length - 1]?.status).toBe('ok');

    state = dispatch(state, {
      type: 'RUN_TERMINAL_COMMAND',
      command: 'rm -rf ~/archives',
    });
    history = sessionById(state, 'sess-readonly').terminalHistory;
    expect(history[history.length - 1]?.status).toBe('blocked');

    state = dispatch(state, { type: 'RUN_TERMINAL_COMMAND', command: 'help' });
    history = sessionById(state, 'sess-readonly').terminalHistory;
    expect(history[history.length - 1]?.status).toBe('info');

    state = dispatch(state, { type: 'RUN_TERMINAL_COMMAND', command: 'clear' });
    expect(sessionById(state, 'sess-readonly').terminalHistory).toEqual([]);
  });
});

describe('exhibition demo engine · slash commands, drafts, forks and context', () => {
  it('opens inspector tabs, terminal and permission modes via slash commands', () => {
    let state = openView(createInitialDemoState(), 'sess-perm-fix');

    const slashTabs: readonly { command: string; tab: DemoInspectorTab }[] = [
      { command: '/改动', tab: 'changes' },
      { command: '/预览', tab: 'preview' },
      { command: '/产物', tab: 'preview' },
      { command: '/验收', tab: 'deliver' },
      { command: '/日志', tab: 'log' },
      { command: '/上下文', tab: 'context' },
      { command: '/能力', tab: 'caps' },
    ];
    for (const item of slashTabs) {
      state = dispatch(state, { type: 'SEND_MESSAGE', text: item.command });
      const current = sessionById(state, 'sess-perm-fix');
      expect(current.inspectorOpen).toBe(true);
      expect(current.inspectorTab).toBe(item.tab);
    }

    state = dispatch(state, { type: 'SEND_MESSAGE', text: '/终端' });
    expect(sessionById(state, 'sess-perm-fix').termOpen).toBe(true);

    state = dispatch(state, { type: 'SEND_MESSAGE', text: '/只读' });
    expect(sessionById(state, 'sess-perm-fix').permMode).toBe('read');
    state = dispatch(state, { type: 'SEND_MESSAGE', text: '/写入前询问' });
    expect(sessionById(state, 'sess-perm-fix').permMode).toBe('ask');
    state = dispatch(state, { type: 'SEND_MESSAGE', text: '/自动' });
    expect(sessionById(state, 'sess-perm-fix').permMode).toBe('auto');

    state = dispatch(state, { type: 'SEND_MESSAGE', text: '/分叉' });
    expect(state.sessions).toHaveLength(4);
    const forked = state.sessions[3];
    expect(forked?.branchOrigin?.sessionId).toBe('sess-perm-fix');
    expect(state.activeView).toBe(forked?.id);
  });

  it('updates drafts, queues follow-ups, forks, renames and toggles context items', () => {
    let state = createInitialDemoState();
    state = dispatch(state, {
      type: 'SELECT_WORKSPACE',
      workspaceId: 'ws-prism',
    });
    state = dispatch(state, {
      type: 'TOGGLE_PIN_WORKSPACE',
      workspaceId: 'ws-prism',
    });
    expect(
      state.workspaces.find((workspace) => workspace.id === 'ws-prism')?.pinned,
    ).toBe(true);

    state = dispatch(state, {
      type: 'CREATE_SESSION',
      workspaceId: 'ws-prism',
      title: 'Token 规范整理',
    });
    const createdId = state.activeView;
    state = dispatch(state, {
      type: 'UPDATE_DRAFT',
      draft: '整理色彩与圆角 token',
    });
    expect(sessionById(state, createdId).draft).toBe('整理色彩与圆角 token');

    state = dispatch(state, {
      type: 'SEND_MESSAGE',
      text: '整理色彩与圆角 token',
    });
    expect(sessionById(state, createdId).draft).toBe('');
    expect(sessionById(state, createdId).phase).toBe('running');

    state = dispatch(state, {
      type: 'SEND_MESSAGE',
      text: '补充：附带 contrast 核对',
    });
    expect(sessionById(state, createdId).queuedFollowUps).toEqual([
      '补充：附带 contrast 核对',
    ]);

    state = dispatch(state, {
      type: 'RENAME_SESSION',
      sessionId: createdId,
      title: 'Tokens v5 对齐',
    });
    expect(sessionById(state, createdId).title).toBe('Tokens v5 对齐');
    expect(sessionById(state, createdId).customTitle).toBe(true);

    state = openView(state, 'sess-metrics');
    state = dispatch(state, { type: 'SET_MODEL', model: 'Claude Opus 5.5' });
    const metrics = sessionById(state, 'sess-metrics');
    const last = metrics.blocks[metrics.blocks.length - 1];
    expect(last?.kind).toBe('divider');

    const ctx = metrics.contextItems[0];
    if (!ctx) throw new Error('expected seeded context item');
    const prevGroup = ctx.group;
    state = dispatch(state, { type: 'TOGGLE_CONTEXT_ITEM', itemId: ctx.id });
    const nextCtx = sessionById(state, 'sess-metrics').contextItems[0];
    expect(nextCtx?.group).not.toBe(prevGroup);
  });
});

describe('exhibition demo engine · inbox snooze, preferences and reset', () => {
  it('snoozes inbox items for exact 60 * 60 * 1000 ms and unsnoozes cleanly', () => {
    let state = openView(createInitialDemoState(), 'sess-metrics');
    const counterBefore = state.nextIdCounter;
    state = dispatch(state, { type: 'SNOOZE_INBOX_ITEM' });
    const snoozed = sessionById(state, 'sess-metrics');
    const expectedClock = Date.UTC(2026, 11, 9, 9, 0, 0) + counterBefore * 1000;
    expect(snoozed.snoozedUntil).toBe(expectedClock + 60 * 60 * 1000);

    state = dispatch(state, { type: 'UN_SNOOZE_INBOX_ITEM' });
    expect(sessionById(state, 'sess-metrics').snoozedUntil).toBeNull();
  });

  it('emits background permission toast when running off-screen and dismisses it', () => {
    let state = dispatch(createInitialDemoState(), {
      type: 'PLAY_SCENARIO',
      scenarioId: 'perm-code-edit',
    });
    state = openView(state, 'library');
    state = tickStreamUntil(
      state,
      (current) => sessionById(current, 'sess-perm-fix').phase === 'permission',
    );
    expect(state.toasts).toHaveLength(1);
    const toast = state.toasts[0];
    expect(toast?.actionSessionId).toBe('sess-perm-fix');
    if (toast) {
      state = dispatch(state, { type: 'DISMISS_TOAST', toastId: toast.id });
    }
    expect(state.toasts).toEqual([]);
  });

  it('updates global preferences and restores pristine state on RESET_ALL', () => {
    let state = openView(createInitialDemoState(), 'sess-metrics');
    state = dispatch(state, { type: 'SET_MODEL', model: 'Qwen3-Coder 32B' });
    state = dispatch(state, { type: 'SET_LIBRARY_QUERY', query: 'pioneer' });
    state = dispatch(state, { type: 'SET_DEMO_SPEED', speed: 'fast' });
    state = dispatch(state, { type: 'SET_MOTION', motion: 'reduce' });
    state = dispatch(state, { type: 'SET_SEND_SHORTCUT', shortcut: 'enter' });
    state = dispatch(state, { type: 'TOGGLE_SIDEBAR' });

    const reset = dispatch(state, { type: 'RESET_ALL' });
    expect(reset).toEqual(createInitialDemoState());
  });
});
