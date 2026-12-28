export interface SpeechSpan {
  readonly start: number;
  readonly end: number;
}

export interface LocalAlignmentModel {
  readonly align: (request: {
    readonly pcm: Int16Array;
    readonly rate: number;
    readonly words: ReadonlyArray<string>;
  }) => Promise<ReadonlyArray<{ readonly start: number; readonly end: number } | null>>;
  readonly close: () => Promise<void>;
}

export async function runLocalSynthesisWorker(): Promise<void> {
  throw new Error("Local speech synthesis is disabled in this build.");
}
