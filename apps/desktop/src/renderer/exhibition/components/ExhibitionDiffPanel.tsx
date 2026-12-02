import type { Dispatch } from 'react';

import type { DemoAction } from '../engine/reducer';
import type { DemoDiffFile, DemoSession } from '../engine/types';

export interface ExhibitionDiffPanelProps {
  session: DemoSession;
  dispatch: Dispatch<DemoAction>;
}

function baseName(path: string): string {
  const parts = path.split('/');
  return parts[parts.length - 1] ?? path;
}

function findActiveFile(session: DemoSession): DemoDiffFile | null {
  const matched = session.diffFiles.find(
    (file) => file.path === session.activeDiffPath,
  );
  if (matched) return matched;
  return session.diffFiles[0] ?? null;
}

export function ExhibitionDiffPanel({
  session,
  dispatch,
}: ExhibitionDiffPanelProps): React.JSX.Element {
  const activeFile = findActiveFile(session);

  if (!activeFile) {
    return (
      <div className="exb-module-empty">
        <strong>暂无改动</strong>
        <p>离线演示尚未产生文件变更，或该工作区采用只读策略。</p>
      </div>
    );
  }

  return (
    <div className="exb-diff">
      <div className="exb-diff__tabs" role="tablist" aria-label="改动文件">
        {session.diffFiles.map((file) => (
          <button
            key={file.path}
            type="button"
            role="tab"
            aria-selected={file.path === activeFile.path}
            className={
              file.path === activeFile.path
                ? 'exb-diff__tab is-active'
                : 'exb-diff__tab'
            }
            title={file.path}
            onClick={() => {
              dispatch({ type: 'SET_ACTIVE_DIFF_FILE', path: file.path });
            }}
          >
            <span className="exb-diff__tab-name">{baseName(file.path)}</span>
            <span className="exb-diff__tab-stat">
              <span className="exb-diff__add">+{String(file.additions)}</span>
              <span className="exb-diff__del">-{String(file.deletions)}</span>
            </span>
          </button>
        ))}
      </div>
      <div className="exb-diff__reason">
        <span className="exb-diff__reason-label">改动原因</span>
        <p>{activeFile.reason}</p>
      </div>
      <div className="exb-diff__code" role="table" aria-label="代码差异">
        {activeFile.hunks.map((line, index) => (
          <div
            className={`exb-diff__line exb-diff__line--${line.type}`}
            role="row"
            key={`${activeFile.path}-${String(index)}`}
          >
            <span className="exb-diff__ln" role="cell">
              {line.oldLine !== undefined ? String(line.oldLine) : ''}
            </span>
            <span className="exb-diff__ln" role="cell">
              {line.newLine !== undefined ? String(line.newLine) : ''}
            </span>
            <span className="exb-diff__sign" aria-hidden="true">
              {line.type === 'add' ? '+' : line.type === 'del' ? '-' : ' '}
            </span>
            <code className="exb-diff__text" role="cell">
              {line.text}
            </code>
          </div>
        ))}
      </div>
      <p className="exb-diff__footer">
        以上改动在离线沙箱中演示应用，不写入真实工作区；完成验收后才会生成交付记录。
      </p>
    </div>
  );
}
