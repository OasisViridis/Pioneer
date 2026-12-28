import type { SpeechSynthesisWord } from "@t3tools/contracts/readAloud";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import type { SpeechSpan } from "./localSynthesisWorker.ts";

export type AlignmentAudio = {
  readonly pcm: Int16Array;
  readonly rate: number;
  readonly startSeconds: number;
  readonly span: SpeechSpan;
};

export type AlignmentSession = {
  readonly push: (audio: AlignmentAudio) => Effect.Effect<ReadonlyArray<SpeechSynthesisWord>>;
  readonly finish: Effect.Effect<ReadonlyArray<SpeechSynthesisWord>>;
};

export class SpeechAligner extends Context.Service<
  SpeechAligner,
  {
    readonly session: (
      text: string,
      language: string,
    ) => Effect.Effect<AlignmentSession | undefined>;
  }
>()("t3/speech/SpeechAligner") {}

export function alignerSpelling(word: string): string | undefined {
  return word.toLowerCase();
}

export const layer = Layer.succeed(
  SpeechAligner,
  SpeechAligner.of({
    session: () => Effect.succeed(undefined),
  }),
);
