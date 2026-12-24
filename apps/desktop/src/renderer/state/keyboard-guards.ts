import { shouldIgnoreComposerShortcut } from './composer-commands';

export interface OverlayEscapeEvent {
  key: string;
  isComposing?: boolean;
  keyCode?: number;
}

export function shouldCloseOverlayOnEscape(event: OverlayEscapeEvent): boolean {
  return event.key === 'Escape' && !shouldIgnoreComposerShortcut(event);
}

export interface SessionTabShortcutEvent {
  altKey: boolean;
  ctrlKey: boolean;
  metaKey: boolean;
  shiftKey: boolean;
  code: string;
  isComposing?: boolean;
  keyCode?: number;
}

export type SessionTabShortcut = 'close-tab' | 'reopen-tab';

export function resolveSessionTabShortcut(
  event: SessionTabShortcutEvent,
  context: { hasOpenDialog: boolean; isInputTarget: boolean },
): SessionTabShortcut | null {
  if (shouldIgnoreComposerShortcut(event) || context.isInputTarget) return null;
  if (context.hasOpenDialog) return null;
  if (!event.altKey || event.ctrlKey || event.metaKey) return null;
  if (!event.shiftKey && event.code === 'KeyW') return 'close-tab';
  if (event.shiftKey && event.code === 'KeyT') return 'reopen-tab';
  return null;
}
