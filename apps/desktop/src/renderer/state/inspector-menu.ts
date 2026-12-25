export const INSPECTOR_MENU_WIDTH_PX = 196;
export const INSPECTOR_MENU_EDGE_MARGIN_PX = 8;

export interface InspectorMenuAlignmentInput {
  launcherLeft: number;
  launcherRight: number;
  barLeft: number;
  barRight: number;
  clipLeft: number;
  clipRight: number;
  menuWidth?: number;
  margin?: number;
}

/**
 * Decide whether the inspector `+` dropdown should right-align (`--end`).
 *
 * Priority:
 * 1. Never clip against the enclosing overflow-hidden/viewport clip bounds if
 *    aligning to the right edge fits inside those bounds (or leaves more room).
 * 2. Otherwise, prefer staying inside the inspector bar when flipping fits.
 */
export function shouldAlignInspectorMenuEnd({
  launcherLeft,
  launcherRight,
  barLeft,
  barRight,
  clipLeft,
  clipRight,
  menuWidth = INSPECTOR_MENU_WIDTH_PX,
  margin = INSPECTOR_MENU_EDGE_MARGIN_PX,
}: InspectorMenuAlignmentInput): boolean {
  const overflowsClipRight = launcherLeft + menuWidth > clipRight - margin;
  if (overflowsClipRight) {
    const fitsClipLeft = launcherRight - menuWidth >= clipLeft + margin;
    if (fitsClipLeft) return true;
    return launcherRight - clipLeft > clipRight - launcherLeft;
  }
  const overflowsBarRight = launcherLeft + menuWidth > barRight - margin;
  const fitsBarLeft = launcherRight - menuWidth >= barLeft + margin;
  return overflowsBarRight && fitsBarLeft;
}
