import {
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from 'react';

import type { CatalogWarning } from '../../shared/contracts/catalog';
import {
  DIAGNOSTIC_CATEGORY_LABELS,
  sanitizeDiagnosticText,
  sanitizeExecutorDiagnostic,
} from '../../shared/contracts/runtime-diagnostics';
import type {
  SettingsPreferences,
  SettingsSnapshot,
  SettingsWarning,
} from '../../shared/contracts/settings';
import {
  type SettingsResetStatus,
  type UseSettingsResult,
} from '../hooks/use-settings';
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
  { id: 'connection', label: '连接' },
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
  const legendId = useId();
  return (
    <fieldset
      aria-labelledby={legendId}
      className="settings-seg"
      disabled={disabled}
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

function SettingsWarningNotice({
  warning,
}: {
  warning: SettingsWarning;
}): React.JSX.Element {
  return (
    <section className="settings-warning" role="alert">
      <h2>设置文件需要恢复</h2>
      {warning.code === 'CORRUPT_RECORD' ? (
        <p>设置文件格式异常，已保留原文件备份并恢复默认设置。</p>
      ) : null}
      {warning.code === 'BACKUP_FAILED' ? (
        <p>设置文件异常且备份失败，请检查文件权限后重试或重置。</p>
      ) : null}
      {warning.code === 'READ_FAILED' ? (
        <p>读取设置文件失败，请检查文件权限后重试。</p>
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
  const resetTriggerRef = useRef<HTMLButtonElement>(null);
  const resetResultRef = useRef<HTMLParagraphElement>(null);
  const resetStatusRef = useRef<HTMLParagraphElement>(null);
  const resetErrorRef = useRef<HTMLParagraphElement>(null);
  const restoreResetFocusRef = useRef(false);
  const pendingResetFocusRef = useRef(false);
  const disabled = resetStatus === 'resetting';

  useEffect(() => {
    if (confirmingReset) {
      resetConfirmRef.current?.focus();
    } else if (restoreResetFocusRef.current) {
      restoreResetFocusRef.current = false;
      resetTriggerRef.current?.focus();
    }
  }, [confirmingReset]);

  useEffect(() => {
    if (!pendingResetFocusRef.current || confirmingReset) return;
    if (resetStatus === 'resetting') {
      resetStatusRef.current?.focus();
      return;
    }
    if (resetStatus === 'done') {
      pendingResetFocusRef.current = false;
      resetResultRef.current?.focus();
      return;
    }
    if (resetError !== null || resetStatus === 'error') {
      pendingResetFocusRef.current = false;
      if (resetErrorRef.current !== null) {
        resetErrorRef.current.focus();
      } else {
        resetTriggerRef.current?.focus();
      }
    }
  }, [confirmingReset, resetError, resetStatus]);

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
  const executorDiagnostic =
    executor.diagnostic !== undefined && executor.diagnostic !== null
      ? sanitizeExecutorDiagnostic(executor.diagnostic)
      : null;
  const sanitizedExecutorReason =
    executor.reason === null
      ? null
      : sanitizeDiagnosticText(
          executor.reason,
          [],
          '执行器状态异常，请检查配置后重试。',
        );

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
            description="“减少”会停用脉冲、浮动与过渡效果；系统开启减少动效时自动跟随。"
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
            description="选择在输入框中保存消息的快捷键。"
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
            description="切换工作区外观；“跟随系统”自动响应系统深浅色。"
            title="外观主题"
          >
            <Segmented
              disabled={disabled}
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
              disabled={disabled}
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
              disabled={disabled}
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
            description="关闭后，下次启动将打开主页；历史会话仍保留在工作区中。"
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
            description="每个会话独立保存面板分栏与大小。"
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
            description="当前启动加载的执行器状态。"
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
              {executor.kind === 'pi' ? 'Pi Agent Harness' : '受控测试适配器'}
            </span>
          </SettingsRow>
          <SettingsRow title="模型">
            <span className="settings-static">
              {executor.modelName ?? '未配置'}
            </span>
          </SettingsRow>
          {executorDiagnostic !== null ? (
            <div className="settings-callout" role="status">
              <div className="settings-callout__head">
                <span className="settings-callout__tag">
                  {DIAGNOSTIC_CATEGORY_LABELS[executorDiagnostic.category]}
                </span>
                <p className="settings-callout__summary">
                  {executorDiagnostic.summary}
                </p>
              </div>
              <p className="settings-callout__next">
                下一步：{executorDiagnostic.nextStep}
              </p>
            </div>
          ) : sanitizedExecutorReason !== null ? (
            <p className="settings-callout" role="status">
              {executor.available ? '最近运行诊断：' : '不可用原因：'}
              {sanitizedExecutorReason}
            </p>
          ) : null}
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
                  '无'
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
          <div className="settings-reset">
            <h3>重置本地偏好</h3>
            <p>将本页偏好恢复为默认值并备份当前设置文件，不影响会话记录。</p>
            {resetStatus === 'done' ? (
              <p
                className="settings-reset__result"
                ref={resetResultRef}
                role="status"
                tabIndex={-1}
              >
                已备份并重置。
                {resetBackupPath === null ? '' : `备份：${resetBackupPath}`}
              </p>
            ) : null}
            {resetStatus === 'resetting' ? (
              <p ref={resetStatusRef} role="status" tabIndex={-1}>
                正在备份并重置…
              </p>
            ) : null}
            {resetError === null ? null : (
              <p
                className="settings-reset__error"
                ref={resetErrorRef}
                role="alert"
                tabIndex={-1}
              >
                {sanitizeDiagnosticText(resetError, [], '重置失败，请重试。')}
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
                    restoreResetFocusRef.current = true;
                    setConfirmingReset(false);
                  }
                }}
                role="alertdialog"
              >
                <h4 id="settings-reset-title">确认重置本地偏好？</h4>
                <p id="settings-reset-description">
                  将备份当前设置文件并恢复默认偏好，会话记录不受影响。
                </p>
                <div className="settings-confirm__actions">
                  <button
                    className="button settings-danger"
                    disabled={resetStatus === 'resetting'}
                    onClick={() => {
                      restoreResetFocusRef.current = false;
                      pendingResetFocusRef.current = true;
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
                      restoreResetFocusRef.current = true;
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
                  restoreResetFocusRef.current = false;
                  setConfirmingReset(true);
                }}
                ref={resetTriggerRef}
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
              <dd>Pioneer V22</dd>
            </div>
          </dl>
        </section>
      </div>
    </div>
  );
}

export interface SettingsViewProps {
  rootPath: string | null;
  chooseRoot: () => Promise<void>;
  error: string | null;
  settings: UseSettingsResult;
  stale: boolean;
  warnings: CatalogWarning[];
  busy: boolean;
}

export function SettingsView({
  rootPath,
  chooseRoot,
  error,
  settings,
  stale,
  warnings,
  busy,
}: SettingsViewProps): React.JSX.Element {
  const saveCopy =
    settings.saveStatus === 'saving'
      ? '保存中…'
      : settings.saveStatus === 'saved'
        ? '已保存'
        : settings.saveStatus === 'error'
          ? '保存失败'
          : '';
  return (
    <section
      aria-busy={busy}
      aria-labelledby="settings-title"
      className="settings-view"
    >
      <header className="settings-header">
        <div>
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
          <h2 id="settings-workspace-title">工作区根目录</h2>
          <p className="path-text">{rootPath ?? '未选择'}</p>
        </div>
        <button
          className="button"
          disabled={busy}
          onClick={() => void chooseRoot()}
          type="button"
        >
          更换文件夹…
        </button>
      </section>
      {busy ? (
        <p aria-live="polite" role="status">
          正在切换文件夹…
        </p>
      ) : null}
      {settings.phase === 'loading' ? (
        <p aria-live="polite" role="status">
          正在加载设置…
        </p>
      ) : null}
      {settings.phase === 'error' ? (
        <div className="settings-error" role="alert">
          <p>
            {settings.loadError === null
              ? '读取设置失败，请重试。'
              : sanitizeDiagnosticText(
                  settings.loadError,
                  [],
                  '读取设置失败，请重试。',
                )}
          </p>
          <button className="button" onClick={settings.retryLoad} type="button">
            重试
          </button>
        </div>
      ) : null}
      {settings.saveStatus === 'error' ? (
        <div className="settings-error" role="alert">
          <p>
            {settings.saveError === null
              ? '保存设置失败，请重试。'
              : sanitizeDiagnosticText(
                  settings.saveError,
                  [],
                  '保存设置失败，请重试。',
                )}
          </p>
          <button className="button" onClick={settings.retrySave} type="button">
            重试保存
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
      <section
        aria-labelledby="settings-permission-title"
        className="settings-permission-preview"
      >
        <h2 id="settings-permission-title">权限卡 · 设计预览</h2>
        <p>权限卡四种状态的静态预览。</p>
        <div className="settings-permission-preview__grid">
          {permissionPreviewStates.map((state) => (
            <PermissionCard
              key={state}
              disabled
              expiry="仅本次有效"
              note="设计预览 · 仅作展示"
              operation="毕业项目设计文档"
              recipient="本地运行器"
              scope={'路径：D:/Project/Pioneer/docs\n权限：只读'}
              state={state}
            />
          ))}
        </div>
      </section>
    </section>
  );
}
