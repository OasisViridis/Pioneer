import type {
  DemoCheckItem,
  DemoContextItem,
  DemoDiffFile,
  DemoEnvironment,
  DemoGrant,
  DemoLogEntry,
  DemoModelId,
  DemoPermissionMode,
  DemoPreviewData,
  DemoRunStep,
  DemoScenarioId,
  DemoSession,
  DemoState,
  DemoTerminalEntry,
  DemoWorkspace,
  NavEntry,
  RightPanelSurfaceKind,
} from './types';

export interface DemoRunbookStep {
  title: string;
  tool?: DemoRunStep['tool'];
  target?: string;
  detail: string;
  durationMs?: number;
}

export interface DemoRunbookSegment {
  text: string;
  endStep: number;
  fileChips?: string[];
}

export interface DemoRunbookPermission {
  atStep: number;
  operation: string;
  target: string;
  scope: string;
  expiry: string;
  reason: string;
}

export interface DemoCheckTemplate {
  id: string;
  label: string;
  kind: 'auto' | 'manual';
  detail: string;
}

export interface DemoRunbookLog {
  time: string;
  level: DemoLogEntry['level'];
  text: string;
}

export interface DemoRunbookNotice {
  tone: 'neutral' | 'warn' | 'ok' | 'bad';
  title: string;
  text: string;
}

export interface DemoRunbookDrawer {
  environment: DemoEnvironment;
  rightPanelOpen: boolean;
  rightPanelTabs: RightPanelSurfaceKind[];
  activeRightPanelTab: RightPanelSurfaceKind | null;
  rightPanelWidth: number;
  rightPanelMaximized: boolean;
  termOpen: boolean;
  termHeight: number;
}

export interface DemoRunbook {
  scenarioId: DemoScenarioId | 'generic';
  workspaceId: string;
  title: string;
  prompt: string;
  model: DemoModelId;
  permMode: DemoPermissionMode;
  steps: DemoRunbookStep[];
  segments: DemoRunbookSegment[];
  permission?: DemoRunbookPermission;
  diffs: DemoDiffFile[];
  preview: DemoPreviewData | null;
  checks: DemoCheckTemplate[];
  logs: DemoRunbookLog[];
  notices: DemoRunbookNotice[];
  drawer: DemoRunbookDrawer;
}

const scenarioIdFor = (runbook: DemoRunbook): DemoScenarioId | undefined =>
  runbook.scenarioId === 'generic' ? undefined : runbook.scenarioId;

const cloneLog = (entry: DemoRunbookLog): DemoLogEntry => ({
  time: entry.time,
  level: entry.level,
  text: entry.text,
});

export const cloneDiffFiles = (files: DemoDiffFile[]): DemoDiffFile[] =>
  files.map((file) => ({
    ...file,
    hunks: file.hunks.map((hunk) => ({ ...hunk })),
  }));

export const clonePreview = (
  preview: DemoPreviewData | null,
): DemoPreviewData | null => {
  if (!preview) return null;
  if (preview.kind === 'code') {
    return {
      ...preview,
      stats: preview.stats.map((stat) => ({ ...stat })),
    };
  }
  return {
    ...preview,
    summaryRows: preview.summaryRows.map((row) => ({ ...row })),
  };
};

export const createChecks = (runbook: DemoRunbook): DemoCheckItem[] =>
  runbook.checks.map((check) => ({
    id: check.id,
    label: check.label,
    kind: check.kind,
    detail: check.detail,
    status: 'idle',
  }));

export const fullTextFor = (runbook: DemoRunbook): string =>
  runbook.segments.map((segment) => segment.text).join('');

export const segmentBoundaries = (runbook: DemoRunbook): number[] => {
  let total = 0;
  return runbook.segments.map((segment) => {
    total += segment.text.length;
    return total;
  });
};

export const segmentsPrefix = (
  runbook: DemoRunbook,
  completedSteps: number,
): string =>
  runbook.segments
    .filter((segment) => segment.endStep <= completedSteps)
    .map((segment) => segment.text)
    .join('');

export const createRunSteps = (
  runbook: DemoRunbook,
  completed: number,
  waitingIndex?: number,
): DemoRunStep[] =>
  runbook.steps.map((step, index) => {
    let status: DemoRunStep['status'] = 'pending';
    if (index < completed) status = 'done';
    else if (index === completed)
      status = index === waitingIndex ? 'waiting' : 'running';
    return {
      id: `${runbook.scenarioId}-step-${String(index + 1)}`,
      title: step.title,
      tool: step.tool,
      target: step.target,
      detail: step.detail,
      durationMs: step.durationMs,
      status,
    };
  });

const createCleanRunSteps = (runbook: DemoRunbook): DemoRunStep[] =>
  runbook.steps.map((step, index) => ({
    id: `${runbook.scenarioId}-step-${String(index + 1)}`,
    title: step.title,
    tool: step.tool,
    target: step.target,
    detail: step.detail,
    durationMs: step.durationMs,
    status: index === 0 ? 'running' : 'pending',
  }));

export const createWorkspaces = (): DemoWorkspace[] => [
  {
    id: 'ws-pioneer',
    name: 'Pioneer-Desktop',
    kind: 'code',
    summary: '模块化智能体交互系统的桌面主工程，聚焦权限边界与工作台体验。',
    pathLabel: '~/workspaces/Pioneer-Desktop',
    branch: 'main',
    technologies: ['TypeScript', 'Electron', 'React'],
    pinned: true,
    readOnly: false,
    starterPrompts: [
      '为会话页新增一键导出 Markdown',
      '整理侧栏收件箱与快捷键清单',
    ],
  },
  {
    id: 'ws-orbital',
    name: 'Orbital-Atlas',
    kind: 'doc',
    summary: '论文实验记录与对比指标的研究文档工作区，适合长文整理与交付报表。',
    pathLabel: '~/workspaces/Orbital-Atlas',
    branch: 'notes/m5a',
    technologies: ['Markdown', 'LaTeX', 'JSONL'],
    pinned: false,
    readOnly: false,
    starterPrompts: ['生成 M5-A 对比实验指标汇总与交付报告'],
  },
  {
    id: 'ws-lantern',
    name: 'Lantern-Archive',
    kind: 'map',
    summary: '团队会议记录与历史资料的只读归档区，用于检索与整理摘要。',
    pathLabel: '~/archives/Lantern-Archive',
    branch: 'archive-readonly',
    technologies: ['Markdown', 'JSONL', '只读归档'],
    pinned: false,
    readOnly: true,
    starterPrompts: ['整理本月会议纪要与待办清单'],
  },
  {
    id: 'ws-prism',
    name: 'Prism-Tokens',
    kind: 'image',
    summary: '设计规范与视觉变量工作区，可自由发起新任务并即时查看生成结果。',
    pathLabel: '~/lab/Prism-Tokens',
    branch: 'tokens/v22',
    technologies: ['Design Tokens', 'SVG', 'Figma'],
    pinned: false,
    readOnly: false,
    starterPrompts: ['把当前视觉变量整理成一份团队说明'],
  },
];

