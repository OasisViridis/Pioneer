import {
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';

import type { Session } from '../../shared/contracts/workspace';
import { isTestFilePath } from '../state/inspector-state';
import { inspectorUiStore } from '../state/inspector-ui-store';
import { pioneerStore } from '../state/pioneer-store';
import { V22Icon } from './V22Primitives';
import '../styles/agent-changes.css';

interface NumberedDiffLine {
  type: 'added' | 'removed' | 'context';
  sign: '+' | '-' | ' ';
  oldNum: number | null;
  newNum: number | null;
  text: string;
}

interface ParsedDiffHunk {
  oldStart: number;
  newStart: number;
  lines: NumberedDiffLine[];
}

interface ParsedDiffFile {
  path: string;
  added: number;
  removed: number;
  hunks: ParsedDiffHunk[];
}

interface SplitDiffRow {
  left?: NumberedDiffLine;
  right?: NumberedDiffLine;
}

function parseUnifiedDiff(diffText: string): ParsedDiffFile[] {
  if (!diffText.trim()) return [];
  const files: ParsedDiffFile[] = [];
  const rawLines = diffText.split(/\r?\n/);
  let currentFile: ParsedDiffFile | null = null;
  let currentHunk: ParsedDiffHunk | null = null;
  let oldLine = 1;
  let newLine = 1;

  for (const line of rawLines) {
    if (line.startsWith('diff --git ')) {
      const match = /^diff --git a\/(.+?) b\/(.+)$/.exec(line);
      const filePath = match?.[2] ?? match?.[1] ?? 'unknown';
      currentFile = { path: filePath, added: 0, removed: 0, hunks: [] };
      files.push(currentFile);
      currentHunk = null;
      continue;
    }
    if (line.startsWith('+++ b/') && currentFile !== null) {
      currentFile.path = line.slice(6);
      continue;
    }
    if (
      line.startsWith('--- ') ||
      line.startsWith('+++ ') ||
      line.startsWith('index ') ||
      line.startsWith('new file mode') ||
      line.startsWith('deleted file mode') ||
      line.startsWith('rename ')
    ) {
      continue;
    }
    if (line.startsWith('@@ ')) {
      if (currentFile === null) {
        currentFile = { path: 'workspace', added: 0, removed: 0, hunks: [] };
        files.push(currentFile);
      }
      const match = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(line);
      oldLine = match ? Number(match[1]) : 1;
      newLine = match ? Number(match[2]) : 1;
      currentHunk = { oldStart: oldLine, newStart: newLine, lines: [] };
      currentFile.hunks.push(currentHunk);
      continue;
    }
    if (currentFile === null || currentHunk === null) continue;
    if (line.startsWith('+')) {
      currentFile.added += 1;
      currentHunk.lines.push({
        type: 'added',
        sign: '+',
        oldNum: null,
        newNum: newLine++,
        text: line.slice(1),
      });
    } else if (line.startsWith('-')) {
      currentFile.removed += 1;
      currentHunk.lines.push({
        type: 'removed',
        sign: '-',
        oldNum: oldLine++,
        newNum: null,
        text: line.slice(1),
      });
    } else if (line.startsWith('\\')) {
      currentHunk.lines.push({
        type: 'context',
        sign: ' ',
        oldNum: null,
        newNum: null,
        text: line,
      });
    } else if (line.length > 0) {
      currentHunk.lines.push({
        type: 'context',
        sign: ' ',
        oldNum: oldLine++,
        newNum: newLine++,
        text: line.startsWith(' ') ? line.slice(1) : line,
      });
    }
  }
  return files;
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
  const detail = useSyncExternalStore(pioneerStore.subscribe, () =>
    pioneerStore.getThreadDetail(session.id),
  );
  const ui = useSyncExternalStore(inspectorUiStore.subscribe, () =>
    inspectorUiStore.get(session.id),
  );
  const [collapsedPaths, setCollapsedPaths] = useState<string[]>([]);
  const [copyFeedback, setCopyFeedback] = useState<{
    key: string;
    status: 'copied' | 'failed';
  } | null>(null);
  const copyTimerRef = useRef<number | null>(null);
  const hideTestsInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  const parsedFiles = useMemo(
    () => parseUnifiedDiff(detail.diffText),
    [detail.diffText],
  );

  const copyPath = (pathText: string): void => {
    const key = `${session.id}:${pathText}`;
    void navigator.clipboard.writeText(pathText).then(
      () => {
        setCopyFeedback({ key, status: 'copied' });
        if (copyTimerRef.current !== null)
          window.clearTimeout(copyTimerRef.current);
        copyTimerRef.current = window.setTimeout(() => {
          setCopyFeedback((current) => (current?.key === key ? null : current));
        }, 1800);
      },
      () => {
        setCopyFeedback({ key, status: 'failed' });
      },
    );
  };

  if (parsedFiles.length === 0) {
    return (
      <div className="module-content agent-changes">
        <div className="module-empty v22-panel-empty">
          <h3>{detail.diffLoading ? '正在读取改动…' : '暂无改动'}</h3>
          <p>
            {detail.vcsStatus?.isRepo
              ? `当前分支 ${detail.vcsStatus.branch ?? 'HEAD'} 尚无线程检查点改动。`
              : '运行修改 Git 仓库中的文件后，这里会显示多文件 Diff。'}
          </p>
          <button
            type="button"
            className="quiet-button"
            disabled={detail.diffLoading}
            onClick={() => {
              void pioneerStore.refreshThreadVcsAndDiff(session.id);
            }}
          >
            刷新改动
          </button>
        </div>
      </div>
    );
  }

  const diffMode = ui.inspector.diffMode;
  const hideTests = ui.inspector.hideTests;
  const visibleFiles = hideTests
    ? parsedFiles.filter((file) => !isTestFilePath(file.path))
    : parsedFiles;
  const visibleAdded = visibleFiles.reduce((sum, f) => sum + f.added, 0);
  const visibleRemoved = visibleFiles.reduce((sum, f) => sum + f.removed, 0);
  const allCollapsed =
    visibleFiles.length > 0 &&
    visibleFiles.every((file) => collapsedPaths.includes(file.path));

  const toggleAll = (): void => {
    if (allCollapsed) {
      setCollapsedPaths([]);
    } else {
      setCollapsedPaths(visibleFiles.map((file) => file.path));
    }
  };

  const toggleFile = (filePath: string): void => {
    setCollapsedPaths((prev) =>
      prev.includes(filePath)
        ? prev.filter((item) => item !== filePath)
        : [...prev, filePath],
    );
  };

  return (
    <div className="module-content agent-changes v22-diff-root">
      <div className="v22-diff-sticky">
        <span className="v22-diff-sticky__files">
          {hideTests && visibleFiles.length !== parsedFiles.length
            ? `${String(visibleFiles.length)}/${String(parsedFiles.length)} 个文件`
            : `${String(visibleFiles.length)} 个文件`}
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
          aria-label={allCollapsed ? '全部展开' : '全部折叠'}
          title={allCollapsed ? '全部展开' : '全部折叠'}
          disabled={visibleFiles.length === 0}
          onClick={toggleAll}
        >
          <V22Icon name={allCollapsed ? 'expand' : 'collapse'} size={12} />
        </button>
      </div>

      {visibleFiles.length === 0 ? (
        <div className="v22-diff-hidden-note">
          <span>已隐藏 {parsedFiles.length} 个测试文件</span>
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
        visibleFiles.map((file) => {
          const isOpen = !collapsedPaths.includes(file.path);
          const isTestFile = isTestFilePath(file.path);
          const copyState =
            copyFeedback?.key === `${session.id}:${file.path}`
              ? copyFeedback.status
              : null;
          return (
            <div key={file.path} className="v22-diff-file">
              <div className="v22-diff-file__bar">
                <button
                  type="button"
                  className="v22-diff-file__toggle"
                  aria-expanded={isOpen}
                  aria-label={
                    isOpen ? `折叠 ${file.path}` : `展开 ${file.path}`
                  }
                  onClick={() => {
                    toggleFile(file.path);
                  }}
                >
                  <V22Icon
                    name="chevron"
                    size={10}
                    className={
                      'v22-chevron' + (isOpen ? ' v22-chevron--open' : '')
                    }
                  />
                </button>
                <h3 className="v22-diff-file__heading" title={file.path}>
                  {file.path}
                </h3>
                {isTestFile ? (
                  <span className="v22-diff-test-pill">测试</span>
                ) : null}
                <button
                  type="button"
                  className="v22-diff-copy-btn"
                  aria-label={
                    copyState === 'copied' ? '已复制路径' : '复制路径'
                  }
                  onClick={() => {
                    copyPath(file.path);
                  }}
                >
                  <V22Icon
                    name={copyState === 'copied' ? 'check' : 'copy'}
                    size={11}
                  />
                  <span>{copyState === 'copied' ? '已复制' : '复制路径'}</span>
                </button>
                <span className="v22-spacer" />
                <span className="v22-diff-stat">
                  <span className="v22-diff-stat__add">
                    +{String(file.added)}
                  </span>
                  <span className="v22-diff-stat__del">
                    −{String(file.removed)}
                  </span>
                </span>
              </div>

              {isOpen ? (
                <div className="v22-diff-file__body">
                  <section
                    className="change-review__lines"
                    aria-label={`${file.path} 改动`}
                  >
                    {file.hunks.map((hunk) => (
                      <section
                        key={`${String(hunk.oldStart)}-${String(hunk.newStart)}`}
                      >
                        <h4 className="change-review__range">
                          原文件第 {Math.max(1, hunk.oldStart)} 行起
                        </h4>
                        {diffMode === 'split' ? (
                          <div className="v22-diff-split">
                            {toSplitRows(hunk.lines).map((row, rowIndex) => (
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
                          hunk.lines.map((row, rowIndex) => (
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
                    ))}
                  </section>
                </div>
              ) : null}
            </div>
          );
        })
      )}
    </div>
  );
}
