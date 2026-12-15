import { describe, expect, it } from 'vitest';
import {
  CONTEXT_RING_WARN_PERCENT,
  ENGINEERING_EXCLUDED_SLASH_COMMANDS,
  SLASH_COMMANDS,
  applyMentionSelection,
  computeContextRingUsage,
  filterMentionCandidates,
  filterSlashCommands,
  isSlashCommandExcluded,
  parseMentionTrigger,
  parseSlashTrigger,
  resolveSlashCommand,
  shouldIgnoreComposerShortcut,
} from '../../apps/desktop/src/renderer/state/composer-commands';
import {
  INSPECTOR_DEFAULT_WIDTH,
  INSPECTOR_KEYBOARD_STEP,
  INSPECTOR_MAX_WIDTH,
  INSPECTOR_MIN_WIDTH,
  INSPECTOR_SHEET_MIN_MAIN_WIDTH,
  clampInspectorWidth,
  createInspectorState,
  inspectorReducer,
  isInspectorSheetMode,
  isTestFilePath,
} from '../../apps/desktop/src/renderer/state/inspector-state';
import {
  PALETTE_GROUP_ORDER,
  filterPaletteCommands,
  inboxPriority,
  matchesSearchTokens,
  prioritizeInboxItems,
  type InboxItem,
  type PaletteCommand,
} from '../../apps/desktop/src/renderer/state/command-palette';
import {
  inspectorUiStore,
  panelToSurface,
  surfaceToPanel,
} from '../../apps/desktop/src/renderer/state/inspector-ui-store';

