import { useState, useSyncExternalStore, type Dispatch } from 'react';

import type { ResultReview } from '../../shared/contracts/result-review';
import type {
  OutputTab,
  Session,
} from '../../shared/contracts/session-workspace';
import { useResultReview } from '../hooks/use-result-review';
import { visibleStatus, type RunViewState } from '../state/run-view';
import {
  currentStatusText,
  currentVersionText,
  recordedEditOf,
  recordedResultText,
  recordedVersionLabel,
  resultReviewKey,
  reviewVerdict,
  shortSha,
  verdictText,
  verdictTone,
  writeCodeText,
} from '../state/result-review';
import type { SessionWorkspaceAction } from '../state/session-workspace-reducer';
import { runViews } from '../state/run-view-instance';
import {
  formatRunIdentity,
  formatUtcTime,
  runSummaryMissing,
  snapshotOutOfDate,
} from '../state/run-panels';
import { LocalTabs } from './LocalTabs';
import { ResultReviewStatus } from './ResultReviewStatus';
import '../styles/result-review.css';

const outputTabs: { id: OutputTab; label: string }[] = [
  { id: 'preview', label: '文件预览' },
  { id: 'files', label: '文件清单' },
  { id: 'verification', label: '验收记录' },
];

const SNAPSHOT_STATUS = {
  completed: '已完成',
  failed: '失败',
  stopped: '已停止',
} as const;

type OutputRunState =
  | 'idle'
  | 'summary-missing'
  | 'summary-stale'
  | 'active'
  | 'loading'
  | 'unavailable'
  | 'terminal';

