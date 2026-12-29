import type { LaunchProfile } from '../launch-profile';
import { EXHIBITION_ADAPTER_LABEL, EXHIBITION_WINDOW_TITLE } from './markers';
import { writeExhibitionSeed } from './seed-data';

export function createExhibitionLaunchProfile(
  userDataPath: string,
  iconPath?: string,
): LaunchProfile {
  return {
    window: {
      width: 1920,
      height: 1080,
      title: EXHIBITION_WINDOW_TITLE,
      ...(iconPath === undefined ? {} : { icon: iconPath }),
    },
    adapterLabel: EXHIBITION_ADAPTER_LABEL,
    prepareData: () => {
      writeExhibitionSeed(userDataPath);
    },
  };
}