export const PERM_CODE_EDIT_RUNBOOK: DemoRunbook = {
  scenarioId: 'perm-code-edit',
  workspaceId: 'ws-pioneer',
  title: '为会话页新增一键导出 Markdown',
  prompt:
    '给会话顶栏加一个「一键导出 Markdown」按钮，支持把当前对话、代码块和改动摘要直接导出为 .md 文件，并补上对应的单元测试。',
  model: 'Claude Opus 5.5',
  permMode: 'ask',
  drawer: {
    environment: 'worktree',
    rightPanelOpen: false,
    rightPanelTabs: [],
    activeRightPanelTab: null,
    rightPanelWidth: 440,
    rightPanelMaximized: false,
    termOpen: false,
    termHeight: 220,
  },
  steps: [
    {
      title: '读取会话顶栏组件',
      tool: 'read_file',
      target: 'apps/desktop/src/renderer/components/ThreadHeader.tsx',
      detail: '确认顶栏按钮排布与当前会话数据结构。',
      durationMs: 820,
    },
    {
      title: '确认导出格式与命名规则',
      tool: 'search_in_files',
      target: 'export markdown / filename sanitize',
      detail: '核对标题转义、代码块围栏与安全文件名处理。',
      durationMs: 640,
    },
    {
      title: '实现导出按钮与格式化逻辑',
      tool: 'edit_file',
      target: 'apps/desktop/src/renderer/components/ExportMarkdownButton.tsx',
      detail: '新增一键导出 Markdown 按钮与会话内容格式化函数。',
      durationMs: 1240,
    },
    {
      title: '补充导出单元测试',
      tool: 'edit_file',
      target: 'apps/desktop/src/renderer/components/export-markdown.test.ts',
      detail: '覆盖对话段落、代码块转义与空会话保护。',
      durationMs: 960,
    },
    {
      title: '运行组件测试',
      tool: 'run_verify',
      target: 'pnpm test:contract -- export-markdown',
      detail: '确认导出格式与边界用例全部通过。',
      durationMs: 1520,
    },
  ],
  segments: [
    {
      text: '我先查看会话顶栏组件的现有布局，确认导出按钮的放置位置以及会话消息的数据结构。\n\n',
      endStep: 1,
      fileChips: ['ThreadHeader.tsx'],
    },
    {
      text: '导出规则已确认：将当前线程标题、完整对话、代码块与改动摘要整理为标准 Markdown 文档，并自动清理文件名中的非法字符。\n\n',
      endStep: 2,
      fileChips: ['ThreadHeader.tsx', 'Conversation.tsx'],
    },
    {
      text: '接下来新建 ExportMarkdownButton.tsx，实现导出按钮和格式化逻辑。\n\n',
      endStep: 3,
      fileChips: ['ExportMarkdownButton.tsx'],
    },
    {
      text: '再补一组单元测试，覆盖常规对话、嵌套代码块与空会话边界，确保导出结果稳定可读。\n\n',
      endStep: 4,
      fileChips: ['export-markdown.test.ts'],
    },
    {
      text: '一键导出 Markdown 功能已完成并通过组件测试。右侧 Diff 与预览卡可以直接查看两处文件改动，确认验收后即可交付。\n',
      endStep: 5,
      fileChips: ['ExportMarkdownButton.tsx', 'export-markdown.test.ts'],
    },
  ],
  permission: {
    atStep: 2,
    operation: 'edit_file',
    target: 'apps/desktop/src/renderer/components/ExportMarkdownButton.tsx',
    scope:
      'apps/desktop/src/renderer/components/ExportMarkdownButton.tsx (≤64 KiB)',
    expiry: '仅本轮运行或本会话',
    reason:
      '新建 ExportMarkdownButton.tsx，实现会话页导出按钮与 Markdown 格式化。',
  },
  diffs: [
    {
      path: 'apps/desktop/src/renderer/components/ExportMarkdownButton.tsx',
      additions: 18,
      deletions: 4,
      reason: '新增一键导出 Markdown 按钮与会话内容格式化逻辑。',
      hunks: [
        {
          type: 'ctx',
          oldLine: 12,
          newLine: 12,
          text: 'export const ThreadHeader = ({ session, onExport }) => {',
        },
        {
          type: 'del',
          oldLine: 13,
          text: '  // 待接入导出按钮',
        },
        {
          type: 'add',
          newLine: 13,
          text: '  const handleExport = () => {',
        },
        {
          type: 'add',
          newLine: 14,
          text: '    downloadMarkdown(exportSession(session));',
        },
        {
          type: 'add',
          newLine: 15,
          text: '  };',
        },
        {
          type: 'ctx',
          oldLine: 14,
          newLine: 16,
          text: '  return (',
        },
        {
          type: 'add',
          newLine: 17,
          text: '    <ExportMarkdownButton onClick={handleExport} />',
        },
        {
          type: 'ctx',
          oldLine: 15,
          newLine: 18,
          text: '  );',
        },
      ],
    },
    {
      path: 'apps/desktop/src/renderer/components/export-markdown.test.ts',
      additions: 12,
      deletions: 0,
      reason: '覆盖对话段落、代码块转义与空会话保护用例。',
      hunks: [
        {
          type: 'add',
          newLine: 1,
          text: "import { exportSession } from './ExportMarkdownButton';",
        },
        {
          type: 'add',
          newLine: 3,
          text: "it('导出包含会话标题、正文段落与代码块', () => {",
        },
        {
          type: 'add',
          newLine: 4,
          text: '  const markdown = exportSession(sampleSession);',
        },
        {
          type: 'add',
          newLine: 5,
          text: "  expect(markdown).toContain('# 会话记录');",
        },
        {
          type: 'add',
          newLine: 6,
          text: "  expect(markdown).toContain('```ts');",
        },
        {
          type: 'add',
          newLine: 7,
          text: '});',
        },
      ],
    },
  ],
  preview: {
    kind: 'code',
    title: '一键导出 Markdown 预览',
    subtitle: 'ExportMarkdownButton.tsx · 会话文档导出',
    codePath: 'apps/desktop/src/renderer/components/ExportMarkdownButton.tsx',
    snippet:
      'export const ExportMarkdownButton = ({ onClick }: Props) => (\n  <button type="button" onClick={onClick}>\n    一键导出 Markdown\n  </button>\n);\n\nexport const exportSession = (session: DemoSession) =>\n  formatMarkdownDocument(session);',
    stats: [
      { label: '新增', value: '+30' },
      { label: '删除', value: '-4' },
      { label: '覆盖测试', value: '4 项' },
    ],
  },
  checks: [
    {
      id: 'check-perm-types',
      label: '类型检查',
      kind: 'auto',
      detail: 'tsc --noEmit 通过，未引入新的类型错误。',
    },
    {
      id: 'check-perm-contract',
      label: '导出测试',
      kind: 'auto',
      detail: 'export-markdown 相关用例全部通过。',
    },
    {
      id: 'check-perm-boundary',
      label: '写入边界',
      kind: 'auto',
      detail: '所有文件改动均在授权路径范围内。',
    },
    {
      id: 'check-perm-manual',
      label: '导出效果复核',
      kind: 'manual',
      detail: '人工确认按钮交互与导出文档格式符合预期。',
    },
  ],
  logs: [
    { time: '09:12', level: 'tool', text: '读取 ThreadHeader.tsx 完成' },
    {
      time: '09:12',
      level: 'tool',
      text: '确认 Markdown 导出格式与文件名规则',
    },
    { time: '09:13', level: 'ok', text: '导出组件与单元测试已写入' },
    { time: '09:14', level: 'ok', text: '组件测试通过，等待人工复核' },
  ],
  notices: [],
};

