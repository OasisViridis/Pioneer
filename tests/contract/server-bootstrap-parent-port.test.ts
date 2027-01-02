import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import * as Effect from 'effect/Effect';
import * as Option from 'effect/Option';
import { DesktopBackendBootstrap } from '../../packages/contracts/src/desktopBootstrap';
import { readBootstrapEnvelopeFromParentPort } from '../../apps/server/src/bootstrap';
import {
  armParentPortBootstrap,
  PARENT_PORT_TIMEOUT_CODE,
  PARENT_PORT_UNAVAILABLE_CODE,
  takeParentPortBootstrapMessage,
  type ParentPortLike,
  type ParentPortMessageEventLike,
} from '../../apps/server/src/bootstrapParentPort';
import { findServerEntry } from '../../apps/desktop/src/main/server-supervisor';

type Listener = (event: ParentPortMessageEventLike) => void;

class FakeParentPort implements ParentPortLike {
  private readonly listeners = new Map<Listener, Listener>();
  public startCalled = false;

  once(_event: 'message', listener: Listener): void {
    const wrapped: Listener = (event) => {
      this.listeners.delete(listener);
      listener(event);
    };
    this.listeners.set(listener, wrapped);
  }

  off(_event: 'message', listener: Listener): void {
    const wrapped = this.listeners.get(listener);
    if (wrapped !== undefined) {
      this.listeners.delete(listener);
    }
  }

  emit(data: unknown): void {
    for (const listener of [...this.listeners.values()]) {
      listener({ data });
    }
  }

  listenerCount(): number {
    return this.listeners.size;
  }
}

const originalParentPortDescriptor = Object.getOwnPropertyDescriptor(
  process,
  'parentPort',
);
const originalResourcesPathDescriptor = Object.getOwnPropertyDescriptor(
  process,
  'resourcesPath',
);
const originalServerEntryEnv = process.env.PIONEER_SERVER_ENTRY;
const temporaryDirectories: string[] = [];

function setParentPort(port: FakeParentPort | undefined): void {
  if (port === undefined) {
    Reflect.deleteProperty(process, 'parentPort');
    return;
  }
  Object.defineProperty(process, 'parentPort', {
    value: port,
    configurable: true,
    writable: true,
  });
}

function setResourcesPath(resourcesPath: string | undefined): void {
  if (resourcesPath === undefined) {
    Reflect.deleteProperty(process, 'resourcesPath');
    return;
  }
  Object.defineProperty(process, 'resourcesPath', {
    value: resourcesPath,
    configurable: true,
    writable: true,
  });
}

afterEach(async () => {
  // Detach any armed fake-port listener by re-arming on an undefined port.
  Reflect.deleteProperty(process, 'parentPort');
  armParentPortBootstrap();
  if (originalParentPortDescriptor !== undefined) {
    Object.defineProperty(process, 'parentPort', originalParentPortDescriptor);
  }
  if (originalResourcesPathDescriptor !== undefined) {
    Object.defineProperty(
      process,
      'resourcesPath',
      originalResourcesPathDescriptor,
    );
  } else {
    Reflect.deleteProperty(process, 'resourcesPath');
  }
  if (originalServerEntryEnv === undefined) {
    delete process.env.PIONEER_SERVER_ENTRY;
  } else {
    process.env.PIONEER_SERVER_ENTRY = originalServerEntryEnv;
  }
  await Promise.all(
    temporaryDirectories
      .splice(0)
      .map((dir) => rm(dir, { recursive: true, force: true })),
  );
});

function makeBootstrapPayload(): typeof DesktopBackendBootstrap.Type {
  return {
    mode: 'desktop',
    noBrowser: true,
    port: 43123,
    t3Home: join(tmpdir(), 'pioneer-bootstrap-home'),
    host: '127.0.0.1',
    desktopBootstrapToken: 'test-bootstrap-token-0123456789',
    tailscaleServeEnabled: false,
    tailscaleServePort: 443,
  };
}

async function createTempDir(prefix: string): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), prefix));
  temporaryDirectories.push(dir);
  return dir;
}

