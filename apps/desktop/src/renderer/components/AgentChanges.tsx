import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { structuredPatch } from 'diff';

import type { Session } from '../../shared/contracts/session-workspace';
import { useResultReview } from '../hooks/use-result-review';
import { isTestFilePath } from '../state/inspector-state';
import { inspectorUiStore } from '../state/inspector-ui-store';
import { runViews } from '../state/run-view-instance';
import { shortSha, writeCodeText } from '../state/result-review';
import { ResultReviewStatus } from './ResultReviewStatus';
import { V22Icon } from './V22Primitives';
import '../styles/agent-changes.css';
import '../styles/result-review.css';

interface NumberedDiffLine {
  type: 'added' | 'removed' | 'context';
  sign: '+' | '-' | ' ';
  oldNum: number | null;
  newNum: number | null;
  text: string;
}

interface SplitDiffRow {
  left?: NumberedDiffLine;
  right?: NumberedDiffLine;
}

function buildNumberedLines(
  oldStart: number,
  newStart: number,
  rawLines: readonly string[],
): NumberedDiffLine[] {
  let oldLine = Math.max(1, oldStart);
  let newLine = Math.max(1, newStart);
  const out: NumberedDiffLine[] = [];
  for (const raw of rawLines) {
    if (raw.startsWith('+')) {
      out.push({
        type: 'added',
        sign: '+',
        oldNum: null,
        newNum: newLine++,
        text: raw.slice(1),
      });
    } else if (raw.startsWith('-')) {
      out.push({
        type: 'removed',
        sign: '-',
        oldNum: oldLine++,
        newNum: null,
        text: raw.slice(1),
      });
    } else if (raw.startsWith('\\')) {
      out.push({
        type: 'context',
        sign: ' ',
        oldNum: null,
        newNum: null,
        text: raw,
      });
    } else {
      out.push({
        type: 'context',
        sign: ' ',
        oldNum: oldLine++,
        newNum: newLine++,
        text: raw.slice(1),
      });
    }
  }
  return out;
}

function toSplitRows(lines: readonly NumberedDiffLine[]): SplitDiffRow[] {
  const out: SplitDiffRow[] = [];
  let pendingRemoved: NumberedDiffLine[] = [];
  const flushRemoved = (): void => {
    for (const removed of pendingRemoved) {
      out.push({ left: removed });
    }
    pendingRemoved = [];
  };
  for (const line of lines) {
    if (line.type === 'removed') {
      pendingRemoved.push(line);
    } else if (line.type === 'added') {
      const paired = pendingRemoved.shift();
      out.push({ left: paired, right: line });
    } else {
      flushRemoved();
      out.push({ left: line, right: line });
    }
  }
  flushRemoved();
  return out;
}