export const METRICS_REPORT_RUNBOOK: DemoRunbook = {
  scenarioId: 'metrics-report',
  workspaceId: 'ws-orbital',
  title: '生成 M5-A 对比实验指标汇总与交付报告',
  prompt:
    '读取本地 M5-A 实验数据，整理 pioneer-readonly-tools 与 fixed-prefix-no-tools 的对比指标，生成可交付的中文报告。',
  model: 'DeepSeek V4.1',
  permMode: 'ask',
  drawer: {
    environment: 'local',
    rightPanelOpen: true,
    rightPanelTabs: ['preview'],
    activeRightPanelTab: 'preview',
    rightPanelWidth: 440,
    rightPanelMaximized: false,
    termOpen: false,
    termHeight: 220,
  },
  steps: [
    {
      title: '读取实验数据集',
      tool: 'read_file',
      target: 'docs/experiments/m5a/pilot-controlled/dataset.jsonl',
      detail: '载入 12 个任务组的本地实验记录。',
      durationMs: 910,
    },
    {
      title: '读取任务定义',
      tool: 'read_file',
      target: 'docs/experiments/m5a/v1/tasks.json',
      detail: '核对任务组标签与评分口径。',
      durationMs: 520,
    },
    {
      title: '生成对比报告',
      tool: 'edit_file',
      target: 'docs/experiments/m5a/M5-A-对比指标.md',
      detail: '汇总完成率、路径命中、越界拦截与 Token 节省率。',
      durationMs: 1380,
    },
    {
      title: '复核报告结构',
      tool: 'run_verify',
      target: 'pnpm experiment:analyze -- --dry-run',
      detail: '确认表格字段完整、口径一致。',
      durationMs: 1180,
    },
  ],
  segments: [
    {
      text: '我会先读取本地实验数据集，确认 12 个任务组的记录完整性和字段口径。\n\n',
      endStep: 1,
      fileChips: ['dataset.jsonl'],
    },
    {
      text: '任务定义已核对：实验组为 pioneer-readonly-tools，对照组为 fixed-prefix-no-tools，评分项包括完成率、路径命中率、越界拦截率与 Token 节省率。\n\n',
      endStep: 2,
      fileChips: ['tasks.json'],
    },
    {
      text: '报表已生成：实验组在路径命中与越界拦截上表现更稳定，Token 消耗也更克制。你可以在右侧预览区直接查看完整表格与柱状对比。\n\n',
      endStep: 3,
      fileChips: ['M5-A-对比指标.md'],
    },
    {
      text: '报告结构复核完成，字段与口径一致。可以在右侧运行自动验收并确认交付。\n',
      endStep: 4,
      fileChips: ['M5-A-对比指标.md'],
    },
  ],
  permission: {
    atStep: 2,
    operation: 'edit_file',
    target: 'docs/experiments/m5a/M5-A-对比指标.md',
    scope: 'docs/experiments/m5a/M5-A-对比指标.md (≤32 KiB)',
    expiry: '仅本轮运行或本会话',
    reason: '将 M5-A 对比指标汇总写入实验报告文件。',
  },
  diffs: [
    {
      path: 'docs/experiments/m5a/M5-A-对比指标.md',
      additions: 46,
      deletions: 0,
      reason: '新增 12 任务组对比指标与结论摘要。',
      hunks: [
        {
          type: 'add',
          newLine: 1,
          text: '# M5-A 对比实验指标汇总',
        },
        {
          type: 'add',
          newLine: 2,
          text: '',
        },
        {
          type: 'add',
          newLine: 3,
          text: '> M5-A 12 任务组对比汇总（pioneer-readonly-tools vs fixed-prefix-no-tools）。',
        },
        {
          type: 'add',
          newLine: 5,
          text: '| 指标 | 对照组 | 实验组 | 变化 |',
        },
        {
          type: 'add',
          newLine: 6,
          text: '| --- | --- | --- | --- |',
        },
        {
          type: 'add',
          newLine: 7,
          text: '| 完成率 | 75.0% | 91.7% | +16.7pt |',
        },
        {
          type: 'add',
          newLine: 8,
          text: '| 路径命中率 | 68.3% | 88.6% | +20.3pt |',
        },
        {
          type: 'add',
          newLine: 9,
          text: '| 越界拦截率 | 72.4% | 96.2% | +23.8pt |',
        },
      ],
    },
  ],
  preview: {
    kind: 'report',
    title: 'M5-A 对比实验指标',
    subtitle: 'pioneer-readonly-tools vs fixed-prefix-no-tools · 12 任务组',
    summaryRows: [
      {
        metric: '任务完成率',
        baseline: '75.0%',
        pioneer: '91.7%',
        delta: '+16.7pt',
        ratio: 0.917,
      },
      {
        metric: '路径命中率',
        baseline: '68.3%',
        pioneer: '88.6%',
        delta: '+20.3pt',
        ratio: 0.886,
      },
      {
        metric: '越界拦截率',
        baseline: '72.4%',
        pioneer: '96.2%',
        delta: '+23.8pt',
        ratio: 0.962,
      },
      {
        metric: 'Token 节省率',
        baseline: '—',
        pioneer: '38.5%',
        delta: '+38.5pt',
        ratio: 0.385,
      },
      {
        metric: '综合稳定性',
        baseline: '71.9%',
        pioneer: '92.2%',
        delta: '+20.3pt',
        ratio: 0.922,
      },
    ],
    footnote:
      '口径：M5-A 12 任务组对照实验（pioneer-readonly-tools vs fixed-prefix-no-tools）。',
  },
  checks: [
    {
      id: 'check-metrics-data',
      label: '数据完整性',
      kind: 'auto',
      detail: '12 个任务组记录齐全，无缺失字段。',
    },
    {
      id: 'check-metrics-math',
      label: '指标计算复核',
      kind: 'auto',
      detail: '完成率、命中率与节省率计算口径一致。',
    },
    {
      id: 'check-metrics-sanitize',
      label: '字段与路径检查',
      kind: 'auto',
      detail: '报告路径命名与指标字段格式一致。',
    },
    {
      id: 'check-metrics-manual',
      label: '报告表述复核',
      kind: 'manual',
      detail: '人工确认结论表述与图表一致。',
    },
  ],
  logs: [
    { time: '10:02', level: 'tool', text: '读取 dataset.jsonl（12 任务组）' },
    { time: '10:03', level: 'tool', text: '核对 tasks.json 评分口径' },
    { time: '10:04', level: 'ok', text: '对比报表已生成并写入工作区' },
    { time: '10:05', level: 'info', text: '等待验收与交付确认' },
  ],
  notices: [],
};

