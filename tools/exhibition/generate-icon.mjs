#!/usr/bin/env node
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateSync } from 'node:zlib';

const repositoryRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '..',
  '..',
);
const outputDirectory = path.join(
  repositoryRoot,
  'apps',
  'desktop',
  'build-exhibition',
);
const outputPath = path.join(outputDirectory, 'icon.ico');

const ICON_SIZES = [16, 32, 48, 64, 128, 256];
const SUPERSAMPLE = 4;

const INK = [0x33, 0x3c, 0x50];
const PAPER = [0xfd, 0xfc, 0xfa];
const SEAL = [0xb8, 0x49, 0x2f];

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let index = 0; index < 256; index += 1) {
    let value = index;
    for (let bit = 0; bit < 8; bit += 1) {
      value = (value & 1) === 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
    }
    table[index] = value >>> 0;
  }
  return table;
})();

function crc32(buffer) {
  let crc = 0xffffffff;
  for (const byte of buffer) {
    crc = CRC_TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const typeBuffer = Buffer.from(type, 'ascii');
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length, 0);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuffer, data])), 0);
  return Buffer.concat([length, typeBuffer, data, crc]);
}

function encodePng(size, rgba) {
  const stride = size * 4;
  const raw = Buffer.alloc((stride + 1) * size);
  for (let y = 0; y < size; y += 1) {
    raw[y * (stride + 1)] = 0;
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, y * stride + stride);
  }

  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0);
  header.writeUInt32BE(size, 4);
  header[8] = 8;
  header[9] = 6;
  header[10] = 0;
  header[11] = 0;
  header[12] = 0;

  const signature = Buffer.from([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
  ]);
  return Buffer.concat([
    signature,
    pngChunk('IHDR', header),
    pngChunk('IDAT', deflateSync(raw, { level: 9 })),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

function roundedRectContains(px, py, x0, y0, x1, y1, radius) {
  if (px < x0 || px > x1 || py < y0 || py > y1) return false;
  const clampedX = Math.min(Math.max(px, x0 + radius), x1 - radius);
  const clampedY = Math.min(Math.max(py, y0 + radius), y1 - radius);
  const dx = px - clampedX;
  const dy = py - clampedY;
  return dx * dx + dy * dy <= radius * radius;
}

function roundedRectRingContains(px, py, x0, y0, x1, y1, radius, stroke) {
  if (!roundedRectContains(px, py, x0, y0, x1, y1, radius)) return false;
  const innerRadius = Math.max(radius - stroke, 0);
  return !roundedRectContains(
    px,
    py,
    x0 + stroke,
    y0 + stroke,
    x1 - stroke,
    y1 - stroke,
    innerRadius,
  );
}

function segmentContains(px, py, ax, ay, bx, by, halfWidth) {
  const vx = bx - ax;
  const vy = by - ay;
  const wx = px - ax;
  const wy = py - ay;
  const lengthSquared = vx * vx + vy * vy || 1;
  const t = Math.min(Math.max((wx * vx + wy * vy) / lengthSquared, 0), 1);
  const dx = px - (ax + t * vx);
  const dy = py - (ay + t * vy);
  return dx * dx + dy * dy <= halfWidth * halfWidth;
}

function circleRingContains(px, py, cx, cy, radius, stroke) {
  const dx = px - cx;
  const dy = py - cy;
  const distance = Math.sqrt(dx * dx + dy * dy);
  return Math.abs(distance - radius) <= stroke;
}

function shade(u, v) {
  if (roundedRectContains(u, v, 0.04, 0.04, 0.96, 0.96, 0.22)) {
    if (
      roundedRectRingContains(u, v, 0.2, 0.2, 0.8, 0.8, 0.07, 0.035) ||
      segmentContains(u, v, 0.38, 0.2, 0.38, 0.8, 0.012) ||
      segmentContains(u, v, 0.2, 0.44, 0.38, 0.44, 0.012) ||
      circleRingContains(u, v, 0.62, 0.55, 0.15, 0.012) ||
      segmentContains(u, v, 0.62, 0.47, 0.62, 0.63, 0.014) ||
      segmentContains(u, v, 0.57, 0.55, 0.67, 0.55, 0.008)
    ) {
      return PAPER;
    }
    if (roundedRectContains(u, v, 0.25, 0.58, 0.34, 0.67, 0.014)) {
      return SEAL;
    }
    return INK;
  }
  return null;
}

function renderSize(size) {
  const rgba = Buffer.alloc(size * size * 4);
  const samples = SUPERSAMPLE * SUPERSAMPLE;

  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      let alphaSum = 0;
      let redSum = 0;
      let greenSum = 0;
      let blueSum = 0;

      for (let sy = 0; sy < SUPERSAMPLE; sy += 1) {
        for (let sx = 0; sx < SUPERSAMPLE; sx += 1) {
          const u = (x + (sx + 0.5) / SUPERSAMPLE) / size;
          const v = (y + (sy + 0.5) / SUPERSAMPLE) / size;
          const color = shade(u, v);
          if (color !== null) {
            alphaSum += 1;
            redSum += color[0];
            greenSum += color[1];
            blueSum += color[2];
          }
        }
      }

      const offset = (y * size + x) * 4;
      if (alphaSum > 0) {
        rgba[offset] = Math.round(redSum / alphaSum);
        rgba[offset + 1] = Math.round(greenSum / alphaSum);
        rgba[offset + 2] = Math.round(blueSum / alphaSum);
        rgba[offset + 3] = Math.round((alphaSum / samples) * 255);
      }
    }
  }

  return rgba;
}

function buildIco(entries) {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(entries.length, 4);

  const directory = Buffer.alloc(entries.length * 16);
  let offset = 6 + entries.length * 16;
  const payloads = [];

  entries.forEach((entry, index) => {
    const base = index * 16;
    directory[base] = entry.size >= 256 ? 0 : entry.size;
    directory[base + 1] = entry.size >= 256 ? 0 : entry.size;
    directory[base + 2] = 0;
    directory[base + 3] = 0;
    directory.writeUInt16LE(1, base + 4);
    directory.writeUInt16LE(32, base + 6);
    directory.writeUInt32LE(entry.data.length, base + 8);
    directory.writeUInt32LE(offset, base + 12);
    offset += entry.data.length;
    payloads.push(entry.data);
  });

  return Buffer.concat([header, directory, ...payloads]);
}

const entries = ICON_SIZES.map((size) => ({
  size,
  data: encodePng(size, renderSize(size)),
}));

mkdirSync(outputDirectory, { recursive: true });
writeFileSync(outputPath, buildIco(entries));

console.log(
  `[exhibition:icon] wrote ${path.relative(repositoryRoot, outputPath)} (${ICON_SIZES.join(', ')} px)`,
);
