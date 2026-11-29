import { useState, useSyncExternalStore, type Dispatch } from 'react';

import type { ResultReview } from '../../shared/contracts/result-review';
import type {
  OutputTab,
  Session,
} from '../../shared/contracts/session-workspace';
import { useResultReview } from '../hooks/use-result-review';
import { visibleStatus } from '../state/run-view';
import {
  currentStatusText,
  currentVersionText,
  recordedEditOf,
  recordedStateText,
  reviewVerdict,
  shortSha,
  verdictText,
  verdictTone,
} from '../state/result-review';
import type { SessionWorkspaceAction } from '../state/session-workspace-reducer';
import { runViews } from '../state/run-view-instance';
import { formatUtcTime } from '../state/run-panels';
import { LocalTabs } from './LocalTabs';
import { ResultReviewStatus } from './ResultReviewStatus';
import '../styles/result-review.css';

const outputTabs: { id: OutputTab; label: string }[] = [
  { id: 'preview', label: '界面预览' },
  { id: 'files', label: '文件清单' },
  { id: 'verification', label: '验收记录' },
];

const SNAPSHOT_STATUS = {
  completed: '已完成',
  failed: '失败',
  stopped: '已停止',
} as const;

function snapshotFor(session: Session) {
  const snapshot = session.lastRunView;
  if (snapshot === null) return null;
  if (
    snapshot.identity.sessionId !== session.id ||
    snapshot.identity.projectId !== session.project.id ||
    snapshot.identity.revision !== session.runRevision
  )
    return null;
  return snapshot;
}

/**
 * Result review of the file a run actually wrote (Issue #21). The preview is
 * main's fresh read of the recorded path, never the recorded string pasted
 * back as if it were current; missing, binary, oversized and unreadable files
 * keep their own explanation. The verification tab records only what happened
 * and never marks an unrun check as passed.
 */
export function RunOutputs({
  session,
  dispatch,
}: {
  session: Session;
  dispatch: Dispatch<SessionWorkspaceAction>;
}): React.JSX.Element {
  const live = useSyncExternalStore(runViews.subscribe, () =>
    runViews.get(session.id),
  );
  const reviewView = useResultReview(session);
  const review = reviewView.review;
  const edit = recordedEditOf(session, live);
  const snapshot = snapshotFor(session);
  const hasRun = live.runId !== null || snapshot !== null;
  const writeAuthorized =
    live.runId !== null
      ? (live.authorization?.tools.includes('edit_file') ?? false)
      : (snapshot?.tools.includes('edit_file') ?? false);
  const failed =
    live.status === 'failed' ||
    (snapshot !== null && snapshot.status === 'failed');
  const source =
    live.runId !== null
      ? `会话 · ${session.title} · 运行 ${live.runId} · 修订 ${String(live.revision ?? '—')} · ${visibleStatus(live) ?? '未运行'}`
      : snapshot !== null
        ? `会话 · ${session.title} · 运行 ${snapshot.identity.runId} · 修订 ${String(snapshot.identity.revision)} · ${SNAPSHOT_STATUS[snapshot.status]}`
        : `会话 · ${session.title} · 本会话尚未启动运行`;
  return (
    <div className="module-content run-outputs">
      <LocalTabs
        items={outputTabs}
        value={session.outputTab}
        label="产物视图"
        className="local-tabs"
        panelId="output-panel"
        onChange={(tab) => {
          dispatch({ type: 'SET_OUTPUT_TAB', id: session.id, tab });
        }}
      />
      <div
        role="tabpanel"
        id="output-panel"
        aria-labelledby={`output-panel-tab-${session.outputTab}`}
        className="run-outputs__tab"
      >
        <p className="metadata run-outputs__source">{source}</p>
        {session.outputTab === 'preview' ? (
          <OutputPreview
            session={session}
            review={review}
            reviewView={reviewView}
            edit={edit}
            hasRun={hasRun}
            writeAuthorized={writeAuthorized}
            failed={failed}
          />
        ) : session.outputTab === 'files' ? (
          <OutputFiles
            session={session}
            review={review}
            reviewView={reviewView}
            edit={edit}
            hasRun={hasRun}
          />
        ) : (
          <OutputVerification
            review={review}
            reviewView={reviewView}
            edit={edit}
            hasRun={hasRun}
          />
        )}
      </div>
    </div>
  );
}

