import type { Dispatch } from 'react';
import { useEffect, useRef, useState } from 'react';

import type { DemoAction } from '../engine/reducer';
import type {
  DemoBlock,
  DemoRunStep,
  DemoSession,
  DemoState,
  DemoWorkspace,
} from '../engine/types';
import { ExhibitionPermissionCard } from './ExhibitionPermissionCard';

export interface ExhibitionConversationProps {
  state: DemoState;
  session: DemoSession;
  workspace: DemoWorkspace;
  dispatch: Dispatch<DemoAction>;
}

const STEP_STATUS_LABEL: Record<DemoRunStep['status'], string> = {
  pending: '待执行',
  running: '运行中',
  done: '完成',
  waiting: '等待授权',
  stopped: '已停止',
};

const FALLBACK_PROMPTS: string[] = [
  '帮我梳理这个工作区的结构与风险点',
  '给我一个最小可行、可复核的改动方案',
  '总结当前上下文并列出下一步',
];

function copyText(text: string): void {
  try {
    void navigator.clipboard.writeText(text).catch(() => undefined);
  } catch {
    return;
  }
}

function resolveChipPath(
  diffFiles: DemoSession['diffFiles'],
  chip: string,
): string | null {
  const exact = diffFiles.find((file) => file.path === chip);
  if (exact) return exact.path;
  const suffix = diffFiles.find((file) => file.path.endsWith(chip));
  return suffix ? suffix.path : null;
}