describe('--bootstrap-parent-port server bootstrap', () => {
  it('decodes an object payload delivered after arming', async () => {
    const port = new FakeParentPort();
    setParentPort(port);
    armParentPortBootstrap();

    const expected = makeBootstrapPayload();
    setTimeout(() => {
      port.emit(expected);
    }, 10);

    const result = await Effect.runPromise(
      readBootstrapEnvelopeFromParentPort(DesktopBackendBootstrap, {
        timeoutMs: 2_000,
      }),
    );
    expect(Option.isSome(result)).toBe(true);
    if (Option.isSome(result)) {
      expect(result.value).toEqual(expected);
    }
  });

  it('decodes a JSON string payload', async () => {
    const port = new FakeParentPort();
    setParentPort(port);
    armParentPortBootstrap();

    const expected = makeBootstrapPayload();
    setTimeout(() => {
      port.emit(JSON.stringify(expected));
    }, 10);

    const result = await Effect.runPromise(
      readBootstrapEnvelopeFromParentPort(DesktopBackendBootstrap, {
        timeoutMs: 2_000,
      }),
    );
    expect(Option.isSome(result)).toBe(true);
    if (Option.isSome(result)) {
      expect(result.value).toEqual(expected);
    }
  });

  it('captures an early postMessage delivered before take/read awaits', async () => {
    const port = new FakeParentPort();
    setParentPort(port);
    armParentPortBootstrap();

    const expected = makeBootstrapPayload();
    port.emit(expected);
    expect(port.listenerCount()).toBe(0);

    const direct = await takeParentPortBootstrapMessage(1_000);
    expect(direct).toEqual(expected);

    // Re-arm to test early emission for the Effect reader path.
    armParentPortBootstrap();
    port.emit(JSON.stringify(expected));
    const result = await Effect.runPromise(
      readBootstrapEnvelopeFromParentPort(DesktopBackendBootstrap, {
        timeoutMs: 1_000,
      }),
    );
    expect(Option.isSome(result)).toBe(true);
    if (Option.isSome(result)) {
      expect(result.value).toEqual(expected);
    }
  });

  it('fails with BootstrapParentPortUnavailableError when process.parentPort is absent', async () => {
    setParentPort(undefined);
    armParentPortBootstrap();

    const error = await Effect.runPromise(
      Effect.flip(
        readBootstrapEnvelopeFromParentPort(DesktopBackendBootstrap, {
          timeoutMs: 100,
        }),
      ),
    );
    expect(error._tag).toBe('BootstrapParentPortUnavailableError');

    await expect(takeParentPortBootstrapMessage(100)).rejects.toMatchObject({
      code: PARENT_PORT_UNAVAILABLE_CODE,
    });
  });

  it('fails with BootstrapParentPortTimeoutError when no message arrives in time', async () => {
    const port = new FakeParentPort();
    setParentPort(port);
    armParentPortBootstrap();

    const error = await Effect.runPromise(
      Effect.flip(
        readBootstrapEnvelopeFromParentPort(DesktopBackendBootstrap, {
          timeoutMs: 30,
        }),
      ),
    );
    expect(error._tag).toBe('BootstrapParentPortTimeoutError');

    await expect(takeParentPortBootstrapMessage(30)).rejects.toMatchObject({
      code: PARENT_PORT_TIMEOUT_CODE,
    });
  });
});

describe('findServerEntry packaged lookup', () => {
  it('resolves <resourcesPath>/server/bin.mjs when isPackaged is true', async () => {
    const resourcesDir = await createTempDir('pioneer-resources-');
    const serverDir = join(resourcesDir, 'server');
    await mkdir(serverDir, { recursive: true });
    await writeFile(join(serverDir, 'bin.mjs'), '// bundled server\n', 'utf8');
    setResourcesPath(resourcesDir);
    delete process.env.PIONEER_SERVER_ENTRY;

    expect(findServerEntry(true)).toBe(join(serverDir, 'bin.mjs'));
  });

  it('falls back to resources/server/dist/bin.mjs and never walks repo source tree when packaged', async () => {
    const resourcesDir = await createTempDir('pioneer-resources-dist-');
    const distDir = join(resourcesDir, 'server', 'dist');
    await mkdir(distDir, { recursive: true });
    await writeFile(join(distDir, 'bin.mjs'), '// dist server\n', 'utf8');
    setResourcesPath(resourcesDir);
    delete process.env.PIONEER_SERVER_ENTRY;

    expect(findServerEntry(true)).toBe(join(distDir, 'bin.mjs'));

    const emptyResources = await createTempDir('pioneer-resources-empty-');
    setResourcesPath(emptyResources);
    expect(() => findServerEntry(true)).toThrow(/Could not locate packaged/);
  });
});
