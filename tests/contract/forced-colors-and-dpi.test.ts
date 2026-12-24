import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const indexSourcePath = fileURLToPath(
  new URL('../../apps/desktop/src/renderer/index.tsx', import.meta.url),
);
const forcedColorsPath = fileURLToPath(
  new URL(
    '../../apps/desktop/src/renderer/styles/forced-colors.css',
    import.meta.url,
  ),
);
const overlaysPath = fileURLToPath(
  new URL(
    '../../apps/desktop/src/renderer/styles/v22-overlays.css',
    import.meta.url,
  ),
);
const agentChangesPath = fileURLToPath(
  new URL(
    '../../apps/desktop/src/renderer/styles/agent-changes.css',
    import.meta.url,
  ),
);

interface CssRule {
  readonly selector: string;
  readonly declarations: string;
}

function stripComments(css: string): string {
  return css.replace(/\/\*[\s\S]*?\*\//g, '');
}

function forcedColorsBodies(css: string): string[] {
  const source = stripComments(css).trim();
  const bodies: string[] = [];
  let cursor = 0;
  while (cursor < source.length) {
    while (cursor < source.length && /\s/.test(source.charAt(cursor))) {
      cursor += 1;
    }
    if (cursor >= source.length) break;
    const rest = source.slice(cursor);
    const header = /^@media\s*\(\s*forced-colors\s*:\s*active\s*\)\s*\{/.exec(
      rest,
    );
    if (header === null) {
      throw new Error(
        `Unexpected CSS outside forced-colors at offset ${String(cursor)}`,
      );
    }
    const matched = header[0];
    let depth = 1;
    let end = cursor + matched.length;
    while (end < source.length && depth > 0) {
      const character = source.charAt(end);
      if (character === '{') depth += 1;
      else if (character === '}') depth -= 1;
      end += 1;
    }
    if (depth !== 0) {
      throw new Error('Unbalanced @media (forced-colors: active) block');
    }
    bodies.push(source.slice(cursor + matched.length, end - 1));
    cursor = end;
  }
  if (bodies.length === 0) {
    throw new Error('Missing @media (forced-colors: active) block');
  }
  return bodies;
}

function parseRules(body: string): CssRule[] {
  const source = stripComments(body);
  const rules: CssRule[] = [];
  const pattern = /([^{}]+)\{([^{}]*)\}/g;
  for (const match of source.matchAll(pattern)) {
    const selectorText = match[1];
    const declarations = match[2];
    if (selectorText === undefined || declarations === undefined) continue;
    for (const selector of selectorText.split(',')) {
      const normalized = selector.trim();
      if (normalized.length > 0) {
        rules.push({ selector: normalized, declarations });
      }
    }
  }
  const unparsed = source.replace(pattern, '').trim();
  if (unparsed.length > 0) {
    throw new Error(`Unparsed CSS inside forced-colors: ${unparsed}`);
  }
  return rules;
}

function expectRule(
  rules: readonly CssRule[],
  selector: string,
  declarationPattern: RegExp,
): void {
  const declarations = rules
    .filter((rule) => rule.selector === selector)
    .map((rule) => rule.declarations);
  if (declarations.length === 0) {
    throw new Error(`Missing CSS rule for ${selector}`);
  }
  expect(
    declarations.some((value) => declarationPattern.test(value)),
    `${selector} does not match ${String(declarationPattern)}`,
  ).toBe(true);
}

function ruleBody(css: string, selector: string): string {
  const source = stripComments(css);
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = new RegExp(`(?:^|\\n)\\s*${escaped}\\s*\\{([^}]*)\\}`).exec(
    source,
  );
  if (match === null) {
    throw new Error(`Missing CSS rule for ${selector}`);
  }
  return match[1] ?? '';
}

describe('Windows High Contrast and 200% DPI pre-flight', () => {
  it('loads forced-colors.css as the final renderer stylesheet import', async () => {
    const source = await readFile(indexSourcePath, 'utf8');
    const importLines = source
      .split(/\r?\n/)
      .filter((line) => /^import\s/.test(line));
    expect(importLines.at(-1)).toBe("import './styles/forced-colors.css';");
  });

  it('wraps every forced-colors style rule inside @media (forced-colors: active)', async () => {
    const css = await readFile(forcedColorsPath, 'utf8');
    const bodies = forcedColorsBodies(css);
    const rules = bodies.flatMap(parseRules);
    expect(rules.length).toBeGreaterThan(20);
    expect(stripComments(css)).toMatch(
      /@media\s*\(\s*forced-colors\s*:\s*active\s*\)/,
    );
  });

  it('uses system colors for borders, focus, active cues and status dots', async () => {
    const css = await readFile(forcedColorsPath, 'utf8');
    const body = forcedColorsBodies(css).join('\n');
    const rules = parseRules(body);

    expect(body).not.toMatch(
      /#[0-9a-f]{3,8}\b|rgba?\(|hsla?\(|oklab\(|color-mix\(|var\(--/i,
    );
    expect(body).toMatch(/\bCanvasText\b/);
    expect(body).toMatch(/\bHighlight\b/);
    expect(body).toMatch(/\bHighlightText\b/);

    for (const selector of [
      '.v22-palette',
      '.v22-inbox',
      '.v22-toast',
      '.library-search',
      '.v22-quick-launch__form',
      '.v22-composer-popover',
      '.v22-permission-card',
      '.v22-permission-card__facts',
      '.v22-btn--outline',
    ]) {
      expectRule(rules, selector, /border:\s*1px solid CanvasText/);
    }

    for (const selector of [
      '.v22-sidebar-search input:focus-visible',
      '.library-search input:focus-visible',
      '.v22-quick-launch__input:focus-visible',
      '.v22-palette__search input:focus-visible',
      'button:focus-visible',
      '.v22-nav-btn:focus-visible',
      '.settings-nav__tab:focus-visible',
      '.v22-palette__item:focus-visible',
    ]) {
      expectRule(rules, selector, /outline:\s*2px solid Highlight/);
    }
    expectRule(rules, 'button:focus-visible', /outline-offset:\s*(?:1px|2px)/);
    expectRule(
      rules,
      '.v22-sidebar-search input:focus-visible',
      /outline-offset:\s*(?:1px|2px)/,
    );
    expectRule(
      rules,
      '.composer.v22-composer:has(textarea:focus-visible)',
      /outline:\s*2px solid Highlight/,
    );
    expectRule(rules, '.composer textarea:focus-visible', /outline:\s*none/);

    for (const selector of [
      '.v22-nav-btn--active',
      '.v22-thread-row__btn--active',
      '.v22-palette__item--selected',
      '.v22-composer-option--active',
      '.v22-inspector-tab--active',
      ".settings-nav__tab[aria-selected='true']",
      '.v22-seg-btn--active',
      '.settings-seg__option:has(input:checked)',
      '.project-poster--selected .project-poster__button',
    ]) {
      expectRule(
        rules,
        selector,
        /(?:outline:\s*2px solid Highlight|background:\s*Highlight)/,
      );
    }
    expectRule(
      rules,
      '.v22-palette__item--selected',
      /background:\s*Highlight/,
    );
    expectRule(rules, '.v22-palette__item--selected', /color:\s*HighlightText/);
    expectRule(
      rules,
      '.v22-composer-option--active',
      /background:\s*Highlight/,
    );
    expectRule(rules, '.v22-seg-btn--active', /color:\s*HighlightText/);

    for (const selector of [
      '.v22-status-dot',
      '.v22-thread-row__status[data-tone] .v22-status-dot',
      '.v22-inbox__item-reason[data-tone] .v22-status-dot',
      '.project-poster__dot',
      '.project-poster__dot[data-tone]',
    ]) {
      expectRule(rules, selector, /border:\s*1px solid CanvasText/);
      expectRule(rules, selector, /background:\s*CanvasText/);
    }
  });

  it('keeps primary button hover contrast inside forced-colors', async () => {
    const css = await readFile(forcedColorsPath, 'utf8');
    const rules = parseRules(forcedColorsBodies(css).join('\n'));
    for (const selector of [
      '.button--primary:hover',
      '.button--primary:hover:not(:disabled)',
      '.v22-btn--primary:hover',
      '.v22-btn--primary:hover:not(:disabled)',
      '.permission-card__action--primary:hover',
      '.permission-card__action--primary:hover:not(:disabled)',
      '.v22-quick-launch__send:hover',
      '.v22-quick-launch__send:hover:not(:disabled)',
      '.v22-scroll-pill:hover',
      '.v22-scroll-pill:hover:not(:disabled)',
    ]) {
      expectRule(rules, selector, /background:\s*Highlight/);
      expectRule(rules, selector, /color:\s*HighlightText/);
      expectRule(rules, `${selector} *`, /color:\s*HighlightText/);
    }
  });

  it('clamps the inbox popover to the viewport height for 200% DPI', async () => {
    const css = await readFile(overlaysPath, 'utf8');
    const body = ruleBody(css, '.v22-inbox');
    expect(body).toMatch(
      /max-height:\s*min\(460px,\s*calc\(100vh - 64px\)\);[\s\S]*max-height:\s*min\(460px,\s*calc\(100dvh - 64px\)\);/,
    );
    expect(body).not.toMatch(/(?:^|[;\s])max-height:\s*460px\s*;/);
  });

  it('lets the diff sticky toolbar wrap at narrow inspector widths', async () => {
    const css = await readFile(agentChangesPath, 'utf8');
    const body = ruleBody(css, '.v22-diff-sticky');
    expect(body).toMatch(/min-height:\s*40px/);
    expect(body).toMatch(/height:\s*auto/);
    expect(body).toMatch(/flex-wrap:\s*wrap/);
    expect(body).toMatch(/box-sizing:\s*border-box/);
    expect(body).toMatch(/padding:\s*4px 12px/);
    expect(body).toMatch(/row-gap:\s*4px/);
    expect(body).not.toMatch(/(?:^|[;\s])height:\s*40px\s*;/);
  });
});