describe('V22 composer commands and triggers', () => {
  it('exposes only engineering-safe slash commands and excludes demo-only ones', () => {
    const commands = SLASH_COMMANDS.map((command) => command.command);
    expect(commands).toEqual([
      '/改动',
      '/预览',
      '/产物',
      '/日志',
      '/上下文',
      '/能力',
      '/只读',
      '/写入前询问',
      '/分叉',
    ]);
    expect(ENGINEERING_EXCLUDED_SLASH_COMMANDS).toEqual([
      '/自动',
      '/终端',
      '/验收',
    ]);
    for (const excluded of ['/自动', '/终端', '/验收']) {
      expect(commands).not.toContain(excluded);
      expect(isSlashCommandExcluded(excluded)).toBe(true);
      expect(filterSlashCommands(excluded)).toEqual([]);
      expect(resolveSlashCommand(excluded)).toBeNull();
      expect(parseSlashTrigger(excluded, excluded.length)).toBeNull();
    }

    const surfaces = Object.fromEntries(
      SLASH_COMMANDS.filter((command) => command.kind === 'panel').map(
        (command) => [command.command, command.surface],
      ),
    );
    expect(surfaces).toEqual({
      '/改动': 'diff',
      '/预览': 'preview',
      '/产物': 'preview',
      '/日志': 'logs',
      '/上下文': 'context',
      '/能力': 'capabilities',
    });
    expect(resolveSlashCommand('/只读')).toMatchObject({
      kind: 'permission',
      permissionMode: 'read_only',
    });
    expect(resolveSlashCommand('/写入前询问 ')).toMatchObject({
      kind: 'permission',
      permissionMode: 'workspace_write',
    });
    expect(resolveSlashCommand('/分叉')).toMatchObject({
      kind: 'thread',
      action: 'branch',
    });
  });

  it('parses a single-line leading slash trigger and filters by prefix', () => {
    const all = parseSlashTrigger('/', 1);
    expect(all?.commands).toHaveLength(SLASH_COMMANDS.length);
    expect(all).toMatchObject({ kind: 'slash', start: 0, end: 1, query: '/' });

    const exact = parseSlashTrigger('/改动', 3);
    expect(exact?.commands.map((command) => command.command)).toEqual([
      '/改动',
    ]);
    expect(parseSlashTrigger('/改', 2)?.query).toBe('/改');
    expect(
      parseSlashTrigger('/改', 2)?.commands.map((command) => command.command),
    ).toEqual(['/改动']);
    expect(parseSlashTrigger('/写', 2)?.commands.map((c) => c.command)).toEqual(
      ['/写入前询问'],
    );
    expect(filterSlashCommands('').map((command) => command.command)).toEqual(
      commandsOf(SLASH_COMMANDS),
    );

    expect(parseSlashTrigger(' /改动', 4)).toBeNull();
    expect(parseSlashTrigger('/改动\n', 3)).toBeNull();
    expect(parseSlashTrigger('/改动 后续', 7)).toBeNull();
    expect(parseSlashTrigger('/改动', 0)).toBeNull();
    expect(parseSlashTrigger('/不存在', 4)).toBeNull();
    expect(parseSlashTrigger('普通文本', 4)).toBeNull();
  });

  it('guards IME composition shortcuts', () => {
    expect(shouldIgnoreComposerShortcut({ isComposing: true })).toBe(true);
    expect(shouldIgnoreComposerShortcut({ keyCode: 229 })).toBe(true);
    expect(
      shouldIgnoreComposerShortcut({ isComposing: true, keyCode: 13 }),
    ).toBe(true);
    expect(shouldIgnoreComposerShortcut({ isComposing: false })).toBe(false);
    expect(shouldIgnoreComposerShortcut({ keyCode: 13 })).toBe(false);
    expect(shouldIgnoreComposerShortcut({})).toBe(false);
  });

  it('parses word-start after triggers and filters candidates', () => {
    expect(parseMentionTrigger('@', 1)).toEqual({
      start: 0,
      end: 1,
      query: '',
    });
    expect(parseMentionTrigger('看看 @path', 8)).toEqual({
      start: 3,
      end: 8,
      query: 'path',
    });
    expect(parseMentionTrigger('first\n@src/a', 12)).toEqual({
      start: 6,
      end: 12,
      query: 'src/a',
    });
    expect(parseMentionTrigger('mail a@b.ts', 10)).toBeNull();
    expect(parseMentionTrigger('hi @foo bar', 11)).toBeNull();
    expect(parseMentionTrigger('没有引用', 4)).toBeNull();

    const candidates = [
      { path: 'src/app.ts', summary: '应用入口' },
      { path: 'docs/guide.md', summary: 'User Guide' },
      { path: 'src/login.ts', summary: '登录修复' },
    ];
    const all = filterMentionCandidates(candidates, '');
    expect(all).toBe(candidates);
    expect(filterMentionCandidates(candidates, 'LOGIN')).toEqual([
      candidates[2],
    ]);
    expect(filterMentionCandidates(candidates, '@guide')).toEqual([
      candidates[1],
    ]);
    expect(filterMentionCandidates(candidates, '登录')).toEqual([
      candidates[2],
    ]);
    expect(filterMentionCandidates(candidates, '不存在')).toEqual([]);
  });

  it('inserts selected mention paths cleanly in the middle and at the end', () => {
    const endText = 'ask @pa';
    const endTrigger = parseMentionTrigger(endText, endText.length);
    expect(endTrigger).not.toBeNull();
    if (endTrigger !== null) {
      expect(applyMentionSelection(endText, endTrigger, 'src/app.ts')).toBe(
        'ask @src/app.ts ',
      );
      expect(applyMentionSelection(endText, endTrigger, '@src/app.ts')).toBe(
        'ask @src/app.ts ',
      );
    }

    const middleText = 'ask @pa now';
    const middleTrigger = parseMentionTrigger(middleText, 7);
    expect(middleTrigger).toEqual({ start: 4, end: 7, query: 'pa' });
    if (middleTrigger !== null) {
      expect(
        applyMentionSelection(middleText, middleTrigger, 'src/app.ts'),
      ).toBe('ask @src/app.ts now');
    }
  });

  it('computes context ring usage with an 80 percent warning threshold', () => {
    expect(CONTEXT_RING_WARN_PERCENT).toBe(80);
    expect(computeContextRingUsage(0, 1000)).toEqual({
      percent: 0,
      warn: false,
    });
    expect(computeContextRingUsage(790, 1000)).toEqual({
      percent: 79,
      warn: false,
    });
    expect(computeContextRingUsage(800, 1000)).toEqual({
      percent: 80,
      warn: true,
    });
    expect(computeContextRingUsage(1000, 1000)).toEqual({
      percent: 100,
      warn: true,
    });
    expect(computeContextRingUsage(4000, 1000)).toEqual({
      percent: 100,
      warn: true,
    });
    expect(computeContextRingUsage(-10, 1000)).toEqual({
      percent: 0,
      warn: false,
    });
    expect(computeContextRingUsage(0, 0)).toEqual({
      percent: 0,
      warn: false,
    });
    expect(computeContextRingUsage(10, 0)).toEqual({
      percent: 100,
      warn: true,
    });
  });
});

