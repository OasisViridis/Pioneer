export const LIBRARY_TAB_ID = 'library' as const;
export const SETTINGS_TAB_ID = 'settings' as const;

export type SessionId = string;
export type SessionTabId = SessionId;

export type SessionTriageStatus = 'active' | 'snoozed' | 'settled';

export type RuntimeMode =
  'approval-required' | 'auto-accept-edits' | 'auto' | 'full-access';

export const DEFAULT_RUNTIME_MODE: RuntimeMode = 'full-access';

export const RUNTIME_MODE_OPTIONS: readonly {
  readonly value: RuntimeMode;
  readonly label: string;
  readonly detail: string;
}[] = [
  {
    value: 'full-access',
    label: '完全访问',
    detail: '默认运行模式：直接读写工作区并执行工具',
  },
  {
    value: 'auto',
    label: '自动审查',
    detail: '安全操作自动放行，高风险调用暂停确认',
  },
  {
    value: 'auto-accept-edits',
    label: '自动编辑',
    detail: '自动接受文件编辑，命令执行前确认',
  },
  {
    value: 'approval-required',
    label: '逐次询问',
    detail: '写入与命令调用均在流内弹出权限卡确认',
  },
];

export type PanelId =
  'context' | 'capabilities' | 'runlog' | 'diff' | 'outputs';
export type DockPanelId = 'conversation' | PanelId;
export type DockColumn = 0 | 1;
export type OutputTab = 'preview' | 'files';

export interface DockLayout {
  columns: [DockPanelId[], DockPanelId[]];
  hidden: DockPanelId[];
  ratio: number;
  weights: Record<DockPanelId, number>;
}

export interface ProjectSummary {
  id: string;
  name: string;
  absolutePath: string;
  description: string | null;
  technologies: string[];
  hasGitRepository: boolean;
  lastModifiedAt: string;
  coverSeed: string;
  pinnedAt?: string | null;
}

export interface ModelSelection {
  instanceId: string;
  model: string;
}

export interface ProviderModelInfo {
  slug: string;
  name: string;
  shortName?: string;
  isDefault?: boolean;
  isCustom?: boolean;
}

export interface ProviderSkillInfo {
  name: string;
  description?: string;
  path: string;
  enabled: boolean;
}

export interface ProviderSlashCommandInfo {
  name: string;
  description?: string;
}

export interface ProviderDescriptor {
  instanceId: string;
  driver: string;
  displayName: string;
  status: 'ready' | 'warning' | 'error' | 'disabled';
  enabled: boolean;
  installed: boolean;
  version: string | null;
  authStatus: 'authenticated' | 'unauthenticated' | 'unknown';
  authLabel?: string;
  message?: string;
  models: ProviderModelInfo[];
  skills: ProviderSkillInfo[];
  slashCommands: ProviderSlashCommandInfo[];
  supportedRuntimeModes: RuntimeMode[];
}

export interface BranchOrigin {
  sessionId: SessionId;
  messageIndex: number;
  messageText: string;
}

export type ServerThreadStatus =
  | 'idle'
  | 'queued'
  | 'preparing'
  | 'starting'
  | 'running'
  | 'waiting'
  | 'completed'
  | 'failed'
  | 'interrupted'
  | 'stopped';

export interface ThreadMessageItem {
  id: string;
  role: 'user' | 'assistant' | 'system';
  text: string;
  streaming: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ThreadToolItem {
  id: string;
  type: string;
  title: string;
  status: 'running' | 'completed' | 'failed' | 'pending';
  detail?: string;
  output?: string;
  createdAt: string;
}

export interface ThreadRuntimeRequestItem {
  id: string;
  kind: string;
  status: 'pending' | 'resolved' | 'expired' | 'cancelled';
  createdAt: string;
  operation: string;
  scope: string;
  recipient: string;
  expiry: string;
}

export interface ThreadVcsStatus {
  isRepo: boolean;
  branch: string | null;
  dirty: boolean;
  ahead: number;
  behind: number;
}

export interface ThreadTokenUsage {
  usedTokens: number;
  maxTokens: number | null;
  inputTokens: number;
  outputTokens: number;
}

export interface Session {
  id: SessionId;
  project: ProjectSummary;
  title: string;
  customTitle: boolean;
  draft: string;
  messages: string[];
  lastActivityAt: number | null;
  dock: DockLayout;
  savedDock: DockLayout | null;
  outputTab: OutputTab;
  branchOrigin?: BranchOrigin | null;
  triage?: SessionTriageStatus;
  triageUpdatedAt?: number | null;
  providerInstanceId: string;
  modelSelection: ModelSelection;
  runtimeMode: RuntimeMode;
  branch: string | null;
  worktreePath: string | null;
  serverStatus: ServerThreadStatus;
  lastError: string | null;
  hasPendingRequest: boolean;
  latestVisibleText: string | null;
}

export interface SessionWorkspaceState {
  sessions: Session[];
  openSessionIds: SessionId[];
  activeTabId: SessionTabId;
  mruTabIds: SessionTabId[];
  pinnedProjectIds?: string[];
  readOnlyProjectIds?: string[];
  closedSessionIds?: SessionId[];
}
