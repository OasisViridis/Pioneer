import { useSyncExternalStore } from 'react';
import { structuredPatch } from 'diff';

import type { Session } from '../../shared/contracts/session-workspace';
import { useResultReview } from '../hooks/use-result-review';
import { runViews } from '../state/run-view-instance';
import { shortSha, writeCodeText } from '../state/result-review';
import { ResultReviewStatus } from './ResultReviewStatus';
import '../styles/agent-changes.css';
import '../styles/result-review.css';

export function AgentChanges({
  session,
}: {
  session: Session;
}): React.JSX.Element {
  const state = useSyncExternalStore(runViews.subscribe, () =>
    runViews.get(session.id),
  );
  const snapshot = session.lastRunView;
  const snapshotMatches =
    snapshot !== null &&
    snapshot.identity.sessionId === session.id &&
    snapshot.identity.projectId === session.project.id &&
    snapshot.identity.revision === session.runRevision;
  const view =
    state.runId !== null ? state.context : snapshotMatches ? snapshot : null;
  const fromSnapshot = state.runId === null && view !== null;
  const reviewView = useResultReview(session);
  if (!view?.edit) {
    return <div className="module-content">暂无改动可查看。</div>;
  }

  const { edit } = view;
  const showsVerifiedContent =
    edit.state === 'applied' ||
    view.calls.some(
      (call) => call.tool === 'edit_file' && call.state === 'succeeded',
    );
  const patch = structuredPatch(
    edit.path,
    edit.path,
    edit.before,
    edit.after,
    undefined,
    undefined,
    { context: 3, timeout: 100, maxEditLength: 2000 },
  );
  const lines = patch?.hunks.flatMap((hunk) => hunk.lines) ?? [];
  const added = lines.filter((line) => line.startsWith('+')).length;
  const removed = lines.filter((line) => line.startsWith('-')).length;
  const recorded = reviewView.review?.recorded;
  const laterAttempt = edit.state === 'applied' && edit.code !== null;
  const preservedAttempt = showsVerifiedContent && edit.state !== 'applied';
  const stateText = laterAttempt
    ? '此前写入已核对 · 后续写入未应用或未确认'
    : edit.state === 'applied'
      ? '已写入并核对'
      : edit.state === 'not_applied'
        ? '未写入 · 尝试的改动'
        : showsVerifiedContent
          ? '最新写入待核对 · 显示此前已确认的改动'
          : '写入待核对 · 尝试的改动';
  const versionLabel = laterAttempt
    ? '此前已核对内容'
    : edit.state === 'applied'
      ? '运行后'
      : preservedAttempt
        ? '此前已核对内容'
        : edit.state === 'not_applied'
          ? '尝试内容'
          : edit.state === 'unverified'
            ? '记录内容（未确认）'
            : '待写入内容';
  return (
    <div className="module-content agent-changes">
      <header className="agent-changes__file">
        <h3>{edit.path}</h3>
        <p className="metadata">
          {`会话 · ${session.title} · 运行 ${view.identity.runId} · 修订 ${String(view.identity.revision)}`}
        </p>
        <p className="metadata" role="status">
          {`本次运行 · ${stateText}`}
        </p>
        {edit.code === null ? null : (
          <p className="form-error">
            {`记录代码：${writeCodeText(edit.code)}（${edit.code}）`}
          </p>
        )}
        <p className="metadata">
          {recorded === undefined
            ? '内容版本待核对。'
            : `内容版本 · 运行前 ${shortSha(recorded.beforeSha256)} · ${versionLabel} ${shortSha(recorded.afterSha256)}`}
        </p>
        {fromSnapshot ? (
          <p className="metadata">
            这是本机保存的上次运行记录；事件流不持久化，重启后只显示摘要。
          </p>
        ) : null}
      </header>
      <ResultReviewStatus view={reviewView} />
      {patch === undefined ? (
        <>
          <h4>修改前</h4>
          <pre className="change-review__lines">{edit.before}</pre>
          <h4>{showsVerifiedContent ? '已核对的内容' : '尝试写入的内容'}</h4>
          <pre className="change-review__lines">{edit.after}</pre>
        </>
      ) : patch.hunks.length === 0 ? (
        <p className="metadata">修改前后内容相同。</p>
      ) : (
        <section className="change-review__lines" aria-label="文本改动">
          <p className="metadata change-review__summary">
            {`新增 ${String(added)} 行 · 删除 ${String(removed)} 行`}
          </p>
          {patch.hunks.map((hunk) => (
            <section key={hunk.oldStart}>
              <h4 className="change-review__range">
                原文件第 {Math.max(1, hunk.oldStart)} 行起
              </h4>
              {hunk.lines.map((line, index) => (
                <div
                  key={index}
                  className={`change-review__line change-review__line--${line.startsWith('+') ? 'added' : line.startsWith('-') ? 'removed' : 'context'}`}
                >
                  {line[0]} {line.slice(1)}
                </div>
              ))}
            </section>
          ))}
        </section>
      )}
    </div>
  );
}
