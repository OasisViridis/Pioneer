import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';

import { sanitizeDiagnosticText } from '../../shared/contracts/runtime-diagnostics';
import {
  resolveTheme,
  type ResolvedTheme,
  type SettingsPreferences,
  type SettingsSnapshot,
  type ThemePreference,
} from '../../shared/contracts/settings';

export type SettingsPhase = 'loading' | 'ready' | 'error';
export type SettingsSaveStatus = 'idle' | 'saving' | 'saved' | 'error';
export type SettingsResetStatus = 'idle' | 'resetting' | 'done' | 'error';

export type { ResolvedTheme };

export interface UseSettingsResult {
  phase: SettingsPhase;
  snapshot: SettingsSnapshot | null;
  preferences: SettingsPreferences | null;
  resolvedTheme: ResolvedTheme;
  loadError: string | null;
  saveStatus: SettingsSaveStatus;
  saveError: string | null;
  resetStatus: SettingsResetStatus;
  resetError: string | null;
  resetBackupPath: string | null;
  updatePreferences: (patch: Partial<SettingsPreferences>) => void;
  retryLoad: () => void;
  retrySave: () => void;
  resetPreferences: () => Promise<void>;
}

function readSystemPrefersDark(): boolean {
  if (typeof window.matchMedia !== 'function') return false;
  return window.matchMedia('(prefers-color-scheme: dark)').matches;
}

function readInitialDocumentTheme(): ResolvedTheme {
  if (typeof document === 'undefined') return 'light';
  return document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';
}

export function resolveEffectiveTheme(
  preference: ThemePreference | null,
  initialDocumentTheme: ResolvedTheme,
  systemPrefersDark: boolean,
): ResolvedTheme {
  if (preference === null) return initialDocumentTheme;
  return resolveTheme(preference, systemPrefersDark);
}

function errorMessage(error: unknown, fallback: string): string {
  if (!(error instanceof Error) || error.message.length === 0) return fallback;
  return sanitizeDiagnosticText(error.message, [], fallback);
}

/**
 * Loads real preferences over the narrow preload port and saves each change
 * serially. A failed save keeps the optimistic value visible and offers retry;
 * reset is queued behind pending saves so an old snapshot cannot resurrect.
 */
export function useSettings(): UseSettingsResult {
  const [phase, setPhase] = useState<SettingsPhase>('loading');
  const [snapshot, setSnapshot] = useState<SettingsSnapshot | null>(null);
  const [preferences, setPreferences] = useState<SettingsPreferences | null>(
    null,
  );
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saveStatus, setSaveStatus] = useState<SettingsSaveStatus>('idle');
  const [saveError, setSaveError] = useState<string | null>(null);
  const [resetStatus, setResetStatus] = useState<SettingsResetStatus>('idle');
  const [resetError, setResetError] = useState<string | null>(null);
  const [resetBackupPath, setResetBackupPath] = useState<string | null>(null);
  const [reloadToken, setReloadToken] = useState(0);
  const mounted = useRef(true);
  const preferencesRef = useRef<SettingsPreferences | null>(null);
  const saveChain = useRef<Promise<void>>(Promise.resolve());
  const saveSequence = useRef(0);
  const resetInFlight = useRef(false);

  useEffect(() => {
    mounted.current = true;
    let current = true;
    window.pioneer.settings
      .loadSettings()
      .then((loaded) => {
        if (!current) return;
        preferencesRef.current = loaded.preferences;
        setSnapshot(loaded);
        setPreferences(loaded.preferences);
        setPhase('ready');
      })
      .catch((error: unknown) => {
        if (!current) return;
        setLoadError(errorMessage(error, '读取设置失败。'));
        setPhase('error');
      });
    return () => {
      current = false;
      mounted.current = false;
    };
  }, [reloadToken]);

  const [initialDocumentTheme] = useState<ResolvedTheme>(
    readInitialDocumentTheme,
  );
  const themePreference: ThemePreference | null = preferences?.theme ?? null;
  const subscribeSystemTheme = useCallback(
    (onChange: () => void): (() => void) => {
      if (
        themePreference !== 'system' ||
        typeof window.matchMedia !== 'function'
      ) {
        return () => undefined;
      }
      const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');
      mediaQuery.addEventListener('change', onChange);
      return () => {
        mediaQuery.removeEventListener('change', onChange);
      };
    },
    [themePreference],
  );
  const systemPrefersDark = useSyncExternalStore(
    subscribeSystemTheme,
    readSystemPrefersDark,
    () => false,
  );
  const resolvedTheme = resolveEffectiveTheme(
    themePreference,
    initialDocumentTheme,
    systemPrefersDark,
  );

  useEffect(() => {
    document.documentElement.dataset.theme = resolvedTheme;
    document.documentElement.style.colorScheme = resolvedTheme;
  }, [resolvedTheme]);

  useEffect(() => {
    if (preferences !== null) {
      document.documentElement.dataset.motion = preferences.motion;
    }
  }, [preferences]);

  const persist = useCallback((next: SettingsPreferences): void => {
    const sequence = ++saveSequence.current;
    setSaveStatus('saving');
    setSaveError(null);
    const run = async (): Promise<void> => {
      const saved = await window.pioneer.settings.savePreferences(next);
      if (!mounted.current || sequence !== saveSequence.current) return;
      preferencesRef.current = saved.preferences;
      setSnapshot(saved);
      setPreferences(saved.preferences);
      setSaveStatus('saved');
    };
    saveChain.current = saveChain.current
      .then(run, run)
      .catch((error: unknown) => {
        if (!mounted.current || sequence !== saveSequence.current) return;
        setSaveStatus('error');
        setSaveError(errorMessage(error, '保存设置失败。'));
      });
  }, []);

  const updatePreferences = useCallback(
    (patch: Partial<SettingsPreferences>): void => {
      const current = preferencesRef.current;
      if (current === null) return;
      const next = { ...current, ...patch };
      preferencesRef.current = next;
      setPreferences(next);
      persist(next);
    },
    [persist],
  );

  const retryLoad = useCallback((): void => {
    setPhase('loading');
    setLoadError(null);
    setReloadToken((value) => value + 1);
  }, []);

  const retrySave = useCallback((): void => {
    const current = preferencesRef.current;
    if (current !== null) persist(current);
  }, [persist]);

  const resetPreferences = useCallback((): Promise<void> => {
    if (resetInFlight.current) return Promise.resolve();
    resetInFlight.current = true;
    setResetStatus('resetting');
    setResetError(null);
    setResetBackupPath(null);
    const run = async (): Promise<void> => {
      const result = await window.pioneer.settings.resetSettings();
      if (!mounted.current) return;
      preferencesRef.current = result.snapshot.preferences;
      setSnapshot(result.snapshot);
      setPreferences(result.snapshot.preferences);
      setResetBackupPath(result.backupPath);
      setResetStatus('done');
      setSaveStatus('saved');
      setSaveError(null);
    };
    const result = saveChain.current.then(run, run);
    saveChain.current = result.then(
      () => undefined,
      () => undefined,
    );
    return result
      .catch((error: unknown) => {
        if (!mounted.current) return;
        setResetStatus('error');
        setResetError(errorMessage(error, '重置失败，请重试。'));
      })
      .finally(() => {
        resetInFlight.current = false;
      });
  }, []);

  return {
    phase,
    snapshot,
    preferences,
    resolvedTheme,
    loadError,
    saveStatus,
    saveError,
    resetStatus,
    resetError,
    resetBackupPath,
    updatePreferences,
    retryLoad,
    retrySave,
    resetPreferences,
  };
}