describe('V22 inspector state controller', () => {
  it('exports the V22 geometry constants and sanitized initial state', () => {
    expect(INSPECTOR_DEFAULT_WIDTH).toBe(440);
    expect(INSPECTOR_MIN_WIDTH).toBe(340);
    expect(INSPECTOR_MAX_WIDTH).toBe(680);
    expect(INSPECTOR_KEYBOARD_STEP).toBe(24);
    expect(INSPECTOR_SHEET_MIN_MAIN_WIDTH).toBe(460);

    expect(createInspectorState()).toEqual({
      open: false,
      activeSurface: null,
      tabs: [],
      width: 440,
      maximized: false,
      diffMode: 'inline',
      hideTests: false,
    });
    expect(
      createInspectorState({
        open: true,
        tabs: ['diff', 'preview', 'diff'],
        activeSurface: 'preview',
        width: 900,
        diffMode: 'split',
        hideTests: true,
        maximized: true,
      }),
    ).toEqual({
      open: true,
      activeSurface: 'preview',
      tabs: ['diff', 'preview'],
      width: 680,
      maximized: true,
      diffMode: 'split',
      hideTests: true,
    });
    expect(
      createInspectorState({ tabs: ['diff'], activeSurface: 'logs' })
        .activeSurface,
    ).toBeNull();
  });

  it('clamps widths and detects sheet mode strictly below 460px of main space', () => {
    expect(clampInspectorWidth(100)).toBe(340);
    expect(clampInspectorWidth(340)).toBe(340);
    expect(clampInspectorWidth(500)).toBe(500);
    expect(clampInspectorWidth(999)).toBe(680);
    expect(clampInspectorWidth(Number.NaN)).toBe(440);
    expect(clampInspectorWidth(Number.POSITIVE_INFINITY)).toBe(440);

    expect(isInspectorSheetMode(1440, 440)).toBe(false);
    expect(isInspectorSheetMode(900, 440)).toBe(false);
    expect(isInspectorSheetMode(899, 440)).toBe(true);
    expect(isInspectorSheetMode(800, 340)).toBe(false);
    expect(isInspectorSheetMode(799, 340)).toBe(true);
  });

  it('opens, adds, activates, toggles and closes tabs without destroying state', () => {
    let state = createInspectorState();
    state = inspectorReducer(state, { type: 'OPEN_SURFACE', surface: 'diff' });
    expect(state).toMatchObject({
      open: true,
      activeSurface: 'diff',
      tabs: ['diff'],
    });

    state = inspectorReducer(state, {
      type: 'OPEN_SURFACE',
      surface: 'preview',
    });
    state = inspectorReducer(state, { type: 'ADD_SURFACE', surface: 'logs' });
    expect(state.tabs).toEqual(['diff', 'preview', 'logs']);
    expect(state.activeSurface).toBe('logs');

    state = inspectorReducer(state, {
      type: 'OPEN_SURFACE',
      surface: 'diff',
    });
    expect(state.tabs).toEqual(['diff', 'preview', 'logs']);
    expect(state.activeSurface).toBe('diff');

    state = inspectorReducer(state, {
      type: 'ACTIVATE_SURFACE',
      surface: 'preview',
    });
    expect(state.activeSurface).toBe('preview');

    const unchanged = inspectorReducer(state, {
      type: 'ACTIVATE_SURFACE',
      surface: 'capabilities',
    });
    expect(unchanged).toBe(state);

    state = inspectorReducer(state, {
      type: 'CLOSE_SURFACE',
      surface: 'preview',
    });
    expect(state.tabs).toEqual(['diff', 'logs']);
    expect(state.activeSurface).toBe('logs');

    state = inspectorReducer(state, {
      type: 'CLOSE_SURFACE',
      surface: 'logs',
    });
    expect(state.tabs).toEqual(['diff']);
    expect(state.activeSurface).toBe('diff');

    state = inspectorReducer(state, {
      type: 'CLOSE_SURFACE',
      surface: 'diff',
    });
    expect(state.tabs).toEqual([]);
    expect(state.activeSurface).toBeNull();
    expect(state.open).toBe(true);

    state = inspectorReducer(state, {
      type: 'TOGGLE_SURFACE',
      surface: 'context',
    });
    expect(state.tabs).toEqual(['context']);
    expect(state.activeSurface).toBe('context');
    state = inspectorReducer(state, {
      type: 'TOGGLE_SURFACE',
      surface: 'context',
    });
    expect(state.tabs).toEqual([]);
    expect(state.activeSurface).toBeNull();
  });

  it('closes inactive tabs without changing the active surface', () => {
    let state = createInspectorState({
      open: true,
      tabs: ['diff', 'preview', 'logs'],
      activeSurface: 'preview',
    });
    state = inspectorReducer(state, {
      type: 'CLOSE_SURFACE',
      surface: 'logs',
    });
    expect(state.tabs).toEqual(['diff', 'preview']);
    expect(state.activeSurface).toBe('preview');
    expect(
      inspectorReducer(state, { type: 'CLOSE_SURFACE', surface: 'preview' })
        .activeSurface,
    ).toBe('diff');
  });

  it('toggles the panel, restores tabs and keeps geometry and preferences', () => {
    let state = createInspectorState({
      open: true,
      tabs: ['diff', 'preview'],
      activeSurface: 'preview',
      width: 512,
      diffMode: 'split',
      hideTests: true,
    });
    state = inspectorReducer(state, { type: 'SET_WIDTH', width: 1000 });
    expect(state.width).toBe(680);
    state = inspectorReducer(state, {
      type: 'STEP_WIDTH',
      direction: 'decrease',
    });
    expect(state.width).toBe(656);
    state = inspectorReducer(state, {
      type: 'STEP_WIDTH',
      direction: 'decrease',
    });
    expect(state.width).toBe(632);
    state = inspectorReducer(state, { type: 'SET_WIDTH', width: 340 });
    state = inspectorReducer(state, {
      type: 'STEP_WIDTH',
      direction: 'decrease',
    });
    expect(state.width).toBe(340);
    state = inspectorReducer(state, { type: 'SET_WIDTH', width: 680 });
    state = inspectorReducer(state, {
      type: 'STEP_WIDTH',
      direction: 'increase',
    });
    expect(state.width).toBe(680);
    state = inspectorReducer(state, { type: 'SET_WIDTH', width: 440 });
    state = inspectorReducer(state, {
      type: 'STEP_WIDTH',
      direction: 'increase',
    });
    expect(state.width).toBe(464);
    expect(INSPECTOR_KEYBOARD_STEP).toBe(24);

    state = inspectorReducer(state, { type: 'TOGGLE_MAXIMIZED' });
    expect(state.maximized).toBe(true);
    state = inspectorReducer(state, { type: 'TOGGLE_MAXIMIZED' });
    expect(state.maximized).toBe(false);

    state = inspectorReducer(state, { type: 'SET_WIDTH', width: 500 });
    state = inspectorReducer(state, { type: 'TOGGLE_PANEL' });
    expect(state).toMatchObject({
      open: false,
      tabs: ['diff', 'preview'],
      activeSurface: 'preview',
      width: 500,
      diffMode: 'split',
      hideTests: true,
    });
    state = inspectorReducer(state, { type: 'TOGGLE_PANEL' });
    expect(state).toMatchObject({
      open: true,
      activeSurface: 'preview',
      tabs: ['diff', 'preview'],
    });

    state = inspectorReducer(state, { type: 'SET_PANEL_OPEN', open: false });
    expect(state.open).toBe(false);
    expect(state.tabs).toEqual(['diff', 'preview']);
    state = inspectorReducer(state, { type: 'SET_PANEL_OPEN', open: true });
    expect(state.open).toBe(true);
    expect(state.activeSurface).toBe('preview');
  });

  it('tracks diff preferences and classifies test file paths', () => {
    let state = createInspectorState();
    state = inspectorReducer(state, {
      type: 'SET_DIFF_MODE',
      mode: 'split',
    });
    expect(state.diffMode).toBe('split');
    state = inspectorReducer(state, { type: 'SET_HIDE_TESTS', hide: true });
    expect(state.hideTests).toBe(true);
    state = inspectorReducer(state, { type: 'TOGGLE_HIDE_TESTS' });
    expect(state.hideTests).toBe(false);
    state = inspectorReducer(state, { type: 'TOGGLE_HIDE_TESTS' });
    expect(state.hideTests).toBe(true);

    expect(isTestFilePath('src/foo.test.ts')).toBe(true);
    expect(isTestFilePath('src/foo.test.tsx')).toBe(true);
    expect(isTestFilePath('src/foo.spec.ts')).toBe(true);
    expect(isTestFilePath('apps/desktop/src/__tests__/foo.ts')).toBe(true);
    expect(isTestFilePath('tests/contract/v22.test.ts')).toBe(true);
    expect(isTestFilePath('src/tests/helper.ts')).toBe(true);
    expect(isTestFilePath('src\\tests\\helper.ts')).toBe(true);
    expect(isTestFilePath('SRC/Foo.TEST.TS')).toBe(true);

    expect(isTestFilePath('src/foo.ts')).toBe(false);
    expect(isTestFilePath('src/contest/foo.ts')).toBe(false);
    expect(isTestFilePath('src/testing/foo.ts')).toBe(false);
    expect(isTestFilePath('src/attest.ts')).toBe(false);
    expect(isTestFilePath('src/tests')).toBe(false);
    expect(isTestFilePath('src/foo.test')).toBe(false);
    expect(isTestFilePath('')).toBe(false);
  });
});

