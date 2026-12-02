import {
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type Dispatch,
} from 'react';
import type {
  Session,
  SessionId,
} from '../../shared/contracts/session-workspace';
import type { SessionWorkspaceAction } from '../state/session-workspace-reducer';
import { workspaceIdentity } from './workspace-identity';
import { HazelCompanion } from './HazelCompanion';
import { RunPanel } from './RunPanel';
import { runViews } from '../state/run-view-instance';
export function Conversation({
  session,
  dispatch,
  workspaceReadOnly,
  onBranch,
  allowDecoration,
}: {
  session: Session;
  dispatch: Dispatch<SessionWorkspaceAction>;
  workspaceReadOnly: boolean;
  onBranch: (sourceId: SessionId, messageIndex: number) => boolean;
  allowDecoration: boolean;
}): React.JSX.Element {
  const transcript = useRef<HTMLDivElement>(null);
  const [branchError, setBranchError] = useState(false);
  const [sendShortcut, setSendShortcut] = useState<'ctrl-enter' | 'enter'>(
    'ctrl-enter',
  );
  useEffect(() => {
    let current = true;
    void window.pioneer.settings
      .loadSettings()
      .then((snapshot) => {
        if (current) setSendShortcut(snapshot.preferences.sendShortcut);
      })
      .catch(() => undefined);
    return () => {
      current = false;
    };
  }, []);
  const run = useSyncExternalStore(runViews.subscribe, () =>
    runViews.get(session.id),
  );
  const showDecoration = allowDecoration && run.phase === 'idle';
  useEffect(() => {
    if (transcript.current)
      transcript.current.scrollTop = transcript.current.scrollHeight;
  }, [session.messages.length]);
  const save = (): void => {
    dispatch({ type: 'SAVE_MESSAGE', id: session.id });
  };
  const limited = session.messages.length >= 100;

  return (
    <section className="conversation" aria-label="Agent 对话">
      <div className="conversation__scroll" ref={transcript}>
        <div className="conversation__column">
          <div className="conversation-tools">
            <button
              type="button"
              className="quiet-button"
              onClick={() => {
                dispatch({
                  type: 'TOGGLE_PANEL',
                  id: session.id,
                  panel: 'context',
                });
              }}
            >
              上下文
            </button>
            <details className="run-log">
              <summary>运行控制</summary>
              <div>
                <h3>运行控制</h3>
                <RunPanel
                  session={session}
                  project={session.project}
                  workspaceReadOnly={workspaceReadOnly}
                  onRunTerminal={(record) => {
                    dispatch({ type: 'RECORD_RUN', id: session.id, record });
                  }}
                  onRunSnapshot={(snapshot) => {
                    dispatch({
                      type: 'RECORD_RUN_SNAPSHOT',
                      id: session.id,
                      snapshot,
                    });
                  }}
                  onRunStarted={(revision) => {
                    dispatch({
                      type: 'BUMP_RUN_REVISION',
                      id: session.id,
                      revision,
                    });
                  }}
                  onOpenChanges={() => {
                    dispatch({
                      type: 'SHOW_PANEL',
                      id: session.id,
                      panel: 'diff',
                    });
                  }}
                  onOpenOutputs={() => {
                    dispatch({
                      type: 'SHOW_PANEL',
                      id: session.id,
                      panel: 'outputs',
                    });
                  }}
                  onOpenLog={() => {
                    dispatch({
                      type: 'SHOW_PANEL',
                      id: session.id,
                      panel: 'runlog',
                    });
                  }}
                />
              </div>
            </details>
          </div>
          {session.messages.length === 0 ? (
            <div className="conversation-welcome">
              <span
                className="workspace-mark workspace-mark--large"
                style={workspaceIdentity(session.project.coverSeed)}
                aria-hidden="true"
              >
                {session.project.name.slice(0, 2).toUpperCase()}
              </span>
              <h2>从一个具体任务开始</h2>
              <p>描述你要完成什么。工作区与草稿留在这段会话里。</p>
              {showDecoration ? (
                <HazelCompanion sessionId={session.id} />
              ) : null}
              <div className="connection-notice">
                <span className="status-dot" aria-hidden="true" />
                <div>
                  <strong>运行器默认不启动</strong>
                  <p>
                    先整理任务并保存。点击「运行控制」里的启动按钮后才会调用模型，工具默认只读；过程与结果在「运行日志」面板里。
                  </p>
                </div>
              </div>
            </div>
          ) : (
            <>
              <ol className="message-list">
                {session.messages.map((message, index) => (
                  <li key={index}>
                    <span className="eyebrow">你</span>
                    <p>{message}</p>
                    <span className="metadata">已保留 · 尚未发送</span>
                    <button
                      type="button"
                      className="quiet-button branch-message-action"
                      aria-label={`从第 ${String(index + 1)} 条消息创建分支`}
                      onClick={() => {
                        setBranchError(!onBranch(session.id, index));
                      }}
                    >
                      从此处分支
                    </button>
                  </li>
                ))}
              </ol>
              {branchError ? (
                <p role="alert">
                  无法创建分支，请确认消息可用且会话数据未达到容量上限。
                </p>
              ) : null}
              <p className="connection-notice" role="status">
                {run.phase === 'idle'
                  ? '消息已保存在本机，尚未启动运行。'
                  : '消息已保存在本机；运行状态与工具结果见运行日志。'}
              </p>
            </>
          )}
        </div>
      </div>
      <form
        className="composer"
        onSubmit={(event) => {
          event.preventDefault();
          save();
        }}
      >
        <label className="sr-only" htmlFor="session-message">
          给 Agent 的消息
        </label>
        <textarea
          id="session-message"
          aria-label="给 Agent 的消息"
          maxLength={8000}
          placeholder="描述任务，或补充要求…"
          value={session.draft}
          onChange={(event) => {
            dispatch({
              type: 'UPDATE_DRAFT',
              id: session.id,
              value: event.currentTarget.value,
            });
          }}
          onKeyDown={(event) => {
            if (
              event.key === 'Enter' &&
              !event.shiftKey &&
              !event.nativeEvent.isComposing &&
              (sendShortcut === 'enter'
                ? !event.ctrlKey && !event.metaKey
                : event.ctrlKey || event.metaKey)
            ) {
              event.preventDefault();
              save();
            }
          }}
        />
        <footer>
          <span className="metadata">
            {limited
              ? '当前会话已达 100 条，请新建会话。'
              : sendShortcut === 'enter'
                ? '仅本机保存 · Enter 发送（Shift+Enter 换行）'
                : '仅本机保存 · Ctrl Enter'}
          </span>
          <button
            type="submit"
            className="button button--primary"
            disabled={!session.draft.trim() || limited}
          >
            保存到会话
          </button>
        </footer>
      </form>
    </section>
  );
}