function OutputPreview({
  session,
  review,
  reviewView,
  edit,
  hasRun,
  writeAuthorized,
  failed,
}: {
  session: Session;
  review: ResultReview | null;
  reviewView: ReturnType<typeof useResultReview>;
  edit: ReturnType<typeof recordedEditOf>;
  hasRun: boolean;
  writeAuthorized: boolean;
  failed: boolean;
}): React.JSX.Element {
  if (review !== null) {
    return (
      <>
        <ResultSource
          session={session}
          review={review}
          recordedState={recordedStateText(review.recorded.state)}
        />
        <ResultReviewStatus view={reviewView} />
        <section className="run-outputs__current" aria-label="当前文件内容">
          <h4>当前磁盘内容</h4>
          {review.current.status === 'available' ? (
            review.current.text.length === 0 ? (
              <p className="metadata">当前文件为空。</p>
            ) : (
              <pre className="run-outputs__preview">{review.current.text}</pre>
            )
          ) : (
            <p role="status" className="form-error">
              {currentStatusText(review.current.status)}
              。不显示伪预览，也不判定与运行结果一致。
            </p>
          )}
        </section>
        <RevealResult review={review} />
      </>
    );
  }
  if (edit !== null)
    return (
      <ReviewPending
        reviewView={reviewView}
        editPath={edit.path}
        what="文件结果"
      />
    );
  return (
    <NoResult
      hasRun={hasRun}
      writeAuthorized={writeAuthorized}
      failed={failed}
    />
  );
}

function OutputFiles({
  session,
  review,
  reviewView,
  edit,
  hasRun,
}: {
  session: Session;
  review: ResultReview | null;
  reviewView: ReturnType<typeof useResultReview>;
  edit: ReturnType<typeof recordedEditOf>;
  hasRun: boolean;
}): React.JSX.Element {
  if (review === null)
    return edit !== null ? (
      <ReviewPending
        reviewView={reviewView}
        editPath={edit.path}
        what="文件版本"
      />
    ) : (
      <EmptyFileList hasRun={hasRun} />
    );
  return (
    <section aria-label="文件清单">
      <header className="run-outputs__file-head">
        <h3>{review.path}</h3>
        <span className="run-outputs__badge">
          {recordedStateText(review.recorded.state)}
        </span>
      </header>
      <p className="metadata">
        {`会话 · ${session.title} · 运行 ${review.identity.runId} · 修订 ${String(review.identity.revision)}`}
      </p>
      <dl className="metadata-list">
        <div>
          <dt>类型</dt>
          <dd>UTF-8 文本</dd>
        </div>
        <div>
          <dt>运行前版本</dt>
          <dd>
            {`${String(review.recorded.beforeBytes)} B · SHA-256 ${shortSha(review.recorded.beforeSha256)}`}
          </dd>
        </div>
        <div>
          <dt>
            {review.recorded.state === 'not_applied'
              ? '尝试内容版本'
              : review.recorded.state === 'pending'
                ? '待写入内容版本'
                : '运行后版本'}
          </dt>
          <dd>
            {`${String(review.recorded.afterBytes)} B · SHA-256 ${shortSha(review.recorded.afterSha256)}`}
          </dd>
        </div>
        <div>
          <dt>当前版本</dt>
          <dd>{currentVersionText(review)}</dd>
        </div>
        <div>
          <dt>核对</dt>
          <dd>{verdictText(reviewVerdict(review))}</dd>
        </div>
      </dl>
      <p className="metadata">
        运行前、运行后和当前版本分别标注；运行后版本不代表当前文件仍是该内容。
      </p>
    </section>
  );
}

function OutputVerification({
  review,
  reviewView,
  edit,
  hasRun,
}: {
  review: ResultReview | null;
  reviewView: ReturnType<typeof useResultReview>;
  edit: ReturnType<typeof recordedEditOf>;
  hasRun: boolean;
}): React.JSX.Element {
  if (!hasRun)
    return (
      <div className="module-empty">
        <span className="empty-symbol" aria-hidden="true">
          ≡
        </span>
        <h3>尚未执行验收</h3>
        <p>没有运行结果，也没有测试记录；不预先标记通过。</p>
      </div>
    );
  if (review === null) {
    if (edit === null)
      return (
        <div className="module-empty">
          <span className="empty-symbol" aria-hidden="true">
            ≡
          </span>
          <h3>本次运行没有可验收的文件结果</h3>
          <p>没有执行测试或人工验收；空结果不标记通过。</p>
        </div>
      );
    return (
      <ReviewPending
        reviewView={reviewView}
        editPath={edit.path}
        what="验收核对"
      />
    );
  }
  const verdict = reviewVerdict(review);
  const tone = verdictTone(verdict);
  return (
    <section className="run-outputs__verification" aria-label="验收记录">
      <h3>验收记录</h3>
      <p className="metadata">
        本次运行只记录了写入后的读回核对；没有执行测试、自动验收或人工验收，预览不构成“通过”。
      </p>
      <dl className="metadata-list">
        <div>
          <dt>写入后核对</dt>
          <dd>{recordedStateText(review.recorded.state)}</dd>
        </div>
        <div>
          <dt>当前文件</dt>
          <dd>{verdictText(verdict)}</dd>
        </div>
        <div>
          <dt>独立验收</dt>
          <dd>未运行</dd>
        </div>
      </dl>
      {tone === 'alert' ? (
        <p role="alert" className="form-error">
          运行时的核对只对当时的内容有效；当前文件已变化或不可核对，旧结果不能证明当前文件通过检查。
        </p>
      ) : null}
      <p className="metadata">
        {`核对于 ${formatUtcTime(review.observedAt)} UTC。`}
      </p>
    </section>
  );
}

