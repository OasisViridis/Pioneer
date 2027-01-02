import type { PreviewClearProfileError, PreviewReportProfilesInput } from "@t3tools/contracts/preview";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import type * as Queue from "effect/Queue";
import * as Schema from "effect/Schema";
import type * as Scope from "effect/Scope";

export class ServerBrowserTabNotFoundError extends Schema.TaggedError<ServerBrowserTabNotFoundError>()(
  "ServerBrowserTabNotFoundError",
  { threadId: Schema.String, tabId: Schema.String },
) {
  override get message(): string {
    return "The server preview tab does not exist.";
  }
}

export class ServerBrowserLaunchError extends Schema.TaggedError<ServerBrowserLaunchError>()(
  "ServerBrowserLaunchError",
  { cause: Schema.Defect() },
) {
  override get message(): string {
    return "The server preview browser is disabled in Pioneer.";
  }
}

export type ServerBrowserViewerOutput =
  | { readonly _tag: "frame"; readonly data: Uint8Array; readonly ack: Effect.Effect<void>; readonly onReceived?: () => void }
  | { readonly _tag: "viewport"; readonly width: number; readonly height: number }
  | {
      readonly _tag: "control";
      readonly canOperate: boolean;
      readonly controller: "agent" | "you" | "another-viewer" | "unclaimed";
      readonly generation: number;
      readonly dialog: {
        readonly dialogId: string;
        readonly type: string;
        readonly message: string;
        readonly defaultValue: string;
        readonly authChallengeId?: string;
      } | null;
    }
  | { readonly _tag: "probe"; readonly x: number; readonly y: number; readonly editable: boolean }
  | { readonly _tag: "clipboard"; readonly text: string }
  | { readonly _tag: "pointer"; readonly phase: "move" | "click"; readonly x: number; readonly y: number; readonly sequence: number }
  | { readonly _tag: "fileChooser"; readonly id: string; readonly multiple: boolean; readonly accept: string }
  | { readonly _tag: "fileChooserClosed"; readonly id: string }
  | { readonly _tag: "selectMenu"; readonly id: string; readonly options: ReadonlyArray<{ readonly label: string; readonly disabled: boolean }>; readonly selectedIndex: number; readonly x: number; readonly y: number; readonly width: number; readonly height: number }
  | { readonly _tag: "selectMenuClosed"; readonly id: string }
  | { readonly _tag: "popup"; readonly tabId: string }
  | { readonly _tag: "download"; readonly id: string; readonly fileName: string; readonly sizeBytes: number }
  | { readonly _tag: "gone" }
  | { readonly _tag: "reconnect" };

export interface ServerBrowserViewer {
  readonly output: Queue.Dequeue<ServerBrowserViewerOutput>;
  readonly input: (message: unknown) => Effect.Effect<void>;
  readonly setPaused: (paused: boolean) => Effect.Effect<void>;
  readonly setFrameCap: (maxWidth: number, maxHeight: number) => Effect.Effect<void>;
}

export type ProfileReporter = (input: PreviewReportProfilesInput) => Effect.Effect<void>;

export class ServerBrowser extends Context.Service<
  ServerBrowser,
  {
    readonly attachViewer: (input: {
      readonly threadId: string;
      readonly tabId: string;
      readonly maxWidth: number;
      readonly maxHeight: number;
      readonly quality: number;
      readonly canOperate: boolean;
      readonly paused?: boolean;
    }) => Effect.Effect<
      ServerBrowserViewer,
      ServerBrowserTabNotFoundError | ServerBrowserLaunchError,
      Scope.Scope
    >;
    readonly answerFileChooser: (input: {
      readonly threadId: string;
      readonly tabId: string;
      readonly chooserId: string;
      readonly files: ReadonlyArray<{
        readonly name: string;
        readonly mimeType: string;
        readonly buffer: Buffer;
      }>;
    }) => Effect.Effect<boolean>;
    readonly openDownload: (input: {
      readonly threadId: string;
      readonly tabId: string;
      readonly downloadId: string;
    }) => Effect.Effect<Option.Option<{ readonly path: string; readonly fileName: string }>>;
    readonly clearProfile: (profileId: string) => Effect.Effect<void, PreviewClearProfileError>;
    readonly profileReporter: Effect.Effect<ProfileReporter, never, Scope.Scope>;
  }
>()("t3/preview/ServerBrowser") {}

export const layer = Layer.succeed(
  ServerBrowser,
  ServerBrowser.of({
    attachViewer: () => Effect.fail(new ServerBrowserLaunchError({ cause: new Error("Disabled") })),
    answerFileChooser: () => Effect.succeed(false),
    openDownload: () => Effect.succeed(Option.none()),
    clearProfile: () => Effect.void,
    profileReporter: Effect.succeed(() => Effect.void),
  }),
);
