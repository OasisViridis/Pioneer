import type { ThreadId } from "@t3tools/contracts/baseSchemas";
import {
  type DeviceActionInput,
  type DeviceCloseInput,
  type DeviceConfigureInput,
  type DeviceDetail,
  type DeviceDetailInput,
  type DeviceError,
  type DeviceOpenInput,
  type DeviceServiceState,
  type DeviceSession,
  type DeviceShutdownInput,
  type DeviceSummary,
  type DeviceEasAccount,
  type DeviceEasAccountInput,
  type DeviceSimlockIdentity,
  type DeviceSimlockIdentityInput,
  type SshDeviceHostConfig,
  type DeviceHostSummary,
  DeviceHostId,
  DeviceId,
  DeviceOperationError,
  DeviceEasAccountError,
  DeviceSimlockIdentityError,
} from "@t3tools/contracts/device";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as PubSub from "effect/PubSub";
import * as Schema from "effect/Schema";
import type * as Scope from "effect/Scope";
import * as Stream from "effect/Stream";

import type * as DeviceHost from "./DeviceHost.ts";

export const DEVICE_HUB_ROUTE_PREFIX = "/api/device-hub";

export interface DeviceScreenshot {
  readonly device: DeviceSummary;
  readonly png: Uint8Array;
}

export interface DeviceReadiness extends DeviceHost.DeviceHostReady {
  readonly hostId: DeviceHostId;
}

export interface DeviceAgentReadiness extends DeviceReadiness {
  readonly agentDevice: DeviceHost.AgentDeviceEndpoint | null;
}

const DeviceHostName = Schema.Struct({ id: DeviceHostId, label: Schema.optional(Schema.String) });

export class DeviceHostAmbiguousError extends Schema.TaggedError<DeviceHostAmbiguousError>()(
  "DeviceHostAmbiguousError",
  { deviceId: DeviceId, hosts: Schema.Array(DeviceHostName) },
) {}

export class DeviceOnOtherHostError extends Schema.TaggedError<DeviceOnOtherHostError>()(
  "DeviceOnOtherHostError",
  { deviceId: DeviceId, host: DeviceHostName, hosts: Schema.Array(DeviceHostName) },
) {}

export class DeviceListFailedError extends Schema.TaggedError<DeviceListFailedError>()(
  "DeviceListFailedError",
  {
    deviceId: DeviceId,
    hosts: Schema.Array(Schema.Struct({ ...DeviceHostName.fields, detail: Schema.String })),
  },
) {}

export const isDeviceListFailedError = Schema.is(DeviceListFailedError);

export interface AgentDeviceLaunchers {
  readonly bind: (input: {
    readonly session: string;
    readonly targetArgs: ReadonlyArray<string>;
  }) => Effect.Effect<string, DeviceError>;
  readonly prune: (live: ReadonlySet<string>) => Effect.Effect<void>;
  readonly release?: (launcher: string) => Effect.Effect<void>;
}

