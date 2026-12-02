import { useCallback, useEffect, useRef, useState } from 'react';

import type {
  SettingsPreferences,
  SettingsSnapshot,
} from '../../shared/contracts/settings';

export type SettingsPhase = 'loading' | 'ready' | 'error';
export type SettingsSaveStatus = 'idle' | 'saving' | 'saved' | 'error';
export type SettingsResetStatus = 'idle' | 'resetting' | 'done' | 'error';

export interface UseSettingsResult {
  phase: SettingsPhase;
  snapshot: SettingsSnapshot | null;
  preferences: SettingsPreferences | null;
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

function errorMessage(error: unknown, fallback: string): string {
  return error instanceof Error && error.message.length > 0
    ? error.message
    : fallback;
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
        setLoadError(errorMessage(error, '无法读取设置文件。'));
        setPhase('error');
      });
    return () => {
      current = false;
      mounted.current = false;
    };
  }, [reloadToken]);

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
        setSaveError(errorMessage(error, '设置尚未保存到本机。'));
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
        setResetError(errorMessage(error, '重置失败；原设置未被删除。'));
      })
      .finally(() => {
        resetInFlight.current = false;
      });
  }, []);

  return {
    phase,
    snapshot,
    preferences,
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
