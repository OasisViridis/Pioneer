export const MAX_SYNTHESIS_BYTES = 16 * 1024 * 1024;

export function isEncodableFormat(_rate: number, _channels: number): boolean {
  return false;
}

export async function streamingMp3Encoder(
  _rate: number,
  _channels: number,
): Promise<{
  readonly push: (chunk: Uint8Array) => { readonly pcm: Int16Array; readonly mp3: Uint8Array };
  readonly flush: () => Uint8Array;
}> {
  throw new Error("Local MP3 encoding is disabled in this build.");
}
