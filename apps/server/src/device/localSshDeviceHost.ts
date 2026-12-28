import type { DeviceHostConfig, SshDeviceHostConfig } from "@t3tools/contracts/device";
import * as Effect from "effect/Effect";

export const isLocalSshDeviceHost = (_host: SshDeviceHostConfig): Effect.Effect<boolean> =>
  Effect.succeed(false);

export const remoteSshDeviceHosts = <Host extends DeviceHostConfig>(
  hosts: ReadonlyArray<Host>,
): Effect.Effect<Array<Host>> => Effect.succeed([...hosts]);
