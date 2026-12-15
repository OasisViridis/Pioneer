import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from 'react';

import type { CatalogWarning } from '../../shared/contracts/catalog';
import type {
  SettingsPreferences,
  SettingsSnapshot,
  SettingsWarning,
} from '../../shared/contracts/settings';
import { useSettings, type SettingsResetStatus } from '../hooks/use-settings';
import { CatalogNotice } from './CatalogNotice';
import { PermissionCard, type PermissionCardState } from './PermissionCard';
import '../styles/settings.css';

const permissionPreviewStates: PermissionCardState[] = [
  'Awaiting',
  'Denied',
  'Expired',
  'Approved',
];

const SHORTCUT_REFERENCE: readonly { label: string; keys: string }[] = [
  { label: '命令面板', keys: 'Ctrl + K' },
  { label: '收起 / 展开侧栏', keys: 'Ctrl + B' },
  { label: '展开 / 收起检查器', keys: 'Ctrl + I' },
  { label: '返回主页', keys: 'Alt + 0' },
  { label: '历史后退 / 前进', keys: 'Alt + ← / →' },
  { label: '打开 / 关闭设置', keys: 'Alt + ,' },
  { label: '授权决策（允许 / 拒绝 / 退回）', keys: 'Y / N / Esc' },
];

type SettingsCategoryId =
  'appearance' | 'companion' | 'sessions' | 'connection' | 'data' | 'about';