export class DeviceService extends Context.Service<
  DeviceService,
  {
    readonly testHost: (config: SshDeviceHostConfig) => Effect.Effect<DeviceHostSummary, DeviceError>;
    readonly easAccount: (input: DeviceEasAccountInput) => Effect.Effect<DeviceEasAccount, DeviceEasAccountError>;
    readonly simlockIdentity: (input: DeviceSimlockIdentityInput) => Effect.Effect<DeviceSimlockIdentity, DeviceSimlockIdentityError>;
    readonly agentTarget: (input: { threadId: ThreadId; hostId: DeviceHostId; deviceId: DeviceId }) => Effect.Effect<
      {
        readonly agentDeviceId: string | null;
        readonly session: string;
        readonly args: ReadonlyArray<string>;
        readonly installDirectory?: string | undefined;
      },
      DeviceError
    >;
    readonly agentLauncher: (input: {
      readonly threadId: ThreadId;
      readonly hostId: DeviceHostId;
      readonly deviceId: DeviceId;
      readonly targetArgs: ReadonlyArray<string>;
    }) => Effect.Effect<Option.Option<string>, DeviceError>;
    readonly state: Effect.Effect<DeviceServiceState>;
    readonly subscribe: Effect.Effect<PubSub.Subscription<DeviceServiceState>, never, Scope.Scope>;
    readonly configure: (input: DeviceConfigureInput) => Effect.Effect<DeviceServiceState, DeviceError>;
    readonly list: Effect.Effect<DeviceServiceState, DeviceError>;
    readonly updateTool: (tool: "hub" | "agent") => Effect.Effect<DeviceServiceState, DeviceError>;
    readonly inspect: Effect.Effect<DeviceServiceState>;
    readonly retryHost: (hostId: DeviceHostId) => Effect.Effect<DeviceServiceState, DeviceError>;
    readonly open: (input: DeviceOpenInput, context?: DeviceHost.DeviceOpenContext) => Effect.Effect<DeviceSession, DeviceError>;
    readonly close: (input: DeviceCloseInput) => Effect.Effect<void, DeviceError>;
    readonly stopLocalHelpers: Effect.Effect<void>;
    readonly shutdown: (input: DeviceShutdownInput) => Effect.Effect<void, DeviceError>;
    readonly detail: (input: DeviceDetailInput) => Effect.Effect<DeviceDetail, DeviceError>;
    readonly action: (input: DeviceActionInput) => Effect.Effect<DeviceDetail, DeviceError>;
    readonly screenshot: (input: { readonly hostId?: DeviceHostId | undefined; readonly deviceId: DeviceId }) => Effect.Effect<DeviceScreenshot, DeviceError>;
    readonly locateDevice: (input: { readonly hostId?: DeviceHostId | undefined; readonly deviceId: DeviceId }) => Effect.Effect<
      Option.Option<DeviceSummary>,
      DeviceHostAmbiguousError | DeviceOnOtherHostError | DeviceListFailedError
    >;
    readonly locateSession: (input: { readonly threadId: ThreadId; readonly hostId?: DeviceHostId | undefined; readonly deviceId: DeviceId }) => Effect.Effect<
      Option.Option<DeviceSession>,
      DeviceHostAmbiguousError | DeviceOnOtherHostError
    >;
    readonly readiness: (hostId?: DeviceHostId) => Effect.Effect<DeviceReadiness, DeviceError>;
    readonly readinessIfSupported: (hostId?: DeviceHostId) => Effect.Effect<DeviceReadiness | null, DeviceError>;
    readonly agentReadinessIfSupported: (hostId?: DeviceHostId) => Effect.Effect<DeviceAgentReadiness | null, DeviceError>;
    readonly currentReadiness: (hostId?: DeviceHostId) => Effect.Effect<DeviceReadiness | null>;
    readonly sessionsForThread: (threadId: ThreadId) => Effect.Effect<ReadonlyArray<DeviceSession>>;
    readonly agentClaims: (input: { readonly threadId: ThreadId; readonly hostId: DeviceHostId; readonly deviceId: DeviceId }) => Effect.Effect<ReadonlyArray<DeviceSession>>;
    readonly releaseIdleClaim: (claim: DeviceSession, idle: Effect.Effect<boolean>) => Effect.Effect<boolean, DeviceError>;
  }
>()("t3/device/DeviceService") {}

const EMPTY_STATE: DeviceServiceState = {
  hostStatus: "disabled",
  hostStatuses: {},
  hosts: [],
  devices: [],
  sessions: [],
  onboardingCompleted: false,
  agentAccessEnabled: false,
  hubBasePath: DEVICE_HUB_ROUTE_PREFIX,
  revision: 0,
};

const disabledError = (operation: string) =>
  new DeviceOperationError({
    reason: "command_failed",
    operation,
    cause: "Device hosts are disabled in Pioneer.",
  });

export const make = Effect.gen(function* () {
  const pubsub = yield* PubSub.unbounded<DeviceServiceState>();
  return DeviceService.of({
    testHost: () => Effect.fail(disabledError("testHost")),
    easAccount: () => Effect.fail(new DeviceEasAccountError({ reason: "Device hosts are disabled in Pioneer." })),
    simlockIdentity: () => Effect.fail(new DeviceSimlockIdentityError({ reason: "Device hosts are disabled in Pioneer." })),
    agentTarget: () => Effect.fail(disabledError("agentTarget")),
    agentLauncher: () => Effect.fail(disabledError("agentLauncher")),
    state: Effect.succeed(EMPTY_STATE),
    subscribe: PubSub.subscribe(pubsub),
    configure: () => Effect.succeed(EMPTY_STATE),
    list: Effect.succeed(EMPTY_STATE),
    updateTool: () => Effect.succeed(EMPTY_STATE),
    inspect: Effect.succeed(EMPTY_STATE),
    retryHost: () => Effect.succeed(EMPTY_STATE),
    open: () => Effect.fail(disabledError("open")),
    close: () => Effect.void,
    stopLocalHelpers: Effect.void,
    shutdown: () => Effect.void,
    detail: () => Effect.fail(disabledError("detail")),
    action: () => Effect.fail(disabledError("action")),
    screenshot: () => Effect.fail(disabledError("screenshot")),
    locateDevice: () => Effect.succeed(Option.none()),
    locateSession: () => Effect.succeed(Option.none()),
    readiness: () => Effect.fail(disabledError("readiness")),
    readinessIfSupported: () => Effect.succeed(null),
    agentReadinessIfSupported: () => Effect.succeed(null),
    currentReadiness: () => Effect.succeed(null),
    sessionsForThread: () => Effect.succeed([]),
    agentClaims: () => Effect.succeed([]),
    releaseIdleClaim: () => Effect.succeed(false),
  });
});

export const layer = Layer.effect(DeviceService, make);

export const stateStream = (service: DeviceService["Service"]): Stream.Stream<DeviceServiceState> =>
  Stream.fromEffect(service.state);
