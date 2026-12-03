export type DemoActiveView = 'home' | 'thread';

export type NavEntry = { view: 'home' } | { view: 'thread'; sessionId: string };

export type DemoTriageState = 'active' | 'snoozed' | 'settled';

export interface DemoUndoTriage {
  label: string;
  sessionId: string;
  previousTriage: DemoTriageState;
  previousSnoozeLabel: string | null;
}

export type RightPanelSurfaceKind =
  'diff' | 'preview' | 'deliver' | 'context' | 'logs' | 'capabilities';

export type DemoEnvironment = 'local' | 'worktree';

export type DemoWorkspaceKind = 'code' | 'doc' | 'map' | 'image';

export type DemoPermissionMode = 'read' | 'ask' | 'auto';

export type DemoSpeed = 'slow' | 'normal' | 'fast';

export type DemoPhase =
  | 'empty'
  | 'running'
  | 'permission'
  | 'denied'
  | 'stopping'
  | 'stopped'
  | 'applied'
  | 'verifying'
  | 'verified'
  | 'delivered';

export type DemoModelId =
  'Claude Opus 5.5' | 'Claude Sonnet 5.5' | 'DeepSeek V4.1' | 'Qwen3-Coder 32B';

export type DemoScenarioId =
  'perm-code-edit' | 'metrics-report' | 'readonly-audit';

export interface DemoWorkspace {
  id: string;
  name: string;
  kind: DemoWorkspaceKind;
  summary: string;
  pathLabel: string;
  branch: string;
  technologies: string[];
  pinned: boolean;
  readOnly: boolean;
  starterPrompts: string[];
}

export type DemoRunStepStatus =
  'pending' | 'running' | 'done' | 'waiting' | 'stopped';

export type DemoRunTool =
  | 'read_file'
  | 'list_directory'
  | 'search_in_files'
  | 'edit_file'
  | 'run_verify';

export interface DemoRunStep {
  id: string;
  title: string;
  tool?: DemoRunTool;
  target?: string;
  status: DemoRunStepStatus;
  detail: string;
  durationMs?: number;
}

export interface DemoDiffHunkLine {
  type: 'ctx' | 'add' | 'del';
  oldLine?: number;
  newLine?: number;
  text: string;
}

export interface DemoDiffFile {
  path: string;
  additions: number;
  deletions: number;
  reason: string;
  hunks: DemoDiffHunkLine[];
}

export interface DemoPreviewStat {
  label: string;
  value: string;
}

export interface DemoPreviewReportRow {
  metric: string;
  baseline: string;
  pioneer: string;
  delta: string;
  ratio: number;
}

export type DemoPreviewData =
  | {
      kind: 'code';
      title: string;
      subtitle: string;
      codePath: string;
      snippet: string;
      stats: DemoPreviewStat[];
    }
  | {
      kind: 'report';
      title: string;
      subtitle: string;
      summaryRows: DemoPreviewReportRow[];
      footnote: string;
    };

export type DemoCheckKind = 'auto' | 'manual';

export type DemoCheckStatus = 'idle' | 'running' | 'pass' | 'fail';

export interface DemoCheckItem {
  id: string;
  label: string;
  kind: DemoCheckKind;
  status: DemoCheckStatus;
  detail: string;
}

export interface DemoTerminalEntry {
  id: string;
  command: string;
  status: 'ok' | 'blocked' | 'info';
  output: string;
  timestamp: string;
}

export interface DemoContextItem {
  id: string;
  path: string;
  kind: 'file' | 'spec' | 'log';
  sizeLabel: string;
  group: 'attached' | 'suggested' | 'removed';
  summary: string;
}

export interface DemoGrant {
  id: string;
  scope: string;
  operation: string;
  mode: 'once' | 'session';
  createdAt: string;
}

export interface DemoUserBlock {
  id: string;
  kind: 'user';
  text: string;
  createdAt: string;
  queued?: boolean;
}

