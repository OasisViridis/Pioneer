import type { ResultReviewView } from '../hooks/use-result-review';
import { formatUtcTime } from '../state/run-panels';
import {
  reviewVerdict,
  verdictText,
  verdictTone,
} from '../state/result-review';

const codeText: Record<string, string> = {
  RESULT_NOT_FOUND:
    '找不到本次运行的文件记录（可能是只读运行，或记录已不可用）。',
  PROJECT_UNAVAILABLE: '项目不可用，无法读取当前文件。',
  INVALID_REQUEST: '请求无效，无法核对当前文件。',
  UNTRUSTED_SENDER: '来源不受信任，无法核对当前文件。',
  BINDING_MISMATCH: '窗口绑定已变化，请重新打开面板。',
};

/**
 * One honest sentence about whether the recorded result still matches the
 * current target. The historical run fact stays in the panel; this line never
 * upgrades a changed, missing or unreadable target into a success.
 */
export function ResultReviewStatus({
  view,
}: {
  view: ResultReviewView;
}): React.JSX.Element {
  if (view.review !== null) {
    const verdict = reviewVerdict(view.review);
    const tone = verdictTone(verdict);
    return (
      <div className={`result-review-status result-review-status--${tone}`}>
        <p role={tone === 'alert' ? 'alert' : 'status'}>
          {verdictText(verdict)}
        </p>
        <p className="metadata">
          {`当前文件核对于 ${formatUtcTime(view.review.observedAt)} UTC`}
          {view.refreshing ? ' · 正在重新核对…' : ''}
        </p>
        <button
          type="button"
          className="quiet-button"
          disabled={view.refreshing}
          onClick={view.refresh}
        >
          重新核对
        </button>
      </div>
    );
  }
  const copy =
    view.state === 'loading'
      ? '正在核对当前文件…'
      : view.state === 'unavailable'
        ? (codeText[view.code ?? ''] ??
          '无法核对当前文件；记录只描述本次运行时的内容。')
        : view.state === 'error'
          ? '核对当前文件失败：主进程没有返回可用数据。'
          : '还没有可核对的运行结果。';
  return (
    <div className="result-review-status result-review-status--warn">
      <p role="status">{copy}</p>
      {view.state === 'idle' ? null : (
        <button
          type="button"
          className="quiet-button"
          disabled={view.state === 'loading'}
          onClick={view.refresh}
        >
          重新核对
        </button>
      )}
    </div>
  );
}
