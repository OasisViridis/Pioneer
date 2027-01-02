import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  AuthExpiredError,
  PioneerServerClient,
  formatRpcError,
  type WireShellSnapshot,
  type WireThreadDetailSnapshot,
  type WireThreadProjection,
  type WireThreadShell,
  type WireThreadStreamItem,
} from '../../apps/desktop/src/renderer/client/pioneer-server-client';
import {
  PermissionCard,
  type PermissionCardProps,
} from '../../apps/desktop/src/renderer/components/PermissionCard';
import {
  PioneerStore,
  type PioneerToastEvent,
} from '../../apps/desktop/src/renderer/state/pioneer-store';
import type { ServerConnectionInfo } from '../../apps/desktop/src/shared/contracts/desktop-bridge';
import {
  DEFAULT_RUNTIME_MODE,
  type ProjectSummary,
} from '../../apps/desktop/src/shared/contracts/workspace';

class FakeWebSocket {
  static readonly CONNECTING = 0;
  static readonly OPEN = 1;
  static readonly CLOSING = 2;
  static readonly CLOSED = 3;
  static instances: FakeWebSocket[] = [];

  readyState = FakeWebSocket.CONNECTING;
  readonly sent: string[] = [];
  private readonly listeners = new Map<
    string,
    Set<{ fn: (event: unknown) => void; once: boolean }>
  >();

  constructor(readonly url: string) {
    FakeWebSocket.instances.push(this);
  }

  addEventListener(
    type: string,
    listener: (event: unknown) => void,
    options?: { once?: boolean },
  ): void {
    let set = this.listeners.get(type);
    if (!set) {
      set = new Set();
      this.listeners.set(type, set);
    }
    set.add({ fn: listener, once: options?.once === true });
  }

  removeEventListener(type: string, listener: (event: unknown) => void): void {
    const set = this.listeners.get(type);
    if (!set) return;
    for (const entry of set) {
      if (entry.fn === listener) {
        set.delete(entry);
      }
    }
  }

  send(data: string): void {
    this.sent.push(data);
  }

  close(): void {
    this.readyState = FakeWebSocket.CLOSED;
    this.emit('close', {});
  }

  open(): void {
    this.readyState = FakeWebSocket.OPEN;
    this.emit('open', {});
  }

  receiveJson(payload: unknown): void {
    this.emit('message', { data: JSON.stringify(payload) });
  }

  emit(type: string, event: unknown): void {
    const set = this.listeners.get(type);
    if (!set) return;
    for (const entry of [...set]) {
      if (entry.once) set.delete(entry);
      entry.fn(event);
    }
  }
}

class MemoryStorage {
  private readonly map = new Map<string, string>();
  getItem(key: string): string | null {
    return this.map.get(key) ?? null;
  }
  setItem(key: string, value: string): void {
    this.map.set(key, value);
  }
  removeItem(key: string): void {
    this.map.delete(key);
  }
  clear(): void {
    this.map.clear();
  }
}

const TEST_CONN: ServerConnectionInfo = {
  httpBaseUrl: 'http://127.0.0.1:4123',
  wsBaseUrl: 'ws://127.0.0.1:4123',
  accessToken: 'tok-initial',
  environmentId: 'env-test',
  managedByDesktop: false,
};

const TEST_PROJECT: ProjectSummary = {
  id: 'proj-1',
  name: 'alpha-app',
  absolutePath: '/tmp/alpha-app',
  description: null,
  technologies: [],
  hasGitRepository: true,
  lastModifiedAt: '2027-01-01T00:00:00.000Z',
  coverSeed: 'proj-1',
  pinnedAt: null,
};

function makeThread(
  id: string,
  overrides: Partial<WireThreadShell> = {},
): WireThreadShell {
  return {
    id,
    projectId: TEST_PROJECT.id,
    title: id,
    providerInstanceId: 'pi',
    modelSelection: { instanceId: 'pi', model: 'default' },
    runtimeMode: 'full-access',
    interactionMode: 'default',
    branch: 'main',
    worktreePath: TEST_PROJECT.absolutePath,
    status: 'idle',
    createdAt: '2027-01-01T00:00:00.000Z',
    updatedAt: '2027-01-01T00:00:00.000Z',
    archivedAt: null,
    settledOverride: null,
    settledAt: null,
    deletedAt: null,
    ...overrides,
  };
}

