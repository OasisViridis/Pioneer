import { describe, expect, it, vi } from 'vitest';
import { createRunApi } from '../../apps/desktop/src/preload/run-api';
import { RUN_IPC_CHANNELS } from '../../apps/desktop/src/shared/contracts/run-ipc';

const identity = {
  sessionId: 'session:alpha',
  projectId: 'project:alpha',
  runId: 'run:alpha',
  revision: 2,
} as const;

const event = {
  ...identity,
  version: 1 as const,
  seq: 1,
  at: '2026-10-27T10:00:00.000Z',
  source: 'host' as const,
  adapter: 'controlled' as const,
  body: { type: 'run.accepted' as const },
};

const page = {
  identity,
  status: 'running' as const,
  lastSeq: 1,
  oldestSeq: 1,
  gap: false,
  events: [event],
  nextAfterSeq: 1,
  hasMore: false,
};

const batch = { page };

const authorizeRequest = {
  sessionId: identity.sessionId,
  projectId: identity.projectId,
  expectedRevision: identity.revision,
  task: 'Read the README',
  materials: [],
};

const listRequest = { projectId: identity.projectId };

const startRequest = {
  sessionId: identity.sessionId,
  projectId: identity.projectId,
  expectedRevision: identity.revision,
  requestId: 'request:1',
  grantId: 'run:grant',
};

const stopRequest = { ...identity, requestId: 'request:2' };
const cursorRequest = { ...identity, afterSeq: 4 };
const contextRequest = { ...identity };
const reviewRequest = { ...identity };
const revealRequest = { ...identity };
const subscribeRequest = { ...identity, afterSeq: 0 };
const ackRequest = { ...identity, afterSeq: 2 };
const unsubscribeRequest = { ...identity };

function createHarness() {
  const listeners = new Map<
    string,
    (event: unknown, ...args: unknown[]) => void
  >();
  const invoke = vi.fn();
  const on = vi.fn(
    (
      channel: string,
      listener: (event: unknown, ...args: unknown[]) => void,
    ) => {
      listeners.set(channel, listener);
    },
  );
  const removeListener = vi.fn();
  const api = createRunApi({ invoke, on, removeListener });
  return { api, invoke, on, removeListener, listeners };
}

