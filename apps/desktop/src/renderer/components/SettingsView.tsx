import {
  useEffect,
  useId,
  useRef,
  useState,
  useSyncExternalStore,
  type KeyboardEvent,
  type ReactNode,
} from 'react';

import type { DesktopAppInfo } from '../../shared/contracts/desktop-bridge';
import { SETTINGS_PREFERENCE_KEYS } from '../../shared/contracts/settings';
import type { WirePairingResult } from '../client/pioneer-server-client';
import type { UseSettingsResult } from '../hooks/use-settings';
import { pioneerStore } from '../state/pioneer-store';
import { PermissionCard, type PermissionCardState } from './PermissionCard';
import '../styles/settings.css';

const PERMISSION_PREVIEW_HASH = '#design-preview=permission-card';

const permissionPreviewStates: PermissionCardState[] = [
  'Awaiting',
  'Denied',
  'Expired',
  'Approved',
];

function isPermissionPreviewHash(): boolean {
  return (
    typeof window !== 'undefined' &&
    window.location.hash === PERMISSION_PREVIEW_HASH
  );
}

const SHORTCUT_REFERENCE: readonly { label: string; keys: string }[] = [
  { label: '命令面板', keys: 'Ctrl + K' },
  { label: '收起 / 展开侧栏', keys: 'Ctrl + B' },
  { label: '展开 / 收起检查器', keys: 'Ctrl + I' },
  { label: '展开 / 收起工作区终端', keys: 'Ctrl + J' },
  { label: '返回主页', keys: 'Alt + 0' },
  { label: '历史后退 / 前进', keys: 'Alt + ← / →' },
  { label: '关闭当前线程标签', keys: 'Alt + W' },
  { label: '重新打开最近关闭', keys: 'Alt + Shift + T' },
  { label: '内联重命名', keys: 'F2' },
  { label: '打开 / 关闭设置', keys: 'Alt + ,' },
  { label: '授权决策（允许 / 拒绝 / 退回）', keys: 'Y / N / Esc' },
];

type SettingsCategoryId =
  'appearance' | 'companion' | 'sessions' | 'connection' | 'data' | 'about';

const categories: readonly { id: SettingsCategoryId; label: string }[] = [
  { id: 'appearance', label: '外观与动效' },
  { id: 'companion', label: '桌宠' },
  { id: 'sessions', label: '会话与布局' },
  { id: 'connection', label: '连接与驱动' },
  { id: 'data', label: '本地数据' },
  { id: 'about', label: '关于' },
];

function SettingsRow({
  title,
  description,
  children,
}: {
  title: string;
  description?: ReactNode;
  children: ReactNode;
}): React.JSX.Element {
  return (
    <div className="settings-row">
      <div className="settings-row__copy">
        <h3>{title}</h3>
        {description === undefined ? null : <p>{description}</p>}
      </div>
      <div className="settings-row__control">{children}</div>
    </div>
  );
}

function SettingsSwitch({
  checked,
  label,
  onChange,
}: {
  checked: boolean;
  label: string;
  onChange: (checked: boolean) => void;
}): React.JSX.Element {
  return (
    <button
      aria-checked={checked}
      aria-label={label}
      className="settings-switch"
      onClick={() => {
        onChange(!checked);
      }}
      role="switch"
      type="button"
    >
      <span aria-hidden="true" className="settings-switch__track">
        <span className="settings-switch__thumb" />
      </span>
      <span aria-hidden="true" className="settings-switch__state">
        {checked ? '开' : '关'}
      </span>
    </button>
  );
}

function Segmented<T extends string>({
  label,
  name,
  onChange,
  options,
  value,
}: {
  label: string;
  name: string;
  onChange: (value: T) => void;
  options: readonly { value: T; label: string }[];
  value: T;
}): React.JSX.Element {
  const legendId = useId();
  return (
    <fieldset
      aria-labelledby={legendId}
      className="settings-seg"
      role="radiogroup"
    >
      <legend className="sr-only" id={legendId}>
        {label}
      </legend>
      {options.map((option) => (
        <label className="settings-seg__option" key={option.value}>
          <input
            checked={value === option.value}
            name={name}
            onChange={() => {
              onChange(option.value);
            }}
            type="radio"
            value={option.value}
          />
          <span>
            {option.label}
            {value === option.value ? (
              <span aria-hidden="true" className="settings-seg__check">
                ✓
              </span>
            ) : null}
          </span>
        </label>
      ))}
    </fieldset>
  );
}

function isLoopbackUrl(rawUrl: string): boolean {
  try {
    const { hostname } = new URL(rawUrl);
    return (
      hostname === '127.0.0.1' ||
      hostname === 'localhost' ||
      hostname === '[::1]' ||
      hostname === '::1'
    );
  } catch {
    return false;
  }
}

