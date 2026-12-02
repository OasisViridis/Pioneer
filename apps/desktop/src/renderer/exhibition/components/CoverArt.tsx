import { useId } from 'react';

import type { DemoWorkspaceKind } from '../engine/types';

export interface CoverArtProps {
  kind: DemoWorkspaceKind;
  name: string;
  accentSeed?: string;
}

interface Palette {
  hue: number;
  saturation: number;
  ink: string;
  accent: string;
}

const palettes: Record<DemoWorkspaceKind, Palette> = {
  code: { hue: 214, saturation: 17, ink: '#2C3547', accent: '#B8492F' },
  doc: { hue: 36, saturation: 26, ink: '#4A3B2A', accent: '#B8492F' },
  map: { hue: 156, saturation: 15, ink: '#2F4A3C', accent: '#B8492F' },
  image: { hue: 12, saturation: 28, ink: '#5A2E28', accent: '#B8492F' },
};

function hashSeed(seed: string): number {
  let value = 0;
  for (const character of seed) {
    value = (value * 31 + character.charCodeAt(0)) >>> 0;
  }
  return value;
}

function initialOf(name: string): string {
  return Array.from(name.trim())[0] ?? 'P';
}

function shortName(name: string): string {
  const characters = Array.from(name);
  return characters.length > 16 ? `${characters.slice(0, 15).join('')}…` : name;
}

function hsl(hue: number, saturation: number, lightness: number): string {
  return `hsl(${String(hue)} ${String(saturation)}% ${String(lightness)}%)`;
}

