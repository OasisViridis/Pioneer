export const INBOX_ANCHOR_SELECTOR = '[data-inbox-anchor]';

export const POPOVER_FOCUSABLE_SELECTOR =
  'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

export type InboxDismissReason =
  'escape' | 'close-button' | 'navigate' | 'outside-click';

interface Focusable {
  focus(): void;
}

interface FocusQueryable {
  querySelector(selectors: string): unknown;
}

function isFocusable(value: unknown): value is Focusable {
  return (
    typeof value === 'object' &&
    value !== null &&
    'focus' in value &&
    typeof (value as { focus?: unknown }).focus === 'function'
  );
}

export function focusFirstPopoverControl(
  container: FocusQueryable | null,
): boolean {
  const target = container?.querySelector(POPOVER_FOCUSABLE_SELECTOR);
  if (!isFocusable(target)) return false;
  target.focus();
  return true;
}

export function focusInboxAnchor(doc: FocusQueryable = document): boolean {
  const anchor = doc.querySelector(INBOX_ANCHOR_SELECTOR);
  if (!isFocusable(anchor)) return false;
  anchor.focus();
  return true;
}

export function shouldRestoreInboxFocus(reason: InboxDismissReason): boolean {
  return reason === 'escape' || reason === 'close-button';
}

export function dismissInboxPopover(
  reason: InboxDismissReason,
  close: () => void,
  focusAnchor: () => unknown,
): boolean {
  close();
  if (!shouldRestoreInboxFocus(reason)) return false;
  focusAnchor();
  return true;
}

export function isPopoverFocusLost(
  container: { contains(node: Node | null): boolean } | null,
  activeElement: Node | null,
): boolean {
  return (
    container !== null &&
    (activeElement === null || !container.contains(activeElement))
  );
}

export function restorePopoverFocusIfLost(
  container: (FocusQueryable & { contains(node: Node | null): boolean }) | null,
  activeElement: Node | null,
): boolean {
  if (!isPopoverFocusLost(container, activeElement)) return false;
  return focusFirstPopoverControl(container);
}
