import { useState } from 'react';
import type { Dispatch } from 'react';

import type { DemoAction } from '../engine/reducer';
import type { DemoLayoutPresetId, DemoSpeed, DemoState } from '../engine/types';

import '../styles/exhibition.css';

export interface ExhibitionSettingsProps {
  state: DemoState;
  dispatch: Dispatch<DemoAction>;
}

type SettingsSection =
  'appearance' | 'companion' | 'sessions' | 'connection' | 'data' | 'about';

const sections: readonly {
  id: SettingsSection;
  label: string;
  summary: string;
}[] = [
  { id: 'appearance', label: '外观与动效', summary: '动效、快捷键与主题' },
  { id: 'companion', label: '桌宠', summary: '显示、收起与让位规则' },
  { id: 'sessions', label: '会话与布局', summary: '四套预设布局' },
  { id: 'connection', label: '离线演示引擎', summary: '播放速度与连接边界' },
  { id: 'data', label: '演示数据管理', summary: '数据目录与重置' },
  { id: 'about', label: '关于', summary: '构建与版本说明' },
];

const layoutPresets: readonly {
  id: DemoLayoutPresetId;
  keys: string;
  label: string;
  copy: string;
}[] = [
  {
    id: 'focus',
    keys: 'Alt+1',
    label: '聚焦',
    copy: '单栏对话，把注意力留在当前任务。',
  },
  {
    id: 'review',
    keys: 'Alt+2',
    label: '评审',
    copy: '对话与改动并排，方便逐条核对 Diff。',
  },
  {
    id: 'deliver',
    keys: 'Alt+3',
    label: '交付',
    copy: '预览与验收模块同屏，适合确认交付物。',
  },
  {
    id: 'console',
    keys: 'Alt+4',
    label: '控制台',
    copy: '日志与受限终端展开，观察执行轨迹。',
  },
];

const speedOptions: readonly {
  id: DemoSpeed;
  label: string;
  copy: string;
}[] = [
  { id: 'slow', label: '慢速 2.2x', copy: '讲解时可以逐段停住。' },
  { id: 'normal', label: '标准 1.0x', copy: '默认节奏，适合大多数展示。' },
  { id: 'fast', label: '快速 0.45x', copy: '快速走查完整流程。' },
];

