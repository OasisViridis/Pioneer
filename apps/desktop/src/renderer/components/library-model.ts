import type { ProjectSummary } from '../../shared/contracts/catalog';
import type { Session } from '../../shared/contracts/session-workspace';

/** Recent sessions beside the selected workspace; the narrow layout hides them. */
export const MAX_RECENT_SESSIONS = 4;

export type ProjectCoverKind = 'code' | 'map' | 'doc' | 'image';

const CODE_TECHNOLOGIES =
  /typescript|javascript|react|node|python|rust|go|java|c#|c\+\+|html|css|vue|svelte|webpack|electron/i;

/** Decoration only: a stable content-type hint, never a status or capability. */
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
  if (value === null) return '还没有活动';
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

/** Only persisted run summaries and drafts are known without an active run. */
export function sessionStatusView(session: Session): SessionStatusView {
  if (session.lastRunView?.status === 'failed')
    return { tone: 'bad', label: '上次运行失败' };
  if (session.lastRunView?.status === 'completed')
    return { tone: 'ok', label: '上次运行完成' };
  if (session.lastRunView?.status === 'stopped')
    return { tone: 'neutral', label: '上次运行已停止' };
  if (session.draft.trim().length > 0)
    return { tone: 'local', label: '有草稿' };
  return { tone: 'neutral', label: '已保存' };
}

/** A real, persisted source for "needs you"; live runs are not persisted. */
export function sessionNeedsYou(session: Session): string | null {
  if (session.lastRunView?.status === 'failed')
    return '上次运行失败，选择下一步';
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
