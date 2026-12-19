import { describe, expect, it } from 'vitest';

import {
  DARK_WINDOW_BACKGROUND,
  LIGHT_WINDOW_BACKGROUND,
  resolveWindowBackgroundColor,
} from '../../apps/desktop/src/main/window';

describe('native window background color', () => {
  it('uses the V22 light and dark surface colors', () => {
    expect(LIGHT_WINDOW_BACKGROUND).toBe('#F6F5F1');
    expect(DARK_WINDOW_BACKGROUND).toBe('#151A23');
  });

  it.each([
    ['light', false, '#F6F5F1'],
    ['light', true, '#F6F5F1'],
    ['dark', false, '#151A23'],
    ['dark', true, '#151A23'],
    ['system', false, '#F6F5F1'],
    ['system', true, '#151A23'],
  ] as const)(
    'resolves %s with systemDark=%s to %s',
    (theme, systemDark, expected) => {
      expect(resolveWindowBackgroundColor(theme, systemDark)).toBe(expected);
    },
  );
});
