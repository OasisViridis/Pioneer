import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Schema from "effect/Schema";

export class SpeechCleanupInstallError extends Schema.TaggedError<SpeechCleanupInstallError>()(
  "SpeechCleanupInstallError",
  {
    stage: Schema.Literals(["download", "verification", "unpack"]),
    cause: Schema.optional(Schema.Defect()),
  },
) {}

export class SpeechCleanupTagger extends Context.Service<
  SpeechCleanupTagger,
  {
    readonly clean: (input: {
      readonly text: string;
      readonly asr: string;
      readonly terms: ReadonlyArray<string>;
    }) => Effect.Effect<string | undefined>;
    readonly release: Effect.Effect<void>;
  }
>()("t3/speech/cleanup/CleanupTagger/SpeechCleanupTagger") {}

export const layer = Layer.succeed(
  SpeechCleanupTagger,
  SpeechCleanupTagger.of({
    clean: () => Effect.succeed(undefined),
    release: Effect.void,
  }),
);
