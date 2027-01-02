import {
  EMPTY_SPEECH_SYNTHESIS_CATALOG,
  SpeechSynthesisError,
  type SpeechSynthesisCatalog,
  type SpeechSynthesisModelInstall,
  type SpeechSynthesisRequest,
} from "@t3tools/contracts/readAloud";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";

import type { SpeechSynthesisPart } from "./CloudSpeech.ts";
import type { LocalAlignmentModel } from "./localSynthesisWorker.ts";

class LocalSynthesisUnknownModel extends Schema.TaggedError<LocalSynthesisUnknownModel>()(
  "LocalSynthesisUnknownModel",
  {},
) {}
class LocalSynthesisUnsupportedPlatform extends Schema.TaggedError<LocalSynthesisUnsupportedPlatform>()(
  "LocalSynthesisUnsupportedPlatform",
  {},
) {}
class LocalSynthesisBusy extends Schema.TaggedError<LocalSynthesisBusy>()("LocalSynthesisBusy", {}) {}
class LocalSynthesisModelNotFound extends Schema.TaggedError<LocalSynthesisModelNotFound>()(
  "LocalSynthesisModelNotFound",
  {},
) {}
class LocalSynthesisInstallFailed extends Schema.TaggedError<LocalSynthesisInstallFailed>()(
  "LocalSynthesisInstallFailed",
  { cause: Schema.Defect() },
) {}

export type LocalSynthesisInstallError =
  | LocalSynthesisUnknownModel
  | LocalSynthesisUnsupportedPlatform
  | LocalSynthesisBusy
  | LocalSynthesisModelNotFound
  | LocalSynthesisInstallFailed;

export class LocalSpeechSynthesis extends Context.Service<
  LocalSpeechSynthesis,
  {
    readonly catalog: Effect.Effect<SpeechSynthesisCatalog>;
    readonly download: (
      modelId: string,
    ) => Effect.Effect<SpeechSynthesisCatalog, LocalSynthesisInstallError>;
    readonly cancel: (modelId: string) => Effect.Effect<SpeechSynthesisCatalog>;
    readonly prepare: (modelId: string) => Effect.Effect<void>;
    readonly link: (
      source: string,
    ) => Effect.Effect<SpeechSynthesisCatalog, LocalSynthesisInstallError>;
    readonly remove: (
      modelId: string,
    ) => Effect.Effect<SpeechSynthesisCatalog, LocalSynthesisInstallError>;
    readonly stream: (
      request: SpeechSynthesisRequest,
    ) => Stream.Stream<SpeechSynthesisPart, SpeechSynthesisError>;
    readonly wordTiming: Effect.Effect<SpeechSynthesisModelInstall | undefined>;
    readonly align: (
      request: Parameters<LocalAlignmentModel["align"]>[0],
    ) => Effect.Effect<Awaited<ReturnType<LocalAlignmentModel["align"]>>, SpeechSynthesisError>;
  }
>()("t3/speech/LocalSpeechSynthesis") {}

export function localSynthesisLanguage(_setting: string, _languages: readonly string[]) {
  return undefined;
}

export function localSynthesisRuntime() {
  return { error: "Local speech synthesis is disabled in Pioneer." };
}

export const layer = Layer.succeed(
  LocalSpeechSynthesis,
  LocalSpeechSynthesis.of({
    catalog: Effect.succeed(EMPTY_SPEECH_SYNTHESIS_CATALOG),
    download: () => Effect.fail(new LocalSynthesisUnsupportedPlatform({})),
    cancel: () => Effect.succeed(EMPTY_SPEECH_SYNTHESIS_CATALOG),
    prepare: () => Effect.void,
    link: () => Effect.fail(new LocalSynthesisUnsupportedPlatform({})),
    remove: () => Effect.fail(new LocalSynthesisUnsupportedPlatform({})),
    stream: () =>
      Stream.fail(
        new SpeechSynthesisError({
          provider: "local",
          reason: "unavailable",
        }),
      ),
    wordTiming: Effect.succeed(undefined),
    align: () =>
      Effect.fail(
        new SpeechSynthesisError({
          provider: "local",
          reason: "unavailable",
        }),
      ),
  }),
);
