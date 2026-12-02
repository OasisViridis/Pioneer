import { describe, expect, it } from 'vitest';
import { createInitialDemoState } from '../../apps/desktop/src/renderer/exhibition/engine/scenarios';
import {
  exhibitionDemoReducer,
  type DemoAction,
} from '../../apps/desktop/src/renderer/exhibition/engine/reducer';
import type {
  DemoPermissionBlock,
  DemoSession,
  DemoState,
} from '../../apps/desktop/src/renderer/exhibition/engine/types';

const dispatch = (state: DemoState, action: DemoAction): DemoState =>
  exhibitionDemoReducer(state, action);

const openSession = (state: DemoState, sessionId: string): DemoState =>
  dispatch(state, { type: 'OPEN_SESSION', sessionId });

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

  it('seeds three sessions, three open tabs and lands on the library view', () => {
    const state = createInitialDemoState();
    expect(state.sessions.map((session) => session.id)).toEqual([
      'sess-perm-fix',
      'sess-metrics',
      'sess-readonly',
    ]);
    expect(state.openSessionIds).toEqual([
      'sess-perm-fix',
      'sess-metrics',
      'sess-readonly',
    ]);
    expect(state.activeView).toBe('library');
    expect(state.pet.visible).toBe(true);
    expect(state.toasts).toEqual([]);
  });

  it('parks the first scenario at an inline permission card', () => {
    const state = createInitialDemoState();
    const session = sessionById(state, 'sess-perm-fix');
    expect(session.phase).toBe('permission');
    expect(session.permMode).toBe('ask');
    expect(session.stepCursor).toBe(2);
    const permission = permissionBlockOf(session);
    expect(permission?.status).toBe('open');
    expect(permission?.operation).toBe('edit_file');
    expect(permission?.scope).toContain('≤64 KiB');
  });

  it('seeds the metrics scenario applied with a report preview', () => {
    const state = createInitialDemoState();
    const session = sessionById(state, 'sess-metrics');
    expect(session.phase).toBe('applied');
    expect(session.preview?.kind).toBe('report');
    expect(session.checks).toHaveLength(4);
    expect(session.grants).toHaveLength(1);
  });

  it('seeds the readonly scenario on the readonly workspace with terminal history', () => {
    const state = createInitialDemoState();
    const session = sessionById(state, 'sess-readonly');
    expect(session.workspaceId).toBe('ws-lantern');
    expect(session.permMode).toBe('read');
    expect(session.terminalHistory.length).toBeGreaterThan(0);
    expect(
      session.terminalHistory.some((entry) => entry.status === 'blocked'),
    ).toBe(true);
    expect(session.blocks.some((block) => block.kind === 'permission')).toBe(
      false,
    );
  });
});

