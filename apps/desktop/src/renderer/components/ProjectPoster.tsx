import { useId, type CSSProperties } from 'react';

import type { ProjectSummary } from '../../shared/contracts/catalog';
import type { Session } from '../../shared/contracts/session-workspace';
import {
  coverKindLabels,
  projectCoverKind,
  relativeTime,
  sessionStatusView,
  workspaceInitial,
} from './library-model';

export interface ProjectPosterProps {
  project: ProjectSummary;
  sessions: Session[];
  selected: boolean;
  pinned: boolean;
  readOnly: boolean;
  runningCount?: number;
  onSelect: (project: ProjectSummary) => void;
  onOpenRecent: (project: ProjectSummary) => void;
  onTogglePin: (project: ProjectSummary, pinned: boolean) => void;
  unavailableReason?: string;
}

function seedNumber(seed: string): number {
  let value = 0;
  for (const character of seed)
    value = (value * 31 + character.charCodeAt(0)) >>> 0;
  return value;
}

export function ProjectPoster({
  project,
  sessions,
  selected,
  pinned,
  readOnly,
  runningCount = 0,
  onSelect,
  onOpenRecent,
  onTogglePin,
  unavailableReason,
}: ProjectPosterProps): React.JSX.Element {
  const reasonId = useId();
  const unavailable = unavailableReason !== undefined;
  const seed = seedNumber(project.coverSeed);
  const coverKind = projectCoverKind(project);
  const coverStyle = {
    '--cover-hue-a': String(seed % 360),
    '--cover-hue-b': String((seed * 7 + 83) % 360),
  } as CSSProperties;
  const tones = Array.from(
    new Set(sessions.map((session) => sessionStatusView(session).tone)),
  ).slice(0, 6);
  const labels = Array.from(
    new Set(sessions.map((session) => sessionStatusView(session).label)),
  );
  const lastActivity = sessions.reduce<number | null>(
    (latest, session) =>
      session.lastActivityAt === null
        ? latest
        : Math.max(latest ?? 0, session.lastActivityAt),
    null,
  );
  return (
    <article
      className={
        'project-poster' + (selected ? ' project-poster--selected' : '')
      }
    >
      <div className="project-poster__frame">
        <button
          aria-label={`Open project ${project.name}`}
          aria-describedby={unavailable ? reasonId : undefined}
          aria-pressed={selected}
          className="project-poster__button"
          disabled={unavailable}
          onClick={() => {
            if (!unavailable) onSelect(project);
          }}
          onDoubleClick={() => {
            if (!unavailable) onOpenRecent(project);
          }}
          type="button"
        >
          <span
            aria-hidden="true"
            className="project-poster__cover"
            data-cover={coverKind}
            style={coverStyle}
          >
            <span className="project-poster__cover-lines" />
            <span className="project-poster__initial">
              {workspaceInitial(project.name)}
            </span>
            {runningCount > 0 ? (
              <span className="project-poster__running">
                {runningCount} 运行中
              </span>
            ) : null}
          </span>
          <span className="project-poster__body">
            <span className="project-poster__name">
              {project.name}
              {readOnly ? (
                <span className="project-poster__lock">
                  <span aria-hidden="true">锁</span> 只读
                </span>
              ) : null}
            </span>
            <span className="project-poster__technologies">
              <span className="project-poster__kind">
                {coverKindLabels[coverKind]}
              </span>
              {project.technologies.length > 0
                ? project.technologies.slice(0, 2).join(' · ')
                : '本地文件夹'}
            </span>
            <span
              className={
                'project-poster__facts' +
                (unavailable ? ' project-poster__facts--unavailable' : '')
              }
            >
              {unavailable ? (
                '文件夹不可用'
              ) : sessions.length === 0 ? (
                <span>还没有会话</span>
              ) : (
                <>
                  <span className="project-poster__dots" aria-hidden="true">
                    {tones.map((tone) => (
                      <span
                        className="project-poster__dot"
                        data-tone={tone}
                        key={tone}
                      />
                    ))}
                  </span>
                  <span className="sr-only">
                    会话状态：{labels.join('、')}。
                  </span>
                  <span>
                    {sessions.length} 会话 · {relativeTime(lastActivity)}
                  </span>
                </>
              )}
            </span>
          </span>
        </button>
        <button
          aria-label={
            pinned ? `取消置顶 ${project.name}` : `置顶 ${project.name}`
          }
          aria-pressed={pinned}
          className="project-poster__pin"
          onClick={() => {
            onTogglePin(project, !pinned);
          }}
          type="button"
        >
          {pinned ? '已置顶' : '置顶'}
        </button>
      </div>
      {unavailable ? (
        <p className="project-poster__unavailable" id={reasonId}>
          {unavailableReason.trim() || 'Project is unavailable.'}
        </p>
      ) : null}
    </article>
  );
}
