import { z } from 'zod';

export const ThemePreferenceSchema = z.enum(['light', 'dark', 'system']);
export type ThemePreference = z.infer<typeof ThemePreferenceSchema>;

export const ResolvedThemeSchema = z.enum(['light', 'dark']);
export type ResolvedTheme = z.infer<typeof ResolvedThemeSchema>;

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

export const SETTINGS_PREFERENCE_KEYS = [
  'motion',
  'sendShortcut',
  'companionVisible',
  'companionRememberPosition',
  'restoreTabs',
  'theme',
] as const;
