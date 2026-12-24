import { useEffect, useRef, useState, useSyncExternalStore } from 'react';

import type { EditMode } from '../../shared/contracts/agent-edit';
import type { ProjectSummary } from '../../shared/contracts/catalog';
import {
  EGRESS_FILE_BYTES,
  type EgressCandidate,
} from '../../shared/contracts/egress';
import type { SessionRunRecord } from '../../shared/contracts/session-run-history';
import type { RunSnapshot } from '../../shared/contracts/run-context';
import type { Session } from '../../shared/contracts/session-workspace';
import { runViews } from '../state/run-view-instance';
import { failureText, rejectionText, visibleStatus } from '../state/run-view';

function defaultMaterialPaths(
  candidates: readonly EgressCandidate[],
  single: boolean,
): string[] {
  return single
    ? candidates
        .filter((material) => material.bytes <= EGRESS_FILE_BYTES)
        .map((material) => material.path)
        .slice(0, 1)
    : candidates.map((material) => material.path);
}

/**
 * Run controls + live event log. The task typed here is what the model
 * receives; one click authorizes and starts it, with no intermediate summary
 * card. Visible outcomes are exactly five (运行中/正在停止/已停止/已完成/失败);
 * the stop button itself carries the immediate "停止中…" feedback while main
 * confirms real convergence. Each terminal run is also stored in the session's
 * bounded run history (task + result), so it survives a restart.
 */
