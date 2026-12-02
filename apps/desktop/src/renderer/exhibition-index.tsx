import { createRoot } from 'react-dom/client';

import { ExhibitionApp } from './exhibition/ExhibitionApp';
import { EXHIBITION_CORNER_BADGE_LABEL } from './exhibition/markers';
import './styles/fonts.css';
import './styles/tokens.css';
import './styles/app.css';
import './styles/motion.css';
import './exhibition/styles/exhibition.css';
import './exhibition/styles/workbench.css';

declare const PIONEER_EXHIBITION_BUILD: boolean;

if (!PIONEER_EXHIBITION_BUILD) {
  throw new Error(
    'Exhibition renderer entry loaded without exhibition build flag.',
  );
}

const rootElement = document.getElementById('root');

if (rootElement === null) {
  throw new Error('Pioneer exhibition renderer root is missing.');
}

rootElement.dataset.exhibitionBadge = EXHIBITION_CORNER_BADGE_LABEL;

createRoot(rootElement).render(<ExhibitionApp />);
