import { app } from 'electron';
import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';

import { setLaunchProfile } from '../launch-profile';
import { EXHIBITION_APP_NAME, EXHIBITION_BUILD_MARKER } from './markers';
import { createExhibitionLaunchProfile } from './profile';
import { resolveExhibitionUserDataPath } from './seed-data';

const appDataPath = process.env.APPDATA ?? app.getPath('appData');
const userDataPath = resolveExhibitionUserDataPath(appDataPath);
const iconCandidate = app.isPackaged
  ? join(process.resourcesPath, 'icon.ico')
  : resolve(__dirname, '../../build-exhibition/icon.ico');
const iconPath = existsSync(iconCandidate) ? iconCandidate : undefined;
app.setName(EXHIBITION_APP_NAME);
app.setPath('userData', userDataPath);
setLaunchProfile(createExhibitionLaunchProfile(userDataPath, iconPath));
console.log(`[exhibition] ${EXHIBITION_BUILD_MARKER} data=${userDataPath}`);