describe('V22 command palette, sidebar search and inbox priority', () => {
  it('matches space-separated AND tokens across fields, case-insensitively', () => {
    expect(matchesSearchTokens('', ['anything'])).toBe(true);
    expect(matchesSearchTokens('   ', ['anything'])).toBe(true);
    expect(
      matchesSearchTokens('修复 登录', ['修复登录接口', 'src/login.ts']),
    ).toBe(true);
    expect(
      matchesSearchTokens('login FIX', ['Login Fix', 'src/login.ts']),
    ).toBe(true);
    expect(matchesSearchTokens('FIX login', ['Login Fix'])).toBe(true);
    expect(matchesSearchTokens('修复 缺失', ['修复登录接口'])).toBe(false);
    expect(
      matchesSearchTokens('pioneer', [null, undefined, 'Workspace Pioneer']),
    ).toBe(true);
    expect(matchesSearchTokens('pioneer', [null, undefined])).toBe(false);
  });

  it('filters palette commands while preserving group ordering', () => {
    const commands: PaletteCommand[] = [
      {
        id: 'workspace-settings',
        group: 'workspace',
        label: '打开设置',
        hint: '偏好与快捷键',
      },
      {
        id: 'thread-alpha',
        group: 'threads',
        label: 'Alpha 登录修复',
        hint: '登录 diff 审查',
      },
      {
        id: 'inspector-diff',
        group: 'inspector',
        label: '切换到改动 Diff',
        keywords: ['diff', '改动'],
      },
      {
        id: 'navigation-home',
        group: 'navigation',
        label: '返回主页',
      },
      {
        id: 'thread-beta',
        group: 'threads',
        label: 'Beta 文档整理',
        hint: 'workspace 整理',
      },
      {
        id: 'inspector-context',
        group: 'inspector',
        label: '打开上下文面板',
      },
    ];
    const snapshot = [...commands];

    expect(PALETTE_GROUP_ORDER).toEqual([
      'threads',
      'navigation',
      'inspector',
      'workspace',
    ]);
    expect(filterPaletteCommands(commands, '').map((c) => c.id)).toEqual([
      'thread-alpha',
      'thread-beta',
      'navigation-home',
      'inspector-diff',
      'inspector-context',
      'workspace-settings',
    ]);
    expect(filterPaletteCommands(commands, 'diff').map((c) => c.id)).toEqual([
      'thread-alpha',
      'inspector-diff',
    ]);
    expect(
      filterPaletteCommands(commands, '改动 Diff').map((c) => c.id),
    ).toEqual(['inspector-diff']);
    expect(filterPaletteCommands(commands, '登录').map((c) => c.id)).toEqual([
      'thread-alpha',
    ]);
    expect(
      filterPaletteCommands(commands, 'workspace 整理').map((c) => c.id),
    ).toEqual(['thread-beta']);
    expect(filterPaletteCommands(commands, '不存在')).toEqual([]);
    expect(commands).toEqual(snapshot);
  });

  it('prioritizes inbox attention items and separates snoozed wake items', () => {
    const items: InboxItem[] = [
      {
        id: 'denied-old',
        phase: 'denied',
        triageState: 'active',
        updatedAt: 100,
      },
      {
        id: 'running-mid',
        phase: 'running',
        triageState: 'active',
        updatedAt: 150,
      },
      {
        id: 'verifying-new',
        phase: 'verifying',
        triageState: 'active',
        updatedAt: 500,
      },
      {
        id: 'snoozed-a',
        phase: 'permission',
        triageState: 'snoozed',
        updatedAt: 900,
      },
      {
        id: 'permission-new',
        phase: 'permission',
        triageState: 'active',
        updatedAt: 200,
      },
      {
        id: 'settled-hidden',
        phase: 'permission',
        triageState: 'settled',
        updatedAt: 999,
      },
      {
        id: 'stopping-new',
        phase: 'stopping',
        triageState: 'active',
        updatedAt: 300,
      },
      {
        id: 'applied-old',
        phase: 'applied',
        triageState: 'active',
        updatedAt: 50,
      },
      {
        id: 'empty-newest',
        phase: 'empty',
        triageState: 'active',
        updatedAt: 700,
      },
      {
        id: 'snoozed-b',
        phase: 'running',
        triageState: 'snoozed',
        updatedAt: 10,
      },
    ];
    const snapshot = [...items];
    const result = prioritizeInboxItems(items);

    expect(result.attention.map((item) => item.id)).toEqual([
      'permission-new',
      'denied-old',
      'stopping-new',
      'running-mid',
      'empty-newest',
      'verifying-new',
      'applied-old',
    ]);
    expect(result.snoozed.map((item) => item.id)).toEqual([
      'snoozed-a',
      'snoozed-b',
    ]);
    expect(items).toEqual(snapshot);

    expect(inboxPriority('permission')).toBe(1);
    expect(inboxPriority('denied')).toBe(1);
    expect(inboxPriority('running')).toBe(2);
    expect(inboxPriority('stopping')).toBe(2);
    expect(inboxPriority('applied')).toBe(3);
    expect(inboxPriority('verifying')).toBe(3);
    expect(inboxPriority('empty')).toBe(3);
  });

  it('breaks equal priority and equal timestamp ties by input order', () => {
    const items: InboxItem[] = [
      {
        id: 'first',
        phase: 'permission',
        triageState: 'active',
        updatedAt: 500,
      },
      {
        id: 'second',
        phase: 'denied',
        triageState: 'active',
        updatedAt: 500,
      },
      {
        id: 'third',
        phase: 'running',
        triageState: 'active',
        updatedAt: 500,
      },
    ];
    expect(
      prioritizeInboxItems(items).attention.map((item) => item.id),
    ).toEqual(['first', 'second', 'third']);
  });
});

