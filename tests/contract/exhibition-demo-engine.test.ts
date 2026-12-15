import { describe, expect, it } from 'vitest';
import {
  SNOOZE_PRESET_LABELS,
  createInitialExhibitionState,
} from '../../apps/desktop/src/renderer/exhibition/engine/scenarios';
import {
  canGoBack,
  canGoForward,
  exhibitionDemoReducer,
  getActiveSession,
  type DemoAction,
} from '../../apps/desktop/src/renderer/exhibition/engine/reducer';
import type {
  DemoPermissionBlock,
  DemoSession,
  DemoState,
  RightPanelSurfaceKind,
} from '../../apps/desktop/src/renderer/exhibition/engine/types';

const dispatch = (state: DemoState, action: DemoAction): DemoState =>
  exhibitionDemoReducer(state, action);

const openThread = (state: DemoState, sessionId: string): DemoState =>
  dispatch(state, { type: 'OPEN_THREAD', sessionId });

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

describe('exhibition demo engine · initial seed and route hydration', () => {
  it('seeds four workspaces with sanitized paths and zero host leakage', () => {
    const state = createInitialExhibitionState();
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
      expect(/^[A-Za-z]:\\/.test(workspace.pathLabel)).toBe(false);
    }
    const serialized = JSON.stringify(state);
    expect(/[A-Za-z]:\\\\Users|[A-Za-z]:\\\\Project/i.test(serialized)).toBe(
      false,
    );
  });

  it('seeds 3 active, 1 snoozed and 6 settled sessions with single-window state', () => {
    const state = createInitialExhibitionState();
    expect(state.activeView).toBe('home');
    expect(state.activeSessionId).toBeNull();
    expect(state.navHistory).toEqual([{ view: 'home' }]);
    expect(state.navHistoryIndex).toBe(0);
    expect(canGoBack(state)).toBe(false);
    expect(canGoForward(state)).toBe(false);

    expect(state.sidebarCollapsed).toBe(false);
    expect(state.collapsedWorkspaceIds).toEqual([]);
    expect(state.sidebarSearch).toBe('');
    expect(state.sidebarGroupByProject).toBe(false);
    expect(state.snoozedSectionExpanded).toBe(true);
    expect(state.settledSectionExpanded).toBe(true);
    expect(state.settledVisibleLimit).toBe(6);
    expect(state.undoTriage).toBeNull();

    // Multi-pane fields must be completely absent
    expect('panes' in state).toBe(false);
    expect('activePaneId' in state).toBe(false);
    expect('paneSplitRatio' in state).toBe(false);
    expect('openPageIds' in state).toBe(false);

    const active = state.sessions.filter((s) => s.triageState === 'active');
    const snoozed = state.sessions.filter((s) => s.triageState === 'snoozed');
    const settled = state.sessions.filter((s) => s.triageState === 'settled');
    expect(active.map((s) => s.id)).toEqual([
      'sess-perm-fix',
      'sess-metrics',
      'sess-readonly',
    ]);
    expect(snoozed).toHaveLength(1);
    expect(snoozed[0]?.id).toBe('sess-snoozed-tokens');
    expect(snoozed[0]?.snoozeLabel).toBe('22 小时');
    expect(snoozed[0]?.projectCode).toBe('PT');
    expect(settled).toHaveLength(6);
    expect(new Set(settled.map((s) => s.projectCode))).toEqual(
      new Set(['PD', 'OA', 'LA', 'PT']),
    );
  });

  it('hydrates directly to a requested thread or falls back safely to home', () => {
    const hydrated = createInitialExhibitionState({
      initialView: 'thread',
      initialSessionId: 'sess-metrics',
    });
    expect(hydrated.activeView).toBe('thread');
    expect(hydrated.activeSessionId).toBe('sess-metrics');
    expect(hydrated.selectedWorkspaceId).toBe('ws-orbital');
    expect(hydrated.navHistory).toEqual([
      { view: 'thread', sessionId: 'sess-metrics' },
    ]);
    expect(hydrated.navHistoryIndex).toBe(0);
    expect(getActiveSession(hydrated)?.id).toBe('sess-metrics');

    const fallback = createInitialExhibitionState({
      initialView: 'thread',
      initialSessionId: 'non-existent-id',
    });
    expect(fallback.activeView).toBe('home');
    expect(fallback.activeSessionId).toBeNull();
    expect(fallback.navHistory).toEqual([{ view: 'home' }]);
  });

  it('parks scenario 1 at an inline permission card with empty dynamic right panel', () => {
    const state = createInitialExhibitionState();
    const session = sessionById(state, 'sess-perm-fix');
    expect(session.projectCode).toBe('PD');
    expect(session.envHostLabel).toBe('独立工作树');
    expect(session.phase).toBe('permission');
    expect(session.permMode).toBe('ask');
    expect(session.environment).toBe('worktree');
    expect(session.rightPanelOpen).toBe(false);
    expect(session.rightPanelTabs).toEqual([]);
    expect(session.activeRightPanelTab).toBeNull();
    expect(session.rightPanelWidth).toBe(440);
    expect(session.rightPanelMaximized).toBe(false);
    expect(session.termOpen).toBe(false);
    expect(session.termHeight).toBe(220);
    const permission = permissionBlockOf(session);
    expect(permission?.status).toBe('open');
    expect(permission?.operation).toBe('edit_file');
  });

  it('seeds scenario 2 with only preview open in rightPanelTabs and scenario 3 readonly', () => {
    const state = createInitialExhibitionState();
    const metrics = sessionById(state, 'sess-metrics');
    expect(metrics.projectCode).toBe('OA');
    expect(metrics.envHostLabel).toBe('本地沙箱');
    expect(metrics.rightPanelOpen).toBe(true);
    expect(metrics.rightPanelTabs).toEqual(['preview']);
    expect(metrics.activeRightPanelTab).toBe('preview');

    const readonly = sessionById(state, 'sess-readonly');
    expect(readonly.projectCode).toBe('LA');
    expect(readonly.envHostLabel).toBe('只读归档');
    expect(readonly.permMode).toBe('read');
    expect(readonly.environment).toBe('local');
    expect(readonly.termOpen).toBe(true);
  });
});

