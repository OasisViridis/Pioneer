import { createRoot } from 'react-dom/client';

import './styles/fonts.css';
import './styles/tokens.css';
import './styles/dark-theme.css';
import './styles/app.css';
import './styles/session-workbench.css';
import { App } from './App';
import './styles/forced-colors.css';

const rootElement = document.getElementById('root');

if (rootElement === null) {
  throw new Error('Pioneer renderer root is missing.');
}

createRoot(rootElement).render(<App />);