function makeProjection(
  threadId: string,
  messages: WireThreadProjection['messages'],
): WireThreadProjection {
  return {
    thread: makeThread(threadId),
    runs: [{ id: 'run-1', status: 'running' }],
    runtimeRequests: [],
    messages,
    updatedAt: '2027-01-01T00:00:00.000Z',
  };
}

async function flushMicrotasks(rounds = 6): Promise<void> {
  for (let i = 0; i < rounds; i += 1) {
    await Promise.resolve();
  }
}

let storage: MemoryStorage;

beforeEach(() => {
  FakeWebSocket.instances = [];
  storage = new MemoryStorage();
  vi.stubGlobal('WebSocket', FakeWebSocket);
  vi.stubGlobal('window', {
    localStorage: storage,
    setTimeout: globalThis.setTimeout.bind(globalThis),
    clearTimeout: globalThis.clearTimeout.bind(globalThis),
    setInterval: globalThis.setInterval.bind(globalThis),
    clearInterval: globalThis.clearInterval.bind(globalThis),
  });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('PioneerServerClient reliability regressions', () => {
  it('parses RPC error messages safely with escaped quotes and nesting', () => {
    expect(
      formatRpcError({
        _tag: 'Failure',
        cause: {
          error: {
            message: 'denied "rm -rf" in workspace',
          },
        },
      }),
    ).toBe('denied "rm -rf" in workspace');
    expect(formatRpcError(null)).toBe('RPC request failed');
  });

  it('ignores stale socket close events after disconnect and reconnect', async () => {
    vi.useFakeTimers();
    let ticketCount = 0;
    vi.stubGlobal(
      'fetch',
      vi.fn(() => {
        ticketCount += 1;
        return Promise.resolve(
          new Response(JSON.stringify({ ticket: `t-${String(ticketCount)}` }), {
            status: 200,
          }),
        );
      }),
    );

    const client = new PioneerServerClient({ rpcTimeoutMs: 5000 });
    const connect1 = client.connect(TEST_CONN);
    await flushMicrotasks();
    const ws1 = FakeWebSocket.instances[0];
    expect(ws1).toBeDefined();
    ws1?.open();
    await connect1;

    client.disconnect();
    const connect2 = client.connect({
      ...TEST_CONN,
      accessToken: 'tok-fresh',
    });
    await flushMicrotasks();
    const ws2 = FakeWebSocket.instances[1];
    expect(ws2).toBeDefined();
    ws2?.open();
    await connect2;

    const pendingCall = client.call<{ ok: boolean }>('server.getConfig', {});
    await flushMicrotasks();
    const sentReq = JSON.parse(ws2?.sent.at(-1) ?? '{}') as { id?: string };
    expect(sentReq.id).toBeDefined();

    // Late close from the replaced socket must not disturb ws2 or pendingCall.
    ws1?.emit('close', {});
    expect(client.getStatus()).toBe('connected');

    ws2?.receiveJson({
      _tag: 'Exit',
      requestId: sentReq.id,
      exit: { _tag: 'Success', value: { ok: true } },
    });
    await expect(pendingCall).resolves.toEqual({ ok: true });

    // Ping timer on ws2 must remain intact after ws1's stale close.
    await vi.advanceTimersByTimeAsync(12_000);
    expect(ws2?.sent.some((frame) => frame.includes('"Ping"'))).toBe(true);
    client.disconnect();
  });

  it('retains failed subscriptions, restores disconnected status on reconnect failure, and resubscribes on recovery', async () => {
    vi.useFakeTimers();
    let attempt = 0;
    vi.stubGlobal(
      'fetch',
      vi.fn(() => {
        attempt += 1;
        if (attempt <= 2) {
          return Promise.resolve(new Response('unavailable', { status: 503 }));
        }
        return Promise.resolve(
          new Response(JSON.stringify({ ticket: 't-ok' }), { status: 200 }),
        );
      }),
    );

    const client = new PioneerServerClient({ rpcTimeoutMs: 5000 });
    const statuses: string[] = [];
    client.onStatusChange((status) => statuses.push(status));

    await expect(client.connect(TEST_CONN)).rejects.toThrow('503');
    expect(client.getStatus()).toBe('disconnected');

    const chunks: unknown[] = [];
    const errors: Error[] = [];
    const unsub = client.subscribe(
      'orchestration.subscribeShell',
      {},
      (item) => chunks.push(item),
      (err) => errors.push(err),
    );
    await flushMicrotasks();
    expect(errors).toHaveLength(1);
    expect(client.getStatus()).toBe('disconnected');

    // First reconnect attempt succeeds (attempt #3).
    await vi.advanceTimersByTimeAsync(1500);
    await flushMicrotasks();
    const ws = FakeWebSocket.instances[0];
    expect(ws).toBeDefined();
    ws?.open();
    await flushMicrotasks();

    const subReq = ws?.sent
      .map(
        (raw) =>
          JSON.parse(raw) as { _tag?: string; tag?: string; id?: string },
      )
      .find((frame) => frame.tag === 'orchestration.subscribeShell');
    expect(subReq?.id).toBeDefined();

    ws?.receiveJson({
      _tag: 'Chunk',
      requestId: subReq?.id,
      values: [{ kind: 'cursor', sequence: 1 }],
    });
    expect(chunks).toEqual([{ kind: 'cursor', sequence: 1 }]);
    expect(statuses.at(-1)).toBe('connected');

    unsub();
    client.disconnect();
  });

  it('rejects hanging RPC calls after timeout and cleans up timers', async () => {
    vi.useFakeTimers();
    vi.stubGlobal(
      'fetch',
      vi.fn(() =>
        Promise.resolve(
          new Response(JSON.stringify({ ticket: 't-1' }), { status: 200 }),
        ),
      ),
    );

    const client = new PioneerServerClient({ rpcTimeoutMs: 100 });
    const connectPromise = client.connect(TEST_CONN);
    await flushMicrotasks();
    FakeWebSocket.instances[0]?.open();
    await connectPromise;

    const callPromise = client.call('slow.rpc', {});
    await flushMicrotasks();
    const assertion = expect(callPromise).rejects.toThrow(
      'RPC request timed out: slow.rpc',
    );
    await vi.advanceTimersByTimeAsync(101);
    await assertion;
    client.disconnect();
  });

  it('raises AuthExpiredError on HTTP 401 and stops reconnect loops', async () => {
    vi.useFakeTimers();
    const fetchMock = vi.fn(() =>
      Promise.resolve(new Response('unauthorized', { status: 401 })),
    );
    vi.stubGlobal('fetch', fetchMock);

    const client = new PioneerServerClient();
    const authEvents: AuthExpiredError[] = [];
    client.onAuthExpired((error) => authEvents.push(error));

    await expect(client.connect(TEST_CONN)).rejects.toBeInstanceOf(
      AuthExpiredError,
    );
    expect(authEvents).toHaveLength(1);
    expect(client.getStatus()).toBe('disconnected');

    await vi.advanceTimersByTimeAsync(5000);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    client.disconnect();
  });
});

describe('PioneerStore state, ordering, preferences, and rollback regressions', () => {
  it('returns referentially stable empty thread detail objects (MF-15)', () => {
    const store = new PioneerStore();
    const first = store.getThreadDetail('missing-thread');
    const second = store.getThreadDetail('missing-thread');
    const other = store.getThreadDetail('other-thread');
    expect(first).toBe(second);
    expect(first).not.toBe(other);
  });

  it('honors restoreTabs=false on initial hydration and defaults to true (MF-14)', () => {
    storage.setItem(
      'pioneer.v22.ui-state.v1',
      JSON.stringify({
        openSessionIds: ['thr-1'],
        activeTabId: 'thr-1',
        mruTabIds: ['thr-1', 'library'],
        readOnlyProjectIds: ['proj-ro'],
        closedSessionIds: [],
        sessionUi: { 'thr-1': { draft: 'keep-me' } },
      }),
    );

    // Default (preferences unset) restores tabs.
    const defaultStore = new PioneerStore();
    vi.spyOn(defaultStore.client, 'fetchShellSnapshot').mockResolvedValue({
      schemaVersion: 2,
      snapshotSequence: 1,
      projects: [],
      threads: [makeThread('thr-1')],
      archivedThreads: [],
    });
    vi.spyOn(defaultStore.client, 'getProviders').mockResolvedValue([]);
    storage.setItem(
      'pioneer.v22.preferences.v1',
      JSON.stringify({ restoreTabs: false }),
    );
    const noRestoreStore = new PioneerStore();
    expect(noRestoreStore.getSnapshot().workspace.openSessionIds).toEqual([]);
    expect(noRestoreStore.getSnapshot().workspace.activeTabId).toBe('library');
    expect('readOnlyProjectIds' in noRestoreStore.getSnapshot().workspace).toBe(
      false,
    );
    // Verify defaultStore did read open tab when unset (by calling refreshAll).
    return defaultStore.refreshAll().then(() => {
      expect(defaultStore.getSnapshot().workspace.openSessionIds).toEqual([
        'thr-1',
      ]);
      expect(defaultStore.getSnapshot().workspace.activeTabId).toBe('thr-1');
    });
  });

  it('prevents stale HTTP projections from overwriting newer WS snapshots and aligns text-delta offsets (MF-10)', async () => {
    const store = new PioneerStore();
    let resolveHttp!: (snapshot: WireThreadDetailSnapshot) => void;
    let streamHandler!: (item: WireThreadStreamItem) => void;
    const fetchSpy = vi
      .spyOn(store.client, 'fetchThreadProjection')
      .mockImplementationOnce(
        () =>
          new Promise<WireThreadDetailSnapshot>((resolve) => {
            resolveHttp = resolve;
          }),
      )
      .mockResolvedValue({
        snapshotSequence: 12,
        projection: makeProjection('thr-1', [
          {
            id: 'm1',
            threadId: 'thr-1',
            runId: 'run-1',
            role: 'assistant',
            text: 'Hello world!',
            streaming: true,
            createdAt: '2027-01-01T00:00:00.000Z',
            updatedAt: '2027-01-01T00:00:00.000Z',
          },
        ]),
      });
    vi.spyOn(store.client, 'subscribeThread').mockImplementation(
      (_threadId, onItem) => {
        streamHandler = onItem;
        return () => undefined;
      },
    );

    store.focusThread('thr-1');
    // Newer WS snapshot arrives first.
    streamHandler({
      kind: 'snapshot',
      snapshotSequence: 5,
      projection: makeProjection('thr-1', [
        {
          id: 'm1',
          threadId: 'thr-1',
          runId: 'run-1',
          role: 'assistant',
          text: 'Hello',
          streaming: true,
          createdAt: '2027-01-01T00:00:00.000Z',
          updatedAt: '2027-01-01T00:00:00.000Z',
        },
      ]),
    });

    // Older HTTP response resolves later and must be ignored.
    resolveHttp({
      snapshotSequence: 2,
      projection: makeProjection('thr-1', [
        {
          id: 'm1',
          threadId: 'thr-1',
          runId: 'run-1',
          role: 'assistant',
          text: 'STALE',
          streaming: false,
          createdAt: '2027-01-01T00:00:00.000Z',
          updatedAt: '2027-01-01T00:00:00.000Z',
        },
      ]),
    });
    await flushMicrotasks();
    expect(store.getThreadDetail('thr-1').messages[0]?.text).toBe('Hello');

    // Duplicate replay at offset 0 must not double text.
    streamHandler({
      kind: 'text-delta',
      sequence: 6,
      target: 'message',
      id: 'm1',
      offset: 0,
      chunk: 'Hello',
    });
    expect(store.getThreadDetail('thr-1').messages[0]?.text).toBe('Hello');

    // Appending chunk at exact offset 5 extends cleanly.
    streamHandler({
      kind: 'text-delta',
      sequence: 7,
      target: 'message',
      id: 'm1',
      offset: 5,
      chunk: ' world',
    });
    expect(store.getThreadDetail('thr-1').messages[0]?.text).toBe(
      'Hello world',
    );

    // Gap (offset > length) triggers projection resync instead of blind concat.
    streamHandler({
      kind: 'text-delta',
      sequence: 8,
      target: 'message',
      id: 'm1',
      offset: 20,
      chunk: '???',
    });
    await flushMicrotasks();
    expect(fetchSpy).toHaveBeenCalledTimes(2);
    expect(store.getThreadDetail('thr-1').messages[0]?.text).toBe(
      'Hello world!',
    );
  });

  it('ignores stale readOnlyProjectIds in localStorage and creates threads with DEFAULT_RUNTIME_MODE', async () => {
    storage.setItem(
      'pioneer.v22.ui-state.v1',
      JSON.stringify({
        openSessionIds: [],
        activeTabId: 'library',
        mruTabIds: ['library'],
        readOnlyProjectIds: [TEST_PROJECT.id],
        closedSessionIds: [],
        sessionUi: {},
      }),
    );
    const store = new PioneerStore();
    const dispatched: Record<string, unknown>[] = [];
    vi.spyOn(store.client, 'dispatchCommand').mockImplementation((cmd) => {
      dispatched.push(cmd);
      return Promise.resolve();
    });
    vi.spyOn(store.client, 'fetchThreadProjection').mockRejectedValue(
      new Error('skip'),
    );
    vi.spyOn(store.client, 'subscribeThread').mockReturnValue(() => undefined);

    expect('readOnlyProjectIds' in store.getSnapshot().workspace).toBe(false);
    await store.createThread(TEST_PROJECT, { title: 'default-mode-thread' });
    expect(dispatched[0]?.type).toBe('thread.create');
    expect(dispatched[0]?.runtimeMode).toBe(DEFAULT_RUNTIME_MODE);
  });

  it('rolls back runtime mode, model selection, and failed messages with toast notifications (R9)', async () => {
    const store = new PioneerStore();
    const toasts: PioneerToastEvent[] = [];
    store.onToast((toast) => toasts.push(toast));

    const shell: WireShellSnapshot = {
      schemaVersion: 2,
      snapshotSequence: 1,
      projects: [],
      threads: [makeThread('thr-1')],
      archivedThreads: [],
    };
    vi.spyOn(store.client, 'fetchShellSnapshot').mockResolvedValue(shell);
    vi.spyOn(store.client, 'getProviders').mockResolvedValue([]);
    await store.refreshAll();

    vi.spyOn(store.client, 'dispatchCommand').mockRejectedValue(
      new Error('boom'),
    );

    await expect(store.setRuntimeMode('thr-1', 'auto')).rejects.toThrow('boom');
    expect(store.getSnapshot().workspace.sessions[0]?.runtimeMode).toBe(
      'full-access',
    );
    expect(toasts.at(-1)?.tone).toBe('warn');

    await expect(
      store.setModelSelection('thr-1', {
        instanceId: 'claude',
        model: 'opus',
      }),
    ).rejects.toThrow('boom');
    expect(store.getSnapshot().workspace.sessions[0]?.modelSelection).toEqual({
      instanceId: 'pi',
      model: 'default',
    });

    store.dispatch({ type: 'UPDATE_DRAFT', id: 'thr-1', value: 'hello' });
    await expect(store.sendMessage('thr-1', 'hello')).rejects.toThrow('boom');
    expect(store.getSnapshot().workspace.sessions[0]?.draft).toBe('hello');
    expect(store.getThreadDetail('thr-1').messages).toHaveLength(0);
    expect(toasts).toHaveLength(3);
  });

  it('routes missing-thread active triage to thread.unsnooze instead of thread.unsettle (R10)', () => {
    const store = new PioneerStore();
    const dispatchSpy = vi
      .spyOn(store.client, 'dispatchCommand')
      .mockResolvedValue();

    store.dispatch({
      type: 'SET_SESSION_TRIAGE',
      id: 'missing-thread',
      status: 'active',
    });
    expect(dispatchSpy).toHaveBeenCalledWith({
      type: 'thread.unsnooze',
      threadId: 'missing-thread',
      reason: 'user',
    });
  });

  it('deduplicates concurrent bootstrap calls and enters auth-required on 401 (R11 + MF-12)', async () => {
    const store = new PioneerStore();
    const connectSpy = vi
      .spyOn(store.client, 'connect')
      .mockResolvedValue(undefined);
    vi.spyOn(store.client, 'fetchShellSnapshot').mockResolvedValue({
      schemaVersion: 2,
      snapshotSequence: 1,
      projects: [],
      threads: [],
      archivedThreads: [],
    });
    vi.spyOn(store.client, 'getProviders').mockResolvedValue([]);
    const unsubShell = vi.fn();
    vi.spyOn(store.client, 'subscribeShell').mockReturnValue(unsubShell);

    await Promise.all([store.bootstrap(TEST_CONN), store.bootstrap(TEST_CONN)]);
    expect(connectSpy).toHaveBeenCalledTimes(1);
    expect(store.getSnapshot().phase).toBe('ready');

    // Retry cleans up the previous shell subscription before reconnecting.
    await store.bootstrap(TEST_CONN);
    expect(unsubShell).toHaveBeenCalledTimes(1);

    connectSpy.mockRejectedValueOnce(new AuthExpiredError());
    await store.bootstrap(TEST_CONN);
    expect(store.getSnapshot().phase).toBe('auth-required');
  });

  it('ignores stale VCS/diff responses after switching active thread (R12)', async () => {
    const store = new PioneerStore();
    vi.spyOn(store.client, 'fetchShellSnapshot').mockResolvedValue({
      schemaVersion: 2,
      snapshotSequence: 1,
      projects: [
        {
          id: TEST_PROJECT.id,
          title: TEST_PROJECT.name,
          workspaceRoot: TEST_PROJECT.absolutePath,
          createdAt: '2027-01-01T00:00:00.000Z',
          updatedAt: '2027-01-01T00:00:00.000Z',
        },
      ],
      threads: [makeThread('thr-a'), makeThread('thr-b')],
      archivedThreads: [],
    });
    vi.spyOn(store.client, 'getProviders').mockResolvedValue([]);
    await store.refreshAll();

    const pendingVcsA: {
      resolve?: (value: { isRepo: boolean; branch: string }) => void;
    } = {};
    let vcsCallCount = 0;
    vi.spyOn(store.client, 'fetchThreadProjection').mockImplementation(
      (threadId) =>
        Promise.resolve({
          snapshotSequence: 1,
          projection: makeProjection(threadId, []),
        }),
    );
    vi.spyOn(store.client, 'subscribeThread').mockReturnValue(() => undefined);
    vi.spyOn(store.client, 'refreshVcsStatus').mockImplementation(() => {
      vcsCallCount += 1;
      if (vcsCallCount === 1) {
        return new Promise((resolve) => {
          pendingVcsA.resolve = resolve;
        });
      }
      return Promise.resolve({ isRepo: true, branch: 'branch-b' });
    });
    vi.spyOn(store.client, 'getFullThreadDiff').mockResolvedValue({
      threadId: 'thr-b',
      fromTurnCount: 0,
      toTurnCount: 1,
      diff: 'diff-b',
    });

    store.focusThread('thr-a');
    await flushMicrotasks();
    store.focusThread('thr-b');
    await flushMicrotasks();

    // Late VCS response for thr-a must be dropped.
    expect(pendingVcsA.resolve).toBeDefined();
    pendingVcsA.resolve?.({ isRepo: true, branch: 'stale-a' });
    await flushMicrotasks();

    expect(store.getThreadDetail('thr-a').vcsStatus).toBeNull();
    expect(store.getThreadDetail('thr-b').vcsStatus?.branch).toBe('branch-b');
  });

  it('applies runtimeRequests from HTTP resync even when text-deltas arrive mid-fetch, without truncating streamed text', async () => {
    const store = new PioneerStore();
    let resolveEventResync!: (snapshot: WireThreadDetailSnapshot) => void;
    let streamHandler!: (item: WireThreadStreamItem) => void;

    vi.spyOn(store.client, 'fetchThreadProjection')
      .mockResolvedValueOnce({
        snapshotSequence: 5,
        projection: makeProjection('thr-1', [
          {
            id: 'm1',
            threadId: 'thr-1',
            runId: 'run-1',
            role: 'assistant',
            text: 'Hello',
            streaming: true,
            createdAt: '2027-01-01T00:00:00.000Z',
            updatedAt: '2027-01-01T00:00:00.000Z',
          },
        ]),
      })
      .mockImplementationOnce(
        () =>
          new Promise<WireThreadDetailSnapshot>((resolve) => {
            resolveEventResync = resolve;
          }),
      );
    vi.spyOn(store.client, 'subscribeThread').mockImplementation(
      (_threadId, onItem) => {
        streamHandler = onItem;
        return () => undefined;
      },
    );

    store.focusThread('thr-1');
    await flushMicrotasks();

    // Event M triggers HTTP resync; while it is in flight, text-delta N > M extends message text.
    streamHandler({
      kind: 'event',
      sequence: 6,
      event: { type: 'runtime.requested' },
    });
    streamHandler({
      kind: 'text-delta',
      sequence: 7,
      target: 'message',
      id: 'm1',
      offset: 5,
      chunk: ' streaming',
    });
    expect(store.getThreadDetail('thr-1').messages[0]?.text).toBe(
      'Hello streaming',
    );

    // HTTP resync returns snapshotSequence 6 (< liveSeq 7) containing the pending permission request.
    const projWithReq = makeProjection('thr-1', [
      {
        id: 'm1',
        threadId: 'thr-1',
        runId: 'run-1',
        role: 'assistant',
        text: 'Hello',
        streaming: true,
        createdAt: '2027-01-01T00:00:00.000Z',
        updatedAt: '2027-01-01T00:00:00.000Z',
      },
    ]);
    projWithReq.runtimeRequests = [
      {
        id: 'req-1',
        nodeId: 'node-1',
        kind: 'command',
        status: 'pending',
        createdAt: '2027-01-01T00:00:01.000Z',
        resolvedAt: null,
      },
    ];
    resolveEventResync({ snapshotSequence: 6, projection: projWithReq });
    await flushMicrotasks();

    const detail = store.getThreadDetail('thr-1');
    expect(detail.runtimeRequests).toHaveLength(1);
    expect(detail.runtimeRequests[0]?.id).toBe('req-1');
    expect(detail.messages[0]?.text).toBe('Hello streaming');
  });

  it('closes active WebSocket when HTTP call hits 401 auth expiry so reconnect mints a fresh socket', async () => {
    const client = new PioneerServerClient();
    const expiredCalls: AuthExpiredError[] = [];
    client.onAuthExpired((err) => expiredCalls.push(err));

    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ ticket: 't-1' }), { status: 200 }),
      )
      .mockResolvedValueOnce(new Response('unauthorized', { status: 401 }))
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ ticket: 't-2' }), { status: 200 }),
      );
    vi.stubGlobal('fetch', fetchMock);

    const connectP = client.connect(TEST_CONN);
    await flushMicrotasks();
    const ws1 = FakeWebSocket.instances[0];
    expect(ws1).toBeDefined();
    ws1?.open();
    await connectP;

    await expect(client.fetchShellSnapshot()).rejects.toBeInstanceOf(
      AuthExpiredError,
    );
    expect(ws1?.readyState).toBe(FakeWebSocket.CLOSED);
    expect(expiredCalls).toHaveLength(1);
    expect(client.getStatus()).toBe('disconnected');

    // Subsequent connect opens a new socket rather than reusing ws1.
    const reconnectP = client.connect(TEST_CONN);
    await flushMicrotasks();
    const ws2 = FakeWebSocket.instances[1];
    expect(ws2).toBeDefined();
    ws2?.open();
    await reconnectP;
    expect(client.getStatus()).toBe('connected');
    client.disconnect();
  });
});

describe('PermissionCard optional overrides (R8)', () => {
  it('supports titleOverride and messageOverride while preserving defaults', () => {
    const baseProps: PermissionCardProps = {
      operation: '执行终端命令',
      scope: '工作区：/tmp/alpha',
      recipient: '驱动：pi',
      expiry: '仅本次工具调用有效',
      state: 'Awaiting',
    };
    const defaultHtml = renderToStaticMarkup(
      createElement(PermissionCard, baseProps),
    );
    expect(defaultHtml).toContain('允许读取该内容？');
    expect(defaultHtml).toContain('仅本次读取有效，拒绝后可继续对话');

    const commandHtml = renderToStaticMarkup(
      createElement(PermissionCard, {
        ...baseProps,
        titleOverride: '允许执行该命令？',
        messageOverride: '仅本次命令执行有效，拒绝后可继续对话',
      }),
    );
    expect(commandHtml).toContain('允许执行该命令？');
    expect(commandHtml).toContain('仅本次命令执行有效，拒绝后可继续对话');
    expect(commandHtml).not.toContain('允许读取该内容？');
  });
});