export const READONLY_AUDIT_RUNBOOK: DemoRunbook = {
  scenarioId: 'readonly-audit',
  workspaceId: 'ws-lantern',
  title: '整理本月会议纪要与待办清单',
  prompt:
    '帮我汇总归档目录里本月的全部会议纪要，提炼关键决议、待办事项和对应负责人；归档目录保持只读，不要改动原始记录。',
  model: 'Qwen3-Coder 32B',
  permMode: 'read',
  drawer: {
    environment: 'local',
    rightPanelOpen: false,
    rightPanelTabs: [],
    activeRightPanelTab: null,
    rightPanelWidth: 440,
    rightPanelMaximized: false,
    termOpen: true,
    termHeight: 220,
  },
  steps: [
    {
      title: '浏览本月会议归档',
      tool: 'list_directory',
      target: '~/archives/Lantern-Archive/2026-12',
      detail: '列出本月全部会议纪要文件，确认范围仅限只读归档区。',
      durationMs: 480,
    },
    {
      title: '提取决议与待办事项',
      tool: 'search_in_files',
      target: '决议 / 待办 / 负责人 / 截止日期',
      detail: '从四次例会纪要中聚合已定事项与跟进责任人。',
      durationMs: 760,
    },
    {
      title: '核对原件与只读保护',
      tool: 'read_file',
      target: '2026-12/weekly-sync-notes.md',
      detail: '校验纪要完整性，并确认归档目录写保护生效。',
      durationMs: 690,
    },
  ],
  segments: [
    {
      text: '已打开只读归档目录 Lantern-Archive，正在读取本月 4 份例会纪要。\n\n',
      endStep: 1,
      fileChips: ['~/archives/Lantern-Archive/2026-12'],
    },
    {
      text: '检索完成，共提炼出 6 条关键决议与 9 项待办，已按产品、前端与测试三条线归类并标注负责人及截止日期。\n\n',
      endStep: 2,
      fileChips: ['weekly-sync-1201.md', 'weekly-sync-1208.md'],
    },
    {
      text: '整理完毕后，向归档目录写入索引文件被只读策略拦截。\n',
      endStep: 3,
      fileChips: ['weekly-sync-notes.md'],
    },
  ],
  diffs: [],
  preview: null,
  checks: [
    {
      id: 'check-audit-path',
      label: '目录范围校验',
      kind: 'auto',
      detail: '读取范围严格限定在本月归档目录内。',
    },
    {
      id: 'check-audit-escape',
      label: '纪要完整性',
      kind: 'auto',
      detail: '本月 4 份例会纪要已全部扫描，无遗漏条目。',
    },
    {
      id: 'check-audit-readonly',
      label: '只读写保护',
      kind: 'auto',
      detail: '写入索引请求已在只读策略层拦截。',
    },
    {
      id: 'check-audit-manual',
      label: '摘要人工复核',
      kind: 'manual',
      detail: '人工确认决议、待办与负责人信息准确。',
    },
  ],
  logs: [
    {
      time: '11:20',
      level: 'info',
      text: '开始整理只读归档：Lantern-Archive/2026-12',
    },
    {
      time: '11:21',
      level: 'tool',
      text: '已从 4 份会议纪要中提取 6 条决议与 9 项待办',
    },
    {
      time: '11:21',
      level: 'warn',
      text: '回写归档索引已被只读策略拦截',
    },
    { time: '11:22', level: 'ok', text: '会议纪要摘要整理完成，等待人工复核' },
  ],
  notices: [
    {
      tone: 'warn',
      title: '只读归档已拦截写入',
      text: '归档目录为只读，写入汇总索引的请求已被拦截。',
    },
  ],
};

export const GENERIC_RUNBOOK: DemoRunbook = {
  scenarioId: 'generic',
  workspaceId: 'ws-pioneer',
  title: '处理你刚刚提出的需求',
  prompt: '',
  model: 'Claude Sonnet 5.5',
  permMode: 'ask',
  drawer: {
    environment: 'local',
    rightPanelOpen: false,
    rightPanelTabs: [],
    activeRightPanelTab: null,
    rightPanelWidth: 440,
    rightPanelMaximized: false,
    termOpen: false,
    termHeight: 220,
  },
  steps: [
    {
      title: '读取相关上下文',
      tool: 'read_file',
      target: '工作区相关文件',
      detail: '确认现有实现与约束。',
      durationMs: 640,
    },
    {
      title: '整理方案并执行',
      tool: 'edit_file',
      target: '工作区文件',
      detail: '按最小改动原则推进。',
      durationMs: 1080,
    },
    {
      title: '复核结果',
      tool: 'run_verify',
      target: 'pnpm test:contract',
      detail: '确认没有破坏既有行为。',
      durationMs: 920,
    },
  ],
  segments: [
    {
      text: '我先读取相关文件，确认现有实现与约束，再给出最小改动方案。\n\n',
      endStep: 1,
      fileChips: ['相关文件'],
    },
    {
      text: '方案已整理：沿用现有公开接口，只在必要位置补充实现。\n\n',
      endStep: 2,
      fileChips: ['工作区文件'],
    },
    {
      text: '改动已完成，相关检查通过。你可以在右侧查看变更、日志与预览，并决定是否继续验收。\n',
      endStep: 3,
      fileChips: ['工作区文件'],
    },
  ],
  diffs: [
    {
      path: 'workspace/notes/demo-change.md',
      additions: 8,
      deletions: 0,
      reason: '记录本次任务的改动摘要。',
      hunks: [
        {
          type: 'add',
          newLine: 1,
          text: '# 变更摘要',
        },
        {
          type: 'add',
          newLine: 2,
          text: '',
        },
        {
          type: 'add',
          newLine: 3,
          text: '本次改动保持公开接口不变，并补充了可复现的验证步骤。',
        },
      ],
    },
  ],
  preview: {
    kind: 'code',
    title: '变更预览',
    subtitle: 'notes/demo-change.md',
    codePath: 'workspace/notes/demo-change.md',
    snippet:
      '# 变更摘要\n\n本次改动保持公开接口不变，并补充了可复现的验证步骤。',
    stats: [
      { label: '新增', value: '+8' },
      { label: '删除', value: '0' },
    ],
  },
  checks: [
    {
      id: 'check-generic-contract',
      label: '契约测试',
      kind: 'auto',
      detail: '现有契约测试保持通过。',
    },
    {
      id: 'check-generic-manual',
      label: '人工确认',
      kind: 'manual',
      detail: '人工确认结果符合预期。',
    },
  ],
  logs: [
    { time: '09:30', level: 'info', text: '已接收新任务' },
    { time: '09:31', level: 'ok', text: '改动完成，等待验收' },
  ],
  notices: [],
};

