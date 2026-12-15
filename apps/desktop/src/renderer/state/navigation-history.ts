import {
  LIBRARY_TAB_ID,
  type SessionTabId,
} from '../../shared/contracts/session-workspace';

export type NavigationTarget = SessionTabId;

export const MAX_NAVIGATION_HISTORY = 50;

export interface NavigationHistoryState {
  entries: NavigationTarget[];
  index: number;
}

function clampIndex(
  entries: readonly NavigationTarget[],
  index: number,
): number {
  if (entries.length === 0) return 0;
  if (!Number.isInteger(index)) return entries.length - 1;
  return Math.min(Math.max(index, 0), entries.length - 1);
}

export function createNavigationHistory(
  initialTarget: NavigationTarget = LIBRARY_TAB_ID,
): NavigationHistoryState {
  return { entries: [initialTarget], index: 0 };
}

export function currentNavigationTarget(
  history: NavigationHistoryState,
): NavigationTarget {
  if (history.entries.length === 0) return LIBRARY_TAB_ID;
  return (
    history.entries[clampIndex(history.entries, history.index)] ??
    LIBRARY_TAB_ID
  );
}

export function canNavigateBack(history: NavigationHistoryState): boolean {
  return clampIndex(history.entries, history.index) > 0;
}

export function canNavigateForward(history: NavigationHistoryState): boolean {
  const index = clampIndex(history.entries, history.index);
  return index < history.entries.length - 1;
}

export function pushNavigation(
  history: NavigationHistoryState,
  target: NavigationTarget,
): NavigationHistoryState {
  if (history.entries.length === 0) return createNavigationHistory(target);
  const index = clampIndex(history.entries, history.index);
  if (history.entries[index] === target) return history;
  const entries = [...history.entries.slice(0, index + 1), target];
  if (entries.length > MAX_NAVIGATION_HISTORY)
    entries.splice(0, entries.length - MAX_NAVIGATION_HISTORY);
  return { entries, index: entries.length - 1 };
}

export function navigateBack(
  history: NavigationHistoryState,
): NavigationHistoryState {
  const index = clampIndex(history.entries, history.index);
  if (index <= 0) return history;
  return { ...history, index: index - 1 };
}

export function navigateForward(
  history: NavigationHistoryState,
): NavigationHistoryState {
  const index = clampIndex(history.entries, history.index);
  if (index >= history.entries.length - 1) return history;
  return { ...history, index: index + 1 };
}

export function navigateHome(
  history: NavigationHistoryState,
): NavigationHistoryState {
  return pushNavigation(history, LIBRARY_TAB_ID);
}

export function pruneNavigationHistory(
  history: NavigationHistoryState,
  validTargets: ReadonlySet<NavigationTarget> | readonly NavigationTarget[],
): NavigationHistoryState {
  const valid =
    validTargets instanceof Set
      ? validTargets
      : new Set<NavigationTarget>(validTargets);
  const oldIndex = clampIndex(history.entries, history.index);
  const entries: NavigationTarget[] = [];
  const mappings = new Map<number, number>();
  for (
    let oldIndexCursor = 0;
    oldIndexCursor < history.entries.length;
    oldIndexCursor += 1
  ) {
    const target = history.entries[oldIndexCursor];
    if (target === undefined || !valid.has(target)) continue;
    const last = entries[entries.length - 1];
    if (last === target) {
      mappings.set(oldIndexCursor, entries.length - 1);
      continue;
    }
    entries.push(target);
    mappings.set(oldIndexCursor, entries.length - 1);
  }
  if (entries.length === 0) return createNavigationHistory(LIBRARY_TAB_ID);
  let nextIndex = mappings.get(oldIndex);
  if (nextIndex === undefined) {
    for (
      let oldIndexCursor = oldIndex - 1;
      oldIndexCursor >= 0;
      oldIndexCursor -= 1
    ) {
      const mapped = mappings.get(oldIndexCursor);
      if (mapped !== undefined) {
        nextIndex = mapped;
        break;
      }
    }
  }
  if (nextIndex === undefined) {
    for (
      let oldIndexCursor = oldIndex + 1;
      oldIndexCursor < history.entries.length;
      oldIndexCursor += 1
    ) {
      const mapped = mappings.get(oldIndexCursor);
      if (mapped !== undefined) {
        nextIndex = mapped;
        break;
      }
    }
  }
  nextIndex ??= entries.length - 1;
  if (
    entries.length === history.entries.length &&
    nextIndex === history.index &&
    entries.every((entry, index) => entry === history.entries[index])
  )
    return history;
  return { entries, index: clampIndex(entries, nextIndex) };
}
