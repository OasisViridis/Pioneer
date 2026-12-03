import { useId } from 'react';

import type { DemoWorkspaceKind } from '../engine/types';

export interface CoverArtProps {
  kind: DemoWorkspaceKind;
  name: string;
  accentSeed?: string;
}

/**
 * Generative "bound edition" covers for the poster wall.
 *
 * Each cover is a flat tinted paper field, one architectural hairline motif
 * and a single small vermilion seal. Everything else is deliberately left out:
 * no gradients, no grain, no frames. Variation comes from a stable hash of the
 * seed so the same workspace always prints the same cover.
 */

interface Edition {
  hue: number;
  saturation: number;
  label: string;
}

const editions: Record<DemoWorkspaceKind, Edition> = {
  code: { hue: 216, saturation: 14, label: '代码' },
  doc: { hue: 38, saturation: 22, label: '文档' },
  map: { hue: 150, saturation: 12, label: '地图' },
  image: { hue: 14, saturation: 20, label: '图像' },
};

const INK = '#2C3547';
const SEAL = '#B8492F';
const PAPER = '#FDFCFA';
const WIDTH = 180;
const HEIGHT = 240;

function hashSeed(seed: string): number {
  let value = 2166136261;
  for (const character of seed) {
    value ^= character.charCodeAt(0);
    value = Math.imul(value, 16777619) >>> 0;
  }
  return value;
}

/** Deterministic 0..1 value for the n-th draw from a seed. */
function draw(seed: number, index: number): number {
  const mixed = Math.imul(seed ^ (index * 0x9e3779b1), 0x85ebca6b) >>> 0;
  return (mixed % 1000) / 1000;
}

function initialOf(name: string): string {
  return Array.from(name.trim())[0] ?? 'P';
}

function hsl(hue: number, saturation: number, lightness: number): string {
  return `hsl(${String(hue)} ${String(saturation)}% ${String(lightness)}%)`;
}

function n(value: number): string {
  return String(Math.round(value * 10) / 10);
}

function CodeMotif({ seed }: { seed: number }): React.JSX.Element {
  const rows = Array.from({ length: 11 }, (_, index) => {
    const indent = [0, 1, 2, 2, 1, 2, 3, 2, 1, 1, 0][index] ?? 0;
    const length = 26 + draw(seed, index) * 64;
    return { x: 30 + indent * 10, length, y: 58 + index * 10 };
  });
  const accentRow = 3 + (seed % 5);
  return (
    <g fill="none" stroke={INK} strokeLinecap="round">
      <path d="M30 34 H150" strokeOpacity="0.18" strokeWidth="0.6" />
      {rows.map((row, index) => (
        <path
          d={`M${n(row.x)} ${n(row.y)} H${n(row.x + row.length)}`}
          key={`row-${String(index)}`}
          stroke={index === accentRow ? SEAL : INK}
          strokeOpacity={index === accentRow ? 0.72 : 0.34}
          strokeWidth={index === accentRow ? 1.1 : 0.7}
        />
      ))}
      <path d="M24 54 V172" strokeOpacity="0.16" strokeWidth="0.6" />
    </g>
  );
}

function DocMotif({ seed }: { seed: number }): React.JSX.Element {
  const lines = Array.from({ length: 12 }, (_, index) => ({
    y: 72 + index * 8,
    length: index % 5 === 4 ? 30 + draw(seed, index) * 20 : 70,
  }));
  return (
    <g fill="none" stroke={INK} strokeLinecap="round">
      <path
        d="M40 46 H124 L140 62 V186 H40 Z"
        strokeOpacity="0.4"
        strokeWidth="0.7"
      />
      <path d="M124 46 V62 H140" strokeOpacity="0.32" strokeWidth="0.6" />
      <path d="M52 60 H96" stroke={SEAL} strokeOpacity="0.7" strokeWidth="1" />
      {lines.map((line, index) => (
        <path
          d={`M52 ${String(line.y)} H${n(52 + line.length)}`}
          key={`line-${String(index)}`}
          strokeOpacity="0.28"
          strokeWidth="0.6"
        />
      ))}
    </g>
  );
}