describe('V22 per-session inspector UI store', () => {
  it('tracks collapse, maximize, diffMode and hideTests per session independently', () => {
    const a = 'session:a' as const;
    const b = 'session:b' as const;

    expect(panelToSurface('outputs')).toBe('preview');
    expect(surfaceToPanel('preview')).toBe('outputs');

    inspectorUiStore.focusPanel(a, 'diff');
    expect(inspectorUiStore.get(a)).toMatchObject({
      collapsed: false,
      lastPanel: 'diff',
      inspector: { activeSurface: 'diff', open: true, maximized: false },
    });

    inspectorUiStore.toggleMaximize(a);
    expect(inspectorUiStore.get(a).inspector.maximized).toBe(true);

    inspectorUiStore.setCollapsed(a, true);
    expect(inspectorUiStore.get(a)).toMatchObject({
      collapsed: true,
      inspector: { maximized: false },
    });

    inspectorUiStore.setDiffMode(a, 'split');
    inspectorUiStore.setHideTests(a, true);
    expect(inspectorUiStore.get(a).inspector.diffMode).toBe('split');
    expect(inspectorUiStore.get(a).inspector.hideTests).toBe(true);

    expect(inspectorUiStore.get(b)).toMatchObject({
      collapsed: false,
      lastPanel: 'diff',
      inspector: { diffMode: 'inline', hideTests: false, maximized: false },
    });
  });
});

function commandsOf(
  commands: readonly { readonly command: string }[],
): string[] {
  return commands.map((command) => command.command);
}
