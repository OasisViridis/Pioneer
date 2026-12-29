import type { BranchOrigin, Session } from '../../shared/contracts/workspace';

export type BranchOriginView =
  | { kind: 'available'; title: string; messageIndex: number }
  | { kind: 'unavailable' };

export function resolveBranchOrigin(
  origin: BranchOrigin | null | undefined,
  source: Session | undefined,
): BranchOriginView | null {
  if (!origin) return null;
  if (source?.id !== origin.sessionId) return { kind: 'unavailable' };
  if (
    origin.messageText.length > 0 &&
    source.messages.length > 0 &&
    source.messages[origin.messageIndex] !== origin.messageText
  ) {
    return { kind: 'unavailable' };
  }
  return {
    kind: 'available',
    title: source.title,
    messageIndex: origin.messageIndex,
  };
}