describe('exhibition demo engine · scenario 1 close-out', () => {
  it('approves once, streams to applied, verifies and delivers v1', () => {
    let state = openSession(createInitialDemoState(), 'sess-perm-fix');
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
    expect(
      applied.checks.filter((check) => check.kind === 'auto'),
    ).toHaveLength(3);
    expect(
      applied.checks.filter((check) => check.kind === 'manual'),
    ).toHaveLength(1);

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

  it('intercepts a replay after two read steps before asking for permission', () => {
    let state = createInitialDemoState();
    state = dispatch(state, {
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
      expect(runBlock.steps[0]?.status).toBe('done');
      expect(runBlock.steps[1]?.status).toBe('done');
      expect(runBlock.steps[2]?.status).toBe('waiting');
    }
    expect(permissionBlockOf(interrupted)?.status).toBe('open');
  });

  it('keeps the discussion on deny and reopens on recheck', () => {
    let state = openSession(createInitialDemoState(), 'sess-perm-fix');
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

  it('runs the metrics scenario through verify and delivery', () => {
    let state = openSession(createInitialDemoState(), 'sess-metrics');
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
  });
});

describe('exhibition demo engine · readonly boundaries', () => {
  it('blocks a write request in the readonly workspace without a permission card', () => {
    let state = openSession(createInitialDemoState(), 'sess-readonly');
    const before = sessionById(state, 'sess-readonly');
    expect(before.blocks.some((block) => block.kind === 'permission')).toBe(
      false,
    );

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
  });

  it('refuses to switch a readonly workspace into ask or auto', () => {
    let state = openSession(createInitialDemoState(), 'sess-readonly');
    const toastCount = state.toasts.length;
    state = dispatch(state, { type: 'SET_PERMISSION_MODE', mode: 'auto' });
    expect(sessionById(state, 'sess-readonly').permMode).toBe('read');
    expect(state.toasts.length).toBe(toastCount + 1);
    expect(state.toasts[state.toasts.length - 1]?.tone).toBe('warn');

    state = dispatch(state, { type: 'SET_PERMISSION_MODE', mode: 'ask' });
    expect(sessionById(state, 'sess-readonly').permMode).toBe('read');
  });
});

describe('exhibition demo engine · slash commands and queuing', () => {
  it('opens modules through slash commands', () => {
    let state = openSession(createInitialDemoState(), 'sess-metrics');
    state = dispatch(state, { type: 'SEND_MESSAGE', text: '/改动' });
    const session = sessionById(state, 'sess-metrics');
    expect(session.sideModules).toContain('changes');
    expect(session.activeSideModule).toBe('changes');
  });

  it('switches permission mode through /只读', () => {
    let state = openSession(createInitialDemoState(), 'sess-perm-fix');
    state = dispatch(state, { type: 'SEND_MESSAGE', text: '/只读' });
    expect(sessionById(state, 'sess-perm-fix').permMode).toBe('read');
  });

  it('inserts a divider when the model changes after messages exist', () => {
    let state = openSession(createInitialDemoState(), 'sess-metrics');
    state = dispatch(state, { type: 'SET_MODEL', model: 'Claude Opus 5.5' });
    const session = sessionById(state, 'sess-metrics');
    expect(session.model).toBe('Claude Opus 5.5');
    const last = session.blocks[session.blocks.length - 1];
    expect(last?.kind).toBe('divider');
    if (last?.kind === 'divider') {
      expect(last.label).toContain('Claude Opus 5.5');
    }
  });

  it('queues a follow-up while a run is streaming', () => {
    let state = createInitialDemoState();
    state = dispatch(state, {
      type: 'PLAY_SCENARIO',
      scenarioId: 'perm-code-edit',
    });
    expect(sessionById(state, 'sess-perm-fix').phase).toBe('running');
    state = dispatch(state, {
      type: 'SEND_MESSAGE',
      text: '补充：注意 Esc 关闭后的焦点行为',
    });
    const session = sessionById(state, 'sess-perm-fix');
    expect(session.phase).toBe('running');
    expect(session.queuedFollowUps).toEqual([
      '补充：注意 Esc 关闭后的焦点行为',
    ]);
    const lastUser = session.blocks.findLast((block) => block.kind === 'user');
    expect(lastUser?.kind).toBe('user');
    if (lastUser?.kind === 'user') expect(lastUser.queued).toBe(true);
  });
});

describe('exhibition demo engine · layout presets', () => {
  it('applies all four presets with their reviewed payloads', () => {
    let state = openSession(createInitialDemoState(), 'sess-perm-fix');

    state = dispatch(state, { type: 'APPLY_LAYOUT_PRESET', preset: 'focus' });
    let session = sessionById(state, 'sess-perm-fix');
    expect(session.sideModules).toEqual([]);
    expect(session.activeSideModule).toBeNull();
    expect(session.termDrawerOpen).toBe(false);

    state = dispatch(state, { type: 'APPLY_LAYOUT_PRESET', preset: 'review' });
    session = sessionById(state, 'sess-perm-fix');
    expect(session.sideModules).toEqual(['changes', 'log']);
    expect(session.activeSideModule).toBe('changes');
    expect(session.splitRatio).toBe(56);

    state = dispatch(state, { type: 'APPLY_LAYOUT_PRESET', preset: 'deliver' });
    session = sessionById(state, 'sess-perm-fix');
    expect(session.sideModules).toEqual(['preview', 'deliver']);
    expect(session.activeSideModule).toBe('deliver');
    expect(session.splitRatio).toBe(54);

    state = dispatch(state, { type: 'APPLY_LAYOUT_PRESET', preset: 'console' });
    session = sessionById(state, 'sess-perm-fix');
    expect(session.sideModules).toEqual(['context', 'caps', 'changes']);
    expect(session.activeSideModule).toBe('context');
    expect(session.splitRatio).toBe(56);
    expect(session.termDrawerOpen).toBe(true);
  });

  it('clamps split ratios and restores a saved custom layout', () => {
    let state = openSession(createInitialDemoState(), 'sess-perm-fix');
    state = dispatch(state, { type: 'SET_SPLIT_RATIO', ratio: 5 });
    expect(sessionById(state, 'sess-perm-fix').splitRatio).toBe(22);
    state = dispatch(state, { type: 'SET_SPLIT_RATIO', ratio: 95 });
    expect(sessionById(state, 'sess-perm-fix').splitRatio).toBe(78);

    state = dispatch(state, { type: 'SAVE_CUSTOM_LAYOUT' });
    state = dispatch(state, { type: 'APPLY_LAYOUT_PRESET', preset: 'focus' });
    state = dispatch(state, { type: 'RESTORE_CUSTOM_LAYOUT' });
    expect(sessionById(state, 'sess-perm-fix').splitRatio).toBe(78);
  });
});

describe('exhibition demo engine · tabs, inbox and pets', () => {
  it('closes and reopens the most recently closed tab', () => {
    let state = openSession(createInitialDemoState(), 'sess-metrics');
    state = dispatch(state, {
      type: 'CLOSE_SESSION_TAB',
      sessionId: 'sess-metrics',
    });
    expect(state.openSessionIds).toEqual(['sess-perm-fix', 'sess-readonly']);
    expect(state.closedSessionIds).toEqual(['sess-metrics']);
    expect(state.activeView).toBe('sess-readonly');

    state = dispatch(state, { type: 'REOPEN_LAST_CLOSED' });
    expect(state.openSessionIds).toEqual([
      'sess-perm-fix',
      'sess-readonly',
      'sess-metrics',
    ]);
    expect(state.closedSessionIds).toEqual([]);
    expect(state.activeView).toBe('sess-metrics');
  });

  it('snoozes and unsnoozes an inbox item', () => {
    let state = openSession(createInitialDemoState(), 'sess-metrics');
    state = dispatch(state, { type: 'SNOOZE_INBOX_ITEM' });
    expect(sessionById(state, 'sess-metrics').snoozedUntil).not.toBeNull();
    state = dispatch(state, { type: 'UN_SNOOZE_INBOX_ITEM' });
    expect(sessionById(state, 'sess-metrics').snoozedUntil).toBeNull();
  });

  it('cycles pet bubbles, clamps position and toggles visibility', () => {
    let state = createInitialDemoState();
    state = dispatch(state, { type: 'CLICK_PET_BUBBLE' });
    expect(state.pet.bubbleIndex).toBe(1);
    expect(state.pet.bubbleText).not.toBeNull();
    expect(state.pet.pose).toBe('listening');

    state = dispatch(state, {
      type: 'SET_PET_POSITION',
      xOffset: 9999,
      yOffset: -9999,
    });
    expect(state.pet.xOffset).toBe(800);
    expect(state.pet.yOffset).toBe(-800);

    state = dispatch(state, { type: 'TOGGLE_PET_TUCKED' });
    expect(state.pet.tucked).toBe(true);
    state = dispatch(state, { type: 'TOGGLE_PET_VISIBLE' });
    expect(state.pet.visible).toBe(false);
  });
});

describe('exhibition demo engine · restricted terminal', () => {
  it('accepts whitelisted commands and rejects everything else', () => {
    let state = openSession(createInitialDemoState(), 'sess-readonly');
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
    const blocked = history[history.length - 1];
    expect(blocked?.status).toBe('blocked');
    expect(blocked?.output).toContain('已拒绝');

    state = dispatch(state, { type: 'RUN_TERMINAL_COMMAND', command: 'help' });
    history = sessionById(state, 'sess-readonly').terminalHistory;
    expect(history[history.length - 1]?.status).toBe('info');

    state = dispatch(state, { type: 'RUN_TERMINAL_COMMAND', command: 'clear' });
    expect(sessionById(state, 'sess-readonly').terminalHistory).toEqual([]);
  });
});

describe('exhibition demo engine · reset', () => {
  it('returns a pristine state after RESET_ALL', () => {
    let state = openSession(createInitialDemoState(), 'sess-metrics');
    state = dispatch(state, { type: 'SET_MODEL', model: 'Qwen3-Coder 32B' });
    state = dispatch(state, { type: 'CLICK_PET_BUBBLE' });
    state = dispatch(state, { type: 'SET_LIBRARY_QUERY', query: 'pioneer' });

    const reset = dispatch(state, { type: 'RESET_ALL' });
    expect(reset).toEqual(createInitialDemoState());
  });
});