export interface DemoAgentBlock {
  id: string;
  kind: 'agent';
  model: DemoModelId;
  text: string;
  fullText: string;
  streaming?: boolean;
  fileChips?: string[];
  createdAt: string;
}

export interface DemoNoticeBlock {
  id: string;
  kind: 'notice';
  tone: 'neutral' | 'warn' | 'ok' | 'bad';
  title: string;
  text: string;
  createdAt: string;
}

export interface DemoDividerBlock {
  id: string;
  kind: 'divider';
  label: string;
}

export interface DemoPermissionBlock {
  id: string;
  kind: 'permission';
  permissionId: string;
  operation: string;
  target: string;
  scope: string;
  expiry: string;
  reason: string;
  status: 'open' | 'approved-once' | 'approved-session' | 'denied';
  decidedLabel?: string;
}

export interface DemoRunBlock {
  id: string;
  kind: 'run';
  runId: string;
  title: string;
  steps: DemoRunStep[];
  collapsed: boolean;
}

export type DemoBlock =
  | DemoUserBlock
  | DemoAgentBlock
  | DemoNoticeBlock
  | DemoDividerBlock
  | DemoPermissionBlock
  | DemoRunBlock;

export interface DemoBranchOrigin {
  sessionId: string;
  title: string;
  messageIndex: number;
}

export interface DemoLogEntry {
  time: string;
  level: 'info' | 'tool' | 'warn' | 'ok';
  text: string;
}

export interface DemoSession {
  id: string;
  workspaceId: string;
  projectCode: string;
  envHostLabel: string;
  title: string;
  customTitle: boolean;
  branchOrigin?: DemoBranchOrigin | null;
  triageState: DemoTriageState;
  snoozedUntil: string | null;
  snoozeLabel: string | null;
  updatedAtLabel: string;
  phase: DemoPhase;
  model: DemoModelId;
  permMode: DemoPermissionMode;
  scenarioId?: DemoScenarioId;
  blocks: DemoBlock[];
  draft: string;
  queuedFollowUps: string[];
  stepCursor: number;
  totalSteps: number;
  contextUsagePct: number;
  environment: DemoEnvironment;
  rightPanelOpen: boolean;
  rightPanelTabs: RightPanelSurfaceKind[];
  activeRightPanelTab: RightPanelSurfaceKind | null;
  rightPanelWidth: number;
  rightPanelMaximized: boolean;
  termOpen: boolean;
  termHeight: number;
  contextItems: DemoContextItem[];
  grants: DemoGrant[];
  diffFiles: DemoDiffFile[];
  activeDiffPath: string | null;
  preview: DemoPreviewData | null;
  checks: DemoCheckItem[];
  manualConfirmed: boolean;
  deliveredVersion: number;
  logs: DemoLogEntry[];
  terminalHistory: DemoTerminalEntry[];
  needsYouReason: string | null;
  lastActivityLabel: string;
}

export interface DemoToast {
  id: string;
  text: string;
  tone: 'neutral' | 'ok' | 'warn';
  actionLabel?: string;
  actionSessionId?: string;
}

export interface DemoState {
  workspaces: DemoWorkspace[];
  selectedWorkspaceId: string;
  libraryQuery: string;
  sessions: DemoSession[];
  activeView: DemoActiveView;
  activeSessionId: string | null;
  navHistory: NavEntry[];
  navHistoryIndex: number;
  sidebarCollapsed: boolean;
  collapsedWorkspaceIds: string[];
  sidebarSearch: string;
  sidebarGroupByProject: boolean;
  snoozedSectionExpanded: boolean;
  settledSectionExpanded: boolean;
  settledVisibleLimit: number;
  undoTriage: DemoUndoTriage | null;
  demoSpeed: DemoSpeed;
  motion: 'system' | 'reduce';
  sendShortcut: 'ctrl-enter' | 'enter';
  toasts: DemoToast[];
  nextIdCounter: number;
}
