import { useId, type CSSProperties } from 'react';

import type { ProjectSummary } from '../../shared/contracts/catalog';
import type { Session } from '../../shared/contracts/session-workspace';
import {
  coverKindLabels,
  projectCoverKind,
  relativeTime,
  sessionStatusView,
} from './library-model';
import {
  V22_COVER_TINT,
  V22CoverPlate,
  V22Icon,
  workspaceMonogram,
} from './V22Primitives';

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
  const coverKind = projectCoverKind(project);
  const tint = V22_COVER_TINT[coverKind];
  const coverStyle = {
    '--v22-cover-bg': tint.bg,
    '--v22-cover-ink': tint.ink,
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
  const techEyebrow =
    project.technologies.length > 0
      ? project.technologies.slice(0, 3).join(' · ')
      : coverKindLabels[coverKind];

  return (
    <article
      className={
        'project-poster' +
        (selected ? ' project-poster--selected' : '') +
        (readOnly ? ' project-poster--readonly' : '')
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
            <span className="v22-cover__grain" />
            <span className="v22-cover__spine" />
            <span className="v22-cover__inner-frame" />
            <span className="v22-cover__head">
              <span className="v22-cover__eyebrow">{techEyebrow}</span>
              <span className="v22-cover__title">{project.name}</span>
              <span className="v22-cover__rule" />
            </span>
            <span className="v22-cover__plate-wrap">
              <V22CoverPlate kind={coverKind} />
            </span>
            <span className="v22-cover__path">~/{project.name}</span>
            <span className="v22-cover__seal">
              {workspaceMonogram(project.name)}
            </span>
            {readOnly ? (
              <span className="v22-cover__lock">
                <V22Icon name="lock" size={11} />
              </span>
            ) : null}
            {runningCount > 0 ? (
              <span className="project-poster__running">
                {runningCount} 运行中
              </span>
            ) : null}
          </span>
          <span className="project-poster__body">
            <span className="project-poster__name">
              <span className="project-poster__title-text">{project.name}</span>
              {readOnly ? (
                <span className="project-poster__lock">
                  <V22Icon name="lock" size={9} />
                  只读
                </span>
              ) : null}
              {pinned ? (
                <V22Icon
                  name="pin"
                  size={11}
                  className="project-poster__pinned-icon"
                />
              ) : null}
            </span>
            <span className="project-poster__technologies">
              <span className="project-poster__kind">
                {coverKindLabels[coverKind]}
              </span>
              <span className="project-poster__summary">
                {project.description?.trim()
                  ? project.description
                  : project.technologies.length > 0
                    ? project.technologies.slice(0, 2).join(' · ')
                    : '本地项目'}
              </span>
            </span>
            <span
              className={
                'project-poster__facts' +
                (unavailable ? ' project-poster__facts--unavailable' : '')
              }
            >
              {unavailable ? (
                '暂不可用'
              ) : sessions.length === 0 ? (
                <span>暂无会话</span>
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
          {unavailableReason.trim() || '目录暂不可用'}
        </p>
      ) : null}
    </article>
  );
}