export function AgentChanges({
  session,
}: {
  session: Session;
}): React.JSX.Element {
  const state = useSyncExternalStore(runViews.subscribe, () =>
    runViews.get(session.id),
  );
  const ui = useSyncExternalStore(inspectorUiStore.subscribe, () =>
    inspectorUiStore.get(session.id),
  );
  const [fileOpen, setFileOpen] = useState(true);
  const [copyFeedback, setCopyFeedback] = useState<{
    key: string;
    status: 'copied' | 'failed';
  } | null>(null);
  const copyTimerRef = useRef<number | null>(null);
  const copyRequestIdRef = useRef(0);
  const mountedRef = useRef(true);
  const hideTestsInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  const copyEditPath = (pathText: string): void => {
    const key = `${session.id}:${pathText}`;
    const requestId = copyRequestIdRef.current + 1;
    copyRequestIdRef.current = requestId;
    const scheduleClear = (): void => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
      copyTimerRef.current = window.setTimeout(() => {
        copyTimerRef.current = null;
        setCopyFeedback((current) => (current?.key === key ? null : current));
      }, 1800);
    };
    void Promise.resolve()
      .then(() => navigator.clipboard.writeText(pathText))
      .then(
        () => {
          if (!mountedRef.current || copyRequestIdRef.current !== requestId)
            return;
          setCopyFeedback({ key, status: 'copied' });
          scheduleClear();
        },
        () => {
          if (!mountedRef.current || copyRequestIdRef.current !== requestId)
            return;
          setCopyFeedback({ key, status: 'failed' });
          scheduleClear();
        },
      );
  };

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
    return (
      <div className="module-content agent-changes">
        <div className="module-empty v22-panel-empty">
          <h3>暂无改动</h3>
          <p>运行修改文件后，这里会显示 Diff。</p>
        </div>
      </div>
    );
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
    ? '已写入 · 后续修改未生效'
    : edit.state === 'applied'
      ? '已写入并核对'
      : edit.state === 'not_applied'
        ? '未写入'
        : showsVerifiedContent
          ? '已写入 · 新修改待核对'
          : '等待核对';
  const versionLabel = laterAttempt
    ? '此前已核对'
    : edit.state === 'applied'
      ? '修改后'
      : preservedAttempt
        ? '此前已核对'
        : edit.state === 'not_applied'
          ? '尝试内容'
          : edit.state === 'unverified'
            ? '记录内容（未核对）'
            : '待写入';

  const diffMode = ui.inspector.diffMode;
  const hideTests = ui.inspector.hideTests;
  const isTestFile = isTestFilePath(edit.path);
  const hiddenByFilter = hideTests && isTestFile;
  const totalFileCount = 1;
  const visibleFileCount = hiddenByFilter ? 0 : totalFileCount;
  const visibleAdded = hiddenByFilter ? 0 : added;
  const visibleRemoved = hiddenByFilter ? 0 : removed;
  const currentCopyStatus =
    copyFeedback?.key === `${session.id}:${edit.path}`
      ? copyFeedback.status
      : null;
  const copyButtonAriaLabel =
    currentCopyStatus === 'copied'
      ? '已复制路径'
      : currentCopyStatus === 'failed'
        ? '复制路径失败'
        : '复制路径';
  const copyButtonLabel =
    currentCopyStatus === 'copied'
      ? '已复制'
      : currentCopyStatus === 'failed'
        ? '复制失败'
        : '复制路径';

  return (
    <div className="module-content agent-changes v22-diff-root">
      <div className="v22-diff-sticky">
        <span className="v22-diff-sticky__files">
          {hiddenByFilter
            ? `${String(visibleFileCount)}/${String(totalFileCount)} 个文件`
            : `${String(visibleFileCount)} 个文件`}
        </span>
        <span className="v22-diff-stat">
          <span className="v22-diff-stat__add">+{String(visibleAdded)}</span>
          <span className="v22-diff-stat__del">−{String(visibleRemoved)}</span>
        </span>
        <span className="v22-spacer" />
        <label className="v22-diff-hide-tests">
          <input
            ref={hideTestsInputRef}
            type="checkbox"
            checked={hideTests}
            onChange={(event) => {
              inspectorUiStore.setHideTests(session.id, event.target.checked);
            }}
          />
          <span>隐藏测试</span>
        </label>
        <div className="v22-seg-group" role="radiogroup" aria-label="Diff 视图">
          <button
            type="button"
            role="radio"
            aria-checked={diffMode === 'inline'}
            className={
              'v22-seg-btn' +
              (diffMode === 'inline' ? ' v22-seg-btn--active' : '')
            }
            onClick={() => {
              inspectorUiStore.setDiffMode(session.id, 'inline');
            }}
          >
            <V22Icon name="rows" size={11} />
            <span>行内</span>
          </button>
          <button
            type="button"
            role="radio"
            aria-checked={diffMode === 'split'}
            className={
              'v22-seg-btn' +
              (diffMode === 'split' ? ' v22-seg-btn--active' : '')
            }
            onClick={() => {
              inspectorUiStore.setDiffMode(session.id, 'split');
            }}
          >
            <V22Icon name="split" size={11} />
            <span>并排</span>
          </button>
        </div>
        <button
          type="button"
          className="v22-icon-btn v22-icon-btn--sm"
          aria-label={fileOpen ? '全部折叠' : '全部展开'}
          title={fileOpen ? '全部折叠' : '全部展开'}
          disabled={hiddenByFilter}
          onClick={() => {
            setFileOpen((open) => !open);
          }}
        >
          <V22Icon name={fileOpen ? 'collapse' : 'expand'} size={12} />
        </button>
      </div>

      {hiddenByFilter ? (
        <div className="v22-diff-hidden-note">
          <span>已隐藏 1 个测试文件（{edit.path}）</span>
          <button
            type="button"
            className="v22-diff-reset-btn"
            onClick={() => {
              inspectorUiStore.setHideTests(session.id, false);
              hideTestsInputRef.current?.focus();
            }}
          >
            显示测试文件
          </button>
        </div>
      ) : (
        <div className="v22-diff-file">
          <div className="v22-diff-file__bar">
            <button
              type="button"
              className="v22-diff-file__toggle"
              aria-expanded={fileOpen}
              aria-label={fileOpen ? `折叠 ${edit.path}` : `展开 ${edit.path}`}
              onClick={() => {
                setFileOpen((open) => !open);
              }}
            >
              <V22Icon
                name="chevron"
                size={10}
                className={
                  'v22-chevron' + (fileOpen ? ' v22-chevron--open' : '')
                }
              />
            </button>
            <h3 className="v22-diff-file__heading" title={edit.path}>
              {edit.path}
            </h3>
            {isTestFile ? (
              <span className="v22-diff-test-pill">测试</span>
            ) : null}
            <button
              type="button"
              className="v22-diff-copy-btn"
              aria-label={copyButtonAriaLabel}
              title={copyButtonAriaLabel}
              onClick={() => {
                copyEditPath(edit.path);
              }}
            >
              <V22Icon
                name={currentCopyStatus === 'copied' ? 'check' : 'copy'}
                size={11}
              />
              <span>{copyButtonLabel}</span>
            </button>
            <span className="sr-only" role="status" aria-live="polite">
              {currentCopyStatus === 'copied'
                ? '已复制路径'
                : currentCopyStatus === 'failed'
                  ? '复制路径失败'
                  : ''}
            </span>
            <span className="v22-spacer" />
            <span className="v22-diff-stat">
              <span className="v22-diff-stat__add">+{String(added)}</span>
              <span className="v22-diff-stat__del">−{String(removed)}</span>
            </span>
          </div>

          {fileOpen ? (
            <div className="v22-diff-file__body">
              <header className="agent-changes__file">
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
                    ? '内容校验待更新'
                    : `SHA-256 · 运行前 ${shortSha(recorded.beforeSha256)} · ${versionLabel} ${shortSha(recorded.afterSha256)}`}
                </p>
                {fromSnapshot ? <p className="metadata">上次运行记录</p> : null}
              </header>

              <ResultReviewStatus view={reviewView} />

              {patch === undefined ? (
                <div className="v22-diff-fallback">
                  <h4>修改前</h4>
                  <pre className="change-review__lines">{edit.before}</pre>
                  <h4>
                    {showsVerifiedContent ? '已核对内容' : '尝试写入内容'}
                  </h4>
                  <pre className="change-review__lines">{edit.after}</pre>
                </div>
              ) : patch.hunks.length === 0 ? (
                <p className="metadata">内容无变化。</p>
              ) : (
                <section className="change-review__lines" aria-label="文本改动">
                  <p className="metadata change-review__summary">
                    {`新增 ${String(added)} 行 · 删除 ${String(removed)} 行`}
                  </p>
                  {patch.hunks.map((hunk) => {
                    const numbered = buildNumberedLines(
                      hunk.oldStart,
                      hunk.newStart,
                      hunk.lines,
                    );
                    return (
                      <section
                        key={`${String(hunk.oldStart)}-${String(hunk.newStart)}`}
                      >
                        <h4 className="change-review__range">
                          原文件第 {Math.max(1, hunk.oldStart)} 行起
                        </h4>
                        {diffMode === 'split' ? (
                          <div className="v22-diff-split">
                            {toSplitRows(numbered).map((row, rowIndex) => (
                              <div
                                key={rowIndex}
                                className="v22-diff-split-row"
                              >
                                {([row.left, row.right] as const).map(
                                  (cell, colIndex) => (
                                    <div
                                      key={colIndex}
                                      className={
                                        'v22-diff-split-cell' +
                                        (colIndex === 1
                                          ? ' v22-diff-split-cell--right'
                                          : '') +
                                        (cell
                                          ? ` change-review__line--${cell.type}`
                                          : '')
                                      }
                                    >
                                      <span
                                        className="v22-diff-num"
                                        aria-hidden="true"
                                      >
                                        {cell
                                          ? colIndex === 0
                                            ? (cell.oldNum ?? '')
                                            : (cell.newNum ?? '')
                                          : ''}
                                      </span>
                                      <span className="v22-diff-sign">
                                        {cell ? `${cell.sign} ` : ''}
                                      </span>
                                      <span className="v22-diff-code">
                                        {cell?.text ?? ''}
                                      </span>
                                    </div>
                                  ),
                                )}
                              </div>
                            ))}
                          </div>
                        ) : (
                          numbered.map((row, rowIndex) => (
                            <div
                              key={rowIndex}
                              className={`change-review__line change-review__line--${row.type}`}
                            >
                              <span className="v22-diff-num" aria-hidden="true">
                                {row.oldNum ?? ''}
                              </span>
                              <span className="v22-diff-num" aria-hidden="true">
                                {row.newNum ?? ''}
                              </span>
                              <span className="v22-diff-sign">{row.sign} </span>
                              <span className="v22-diff-code">{row.text}</span>
                            </div>
                          ))
                        )}
                      </section>
                    );
                  })}
                </section>
              )}
            </div>
          ) : null}
        </div>
      )}
    </div>
  );
}
