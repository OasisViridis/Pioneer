import type { Dispatch, ReactNode } from 'react';
import type {
  DockPanelId,
  ProjectSummary,
  Session,
  SessionWorkspaceState,
} from '../src/shared/contracts/workspace';
import type { SessionWorkspaceAction } from '../src/renderer/state/session-workspace-reducer';
import { ProjectPoster } from '../src/renderer/components/ProjectPoster';
import { DockSurface } from '../src/renderer/components/DockSurface';
import { SessionTabStrip } from '../src/renderer/components/SessionTabStrip';
import {
  PermissionCard,
  type PermissionCardProps,
} from '../src/renderer/components/PermissionCard';

export function WorkspacePosterExamples(
  project: ProjectSummary,
  onOpen: (project: ProjectSummary) => void,
) {
  const props = {
    project,
    sessions: [],
    selected: false,
    pinned: false,
    readOnly: false,
    onSelect: onOpen,
    onOpenRecent: onOpen,
    onTogglePin: () => undefined,
  };
  return {
    'Cover=Code': <ProjectPoster {...props} />,
    'Cover=Map': <ProjectPoster {...props} />,
    'Cover=Doc': <ProjectPoster {...props} />,
    'Cover=Unavailable': (
      <ProjectPoster
        {...props}
        unavailableReason="目录已失效，请刷新后重试。"
      />
    ),
  };
}

export function PanelTabExamples(
  session: Session,
  dispatch: Dispatch<SessionWorkspaceAction>,
  renderPanel: (panel: DockPanelId) => ReactNode,
) {
  return {
    'State=Active': (
      <DockSurface
        session={session}
        dispatch={dispatch}
        renderPanel={renderPanel}
      />
    ),
    'State=Inactive': (
      <DockSurface
        session={session}
        dispatch={dispatch}
        renderPanel={renderPanel}
      />
    ),
  };
}

export function SessionTabExamples(
  state: SessionWorkspaceState,
  session: Session,
  dispatch: Dispatch<SessionWorkspaceAction>,
) {
  return {
    'State=Active': (
      <SessionTabStrip
        state={{ ...state, activeTabId: session.id }}
        dispatch={dispatch}
      />
    ),
    'State=Inactive': (
      <SessionTabStrip
        state={{ ...state, activeTabId: 'library' }}
        dispatch={dispatch}
      />
    ),
  };
}

export function PermissionCardExamples(
  props: Omit<PermissionCardProps, 'state' | 'onAction' | 'note'>,
) {
  const note = '设计预览 · 仅作展示';
  return {
    'State=Awaiting': (
      <PermissionCard {...props} state="Awaiting" note={note} />
    ),
    'State=Denied': <PermissionCard {...props} state="Denied" note={note} />,
    'State=Expired': <PermissionCard {...props} state="Expired" note={note} />,
    'State=Approved': (
      <PermissionCard {...props} state="Approved" note={note} />
    ),
  };
}
