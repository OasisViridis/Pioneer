import type { CSSProperties } from 'react';
import type {
  Session,
  SessionId,
} from '../../shared/contracts/session-workspace';
import {
  projectCoverKind,
  relativeTime,
  sessionStatusView,
} from './library-model';
import { V22_COVER_TINT, workspaceMonogram } from './V22Primitives';

export function SessionList({
  sessions,
  openIds,
  onOpen,
  showWorkspace = false,
  emptyCopy = '这里还没有会话。',
}: {
  sessions: Session[];
  openIds: SessionId[];
  onOpen: (id: SessionId) => void;
  showWorkspace?: boolean;
  emptyCopy?: string;
}): React.JSX.Element {
  if (sessions.length === 0)
    return <p className="session-list__empty">{emptyCopy}</p>;
  return (
    <ul className="session-list__items">
      {sessions.map((session) => {
        const status = sessionStatusView(session);
        const tint = V22_COVER_TINT[projectCoverKind(session.project)];
        return (
          <li key={session.id}>
            <button
              type="button"
              aria-label={`打开会话 ${session.title}`}
              onClick={() => {
                onOpen(session.id);
              }}
            >
              <span
                className="workspace-mark workspace-mark--small"
                style={
                  {
                    '--v22-badge-bg': tint.bg,
                    '--v22-badge-ink': tint.ink,
                  } as CSSProperties
                }
                aria-hidden="true"
              >
                {workspaceMonogram(session.project.name)}
              </span>
              <span className="session-list__name">
                <strong>{session.title}</strong>
                <span>
                  {showWorkspace ? `${session.project.name} · ` : ''}
                  {relativeTime(session.lastActivityAt)}
                  {openIds.includes(session.id) ? ' · 标签已打开' : ''}
                  {session.draft.trim() ? ' · 有草稿' : ''}
                </span>
              </span>
              <span className="session-list__status" data-tone={status.tone}>
                <span className="session-list__dot" aria-hidden="true" />
                {status.label}
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