describe('exhibition demo engine · single-window navigation history', () => {
  it('supports GO_HOME, OPEN_THREAD, NAV_BACK, NAV_FORWARD and branch truncation', () => {
    let state = createInitialExhibitionState();
    state = openThread(state, 'sess-perm-fix');
    expect(state.activeView).toBe('thread');
    expect(state.activeSessionId).toBe('sess-perm-fix');
    expect(canGoBack(state)).toBe(true);
    expect(canGoForward(state)).toBe(false);

    // Repeating same thread does not push duplicate history entry
    state = openThread(state, 'sess-perm-fix');
    expect(state.navHistory).toHaveLength(2);

    state = openThread(state, 'sess-metrics');
    expect(state.navHistory).toEqual([
      { view: 'home' },
      { view: 'thread', sessionId: 'sess-perm-fix' },
      { view: 'thread', sessionId: 'sess-metrics' },
    ]);
    expect(state.navHistoryIndex).toBe(2);

    state = dispatch(state, { type: 'NAV_BACK' });
    expect(state.activeView).toBe('thread');
    expect(state.activeSessionId).toBe('sess-perm-fix');
    expect(canGoForward(state)).toBe(true);

    state = dispatch(state, { type: 'NAV_BACK' });
    expect(state.activeView).toBe('home');
    expect(state.activeSessionId).toBeNull();
    expect(canGoBack(state)).toBe(false);

    state = dispatch(state, { type: 'NAV_FORWARD' });
    expect(state.activeView).toBe('thread');
    expect(state.activeSessionId).toBe('sess-perm-fix');

    // Navigating to a new target drops forward entries
    state = dispatch(state, { type: 'GO_HOME' });
    expect(state.navHistory).toEqual([
      { view: 'home' },
      { view: 'thread', sessionId: 'sess-perm-fix' },
      { view: 'home' },
    ]);
    expect(canGoForward(state)).toBe(false);
  });
});