export function RunPanel({
  session,
  project,
  workspaceReadOnly,
  onRunTerminal,
  onRunSnapshot,
  onRunStarted,
  onOpenLog,
  onOpenChanges,
  onOpenOutputs,
}: {
  session: Session;
  project: ProjectSummary;
  workspaceReadOnly?: boolean;
  onRunTerminal: (record: SessionRunRecord) => void;
  onRunSnapshot: (snapshot: RunSnapshot) => void;
  onRunStarted: (revision: number) => void;
  onOpenLog: () => void;
  onOpenChanges: () => void;
  onOpenOutputs: () => void;
}): React.JSX.Element {
  const state = useSyncExternalStore(runViews.subscribe, () =>
    runViews.get(session.id),
  );
  const status = visibleStatus(state);
  const [permission, setPermission] = useState<{
    sessionId: string;
    projectId: string;
    mode: EditMode;
  } | null>(null);
  const editMode =
    permission?.sessionId === session.id && permission.projectId === project.id
      ? permission.mode
      : 'read_only';
  const effectiveEditMode = workspaceReadOnly === true ? 'read_only' : editMode;
  const edit = state.runId
    ? state.context?.edit
    : session.lastRunView?.identity.revision === session.runRevision
      ? session.lastRunView.edit
      : undefined;
  const [task, setTask] = useState(
    () => session.messages.at(-1) ?? session.draft,
  );
  const [loadedMaterials, setLoadedMaterials] = useState<{
    projectId: string;
    candidates: EgressCandidate[];
    loadFailed: boolean;
  } | null>(null);
  const [selection, setSelection] = useState<{
    projectId: string;
    paths: string[];
  } | null>(null);
  const editModeRef = useRef<EditMode>(effectiveEditMode);
  useEffect(() => {
    editModeRef.current = effectiveEditMode;
  }, [effectiveEditMode]);

  useEffect(() => {
    let current = true;
    void runViews
      .materials(project.id)
      .then((next) => {
        if (!current) return;
        const paths = defaultMaterialPaths(
          next,
          editModeRef.current === 'workspace_write',
        );
        setLoadedMaterials({
          projectId: project.id,
          candidates: next,
          loadFailed: false,
        });
        setSelection({ projectId: project.id, paths });
      })
      .catch(() => {
        if (!current) return;
        setLoadedMaterials({
          projectId: project.id,
          candidates: [],
          loadFailed: true,
        });
        setSelection({ projectId: project.id, paths: [] });
      });
    return () => {
      current = false;
    };
  }, [project.id]);

  const active = state.phase === 'active' || state.phase === 'stopping';
  const authorizing = state.phase === 'authorizing';
  const stopping = state.phase === 'stopping' || state.status === 'stopping';
  const currentCandidates =
    loadedMaterials?.projectId === project.id ? loadedMaterials.candidates : [];
  const currentLoadFailed =
    loadedMaterials?.projectId === project.id
      ? loadedMaterials.loadFailed
      : false;
  const materials =
    selection !== null && selection.projectId === project.id
      ? selection.paths
      : null;
  const canStart =
    !active &&
    !authorizing &&
    task.trim().length > 0 &&
    materials !== null &&
    (effectiveEditMode === 'read_only' || materials.length === 1);

  const toggleMaterial = (path: string, checked: boolean): void => {
    const single = effectiveEditMode === 'workspace_write';
    setSelection((current) => {
      if (current?.projectId !== project.id) return current;
      const next = checked
        ? single
          ? [path]
          : [...current.paths, path]
        : current.paths.filter((item) => item !== path);
      return { projectId: project.id, paths: next };
    });
  };

  const start = (): void => {
    const instruction = task.trim();
    if (instruction.length === 0) return;
    const revision = session.runRevision + 1;
    void runViews
      .launch({
        sessionId: session.id,
        projectId: project.id,
        revision,
        task: instruction,
        materials: materials ?? [],
        editMode: effectiveEditMode,
        summaryText: project.name,
        onTerminal: onRunTerminal,
        onSnapshot: onRunSnapshot,
        onStarted: onRunStarted,
      })
      .catch(() => undefined);
  };

  const historyStatus = (record: SessionRunRecord): string =>
    record.status === 'completed'
      ? '已完成'
      : record.status === 'stopped'
        ? '已停止'
        : record.failureCode
          ? failureText(record.failureCode)
          : '失败';

  return (
    <div className="run-panel" aria-label="Agent 运行">
      <header className="run-panel__header">
        <span
          className={`run-status run-status--${state.status ?? 'idle'}`}
          aria-live="polite"
        >
          {status ?? '未运行'}
        </span>
        <span className="metadata">
          {effectiveEditMode === 'read_only'
            ? workspaceReadOnly === true
              ? '只读工作区'
              : '只读模式'
            : '允许修改所选文件'}
        </span>
      </header>
      {state.rejectionCode !== null ? (
        <p role="alert" className="form-error">
          {rejectionText(state.rejectionCode)}
        </p>
      ) : null}
      <label className="run-panel__task">
        运行任务
        <textarea
          aria-label="运行任务"
          value={task}
          maxLength={8000}
          rows={3}
          disabled={active || authorizing}
          onChange={(event) => {
            setTask(event.currentTarget.value);
          }}
        />
      </label>
      <label className="run-panel__task">
        文件权限
        <select
          aria-label="文件权限"
          value={effectiveEditMode}
          disabled={active || authorizing || workspaceReadOnly === true}
          onChange={(event) => {
            const nextMode = event.currentTarget.value as EditMode;
            setPermission({
              sessionId: session.id,
              projectId: project.id,
              mode: nextMode,
            });
            if (loadedMaterials?.projectId === project.id) {
              setSelection({
                projectId: project.id,
                paths: defaultMaterialPaths(
                  loadedMaterials.candidates,
                  nextMode === 'workspace_write',
                ),
              });
            }
          }}
        >
          <option value="read_only">只读</option>
          <option disabled={workspaceReadOnly === true} value="workspace_write">
            允许修改{workspaceReadOnly === true ? '（只读）' : ''}
          </option>
        </select>
      </label>
      {workspaceReadOnly === true ? (
        <p className="metadata">当前工作区只读，无法修改文件。</p>
      ) : null}
      {effectiveEditMode === 'workspace_write' ? (
        <p className="metadata">选择一个目标文件（≤64 KiB）。</p>
      ) : null}
      <MaterialPicker
        single={effectiveEditMode === 'workspace_write'}
        candidates={currentCandidates}
        selected={materials}
        loadFailed={currentLoadFailed}
        disabled={active || authorizing}
        onToggle={toggleMaterial}
      />
      {active ? (
        <button
          type="button"
          className="button"
          disabled={stopping}
          onClick={() => {
            if (state.revision === null) return;
            void runViews
              .stop({
                sessionId: session.id,
                projectId: project.id,
                revision: state.revision,
              })
              .catch(() => undefined);
          }}
        >
          {stopping ? '停止中…' : '停止'}
        </button>
      ) : (
        <button
          type="button"
          className="button button--primary"
          disabled={!canStart}
          onClick={start}
        >
          {authorizing ? '正在授权…' : '启动运行'}
        </button>
      )}
      <button type="button" className="quiet-button" onClick={onOpenLog}>
        打开运行日志
      </button>
      {edit ? (
        <p role="status">
          {edit.state === 'applied'
            ? '已修改文件：'
            : edit.state === 'not_applied'
              ? '未写入文件：'
              : '文件结果待核对：'}
          {edit.path}
        </p>
      ) : null}
      <button type="button" className="quiet-button" onClick={onOpenChanges}>
        查看改动
      </button>
      {edit ? (
        <button type="button" className="quiet-button" onClick={onOpenOutputs}>
          查看产物
        </button>
      ) : null}
      {session.runHistory.length > 0 ? (
        <section className="run-history" aria-label="历史运行">
          <h4>历史运行</h4>
          <ol>
            {[...session.runHistory].reverse().map((record) => (
              <li key={record.runId} className="run-history__item">
                <div className="run-history__meta">
                  <span
                    className={`run-history__status run-history__status--${record.status}`}
                  >
                    {historyStatus(record)}
                  </span>
                  <span className="metadata">
                    {record.endedAt.replace('T', ' ').slice(0, 19)} UTC
                  </span>
                </div>
                <p className="run-history__task">{record.task}</p>
                {record.resultText.length > 0 ? (
                  <pre className="run-history__result">{record.resultText}</pre>
                ) : (
                  <p className="metadata">无文本输出。</p>
                )}
                {record.truncated ? <p className="metadata">已截断</p> : null}
              </li>
            ))}
          </ol>
        </section>
      ) : null}
    </div>
  );
}

