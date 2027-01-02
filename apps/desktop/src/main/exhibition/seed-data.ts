import { createHash } from 'node:crypto';
import {
  mkdirSync,
  realpathSync,
  rmSync,
  utimesSync,
  writeFileSync,
} from 'node:fs';
import { join, resolve } from 'node:path';

import { createDockLayout } from '../../shared/docking';
import {
  DEFAULT_RUNTIME_MODE,
  type ProjectSummary,
  type Session,
  type SessionId,
  type SessionWorkspaceState,
} from '../../shared/contracts/workspace';
import { EXHIBITION_DATA_DIRECTORY_NAME } from './markers';

export interface ExhibitionSeedProject {
  readonly directory: string;
  readonly description: string;
  readonly technologies: readonly string[];
  readonly readme: string;
  readonly modifiedAt: string;
}

export const EXHIBITION_SEED_PROJECTS: readonly ExhibitionSeedProject[] = [
  {
    directory: 'Pioneer-Exhibition',
    description: 'Pioneer 展览种子库中的产品工作区，用于演示离线受控运行。',
    technologies: ['electron', 'react', 'typescript'],
    readme:
      '# Pioneer\n\n这是展览构建内置的示例工作区，不包含任何真实用户项目。\n',
    modifiedAt: '2026-11-29T09:00:03.000Z',
  },
  {
    directory: 'Orbital-Atlas',
    description: '虚构的轨道观测站资料库，用于演示只读工作区浏览。',
    technologies: ['css', 'typescript'],
    readme:
      '# Orbital Atlas\n\n虚构项目。所有名称、说明与文件都只服务于离线展览。\n',
    modifiedAt: '2026-11-29T09:00:02.000Z',
  },
  {
    directory: 'Lantern-Notes',
    description: '虚构的纸鸢档案馆，用于演示第二个空白工作区。',
    technologies: ['markdown', 'typescript'],
    readme:
      '# Lantern Notes\n\n虚构项目。展览构建每次启动都会恢复为这份干净种子。\n',
    modifiedAt: '2026-11-29T09:00:01.000Z',
  },
];

export const EXHIBITION_SEED_SESSION_MARKERS: readonly string[] = [
  '离线演示 · 运行边界',
  '离线演示 · 观测站摘要',
  '离线演示 · 档案馆开场',
];

const SEED_ROOT_TIMESTAMP = new Date('2026-11-29T09:00:04.000Z');

export function resolveExhibitionUserDataPath(appDataPath: string): string {
  return join(appDataPath, EXHIBITION_DATA_DIRECTORY_NAME);
}

function stableProjectId(absolutePath: string): string {
  const normalized = resolve(absolutePath).replaceAll('\\', '/').toLowerCase();
  const digest = createHash('sha256')
    .update(normalized)
    .digest('hex')
    .slice(0, 16);
  return `project:${digest}`;
}

function projectSummary(
  workspaceRoot: string,
  definition: ExhibitionSeedProject,
): ProjectSummary {
  const absolutePath = resolve(join(workspaceRoot, definition.directory));
  const id = stableProjectId(absolutePath);
  return {
    id,
    name: definition.directory,
    absolutePath,
    description: definition.description,
    technologies: [...definition.technologies],
    hasGitRepository: false,
    lastModifiedAt: definition.modifiedAt,
    coverSeed: id,
  };
}

function seedSession(
  id: SessionId,
  project: ProjectSummary,
  title: string,
  messages: readonly string[],
  modifiedAt: string,
): Session {
  return {
    id,
    project,
    title,
    customTitle: false,
    draft: '',
    messages: [...messages],
    lastActivityAt: Date.parse(modifiedAt),
    dock: createDockLayout('focus'),
    savedDock: null,
    branchOrigin: null,
    outputTab: 'preview',
    providerInstanceId: 'pi',
    modelSelection: { instanceId: 'pi', model: 'offline-exhibition' },
    runtimeMode: DEFAULT_RUNTIME_MODE,
    branch: null,
    worktreePath: null,
    serverStatus: 'idle',
    lastError: null,
    hasPendingRequest: false,
    latestVisibleText: null,
  };
}

