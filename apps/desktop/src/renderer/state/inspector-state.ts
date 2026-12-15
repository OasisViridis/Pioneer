export type InspectorSurface =
  'diff' | 'preview' | 'context' | 'logs' | 'capabilities';

export const INSPECTOR_SURFACES: readonly InspectorSurface[] = [
  'diff',
  'preview',
  'context',
  'logs',
  'capabilities',
];

export type InspectorDiffMode = 'inline' | 'split';

export const INSPECTOR_DEFAULT_WIDTH = 440;
export const INSPECTOR_MIN_WIDTH = 340;
export const INSPECTOR_MAX_WIDTH = 680;
export const INSPECTOR_KEYBOARD_STEP = 24;
export const INSPECTOR_SHEET_MIN_MAIN_WIDTH = 460;

export interface InspectorState {
  readonly open: boolean;
  readonly activeSurface: InspectorSurface | null;
  readonly tabs: readonly InspectorSurface[];
  readonly width: number;
  readonly maximized: boolean;
  readonly diffMode: InspectorDiffMode;
  readonly hideTests: boolean;
}

export type InspectorAction =
  | { type: 'OPEN_SURFACE'; surface: InspectorSurface }
  | { type: 'ADD_SURFACE'; surface: InspectorSurface }
  | { type: 'TOGGLE_SURFACE'; surface: InspectorSurface }
  | { type: 'CLOSE_SURFACE'; surface: InspectorSurface }
  | { type: 'ACTIVATE_SURFACE'; surface: InspectorSurface }
  | { type: 'TOGGLE_PANEL' }
  | { type: 'SET_PANEL_OPEN'; open: boolean }
  | { type: 'SET_WIDTH'; width: number }
  | { type: 'STEP_WIDTH'; direction: 'increase' | 'decrease' }
  | { type: 'TOGGLE_MAXIMIZED' }
  | { type: 'SET_DIFF_MODE'; mode: InspectorDiffMode }
  | { type: 'SET_HIDE_TESTS'; hide: boolean }
  | { type: 'TOGGLE_HIDE_TESTS' };

function uniqueSurfaces(
  surfaces: readonly InspectorSurface[],
): readonly InspectorSurface[] {
  const result: InspectorSurface[] = [];
  for (const surface of surfaces) {
    if (!result.includes(surface)) result.push(surface);
  }
  return result;
}

export function clampInspectorWidth(width: number): number {
  if (!Number.isFinite(width)) return INSPECTOR_DEFAULT_WIDTH;
  return Math.round(
    Math.min(INSPECTOR_MAX_WIDTH, Math.max(INSPECTOR_MIN_WIDTH, width)),
  );
}

export function isInspectorSheetMode(
  bodyWidth: number,
  panelWidth: number,
): boolean {
  return bodyWidth - panelWidth < INSPECTOR_SHEET_MIN_MAIN_WIDTH;
}

export function isTestFilePath(relativePath: string): boolean {
  const normalized = relativePath.trim().replace(/\\/g, '/');
  if (normalized === '') return false;
  if (/(^|\/)(__tests__|tests)\//i.test(normalized)) return true;
  const fileName = normalized.slice(normalized.lastIndexOf('/') + 1);
  return /\.(test|spec)\./i.test(fileName);
}

export function createInspectorState(
  initial: Partial<InspectorState> = {},
): InspectorState {
  const tabs = uniqueSurfaces(initial.tabs ?? []);
  const activeSurface =
    initial.activeSurface !== undefined &&
    initial.activeSurface !== null &&
    tabs.includes(initial.activeSurface)
      ? initial.activeSurface
      : null;
  return {
    open: initial.open ?? false,
    activeSurface,
    tabs,
    width: clampInspectorWidth(initial.width ?? INSPECTOR_DEFAULT_WIDTH),
    maximized: initial.maximized ?? false,
    diffMode: initial.diffMode ?? 'inline',
    hideTests: initial.hideTests ?? false,
  };
}

function openSurface(
  state: InspectorState,
  surface: InspectorSurface,
): InspectorState {
  const tabs = state.tabs.includes(surface)
    ? state.tabs
    : [...state.tabs, surface];
  return { ...state, open: true, activeSurface: surface, tabs };
}

function closeSurface(
  state: InspectorState,
  surface: InspectorSurface,
): InspectorState {
  const closingIndex = state.tabs.indexOf(surface);
  if (closingIndex < 0) return state;
  const tabs = state.tabs.filter((tab) => tab !== surface);
  let activeSurface = state.activeSurface;
  if (state.activeSurface === surface) {
    const fallbackIndex = Math.min(closingIndex, tabs.length - 1);
    activeSurface = fallbackIndex >= 0 ? (tabs[fallbackIndex] ?? null) : null;
  }
  return { ...state, tabs, activeSurface };
}

export function inspectorReducer(
  state: InspectorState,
  action: InspectorAction,
): InspectorState {
  switch (action.type) {
    case 'OPEN_SURFACE':
    case 'ADD_SURFACE':
      return openSurface(state, action.surface);
    case 'TOGGLE_SURFACE':
      return state.tabs.includes(action.surface)
        ? closeSurface(state, action.surface)
        : openSurface(state, action.surface);
    case 'CLOSE_SURFACE':
      return closeSurface(state, action.surface);
    case 'ACTIVATE_SURFACE':
      if (!state.tabs.includes(action.surface)) return state;
      return { ...state, open: true, activeSurface: action.surface };
    case 'TOGGLE_PANEL': {
      if (state.open) return { ...state, open: false };
      const activeSurface =
        state.activeSurface !== null && state.tabs.includes(state.activeSurface)
          ? state.activeSurface
          : (state.tabs[0] ?? null);
      return { ...state, open: true, activeSurface };
    }
    case 'SET_PANEL_OPEN': {
      if (!action.open) return { ...state, open: false };
      const activeSurface =
        state.activeSurface !== null && state.tabs.includes(state.activeSurface)
          ? state.activeSurface
          : (state.tabs[0] ?? null);
      return { ...state, open: true, activeSurface };
    }
    case 'SET_WIDTH':
      return { ...state, width: clampInspectorWidth(action.width) };
    case 'STEP_WIDTH': {
      const delta =
        action.direction === 'increase'
          ? INSPECTOR_KEYBOARD_STEP
          : -INSPECTOR_KEYBOARD_STEP;
      return { ...state, width: clampInspectorWidth(state.width + delta) };
    }
    case 'TOGGLE_MAXIMIZED':
      return { ...state, maximized: !state.maximized };
    case 'SET_DIFF_MODE':
      return { ...state, diffMode: action.mode };
    case 'SET_HIDE_TESTS':
      return { ...state, hideTests: action.hide };
    case 'TOGGLE_HIDE_TESTS':
      return { ...state, hideTests: !state.hideTests };
  }
}