/**
 * Bounded file picker for the egress manifest. Candidates are loaded once per
 * project in RunPanel so switching between read-only and single-file write
 * mode updates the default selection synchronously without a racing re-fetch.
 */
function MaterialPicker({
  single,
  candidates,
  selected,
  loadFailed,
  disabled,
  onToggle,
}: {
  single: boolean;
  candidates: readonly EgressCandidate[];
  selected: readonly string[] | null;
  loadFailed: boolean;
  disabled: boolean;
  onToggle: (path: string, checked: boolean) => void;
}): React.JSX.Element {
  return (
    <fieldset
      className="run-materials"
      disabled={disabled}
      aria-label="允许读取的文件"
    >
      <legend>允许读取的文件</legend>
      {loadFailed ? (
        <p className="metadata" role="alert">
          读取可选文件失败，请稍后重试。
        </p>
      ) : candidates.length === 0 ? (
        <p className="metadata">工作区内暂无可选文件。</p>
      ) : (
        <ul>
          {candidates.map((candidate) => {
            const oversized = single && candidate.bytes > EGRESS_FILE_BYTES;
            return (
              <li key={candidate.path}>
                <label>
                  <input
                    type={single ? 'radio' : 'checkbox'}
                    name={single ? 'edit-target' : undefined}
                    disabled={oversized}
                    checked={
                      !oversized &&
                      (selected?.includes(candidate.path) ?? false)
                    }
                    onChange={(event) => {
                      onToggle(candidate.path, event.currentTarget.checked);
                    }}
                  />
                  <span>{candidate.path}</span>
                  <span className="metadata">
                    {candidate.bytes} B
                    {oversized
                      ? ` (超 ${String(EGRESS_FILE_BYTES / 1024)} KiB)`
                      : ''}
                  </span>
                </label>
              </li>
            );
          })}
        </ul>
      )}
    </fieldset>
  );
}
