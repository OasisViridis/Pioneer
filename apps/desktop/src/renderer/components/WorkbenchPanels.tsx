import type { Dispatch } from 'react';
import type {
  PanelId,
  Session,
} from '../../shared/contracts/session-workspace';
import type { SessionWorkspaceAction } from '../state/session-workspace-reducer';
import { AgentChanges } from './AgentChanges';
import {
  RunCapabilitiesPanel,
  RunContextPanel,
  RunLogPanel,
} from './RunDetailPanels';
import { RunOutputs } from './RunOutputs';

export const panelNames: Record<PanelId, string> = {
  context: '上下文',
  capabilities: '能力',
  runlog: '运行日志',
  diff: '改动',
  outputs: '产物',
};

export function WorkbenchPanel({
  session,
  dispatch,
  panel,
}: {
  session: Session;
  dispatch: Dispatch<SessionWorkspaceAction>;
  panel: PanelId;
}): React.JSX.Element {
  if (panel === 'context') return <RunContextPanel session={session} />;
  if (panel === 'capabilities')
    return <RunCapabilitiesPanel session={session} />;
  if (panel === 'runlog') return <RunLogPanel session={session} />;
  if (panel === 'diff') return <AgentChanges session={session} />;
  return <RunOutputs session={session} dispatch={dispatch} />;
}