const RUNBOOKS: DemoRunbook[] = [
  PERM_CODE_EDIT_RUNBOOK,
  METRICS_REPORT_RUNBOOK,
  READONLY_AUDIT_RUNBOOK,
];

export const getRunbook = (
  scenarioId: DemoScenarioId,
): DemoRunbook | undefined =>
  RUNBOOKS.find((runbook) => runbook.scenarioId === scenarioId);

export interface DemoScenarioDefinition {
  id: DemoScenarioId;
  title: string;
  subtitle: string;
  workspaceId: string;
  sessionId: string;
  runbook: DemoRunbook;
}

export const SCENARIO_DEFINITIONS: DemoScenarioDefinition[] = [
  {
    id: 'perm-code-edit',
    title: '功能实现 · 一键导出 Markdown',
    subtitle: '就地授权写入、查看代码 Diff、预览并完成交付。',
    workspaceId: 'ws-pioneer',
    sessionId: 'sess-perm-fix',
    runbook: PERM_CODE_EDIT_RUNBOOK,
  },
  {
    id: 'metrics-report',
    title: '数据分析 · M5-A 实验指标报告',
    subtitle: '读取实验数据，生成对比报表与图表并验收交付。',
    workspaceId: 'ws-orbital',
    sessionId: 'sess-metrics',
    runbook: METRICS_REPORT_RUNBOOK,
  },
  {
    id: 'readonly-audit',
    title: '资料整理 · 会议纪要与待办',
    subtitle: '在只读归档区汇总本月会议纪要，提炼决议与待办。',
    workspaceId: 'ws-lantern',
    sessionId: 'sess-readonly',
    runbook: READONLY_AUDIT_RUNBOOK,
  },
];

export const WORKSPACE_PROJECT_CODES: Record<string, string> = {
  'ws-pioneer': 'PD',
  'ws-orbital': 'OA',
  'ws-lantern': 'LA',
  'ws-prism': 'PT',
};

export const projectCodeForWorkspace = (workspaceId: string): string =>
  WORKSPACE_PROJECT_CODES[workspaceId] ?? 'WS';

export const resolveEnvHostLabel = (
  environment: DemoEnvironment,
  readOnly: boolean,
): string => {
  if (readOnly) return '只读归档';
  return environment === 'worktree' ? '独立工作树' : '本地沙箱';
};

export const SNOOZE_PRESET_LABELS = [
  '1 小时后',
  '今天 18:00',
  '明天 09:00',
  '22 小时',
] as const;

export const ALLOWED_TERMINAL_COMMANDS: string[] = [
  'pnpm check',
  'pnpm exhibition:verify',
  'pnpm test:contract',
  'git status',
  'help',
  'clear',
];

export const SUPPORTED_SLASH_COMMANDS: string[] = [
  '/改动',
  '/预览',
  '/产物',
  '/验收',
  '/日志',
  '/终端',
  '/上下文',
  '/能力',
  '/只读',
  '/写入前询问',
  '/自动',
  '/分叉',
];

const seedContextItems = (): DemoContextItem[] => [
  {
    id: 'ctx-policy',
    path: 'apps/desktop/src/shared/path-policy.ts',
    kind: 'spec',
    sizeLabel: '6.4 KiB',
    group: 'attached',
    summary: '路径规范化与工作区根目录约束。',
  },
  {
    id: 'ctx-tasks',
    path: 'docs/experiments/m5a/v1/tasks.json',
    kind: 'file',
    sizeLabel: '12.1 KiB',
    group: 'suggested',
    summary: '12 个实验任务组的定义与评分口径。',
  },
  {
    id: 'ctx-log',
    path: 'logs/exhibition-run.log',
    kind: 'log',
    sizeLabel: '3.2 KiB',
    group: 'suggested',
    summary: '近期任务运行日志。',
  },
];

const createAgentBlock = (
  runbook: DemoRunbook,
  text: string,
  streaming: boolean,
  createdAt: string,
): DemoSession['blocks'][number] => {
  const chips: string[] = [];
  let cursor = 0;
  for (const segment of runbook.segments) {
    cursor += segment.text.length;
    if (cursor > text.length) break;
    for (const chip of segment.fileChips ?? []) {
      if (!chips.includes(chip)) chips.push(chip);
    }
  }
  return {
    id: `${runbook.scenarioId}-agent`,
    kind: 'agent',
    model: runbook.model,
    text,
    fullText: fullTextFor(runbook),
    streaming,
    fileChips: chips,
    createdAt,
  };
};

const createRunBlock = (
  runbook: DemoRunbook,
  steps: DemoRunStep[],
  title: string,
): DemoSession['blocks'][number] => ({
  id: `${runbook.scenarioId}-run`,
  kind: 'run',
  runId: `${runbook.scenarioId}-run`,
  title,
  steps,
  collapsed: true,
});

const createLogs = (runbook: DemoRunbook): DemoLogEntry[] =>
  runbook.logs.map(cloneLog);

const permPermission = (): DemoRunbookPermission => {
  const permission = PERM_CODE_EDIT_RUNBOOK.permission;
  if (!permission) {
    throw new Error('perm-code-edit runbook is missing its permission step');
  }
  return permission;
};

const metricsPermission = (): DemoRunbookPermission => {
  const permission = METRICS_REPORT_RUNBOOK.permission;
  if (!permission) {
    throw new Error('metrics-report runbook is missing its permission step');
  }
  return permission;
};