function runStateOf(session: Session, live: RunViewState): OutputRunState {
  if (live.runId !== null) {
    if (live.contextState === 'loading') return 'loading';
    if (live.contextState === 'unavailable') return 'unavailable';
    if (
      live.phase === 'active' ||
      live.phase === 'stopping' ||
      live.status === 'starting' ||
      live.status === 'running' ||
      live.status === 'stopping'
    )
      return 'active';
    return 'terminal';
  }
  if (runSummaryMissing(session)) return 'summary-missing';
  if (snapshotOutOfDate(session)) return 'summary-stale';
  return snapshotFor(session) === null ? 'idle' : 'terminal';
}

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
  const runState = runStateOf(session, live);
  const writeAuthorized =
    live.runId !== null
      ? (live.authorization?.tools.includes('edit_file') ?? false)
      : (snapshot?.tools.includes('edit_file') ?? false);
  const failed =
    live.status === 'failed' ||
    (snapshot !== null && snapshot.status === 'failed');
  const source =
    live.runId !== null
      ? `会话 · ${session.title} · ${formatRunIdentity(live.runId, live.revision, visibleStatus(live))}`
      : runState === 'summary-missing'
        ? `会话 · ${session.title} · 上次运行无摘要`
        : runState === 'summary-stale'
          ? `会话 · ${session.title} · 当前显示较早运行摘要`
          : snapshot !== null
            ? `会话 · ${session.title} · ${formatRunIdentity(snapshot.identity.runId, snapshot.identity.revision, SNAPSHOT_STATUS[snapshot.status])}`
            : `会话 · ${session.title} · 尚未运行`;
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
            runState={runState}
            writeAuthorized={writeAuthorized}
            failed={failed}
          />
        ) : session.outputTab === 'files' ? (
          <OutputFiles
            session={session}
            review={review}
            reviewView={reviewView}
            edit={edit}
            runState={runState}
            failed={failed}
          />
        ) : (
          <OutputVerification
            review={review}
            reviewView={reviewView}
            edit={edit}
            runState={runState}
            failed={failed}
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
  runState,
  writeAuthorized,
  failed,
}: {
  session: Session;
  review: ResultReview | null;
  reviewView: ReturnType<typeof useResultReview>;
  edit: ReturnType<typeof recordedEditOf>;
  runState: OutputRunState;
  writeAuthorized: boolean;
  failed: boolean;
}): React.JSX.Element {
  if (review !== null) {
    return (
      <>
        <ResultSource
          session={session}
          review={review}
          recordedState={recordedResultText(review.recorded)}
        />
        <ResultReviewStatus view={reviewView} />
        <section className="run-outputs__current" aria-label="当前文件内容">
          <h4>文件内容</h4>
          {review.current.status === 'available' ? (
            review.current.text.length === 0 ? (
              <p className="metadata">文件为空</p>
            ) : (
              <pre className="run-outputs__preview">{review.current.text}</pre>
            )
          ) : (
            <p role="status" className="form-error">
              {currentStatusText(review.current.status)}，无法预览。
            </p>
          )}
        </section>
        <RevealResult
          key={resultReviewKey(review.identity, review.path)}
          review={review}
        />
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
      runState={runState}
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
  runState,
  failed,
}: {
  session: Session;
  review: ResultReview | null;
  reviewView: ReturnType<typeof useResultReview>;
  edit: ReturnType<typeof recordedEditOf>;
  runState: OutputRunState;
  failed: boolean;
}): React.JSX.Element {
  if (review === null)
    return edit !== null ? (
      <ReviewPending
        reviewView={reviewView}
        editPath={edit.path}
        what="文件版本"
      />
    ) : (
      <EmptyFileList runState={runState} failed={failed} />
    );
  return (
    <section aria-label="文件清单">
      <header className="run-outputs__file-head">
        <h3 title={review.path}>{review.path}</h3>
        <span className="run-outputs__badge">
          {recordedResultText(review.recorded)}
        </span>
      </header>
      <p className="metadata">
        {`会话 · ${session.title} · ${formatRunIdentity(review.identity.runId, review.identity.revision)}`}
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
          <dt>{recordedVersionLabel(review.recorded)}</dt>
          <dd>
            {`${String(review.recorded.afterBytes)} B · SHA-256 ${shortSha(review.recorded.afterSha256)}`}
          </dd>
        </div>
        {review.recorded.code === null ? null : (
          <div>
            <dt>记录代码</dt>
            <dd>{`${writeCodeText(review.recorded.code)}（${review.recorded.code}）`}</dd>
          </div>
        )}
        <div>
          <dt>当前版本</dt>
          <dd>{currentVersionText(review)}</dd>
        </div>
        <div>
          <dt>核对</dt>
          <dd>{verdictText(reviewVerdict(review))}</dd>
        </div>
      </dl>
    </section>
  );
}

const VERIFICATION_PRE_REVIEW_EMPTY: Partial<
  Record<OutputRunState, EmptyCopy>
> = {
  idle: ['尚未验收', '运行修改文件后，这里会记录文件核对结果。'],
  'summary-missing': ['上次运行无摘要', '没有可核对的文件记录。'],
  'summary-stale': ['当前为较早运行摘要', '无法用于验收当前结果。'],
};

const VERIFICATION_PENDING_EMPTY: Partial<Record<OutputRunState, EmptyCopy>> = {
  active: ['运行进行中', '完成后将记录核对结果。'],
  loading: ['正在读取结果…', '请稍候。'],
  unavailable: ['结果不可用', '无法读取本次运行的文件记录。'],
};

function OutputVerification({
  review,
  reviewView,
  edit,
  runState,
  failed,
}: {
  review: ResultReview | null;
  reviewView: ReturnType<typeof useResultReview>;
  edit: ReturnType<typeof recordedEditOf>;
  runState: OutputRunState;
  failed: boolean;
}): React.JSX.Element {
  const preReview = VERIFICATION_PRE_REVIEW_EMPTY[runState];
  if (preReview !== undefined) {
    return <OutputEmpty title={preReview[0]} copy={preReview[1]} />;
  }
  if (review === null) {
    const pending = VERIFICATION_PENDING_EMPTY[runState];
    if (pending !== undefined) {
      return <OutputEmpty title={pending[0]} copy={pending[1]} />;
    }
    if (edit === null) {
      if (failed)
        return <OutputEmpty title="运行失败" copy="未生成可验收的文件结果。" />;
      return (
        <OutputEmpty
          title="无文件改动"
          copy="未修改文件，也未执行测试或验收。"
        />
      );
    }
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
      <p className="metadata">仅校验文件内容，未跑测试或验收。</p>
      {runState === 'active' ? (
        <p className="metadata">运行进行中，核对结果可能更新。</p>
      ) : null}
      {runState === 'unavailable' ? (
        <p className="metadata">运行上下文不可用，以下基于文件记录。</p>
      ) : null}
      <dl className="metadata-list">
        <div>
          <dt>写入后核对</dt>
          <dd>{recordedResultText(review.recorded)}</dd>
        </div>
        {review.recorded.code === null ? null : (
          <div>
            <dt>记录代码</dt>
            <dd>{`${writeCodeText(review.recorded.code)}（${review.recorded.code}）`}</dd>
          </div>
        )}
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
          文件已在外部修改或不可读，旧核对结果已失效。
        </p>
      ) : null}
      <p className="metadata">
        {`核对时间：${formatUtcTime(review.observedAt)} UTC`}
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
        <h3 title={review.path}>{review.path}</h3>
        <span className="run-outputs__badge">{recordedState}</span>
      </div>
      <p className="metadata">
        {`会话 · ${session.title} · ${formatRunIdentity(review.identity.runId, review.identity.revision)}`}
      </p>
      <p className="metadata">预览读取自当前磁盘文件。</p>
      {review.recordedAt ? (
        <p className="metadata">
          {`记录于 ${formatUtcTime(review.recordedAt)} UTC`}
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
      <p className="metadata path-text" title={editPath}>
        {editPath}
      </p>
      {reviewView.state === 'loading' ? (
        <p role="status" className="metadata">
          正在读取当前文件…
        </p>
      ) : null}
      {reviewView.state === 'unavailable' || reviewView.state === 'error' ? (
        <p role="alert" className="form-error">
          无法读取当前文件，暂不可预览。
        </p>
      ) : null}
      <ResultReviewStatus view={reviewView} />
    </div>
  );
}

type EmptyCopy = readonly [title: string, copy: string];

function emptyStateForRunState(
  runState: OutputRunState,
  overrides?: Partial<Record<Exclude<OutputRunState, 'terminal'>, EmptyCopy>>,
): React.JSX.Element | null {
  if (runState === 'terminal') return null;
  const defaults: Record<Exclude<OutputRunState, 'terminal'>, EmptyCopy> = {
    idle: ['暂无结果', '运行修改文件后，这里会显示结果。'],
    'summary-missing': ['上次运行无摘要', '缺少文件记录。'],
    'summary-stale': ['当前为较早运行摘要', '不代表最新运行的文件状态。'],
    active: ['运行进行中', '尚无文件改动记录。'],
    loading: ['正在加载结果…', '请稍候。'],
    unavailable: ['结果不可用', '无法获取本次运行的文件记录。'],
  };
  const [title, copy] = overrides?.[runState] ?? defaults[runState];
  return <OutputEmpty title={title} copy={copy} />;
}

function EmptyFileList({
  runState,
  failed,
}: {
  runState: OutputRunState;
  failed: boolean;
}): React.JSX.Element {
  const empty = emptyStateForRunState(runState, {
    idle: ['暂无文件', '运行修改文件后，这里会列出改动的文件与版本信息。'],
    loading: ['正在加载记录…', '请稍候。'],
    unavailable: ['记录不可用', '无法获取本次运行的文件记录。'],
  });
  if (empty !== null) return empty;
  if (failed)
    return <OutputEmpty title="运行失败" copy="未产生可审阅的文件改动。" />;
  return <OutputEmpty title="未修改文件" copy="本次运行未修改工作区文件。" />;
}

function NoResult({
  runState,
  writeAuthorized,
  failed,
}: {
  runState: OutputRunState;
  writeAuthorized: boolean;
  failed: boolean;
}): React.JSX.Element {
  const empty = emptyStateForRunState(runState, {
    idle: ['暂无预览', '运行修改文件后，这里会显示文件预览。'],
  });
  if (empty !== null) return empty;
  if (failed)
    return <OutputEmpty title="运行失败" copy="未产生可审阅的文件改动。" />;
  if (!writeAuthorized)
    return (
      <OutputEmpty title="未修改文件" copy="只读运行不会修改工作区文件。" />
    );
  return <OutputEmpty title="未修改文件" copy="本次运行未修改工作区文件。" />;
}

function OutputEmpty({
  title,
  copy,
}: {
  title: string;
  copy: string;
}): React.JSX.Element {
  return (
    <div className="module-empty v22-panel-empty">
      <h3>{title}</h3>
      <p>{copy}</p>
    </div>
  );
}

function RevealResult({ review }: { review: ResultReview }): React.JSX.Element {
  const [status, setStatus] = useState<'idle' | 'pending' | 'done' | 'failed'>(
    'idle',
  );
  if (review.current.status !== 'available')
    return <p className="metadata">文件不可读，无法在文件夹中定位。</p>;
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
          已在文件管理器中定位。
        </p>
      ) : null}
      {status === 'failed' ? (
        <p role="alert" className="form-error">
          无法在文件管理器中定位该文件。
        </p>
      ) : null}
    </div>
  );
}