function ResultSource({
  session,
  review,
  recordedState,
}: {
  session: Session;
  review: ResultReview;
  recordedState: string;
}): React.JSX.Element {
  return (
    <header className="run-outputs__identity">
      <div className="run-outputs__file-head">
        <h3>{review.path}</h3>
        <span className="run-outputs__badge">{recordedState}</span>
      </div>
      <p className="metadata">
        {`会话 · ${session.title} · 运行 ${review.identity.runId} · 修订 ${String(review.identity.revision)}`}
      </p>
      <p className="metadata">
        来源 · 本次运行记录的 UTF-8
        文本文件；预览来自当前磁盘，不是记录内容的回放。
      </p>
      {review.recordedAt ? (
        <p className="metadata">
          {`运行摘要记录于 ${formatUtcTime(review.recordedAt)} UTC。`}
        </p>
      ) : null}
    </header>
  );
}

function ReviewPending({
  reviewView,
  editPath,
  what,
}: {
  reviewView: ReturnType<typeof useResultReview>;
  editPath: string;
  what: string;
}): React.JSX.Element {
  return (
    <div className="run-outputs__pending">
      <h3>{what}</h3>
      <p className="metadata path-text">{editPath}</p>
      {reviewView.state === 'loading' ? (
        <p role="status" className="metadata">
          正在读取当前文件版本…
        </p>
      ) : null}
      {reviewView.state === 'unavailable' || reviewView.state === 'error' ? (
        <p role="alert" className="form-error">
          无法读取当前文件版本；不显示伪预览，也不把运行记录当成当前结果。
        </p>
      ) : null}
      <ResultReviewStatus view={reviewView} />
    </div>
  );
}

function EmptyFileList({ hasRun }: { hasRun: boolean }): React.JSX.Element {
  return (
    <div className="module-empty">
      <span className="empty-symbol" aria-hidden="true">
        ▧
      </span>
      <h3>{hasRun ? '本次运行没有修改文件' : '尚未生成文件'}</h3>
      <p>
        {hasRun
          ? '没有文件结果，也没有可预览的内容；这里不填入演示数据。'
          : '启动一次写入运行后，这里会显示实际记录的文件路径与内容版本。'}
      </p>
    </div>
  );
}

function NoResult({
  hasRun,
  writeAuthorized,
  failed,
}: {
  hasRun: boolean;
  writeAuthorized: boolean;
  failed: boolean;
}): React.JSX.Element {
  if (!hasRun)
    return (
      <div className="module-empty">
        <span className="empty-symbol" aria-hidden="true">
          ▧
        </span>
        <h3>尚未生成</h3>
        <p>
          启动一次运行后，这里会显示本次运行实际写入或生成的文件；空态不填入样本。
        </p>
      </div>
    );
  if (!writeAuthorized)
    return (
      <div className="module-empty">
        <span className="empty-symbol" aria-hidden="true">
          ▧
        </span>
        <h3>本次运行没有生成或修改文件</h3>
        <p>只读运行只返回对话与运行日志；这里不填入演示数据。</p>
      </div>
    );
  if (failed)
    return (
      <div className="module-empty">
        <span className="empty-symbol" aria-hidden="true">
          ▧
        </span>
        <h3>本次运行失败，没有可审阅的文件结果</h3>
        <p>失败不会显示成空成功；没有伪造预览。</p>
      </div>
    );
  return (
    <div className="module-empty">
      <span className="empty-symbol" aria-hidden="true">
        ▧
      </span>
      <h3>本次运行没有修改文件</h3>
      <p>已授权写入，但没有记录到文件改动；这里不补造产物。</p>
    </div>
  );
}

function RevealResult({ review }: { review: ResultReview }): React.JSX.Element {
  const [status, setStatus] = useState<'idle' | 'pending' | 'done' | 'failed'>(
    'idle',
  );
  if (review.current.status !== 'available')
    return (
      <p className="metadata">当前文件不可读取，无法在文件管理器中显示。</p>
    );
  return (
    <div className="run-outputs__reveal">
      <button
        type="button"
        className="quiet-button"
        disabled={status === 'pending'}
        onClick={() => {
          setStatus('pending');
          void runViews.revealResult(review.identity).then(
            (reply) => {
              setStatus(reply.ok ? 'done' : 'failed');
            },
            () => {
              setStatus('failed');
            },
          );
        }}
      >
        在文件夹中显示
      </button>
      {status === 'done' ? (
        <p role="status" className="metadata">
          已请求文件管理器显示该文件；没有打开或执行它。
        </p>
      ) : null}
      {status === 'failed' ? (
        <p role="alert" className="form-error">
          无法在文件管理器中显示：文件记录或当前文件不可用。
        </p>
      ) : null}
    </div>
  );
}