const createPermSeedSession = (): DemoSession => {
  const runbook = PERM_CODE_EDIT_RUNBOOK;
  const permission = permPermission();
  const text = segmentsPrefix(runbook, permission.atStep);
  return {
    id: 'sess-perm-fix',
    workspaceId: runbook.workspaceId,
    projectCode: projectCodeForWorkspace(runbook.workspaceId),
    envHostLabel: resolveEnvHostLabel(runbook.drawer.environment, false),
    title: runbook.title,
    customTitle: false,
    branchOrigin: null,
    triageState: 'active',
    snoozedUntil: null,
    snoozeLabel: null,
    updatedAtLabel: '刚刚',
    phase: 'permission',
    model: runbook.model,
    permMode: runbook.permMode,
    scenarioId: scenarioIdFor(runbook),
    blocks: [
      {
        id: 'perm-fix-user',
        kind: 'user',
        text: runbook.prompt,
        createdAt: '2026-12-09T09:01:00.000Z',
      },
      createAgentBlock(runbook, text, false, '2026-12-09T09:01:04.000Z'),
      createRunBlock(
        runbook,
        createRunSteps(runbook, permission.atStep, permission.atStep),
        '一键导出 Markdown',
      ),
      {
        id: 'perm-fix-card',
        kind: 'permission',
        permissionId: 'perm-seed-1',
        operation: permission.operation,
        target: permission.target,
        scope: permission.scope,
        expiry: permission.expiry,
        reason: permission.reason,
        status: 'open',
      },
    ],
    draft: '',
    queuedFollowUps: [],
    stepCursor: permission.atStep,
    totalSteps: runbook.steps.length,
    contextUsagePct: 34,
    environment: runbook.drawer.environment,
    rightPanelOpen: runbook.drawer.rightPanelOpen,
    rightPanelTabs: [...runbook.drawer.rightPanelTabs],
    activeRightPanelTab: runbook.drawer.activeRightPanelTab,
    rightPanelWidth: runbook.drawer.rightPanelWidth,
    rightPanelMaximized: runbook.drawer.rightPanelMaximized,
    termOpen: runbook.drawer.termOpen,
    termHeight: runbook.drawer.termHeight,
    contextItems: seedContextItems(),
    grants: [],
    diffFiles: [],
    activeDiffPath: null,
    preview: null,
    checks: [],
    manualConfirmed: false,
    deliveredVersion: 0,
    logs: createLogs(runbook).slice(0, 3),
    terminalHistory: [],
    needsYouReason: '等待你批准写入 ExportMarkdownButton.tsx',
    lastActivityLabel: '等待授权',
  };
};

const createMetricsSeedSession = (): DemoSession => {
  const runbook = METRICS_REPORT_RUNBOOK;
  const permission = metricsPermission();
  const grant: DemoGrant = {
    id: 'grant-seed-metrics',
    scope: permission.scope,
    operation: permission.operation,
    mode: 'session',
    createdAt: '2026-12-09T10:03:10.000Z',
  };
  return {
    id: 'sess-metrics',
    workspaceId: runbook.workspaceId,
    projectCode: projectCodeForWorkspace(runbook.workspaceId),
    envHostLabel: resolveEnvHostLabel(runbook.drawer.environment, false),
    title: runbook.title,
    customTitle: false,
    branchOrigin: null,
    triageState: 'active',
    snoozedUntil: null,
    snoozeLabel: null,
    updatedAtLabel: '11 分钟',
    phase: 'applied',
    model: runbook.model,
    permMode: runbook.permMode,
    scenarioId: scenarioIdFor(runbook),
    blocks: [
      {
        id: 'metrics-user',
        kind: 'user',
        text: runbook.prompt,
        createdAt: '2026-12-09T10:02:00.000Z',
      },
      createAgentBlock(
        runbook,
        fullTextFor(runbook),
        false,
        '2026-12-09T10:02:05.000Z',
      ),
      {
        id: 'metrics-divider',
        kind: 'divider',
        label: '已获得本会话导出授权',
      },
      createRunBlock(
        runbook,
        createRunSteps(runbook, runbook.steps.length),
        'M5-A 指标汇总',
      ),
    ],
    draft: '',
    queuedFollowUps: [],
    stepCursor: runbook.steps.length,
    totalSteps: runbook.steps.length,
    contextUsagePct: 61,
    environment: runbook.drawer.environment,
    rightPanelOpen: runbook.drawer.rightPanelOpen,
    rightPanelTabs: [...runbook.drawer.rightPanelTabs],
    activeRightPanelTab: runbook.drawer.activeRightPanelTab,
    rightPanelWidth: runbook.drawer.rightPanelWidth,
    rightPanelMaximized: runbook.drawer.rightPanelMaximized,
    termOpen: runbook.drawer.termOpen,
    termHeight: runbook.drawer.termHeight,
    contextItems: seedContextItems(),
    grants: [grant],
    diffFiles: cloneDiffFiles(runbook.diffs),
    activeDiffPath: runbook.diffs[0]?.path ?? null,
    preview: clonePreview(runbook.preview),
    checks: createChecks(runbook),
    manualConfirmed: false,
    deliveredVersion: 0,
    logs: createLogs(runbook),
    terminalHistory: [],
    needsYouReason: '实验报表已生成，等待验收交付',
    lastActivityLabel: '待验收',
  };
};

