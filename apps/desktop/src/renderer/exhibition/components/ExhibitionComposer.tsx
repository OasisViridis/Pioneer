import type { Dispatch, KeyboardEvent as ReactKeyboardEvent } from 'react';
import { useRef, useState } from 'react';

import type { DemoAction } from '../engine/reducer';
import { SUPPORTED_SLASH_COMMANDS } from '../engine/reducer';
import type {
  DemoModelId,
  DemoPermissionMode,
  DemoSession,
  DemoState,
  DemoWorkspace,
} from '../engine/types';

export interface ExhibitionComposerProps {
  state: DemoState;
  session: DemoSession;
  workspace: DemoWorkspace;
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

export function ExhibitionComposer({
  state,
  session,
  workspace,
  dispatch,
  onComposerFocusChange,
}: ExhibitionComposerProps): React.JSX.Element {
  const [draft, setDraft] = useState(session.draft);
  const [slashIndex, setSlashIndex] = useState(0);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const modeLabel =
    PERMISSION_MODES.find((mode) => mode.id === session.permMode)?.label ??
    '写入前询问';
  const queued = session.queuedFollowUps.length;
  const progress =
    session.totalSteps > 0
      ? `${String(Math.min(session.stepCursor, session.totalSteps))}/${String(session.totalSteps)}`
      : '';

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
    ? session.contextItems.filter((item) =>
        item.path.toLowerCase().includes(contextQuery.toLowerCase()),
      )
    : [];

  const execute = (text: string): void => {
    dispatch({ type: 'SEND_MESSAGE', text });
    setDraft('');
    setSlashIndex(0);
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
        setSlashIndex((previous) => (previous + 1) % slashCommands.length);
        return;
      }
      if (event.key === 'ArrowUp') {
        event.preventDefault();
        setSlashIndex(
          (previous) =>
            (previous - 1 + slashCommands.length) % slashCommands.length,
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

  return (
    <div className="exb-composer">
      <div className="exb-composer__plan">
        <span className="exb-composer__plan-item">模式：{modeLabel}</span>
        {progress ? (
          <span className="exb-composer__plan-item">步骤 {progress}</span>
        ) : null}
        {queued > 0 ? (
          <span className="exb-composer__plan-item exb-composer__plan-item--warn">
            已排队 {String(queued)} 条补充
          </span>
        ) : null}
        {session.phase === 'permission' ? (
          <span className="exb-composer__plan-item exb-composer__plan-item--wait">
            等待授权后继续
          </span>
        ) : null}
      </div>
      <div className="exb-composer__toolbar">
        <div className="exb-perm-switch" role="group" aria-label="权限档位">
          {PERMISSION_MODES.map((mode) => {
            const blocked = workspace.readOnly && mode.id !== 'read';
            return (
              <button
                key={mode.id}
                type="button"
                className="exb-perm-option"
                aria-pressed={session.permMode === mode.id}
                disabled={blocked}
                title={
                  blocked ? '只读工作区不可切换写入' : `切换为${mode.label}`
                }
                onClick={() => {
                  dispatch({ type: 'SET_PERMISSION_MODE', mode: mode.id });
                }}
              >
                {mode.label}
              </button>
            );
          })}
        </div>
        <label className="exb-model">
          <span className="exb-model__label">模型</span>
          <select
            className="exb-model__select"
            value={session.model}
            onChange={(event) => {
              const next = MODELS.find(
                (model) => model === event.currentTarget.value,
              );
              if (next) dispatch({ type: 'SET_MODEL', model: next });
            }}
          >
            {MODELS.map((model) => (
              <option key={model} value={model}>
                {model}
              </option>
            ))}
          </select>
        </label>
        {session.scenarioId ? (
          <button
            type="button"
            className="exb-btn exb-btn--small"
            onClick={() => {
              const scenarioId = session.scenarioId;
              if (scenarioId) {
                dispatch({ type: 'PLAY_SCENARIO', scenarioId });
              }
            }}
          >
            重跑剧本
          </button>
        ) : null}
      </div>
      <div className="exb-composer__field">
        {slashOpen && slashCommands.length > 0 ? (
          <div className="exb-popover" role="listbox" aria-label="斜杠命令">
            {slashCommands.map((command, index) => (
              <button
                key={command}
                type="button"
                role="option"
                aria-selected={index === activeSlash}
                className={
                  index === activeSlash
                    ? 'exb-popover__item is-active'
                    : 'exb-popover__item'
                }
                onMouseDown={(event) => {
                  event.preventDefault();
                }}
                onClick={() => {
                  execute(command);
                }}
              >
                {command}
              </button>
            ))}
          </div>
        ) : null}
        {contextOpen && contextItems.length > 0 ? (
          <div className="exb-popover" role="listbox" aria-label="上下文引用">
            {contextItems.map((item) => (
              <button
                key={item.id}
                type="button"
                role="option"
                aria-selected={false}
                className="exb-popover__item"
                onMouseDown={(event) => {
                  event.preventDefault();
                }}
                onClick={() => {
                  if (contextStart >= 0) {
                    setDraft(`${draft.slice(0, contextStart)}@${item.path} `);
                  }
                  textareaRef.current?.focus();
                }}
              >
                <span className="exb-popover__path">{item.path}</span>
                <span className="exb-popover__meta">{item.sizeLabel}</span>
              </button>
            ))}
          </div>
        ) : null}
        <textarea
          ref={textareaRef}
          className="exb-composer__input"
          aria-label="输入消息"
          rows={3}
          value={draft}
          placeholder={
            session.phase === 'running'
              ? '运行中可继续输入，发送后会排队等待本轮结束。'
              : '描述你想完成的任务，输入 / 查看命令，@ 引用上下文。'
          }
          onChange={(event) => {
            setDraft(event.currentTarget.value);
            setSlashIndex(0);
          }}
          onKeyDown={handleKeyDown}
          onFocus={() => {
            onComposerFocusChange?.(true);
          }}
          onBlur={() => {
            onComposerFocusChange?.(false);
          }}
        />
      </div>
      <div className="exb-composer__footer">
        <span className="exb-composer__hint">
          {state.sendShortcut === 'ctrl-enter'
            ? 'Ctrl+Enter 发送 · Shift+Enter 换行'
            : 'Enter 发送 · Shift+Enter 换行'}
        </span>
        <div className="exb-composer__actions">
          {session.phase === 'running' ? (
            <button
              type="button"
              className="exb-btn exb-btn--quiet"
              onClick={() => {
                dispatch({ type: 'STOP_RUN' });
              }}
            >
              停止运行
            </button>
          ) : null}
          <button
            type="button"
            className="exb-btn exb-btn--primary"
            disabled={draft.trim() === ''}
            onClick={send}
          >
            {session.phase === 'running' ? '排队补充' : '发送'}
          </button>
        </div>
      </div>
    </div>
  );
}
