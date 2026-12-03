import type { Dispatch } from 'react';
import { useEffect, useRef, useState } from 'react';

import { HazelCompanion } from '../../components/HazelCompanion';
import type { DemoAction } from '../engine/reducer';
import type {
  DemoBlock,
  DemoRunBlock,
  DemoRunStep,
  DemoSession,
  DemoWorkspace,
} from '../engine/types';
import { ApprovalCard, WsIcon } from './ApprovalCard';

export interface ConversationStreamProps {
  session: DemoSession;
  workspace: DemoWorkspace;
  dispatch: Dispatch<DemoAction>;
}

const FALLBACK_PROMPTS: string[] = [
  '帮我梳理当前工作区的核心结构与风险点',
  '给我一个最小可行、可复核的改动方案',
  '总结现有上下文并列出下一步动作',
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

function formatDuration(totalMs: number): string | null {
  if (totalMs <= 0) return null;
  if (totalMs >= 1000) return `${(totalMs / 1000).toFixed(1)}s`;
  return `${String(totalMs)}ms`;
}

function formatRunSummary(block: DemoRunBlock): {
  lead: string;
  tools: string;
  duration: string | null;
} {
  const doneCount = block.steps.filter((step) => step.status === 'done').length;
  const hasRunning = block.steps.some((step) => step.status === 'running');
  const hasWaiting = block.steps.some((step) => step.status === 'waiting');
  const hasStopped = block.steps.some((step) => step.status === 'stopped');

  const toolsList: string[] = [];
  let totalMs = 0;
  for (const step of block.steps) {
    if (step.tool && !toolsList.includes(step.tool)) {
      toolsList.push(step.tool);
    }
    if (
      step.status === 'done' &&
      step.durationMs !== undefined &&
      step.durationMs > 0
    ) {
      totalMs += step.durationMs;
    }
  }

  let lead = `已执行 ${String(block.steps.length)} 步`;
  if (hasRunning) {
    lead = `执行中 ${String(doneCount)}/${String(block.steps.length)}`;
  } else if (hasWaiting) {
    lead = `等待授权 ${String(doneCount)}/${String(block.steps.length)}`;
  } else if (hasStopped) {
    lead = `已停止 ${String(doneCount)}/${String(block.steps.length)}`;
  }

  return {
    lead,
    tools: toolsList.join(', '),
    duration: formatDuration(totalMs),
  };
}

export function ConversationStream({
  session,
  workspace,
  dispatch,
}: ConversationStreamProps): React.JSX.Element {
  const scrollRef = useRef<HTMLDivElement>(null);
  const [prevSessionId, setPrevSessionId] = useState(session.id);
  const [atBottom, setAtBottom] = useState(true);
  if (prevSessionId !== session.id) {
    setPrevSessionId(session.id);
    setAtBottom(true);
  }

  const blockCount = session.blocks.length;
  const lastBlock = session.blocks[blockCount - 1];
  const streamLength = lastBlock?.kind === 'agent' ? lastBlock.text.length : 0;

  useEffect(() => {
    const element = scrollRef.current;
    if (!element || !atBottom) return;
    element.scrollTop = element.scrollHeight;
  }, [blockCount, streamLength, atBottom]);

  const jumpToBottom = (): void => {
    const element = scrollRef.current;
    if (element) element.scrollTop = element.scrollHeight;
    setAtBottom(true);
  };

  const renderStep = (step: DemoRunStep): React.JSX.Element => (
    <li key={step.id} className={`tw-step tw-step--${step.status}`}>
      <span className="tw-step__mark" aria-hidden="true" />
      <div className="tw-step__head">
        {step.tool ? <span className="tw-step__tool">{step.tool}</span> : null}
        <span className="tw-step__title">{step.title}</span>
      </div>
      <span className="tw-step__time">
        {step.durationMs !== undefined
          ? `${String(step.durationMs)} ms`
          : step.status === 'running'
            ? '运行中'
            : ''}
      </span>
      <p className="tw-step__detail">
        {step.target ? (
          <span className="tw-step__target">{step.target} · </span>
        ) : null}
        {step.detail}
      </p>
    </li>
  );

  const renderBlock = (block: DemoBlock, index: number): React.JSX.Element => {
    switch (block.kind) {
      case 'user':
        return (
          <li key={block.id} className="tw-user">
            <div className="tw-user__bubble">
              {block.queued ? (
                <span className="tw-user__queued">已排队 · 本轮结束后处理</span>
              ) : null}
              {block.text}
            </div>
            <div className="tw-hover-actions">
              <button
                type="button"
                className="tw-ghost"
                onClick={() => {
                  copyText(block.text);
                }}
              >
                <WsIcon name="copy" />
                复制
              </button>
              <button
                type="button"
                className="tw-ghost"
                onClick={() => {
                  dispatch({
                    type: 'FORK_FROM_MESSAGE',
                    sessionId: session.id,
                    messageIndex: index,
                  });
                }}
              >
                <WsIcon name="fork" />
                从此分叉
              </button>
            </div>
          </li>
        );

      case 'agent':
        return (
          <li key={block.id} className="tw-agent">
            <div className="tw-agent__meta">
              <span>Pioneer</span>
              <span>·</span>
              <span>{block.model}</span>
            </div>
            <p className="tw-agent__text">
              {block.text}
              {block.streaming ? (
                <span className="tw-caret" aria-hidden="true" />
              ) : null}
            </p>
            {block.fileChips && block.fileChips.length > 0 ? (
              <div className="tw-chips">
                {block.fileChips.map((chip) => (
                  <button
                    key={chip}
                    type="button"
                    className="tw-chip"
                    title={`在检查器中查看 ${chip}`}
                    onClick={() => {
                      const target = resolveChipPath(session.diffFiles, chip);
                      dispatch({
                        type: 'OPEN_RIGHT_SURFACE',
                        surface: 'diff',
                        sessionId: session.id,
                      });
                      if (target !== null) {
                        dispatch({
                          type: 'SET_ACTIVE_DIFF_FILE',
                          path: target,
                          sessionId: session.id,
                        });
                      }
                    }}
                  >
                    <WsIcon name="file" />
                    {chip}
                  </button>
                ))}
              </div>
            ) : null}
            <div className="tw-hover-actions">
              <button
                type="button"
                className="tw-ghost"
                onClick={() => {
                  copyText(block.text);
                }}
              >
                <WsIcon name="copy" />
                复制
              </button>
            </div>
          </li>
        );

      case 'run': {
        const summary = formatRunSummary(block);
        return (
          <li key={block.id} className="tw-steps">
            <button
              type="button"
              className="tw-steps__row"
              aria-expanded={!block.collapsed}
              onClick={() => {
                dispatch({
                  type: 'TOGGLE_RUN_CARD',
                  blockId: block.id,
                  sessionId: session.id,
                });
              }}
            >
              <span className="tw-steps__lead">{summary.lead}</span>
              {summary.tools ? (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="tw-steps__tools">{summary.tools}</span>
                </>
              ) : null}
              {summary.duration ? (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="tw-steps__time">{summary.duration}</span>
                </>
              ) : null}
              <WsIcon name="chevron" className="tw-chev" />
            </button>
            {block.collapsed ? null : (
              <ol className="tw-steps__list">{block.steps.map(renderStep)}</ol>
            )}
          </li>
        );
      }

      case 'permission':
        return (
          <li key={block.id}>
            <ApprovalCard
              block={block}
              dispatch={dispatch}
              keyboardActive={session.phase === 'permission'}
              sessionId={session.id}
            />
          </li>
        );

      case 'notice':
        return (
          <li
            key={block.id}
            className={`tw-notice tw-notice--${block.tone}`}
            role={block.tone === 'bad' ? 'alert' : undefined}
          >
            <span className="tw-notice__dot" aria-hidden="true" />
            <div className="tw-notice__body">
              <strong>{block.title}</strong>
              <p>{block.text}</p>
            </div>
          </li>
        );

      case 'divider':
        return (
          <li key={block.id} className="tw-divider">
            <span>{block.label}</span>
          </li>
        );

      default:
        return <li key={index} hidden />;
    }
  };

  if (session.blocks.length === 0) {
    const suggestions = [
      ...workspace.starterPrompts,
      ...FALLBACK_PROMPTS,
    ].slice(0, 3);
    return (
      <section className="tw-stream" aria-label="对话流">
        <div className="tw-stream__scroll">
          <div className="tw-welcome">
            <HazelCompanion pose="quiet" />
            <h2 className="tw-welcome__title">从这里开始新线程</h2>
            <p className="tw-welcome__meta">
              <span>{workspace.pathLabel}</span>
              <span aria-hidden="true">·</span>
              <span>分支 {workspace.branch}</span>
              {workspace.readOnly ? (
                <>
                  <span aria-hidden="true">·</span>
                  <span>只读保护</span>
                </>
              ) : null}
            </p>
            <div className="tw-suggest">
              {suggestions.map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  className="tw-suggest__item"
                  onClick={() => {
                    dispatch({
                      type: 'SEND_MESSAGE',
                      text: prompt,
                      sessionId: session.id,
                    });
                  }}
                >
                  {prompt}
                </button>
              ))}
            </div>
          </div>
        </div>
      </section>
    );
  }

  return (
    <section className="tw-stream" aria-label="对话流">
      <div
        className="tw-stream__scroll"
        ref={scrollRef}
        onScroll={(event) => {
          const element = event.currentTarget;
          const distance =
            element.scrollHeight - element.scrollTop - element.clientHeight;
          setAtBottom(distance <= 48);
        }}
      >
        <div className="tw-column">
          <ol className="tw-blocks">{session.blocks.map(renderBlock)}</ol>
        </div>
      </div>
      {!atBottom ? (
        <button type="button" className="tw-jump" onClick={jumpToBottom}>
          <WsIcon name="arrowDown" />
          回到底部
        </button>
      ) : null}
    </section>
  );
}
