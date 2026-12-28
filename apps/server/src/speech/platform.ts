export function isSpeechPlatformSupported(
  _platform: string,
  _architecture: string,
  _libc: "gnu" | "musl" | undefined,
): boolean {
  return false;
}
