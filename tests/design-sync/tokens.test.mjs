import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import {
  checkDrift,
  generateCss,
  inputPath,
  parseTokens,
  readConsumers,
  root,
  validateConsumers,
  validateTokens,
} from '../../tools/design-tokens.mjs';

const text = await readFile(path.join(root, inputPath), 'utf8');
const baseline = () => parseTokens(text);

function assertContrastPairs(resolved, pairs) {
  function luminance(key) {
    const token = resolved.get(key);
    assert(token, `Missing color: ${key}`);
    const [r, g, b] = token.components.map((c) =>
      c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4,
    );
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  }
  function ratio(fg, bg) {
    const a = luminance(fg);
    const b = luminance(bg);
    return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
  }
  for (const [fg, bg, minimum, name] of pairs) {
    const actual = ratio(fg, bg);
    assert(actual >= minimum, `${name}: ${fg}/${bg} is ${actual.toFixed(3)}`);
  }
}

test('real exported color and semantic aliases generate reproducibly for live consumers', async () => {
  const css = await generateCss(baseline());
  assert.equal(css, await generateCss(baseline()));
  assert.match(css, /--hazel-tool-surface: #eeedea;/i);
  assert.match(css, /--pioneer-surface-muted: var\(--hazel-tool-surface\);/);
  assert.match(css, /--pioneer-space: 1rem;/);
  assert.match(css, /--pioneer-rail: var\(--hazel-rail\);/);
  assert.match(css, /--pioneer-seal: var\(--hazel-seal\);/);
  assert.match(css, /--pioneer-seal-highlight: var\(--hazel-seal-highlight\);/);
  assert.match(css, /--pioneer-seal-ink: var\(--hazel-ink\);/);
  assert.match(css, /--pioneer-user-bubble: var\(--hazel-user-bubble\);/);
  assert.match(css, /--pioneer-radius-5: 0\.3125rem;/);
  assert.match(css, /--pioneer-radius-10: 0\.625rem;/);
  assert.match(css, /--pioneer-radius-14: 0\.875rem;/);
  assert.match(css, /--pioneer-radius-18: 1\.125rem;/);
  assert.match(css, /--pioneer-radius-20: 1\.25rem;/);
  validateConsumers(css, await readConsumers());
});

test('v5 production palette keeps its documented contrast ratios', () => {
  const { resolved } = validateTokens(baseline());
  assertContrastPairs(resolved, [
    ['hazel.ink', 'hazel.surface', 11.9, 'ink/paper ~12:1'],
    ['hazel.secondary', 'hazel.surface', 5.35, 'ink2/paper ~5.4:1'],
    ['hazel.surface', 'hazel.navy', 10.7, 'paper/navy ~10.76:1'],
    ['hazel.success-ink', 'hazel.mint', 5.9, 'mintInk/mint ~5.97:1'],
    ['hazel.berry', 'hazel.rose', 4.5, 'berry/rose ~4.57:1'],
    ['hazel.control', 'hazel.surface', 3.0, 'control/paper >=3:1 icon/border'],
  ]);
});

test('V22 production palette keeps its WCAG contrast ratios', () => {
  const { resolved } = validateTokens(baseline());
  assertContrastPairs(resolved, [
    ['hazel.ink', 'hazel.seal', 4.5, 'ink/seal ~5.36:1'],
    ['hazel.ink', 'hazel.seal-highlight', 4.5, 'ink/seal-highlight ~7.02:1'],
    ['hazel.ink', 'hazel.rail', 10.5, 'ink/rail ~10.78:1'],
    ['hazel.secondary', 'hazel.rail', 4.5, 'secondary/rail ~4.85:1'],
    ['hazel.ink', 'hazel.user-bubble', 10.0, 'ink/user-bubble ~10.19:1'],
    [
      'hazel.gold-ink-strong',
      'hazel.gold-soft',
      4.5,
      'gold-ink-strong/gold-soft ~6.96:1',
    ],
    [
      'hazel.gold-ink-chip',
      'hazel.gold-soft',
      4.5,
      'gold-ink-chip/gold-soft ~5.87:1',
    ],
    [
      'hazel.gold-ink-ui',
      'hazel.gold-soft',
      4.5,
      'gold-ink-ui/gold-soft ~4.94:1',
    ],
    [
      'hazel.cover-blue-ink',
      'hazel.cover-blue',
      4.5,
      'cover-blue-ink/cover-blue ~9.76:1',
    ],
    [
      'hazel.cover-gold-ink',
      'hazel.cover-gold',
      4.5,
      'cover-gold-ink/cover-gold ~6.52:1',
    ],
    [
      'hazel.cover-mint-ink',
      'hazel.cover-mint',
      4.5,
      'cover-mint-ink/cover-mint ~7.27:1',
    ],
    [
      'hazel.cover-rose-ink',
      'hazel.cover-rose',
      4.5,
      'cover-rose-ink/cover-rose ~6.81:1',
    ],
    ['hazel.term-muted', 'hazel.term', 4.5, 'term-muted/term ~6.82:1'],
    ['hazel.term-text', 'hazel.term', 12.0, 'term-text/term ~14.21:1'],
  ]);
});

test('one real color proposal propagates through CSS while preserving its semantic alias', async () => {
  const input = baseline();
  input.hazel['tool-surface'].$value.components = [
    238 / 255,
    241 / 255,
    243 / 255,
  ];
  const before = await generateCss(input);
  const after = await generateCss(baseline());
  assert.equal(before.replace('#eef1f3', '#eeedea'), after);
});

for (const [name, mutate, message] of [
  [
    'missing alias',
    (d) => {
      d.pioneer.background.$value = '{hazel.absent}';
    },
    /Missing alias/,
  ],
  [
    'alias cycle',
    (d) => {
      d.hazel.canvas.$value = '{pioneer.background}';
    },
    /Alias cycle/,
  ],
  [
    'alias type mismatch',
    (d) => {
      d.pioneer.background.$value = '{pioneer.space}';
    },
    /Alias type mismatch/,
  ],
  [
    'invalid color',
    (d) => {
      d.hazel.canvas.$value.components[0] = 2;
    },
    /Invalid color/,
  ],
  [
    'legacy color string',
    (d) => {
      d.hazel.canvas.$value = '#ffffff';
    },
    /Invalid color/,
  ],
  [
    'wrong type',
    (d) => {
      d.pioneer.space.$type = 'spacing';
    },
    /Unsupported type/,
  ],
  [
    'wrong unit',
    (d) => {
      d.pioneer.space.$value.unit = 'em';
    },
    /Invalid dimension/,
  ],
  [
    'unitless dimension',
    (d) => {
      d.pioneer.space.$value = 16;
    },
    /Invalid dimension/,
  ],
  [
    'duplicate CSS name',
    (d) => {
      d.pioneer.font = { body: structuredClone(d.pioneer['font-body']) };
    },
    /Duplicate CSS name/,
  ],
]) {
  test(`rejects ${name}`, async () => {
    const input = baseline();
    mutate(input);
    await assert.rejects(generateCss(input), message);
  });
}

test('rejects duplicate JSON names including escaped spellings', () => {
  assert.throws(
    () => parseTokens('{"pioneer":{},"pion\\u0065er":{}}'),
    /Duplicate JSON name/,
  );
});

test('rejects deletion used by an existing renderer consumer even with a CSS fallback', async () => {
  const input = baseline();
  delete input.pioneer.focus;
  const css = await generateCss(input);
  assert.throws(
    () => validateConsumers(css, [['view.tsx', 'var(--pioneer-focus, blue)']]),
    /Live CSS variable missing/,
  );
  assert.throws(
    () => validateConsumers(css, [['app.css', 'var( --pioneer-focus)']]),
    /Live CSS variable missing/,
  );
});

test('rejects manual output edits and input/output drift', async () => {
  const css = await generateCss(baseline());
  assert.throws(
    () => checkDrift(css, css.replace('#eeedea', '#eef1f3')),
    /Generated CSS drift/,
  );
});

function parseDarkThemeColors(css) {
  const stripped = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const blocks = Array.from(
    stripped.matchAll(/:root\[data-theme=['"]dark['"]\]\s*\{([^}]*)\}/g),
  );
  assert(
    blocks.length > 0,
    'Missing :root[data-theme="dark"] block in dark-theme.css',
  );
  const map = new Map();
  for (const [, body] of blocks) {
    for (const [, name, hex] of body.matchAll(
      /--([a-z0-9-]+)\s*:\s*#([0-9a-f]{6})\s*;/gi,
    )) {
      const value = hex.toLowerCase();
      map.set(name, {
        hex: `#${value}`,
        components: [
          Number.parseInt(value.slice(0, 2), 16) / 255,
          Number.parseInt(value.slice(2, 4), 16) / 255,
          Number.parseInt(value.slice(4, 6), 16) / 255,
        ],
      });
    }
  }
  return map;
}

test('V22 dark-theme.css keeps WCAG 2.2 AA contrast across all 25 pairs and control', async () => {
  const darkCss = await readFile(
    path.join(root, 'apps/desktop/src/renderer/styles/dark-theme.css'),
    'utf8',
  );
  const dark = parseDarkThemeColors(darkCss);
  assert.equal(dark.get('hazel-canvas')?.hex, '#111113');
  assert.equal(dark.get('pioneer-seal-ink')?.hex, '#111113');
  assertContrastPairs(dark, [
    ['hazel-ink', 'hazel-surface', 4.5, 'dark ink/surface'],
    ['hazel-ink', 'hazel-canvas', 4.5, 'dark ink/canvas'],
    ['hazel-ink', 'hazel-rail', 4.5, 'dark ink/rail'],
    ['hazel-ink', 'hazel-tool-surface', 4.5, 'dark ink/tool-surface'],
    ['hazel-ink', 'hazel-user-bubble', 4.5, 'dark ink/user-bubble'],
    ['hazel-secondary', 'hazel-surface', 4.5, 'dark secondary/surface'],
    ['hazel-secondary', 'hazel-canvas', 4.5, 'dark secondary/canvas'],
    ['hazel-secondary', 'hazel-rail', 4.5, 'dark secondary/rail'],
    [
      'hazel-secondary',
      'hazel-tool-surface',
      4.5,
      'dark secondary/tool-surface',
    ],
    ['hazel-surface', 'hazel-navy', 4.5, 'dark surface/navy'],
    ['hazel-surface', 'hazel-navy-deep', 4.5, 'dark surface/navy-deep'],
    ['pioneer-seal-ink', 'hazel-seal', 4.5, 'dark seal-ink/seal'],
    [
      'pioneer-seal-ink',
      'hazel-seal-highlight',
      4.5,
      'dark seal-ink/seal-highlight',
    ],
    ['hazel-success-ink', 'hazel-mint', 4.5, 'dark success-ink/mint'],
    ['hazel-success-ink', 'hazel-mint-2', 4.5, 'dark success-ink/mint-2'],
    ['hazel-berry', 'hazel-rose', 4.5, 'dark berry/rose'],
    ['hazel-danger-ink', 'hazel-rose', 4.5, 'dark danger-ink/rose'],
    ['hazel-gold-ink', 'hazel-gold-soft', 4.5, 'dark gold-ink/gold-soft'],
    [
      'hazel-gold-ink-strong',
      'hazel-gold-soft',
      4.5,
      'dark gold-ink-strong/gold-soft',
    ],
    [
      'hazel-gold-ink-chip',
      'hazel-gold-soft',
      4.5,
      'dark gold-ink-chip/gold-soft',
    ],
    ['hazel-gold-ink-ui', 'hazel-gold-soft', 4.5, 'dark gold-ink-ui/gold-soft'],
    [
      'hazel-cover-blue-ink',
      'hazel-cover-blue',
      4.5,
      'dark cover-blue-ink/cover-blue',
    ],
    [
      'hazel-cover-gold-ink',
      'hazel-cover-gold',
      4.5,
      'dark cover-gold-ink/cover-gold',
    ],
    [
      'hazel-cover-mint-ink',
      'hazel-cover-mint',
      4.5,
      'dark cover-mint-ink/cover-mint',
    ],
    [
      'hazel-cover-rose-ink',
      'hazel-cover-rose',
      4.5,
      'dark cover-rose-ink/cover-rose',
    ],
    ['hazel-control', 'hazel-surface', 3.0, 'dark control/surface >=3:1'],
  ]);
});
