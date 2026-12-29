import { createRoot } from 'react-dom/client';

import '../../desktop/src/renderer/styles/fonts.css';
import '../../desktop/src/renderer/styles/tokens.css';
import '../../desktop/src/renderer/styles/dark-theme.css';
import '../../desktop/src/renderer/styles/app.css';
import '../../desktop/src/renderer/styles/session-workbench.css';
import '../../desktop/src/renderer/styles/forced-colors.css';
import { WebConnectShell } from './WebConnectShell';

const rootElement = document.getElementById('root');
if (rootElement === null) {
  throw new Error('Pioneer web root is missing.');
}

createRoot(rootElement).render(<WebConnectShell />);
