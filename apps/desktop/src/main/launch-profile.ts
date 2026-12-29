export interface LaunchWindowOptions {
  readonly width: number;
  readonly height: number;
  readonly title: string;
  readonly icon?: string;
}

export interface LaunchProfile {
  readonly window: LaunchWindowOptions;
  readonly adapterLabel: string;
  readonly prepareData: () => void;
}

let activeProfile: LaunchProfile | null = null;

export function setLaunchProfile(profile: LaunchProfile): void {
  activeProfile = profile;
}

export function getLaunchProfile(): LaunchProfile | null {
  return activeProfile;
}
