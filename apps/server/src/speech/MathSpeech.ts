import type { SpeechMathRequest } from "@t3tools/contracts/readAloud";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

type Formula = (typeof SpeechMathRequest.Type)["formulas"][number];

export class MathSpeech extends Context.Service<
  MathSpeech,
  {
    readonly speak: (
      formulas: ReadonlyArray<Formula>,
      language: string,
    ) => Effect.Effect<ReadonlyArray<string | null>>;
  }
>()("t3/speech/MathSpeech") {}

export const layer = Layer.succeed(
  MathSpeech,
  MathSpeech.of({
    speak: (formulas) => Effect.succeed(formulas.map(() => null)),
  }),
);
