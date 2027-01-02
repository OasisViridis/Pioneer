import type { ProjectSummary, Session } from '../../shared/contracts/workspace';

export const MAX_RECENT_SESSIONS = 4;

export type ProjectCoverKind = 'code' | 'map' | 'doc' | 'image';

const CODE_TECHNOLOGIES =
  /typescript|javascript|react|node|python|rust|go|java|c#|c\+\+|html|css|vue|svelte|webpack|electron/i;

export function projectCoverKind(project: ProjectSummary): ProjectCoverKind {
  const text = `${project.name} ${project.description ?? ''}`;
  if (project.technologies.some((item) => CODE_TECHNOLOGIES.test(item)))
    return 'code';
  if (/image|photo|design|figma|drawing|照片|设计|插画/i.test(text))
    return 'image';
  if (/map|atlas|geo|地图/i.test(text)) return 'map';
  if (/doc|note|readme|writing|文档|笔记/i.test(text)) return 'doc';
  let hash = 0;
  for (const character of project.coverSeed)
    hash = (hash * 31 + character.charCodeAt(0)) >>> 0;
  return (['code', 'map', 'doc', 'image'] as const)[hash % 4] ?? 'doc';
}

export const coverKindLabels: Record<ProjectCoverKind, string> = {
  code: '代码',
  map: '地图',
  doc: '文档',
  image: '图像',
};

export function workspaceInitial(name: string): string {
  const trimmed = name.trim();
  return (
    Array.from(trimmed.replace(/[^\p{L}\p{N}]/gu, ''))[0]?.toUpperCase() ?? '?'
  );
}

export function relativeTime(value: number | string | null): string {
  if (value === null) return '暂无动态';
  const timestamp = typeof value === 'number' ? value : Date.parse(value);
  if (!Number.isFinite(timestamp)) return '时间未知';
  const elapsed = Date.now() - timestamp;
  if (elapsed < 60_000) return '刚刚';
  if (elapsed < 3_600_000)
    return `${String(Math.floor(elapsed / 60_000))} 分钟前`;
  if (elapsed < 86_400_000)
    return `${String(Math.floor(elapsed / 3_600_000))} 小时前`;
  if (elapsed < 7 * 86_400_000)
    return `${String(Math.floor(elapsed / 86_400_000))} 天前`;
  return new Intl.DateTimeFormat('zh-CN', {
    month: 'short',
    day: 'numeric',
  }).format(new Date(timestamp));
}

export interface SessionStatusView {
  tone: 'run' | 'ok' | 'warn' | 'bad' | 'neutral' | 'local';
  label: string;
}

export function sessionStatusView(session: Session): SessionStatusView {
  if (session.hasPendingRequest) {
    return { tone: 'warn', label: '等待确认' };
  }
  switch (session.serverStatus) {
    case 'queued':
    case 'preparing':
    case 'starting':
    case 'running':
      return { tone: 'run', label: '运行中' };
    case 'waiting':
      return { tone: 'warn', label: '等待输入' };
    case 'completed':
      return { tone: 'ok', label: '已完成' };
    case 'failed':
      return { tone: 'bad', label: '运行失败' };
    case 'interrupted':
    case 'stopped':
      return { tone: 'neutral', label: '已停止' };
    default:
      if (session.draft.trim().length > 0)
        return { tone: 'local', label: '草稿' };
      return { tone: 'neutral', label: '空闲' };
  }
}

export function sessionNeedsYou(session: Session): string | null {
  if (session.hasPendingRequest) return '等待权限确认';
  if (session.serverStatus === 'failed') return '上次运行失败';
  return null;
}

export function projectSessions(
  sessions: Session[],
  projectId: string,
): Session[] {
  return sessions
    .filter((session) => session.project.id === projectId)
    .sort(
      (left, right) =>
        (right.lastActivityAt ?? -1) - (left.lastActivityAt ?? -1) ||
        left.title.localeCompare(right.title),
    );
}

export function recentSessions(sessions: Session[]): Session[] {
  return sessions
    .slice()
    .sort(
      (left, right) =>
        (right.lastActivityAt ?? -1) - (left.lastActivityAt ?? -1) ||
        left.title.localeCompare(right.title),
    )
    .slice(0, MAX_RECENT_SESSIONS);
}
