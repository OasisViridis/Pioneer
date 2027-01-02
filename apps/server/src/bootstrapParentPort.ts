// oxlint-disable t3code/no-global-process-runtime -- parentPort bootstrap must be armed before the Effect runtime starts.

export interface ParentPortMessageEventLike {
  readonly data: unknown;
}

export interface ParentPortLike {
  once(event: "message", listener: (event: ParentPortMessageEventLike) => void): unknown;
  off?(event: "message", listener: (event: ParentPortMessageEventLike) => void): unknown;
  removeListener?(
    event: "message",
    listener: (event: ParentPortMessageEventLike) => void,
  ): unknown;
  start?(): void;
}

export const PARENT_PORT_UNAVAILABLE_CODE = "PIONEER_PARENT_PORT_UNAVAILABLE";
export const PARENT_PORT_TIMEOUT_CODE = "PIONEER_PARENT_PORT_TIMEOUT";

let armedPort: ParentPortLike | null = null;
let armedListener: ((event: ParentPortMessageEventLike) => void) | null = null;
let hasMessage = false;
let capturedMessage: unknown;
let pendingMessage: Promise<unknown> | null = null;
let settleMessage: ((value: unknown) => void) | null = null;

function getParentPort(): ParentPortLike | undefined {
  return (process as { parentPort?: ParentPortLike }).parentPort;
}

function detachListener(): void {
  if (armedPort !== null && armedListener !== null) {
    if (armedPort.off !== undefined) {
      armedPort.off("message", armedListener);
    } else {
      armedPort.removeListener?.("message", armedListener);
    }
  }
  armedPort = null;
  armedListener = null;
}

export function armParentPortBootstrap(): void {
  const port = getParentPort();
  detachListener();
  hasMessage = false;
  capturedMessage = undefined;
  settleMessage = null;
  pendingMessage = null;

  if (port === undefined) return;

  pendingMessage = new Promise<unknown>((resolve) => {
    settleMessage = resolve;
  });

  const onMessage = (event: ParentPortMessageEventLike): void => {
    hasMessage = true;
    capturedMessage = event.data;
    const resolve = settleMessage;
    settleMessage = null;
    resolve?.(event.data);
  };

  armedPort = port;
  armedListener = onMessage;
  port.once("message", onMessage);
  port.start?.();
}

export async function takeParentPortBootstrapMessage(timeoutMs = 5_000): Promise<unknown> {
  const port = getParentPort();
  if (port === undefined) {
    throw Object.assign(
      new Error("process.parentPort is unavailable; --bootstrap-parent-port requires Electron utilityProcess."),
      { code: PARENT_PORT_UNAVAILABLE_CODE },
    );
  }

  if (armedPort !== port) {
    armParentPortBootstrap();
  }

  if (hasMessage) return capturedMessage;

  const promise = pendingMessage;
  if (promise === null) {
    throw Object.assign(new Error("process.parentPort bootstrap listener could not be armed."), {
      code: PARENT_PORT_UNAVAILABLE_CODE,
    });
  }

  let timer: NodeJS.Timeout | undefined;
  try {
    return await new Promise<unknown>((resolve, reject) => {
      timer = setTimeout(() => {
        reject(
          Object.assign(
            new Error(`Timed out after ${String(timeoutMs)}ms waiting for process.parentPort bootstrap message.`),
            { code: PARENT_PORT_TIMEOUT_CODE },
          ),
        );
      }, timeoutMs);
      void promise.then(resolve, reject);
    });
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}