describe('exhibition demo engine · inbox triage, snooze, settle and undo', () => {
  it('manages sidebar search, grouping, section toggles and settled list expansion', () => {
    let state = createInitialExhibitionState();
    state = dispatch(state, { type: 'TOGGLE_SIDEBAR' });
    expect(state.sidebarCollapsed).toBe(true);
    state = dispatch(state, {
      type: 'SET_SIDEBAR_SEARCH',
      query: 'Markdown',
    });
    expect(state.sidebarSearch).toBe('Markdown');
    state = dispatch(state, { type: 'TOGGLE_SIDEBAR_GROUPING' });
    expect(state.sidebarGroupByProject).toBe(true);
    state = dispatch(state, {
      type: 'TOGGLE_WORKSPACE_COLLAPSE',
      workspaceId: 'ws-pioneer',
    });
    expect(state.collapsedWorkspaceIds).toEqual(['ws-pioneer']);
    state = dispatch(state, { type: 'TOGGLE_SNOOZED_SECTION' });
    expect(state.snoozedSectionExpanded).toBe(false);
    state = dispatch(state, { type: 'TOGGLE_SETTLED_SECTION' });
    expect(state.settledSectionExpanded).toBe(false);
    state = dispatch(state, { type: 'EXPAND_SETTLED_LIST' });
    expect(state.settledVisibleLimit).toBe(12);
  });

  it('snoozes, unsnoozes, settles, unsettles and undoes triage transitions', () => {
    let state = createInitialExhibitionState();

    // Snooze an active session with preset label
    state = dispatch(state, {
      type: 'SNOOZE_SESSION',
      sessionId: 'sess-metrics',
      snoozeLabel: SNOOZE_PRESET_LABELS[1],
    });
    let metrics = sessionById(state, 'sess-metrics');
    expect(metrics.triageState).toBe('snoozed');
    expect(metrics.snoozeLabel).toBe('今天 18:00');
    expect(typeof metrics.snoozedUntil).toBe('string');
    expect(state.undoTriage).toEqual({
      label: '已暂缓（今天 18:00）',
      sessionId: 'sess-metrics',
      previousTriage: 'active',
      previousSnoozeLabel: null,
    });

    // Undo restores active state cleanly
    state = dispatch(state, { type: 'UNDO_TRIAGE' });
    metrics = sessionById(state, 'sess-metrics');
    expect(metrics.triageState).toBe('active');
    expect(metrics.snoozeLabel).toBeNull();
    expect(metrics.snoozedUntil).toBeNull();
    expect(state.undoTriage).toBeNull();

    // Settle and undo
    state = dispatch(state, {
      type: 'SETTLE_SESSION',
      sessionId: 'sess-metrics',
    });
    expect(sessionById(state, 'sess-metrics').triageState).toBe('settled');
    expect(state.undoTriage?.previousTriage).toBe('active');

    state = dispatch(state, { type: 'DISMISS_UNDO' });
    expect(state.undoTriage).toBeNull();

    // Unsettle and undo back to settled
    state = dispatch(state, {
      type: 'UNSETTLE_SESSION',
      sessionId: 'sess-metrics',
    });
    expect(sessionById(state, 'sess-metrics').triageState).toBe('active');
    state = dispatch(state, { type: 'UNDO_TRIAGE' });
    expect(sessionById(state, 'sess-metrics').triageState).toBe('settled');

    // Unsnooze pre-snoozed session and undo back to snoozed with '22 小时'
    state = dispatch(state, {
      type: 'UNSNOOZE_SESSION',
      sessionId: 'sess-snoozed-tokens',
    });
    expect(sessionById(state, 'sess-snoozed-tokens').triageState).toBe(
      'active',
    );
    state = dispatch(state, { type: 'UNDO_TRIAGE' });
    const restoredSnooze = sessionById(state, 'sess-snoozed-tokens');
    expect(restoredSnooze.triageState).toBe('snoozed');
    expect(restoredSnooze.snoozeLabel).toBe('22 小时');
    expect(typeof restoredSnooze.snoozedUntil).toBe('string');
  });

  it('reactivates a snoozed session when a new message is sent into it', () => {
    let state = openThread(
      createInitialExhibitionState(),
      'sess-snoozed-tokens',
    );
    expect(sessionById(state, 'sess-snoozed-tokens').triageState).toBe(
      'snoozed',
    );
    state = dispatch(state, {
      type: 'SEND_MESSAGE',
      text: '继续补齐终端变量表',
    });
    const reactivated = sessionById(state, 'sess-snoozed-tokens');
    expect(reactivated.triageState).toBe('active');
    expect(reactivated.snoozedUntil).toBeNull();
    expect(reactivated.snoozeLabel).toBeNull();
    expect(reactivated.updatedAtLabel).toBe('刚刚');
  });
});

