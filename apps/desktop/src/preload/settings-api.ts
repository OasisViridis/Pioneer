import {
  SETTINGS_IPC_CHANNELS,
  SettingsPreferencesSchema,
  SettingsResetResultSchema,
  SettingsSnapshotSchema,
  type SettingsDesktopApi,
} from '../shared/contracts/settings';

export interface SettingsIpcRendererPort {
  invoke(channel: string, ...args: unknown[]): Promise<unknown>;
}

/** Fixed settings operations only; no raw IPC or filesystem handle escapes. */
export function createSettingsApi(
  ipc: SettingsIpcRendererPort,
): SettingsDesktopApi {
  return {
    loadSettings: async () =>
      SettingsSnapshotSchema.parse(
        await ipc.invoke(SETTINGS_IPC_CHANNELS.load),
      ),
    savePreferences: async (preferences) =>
      SettingsSnapshotSchema.parse(
        await ipc.invoke(
          SETTINGS_IPC_CHANNELS.savePreferences,
          SettingsPreferencesSchema.parse(preferences),
        ),
      ),
    resetSettings: async () =>
      SettingsResetResultSchema.parse(
        await ipc.invoke(SETTINGS_IPC_CHANNELS.reset),
      ),
  };
}
