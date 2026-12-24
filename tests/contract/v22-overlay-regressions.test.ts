import { describe, expect, it, vi } from 'vitest';

import { createPaletteThemeCommands } from '../../apps/desktop/src/renderer/state/command-palette';
import {
  resolveSessionTabShortcut,
  shouldCloseOverlayOnEscape,
  type SessionTabShortcutEvent,
} from '../../apps/desktop/src/renderer/state/keyboard-guards';
import {
  INBOX_ANCHOR_SELECTOR,
  POPOVER_FOCUSABLE_SELECTOR,
  dismissInboxPopover,
  focusFirstPopoverControl,
  focusInboxAnchor,
  isPopoverFocusLost,
  restorePopoverFocusIfLost,
  shouldRestoreInboxFocus,
  type InboxDismissReason,
} from '../../apps/desktop/src/renderer/state/overlay-focus';
import { resultReviewKey } from '../../apps/desktop/src/renderer/state/result-review';
import type { ThemePreference } from '../../apps/desktop/src/shared/contracts/settings';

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

  it('restores the inbox anchor only for Escape and the close button', () => {
    expect(shouldRestoreInboxFocus('escape')).toBe(true);
    expect(shouldRestoreInboxFocus('close-button')).toBe(true);
    expect(shouldRestoreInboxFocus('navigate')).toBe(false);
    expect(shouldRestoreInboxFocus('outside-click')).toBe(false);

    const cases: readonly [InboxDismissReason, boolean][] = [
      ['escape', true],
      ['close-button', true],
      ['navigate', false],
      ['outside-click', false],
    ];
    for (const [reason, expected] of cases) {
      const calls: string[] = [];
      const restored = dismissInboxPopover(
        reason,
        () => {
          calls.push('close');
        },
        () => {
          calls.push('focus');
        },
      );
      expect(restored).toBe(expected);
      expect(calls).toEqual(expected ? ['close', 'focus'] : ['close']);
    }
  });

  it('refocuses the popover only when focus fell outside it', () => {
    const inside = { nodeName: 'BUTTON' } as unknown as Node;
    const outside = { nodeName: 'BUTTON' } as unknown as Node;
    const focused: string[] = [];
    const container = {
      contains: (node: Node | null) => node === inside,
      querySelector: (selector: string) => {
        expect(selector).toBe(POPOVER_FOCUSABLE_SELECTOR);
        return {
          focus: () => {
            focused.push('first');
          },
        };
      },
    };
    expect(isPopoverFocusLost(container, inside)).toBe(false);
    expect(isPopoverFocusLost(container, outside)).toBe(true);
    expect(isPopoverFocusLost(container, null)).toBe(true);
    expect(isPopoverFocusLost(null, inside)).toBe(false);

    expect(restorePopoverFocusIfLost(container, inside)).toBe(false);
    expect(focused).toEqual([]);
    expect(restorePopoverFocusIfLost(container, outside)).toBe(true);
    expect(focused).toEqual(['first']);
    expect(restorePopoverFocusIfLost(container, null)).toBe(true);
    expect(focused).toEqual(['first', 'first']);
    expect(restorePopoverFocusIfLost(null, null)).toBe(false);
  });
});

describe('V22 keyboard guards', () => {
  it('closes overlays on Escape only when IME composition is not active', () => {
    expect(shouldCloseOverlayOnEscape({ key: 'Escape' })).toBe(true);
    expect(shouldCloseOverlayOnEscape({ key: 'Enter' })).toBe(false);
    expect(
      shouldCloseOverlayOnEscape({ key: 'Escape', isComposing: true }),
    ).toBe(false);
    expect(shouldCloseOverlayOnEscape({ key: 'Escape', keyCode: 229 })).toBe(
      false,
    );
  });

  it('resolves session tab shortcuts and blocks them behind dialogs', () => {
    const base: SessionTabShortcutEvent = {
      altKey: true,
      ctrlKey: false,
      metaKey: false,
      shiftKey: false,
      code: 'KeyW',
    };
    const openContext = { hasOpenDialog: false, isInputTarget: false };

    expect(resolveSessionTabShortcut(base, openContext)).toBe('close-tab');
    expect(
      resolveSessionTabShortcut(
        { ...base, shiftKey: true, code: 'KeyT' },
        openContext,
      ),
    ).toBe('reopen-tab');
    expect(
      resolveSessionTabShortcut(base, { ...openContext, hasOpenDialog: true }),
    ).toBeNull();
    expect(
      resolveSessionTabShortcut(
        { ...base, shiftKey: true, code: 'KeyT' },
        { ...openContext, hasOpenDialog: true },
      ),
    ).toBeNull();
    expect(
      resolveSessionTabShortcut(base, { ...openContext, isInputTarget: true }),
    ).toBeNull();
    expect(
      resolveSessionTabShortcut({ ...base, isComposing: true }, openContext),
    ).toBeNull();
    expect(
      resolveSessionTabShortcut({ ...base, keyCode: 229 }, openContext),
    ).toBeNull();
    expect(
      resolveSessionTabShortcut({ ...base, ctrlKey: true }, openContext),
    ).toBeNull();
    expect(
      resolveSessionTabShortcut({ ...base, metaKey: true }, openContext),
    ).toBeNull();
    expect(
      resolveSessionTabShortcut({ ...base, altKey: false }, openContext),
    ).toBeNull();
    expect(
      resolveSessionTabShortcut({ ...base, code: 'KeyQ' }, openContext),
    ).toBeNull();
    expect(
      resolveSessionTabShortcut(
        { ...base, shiftKey: true, code: 'KeyW' },
        openContext,
      ),
    ).toBeNull();
  });
});

describe('CommandPalette theme commands', () => {
  it('applies theme commands and closes without suppressing focus restore', () => {
    const appliedThemes: ThemePreference[] = [];
    const toasts: { text: string; tone: string | undefined }[] = [];
    const close = vi.fn();
    const commands = createPaletteThemeCommands({
      onSetTheme: (theme) => {
        appliedThemes.push(theme);
      },
      onToast: (text, tone) => {
        toasts.push({ text, tone });
      },
      onClose: close,
    });

    expect(commands.map((command) => command.id)).toEqual([
      'theme-dark',
      'theme-light',
      'theme-system',
    ]);
    for (const command of commands) {
      command.execute();
      expect(appliedThemes.at(-1)).toBe(command.theme);
      expect(toasts.at(-1)).toEqual({ text: command.toast, tone: 'ok' });
      expect(close.mock.calls.at(-1)).toEqual([]);
    }
    expect(close).toHaveBeenCalledTimes(commands.length);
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