export function CoverArt({
  kind,
  name,
  accentSeed,
}: CoverArtProps): React.JSX.Element {
  const palette = palettes[kind];
  const seed = hashSeed(accentSeed ?? name);
  const hue = (palette.hue + (seed % 24) - 12 + 360) % 360;
  const topColor = hsl(hue, palette.saturation, 88);
  const bottomColor = hsl(hue, palette.saturation + 4, 58);
  const rawId = useId();
  const gradientId = `cover-${rawId.replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const grainId = `${gradientId}-grain`;

  const motif = (() => {
    if (kind === 'code') {
      return (
        <g>
          <g
            fill="none"
            stroke={palette.ink}
            strokeOpacity="0.24"
            strokeWidth="0.7"
          >
            {Array.from({ length: 6 }, (_, index) => (
              <line
                key={`code-row-${String(index)}`}
                x1="34"
                x2={index % 2 === 0 ? '132' : '108'}
                y1={String(34 + index * 13)}
                y2={String(34 + index * 13)}
              />
            ))}
            {Array.from({ length: 7 }, (_, index) => (
              <line
                key={`code-column-${String(index)}`}
                x1={String(38 + index * 12)}
                x2={String(38 + index * 12)}
                y1="28"
                y2="104"
              />
            ))}
          </g>
          <g
            fill="none"
            stroke={palette.ink}
            strokeLinecap="square"
            strokeOpacity="0.62"
            strokeWidth="1.6"
          >
            <path d="M78 40 L64 54 L78 68" />
            <path d="M112 40 L126 54 L112 68" />
            <path d="M92 38 L86 72" strokeOpacity="0.32" strokeWidth="1" />
          </g>
          <g fill={palette.accent} opacity="0.86">
            <rect x="64" y="84" width="20" height="3" rx="1.5" />
            <rect x="89" y="84" width="30" height="3" rx="1.5" />
            <rect x="64" y="91" width="12" height="3" rx="1.5" />
          </g>
        </g>
      );
    }

    if (kind === 'doc') {
      return (
        <g>
          <g fill={palette.ink} opacity="0.26">
            {Array.from({ length: 10 }, (_, index) => (
              <rect
                key={`doc-left-${String(index)}`}
                height="3"
                rx="1.5"
                width={index % 4 === 0 ? '44' : '62'}
                x="36"
                y={String(32 + index * 8)}
              />
            ))}
            {Array.from({ length: 8 }, (_, index) => (
              <rect
                key={`doc-right-${String(index)}`}
                height="3"
                rx="1.5"
                width={index % 3 === 0 ? '34' : '52'}
                x="126"
                y={String(38 + index * 8)}
              />
            ))}
          </g>
          <line
            stroke={palette.ink}
            strokeOpacity="0.32"
            strokeWidth="0.8"
            x1="116"
            x2="116"
            y1="30"
            y2="108"
          />
          <g fill={palette.ink} opacity="0.42">
            {Array.from({ length: 6 }, (_, index) => (
              <rect
                key={`doc-index-${String(index)}`}
                height="6"
                width={index % 2 === 0 ? '12' : '8'}
                x="188"
                y={String(30 + index * 13)}
              />
            ))}
          </g>
          <path
            d="M36 112 H104"
            stroke={palette.accent}
            strokeOpacity="0.7"
            strokeWidth="1.4"
          />
        </g>
      );
    }

    if (kind === 'map') {
      return (
        <g fill="none">
          {Array.from({ length: 5 }, (_, index) => (
            <path
              d={`M30 ${String(104 - index * 9)} C 62 ${String(
                72 - index * 5,
              )} 96 ${String(112 - index * 8)} 130 ${String(
                80 - index * 4,
              )} S 184 ${String(58 - index * 3)} 208 ${String(68 - index * 5)}`}
              key={`map-contour-${String(index)}`}
              stroke={palette.ink}
              strokeOpacity={0.18 + index * 0.06}
              strokeWidth="0.8"
            />
          ))}
          <circle
            cx="168"
            cy="56"
            r="13"
            stroke={palette.ink}
            strokeOpacity="0.55"
            strokeWidth="0.9"
          />
          <path
            d="M168 38 V74 M150 56 H186"
            stroke={palette.ink}
            strokeOpacity="0.45"
            strokeWidth="0.8"
          />
          <path
            d="M168 43 L172 56 L168 69 L164 56 Z"
            fill={palette.accent}
            fillOpacity="0.75"
            stroke="none"
          />
          <path
            d="M34 112 H148"
            stroke={palette.ink}
            strokeDasharray="2 4"
            strokeOpacity="0.45"
            strokeWidth="0.9"
          />
          <rect
            fill="none"
            height="9"
            stroke={palette.ink}
            strokeOpacity="0.4"
            width="34"
            x="152"
            y="107"
          />
        </g>
      );
    }

    return (
      <g>
        <circle
          cx="82"
          cy="66"
          fill={palette.accent}
          fillOpacity="0.78"
          r="25"
        />
        <rect
          fill={palette.ink}
          fillOpacity="0.3"
          height="34"
          transform="rotate(12 140 60)"
          width="34"
          x="123"
          y="43"
        />
        <path
          d="M56 104 L74 74 L92 104 Z"
          fill={palette.ink}
          fillOpacity="0.22"
        />
        <g stroke={palette.ink} strokeOpacity="0.34" strokeWidth="0.8">
          <line x1="34" x2="118" y1="34" y2="112" />
          <line x1="48" x2="128" y1="30" y2="102" />
          <line x1="62" x2="138" y1="26" y2="92" />
        </g>
        <g fill={palette.accent}>
          <rect x="36" y="108" width="9" height="9" rx="1" />
          <rect
            x="49"
            y="108"
            width="9"
            height="9"
            fill={palette.ink}
            fillOpacity="0.42"
            rx="1"
          />
          <rect x="62" y="108" width="9" height="9" fill="#C6AF94" rx="1" />
        </g>
      </g>
    );
  })();

  return (
    <svg
      aria-label={`${name} 的精装封面`}
      className="exhibition-cover"
      preserveAspectRatio="xMidYMid slice"
      role="img"
      viewBox="0 0 240 140"
    >
      <defs>
        <linearGradient id={gradientId} x1="0" x2="1" y1="0" y2="1">
          <stop offset="0" stopColor={topColor} />
          <stop offset="1" stopColor={bottomColor} />
        </linearGradient>
        <pattern
          height="6"
          id={grainId}
          patternUnits="userSpaceOnUse"
          width="6"
        >
          <circle cx="1" cy="1" fill={palette.ink} fillOpacity="0.05" r="0.6" />
        </pattern>
      </defs>
      <rect fill={`url(#${gradientId})`} height="140" width="240" />
      <rect fill={`url(#${grainId})`} height="140" width="240" />
      <rect
        fill="none"
        height="124"
        stroke={palette.ink}
        strokeOpacity="0.22"
        width="214"
        x="20"
        y="8"
      />
      <g>{motif}</g>
      <g>
        <rect fill={palette.ink} fillOpacity="0.2" height="140" width="14" />
        <line
          stroke={palette.ink}
          strokeOpacity="0.35"
          strokeWidth="0.7"
          x1="4"
          x2="4"
          y1="12"
          y2="128"
        />
        <line
          stroke={palette.ink}
          strokeOpacity="0.2"
          strokeWidth="0.7"
          x1="9"
          x2="9"
          y1="12"
          y2="128"
        />
      </g>
      <g>
        <rect fill="#B8492F" height="26" rx="2" width="26" x="200" y="12" />
        <rect
          fill="none"
          height="20"
          stroke="#FDFCFA"
          strokeOpacity="0.55"
          width="20"
          x="203"
          y="15"
        />
        <text
          fill="#FDFCFA"
          fontFamily="'Noto Serif SC', SimSun, serif"
          fontSize="12"
          fontWeight="600"
          textAnchor="middle"
          x="213"
          y="30"
        >
          {initialOf(name)}
        </text>
      </g>
      <text
        fill={palette.ink}
        fillOpacity="0.82"
        fontFamily="'Noto Serif SC', SimSun, serif"
        fontSize="8.5"
        letterSpacing="1.2"
        x="32"
        y="123"
      >
        {shortName(name)}
      </text>
    </svg>
  );
}