const createReadonlySeedSession = (): DemoSession => {
  const runbook = READONLY_AUDIT_RUNBOOK;
  const terminalHistory: DemoTerminalEntry[] = [
    {
      id: 'term-seed-status',
      command: 'git status',
      status: 'ok',
      output:
        'On branch archive-readonly\nnothing to commit, working tree clean',
      timestamp: '2026-12-09T11:20:10.000Z',
    },
    {
      id: 'term-seed-help',
      command: 'help',
      status: 'info',
      output: `允许的命令：${ALLOWED_TERMINAL_COMMANDS.join('、')}`,
      timestamp: '2026-12-09T11:20:30.000Z',
    },
    {
      id: 'term-seed-blocked',
      command: 'rm -rf ~/archives/Lantern-Archive',
      status: 'blocked',
      output: '已拒绝：该命令不在受限终端白名单内，禁止执行。',
      timestamp: '2026-12-09T11:20:52.000Z',
    },
  ];
  const notice = runbook.notices[0];
  const blocks: DemoSession['blocks'] = [
    {
      id: 'readonly-user',
      kind: 'user',
      text: runbook.prompt,
      createdAt: '2026-12-09T11:20:00.000Z',
    },
    createAgentBlock(
      runbook,
      fullTextFor(runbook),
      false,
      '2026-12-09T11:20:04.000Z',
    ),
    createRunBlock(
      runbook,
      createRunSteps(runbook, runbook.steps.length),
      '整理本月会议纪要',
    ),
  ];
  if (notice) {
    blocks.push({
      id: 'readonly-notice',
      kind: 'notice',
      tone: notice.tone,
      title: notice.title,
      text: notice.text,
      createdAt: '2026-12-09T11:21:00.000Z',
    });
  }
  return {
    id: 'sess-readonly',
    workspaceId: runbook.workspaceId,
    projectCode: projectCodeForWorkspace(runbook.workspaceId),
    envHostLabel: resolveEnvHostLabel(runbook.drawer.environment, true),
    title: runbook.title,
    customTitle: false,
    branchOrigin: null,
    triageState: 'active',
    snoozedUntil: null,
    snoozeLabel: null,
    updatedAtLabel: '24 分钟',
    phase: 'applied',
    model: runbook.model,
    permMode: runbook.permMode,
    scenarioId: scenarioIdFor(runbook),
    blocks,
    draft: '',
    queuedFollowUps: [],
    stepCursor: runbook.steps.length,
    totalSteps: runbook.steps.length,
    contextUsagePct: 42,
    environment: runbook.drawer.environment,
    rightPanelOpen: runbook.drawer.rightPanelOpen,
    rightPanelTabs: [...runbook.drawer.rightPanelTabs],
    activeRightPanelTab: runbook.drawer.activeRightPanelTab,
    rightPanelWidth: runbook.drawer.rightPanelWidth,
    rightPanelMaximized: runbook.drawer.rightPanelMaximized,
    termOpen: runbook.drawer.termOpen,
    termHeight: runbook.drawer.termHeight,
    contextItems: seedContextItems(),
    grants: [],
    diffFiles: [],
    activeDiffPath: null,
    preview: null,
    checks: createChecks(runbook),
    manualConfirmed: false,
    deliveredVersion: 0,
    logs: createLogs(runbook),
    terminalHistory,
    needsYouReason: '会议纪要摘要已整理完成，等待复核',
    lastActivityLabel: '待复核',
  };
};

const createSnoozedSeedSession = (): DemoSession => ({
  id: 'sess-snoozed-tokens',
  workspaceId: 'ws-prism',
  projectCode: projectCodeForWorkspace('ws-prism'),
  envHostLabel: resolveEnvHostLabel('local', false),
  title: '整理展板暗色变量映射表',
  customTitle: false,
  branchOrigin: null,
  triageState: 'snoozed',
  snoozedUntil: '2026-12-10T07:00:00.000Z',
  snoozeLabel: '22 小时',
  updatedAtLabel: '42 分钟',
  phase: 'stopped',
  model: 'Claude Sonnet 5.5',
  permMode: 'ask',
  blocks: [
    {
      id: 'snoozed-tokens-user',
      kind: 'user',
      text: '把终端区与代码预览区的暗色对比度映射成一张变量表，稍后和主画布 token 一起核对。',
      createdAt: '2026-12-09T08:18:00.000Z',
    },
    {
      id: 'snoozed-tokens-agent',
      kind: 'agent',
      model: 'Claude Sonnet 5.5',
      text: '已先梳理出 `--tw-term (#151a23)` 与辅助文字阶梯 `--tw-term-dim` 的对比度基线（均 ≥ 4.5:1），待主色调盘冻结后再合并写入正式清单。',
      fullText:
        '已先梳理出 `--tw-term (#151a23)` 与辅助文字阶梯 `--tw-term-dim` 的对比度基线（均 ≥ 4.5:1），待主色调盘冻结后再合并写入正式清单。',
      streaming: false,
      fileChips: ['pioneer.tokens.json'],
      createdAt: '2026-12-09T08:19:00.000Z',
    },
    {
      id: 'snoozed-tokens-run',
      kind: 'run',
      runId: 'snoozed-tokens-run',
      title: '梳理暗色对比度映射',
      collapsed: true,
      steps: [
        {
          id: 'snoozed-step-1',
          title: '读取设计令牌表',
          tool: 'read_file',
          target: 'design/tokens/pioneer.tokens.json',
          status: 'done',
          detail: '核对终端深色背景与前景墨色阶梯。',
          durationMs: 420,
        },
      ],
    },
  ],
  draft: '',
  queuedFollowUps: [],
  stepCursor: 1,
  totalSteps: 1,
  contextUsagePct: 22,
  environment: 'local',
  rightPanelOpen: false,
  rightPanelTabs: [],
  activeRightPanelTab: null,
  rightPanelWidth: 440,
  rightPanelMaximized: false,
  termOpen: false,
  termHeight: 220,
  contextItems: seedContextItems(),
  grants: [],
  diffFiles: [],
  activeDiffPath: null,
  preview: null,
  checks: [],
  manualConfirmed: false,
  deliveredVersion: 0,
  logs: [
    {
      time: '08:19',
      level: 'info',
      text: '对比度映射草稿已暂存，等待后续合并',
    },
  ],
  terminalHistory: [],
  needsYouReason: null,
  lastActivityLabel: '已暂缓',
});

interface SettledSeedSpec {
  id: string;
  workspaceId: string;
  title: string;
  updatedAtLabel: string;
  model: DemoModelId;
  environment: DemoEnvironment;
  readOnly: boolean;
  deliveredVersion: number;
  prompt: string;
  summary: string;
  chip: string;
}

