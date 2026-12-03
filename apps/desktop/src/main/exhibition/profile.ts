import { createControlledAdapterFactory } from '../harness/controlled-adapter';
import type { LaunchProfile } from '../launch-profile';
import { EXHIBITION_DEMO_SCRIPT } from './demo-script';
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
    adapterFactory: createControlledAdapterFactory(EXHIBITION_DEMO_SCRIPT),
    adapterLabel: EXHIBITION_ADAPTER_LABEL,
    prepareData: () => {
      writeExhibitionSeed(userDataPath);
    },
  };
}