describe('exhibition demo engine · dynamic right panel and terminal', () => {
  it('opens surfaces on demand, switches tabs, closes tabs, maximizes and clamps width', () => {
    let state = openThread(createInitialExhibitionState(), 'sess-perm-fix');
    expect(sessionById(state, 'sess-perm-fix').rightPanelTabs).toEqual([]);

    const surfaces: RightPanelSurfaceKind[] = [
      'diff',
      'deliver',
      'logs',
      'context',
      'capabilities',
      'preview',
    ];
    for (const surface of surfaces) {
      state = dispatch(state, { type: 'OPEN_RIGHT_SURFACE', surface });
      const current = sessionById(state, 'sess-perm-fix');
      expect(current.rightPanelOpen).toBe(true);
      expect(current.activeRightPanelTab).toBe(surface);
      expect(current.rightPanelTabs).toContain(surface);
    }
    expect(sessionById(state, 'sess-perm-fix').rightPanelTabs).toEqual(
      surfaces,
    );

    state = dispatch(state, {
      type: 'SET_ACTIVE_RIGHT_SURFACE',
      surface: 'diff',
    });
    expect(sessionById(state, 'sess-perm-fix').activeRightPanelTab).toBe(
      'diff',
    );

    // Toggling the active surface closes the panel without losing tabs
    state = dispatch(state, { type: 'TOGGLE_RIGHT_PANEL', surface: 'diff' });
    expect(sessionById(state, 'sess-perm-fix').rightPanelOpen).toBe(false);
    expect(sessionById(state, 'sess-perm-fix').rightPanelTabs).toEqual(
      surfaces,
    );

    // Maximize opens panel if closed, then toggles maximize
    state = dispatch(state, { type: 'TOGGLE_RIGHT_PANEL_MAXIMIZE' });
    expect(sessionById(state, 'sess-perm-fix').rightPanelOpen).toBe(true);
    expect(sessionById(state, 'sess-perm-fix').rightPanelMaximized).toBe(true);
    state = dispatch(state, { type: 'TOGGLE_RIGHT_PANEL_MAXIMIZE' });
    expect(sessionById(state, 'sess-perm-fix').rightPanelMaximized).toBe(false);

    // Clamp width to 340..680
    state = dispatch(state, { type: 'SET_RIGHT_PANEL_WIDTH', width: 200 });
    expect(sessionById(state, 'sess-perm-fix').rightPanelWidth).toBe(340);
    state = dispatch(state, { type: 'SET_RIGHT_PANEL_WIDTH', width: 900 });
    expect(sessionById(state, 'sess-perm-fix').rightPanelWidth).toBe(680);

    // Closing all tabs closes panel
    for (const surface of surfaces) {
      state = dispatch(state, { type: 'CLOSE_RIGHT_SURFACE', surface });
    }
    const emptyRight = sessionById(state, 'sess-perm-fix');
    expect(emptyRight.rightPanelTabs).toEqual([]);
    expect(emptyRight.activeRightPanelTab).toBeNull();
    expect(emptyRight.rightPanelOpen).toBe(false);

    // Toggling open on empty tabs seeds 'diff'
    state = dispatch(state, { type: 'TOGGLE_RIGHT_PANEL' });
    expect(sessionById(state, 'sess-perm-fix').rightPanelOpen).toBe(true);
    expect(sessionById(state, 'sess-perm-fix').rightPanelTabs).toEqual([
      'diff',
    ]);
  });

  it('toggles terminal, clamps height and enforces readonly environment lock', () => {
    let state = openThread(createInitialExhibitionState(), 'sess-metrics');
    state = dispatch(state, { type: 'TOGGLE_TERMINAL' });
    expect(sessionById(state, 'sess-metrics').termOpen).toBe(true);

    state = dispatch(state, { type: 'SET_TERMINAL_HEIGHT', height: 90 });
    expect(sessionById(state, 'sess-metrics').termHeight).toBe(160);
    state = dispatch(state, { type: 'SET_TERMINAL_HEIGHT', height: 500 });
    expect(sessionById(state, 'sess-metrics').termHeight).toBe(360);

    state = dispatch(state, {
      type: 'SET_ENVIRONMENT',
      environment: 'worktree',
    });
    expect(sessionById(state, 'sess-metrics').environment).toBe('worktree');
    expect(sessionById(state, 'sess-metrics').envHostLabel).toBe('独立工作树');

    state = openThread(state, 'sess-readonly');
    const toastCount = state.toasts.length;
    state = dispatch(state, {
      type: 'SET_ENVIRONMENT',
      environment: 'worktree',
    });
    expect(sessionById(state, 'sess-readonly').environment).toBe('local');
    expect(sessionById(state, 'sess-readonly').envHostLabel).toBe('只读归档');
    expect(state.toasts.length).toBe(toastCount + 1);
  });
});

