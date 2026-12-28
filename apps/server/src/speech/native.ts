import type { SpeechStreamText } from "@t3tools/contracts/speech";

export interface NativeSpeechOptions {
  readonly language?: string;
  readonly translate?: boolean;
  readonly initialPrompt?: string;
  readonly timestamps?: unknown;
  readonly [key: string]: unknown;
}

export async function runNativeSpeechWorker(_mode: "discover" | "model", _moduleUrl?: string) {
  throw new Error("Local speech worker is disabled in this build.");
}

export async function listNativeSpeechGpuDevices(_moduleUrl?: string): Promise<Array<{ id: string; name: string }>> {
  return [];
}

export async function loadNativeSpeechModel(
  _path: string,
  _signal: AbortSignal,
  _moduleUrl?: string,
  _acceleration?: string,
  _vadPath?: string,
): Promise<{
  readonly backend: string;
  readonly languages: ReadonlyArray<string>;
  readonly supportsStreaming: boolean;
  readonly supportsLongForm: boolean;
  readonly supportsTranslation: boolean;
  readonly supportsVocabulary: boolean;
  readonly begin: (options: NativeSpeechOptions, filterSilence: boolean, vadPath?: string) => Promise<void>;
  readonly feed: (pcm: Float32Array) => Promise<{ readonly revision: number; readonly text: SpeechStreamText | null }>;
  readonly finish: () => Promise<string>;
  readonly reset: () => Promise<void>;
  readonly transcribe: (
    pcm: Float32Array,
    options: NativeSpeechOptions,
    filterSilence: boolean,
    vadPath?: string,
  ) => Promise<{ readonly text: string }>;
  readonly dispose: () => Promise<void>;
}> {
  throw new Error("Local speech model is disabled in this build.");
}
