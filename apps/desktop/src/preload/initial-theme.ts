import {
  parseInitialThemeArg,
  type ResolvedTheme,
} from '../shared/contracts/settings';

export interface DocumentElementLike {
  dataset: DOMStringMap | Record<string, string | undefined>;
  style: { colorScheme: string };
}

export interface DocumentLike {
  documentElement: DocumentElementLike | null;
  addEventListener(
    type: string,
    listener: () => void,
    options?: { once?: boolean },
  ): void;
}

export interface MutationObserverLike {
  observe(target: Node, options?: MutationObserverInit): void;
  disconnect(): void;
}

export type MutationObserverConstructor = new (
  callback: MutationCallback,
) => MutationObserverLike;

export function readInitialThemeFromArgv(
  argv: readonly string[],
): ResolvedTheme | null {
  return parseInitialThemeArg(argv);
}

export function applyResolvedThemeToDocument(
  doc: Pick<DocumentLike, 'documentElement'>,
  theme: ResolvedTheme,
): boolean {
  const root = doc.documentElement;
  if (root === null) return false;
  root.dataset.theme = theme;
  root.style.colorScheme = theme;
  return true;
}

/**
 * Applies the main-resolved initial theme to `<html>` synchronously before
 * first paint without relaxing preload sandbox or CSP boundaries. If preload
 * executes before the HTML parser inserts `<html>`, a MutationObserver on
 * `document` catches it immediately (before stylesheets or renderer scripts),
 * with `readystatechange` and `DOMContentLoaded` as fallbacks.
 */
export function bootstrapInitialTheme(
  argv: readonly string[],
  doc: DocumentLike | undefined = typeof document === 'undefined'
    ? undefined
    : document,
  ObserverCtor:
    MutationObserverConstructor | undefined = typeof MutationObserver ===
  'undefined'
    ? undefined
    : MutationObserver,
): ResolvedTheme | null {
  const theme = readInitialThemeFromArgv(argv);
  if (theme === null || doc === undefined) return theme;
  if (applyResolvedThemeToDocument(doc, theme)) return theme;

  let observer: MutationObserverLike | null = null;
  const tryApply = (): boolean => {
    if (!applyResolvedThemeToDocument(doc, theme)) return false;
    observer?.disconnect();
    observer = null;
    return true;
  };

  if (ObserverCtor !== undefined) {
    try {
      observer = new ObserverCtor(() => {
        tryApply();
      });
      observer.observe(doc as unknown as Node, { childList: true });
    } catch {
      observer = null;
    }
  }

  doc.addEventListener(
    'readystatechange',
    () => {
      tryApply();
    },
    { once: true },
  );
  doc.addEventListener(
    'DOMContentLoaded',
    () => {
      tryApply();
    },
    { once: true },
  );

  return theme;
}