export function ExhibitionSettings({
  state,
  dispatch,
}: ExhibitionSettingsProps): React.JSX.Element {
  const [section, setSection] = useState<SettingsSection>('appearance');
  const [confirmReset, setConfirmReset] = useState(false);
  const activeSession = state.sessions.find(
    (session) => session.id === state.activeView,
  );

  return (
    <section
      aria-labelledby="exhibition-settings-title"
      className="exhibition-settings"
    >
      <nav aria-label="设置分类" className="exhibition-settings__nav">
        <h1
          className="exhibition-settings__heading"
          id="exhibition-settings-title"
        >
          设置
        </h1>
        {sections.map((item) => (
          <button
            aria-current={section === item.id}
            className={
              'exhibition-settings__nav-item' +
              (section === item.id
                ? ' exhibition-settings__nav-item--active'
                : '')
            }
            key={item.id}
            onClick={() => {
              setSection(item.id);
              setConfirmReset(false);
            }}
            type="button"
          >
            <span className="exhibition-settings__nav-label">{item.label}</span>
            <span className="exhibition-settings__nav-summary">
              {item.summary}
            </span>
          </button>
        ))}
      </nav>

      <div className="exhibition-settings__body">
        {section === 'appearance' ? (
          <section className="exhibition-settings__section">
            <header className="exhibition-settings__section-head">
              <h2>外观与动效</h2>
              <p>固定暖纸浅色主题，所有效果都在本机渲染。</p>
            </header>
            <div className="exhibition-settings__card">
              <div className="exhibition-settings__row">
                <div>
                  <strong>动效偏好</strong>
                  <p>减少动效会关闭呼吸、脉冲与过渡动画。</p>
                </div>
                <div
                  aria-label="动效偏好"
                  className="exhibition-settings__choices"
                  role="group"
                >
                  <button
                    aria-pressed={state.motion === 'system'}
                    className="exhibition-settings__choice"
                    onClick={() => {
                      dispatch({ type: 'SET_MOTION', motion: 'system' });
                    }}
                    type="button"
                  >
                    跟随系统
                  </button>
                  <button
                    aria-pressed={state.motion === 'reduce'}
                    className="exhibition-settings__choice"
                    onClick={() => {
                      dispatch({ type: 'SET_MOTION', motion: 'reduce' });
                    }}
                    type="button"
                  >
                    减少动效
                  </button>
                </div>
              </div>
              <div className="exhibition-settings__row">
                <div>
                  <strong>发送快捷键</strong>
                  <p>决定在输入框里如何发送消息。</p>
                </div>
                <div
                  aria-label="发送快捷键"
                  className="exhibition-settings__choices"
                  role="group"
                >
                  <button
                    aria-pressed={state.sendShortcut === 'ctrl-enter'}
                    className="exhibition-settings__choice"
                    onClick={() => {
                      dispatch({
                        type: 'SET_SEND_SHORTCUT',
                        shortcut: 'ctrl-enter',
                      });
                    }}
                    type="button"
                  >
                    Ctrl+Enter
                  </button>
                  <button
                    aria-pressed={state.sendShortcut === 'enter'}
                    className="exhibition-settings__choice"
                    onClick={() => {
                      dispatch({
                        type: 'SET_SEND_SHORTCUT',
                        shortcut: 'enter',
                      });
                    }}
                    type="button"
                  >
                    Enter
                  </button>
                </div>
              </div>
              <div className="exhibition-settings__row">
                <div>
                  <strong>主题</strong>
                  <p>离线演示固定为暖纸浅色主题，不随系统切换深色。</p>
                </div>
                <span className="exhibition-settings__tag">暖纸浅色</span>
              </div>
            </div>
          </section>
        ) : null}

        {section === 'companion' ? (
          <section className="exhibition-settings__section">
            <header className="exhibition-settings__section-head">
              <h2>桌宠</h2>
              <p>Hazel 只提供陪伴与提示，不表达任务成功、失败或权限。</p>
            </header>
            <div className="exhibition-settings__card">
              <div className="exhibition-settings__row">
                <div>
                  <strong>显示桌宠</strong>
                  <p>关闭后桌宠完全隐藏，不占用界面空间。</p>
                </div>
                <button
                  aria-pressed={state.pet.visible}
                  className="exhibition-settings__switch"
                  onClick={() => {
                    dispatch({ type: 'TOGGLE_PET_VISIBLE' });
                  }}
                  type="button"
                >
                  {state.pet.visible ? '已显示' : '已隐藏'}
                </button>
              </div>
              <div className="exhibition-settings__row">
                <div>
                  <strong>收起状态</strong>
                  <p>收起后只在窗口右侧保留一个小巧的唤醒标签。</p>
                </div>
                <button
                  aria-pressed={state.pet.tucked}
                  className="exhibition-settings__switch"
                  disabled={!state.pet.visible}
                  onClick={() => {
                    dispatch({ type: 'TOGGLE_PET_TUCKED' });
                  }}
                  type="button"
                >
                  {state.pet.tucked ? '已收起' : '展开中'}
                </button>
              </div>
              <div className="exhibition-settings__notice">
                <strong>让位规则</strong>
                <p>
                  输入框聚焦、命令面板或收件箱打开时，桌宠会降低透明度并忽略指针事件，自动让出操作区域，不遮挡关键内容。
                </p>
              </div>
            </div>
          </section>
        ) : null}

        {section === 'sessions' ? (
          <section className="exhibition-settings__section">
            <header className="exhibition-settings__section-head">
              <h2>会话与布局</h2>
              <p>
                {activeSession
                  ? `当前会话布局：${
                      layoutPresets.find(
                        (preset) => preset.id === activeSession.layoutPreset,
                      )?.label ?? '自定义'
                    }`
                  : '打开一个会话后，可以直接切换四套预设布局。'}
              </p>
            </header>
            <div className="exhibition-settings__card">
              <ul className="exhibition-settings__shortcuts">
                {layoutPresets.map((preset) => (
                  <li key={preset.id}>
                    <kbd className="exhibition-kbd">{preset.keys}</kbd>
                    <div>
                      <strong>{preset.label}</strong>
                      <p>{preset.copy}</p>
                    </div>
                  </li>
                ))}
              </ul>
              <p className="exhibition-settings__fineprint">
                布局只改变模块的排列方式，不改变当前会话的内容与执行状态。
              </p>
            </div>
          </section>
        ) : null}

        {section === 'connection' ? (
          <section className="exhibition-settings__section">
            <header className="exhibition-settings__section-head">
              <h2>离线演示引擎</h2>
              <p>受控离线演示引擎 · 零外网连接</p>
            </header>
            <div className="exhibition-settings__card">
              <div className="exhibition-settings__row">
                <div>
                  <strong>连接边界</strong>
                  <p>
                    所有流式输出、工具执行与终端回放都由本地剧本驱动，不发起网络请求，也不启动真实进程。
                  </p>
                </div>
                <span className="exhibition-settings__tag">离线</span>
              </div>
              <div className="exhibition-settings__row exhibition-settings__row--stack">
                <div>
                  <strong>流式播放速度</strong>
                  <p>调整剧本推进节奏，只影响演示播放。</p>
                </div>
                <div
                  aria-label="流式播放速度"
                  className="exhibition-settings__choices"
                  role="group"
                >
                  {speedOptions.map((option) => (
                    <button
                      aria-pressed={state.demoSpeed === option.id}
                      className="exhibition-settings__choice"
                      key={option.id}
                      onClick={() => {
                        dispatch({
                          type: 'SET_DEMO_SPEED',
                          speed: option.id,
                        });
                      }}
                      title={option.copy}
                      type="button"
                    >
                      {option.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </section>
        ) : null}

        {section === 'data' ? (
          <section className="exhibition-settings__section">
            <header className="exhibition-settings__section-head">
              <h2>演示数据管理</h2>
              <p>所有演示数据只保存在本机独立的演示数据目录中。</p>
            </header>
            <div className="exhibition-settings__card">
              <div className="exhibition-settings__row">
                <div>
                  <strong>独立数据目录</strong>
                  <p>
                    演示使用独立的本地数据目录，不写入真实项目路径，也不包含敏感信息。
                  </p>
                </div>
                <span className="exhibition-settings__tag">仅本机</span>
              </div>
              <div className="exhibition-settings__danger">
                <div>
                  <strong>重置所有演示数据与剧本</strong>
                  <p>
                    会把工作区、会话、剧本进度与桌宠状态恢复到初始状态，此操作只影响演示数据。
                  </p>
                </div>
                {confirmReset ? (
                  <div className="exhibition-settings__confirm">
                    <span>确定要重置全部演示数据吗？</span>
                    <button
                      className="exhibition-quiet-button"
                      onClick={() => {
                        setConfirmReset(false);
                      }}
                      type="button"
                    >
                      取消
                    </button>
                    <button
                      className="exhibition-danger-button"
                      onClick={() => {
                        dispatch({ type: 'RESET_ALL' });
                        setConfirmReset(false);
                      }}
                      type="button"
                    >
                      确认重置
                    </button>
                  </div>
                ) : (
                  <button
                    className="exhibition-danger-button"
                    onClick={() => {
                      setConfirmReset(true);
                    }}
                    type="button"
                  >
                    重置所有演示数据与剧本
                  </button>
                )}
              </div>
            </div>
          </section>
        ) : null}

        {section === 'about' ? (
          <section className="exhibition-settings__section">
            <header className="exhibition-settings__section-head">
              <h2>关于</h2>
              <p>Pioneer 模块化智能体交互系统（离线演示构建）</p>
            </header>
            <div className="exhibition-settings__card">
              <div className="exhibition-settings__about">
                <strong>Pioneer · 离线演示</strong>
                <p>
                  这是一个面向展台演示的离线构建：用模块化工作区承载会话、上下文、改动、预览、交付与受限终端，展示从提问到交付的完整交互闭环。
                </p>
                <p className="exhibition-settings__fineprint">
                  界面内的工作区、路径与数据均为虚构内容，仅用于演示，不代表真实项目。
                </p>
              </div>
            </div>
          </section>
        ) : null}
      </div>
    </section>
  );
}