describe('exhibition demo engine · scenarios 1, 2 and 3 close-out', () => {
  it('approves once, streams to applied, verifies and delivers v1 in scenario 1', () => {
    let state = openThread(createInitialExhibitionState(), 'sess-perm-fix');
    const permission = permissionBlockOf(sessionById(state, 'sess-perm-fix'));
    if (!permission) throw new Error('expected a seeded permission card');

    state = dispatch(state, {
      type: 'DECIDE_PERMISSION',
      permissionId: permission.permissionId,
      decision: 'once',
    });
    state = tickStreamUntil(
      state,
      (current) => sessionById(current, 'sess-perm-fix').phase === 'applied',
    );
    const applied = sessionById(state, 'sess-perm-fix');
    expect(applied.phase).toBe('applied');
    expect(applied.diffFiles).toHaveLength(2);
    expect(applied.preview?.kind).toBe('code');

    state = dispatch(state, {
      type: 'SET_ACTIVE_DIFF_FILE',
      path: 'apps/desktop/src/renderer/components/export-markdown.test.ts',
    });
    expect(sessionById(state, 'sess-perm-fix').activeDiffPath).toBe(
      'apps/desktop/src/renderer/components/export-markdown.test.ts',
    );

    state = dispatch(state, { type: 'START_AUTO_VERIFY' });
    state = tickVerifyUntil(state, (current) =>
      autoChecksPass(sessionById(current, 'sess-perm-fix')),
    );
    const manual = sessionById(state, 'sess-perm-fix').checks.find(
      (check) => check.kind === 'manual',
    );
    if (!manual) throw new Error('expected manual check');
    state = dispatch(state, {
      type: 'TOGGLE_MANUAL_CHECK',
      checkId: manual.id,
    });
    state = dispatch(state, { type: 'CONFIRM_DELIVER' });
    expect(sessionById(state, 'sess-perm-fix').phase).toBe('delivered');
    expect(sessionById(state, 'sess-perm-fix').deliveredVersion).toBe(1);
  });

  it('replays scenario 1, toggles run card, handles deny/recheck and stop', () => {
    let state = dispatch(createInitialExhibitionState(), {
      type: 'PLAY_SCENARIO',
      scenarioId: 'perm-code-edit',
    });
    expect(state.activeView).toBe('thread');
    expect(state.activeSessionId).toBe('sess-perm-fix');

    state = tickStreamUntil(
      state,
      (current) => sessionById(current, 'sess-perm-fix').phase === 'permission',
    );
    const interrupted = sessionById(state, 'sess-perm-fix');
    const permission = permissionBlockOf(interrupted);
    if (!permission) throw new Error('expected permission card');

    const runBlock = interrupted.blocks.find((block) => block.kind === 'run');
    if (runBlock?.kind === 'run') {
      expect(runBlock.collapsed).toBe(true);
      state = dispatch(state, {
        type: 'TOGGLE_RUN_CARD',
        blockId: runBlock.id,
      });
      const updated = sessionById(state, 'sess-perm-fix').blocks.find(
        (b) => b.id === runBlock.id,
      );
      if (updated?.kind === 'run') expect(updated.collapsed).toBe(false);
    }

    state = dispatch(state, {
      type: 'DECIDE_PERMISSION',
      permissionId: permission.permissionId,
      decision: 'deny',
    });
    expect(sessionById(state, 'sess-perm-fix').phase).toBe('denied');
    state = dispatch(state, {
      type: 'DECIDE_PERMISSION',
      permissionId: permission.permissionId,
      decision: 'recheck',
    });
    expect(sessionById(state, 'sess-perm-fix').phase).toBe('permission');

    state = dispatch(state, { type: 'STOP_RUN' });
    expect(sessionById(state, 'sess-perm-fix').phase).toBe('stopped');
  });

  it('runs scenario 2 delivery + grant revocation and scenario 3 readonly terminal', () => {
    let state = openThread(createInitialExhibitionState(), 'sess-metrics');
    state = dispatch(state, { type: 'START_AUTO_VERIFY' });
    state = tickVerifyUntil(state, (current) =>
      autoChecksPass(sessionById(current, 'sess-metrics')),
    );
    const manual = sessionById(state, 'sess-metrics').checks.find(
      (check) => check.kind === 'manual',
    );
    if (!manual) throw new Error('expected manual check');
    state = dispatch(state, {
      type: 'TOGGLE_MANUAL_CHECK',
      checkId: manual.id,
    });
    state = dispatch(state, { type: 'CONFIRM_DELIVER' });
    expect(sessionById(state, 'sess-metrics').deliveredVersion).toBe(1);

    const grant = sessionById(state, 'sess-metrics').grants[0];
    if (!grant) throw new Error('expected grant');
    state = dispatch(state, { type: 'REVOKE_GRANT', grantId: grant.id });
    expect(sessionById(state, 'sess-metrics').grants).toEqual([]);

    state = openThread(state, 'sess-readonly');
    state = dispatch(state, {
      type: 'SEND_MESSAGE',
      text: '帮我修改归档索引',
    });
    expect(
      sessionById(state, 'sess-readonly').blocks.some(
        (block) => block.kind === 'permission',
      ),
    ).toBe(false);

    state = dispatch(state, {
      type: 'RUN_TERMINAL_COMMAND',
      command: 'pnpm check',
    });
    expect(
      sessionById(state, 'sess-readonly').terminalHistory.at(-1)?.status,
    ).toBe('ok');

    state = dispatch(state, {
      type: 'RUN_TERMINAL_COMMAND',
      command: 'rm -rf ~/archives',
    });
    expect(
      sessionById(state, 'sess-readonly').terminalHistory.at(-1)?.status,
    ).toBe('blocked');

    state = dispatch(state, { type: 'RUN_TERMINAL_COMMAND', command: 'clear' });
    expect(sessionById(state, 'sess-readonly').terminalHistory).toEqual([]);
  });
});