describe('run preload facade', () => {
  it('forwards every validated request on its fixed channel with a single argument', async () => {
    const h = createHarness();
    h.invoke
      .mockResolvedValueOnce({ ok: false, code: 'AUTHORIZATION_REQUIRED' })
      .mockResolvedValueOnce({ ok: true, materials: [] })
      .mockResolvedValueOnce({ ok: true, runId: identity.runId })
      .mockResolvedValueOnce({ ok: true, status: 'stopped' })
      .mockResolvedValueOnce({ ok: true, page })
      .mockResolvedValueOnce({ ok: false, code: 'RUN_NOT_FOUND' })
      .mockResolvedValueOnce({ ok: false, code: 'RESULT_NOT_FOUND' })
      .mockResolvedValueOnce({ ok: true })
      .mockResolvedValueOnce({ ok: true })
      .mockResolvedValueOnce(undefined)
      .mockResolvedValueOnce(undefined);

    await expect(h.api.authorizeRun(authorizeRequest)).resolves.toEqual({
      ok: false,
      code: 'AUTHORIZATION_REQUIRED',
    });
    await expect(h.api.listRunMaterials(listRequest)).resolves.toEqual({
      ok: true,
      materials: [],
    });
    await expect(h.api.startRun(startRequest)).resolves.toEqual({
      ok: true,
      runId: identity.runId,
    });
    await expect(h.api.stopRun(stopRequest)).resolves.toEqual({
      ok: true,
      status: 'stopped',
    });
    await expect(h.api.getRun(cursorRequest)).resolves.toEqual(page);
    await expect(h.api.getRunContext(contextRequest)).resolves.toEqual({
      ok: false,
      code: 'RUN_NOT_FOUND',
    });
    await expect(h.api.getRunResultReview(reviewRequest)).resolves.toEqual({
      ok: false,
      code: 'RESULT_NOT_FOUND',
    });
    await expect(h.api.revealRunResult(revealRequest)).resolves.toEqual({
      ok: true,
    });
    await expect(h.api.subscribeRun(subscribeRequest)).resolves.toBe(true);
    await expect(h.api.acknowledgeRunPage(ackRequest)).resolves.toBeUndefined();
    await expect(
      h.api.unsubscribeRun(unsubscribeRequest),
    ).resolves.toBeUndefined();

    expect(h.invoke.mock.calls).toEqual([
      [RUN_IPC_CHANNELS.authorize, authorizeRequest],
      [RUN_IPC_CHANNELS.materials, listRequest],
      [RUN_IPC_CHANNELS.start, startRequest],
      [RUN_IPC_CHANNELS.stop, stopRequest],
      [RUN_IPC_CHANNELS.get, cursorRequest],
      [RUN_IPC_CHANNELS.context, contextRequest],
      [RUN_IPC_CHANNELS.resultReview, reviewRequest],
      [RUN_IPC_CHANNELS.revealResult, revealRequest],
      [RUN_IPC_CHANNELS.subscribe, subscribeRequest],
      [RUN_IPC_CHANNELS.ack, ackRequest],
      [RUN_IPC_CHANNELS.unsubscribe, unsubscribeRequest],
    ]);
  });

  it('rejects invalid requests before invoking main', async () => {
    const h = createHarness();
    const invalidCalls: (() => Promise<unknown>)[] = [
      () =>
        h.api.authorizeRun({
          ...authorizeRequest,
          extra: true,
        } as never),
      () =>
        h.api.listRunMaterials({
          projectId: '',
        }),
      () =>
        h.api.startRun({
          ...identity,
          expectedRevision: identity.revision,
          requestId: 'request:1',
        } as never),
      () => h.api.stopRun({ ...identity, requestId: '' }),
      () => h.api.getRun({ ...identity, afterSeq: -1 }),
      () => h.api.getRunContext({ ...contextRequest, extra: true } as never),
      () =>
        h.api.getRunResultReview({
          ...reviewRequest,
          extra: true,
        } as never),
      () =>
        h.api.revealRunResult({
          ...revealRequest,
          extra: true,
        } as never),
      () =>
        h.api.subscribeRun({
          ...subscribeRequest,
          extra: true,
        } as never),
      () => h.api.acknowledgeRunPage({ ...identity } as never),
      () =>
        h.api.unsubscribeRun({
          ...unsubscribeRequest,
          extra: true,
        } as never),
    ];

    for (const call of invalidCalls) {
      await expect(call()).rejects.toThrow();
    }
    expect(h.invoke).not.toHaveBeenCalled();
  });

  it('rejects malformed main replies including extra fields', async () => {
    const h = createHarness();
    h.invoke
      .mockResolvedValueOnce({ ok: true, page: { ...page, extra: true } })
      .mockResolvedValueOnce({ ok: false, code: 'NOT_A_CODE' })
      .mockResolvedValueOnce({ ok: true, materials: 'not-an-array' });

    await expect(h.api.getRun({ ...identity, afterSeq: 0 })).rejects.toThrow();
    await expect(h.api.authorizeRun(authorizeRequest)).rejects.toThrow();
    await expect(h.api.listRunMaterials(listRequest)).rejects.toThrow();
  });

  it('drops invalid event batches and delivers valid batches without the Electron event', () => {
    const h = createHarness();
    const callback = vi.fn();
    const unsubscribe = h.api.onRunEventBatch(callback);

    expect(h.on).toHaveBeenCalledTimes(1);
    expect(h.on.mock.calls[0]?.[0]).toBe(RUN_IPC_CHANNELS.events);
    const listener = h.listeners.get(RUN_IPC_CHANNELS.events);
    if (listener === undefined) throw new Error('Missing run event listener');

    listener({ sender: { secret: true } });
    listener({}, 'not-a-batch');
    listener({}, undefined);
    listener({}, {});
    listener({}, { ...batch, extra: true });
    listener({}, { page: { ...page, extra: true } });
    listener({}, { page: { ...page, events: [{ ...event, extra: true }] } });
    listener({}, { page: { ...page, events: [{ ...event, version: 2 }] } });
    expect(callback).not.toHaveBeenCalled();

    listener({ sender: { secret: true } }, batch);
    expect(callback).toHaveBeenCalledTimes(1);
    expect(callback).toHaveBeenCalledWith(batch);

    unsubscribe();
    unsubscribe();
    expect(h.removeListener).toHaveBeenCalledTimes(1);
    expect(h.removeListener).toHaveBeenCalledWith(
      RUN_IPC_CHANNELS.events,
      listener,
    );
    listener({}, batch);
    expect(callback).toHaveBeenCalledTimes(1);
  });
});
