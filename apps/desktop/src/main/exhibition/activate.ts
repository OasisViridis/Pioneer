import { app } from 'electron';

import { setLaunchProfile } from '../launch-profile';
import { EXHIBITION_APP_NAME, EXHIBITION_BUILD_MARKER } from './markers';
import { createExhibitionLaunchProfile } from './profile';
import { resolveExhibitionUserDataPath } from './seed-data';

const userDataPath = resolveExhibitionUserDataPath(app.getPath('appData'));
app.setName(EXHIBITION_APP_NAME);
app.setPath('userData', userDataPath);
setLaunchProfile(createExhibitionLaunchProfile(userDataPath));
console.log(`[exhibition] ${EXHIBITION_BUILD_MARKER} data=${userDataPath}`);
