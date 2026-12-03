import type { Dispatch, KeyboardEvent as ReactKeyboardEvent } from 'react';
import { useLayoutEffect, useRef, useState } from 'react';

import type { DemoAction } from '../engine/reducer';
import { SUPPORTED_SLASH_COMMANDS } from '../engine/reducer';
import type {
  DemoEnvironment,
  DemoModelId,
  DemoPaneId,
  DemoPermissionMode,
  DemoSession,
  DemoState,
  DemoWorkspace,
} from '../engine/types';
import { WsIcon } from './ApprovalCard';

export interface FloatingComposerProps {
  state: DemoState;
  session: DemoSession;
  workspace: DemoWorkspace;
  paneId?: DemoPaneId;
  dispatch: Dispatch<DemoAction>;
  onComposerFocusChange?: (focused: boolean) => void;
}

const MODELS: DemoModelId[] = [
  'Claude Opus 5.5',
  'Claude Sonnet 5.5',
  'DeepSeek V4.1',
  'Qwen3-Coder 32B',
];

const PERMISSION_MODES: { id: DemoPermissionMode; label: string }[] = [
  { id: 'read', label: '只读' },
  { id: 'ask', label: '写入前询问' },
  { id: 'auto', label: '自动' },
];

const ENVIRONMENTS: { id: DemoEnvironment; label: string }[] = [
  { id: 'local', label: '本地' },
  { id: 'worktree', label: '独立工作树' },
];

const SLASH_HINTS: Record<string, string> = {
  '/改动': '在检查器打开改动 Diff',
  '/预览': '在检查器打开产物预览',
  '/产物': '在检查器打开产物预览',
  '/验收': '在检查器打开验收与交付',
  '/日志': '在检查器打开运行日志',
  '/终端': '展开底部受限终端',
  '/上下文': '在检查器管理上下文文件',
  '/能力': '在检查器查看离线能力与授权',
  '/只读': '切换权限档位为只读',
  '/写入前询问': '切换权限档位为写入前询问',
  '/自动': '切换权限档位为自动允许',
  '/分叉': '从最近一条消息分叉出新线程',
};