function MapMotif({ seed }: { seed: number }): React.JSX.Element {
  const cx = 86 + draw(seed, 1) * 12;
  const cy = 112 + draw(seed, 2) * 10;
  return (
    <g fill="none" stroke={INK}>
      {Array.from({ length: 6 }, (_, index) => {
        const rx = 14 + index * 11;
        const ry = 10 + index * 8.5;
        const tilt = -14 + draw(seed, index + 3) * 10;
        return (
          <ellipse
            cx={n(cx)}
            cy={n(cy)}
            key={`contour-${String(index)}`}
            rx={n(rx)}
            ry={n(ry)}
            strokeOpacity={0.4 - index * 0.04}
            strokeWidth="0.6"
            transform={`rotate(${n(tilt)} ${n(cx)} ${n(cy)})`}
          />
        );
      })}
      <path
        d="M140 44 V64 M130 54 H150"
        strokeOpacity="0.4"
        strokeWidth="0.6"
      />
      <circle cx={n(cx)} cy={n(cy)} fill={SEAL} r="2" stroke="none" />
      <path
        d="M30 196 H110"
        strokeDasharray="1.5 3.5"
        strokeOpacity="0.4"
        strokeWidth="0.6"
      />
    </g>
  );
}

function ImageMotif({ seed }: { seed: number }): React.JSX.Element {
  const sunX = 112 + draw(seed, 1) * 16;
  const peak = 74 + draw(seed, 2) * 16;
  return (
    <g fill="none" stroke={INK} strokeLinejoin="round">
      <path d="M30 168 H150" strokeOpacity="0.42" strokeWidth="0.7" />
      <path
        d={`M30 168 L${n(peak)} 104 L${n(peak + 30)} 140 L${n(peak + 44)} 124 L150 168`}
        strokeOpacity="0.38"
        strokeWidth="0.7"
      />
      <circle
        cx={n(sunX)}
        cy="76"
        r="15"
        strokeOpacity="0.32"
        strokeWidth="0.6"
      />
      <circle
        cx={n(sunX)}
        cy="76"
        fill={SEAL}
        fillOpacity="0.82"
        r="4"
        stroke="none"
      />
      {Array.from({ length: 3 }, (_, index) => (
        <path
          d={`M${String(44 + index * 10)} ${String(180 + index * 6)} H${String(136 - index * 10)}`}
          key={`reflection-${String(index)}`}
          strokeOpacity={0.22 - index * 0.05}
          strokeWidth="0.6"
        />
      ))}
    </g>
  );
}

export function CoverArt({
  kind,
  name,
  accentSeed,
}: CoverArtProps): React.JSX.Element {
  const edition = editions[kind];
  const seed = hashSeed(accentSeed ?? name);
  const hue = (edition.hue + (seed % 16) - 8 + 360) % 360;
  const field = hsl(hue, edition.saturation, 92);
  const band = hsl(hue, edition.saturation, 88.5);
  const rawId = useId();
  const titleId = `cover-${rawId.replace(/[^a-zA-Z0-9_-]/g, '')}`;

  const motif =
    kind === 'code' ? (
      <CodeMotif seed={seed} />
    ) : kind === 'doc' ? (
      <DocMotif seed={seed} />
    ) : kind === 'map' ? (
      <MapMotif seed={seed} />
    ) : (
      <ImageMotif seed={seed} />
    );

  return (
    <svg
      aria-labelledby={titleId}
      className="pi-cover"
      preserveAspectRatio="xMidYMid slice"
      role="img"
      viewBox={`0 0 ${String(WIDTH)} ${String(HEIGHT)}`}
    >
      <title id={titleId}>{`${name} 的封面`}</title>
      <rect fill={field} height={HEIGHT} width={WIDTH} />
      <rect fill={band} height="34" width={WIDTH} y={HEIGHT - 34} />
      <path
        d={`M0 ${String(HEIGHT - 34)} H${String(WIDTH)}`}
        stroke={INK}
        strokeOpacity="0.12"
        strokeWidth="0.6"
      />
      <text
        fill={INK}
        fillOpacity="0.55"
        fontFamily="'Noto Serif SC', SimSun, serif"
        fontSize="7.5"
        letterSpacing="2"
        x="30"
        y="26"
      >
        {edition.label}
      </text>
      {motif}
      <g transform={`translate(${String(WIDTH - 40)} ${String(HEIGHT - 27)})`}>
        <rect fill={SEAL} height="20" rx="1.5" width="20" />
        <rect
          fill="none"
          height="16"
          stroke={PAPER}
          strokeOpacity="0.5"
          strokeWidth="0.5"
          width="16"
          x="2"
          y="2"
        />
        <text
          fill={PAPER}
          fontFamily="'Noto Serif SC', SimSun, serif"
          fontSize="10.5"
          fontWeight="600"
          textAnchor="middle"
          x="10"
          y="14"
        >
          {initialOf(name)}
        </text>
      </g>
    </svg>
  );
}
