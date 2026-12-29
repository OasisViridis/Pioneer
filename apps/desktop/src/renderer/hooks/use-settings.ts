import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';

import {
  DEFAULT_SETTINGS_PREFERENCES,
  resolveTheme,
  SettingsPreferencesSchema,
  type ResolvedTheme,
  type SettingsPreferences,
  type ThemePreference,
} from '../../shared/contracts/settings';

const PREFERENCES_STORAGE_KEY = 'pioneer.v22.preferences.v1';

export type { ResolvedTheme };

export interface UseSettingsResult {
  readonly preferences: SettingsPreferences;
  readonly resolvedTheme: ResolvedTheme;
  readonly saveStatus: 'idle' | 'saved';
  readonly updatePreferences: (patch: Partial<SettingsPreferences>) => void;
  readonly resetPreferences: () => void;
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

function readStoredPreferences(): SettingsPreferences | null {
  try {
    const raw = window.localStorage.getItem(PREFERENCES_STORAGE_KEY);
    if (!raw) return null;
    const parsed = SettingsPreferencesSchema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

function persistPreferences(next: SettingsPreferences): void {
  try {
    window.localStorage.setItem(PREFERENCES_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Non-fatal in private browsing contexts.
  }
}

export function useSettings(): UseSettingsResult {
  const [initialDocumentTheme] = useState<ResolvedTheme>(
    readInitialDocumentTheme,
  );
  const [storedInitial] = useState<SettingsPreferences | null>(() =>
    readStoredPreferences(),
  );
  const [preferences, setPreferences] = useState<SettingsPreferences>(
    () => storedInitial ?? DEFAULT_SETTINGS_PREFERENCES,
  );
  const [themeHydrated, setThemeHydrated] = useState<boolean>(
    () => storedInitial !== null || !window.pioneerDesktop,
  );
  const [saveStatus, setSaveStatus] = useState<'idle' | 'saved'>('idle');

  useEffect(() => {
    if (themeHydrated || !window.pioneerDesktop) return;
    let cancelled = false;
    void window.pioneerDesktop
      .getAppInfo()
      .then((info) => {
        if (cancelled) return;
        const desktopTheme = info.themePreference;
        if (desktopTheme !== undefined) {
          setPreferences((current) => {
            const next: SettingsPreferences = {
              ...current,
              theme: desktopTheme,
            };
            persistPreferences(next);
            return next;
          });
        }
        setThemeHydrated(true);
      })
      .catch(() => {
        if (!cancelled) setThemeHydrated(true);
      });
    return () => {
      cancelled = true;
    };
  }, [themeHydrated]);

  const subscribeSystemTheme = useCallback(
    (onChange: () => void): (() => void) => {
      if (
        !themeHydrated ||
        preferences.theme !== 'system' ||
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
    [preferences.theme, themeHydrated],
  );

  const systemPrefersDark = useSyncExternalStore(
    subscribeSystemTheme,
    readSystemPrefersDark,
    () => false,
  );
  const resolvedTheme = resolveEffectiveTheme(
    themeHydrated ? preferences.theme : null,
    initialDocumentTheme,
    systemPrefersDark,
  );

  useEffect(() => {
    document.documentElement.dataset.theme = resolvedTheme;
    document.documentElement.style.colorScheme = resolvedTheme;
  }, [resolvedTheme]);

  useEffect(() => {
    document.documentElement.dataset.motion = preferences.motion;
  }, [preferences.motion]);

  const updatePreferences = useCallback(
    (patch: Partial<SettingsPreferences>): void => {
      setThemeHydrated(true);
      setPreferences((current) => {
        const next: SettingsPreferences = { ...current, ...patch };
        persistPreferences(next);
        if (patch.theme !== undefined && window.pioneerDesktop) {
          void window.pioneerDesktop
            .setThemePreference(patch.theme)
            .catch(() => undefined);
        }
        return next;
      });
      setSaveStatus('saved');
    },
    [],
  );

  const resetPreferences = useCallback((): void => {
    setThemeHydrated(true);
    persistPreferences(DEFAULT_SETTINGS_PREFERENCES);
    setPreferences(DEFAULT_SETTINGS_PREFERENCES);
    if (window.pioneerDesktop) {
      void window.pioneerDesktop
        .setThemePreference(DEFAULT_SETTINGS_PREFERENCES.theme)
        .catch(() => undefined);
    }
    setSaveStatus('saved');
  }, []);

  return {
    preferences,
    resolvedTheme,
    saveStatus,
    updatePreferences,
    resetPreferences,
  };
}
