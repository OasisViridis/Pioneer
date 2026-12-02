import type { CSSProperties } from 'react';
import { createRoot } from 'react-dom/client';

import {
  EXHIBITION_CORNER_BADGE_LABEL,
  EXHIBITION_RENDERER_MARKER,
} from './exhibition/markers';
import './styles/fonts.css';
import './styles/tokens.css';
import './styles/app.css';

declare const PIONEER_EXHIBITION_BUILD: boolean;

if (!PIONEER_EXHIBITION_BUILD) {
  throw new Error('Pioneer exhibition renderer loaded into a product build.');
}

const rootElement = document.getElementById('root');

if (rootElement === null) {
  throw new Error('Pioneer exhibition renderer root is missing.');
}

rootElement.dataset.marker = EXHIBITION_RENDERER_MARKER;

const screenStyle: CSSProperties = {
  alignItems: 'center',
  background: '#333C50',
  boxSizing: 'border-box',
  color: '#FDFCFA',
  display: 'flex',
  flexDirection: 'column',
  fontFamily: 'var(--font-sans, system-ui, sans-serif)',
  gap: '16px',
  height: '100vh',
  justifyContent: 'center',
  padding: '48px',
  textAlign: 'center',
};

const badgeStyle: CSSProperties = {
  background: '#B8492F',
  borderRadius: '6px',
  fontSize: '14px',
  letterSpacing: '0.08em',
  padding: '6px 14px',
};

createRoot(rootElement).render(
  <main style={screenStyle}>
    <span style={badgeStyle}>{EXHIBITION_CORNER_BADGE_LABEL}</span>
    <h1 style={{ fontSize: '32px', margin: 0 }}>Pioneer · 离线演示</h1>
    <p style={{ margin: 0, opacity: 0.72 }}>
      离线演示界面正在装配中，所有内容均为本机虚构数据。
    </p>
  </main>,
);