export function FloatingComposer({
  state,
  session,
  workspace,
  paneId,
  dispatch,
  onComposerFocusChange,
}: FloatingComposerProps): React.JSX.Element {
  const [slashIndex, setSlashIndex] = useState(0);
  const [ctxIndex, setCtxIndex] = useState(0);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const draft = session.draft;

  useLayoutEffect(() => {
    const element = textareaRef.current;
    if (!element) return;
    element.style.height = 'auto';
    const nextHeight = Math.min(220, Math.max(52, element.scrollHeight));
    element.style.height = `${String(nextHeight)}px`;
  }, [draft]);

  const slashToken = draft.startsWith('/')
    ? (draft.split(/\s+/)[0] ?? draft)
    : '';
  const slashOpen = slashToken !== '' && !draft.includes('\n');
  const slashCommands = slashOpen
    ? SUPPORTED_SLASH_COMMANDS.filter((command) =>
        command.startsWith(slashToken),
      )
    : [];
  const activeSlash = Math.min(
    slashIndex,
    Math.max(0, slashCommands.length - 1),
  );

  const contextMatch = /(^|\s)@([^\s]*)$/.exec(draft);
  const contextPrefix = contextMatch ? (contextMatch[1] ?? '') : '';
  const contextQuery = contextMatch ? (contextMatch[2] ?? '') : '';
  const contextStart = contextMatch
    ? contextMatch.index + contextPrefix.length
    : -1;
  const contextOpen = !slashOpen && contextMatch !== null;
  const contextItems = contextOpen
    ? session.contextItems.filter(
        (item) =>
          item.path.toLowerCase().includes(contextQuery.toLowerCase()) ||
          item.summary.toLowerCase().includes(contextQuery.toLowerCase()),
      )
    : [];
  const activeCtx = Math.min(ctxIndex, Math.max(0, contextItems.length - 1));

  const setDraft = (next: string): void => {
    dispatch({ type: 'UPDATE_DRAFT', draft: next, sessionId: session.id });
  };

  const execute = (text: string): void => {
    dispatch({ type: 'SEND_MESSAGE', text, sessionId: session.id });
    setSlashIndex(0);
    setCtxIndex(0);
    textareaRef.current?.focus();
  };

  const insertContext = (path: string): void => {
    if (contextStart >= 0) {
      setDraft(`${draft.slice(0, contextStart)}@${path} `);
    }
    setCtxIndex(0);
    textareaRef.current?.focus();
  };

  const send = (): void => {
    const text = draft.trim();
    if (!text) return;
    execute(text);
  };

  const handleKeyDown = (
    event: ReactKeyboardEvent<HTMLTextAreaElement>,
  ): void => {
    if (event.nativeEvent.isComposing) return;

    if (slashOpen && slashCommands.length > 0) {
      if (event.key === 'ArrowDown') {
        event.preventDefault();
        setSlashIndex((prev) => (prev + 1) % slashCommands.length);
        return;
      }
      if (event.key === 'ArrowUp') {
        event.preventDefault();
        setSlashIndex(
          (prev) => (prev - 1 + slashCommands.length) % slashCommands.length,
        );
        return;
      }
      if (event.key === 'Enter' && !event.shiftKey) {
        event.preventDefault();
        const command = slashCommands[activeSlash] ?? slashCommands[0];
        if (command) execute(command);
        return;
      }
      if (event.key === 'Escape') {
        event.preventDefault();
        setDraft('');
        return;
      }
    }

    if (contextOpen && contextItems.length > 0) {
      if (event.key === 'ArrowDown') {
        event.preventDefault();
        setCtxIndex((prev) => (prev + 1) % contextItems.length);
        return;
      }
      if (event.key === 'ArrowUp') {
        event.preventDefault();
        setCtxIndex(
          (prev) => (prev - 1 + contextItems.length) % contextItems.length,
        );
        return;
      }
      if (event.key === 'Enter' && !event.shiftKey) {
        event.preventDefault();
        const item = contextItems[activeCtx] ?? contextItems[0];
        if (item) insertContext(item.path);
        return;
      }
      if (event.key === 'Escape') {
        event.preventDefault();
        setDraft(draft.slice(0, contextStart));
        return;
      }
    }

    const wantsSend =
      state.sendShortcut === 'ctrl-enter'
        ? (event.ctrlKey || event.metaKey) && event.key === 'Enter'
        : event.key === 'Enter' &&
          !event.shiftKey &&
          !event.ctrlKey &&
          !event.metaKey;
    if (wantsSend) {
      event.preventDefault();
      send();
    }
  };

  const isRunning = session.phase === 'running';
  const ctxPct = Math.max(0, Math.min(100, session.contextUsagePct));
  const shortcutHint =
    state.sendShortcut === 'ctrl-enter'
      ? 'Ctrl+Enter 发送 · / 命令 · @ 上下文'
      : 'Enter 发送 · Shift+Enter 换行 · / 命令 · @ 上下文';

  return (
    <div className="tw-composer-dock">
      <div className="tw-composer">
        {slashOpen && slashCommands.length > 0 ? (
          <div className="tw-menu" role="listbox" aria-label="斜杠命令">
            <div className="tw-menu__label">线程命令</div>
            {slashCommands.map((command, index) => (
              <button
                key={command}
                type="button"
                role="option"
                aria-selected={index === activeSlash}
                className={
                  index === activeSlash
                    ? 'tw-menu__item is-active'
                    : 'tw-menu__item'
                }
                onMouseDown={(event) => {
                  event.preventDefault();
                }}
                onClick={() => {
                  execute(command);
                }}
              >
                <span className="tw-menu__cmd">{command}</span>
                <span className="tw-menu__hint">
                  {SLASH_HINTS[command] ?? '执行命令'}
                </span>
              </button>
            ))}
          </div>
        ) : null}

        {contextOpen && contextItems.length > 0 ? (
          <div className="tw-menu" role="listbox" aria-label="引用上下文">
            <div className="tw-menu__label">上下文文件</div>
            {contextItems.map((item, index) => (
              <button
                key={item.id}
                type="button"
                role="option"
                aria-selected={index === activeCtx}
                className={
                  index === activeCtx
                    ? 'tw-menu__item is-active'
                    : 'tw-menu__item'
                }
                onMouseDown={(event) => {
                  event.preventDefault();
                }}
                onClick={() => {
                  insertContext(item.path);
                }}
              >
                <span className="tw-menu__cmd">{item.path}</span>
                <span className="tw-menu__hint">{item.summary}</span>
                <span className="tw-menu__meta">{item.sizeLabel}</span>
              </button>
            ))}
          </div>
        ) : null}

        {session.queuedFollowUps.length > 0 ? (
          <div className="tw-composer__queue">
            已排队 {String(session.queuedFollowUps.length)} 条补充 ·
            本轮结束后依次处理
          </div>
        ) : null}

        <textarea
          ref={textareaRef}
          className="tw-composer__input"
          aria-label="输入消息"
          rows={1}
          value={draft}
          placeholder={
            isRunning ? '运行中可继续输入补充，发送后自动排队...' : shortcutHint
          }
          onChange={(event) => {
            setDraft(event.currentTarget.value);
            setSlashIndex(0);
            setCtxIndex(0);
          }}
          onKeyDown={handleKeyDown}
          onFocus={() => {
            onComposerFocusChange?.(true);
          }}
          onBlur={() => {
            onComposerFocusChange?.(false);
          }}
        />

        <div className="tw-composer__bar">
          <div className="tw-composer__left">
            <label className="tw-select" title="切换模型">
              <WsIcon name="model" />
              <select
                aria-label="选择模型"
                value={session.model}
                onChange={(event) => {
                  const next = MODELS.find(
                    (model) => model === event.currentTarget.value,
                  );
                  if (next) {
                    dispatch({
                      type: 'SET_MODEL',
                      model: next,
                      sessionId: session.id,
                    });
                  }
                }}
              >
                {MODELS.map((model) => (
                  <option key={model} value={model}>
                    {model}
                  </option>
                ))}
              </select>
            </label>

            <label
              className="tw-select"
              title={
                workspace.readOnly
                  ? '只读工作区固定只读权限'
                  : '切换当前线程权限档位'
              }
            >
              <WsIcon name="shield" />
              <select
                aria-label="权限档位"
                value={session.permMode}
                onChange={(event) => {
                  const next = PERMISSION_MODES.find(
                    (mode) => mode.id === event.currentTarget.value,
                  );
                  if (next) {
                    dispatch({
                      type: 'SET_PERMISSION_MODE',
                      mode: next.id,
                      sessionId: session.id,
                    });
                  }
                }}
              >
                {PERMISSION_MODES.map((mode) => (
                  <option
                    key={mode.id}
                    value={mode.id}
                    disabled={workspace.readOnly && mode.id !== 'read'}
                  >
                    {mode.label}
                  </option>
                ))}
              </select>
            </label>

            <label
              className="tw-select tw-select--env"
              title={
                workspace.readOnly
                  ? '只读工作区固定使用本地环境'
                  : '切换执行环境'
              }
            >
              <WsIcon
                name={
                  session.environment === 'worktree' ? 'worktree' : 'laptop'
                }
              />
              <select
                aria-label="执行环境"
                value={session.environment}
                onChange={(event) => {
                  const next = ENVIRONMENTS.find(
                    (env) => env.id === event.currentTarget.value,
                  );
                  if (next) {
                    dispatch({
                      type: 'SET_ENVIRONMENT',
                      environment: next.id,
                      sessionId: session.id,
                    });
                  }
                }}
              >
                {ENVIRONMENTS.map((env) => (
                  <option
                    key={env.id}
                    value={env.id}
                    disabled={workspace.readOnly && env.id !== 'local'}
                  >
                    {env.label}
                  </option>
                ))}
              </select>
            </label>

            {session.scenarioId ? (
              <>
                <span className="tw-bar-sep" aria-hidden="true" />
                <button
                  type="button"
                  className="tw-replay"
                  title="重新从头演示当前剧本"
                  onClick={() => {
                    const scenarioId = session.scenarioId;
                    if (scenarioId) {
                      dispatch({
                        type: 'PLAY_SCENARIO',
                        scenarioId,
                        paneId,
                      });
                    }
                  }}
                >
                  <WsIcon name="replay" />
                  <span className="tw-replay__label">重演剧本</span>
                </button>
              </>
            ) : null}
          </div>

          <div className="tw-composer__right">
            <button
              type="button"
              className="tw-ghost tw-ctx"
              title={`上下文占用 ${String(ctxPct)}% · 点击在检查器管理`}
              aria-label={`上下文占用 ${String(ctxPct)}%`}
              onClick={() => {
                dispatch({
                  type: 'OPEN_INSPECTOR',
                  tab: 'context',
                  sessionId: session.id,
                });
              }}
            >
              <span
                className="tw-ctx__ring"
                style={{ '--tw-ctx': ctxPct } as React.CSSProperties}
                aria-hidden="true"
              />
              <span className="tw-ctx__label">{String(ctxPct)}%</span>
            </button>

            {isRunning ? (
              <button
                type="button"
                className="tw-send tw-send--stop"
                aria-label="停止运行"
                title="停止运行"
                onClick={() => {
                  dispatch({ type: 'STOP_RUN', sessionId: session.id });
                }}
              >
                <WsIcon name="stop" />
              </button>
            ) : null}

            <button
              type="button"
              className="tw-send"
              aria-label={isRunning ? '排队补充' : '发送消息'}
              title={
                isRunning
                  ? '排队补充消息'
                  : state.sendShortcut === 'ctrl-enter'
                    ? '发送 (Ctrl+Enter)'
                    : '发送 (Enter)'
              }
              disabled={draft.trim() === ''}
              onClick={send}
            >
              <WsIcon name="send" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