export function ExhibitionConversation({
  state,
  session,
  workspace,
  dispatch,
}: ExhibitionConversationProps): React.JSX.Element {
  const scrollRef = useRef<HTMLDivElement>(null);
  const [atBottom, setAtBottom] = useState(true);

  const blockCount = session.blocks.length;
  const lastBlock = session.blocks[blockCount - 1];
  const streamLength = lastBlock?.kind === 'agent' ? lastBlock.text.length : 0;

  useEffect(() => {
    const element = scrollRef.current;
    if (!element) return;
    if (!atBottom) return;
    element.scrollTop = element.scrollHeight;
  }, [blockCount, streamLength, atBottom]);

  const jumpToBottom = (): void => {
    const element = scrollRef.current;
    if (element) element.scrollTop = element.scrollHeight;
    setAtBottom(true);
  };

  const renderStep = (step: DemoRunStep): React.JSX.Element => (
    <li key={step.id} className={`exb-step exb-step--${step.status}`}>
      <span className="exb-step__status" aria-hidden="true">
        {step.status === 'running' ? (
          <span className="exb-pulse exb-pulse--small" />
        ) : (
          <span className="exb-step__mark" />
        )}
      </span>
      <div className="exb-step__body">
        <div className="exb-step__head">
          {step.tool ? <code className="exb-tool">{step.tool}</code> : null}
          <span className="exb-step__title">{step.title}</span>
          <span className="exb-step__state">
            {STEP_STATUS_LABEL[step.status]}
          </span>
        </div>
        {step.target ? <p className="exb-step__target">{step.target}</p> : null}
        <p className="exb-step__detail">{step.detail}</p>
      </div>
      {step.durationMs !== undefined ? (
        <span className="exb-step__duration">{String(step.durationMs)} ms</span>
      ) : step.status === 'running' ? (
        <span className="exb-step__duration exb-step__duration--live">
          运行中
        </span>
      ) : null}
    </li>
  );

  const renderBlock = (block: DemoBlock, index: number): React.JSX.Element => {
    switch (block.kind) {
      case 'user':
        return (
          <li key={block.id} className="exb-msg exb-msg--user">
            <div className="exb-bubble exb-bubble--user">
              {block.queued ? (
                <span className="exb-queued">待下步读取</span>
              ) : null}
              <p>{block.text}</p>
              <div className="exb-msg__actions">
                <button
                  type="button"
                  className="exb-link"
                  onClick={() => {
                    copyText(block.text);
                  }}
                >
                  复制
                </button>
                <button
                  type="button"
                  className="exb-link"
                  onClick={() => {
                    dispatch({
                      type: 'FORK_FROM_MESSAGE',
                      sessionId: session.id,
                      messageIndex: index,
                    });
                  }}
                >
                  分叉到此
                </button>
              </div>
            </div>
          </li>
        );
      case 'agent':
        return (
          <li key={block.id} className="exb-msg exb-msg--agent">
            <div className="exb-agent__head">
              <span className="exb-agent__name">Pioneer</span>
              <span className="exb-agent__model">· {block.model}</span>
              {block.streaming ? (
                <span
                  className="exb-pulse exb-agent__pulse"
                  aria-hidden="true"
                />
              ) : null}
            </div>
            <p className="exb-agent__text">{block.text}</p>
            {block.fileChips && block.fileChips.length > 0 ? (
              <div className="exb-chips">
                {block.fileChips.map((chip) => (
                  <button
                    key={chip}
                    type="button"
                    className="exb-chip"
                    title={`在改动模块中查看 ${chip}`}
                    onClick={() => {
                      const target = resolveChipPath(session.diffFiles, chip);
                      dispatch({ type: 'OPEN_MODULE', module: 'changes' });
                      if (target !== null) {
                        dispatch({
                          type: 'SET_ACTIVE_DIFF_FILE',
                          path: target,
                        });
                      }
                    }}
                  >
                    {chip}
                  </button>
                ))}
              </div>
            ) : null}
            <div className="exb-msg__actions">
              <button
                type="button"
                className="exb-link"
                onClick={() => {
                  copyText(block.text);
                }}
              >
                复制
              </button>
            </div>
          </li>
        );
      case 'run': {
        const done = block.steps.filter(
          (step) => step.status === 'done',
        ).length;
        return (
          <li key={block.id} className="exb-msg exb-msg--run">
            <div className="exb-run">
              <button
                type="button"
                className="exb-run__head"
                aria-expanded={!block.collapsed}
                onClick={() => {
                  dispatch({ type: 'TOGGLE_RUN_CARD', blockId: block.id });
                }}
              >
                <span
                  className={
                    block.collapsed
                      ? 'exb-run__chevron is-collapsed'
                      : 'exb-run__chevron'
                  }
                  aria-hidden="true"
                >
                  ▾
                </span>
                <span className="exb-run__title">{block.title}</span>
                <span className="exb-run__progress">
                  {String(done)}/{String(block.steps.length)}
                </span>
              </button>
              {block.collapsed ? null : (
                <ol className="exb-run__steps">
                  {block.steps.map(renderStep)}
                </ol>
              )}
            </div>
          </li>
        );
      }
      case 'permission':
        return (
          <li key={block.id} className="exb-msg exb-msg--permission">
            <ExhibitionPermissionCard
              block={block}
              dispatch={dispatch}
              keyboardActive={session.phase === 'permission'}
            />
          </li>
        );
      case 'notice':
        return (
          <li
            key={block.id}
            className={`exb-notice exb-notice--${block.tone}`}
            role={block.tone === 'bad' ? 'alert' : undefined}
          >
            <strong className="exb-notice__title">{block.title}</strong>
            <p className="exb-notice__text">{block.text}</p>
          </li>
        );
      case 'divider':
        return (
          <li key={block.id} className="exb-divider">
            <span>{block.label}</span>
          </li>
        );
      default:
        return <li key={index} hidden />;
    }
  };

  const isReduce = state.motion === 'reduce';

  if (session.blocks.length === 0) {
    const suggestions = [
      ...workspace.starterPrompts,
      ...FALLBACK_PROMPTS,
    ].slice(0, 3);
    return (
      <section
        className={
          isReduce
            ? 'exb-conversation exb-conversation--reduce'
            : 'exb-conversation'
        }
        aria-label="Agent 对话"
      >
        <div className="exb-conversation__scroll">
          <div className="exb-conversation__column">
            <div className="exb-welcome">
              <span className="exb-welcome__mark" aria-hidden="true">
                {workspace.name.slice(0, 1)}
              </span>
              <h2>说说你想完成什么</h2>
              <p className="exb-welcome__meta">
                {workspace.pathLabel} · 分支 {workspace.branch}
              </p>
              <div className="exb-suggest">
                {suggestions.map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    className="exb-suggest__item"
                    onClick={() => {
                      dispatch({ type: 'SEND_MESSAGE', text: prompt });
                    }}
                  >
                    {prompt}
                  </button>
                ))}
              </div>
              <p className="exb-welcome__hint">
                输入 <kbd>/</kbd> 打开命令 · <kbd>@</kbd> 引用上下文
              </p>
            </div>
          </div>
        </div>
      </section>
    );
  }

  return (
    <section
      className={
        isReduce
          ? 'exb-conversation exb-conversation--reduce'
          : 'exb-conversation'
      }
      aria-label="Agent 对话"
    >
      <div
        className="exb-conversation__scroll"
        ref={scrollRef}
        onScroll={(event) => {
          const element = event.currentTarget;
          const distance =
            element.scrollHeight - element.scrollTop - element.clientHeight;
          setAtBottom(distance <= 48);
        }}
      >
        <div className="exb-conversation__column">
          <ol className="exb-blocks">{session.blocks.map(renderBlock)}</ol>
        </div>
      </div>
      {!atBottom ? (
        <button type="button" className="exb-jump" onClick={jumpToBottom}>
          有新进展 ↓
        </button>
      ) : null}
    </section>
  );
}