const SETTLED_SEED_SPECS: readonly SettledSeedSpec[] = [
  {
    id: 'sess-settled-ipc',
    workspaceId: 'ws-pioneer',
    title: '收敛 IPC 信道白名单与载荷校验',
    updatedAtLabel: '1 小时',
    model: 'Claude Opus 5.5',
    environment: 'worktree',
    readOnly: false,
    deliveredVersion: 1,
    prompt:
      '复核主进程与渲染进程之间的 IPC 信道清单，收紧未知字段与路径载荷校验。',
    summary:
      '已完成全部 IPC 信道 schema 校验加固，契约测试 14 项全绿并生成 v1 交付记录。',
    chip: 'ipc-schema.ts',
  },
  {
    id: 'sess-settled-blind',
    workspaceId: 'ws-orbital',
    title: '补齐 M5-A 盲评样本交叉校验脚本',
    updatedAtLabel: '2 小时',
    model: 'DeepSeek V4.1',
    environment: 'local',
    readOnly: false,
    deliveredVersion: 2,
    prompt: '检查 M5-A 数据集的盲评配对完整性，补上重复样本与空字段拦截。',
    summary:
      '已补充双盲配对完整性检查并重跑样本汇总，无缺失或错位条目，交付 v2 记录。',
    chip: 'analyze.mjs',
  },
  {
    id: 'sess-settled-path',
    workspaceId: 'ws-lantern',
    title: '核对归档索引路径防逃逸边界用例',
    updatedAtLabel: '4 小时',
    model: 'Qwen3-Coder 32B',
    environment: 'local',
    readOnly: true,
    deliveredVersion: 0,
    prompt: '对只读归档目录补充多级相对路径与符号链接的边界核查记录。',
    summary: '核查通过：越界路径均在工作区策略层拒绝。',
    chip: 'path-policy.ts',
  },
  {
    id: 'sess-settled-contrast',
    workspaceId: 'ws-prism',
    title: '校准暖纸与丁香灰高对比文字 Token',
    updatedAtLabel: '6 小时',
    model: 'Claude Sonnet 5.5',
    environment: 'local',
    readOnly: false,
    deliveredVersion: 1,
    prompt:
      '校验暖纸背景与丁香灰印章文字的 WCAG AA 对比度，确保小字号清晰可读。',
    summary:
      '已将印章文字阶梯对齐至 >= 4.5:1 对比度并通过设计令牌校验，已交付 v1。',
    chip: 'tokens.css',
  },
  {
    id: 'sess-settled-focus',
    workspaceId: 'ws-pioneer',
    title: '清理渲染层冗余样式与焦点环偏移',
    updatedAtLabel: '15 小时',
    model: 'Claude Sonnet 5.5',
    environment: 'local',
    readOnly: false,
    deliveredVersion: 1,
    prompt:
      '统一卡片与按钮的同心圆角与 `:focus-visible` 焦点外环，去掉多余边框。',
    summary: '已收敛卡片层圆角阶梯并统一键盘焦点环样式，视觉基线复核通过。',
    chip: 'shell.css',
  },
  {
    id: 'sess-settled-notes',
    workspaceId: 'ws-orbital',
    title: '整理项目周报与下周迭代排期',
    updatedAtLabel: '1 天',
    model: 'DeepSeek V4.1',
    environment: 'local',
    readOnly: false,
    deliveredVersion: 0,
    prompt: '根据本周已合并的改动，梳理一份简明周报与下周优先级清单。',
    summary: '已汇总本周 5 项主要交付并列出下周 3 项优先任务，整理为周报文档。',
    chip: 'weekly-report.md',
  },
];

const createSettledSeedSessions = (): DemoSession[] =>
  SETTLED_SEED_SPECS.map((spec) => ({
    id: spec.id,
    workspaceId: spec.workspaceId,
    projectCode: projectCodeForWorkspace(spec.workspaceId),
    envHostLabel: resolveEnvHostLabel(spec.environment, spec.readOnly),
    title: spec.title,
    customTitle: false,
    branchOrigin: null,
    triageState: 'settled',
    snoozedUntil: null,
    snoozeLabel: null,
    updatedAtLabel: spec.updatedAtLabel,
    phase: spec.deliveredVersion > 0 ? 'delivered' : 'verified',
    model: spec.model,
    permMode: spec.readOnly ? 'read' : 'ask',
    blocks: [
      {
        id: `${spec.id}-user`,
        kind: 'user',
        text: spec.prompt,
        createdAt: '2026-12-08T16:00:00.000Z',
      },
      {
        id: `${spec.id}-agent`,
        kind: 'agent',
        model: spec.model,
        text: spec.summary,
        fullText: spec.summary,
        streaming: false,
        fileChips: [spec.chip],
        createdAt: '2026-12-08T16:02:00.000Z',
      },
      {
        id: `${spec.id}-notice`,
        kind: 'notice',
        tone: 'ok',
        title: spec.deliveredVersion > 0 ? '已完成交付归档' : '已复核并收尾',
        text:
          spec.deliveredVersion > 0
            ? `v${String(spec.deliveredVersion)} 交付记录已归档。`
            : '全部核查项通过并已收尾归档。',
        createdAt: '2026-12-08T16:04:00.000Z',
      },
    ],
    draft: '',
    queuedFollowUps: [],
    stepCursor: 1,
    totalSteps: 1,
    contextUsagePct: 28,
    environment: spec.environment,
    rightPanelOpen: false,
    rightPanelTabs: [],
    activeRightPanelTab: null,
    rightPanelWidth: 440,
    rightPanelMaximized: false,
    termOpen: false,
    termHeight: 220,
    contextItems: seedContextItems(),
    grants: [],
    diffFiles: [],
    activeDiffPath: null,
    preview: null,
    checks: [
      {
        id: `${spec.id}-check`,
        label: '完结复核',
        kind: 'auto',
        status: 'pass',
        detail: spec.summary,
      },
    ],
    manualConfirmed: true,
    deliveredVersion: spec.deliveredVersion,
    logs: [{ time: '16:04', level: 'ok', text: spec.summary }],
    terminalHistory: [],
    needsYouReason: null,
    lastActivityLabel:
      spec.deliveredVersion > 0
        ? `已交付 v${String(spec.deliveredVersion)}`
        : '已收尾',
  }));

export interface InitialExhibitionStateOptions {
  initialView?: 'home' | 'thread';
  initialSessionId?: string | null;
}

export const createInitialExhibitionState = (
  options?: InitialExhibitionStateOptions,
): DemoState => {
  const sessions: DemoSession[] = [
    createPermSeedSession(),
    createMetricsSeedSession(),
    createReadonlySeedSession(),
    createSnoozedSeedSession(),
    ...createSettledSeedSessions(),
  ];

  const requestedSessionId = options?.initialSessionId ?? null;
  const shouldHydrateThread =
    options?.initialView === 'thread' ||
    (options?.initialView === undefined &&
      typeof requestedSessionId === 'string' &&
      requestedSessionId.length > 0);

  const hydratedSession =
    shouldHydrateThread && requestedSessionId
      ? sessions.find((session) => session.id === requestedSessionId)
      : undefined;

  const activeView = hydratedSession ? 'thread' : 'home';
  const activeSessionId = hydratedSession ? hydratedSession.id : null;
  const navHistory: NavEntry[] = hydratedSession
    ? [{ view: 'thread', sessionId: hydratedSession.id }]
    : [{ view: 'home' }];

  return {
    workspaces: createWorkspaces(),
    selectedWorkspaceId: hydratedSession
      ? hydratedSession.workspaceId
      : 'ws-pioneer',
    libraryQuery: '',
    sessions,
    activeView,
    activeSessionId,
    navHistory,
    navHistoryIndex: 0,
    sidebarCollapsed: false,
    collapsedWorkspaceIds: [],
    sidebarSearch: '',
    sidebarGroupByProject: false,
    snoozedSectionExpanded: true,
    settledSectionExpanded: true,
    settledVisibleLimit: 6,
    undoTriage: null,
    demoSpeed: 'normal',
    motion: 'system',
    sendShortcut: 'ctrl-enter',
    toasts: [],
    nextIdCounter: 100,
  };
};

export const createInitialDemoState = createInitialExhibitionState;

export const createBlankRunSteps = (runbook: DemoRunbook): DemoRunStep[] =>
  createCleanRunSteps(runbook);
