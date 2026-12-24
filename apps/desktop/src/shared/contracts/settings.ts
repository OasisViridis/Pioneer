import { z } from 'zod';

import {
  ExecutorDiagnosticSchema,
  type ExecutorDiagnostic,
} from './runtime-diagnostics';

export type { ExecutorDiagnostic };

export const SETTINGS_IPC_CHANNELS = {
  load: 'settings:load',
  savePreferences: 'settings:save-preferences',
  reset: 'settings:reset',
} as const;

export const ThemePreferenceSchema = z.enum(['light', 'dark', 'system']);

export type ThemePreference = z.infer<typeof ThemePreferenceSchema>;

export const ResolvedThemeSchema = z.enum(['light', 'dark']);

export type ResolvedTheme = z.infer<typeof ResolvedThemeSchema>;

/** CLI argument prefix used by main to pass the resolved initial theme to preload. */
export const INITIAL_THEME_ARG_PREFIX = '--pioneer-initial-theme=';

export function resolveTheme(
  preference: ThemePreference,
  systemDark: boolean,
): ResolvedTheme {
  switch (preference) {
    case 'light':
      return 'light';
    case 'dark':
      return 'dark';
    case 'system':
      return systemDark ? 'dark' : 'light';
  }
}

export function formatInitialThemeArg(theme: ResolvedTheme): string {
  return `${INITIAL_THEME_ARG_PREFIX}${theme}`;
}

export function parseInitialThemeArg(
  argv: readonly string[],
): ResolvedTheme | null {
  for (let index = argv.length - 1; index >= 0; index -= 1) {
    const entry = argv[index];
    if (!entry?.startsWith(INITIAL_THEME_ARG_PREFIX)) {
      continue;
    }
    const parsed = ResolvedThemeSchema.safeParse(
      entry.slice(INITIAL_THEME_ARG_PREFIX.length),
    );
    if (parsed.success) return parsed.data;
  }
  return null;
}

/**
 * Renderer-facing preference vocabulary. It is deliberately narrow: every field
 * here is persisted, and nothing here grants a run, tool, or filesystem power.
 */
export const SettingsPreferencesSchema = z
  .object({
    motion: z.enum(['system', 'reduce']),
    sendShortcut: z.enum(['ctrl-enter', 'enter']),
    companionVisible: z.boolean(),
    companionRememberPosition: z.boolean(),
    restoreTabs: z.boolean(),
    theme: ThemePreferenceSchema,
  })
  .strict();

export type SettingsPreferences = z.infer<typeof SettingsPreferencesSchema>;

export const DEFAULT_SETTINGS_PREFERENCES: SettingsPreferences = {
  motion: 'system',
  sendShortcut: 'ctrl-enter',
  companionVisible: false,
  companionRememberPosition: true,
  restoreTabs: true,
  theme: 'light',
};

/** Keys shown in the local-data section; never derive them from user input. */
export const SETTINGS_PREFERENCE_KEYS = [
  'motion',
  'sendShortcut',
  'companionVisible',
  'companionRememberPosition',
  'restoreTabs',
  'theme',
] as const;

export const SettingsWarningCodeSchema = z.enum([
  'CORRUPT_RECORD',
  'BACKUP_FAILED',
  'READ_FAILED',
]);

export const SettingsWarningSchema = z
  .object({
    code: SettingsWarningCodeSchema,
    /** Absolute path of the preserved bad record, or null when the rename failed. */
    backupPath: z.string().nullable(),
    message: z.string(),
  })
  .strict();

export type SettingsWarning = z.infer<typeof SettingsWarningSchema>;

export const SettingsDataInfoSchema = z
  .object({
    directory: z.string(),
    settingsFile: z.string(),
    sessionStateFile: z.string(),
    settingsKeys: z.array(z.string()),
    backupFiles: z.array(z.string()),
  })
  .strict();

export const SettingsAppInfoSchema = z
  .object({
    version: z.string(),
    buildMode: z.enum(['production', 'development']),
    isPackaged: z.boolean(),
  })
  .strict();

export const SettingsExecutorInfoSchema = z
  .object({
    kind: z.enum(['pi', 'controlled']),
    available: z.boolean(),
    modelName: z.string().nullable(),
    /** Explains an unavailable executor or latest runtime failure; null while healthy. */
    reason: z.string().nullable(),
    /** Structured sanitized diagnostic (preflight or latest runtime failure). */
    diagnostic: ExecutorDiagnosticSchema.nullable().optional(),
  })
  .strict();

export type SettingsExecutorInfo = z.infer<typeof SettingsExecutorInfoSchema>;

export const SettingsSnapshotSchema = z
  .object({
    rootPath: z.string().nullable(),
    preferences: SettingsPreferencesSchema,
    warning: SettingsWarningSchema.nullable(),
    data: SettingsDataInfoSchema,
    app: SettingsAppInfoSchema,
    executor: SettingsExecutorInfoSchema,
  })
  .strict();

export type SettingsSnapshot = z.infer<typeof SettingsSnapshotSchema>;

export const SettingsResetResultSchema = z
  .object({
    snapshot: SettingsSnapshotSchema,
    /** Timestamped copy made before reset, or null when no settings file existed. */
    backupPath: z.string().nullable(),
  })
  .strict();

export type SettingsResetResult = z.infer<typeof SettingsResetResultSchema>;

/** Fixed local settings port. No raw IPC or filesystem handle leaves the bridge. */
export interface SettingsDesktopApi {
  loadSettings(): Promise<SettingsSnapshot>;
  savePreferences(preferences: SettingsPreferences): Promise<SettingsSnapshot>;
  resetSettings(): Promise<SettingsResetResult>;
}