export interface SettingsViewProps {
  settings: UseSettingsResult;
}

export function SettingsView({
  settings,
}: SettingsViewProps): React.JSX.Element {
  const [category, setCategory] = useState<SettingsCategoryId>('appearance');
  const [appInfo, setAppInfo] = useState<DesktopAppInfo | null>(null);
  const [pairing, setPairing] = useState<WirePairingResult | null>(null);
  const [pairingError, setPairingError] = useState<string | null>(null);
  const [pairingBusy, setPairingBusy] = useState(false);
  const [showPermissionPreview, setShowPermissionPreview] = useState(
    isPermissionPreviewHash,
  );
  const navRefs = useRef(new Map<SettingsCategoryId, HTMLButtonElement>());

  const snapshot = useSyncExternalStore(
    pioneerStore.subscribe,
    pioneerStore.getSnapshot,
  );

  useEffect(() => {
    if (!window.pioneerDesktop) return;
    void window.pioneerDesktop
      .getAppInfo()
      .then((info) => {
        setAppInfo(info);
      })
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    const onHashChange = (): void => {
      setShowPermissionPreview(isPermissionPreviewHash());
    };
    onHashChange();
    window.addEventListener('hashchange', onHashChange);
    return () => {
      window.removeEventListener('hashchange', onHashChange);
    };
  }, []);

  const onNavKeyDown = (
    event: KeyboardEvent<HTMLButtonElement>,
    current: SettingsCategoryId,
  ): void => {
    const index = categories.findIndex((item) => item.id === current);
    let nextIndex: number | undefined;
    if (event.key === 'ArrowDown' || event.key === 'ArrowRight') {
      nextIndex = (index + 1) % categories.length;
    } else if (event.key === 'ArrowUp' || event.key === 'ArrowLeft') {
      nextIndex = (index - 1 + categories.length) % categories.length;
    } else if (event.key === 'Home') {
      nextIndex = 0;
    } else if (event.key === 'End') {
      nextIndex = categories.length - 1;
    }
    const next = nextIndex === undefined ? undefined : categories[nextIndex];
    if (next === undefined) return;
    event.preventDefault();
    setCategory(next.id);
    navRefs.current.get(next.id)?.focus();
  };

  const mintPairing = async (): Promise<void> => {
    setPairingBusy(true);
    setPairingError(null);
    try {
      const result = await pioneerStore.client.mintPairingToken('Pioneer Web');
      setPairing(result);
    } catch (error: unknown) {
      setPairingError(
        error instanceof Error ? error.message : '生成配对码失败',
      );
    } finally {
      setPairingBusy(false);
    }
  };

  const { preferences, updatePreferences, resetPreferences, saveStatus } =
    settings;
  const isLoopbackConnection =
    snapshot.connection !== null &&
    isLoopbackUrl(snapshot.connection.httpBaseUrl);

  return (
    <section aria-labelledby="settings-title" className="settings-view">
      <header className="settings-header">
        <div>
          <h1 id="settings-title">设置</h1>
        </div>
        <p aria-live="polite" className="settings-save-status" role="status">
          {saveStatus === 'saved' ? '已保存' : ''}
        </p>
      </header>

      <div className="settings-layout">
        <nav
          aria-label="设置分类"
          aria-orientation="vertical"
          className="settings-nav"
          role="tablist"
        >
          {categories.map((item) => {
            const selected = item.id === category;
            return (
              <button
                aria-controls={`settings-panel-${item.id}`}
                aria-selected={selected}
                className="settings-nav__tab"
                id={`settings-tab-${item.id}`}
                key={item.id}
                onClick={() => {
                  setCategory(item.id);
                }}
                onKeyDown={(event) => {
                  onNavKeyDown(event, item.id);
                }}
                ref={(node) => {
                  if (node === null) navRefs.current.delete(item.id);
                  else navRefs.current.set(item.id, node);
                }}
                role="tab"
                tabIndex={selected ? 0 : -1}
                type="button"
              >
                {item.label}
              </button>
            );
          })}
        </nav>

        <div className="settings-panels">
          <section
            aria-labelledby="settings-tab-appearance"
            className="settings-panel"
            hidden={category !== 'appearance'}
            id="settings-panel-appearance"
            role="tabpanel"
            tabIndex={0}
          >
            <SettingsRow
              description="“减少”会停用脉冲、浮动与过渡效果；系统开启减少动效时自动跟随。"
              title="动效"
            >
              <Segmented
                label="动效"
                name="settings-motion"
                onChange={(value) => {
                  updatePreferences({ motion: value });
                }}
                options={[
                  { value: 'system', label: '跟随系统' },
                  { value: 'reduce', label: '减少' },
                ]}
                value={preferences.motion}
              />
            </SettingsRow>
            <SettingsRow
              description="选择在输入框中发送任务的快捷键。"
              title="发送方式"
            >
              <Segmented
                label="发送方式"
                name="settings-send-shortcut"
                onChange={(value) => {
                  updatePreferences({ sendShortcut: value });
                }}
                options={[
                  { value: 'ctrl-enter', label: 'Ctrl+Enter' },
                  { value: 'enter', label: 'Enter' },
                ]}
                value={preferences.sendShortcut}
              />
            </SettingsRow>
            <SettingsRow
              description="切换工作区外观；“跟随系统”自动响应系统深浅色。"
              title="外观主题"
            >
              <Segmented
                label="外观主题"
                name="settings-theme"
                onChange={(value) => {
                  updatePreferences({ theme: value });
                }}
                options={[
                  { value: 'light', label: '浅色' },
                  { value: 'dark', label: '深色' },
                  { value: 'system', label: '跟随系统' },
                ]}
                value={preferences.theme}
              />
            </SettingsRow>
          </section>

          <section
            aria-labelledby="settings-tab-companion"
            className="settings-panel"
            hidden={category !== 'companion'}
            id="settings-panel-companion"
            role="tabpanel"
            tabIndex={0}
          >
            <SettingsRow
              description="桌宠功能开发中，此项仅保存偏好设置。"
              title="显示桌宠"
            >
              <SettingsSwitch
                checked={preferences.companionVisible}
                label="显示桌宠"
                onChange={(checked) => {
                  updatePreferences({ companionVisible: checked });
                }}
              />
            </SettingsRow>
            <SettingsRow
              description="记录桌宠在屏幕上的上次停留位置。"
              title="记住位置"
            >
              <SettingsSwitch
                checked={preferences.companionRememberPosition}
                label="记住位置"
                onChange={(checked) => {
                  updatePreferences({ companionRememberPosition: checked });
                }}
              />
            </SettingsRow>
          </section>

          <section
            aria-labelledby="settings-tab-sessions"
            className="settings-panel"
            hidden={category !== 'sessions'}
            id="settings-panel-sessions"
            role="tabpanel"
            tabIndex={0}
          >
            <SettingsRow
              description="关闭后，下次启动将打开主页；历史线程保存在 @pioneer/server SQLite 中。"
              title="启动时恢复标签"
            >
              <SettingsSwitch
                checked={preferences.restoreTabs}
                label="启动时恢复标签"
                onChange={(checked) => {
                  updatePreferences({ restoreTabs: checked });
                }}
              />
            </SettingsRow>
            <SettingsRow
              description="每个线程独立保存检查器分栏与宽度比例。"
              title="每个会话的布局"
            >
              <p className="settings-static">始终开启</p>
            </SettingsRow>
          </section>

          <section
            aria-labelledby="settings-tab-connection"
            className="settings-panel"
            hidden={category !== 'connection'}
            id="settings-panel-connection"
            role="tabpanel"
            tabIndex={0}
          >
            <SettingsRow
              description="当前已连接的控制面服务地址与 WebSocket 状态。"
              title="控制面服务 (@pioneer/server)"
            >
              <span
                className={`settings-badge ${
                  snapshot.connectionStatus === 'connected'
                    ? 'settings-badge--ok'
                    : 'settings-badge--bad'
                }`}
              >
                {snapshot.connectionStatus === 'connected'
                  ? '已连接'
                  : '未连接'}
              </span>
            </SettingsRow>
            <dl className="settings-facts">
              <div>
                <dt>服务地址</dt>
                <dd className="path-text">
                  {snapshot.connection?.httpBaseUrl ?? '未连接'}
                </dd>
              </div>
              <div>
                <dt>环境 ID</dt>
                <dd className="path-text">
                  {snapshot.connection?.environmentId ?? '—'}
                </dd>
              </div>
            </dl>

            <SettingsRow
              description="为浏览器或手机端生成一次性配对令牌，共享当前控制面与线程状态。"
              title="跨端访问配对"
            >
              <button
                type="button"
                className="button"
                disabled={pairingBusy || snapshot.connection === null}
                onClick={() => void mintPairing()}
              >
                {pairingBusy ? '生成中…' : '生成配对码'}
              </button>
            </SettingsRow>

            {pairingError ? (
              <p role="alert" className="form-error">
                {pairingError}
              </p>
            ) : null}

            {pairing !== null && snapshot.connection !== null ? (
              <div className="settings-callout" role="status">
                <p className="settings-callout__summary">
                  配对令牌：<code>{pairing.credential}</code>
                </p>
                <p className="settings-callout__next path-text">
                  {isLoopbackConnection ? '本机浏览器地址：' : '浏览器地址：'}
                  {snapshot.connection.httpBaseUrl}/#token={pairing.credential}
                </p>
                {isLoopbackConnection ? (
                  <p className="settings-callout__next">
                    当前仅监听本机回环地址；跨设备远程访问需通过局域网或
                    Tailscale 绑定地址启动服务端。
                  </p>
                ) : null}
              </div>
            ) : null}

            <div className="settings-reset">
              <h3>已探测驱动（{String(snapshot.providers.length)}）</h3>
              <dl className="settings-facts">
                {snapshot.providers.map((provider) => (
                  <div key={provider.instanceId}>
                    <dt>
                      {provider.displayName} ({provider.driver})
                    </dt>
                    <dd>
                      {provider.status === 'ready'
                        ? '已就绪'
                        : provider.installed
                          ? '待登录或配置'
                          : '未安装 CLI'}
                      {' · '}
                      {String(provider.models.length)} 个模型
                      {provider.version ? ` · v${provider.version}` : ''}
                    </dd>
                  </div>
                ))}
              </dl>
            </div>
          </section>

          <section
            aria-labelledby="settings-tab-data"
            className="settings-panel"
            hidden={category !== 'data'}
            id="settings-panel-data"
            role="tabpanel"
            tabIndex={0}
          >
            <dl className="settings-facts">
              <div>
                <dt>数据目录</dt>
                <dd className="path-text">
                  {appInfo?.userDataDir ?? '浏览器本地存储'}
                </dd>
              </div>
              <div>
                <dt>线程数据库</dt>
                <dd className="path-text">server/userdata/statev2.sqlite</dd>
              </div>
              <div>
                <dt>偏好键</dt>
                <dd>
                  <ul className="settings-key-list">
                    {SETTINGS_PREFERENCE_KEYS.map((key) => (
                      <li key={key}>
                        <code>{key}</code>
                      </li>
                    ))}
                  </ul>
                </dd>
              </div>
            </dl>
            <div className="settings-reset">
              <h3>重置本地偏好</h3>
              <p>恢复界面默认外观与快捷键设置，不影响服务端线程与项目数据。</p>
              <button
                className="button settings-danger"
                onClick={resetPreferences}
                type="button"
              >
                重置本地偏好
              </button>
            </div>
          </section>

          <section
            aria-labelledby="settings-tab-about"
            className="settings-panel"
            hidden={category !== 'about'}
            id="settings-panel-about"
            role="tabpanel"
            tabIndex={0}
          >
            <dl className="settings-facts">
              <div>
                <dt>版本</dt>
                <dd>{appInfo?.version ?? '0.1.0-web'}</dd>
              </div>
              <div>
                <dt>运行形态</dt>
                <dd>
                  {window.pioneerDesktop
                    ? appInfo?.isPackaged
                      ? 'Electron 桌面端（已打包）'
                      : 'Electron 桌面端（源码启动）'
                    : '浏览器 Web 客户端'}
                </dd>
              </div>
              <div>
                <dt>设计基线</dt>
                <dd>Pioneer V22</dd>
              </div>
              <div>
                <dt>控制面底座</dt>
                <dd>@pioneer/server（T3 Code MIT Core + Effect 4 + SQLite）</dd>
              </div>
            </dl>
          </section>
        </div>
      </div>

      <section
        aria-labelledby="settings-shortcuts-title"
        className="settings-shortcuts"
      >
        <div className="settings-shortcuts__head">
          <h2 id="settings-shortcuts-title">快捷键速览</h2>
          <span className="settings-shortcuts__hint">
            支持全局导航，输入法选词时自动忽略
          </span>
        </div>
        <ul className="settings-shortcuts__grid">
          {SHORTCUT_REFERENCE.map((item) => (
            <li key={item.label} className="settings-shortcuts__item">
              <span>{item.label}</span>
              <kbd className="v22-kbd">{item.keys}</kbd>
            </li>
          ))}
        </ul>
      </section>

      {showPermissionPreview ? (
        <section
          aria-labelledby="settings-permission-preview-title"
          className="settings-permission-preview"
        >
          <h2 id="settings-permission-preview-title">权限卡 · 设计预览</h2>
          <div className="settings-permission-preview__grid">
            {permissionPreviewStates.map((state) => (
              <PermissionCard
                key={state}
                operation="对象：毕业项目的设计文档"
                scope={
                  '路径：D:/Project/Pioneer/docs\n权限：只读；不写入、不执行命令'
                }
                recipient="接收方：本地示例运行器；不外发"
                expiry="时效：仅此一次；目标变更或超时即失效"
                state={state}
                note="设计预览 · 仅作展示"
                disabled
              />
            ))}
          </div>
        </section>
      ) : null}
    </section>
  );
}