describe('exhibition demo engine · slash commands, drafts, forks and reset', () => {
  it('opens right surfaces via slash commands and handles drafts, forks, toasts and RESET_ALL', () => {
    let state = openThread(createInitialExhibitionState(), 'sess-perm-fix');

    const slashMap: readonly {
      command: string;
      surface: RightPanelSurfaceKind;
    }[] = [
      { command: '/改动', surface: 'diff' },
      { command: '/预览', surface: 'preview' },
      { command: '/产物', surface: 'preview' },
      { command: '/验收', surface: 'deliver' },
      { command: '/日志', surface: 'logs' },
      { command: '/上下文', surface: 'context' },
      { command: '/能力', surface: 'capabilities' },
    ];
    for (const item of slashMap) {
      state = dispatch(state, { type: 'SEND_MESSAGE', text: item.command });
      const current = sessionById(state, 'sess-perm-fix');
      expect(current.rightPanelOpen).toBe(true);
      expect(current.activeRightPanelTab).toBe(item.surface);
    }

    state = dispatch(state, { type: 'SEND_MESSAGE', text: '/终端' });
    expect(sessionById(state, 'sess-perm-fix').termOpen).toBe(true);

    state = dispatch(state, { type: 'SEND_MESSAGE', text: '/分叉' });
    const forkedId = state.activeSessionId;
    expect(forkedId).not.toBeNull();
    if (forkedId) {
      expect(sessionById(state, forkedId).branchOrigin?.sessionId).toBe(
        'sess-perm-fix',
      );
    }

    state = dispatch(state, { type: 'SET_DEMO_SPEED', speed: 'fast' });
    state = dispatch(state, { type: 'SET_MOTION', motion: 'reduce' });
    state = dispatch(state, { type: 'SET_SEND_SHORTCUT', shortcut: 'enter' });
    state = dispatch(state, { type: 'TOGGLE_SIDEBAR' });

    const reset = dispatch(state, { type: 'RESET_ALL' });
    expect(reset).toEqual(createInitialExhibitionState());

    const resetThread = dispatch(state, {
      type: 'RESET_ALL',
      options: { initialView: 'thread', initialSessionId: 'sess-readonly' },
    });
    expect(resetThread.activeView).toBe('thread');
    expect(resetThread.activeSessionId).toBe('sess-readonly');
  });

  it('creates, renames, drafts, queues follow-ups, toggles context and emits off-screen toast', () => {
    let state = createInitialExhibitionState();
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
      title: 'Token 校准',
    });
    const createdId = state.activeSessionId;
    expect(createdId).not.toBeNull();
    if (!createdId) throw new Error('expected created session');

    state = dispatch(state, {
      type: 'UPDATE_DRAFT',
      draft: '整理明暗对比度',
    });
    expect(sessionById(state, createdId).draft).toBe('整理明暗对比度');

    state = dispatch(state, { type: 'SEND_MESSAGE', text: '整理明暗对比度' });
    expect(sessionById(state, createdId).draft).toBe('');
    expect(sessionById(state, createdId).phase).toBe('running');

    state = dispatch(state, {
      type: 'SEND_MESSAGE',
      text: '补充：附带数值校验',
    });
    expect(sessionById(state, createdId).queuedFollowUps).toEqual([
      '补充：附带数值校验',
    ]);

    state = dispatch(state, {
      type: 'RENAME_SESSION',
      sessionId: createdId,
      title: 'Tokens v5 校准',
    });
    expect(sessionById(state, createdId).title).toBe('Tokens v5 校准');

    state = openThread(state, 'sess-metrics');
    const ctx = sessionById(state, 'sess-metrics').contextItems[0];
    if (!ctx) throw new Error('expected context item');
    const prevGroup = ctx.group;
    state = dispatch(state, { type: 'TOGGLE_CONTEXT_ITEM', itemId: ctx.id });
    expect(sessionById(state, 'sess-metrics').contextItems[0]?.group).not.toBe(
      prevGroup,
    );

    // Background permission toast when navigating back home during scenario stream
    state = dispatch(state, {
      type: 'PLAY_SCENARIO',
      scenarioId: 'perm-code-edit',
    });
    state = dispatch(state, { type: 'GO_HOME' });
    state = tickStreamUntil(
      state,
      (current) => sessionById(current, 'sess-perm-fix').phase === 'permission',
    );
    const toast = state.toasts.find(
      (entry) => entry.actionSessionId === 'sess-perm-fix',
    );
    expect(toast?.actionSessionId).toBe('sess-perm-fix');
    if (toast) {
      state = dispatch(state, { type: 'DISMISS_TOAST', toastId: toast.id });
      expect(state.toasts.some((entry) => entry.id === toast.id)).toBe(false);
    }
  });
});