export function buildExhibitionSeedState(
  workspaceRoot: string,
): SessionWorkspaceState {
  const summaries = new Map(
    EXHIBITION_SEED_PROJECTS.map((definition) => [
      definition.directory,
      projectSummary(workspaceRoot, definition),
    ]),
  );
  const pioneer = summaries.get('Pioneer-Exhibition');
  const orbital = summaries.get('Orbital-Atlas');
  const lantern = summaries.get('Lantern-Notes');
  if (pioneer === undefined || orbital === undefined || lantern === undefined)
    throw new Error('Exhibition seed projects are incomplete.');

  return {
    sessions: [
      seedSession(
        'session:seed-pioneer',
        pioneer,
        EXHIBITION_SEED_SESSION_MARKERS[0] ?? '离线演示 · 运行边界',
        [
          '这个展览构建会联网或调用真实模型吗？',
          '如果现场崩溃或数据损坏，下一次启动会怎样？',
        ],
        '2026-11-29T09:00:03.000Z',
      ),
      seedSession(
        'session:seed-orbital',
        orbital,
        EXHIBITION_SEED_SESSION_MARKERS[1] ?? '离线演示 · 观测站摘要',
        ['把观测站的离线演示范围整理成三条边界。'],
        '2026-11-29T09:00:02.000Z',
      ),
      seedSession(
        'session:seed-lantern',
        lantern,
        EXHIBITION_SEED_SESSION_MARKERS[2] ?? '离线演示 · 档案馆开场',
        ['给纸鸢档案馆写一句开场白，不要联网。'],
        '2026-11-29T09:00:01.000Z',
      ),
    ],
    openSessionIds: ['session:seed-pioneer'],
    activeTabId: 'library',
    mruTabIds: ['library', 'session:seed-pioneer'],
  };
}

function seedPackageRecord(definition: ExhibitionSeedProject): string {
  const dependencies = Object.fromEntries(
    definition.technologies.map((technology) => [technology, '0.0.0']),
  );
  return `${JSON.stringify(
    {
      name: definition.directory.toLowerCase(),
      private: true,
      description: definition.description,
      dependencies,
    },
    null,
    2,
  )}\n`;
}

export function writeExhibitionSeed(userDataPath: string): void {
  for (const entry of ['exhibition-seed.json', 'seed-workspace']) {
    rmSync(join(userDataPath, entry), { force: true, recursive: true });
  }

  const workspaceRoot = join(userDataPath, 'seed-workspace');
  mkdirSync(workspaceRoot, { recursive: true });
  for (const definition of EXHIBITION_SEED_PROJECTS) {
    const projectRoot = join(workspaceRoot, definition.directory);
    mkdirSync(projectRoot, { recursive: true });
    const packagePath = join(projectRoot, 'package.json');
    const readmePath = join(projectRoot, 'README.md');
    writeFileSync(packagePath, seedPackageRecord(definition), 'utf8');
    writeFileSync(readmePath, definition.readme, 'utf8');
    const modifiedAt = new Date(definition.modifiedAt);
    utimesSync(packagePath, modifiedAt, modifiedAt);
    utimesSync(readmePath, modifiedAt, modifiedAt);
    utimesSync(projectRoot, modifiedAt, modifiedAt);
  }
  utimesSync(workspaceRoot, SEED_ROOT_TIMESTAMP, SEED_ROOT_TIMESTAMP);

  const canonicalWorkspaceRoot = realpathSync.native(workspaceRoot);
  const seedRecord = {
    rootPath: canonicalWorkspaceRoot,
    state: buildExhibitionSeedState(canonicalWorkspaceRoot),
  };
  writeFileSync(
    join(userDataPath, 'exhibition-seed.json'),
    `${JSON.stringify(seedRecord, null, 2)}\n`,
    'utf8',
  );
}
