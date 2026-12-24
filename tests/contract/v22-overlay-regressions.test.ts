import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

import {
  INBOX_ANCHOR_SELECTOR,
  POPOVER_FOCUSABLE_SELECTOR,
  focusFirstPopoverControl,
  focusInboxAnchor,
  shouldRestorePopoverFocus,
} from '../../apps/desktop/src/renderer/state/overlay-focus';
import { resultReviewKey } from '../../apps/desktop/src/renderer/state/result-review';

const rendererRoot = path.join(
  process.cwd(),
  'apps',
  'desktop',
  'src',
  'renderer',
);

function readRendererFile(...segments: string[]): string {
  return readFileSync(path.join(rendererRoot, ...segments), 'utf8');
}

describe('V22 overlay focus helpers', () => {
  it('focuses the first focusable control inside the popover', () => {
    const focused: string[] = [];
    const container = {
      querySelector: (selector: string) => {
        expect(selector).toBe(POPOVER_FOCUSABLE_SELECTOR);
        return {
          focus: () => {
            focused.push('first');
          },
        };
      },
    };
    expect(focusFirstPopoverControl(container)).toBe(true);
    expect(focused).toEqual(['first']);
    expect(focusFirstPopoverControl(null)).toBe(false);
    expect(focusFirstPopoverControl({ querySelector: () => null })).toBe(false);
  });

  it('focuses the inbox anchor when closing the popover', () => {
    const focused: string[] = [];
    const doc = {
      querySelector: (selector: string) => {
        expect(selector).toBe(INBOX_ANCHOR_SELECTOR);
        return {
          focus: () => {
            focused.push('anchor');
          },
        };
      },
    };
    expect(focusInboxAnchor(doc)).toBe(true);
    expect(focused).toEqual(['anchor']);
    expect(focusInboxAnchor({ querySelector: () => null })).toBe(false);
  });

  it('restores focus only when focus was inside the popover', () => {
    const inside = { nodeName: 'BUTTON' } as unknown as Node;
    const outside = { nodeName: 'BUTTON' } as unknown as Node;
    const container = {
      contains: (node: Node | null) => node === inside,
    };
    expect(shouldRestorePopoverFocus(container, inside)).toBe(true);
    expect(shouldRestorePopoverFocus(container, outside)).toBe(false);
    expect(shouldRestorePopoverFocus(null, inside)).toBe(false);
    expect(shouldRestorePopoverFocus(container, null)).toBe(false);
  });
});

describe('RevealResult review key', () => {
  const base = {
    sessionId: 'session:alpha',
    projectId: 'project:alpha',
    runId: 'run:1',
    revision: 1,
  } as const;

  it('keeps the same key for the same run identity and path', () => {
    expect(resultReviewKey({ ...base }, 'README.md')).toBe(
      resultReviewKey({ ...base }, 'README.md'),
    );
  });

  it('changes the key when the run identity or path changes', () => {
    const key = resultReviewKey({ ...base }, 'README.md');
    expect(resultReviewKey({ ...base, runId: 'run:2' }, 'README.md')).not.toBe(
      key,
    );
    expect(resultReviewKey({ ...base, revision: 2 }, 'README.md')).not.toBe(
      key,
    );
    expect(
      resultReviewKey({ ...base, sessionId: 'session:beta' }, 'README.md'),
    ).not.toBe(key);
    expect(
      resultReviewKey({ ...base, projectId: 'project:beta' }, 'README.md'),
    ).not.toBe(key);
    expect(resultReviewKey({ ...base }, 'src/app.ts')).not.toBe(key);
  });
});

describe('V22 overlay regression wiring', () => {
  it('guards the CommandPalette window Escape listener against IME composition', () => {
    const source = readRendererFile('components', 'V22Overlays.tsx');
    expect(source).toMatch(
      /if \(shouldIgnoreComposerShortcut\(event\)\) return;\s*\n\s*if \(event\.key === 'Escape'\)/,
    );
  });

  it('restores focus for non-navigating CommandPalette theme commands', () => {
    const source = readRendererFile('components', 'V22Overlays.tsx');
    const start = source.indexOf('for (const item of themeCommands)');
    const end = source.indexOf('if (activeSession)', start);
    expect(start).toBeGreaterThan(-1);
    expect(end).toBeGreaterThan(start);
    const themeBlock = source.slice(start, end);
    expect(themeBlock).toContain('onClose();');
    expect(themeBlock).not.toContain('onClose(true)');
  });

  it('moves focus into the InboxPopover and restores it on every close path', () => {
    const source = readRendererFile('components', 'V22Overlays.tsx');
    const start = source.indexOf('export function InboxPopover');
    expect(start).toBeGreaterThan(-1);
    const inboxSource = source.slice(start);
    expect(inboxSource).toContain('focusFirstPopoverControl(ref.current)');
    expect(inboxSource).toContain('focusInboxAnchor()');
    expect(inboxSource).toContain('shouldRestorePopoverFocus(');
    expect(inboxSource).toMatch(
      /event\.key === 'Escape'[\s\S]*?focusInboxAnchor\(\)/,
    );
    expect(inboxSource).toMatch(
      /shouldRestorePopoverFocus\([\s\S]*?if \(restoreFocus\) focusInboxAnchor\(\)/,
    );
    const restored = inboxSource.match(/closeAndRestoreFocus\(\)/g) ?? [];
    expect(restored.length).toBeGreaterThanOrEqual(2);
    expect(inboxSource).toContain('onClick={closeAndRestoreFocus}');
  });

  it('guards SessionTabStrip shortcuts while a modal dialog is open', () => {
    const source = readRendererFile('components', 'SessionTabStrip.tsx');
    const start = source.indexOf('const shortcut =');
    const end = source.indexOf(
      "window.addEventListener('keydown', shortcut)",
      start,
    );
    expect(start).toBeGreaterThan(-1);
    expect(end).toBeGreaterThan(start);
    const shortcutBlock = source.slice(start, end);
    const guard = shortcutBlock.indexOf(
      `document.querySelector('[role="dialog"], dialog[open]')`,
    );
    expect(guard).toBeGreaterThan(-1);
    expect(guard).toBeLessThan(shortcutBlock.indexOf("event.code === 'KeyW'"));
  });

  it('keys RevealResult by the reviewed run identity', () => {
    const source = readRendererFile('components', 'RunOutputs.tsx');
    expect(source).toMatch(
      /<RevealResult\s+key=\{resultReviewKey\(review\.identity, review\.path\)\}/,
    );
  });

  it('handles rejected RunPanel launch and stop calls without unhandled rejections', () => {
    const source = readRendererFile('components', 'RunPanel.tsx');
    expect(source).toMatch(
      /runViews\s*\.launch\(\{[\s\S]*?\}\)\s*\.catch\(\(\) => undefined\)/,
    );
    expect(source).toMatch(
      /runViews\s*\.stop\(\{[\s\S]*?\}\)\s*\.catch\(\(\) => undefined\)/,
    );
  });
});