const categories: readonly { id: SettingsCategoryId; label: string }[] = [
  { id: 'appearance', label: '外观与动效' },
  { id: 'companion', label: '桌宠' },
  { id: 'sessions', label: '会话与布局' },
  { id: 'connection', label: '连接' },
  { id: 'data', label: '演示数据与本地数据' },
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
  disabled,
  label,
  onChange,
}: {
  checked: boolean;
  disabled: boolean;
  label: string;
  onChange: (checked: boolean) => void;
}): React.JSX.Element {
  return (
    <button
      aria-checked={checked}
      aria-label={label}
      className="settings-switch"
      disabled={disabled}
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
  disabled,
  label,
  name,
  onChange,
  options,
  value,
}: {
  disabled: boolean;
  label: string;
  name: string;
  onChange: (value: T) => void;
  options: readonly { value: T; label: string }[];
  value: T;
}): React.JSX.Element {
  return (
    <fieldset className="settings-seg" disabled={disabled}>
      <legend className="sr-only">{label}</legend>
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

function SettingsWarningNotice({
  warning,
}: {
  warning: SettingsWarning;
}): React.JSX.Element {
  return (
    <section className="settings-warning" role="alert">
      <h2>设置文件需要恢复</h2>
      {warning.code === 'CORRUPT_RECORD' ? (
        <p>
          设置文件不是有效的 JSON 或格式不符合当前 schema。Pioneer
          已先保存原始记录，再使用默认偏好，没有静默覆盖它。
        </p>
      ) : null}
      {warning.code === 'BACKUP_FAILED' ? (
        <p>
          设置文件损坏，并且无法创建备份。为避免覆盖原记录，本次写入已暂停；请检查文件权限后重试或重置。
        </p>
      ) : null}
      {warning.code === 'READ_FAILED' ? (
        <p>
          无法读取设置文件，原记录未被改动。本次写入已暂停；请检查文件权限后重试。
        </p>
      ) : null}
      {warning.backupPath === null ? null : (
        <p className="path-text">备份位置：{warning.backupPath}</p>
      )}
    </section>
  );
}

interface CategoriesProps {
  snapshot: SettingsSnapshot;
  preferences: SettingsPreferences;
  updatePreferences: (patch: Partial<SettingsPreferences>) => void;
  resetStatus: SettingsResetStatus;
  resetError: string | null;
  resetBackupPath: string | null;
  resetPreferences: () => Promise<void>;
}

function SettingsCategories({
  snapshot,
  preferences,
  updatePreferences,
  resetStatus,
  resetError,
  resetBackupPath,
  resetPreferences,
}: CategoriesProps): React.JSX.Element {
  const [category, setCategory] = useState<SettingsCategoryId>('appearance');
  const [confirmingReset, setConfirmingReset] = useState(false);
  const navRefs = useRef(new Map<SettingsCategoryId, HTMLButtonElement>());
  const resetConfirmRef = useRef<HTMLButtonElement>(null);
  const disabled = resetStatus === 'resetting';

  useEffect(() => {
    if (confirmingReset) resetConfirmRef.current?.focus();
  }, [confirmingReset]);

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

  const data = snapshot.data;
  const executor = snapshot.executor;

  return (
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
            description="“减少”会停用脉冲、浮动与过渡；系统已开启“减少动态效果”时始终遵从系统。"
            title="动效"
          >
            <Segmented
              disabled={disabled}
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
            description="默认 Ctrl+Enter 发送，避免输入法选词时误发。"
            title="发送方式"
          >
            <Segmented
              disabled={disabled}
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
            description="浅色纸面是当前唯一实现的主题；深色主题尚未实现，本页不提供假开关。"
            title="主题"
          >
            <p className="settings-static">浅色（固定）</p>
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
            description="这个偏好会真实保存。桌宠宿主尚未实现（#28），所以不会显示预览，也不会表达运行或成功状态。"
            title="显示桌宠"
          >
            <SettingsSwitch
              checked={preferences.companionVisible}
              disabled={disabled}
              label="显示桌宠"
              onChange={(checked) => {
                updatePreferences({ companionVisible: checked });
              }}
            />
          </SettingsRow>
          <SettingsRow
            description="宿主实现后，拖动过的位置会在下次打开时恢复；关闭则回到右下角。当前不显示桌宠，因此没有位置可记。"
            title="记住位置"
          >
            <SettingsSwitch
              checked={preferences.companionRememberPosition}
              disabled={disabled}
              label="记住位置"
              onChange={(checked) => {
                updatePreferences({ companionRememberPosition: checked });
              }}
            />
          </SettingsRow>
          <p className="settings-callout">
            桌宠宿主未安装（#28）。此页只保存偏好，不提供假桌宠、假动画或状态预览。
          </p>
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
            description="关闭后，下次启动只恢复 Library；会话本身不受影响，仍可从工作区首页与最近会话打开。"
            title="启动时恢复标签"
          >
            <SettingsSwitch
              checked={preferences.restoreTabs}
              disabled={disabled}
              label="启动时恢复标签"
              onChange={(checked) => {
                updatePreferences({ restoreTabs: checked });
              }}
            />
          </SettingsRow>
          <SettingsRow
            description="每个会话的拆分、分组、大小与关闭记录随该会话保存；新结果只在对话里提示，不会自动打开、切换或重排面板。"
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
            description="只报告本次启动实际装配的执行器；设置页不会主动探测网络，也不会把“已配置”写成“已连接”。"
            title="本机执行器"
          >
            <span
              className={`settings-badge ${executor.available ? 'settings-badge--ok' : 'settings-badge--bad'}`}
            >
              {executor.available ? '已配置' : '不可用'}
            </span>
          </SettingsRow>
          <SettingsRow title="执行器类型">
            <span className="settings-static">
              {executor.kind === 'pi'
                ? 'Pi Agent Harness'
                : '受控测试适配器（仅开发/E2E）'}
            </span>
          </SettingsRow>
          <SettingsRow title="模型">
            <span className="settings-static">
              {executor.modelName ?? '未配置'}
            </span>
          </SettingsRow>
          {executor.reason === null ? (
            <p className="settings-callout">
              已配置不等于已验证在线。真实运行结果以 Run 状态与日志为准。
            </p>
          ) : (
            <p className="settings-callout" role="status">
              不可用原因：{executor.reason}
            </p>
          )}
          <p className="settings-callout">
            演示模式与模拟速度不进入产品视图；测试异常注入只存在于 E2E
            seam，不会在此打开。
          </p>
        </section>

        <section
          aria-labelledby="settings-tab-data"
          className="settings-panel"
          hidden={category !== 'data'}
          id="settings-panel-data"
          role="tabpanel"
          tabIndex={0}
        >
          <p className="settings-callout">
            产品构建不包含演示模式或演示数据；展览构建的种子数据只存在于独立的展览数据目录，不进入产品。下面列出的都是真实本地文件。
          </p>
          <dl className="settings-facts">
            <div>
              <dt>数据目录</dt>
              <dd className="path-text">{data.directory}</dd>
            </div>
            <div>
              <dt>设置文件</dt>
              <dd className="path-text">{data.settingsFile}</dd>
            </div>
            <div>
              <dt>会话状态</dt>
              <dd className="path-text">{data.sessionStateFile}</dd>
            </div>
            <div>
              <dt>设置键</dt>
              <dd>
                <ul className="settings-key-list">
                  {data.settingsKeys.map((key) => (
                    <li key={key}>
                      <code>{key}</code>
                    </li>
                  ))}
                </ul>
              </dd>
            </div>
            <div>
              <dt>备份文件</dt>
              <dd>
                {data.backupFiles.length === 0 ? (
                  '暂无坏档或重置备份'
                ) : (
                  <ul className="settings-key-list">
                    {data.backupFiles.map((name) => (
                      <li key={name}>
                        <code>{name}</code>
                      </li>
                    ))}
                  </ul>
                )}
              </dd>
            </div>
          </dl>
          <p className="settings-callout">
            如果设置文件损坏，Pioneer 会先把原文件重命名为带时间戳的
            <code> .corrupt-* </code>
            备份，再使用默认偏好；不会静默覆盖原始记录。
          </p>
          <div className="settings-reset">
            <h3>重置本地偏好</h3>
            <p>
              重置只会把本页偏好恢复为默认值，并先备份当前设置文件；已有的
              <code>.corrupt-*</code> 坏档备份不会被删除；会话记录与
              <code>pioneer-session-state.json</code> 不会被删除。
            </p>
            {resetStatus === 'done' ? (
              <p className="settings-reset__result" role="status">
                已备份并重置。
                {resetBackupPath === null
                  ? '重置前没有可备份的设置文件；已有 .corrupt-* 坏档备份不会被删除。'
                  : `备份：${resetBackupPath}`}
              </p>
            ) : null}
            {resetStatus === 'resetting' ? (
              <p role="status">正在备份并重置…</p>
            ) : null}
            {resetError === null ? null : (
              <p className="settings-reset__error" role="alert">
                {resetError}
              </p>
            )}
            {confirmingReset ? (
              <div
                aria-describedby="settings-reset-description"
                aria-labelledby="settings-reset-title"
                className="settings-confirm"
                onKeyDown={(event) => {
                  if (event.key === 'Escape') {
                    event.stopPropagation();
                    setConfirmingReset(false);
                  }
                }}
                role="alertdialog"
              >
                <h4 id="settings-reset-title">确认重置本地偏好？</h4>
                <p id="settings-reset-description">
                  将先把当前设置备份为带时间戳的文件，再恢复默认偏好。会话记录不会删除，也不会改动会话状态文件。
                </p>
                <div className="settings-confirm__actions">
                  <button
                    className="button settings-danger"
                    disabled={resetStatus === 'resetting'}
                    onClick={() => {
                      setConfirmingReset(false);
                      void resetPreferences();
                    }}
                    ref={resetConfirmRef}
                    type="button"
                  >
                    备份并重置
                  </button>
                  <button
                    className="button"
                    onClick={() => {
                      setConfirmingReset(false);
                    }}
                    type="button"
                  >
                    取消
                  </button>
                </div>
              </div>
            ) : (
              <button
                className="button settings-danger"
                disabled={disabled}
                onClick={() => {
                  setConfirmingReset(true);
                }}
                type="button"
              >
                重置本地偏好…
              </button>
            )}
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
              <dd>{snapshot.app.version}</dd>
            </div>
            <div>
              <dt>构建模式</dt>
              <dd>
                {snapshot.app.buildMode === 'production'
                  ? '生产构建'
                  : '开发构建'}
                {snapshot.app.isPackaged ? ' · 已打包' : ' · 源码启动'}
              </dd>
            </div>
            <div>
              <dt>设计基线</dt>
              <dd>Pioneer V22 · docs/design/pioneer-v22</dd>
            </div>
          </dl>
          <p className="settings-callout">
            快捷键：标签使用 Alt 组合（如 Alt+W 关闭）；编辑器使用
            Ctrl/Cmd+Enter
            或设置中的发送键。设置页不提供演示模式或设计说明入口。
          </p>
        </section>
      </div>
    </div>
  );
}

export interface SettingsViewProps {
  rootPath: string | null;
  chooseRoot: () => Promise<void>;
  error: string | null;
  stale: boolean;
  warnings: CatalogWarning[];
  busy: boolean;
}

export function SettingsView({
  rootPath,
  chooseRoot,
  error,
  stale,
  warnings,
  busy,
}: SettingsViewProps): React.JSX.Element {
  const settings = useSettings();
  const saveCopy =
    settings.saveStatus === 'saving'
      ? '正在保存设置…'
      : settings.saveStatus === 'saved'
        ? '设置已保存到本机'
        : settings.saveStatus === 'error'
          ? '设置尚未保存'
          : '';
  return (
    <section
      aria-busy={busy}
      aria-labelledby="settings-title"
      className="settings-view"
    >
      <header className="settings-header">
        <div>
          <p className="eyebrow">本机偏好</p>
          <h1 id="settings-title">设置</h1>
        </div>
        <p aria-live="polite" className="settings-save-status" role="status">
          {saveCopy}
        </p>
      </header>
      <CatalogNotice error={error} stale={stale} warnings={warnings} />
      <section
        aria-labelledby="settings-workspace-title"
        className="settings-workspace"
      >
        <div>
          <h2 id="settings-workspace-title">工作区扫描根</h2>
          <p className="path-text">{rootPath ?? '尚未选择工作区'}</p>
        </div>
        <button
          className="button"
          disabled={busy}
          onClick={() => void chooseRoot()}
          type="button"
        >
          Change workspace
        </button>
      </section>
      {busy ? (
        <p aria-live="polite" role="status">
          Changing workspace…
        </p>
      ) : null}
      {settings.phase === 'loading' ? (
        <p aria-live="polite" role="status">
          正在读取本机设置…
        </p>
      ) : null}
      {settings.phase === 'error' ? (
        <div className="settings-error" role="alert">
          <p>{settings.loadError ?? '无法读取设置文件。'}</p>
          <button className="button" onClick={settings.retryLoad} type="button">
            重试读取设置
          </button>
        </div>
      ) : null}
      {settings.saveStatus === 'error' ? (
        <div className="settings-error" role="alert">
          <p>{settings.saveError ?? '设置尚未保存到本机。'}</p>
          <button className="button" onClick={settings.retrySave} type="button">
            重试保存设置
          </button>
        </div>
      ) : null}
      {settings.snapshot !== null && settings.snapshot.warning !== null ? (
        <SettingsWarningNotice warning={settings.snapshot.warning} />
      ) : null}
      {settings.snapshot !== null && settings.preferences !== null ? (
        <SettingsCategories
          preferences={settings.preferences}
          resetBackupPath={settings.resetBackupPath}
          resetError={settings.resetError}
          resetPreferences={settings.resetPreferences}
          resetStatus={settings.resetStatus}
          snapshot={settings.snapshot}
          updatePreferences={settings.updatePreferences}
        />
      ) : null}
      <section
        aria-labelledby="settings-shortcuts-title"
        className="settings-shortcuts"
      >
        <div className="settings-shortcuts__head">
          <h2 id="settings-shortcuts-title">快捷键速览</h2>
          <span className="settings-shortcuts__hint">
            全局导航与对话快捷键（中文输入法选词期间自动屏蔽）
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
      <section
        aria-labelledby="settings-permission-title"
        className="settings-permission-preview"
      >
        <h2 id="settings-permission-title">Permission Card · design preview</h2>
        <p>
          Read-only visual review of the four reviewed states. These controls do
          not grant, record or infer a permission.
        </p>
        <div className="settings-permission-preview__grid">
          {permissionPreviewStates.map((state) => (
            <PermissionCard
              key={state}
              disabled
              expiry="时效：仅此一次；目标变更或超时即失效"
              note="设计示例 · 尚未接入 · 不具授权效力"
              operation="对象：毕业项目的设计文档"
              recipient="接收方：本地示例运行器；不外发"
              scope={
                '路径：D:/Project/Pioneer/docs\n权限：只读；不写入、不执行命令'
              }
              state={state}
            />
          ))}
        </div>
      </section>
    </section>
  );
}
