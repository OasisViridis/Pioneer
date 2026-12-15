import type { ResultReviewView } from '../hooks/use-result-review';
import { formatUtcTime } from '../state/run-panels';
import {
  reviewVerdict,
  verdictText,
  verdictTone,
} from '../state/result-review';

const codeText: Record<string, string> = {
  RESULT_NOT_FOUND: '未找到本次运行的文件记录。',
  PROJECT_UNAVAILABLE: '项目不可用，无法读取文件。',
  INVALID_REQUEST: '请求无效。',
  UNTRUSTED_SENDER: '来源未受信任。',
  BINDING_MISMATCH: '会话绑定已变化，请重新打开面板。',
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
          {`核对时间：${formatUtcTime(view.review.observedAt)} UTC`}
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
      ? '正在核对文件…'
      : view.state === 'unavailable'
        ? (codeText[view.code ?? ''] ?? '无法核对当前文件。')
        : view.state === 'error'
          ? '核对失败，请重试。'
          : '暂无可核对的结果。';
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
