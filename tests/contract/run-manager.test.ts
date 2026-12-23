import {
  mkdtemp,
  writeFile,
  mkdir,
  readFile,
  realpath,
  rm,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { describe, expect, it, vi } from 'vitest';

import {
  RUN_LIMITS,
  type RunEvent,
} from '../../apps/desktop/src/shared/contracts/pioneer-run';
import type { RunEventBatch } from '../../apps/desktop/src/shared/contracts/run-ipc';
import {
  RunJournal,
  type RunJournalAccept,
  type RunJournalStore,
} from '../../apps/desktop/src/main/harness/run-journal';
import { createFileJournalStore } from '../../apps/desktop/src/main/run-host';
import {
  RunManager,
  normalizedToolTarget,
  type RunSenderPort,
} from '../../apps/desktop/src/main/harness/run-manager';
import type {
  AdapterOutcome,
  HarnessAdapterFactory,
  HarnessEmit,
} from '../../apps/desktop/src/main/harness/adapter-seam';
import {
  createControlledAdapterFactory,
  type ControlledScript,
} from '../../apps/desktop/src/main/harness/controlled-adapter';
import {
  executeReadOnlyTool,
  type ToolOutcome,
} from '../../apps/desktop/src/main/harness/read-only-tools';

const webContentsId = 7;
const windowEpoch = 3;
const binding = { webContentsId, windowEpoch };

function memoryStore(initial: string | null = null): RunJournalStore & {
  content(): string | null;
  failNextSave(): void;
} {
  let content: string | null = initial;
  let fail = false;
  return {
    content: () => content,
    failNextSave: () => {
      fail = true;
    },
    load: () => Promise.resolve(content),
    save: (value) => {
      if (fail) {
        fail = false;
        return Promise.reject(new Error('journal unavailable'));
      }
      content = value;
      return Promise.resolve();
    },
  };
}

function hookedStore(hook: (value: string) => void | Promise<void>) {
  const base = memoryStore();
  return {
    ...base,
    save: async (value: string) => {
      await hook(value);
      await base.save(value);
    },
  };
}

function collectSender(): RunSenderPort & { batches: RunEventBatch[] } {
  const batches: RunEventBatch[] = [];
  return {
    batches,
    send: (_id, batch) => {
      batches.push(structuredClone(batch));
    },
  };
}

const fastLimits = Object.freeze({
  ...RUN_LIMITS,
  runMs: 400,
  stopGraceMs: 120,
  subscriberAckMs: 1_000,
});

async function waitFor(probe: () => boolean, timeoutMs = 2_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (!probe()) {
    if (Date.now() > deadline) throw new Error('waitFor timed out');
    await new Promise((resolve) => {
      setTimeout(resolve, 10);
    });
  }
}

async function createManager(
  script: Parameters<typeof createControlledAdapterFactory>[0],
  overrides: Partial<ConstructorParameters<typeof RunManager>[0]> = {},
  store?: ReturnType<typeof memoryStore>,
) {
  const journalStore = store ?? memoryStore();
  const { journal } = await RunJournal.open(journalStore);
  const sender = collectSender();
  // Normalize the CI temp root (8.3 short names) so the #11 preflight's
  // canonical-root check passes.
  const projectRoot = await realpath(
    await mkdtemp(join(tmpdir(), 'pioneer-run-')),
  );
  const manager = new RunManager({
    journal,
    adapterFactory: createControlledAdapterFactory(script),
    adapterKind: 'controlled',
    adapterAvailable: true,
    modelName: null,
    resolveProject: () =>
      Promise.resolve({
        root: projectRoot,
        projectName: 'fixture',
      }),
    windowBindings: {
      epochFor: (id) => (id === webContentsId ? windowEpoch : null),
    },
    sender,
    limits: fastLimits,
    ...overrides,
  });
  return { manager, journal, sender, journalStore, projectRoot };
}

async function launchRun(
  manager: RunManager,
  options: {
    sessionId?: string;
    requestId?: string;
    task?: string;
    revision?: number;
    materials?: string[];
  } = {},
) {
  const sessionId = options.sessionId ?? 'session:test';
  const revision = options.revision ?? 1;
  const authorization = await manager.authorize({
    sessionId,
    projectId: 'project:test',
    revision,
    task: options.task ?? '读取 fixture 并回答。',
    materials: options.materials ?? [],
    ...binding,
  });
  if (!authorization.ok)
    throw new Error(`authorize failed: ${authorization.code}`);
  const request = {
    sessionId,
    projectId: 'project:test',
    expectedRevision: revision,
    requestId: options.requestId ?? 'request:1',
    grantId: authorization.authorization.grantId,
  };
  const started = await manager.start(request, binding);
  if (!started.ok) throw new Error(`start failed: ${started.code}`);
  return { request, runId: started.runId };
}

const identityOf = (
  runId: string,
  overrides: Partial<{
    sessionId: string;
    projectId: string;
    revision: number;
    webContentsId: number;
    windowEpoch: number;
  }> = {},
) => ({
  sessionId: 'session:test',
  projectId: 'project:test',
  runId,
  revision: 1,
  ...binding,
  ...overrides,
});

const pageOf = (manager: RunManager, runId: string, afterSeq = 0) =>
  manager.getRun({
    ...identityOf(runId),
    afterSeq,
  });

describe('P2 run manager admission and lifecycle (contract §1/§3/§4)', () => {
  it('runs an authorized read-only task to completion with a full event sequence', async () => {
    const { manager, journalStore } = await createManager({
      steps: [{ action: 'text', text: '开始检查。' }, { action: 'complete' }],
    });
    const { runId } = await launchRun(manager);
    await waitFor(() => pageOf(manager, runId)?.status === 'completed');
    const page = pageOf(manager, runId);
    expect(page?.events.map((event) => event.body.type)).toEqual([
      'run.accepted',
      'run.started',
      'text.delta',
      'run.completed',
    ]);
    expect(page?.events[0]?.seq).toBe(1);
    expect(journalStore.content()).toContain('"kind":"accept"');
    expect(journalStore.content()).toContain('"kind":"terminal"');
  });

  it('consumes the grant once and replays an identical requestId to the same run', async () => {
    const { manager } = await createManager({
      steps: [{ action: 'complete' }],
    });
    const first = await launchRun(manager, { requestId: 'request:same' });
    const authorization = await manager.authorize({
      sessionId: 'session:test',
      projectId: 'project:test',
      revision: 1,
      task: '读取 fixture 并回答。',
      materials: [],
      ...binding,
    });
    expect(authorization.ok).toBe(true);
    if (!authorization.ok) return;
    const replay = await manager.start(
      {
        sessionId: 'session:test',
        projectId: 'project:test',
        expectedRevision: 1,
        requestId: 'request:same',
        grantId: first.request.grantId,
      },
      binding,
    );
    expect(replay).toEqual({ ok: true, runId: first.runId });
    const conflict = await manager.start(
      {
        sessionId: 'session:test',
        projectId: 'project:test',
        expectedRevision: 1,
        requestId: 'request:same',
        grantId: authorization.authorization.grantId,
      },
      binding,
    );
    expect(conflict).toEqual({ ok: false, code: 'REQUEST_CONFLICT' });
  });

  it('rejects a reused or stale grant and enforces one active run per session', async () => {
    const { manager } = await createManager({
      steps: [{ action: 'wait', ms: 10_000 }, { action: 'complete' }],
    });
    const first = await launchRun(manager, { requestId: 'request:a' });
    const regrant = await manager.authorize({
      sessionId: 'session:test',
      projectId: 'project:test',
      revision: 2,
      task: '第二轮任务。',
      materials: [],
      ...binding,
    });
    expect(regrant.ok).toBe(true);
    if (!regrant.ok) return;
    const active = await manager.start(
      {
        sessionId: 'session:test',
        projectId: 'project:test',
        expectedRevision: 2,
        requestId: 'request:b',
        grantId: regrant.authorization.grantId,
      },
      binding,
    );
    expect(active).toEqual({ ok: false, code: 'RUN_ACTIVE' });
    const replay = await manager.start(
      {
        sessionId: 'session:test',
        projectId: 'project:test',
        expectedRevision: 2,
        requestId: 'request:c',
        grantId: regrant.authorization.grantId,
      },
      binding,
    );
    // A rejected attempt consumes nothing, so the still-valid grant keeps
    // hitting the capacity gate until the active run converges.
    expect(replay).toEqual({ ok: false, code: 'RUN_ACTIVE' });
    const stale = await manager.authorize({
      sessionId: 'session:test',
      projectId: 'project:test',
      revision: 1,
      task: '过期修订。',
      materials: [],
      ...binding,
    });
    expect(stale).toEqual({ ok: false, code: 'STALE_REVISION' });
    await waitFor(() => pageOf(manager, first.runId)?.status === 'failed');
    const consumedGrant = await manager.start(
      {
        sessionId: 'session:test',
        projectId: 'project:test',
        expectedRevision: 1,
        requestId: 'request:d',
        grantId: first.request.grantId,
      },
      binding,
    );
    expect(consumedGrant).toEqual({
      ok: false,
      code: 'AUTHORIZATION_REQUIRED',
    });
  });

  it('refuses admission when the adapter is unavailable and records the gate', async () => {
    const { manager } = await createManager(
      { steps: [{ action: 'complete' }] },
      { adapterAvailable: false },
    );
    const reply = await manager.authorize({
      sessionId: 'session:test',
      projectId: 'project:test',
      revision: 1,
      task: '未授权的真实模型任务。',
      materials: [],
      ...binding,
    });
    expect(reply).toEqual({ ok: false, code: 'AUTHORIZATION_REQUIRED' });
  });

  it('returns JOURNAL_UNAVAILABLE and leaves no run when the accept write fails', async () => {
    const store = memoryStore();
    const { manager } = await createManager(
      { steps: [{ action: 'complete' }] },
      undefined,
      store,
    );
    store.failNextSave();
    const authorization = await manager.authorize({
      sessionId: 'session:test',
      projectId: 'project:test',
      revision: 1,
      task: '日志不可用。',
      materials: [],
      ...binding,
    });
    expect(authorization.ok).toBe(true);
    if (!authorization.ok) return;
    const started = await manager.start(
      {
        sessionId: 'session:test',
        projectId: 'project:test',
        expectedRevision: 1,
        requestId: 'request:j',
        grantId: authorization.authorization.grantId,
      },
      binding,
    );
    expect(started).toEqual({ ok: false, code: 'JOURNAL_UNAVAILABLE' });
  });

  it('binds the egress manifest to the grant and rejects unlisted file content', async () => {
    const { manager, projectRoot } = await createManager({
      steps: [
        {
          action: 'tool',
          request: {
            tool: 'read_file',
            arguments: { path: 'notes/allowed.txt' },
          },
        },
        {
          action: 'tool',
          request: {
            tool: 'read_file',
            arguments: { path: 'notes/other.txt' },
          },
        },
        { action: 'complete' },
      ],
    });
    await mkdir(join(projectRoot, 'notes'), { recursive: true });
    await writeFile(
      join(projectRoot, 'notes', 'allowed.txt'),
      'allowed-body',
      'utf-8',
    );
    await writeFile(
      join(projectRoot, 'notes', 'other.txt'),
      'other-body',
      'utf-8',
    );
    const { runId } = await launchRun(manager, {
      materials: ['notes/allowed.txt'],
    });
    await waitFor(() => pageOf(manager, runId)?.status === 'completed');
    const results = (pageOf(manager, runId)?.events ?? [])
      .filter((event) => event.body.type === 'tool.result')
      .map((event) => event.body);
    expect(results[0]).toMatchObject({
      type: 'tool.result',
      result: { status: 'succeeded', text: 'allowed-body' },
    });
    expect(results[1]).toMatchObject({
      type: 'tool.result',
      result: { status: 'rejected', code: 'MATERIAL_NOT_ALLOWED' },
    });
  });

  it('revokes the grant and stops when a listed material changed after authorization', async () => {
    let file = '';
    const { manager, projectRoot } = await createManager(
      {
        steps: [
          {
            action: 'tool',
            request: {
              tool: 'read_file',
              arguments: { path: 'notes/changing.txt' },
            },
          },
          { action: 'complete' },
        ],
      },
      {
        executeTool: async (root, request, signal, materials) => {
          // Change the file after authorize hashed it, then use the real
          // executor so the manifest check is the code under test.
          await writeFile(file, 'after-authorization', 'utf-8');
          return executeReadOnlyTool(root, request, signal, materials);
        },
      },
    );
    await mkdir(join(projectRoot, 'notes'), { recursive: true });
    file = join(projectRoot, 'notes', 'changing.txt');
    await writeFile(file, 'before-authorization', 'utf-8');
    const authorization = await manager.authorize({
      sessionId: 'session:test',
      projectId: 'project:test',
      revision: 1,
      task: '读取 fixture 并回答。',
      materials: ['notes/changing.txt'],
      ...binding,
    });
    expect(authorization.ok).toBe(true);
    if (!authorization.ok) return;
    const started = await manager.start(
      {
        sessionId: 'session:test',
        projectId: 'project:test',
        expectedRevision: 1,
        requestId: 'request:changed-material',
        grantId: authorization.authorization.grantId,
      },
      binding,
    );
    expect(started.ok).toBe(true);
    if (!started.ok) return;
    await waitFor(() => pageOf(manager, started.runId)?.status === 'failed');
    const events = pageOf(manager, started.runId)?.events ?? [];
    expect(events.at(-1)?.body).toEqual({
      type: 'run.failed',
      code: 'AUTHORIZATION_REVOKED',
    });
    expect(
      events.some(
        (event) =>
          event.body.type === 'tool.result' &&
          event.body.result.status !== 'succeeded' &&
          event.body.result.code === 'CONTENT_NOT_ALLOWED',
      ),
    ).toBe(true);
  });

  it('rejects an authorization whose material path escapes the project', async () => {
    const { manager } = await createManager({
      steps: [{ action: 'complete' }],
    });
    const reply = await manager.authorize({
      sessionId: 'session:test',
      projectId: 'project:test',
      revision: 1,
      task: '读取 fixture 并回答。',
      materials: ['../outside.txt'],
      ...binding,
    });
    expect(reply).toEqual({ ok: false, code: 'INVALID_REQUEST' });
  });

  it('executes a read-only tool through the #11 policy and publishes its result', async () => {
    const { manager, projectRoot } = await createManager({
      steps: [
        {
          action: 'tool',
          request: {
            tool: 'read_file',
            arguments: { path: 'notes/readme.txt' },
          },
        },
        { action: 'complete' },
      ],
    });
    await mkdir(join(projectRoot, 'notes'), { recursive: true });
    await writeFile(
      join(projectRoot, 'notes', 'readme.txt'),
      'fixture-answer',
      'utf-8',
    );
    const { runId } = await launchRun(manager, {
      materials: ['notes/readme.txt'],
    });
    await waitFor(() => pageOf(manager, runId)?.status === 'completed');
    const events = pageOf(manager, runId)?.events ?? [];
    const requested = events.find(
      (event) => event.body.type === 'tool.requested',
    );
    const result = events.find((event) => event.body.type === 'tool.result');
    expect(requested?.body).toEqual({
      type: 'tool.requested',
      callId: 'call:1',
      tool: 'read_file',
    });
    expect(result?.body).toEqual({
      type: 'tool.result',
      callId: 'call:1',
      result: { status: 'succeeded', text: 'fixture-answer', truncated: false },
    });
  });

  it('stop converges to stopped only after local resources settle', async () => {
    const { manager } = await createManager({
      steps: [
        { action: 'text', text: '工作中。' },
        { action: 'wait', ms: 240 },
        { action: 'complete' },
      ],
    });
    const { runId } = await launchRun(manager);
    await waitFor(() => pageOf(manager, runId)?.status === 'running');
    const stop = manager.stop({
      sessionId: 'session:test',
      projectId: 'project:test',
      runId,
      revision: 1,
      ...binding,
    });
    expect(stop).toEqual({ ok: true, status: 'stopping' });
    await waitFor(() => pageOf(manager, runId)?.status === 'stopped');
    const events = pageOf(manager, runId)?.events ?? [];
    expect(events.map((event) => event.body.type)).toContain(
      'run.stop_requested',
    );
    expect(events.at(-1)?.body.type).toBe('run.stopped');
  });

  it('a stuck teardown never lingers as unknown: stop grace force-ends with STOP_TIMEOUT', async () => {
    const stuckFactory: HarnessAdapterFactory = () => ({
      start: () => new Promise(() => undefined),
      requestStop: () => undefined,
      quiescent: new Promise<void>(() => undefined),
      dispose: () => Promise.resolve(),
    });
    const journalStore = memoryStore();
    const { journal } = await RunJournal.open(journalStore);
    const sender = collectSender();
    const emptyRoot = await realpath(
      await mkdtemp(join(tmpdir(), 'pioneer-run-')),
    );
    const manager = new RunManager({
      journal,
      adapterFactory: stuckFactory,
      adapterKind: 'controlled',
      adapterAvailable: true,
      modelName: null,
      resolveProject: () =>
        Promise.resolve({ root: emptyRoot, projectName: 'x' }),
      windowBindings: { epochFor: () => windowEpoch },
      sender,
      limits: fastLimits,
    });
    const { runId } = await launchRun(manager);
    manager.stop({
      sessionId: 'session:test',
      projectId: 'project:test',
      runId,
      revision: 1,
      ...binding,
    });
    await waitFor(() => pageOf(manager, runId)?.status === 'failed');
    const events = pageOf(manager, runId)?.events ?? [];
    expect(events.at(-1)?.body).toEqual({
      type: 'run.failed',
      code: 'STOP_TIMEOUT',
    });
    expect(events.some((event) => event.body.type === 'run.unknown')).toBe(
      false,
    );
    expect(journalStore.content()).toContain('"code":"STOP_TIMEOUT"');
    const terminal = (journalStore.content() ?? '')
      .trim()
      .split('\n')
      .map((line) => JSON.parse(line) as Record<string, unknown>)
      .find((record) => record.kind === 'terminal');
    expect(terminal?.stopRequestedAt).toMatch(
      /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/,
    );
  });

  it('an adapter transport disconnect force-ends with ADAPTER_DISCONNECTED', async () => {
    const { manager, journalStore } = await createManager({
      steps: [{ action: 'disconnect' }],
    });
    const { runId } = await launchRun(manager);
    await waitFor(() => pageOf(manager, runId)?.status === 'failed');
    const events = pageOf(manager, runId)?.events ?? [];
    expect(events.at(-1)?.body).toEqual({
      type: 'run.failed',
      code: 'ADAPTER_DISCONNECTED',
    });
    const terminal = (journalStore.content() ?? '')
      .trim()
      .split('\n')
      .map((line) => JSON.parse(line) as Record<string, unknown>)
      .find((record) => record.kind === 'terminal');
    expect(terminal).toMatchObject({
      kind: 'terminal',
      status: 'failed',
      code: 'ADAPTER_DISCONNECTED',
    });
    expect(terminal?.stopRequestedAt).toMatch(
      /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/,
    );
  });

  it('drops a late real tool result after stop and keeps one cancelled pair', async () => {
    let resolveTool: (outcome: ToolOutcome) => void = () => undefined;
    const toolPromise = new Promise<ToolOutcome>((resolve) => {
      resolveTool = resolve;
    });
    const { manager } = await createManager(
      {
        steps: [
          {
            action: 'tool',
            request: { tool: 'read_file', arguments: { path: 'README.md' } },
          },
          { action: 'complete' },
        ],
      },
      { executeTool: () => toolPromise },
    );
    const { runId } = await launchRun(manager);
    await waitFor(() =>
      (pageOf(manager, runId)?.events ?? []).some(
        (event) => event.body.type === 'tool.requested',
      ),
    );
    manager.stop({
      sessionId: 'session:test',
      projectId: 'project:test',
      runId,
      revision: 1,
      ...binding,
    });
    resolveTool({ status: 'succeeded', text: 'late body', truncated: false });
    await waitFor(() => pageOf(manager, runId)?.status === 'stopped');
    const events = pageOf(manager, runId)?.events ?? [];
    const results = events.filter((event) => event.body.type === 'tool.result');
    expect(results).toHaveLength(1);
    expect(results[0]?.body).toMatchObject({
      type: 'tool.result',
      result: { status: 'cancelled', code: 'CANCELLED' },
    });
    expect(
      events.some((event) => JSON.stringify(event).includes('late body')),
    ).toBe(false);
    expect(events.at(-1)?.body.type).toBe('run.stopped');
  });

  it('the run deadline fails the run with RUN_DEADLINE', async () => {
    const { manager } = await createManager({
      steps: [{ action: 'wait', ms: 10_000 }, { action: 'complete' }],
    });
    const { runId } = await launchRun(manager);
    await waitFor(() => pageOf(manager, runId)?.status === 'failed');
    const events = pageOf(manager, runId)?.events ?? [];
    expect(events.at(-1)?.body).toEqual({
      type: 'run.failed',
      code: 'RUN_DEADLINE',
    });
  });

  it('converges oversize model text to OUTPUT_LIMIT (contract §5)', async () => {
    const oversizeFactory: HarnessAdapterFactory = (_context, emit) => ({
      start: () => {
        // Main must still guard against an adapter that publishes one chunk
        // above the wire budget, even though adapters chunk defensively.
        emit({
          type: 'text.delta',
          text: 'x'.repeat(RUN_LIMITS.textChunkBytes + 1),
        });
        return new Promise<AdapterOutcome>((resolve) => {
          setTimeout(() => {
            resolve({ status: 'aborted' });
          }, 50);
        });
      },
      requestStop: () => undefined,
      quiescent: Promise.resolve(),
      dispose: () => Promise.resolve(),
    });
    const { manager } = await createManager(
      { steps: [{ action: 'complete' }] },
      { adapterFactory: oversizeFactory },
    );
    const { runId } = await launchRun(manager);
    await waitFor(() => pageOf(manager, runId)?.status === 'failed');
    const events = pageOf(manager, runId)?.events ?? [];
    expect(events.at(-1)?.body).toEqual({
      type: 'run.failed',
      code: 'OUTPUT_LIMIT',
    });
  });

  it('restores accepted-but-unconverged runs as host_restarted tombstones', async () => {
    const acceptLine = JSON.stringify({
      kind: 'accept',
      runId: 'run:old',
      sessionId: 'session:test',
      projectId: 'project:test',
      revision: 1,
      taskDigest: 'deadbeef',
      adapter: 'controlled',
      windowEpoch: 1,
      rootRevision: 0,
      requestId: 'request:old',
      at: new Date().toISOString(),
    });
    const store = memoryStore(`${acceptLine}\n`);
    const { manager, journal } = await createManager(
      { steps: [{ action: 'complete' }] },
      undefined,
      store,
    );
    const restored = journal.restorePending();
    for (const accept of restored.restarted) {
      manager.restoreTombstone(accept);
    }
    const page = manager.getRun({
      sessionId: 'session:test',
      projectId: 'project:test',
      runId: 'run:old',
      revision: 1,
      afterSeq: 0,
      ...binding,
    });
    expect(page?.status).toBe('unknown');
    expect(page?.events).toEqual([]);
    const stop = manager.stop({
      sessionId: 'session:test',
      projectId: 'project:test',
      runId: 'run:old',
      revision: 1,
      ...binding,
    });
    expect(stop).toEqual({ ok: true, status: 'unknown' });
  });
});

describe('P2 run event paging and acknowledged subscriptions (contract §5)', () => {
  it('pages history in bounded batches and resumes after ACK', async () => {
    const script = {
      steps: Array.from({ length: 40 }, (_, index) => ({
        action: 'text',
        text: `chunk-${String(index)}`,
      })) as never,
    };
    const { manager, sender } = await createManager(script);
    const { runId } = await launchRun(manager);
    await waitFor(() => pageOf(manager, runId)?.status === 'completed');
    const full = pageOf(manager, runId);
    expect(full?.lastSeq).toBe(43); // accepted, started, 40 deltas, completed
    expect(full?.events.length).toBe(RUN_LIMITS.subscriberBatch);
    expect(full?.hasMore).toBe(true);

    const subscribed = manager.subscribe({
      sessionId: 'session:test',
      projectId: 'project:test',
      runId,
      revision: 1,
      afterSeq: 0,
      ...binding,
    });
    expect(subscribed).toBe(true);
    await waitFor(() => sender.batches.length > 0);
    const firstBatch = sender.batches[0]?.page;
    expect(firstBatch?.events.length).toBe(RUN_LIMITS.subscriberBatch);
    expect(firstBatch?.hasMore).toBe(true);
    manager.acknowledge({
      ...identityOf(runId),
      afterSeq: firstBatch?.nextAfterSeq ?? 0,
    });
    await waitFor(() => sender.batches.length > 1);
    expect(sender.batches[1]?.page.events[0]?.seq).toBe(
      (firstBatch?.nextAfterSeq ?? 0) + 1,
    );
    manager.unsubscribe(identityOf(runId));
  });

  it('reports a gap instead of fabricating evicted history', async () => {
    const { manager } = await createManager({
      steps: [{ action: 'complete' }],
    });
    const { runId } = await launchRun(manager);
    await waitFor(() => pageOf(manager, runId)?.status === 'completed');
    const gapped = manager.getRun({
      sessionId: 'session:test',
      projectId: 'project:test',
      runId,
      revision: 1,
      afterSeq: 99,
      ...binding,
    });
    expect(gapped?.gap).toBe(true);
    expect(gapped?.events).toEqual([]);
  });
});

async function authorizeGrant(
  manager: RunManager,
  revision = 1,
): Promise<string> {
  const reply = await manager.authorize({
    sessionId: 'session:test',
    projectId: 'project:test',
    revision,
    task: '读取 fixture 并回答。',
    materials: [],
    ...binding,
  });
  if (!reply.ok) throw new Error(`authorize failed: ${reply.code}`);
  return reply.authorization.grantId;
}

function readAllEvents(manager: RunManager, runId: string): RunEvent[] {
  const collected: RunEvent[] = [];
  let afterSeq = 0;
  for (;;) {
    const page = pageOf(manager, runId, afterSeq);
    if (page === null) break;
    collected.push(...page.events);
    if (!page.hasMore) break;
    afterSeq = page.nextAfterSeq;
  }
  return collected;
}

describe('P2 run manager review hardening', () => {
  it('admits exactly one run when two starts race on the same grant', async () => {
    const { manager } = await createManager({
      steps: [{ action: 'wait', ms: 150 }, { action: 'complete' }],
    });
    const grantId = await authorizeGrant(manager);
    const base = {
      sessionId: 'session:test',
      projectId: 'project:test',
      expectedRevision: 1,
      grantId,
    };
    const [first, second] = await Promise.all([
      manager.start({ ...base, requestId: 'request:race-a' }, binding),
      manager.start({ ...base, requestId: 'request:race-b' }, binding),
    ]);
    const codes = [first, second]
      .map((reply) => (reply.ok ? 'OK' : reply.code))
      .sort();
    expect(codes).toEqual(['AUTHORIZATION_REQUIRED', 'OK']);

    const winner = first.ok ? first : second;
    const runId = winner.ok ? winner.runId : '';
    // While that run is active no second session-level run can be admitted.
    const spareGrant = await authorizeGrant(manager);
    const third = await manager.start(
      { ...base, grantId: spareGrant, requestId: 'request:race-c' },
      binding,
    );
    expect(third).toEqual({ ok: false, code: 'RUN_ACTIVE' });
    await waitFor(() => pageOf(manager, runId)?.status === 'completed');
  });

  it('refuses a grant older than the session revision (contract §1)', async () => {
    const { manager } = await createManager({
      steps: [{ action: 'complete' }],
    });
    const staleGrant = await authorizeGrant(manager, 1);
    await authorizeGrant(manager, 2);
    const started = await manager.start(
      {
        sessionId: 'session:test',
        projectId: 'project:test',
        expectedRevision: 1,
        requestId: 'request:stale-grant',
        grantId: staleGrant,
      },
      binding,
    );
    expect(started).toEqual({ ok: false, code: 'STALE_REVISION' });
  });

  it('does not let a source session grant start a branched session run', async () => {
    const { manager } = await createManager({
      steps: [{ action: 'complete' }],
    });
    const authorization = await manager.authorize({
      sessionId: 'session:source',
      projectId: 'project:test',
      revision: 1,
      task: '来源会话任务',
      materials: [],
      ...binding,
    });
    expect(authorization.ok).toBe(true);
    if (!authorization.ok) return;

    const grantId = authorization.authorization.grantId;
    const branched = await manager.start(
      {
        sessionId: 'session:branch',
        projectId: 'project:test',
        expectedRevision: 1,
        requestId: 'request:branch-with-source-grant',
        grantId,
      },
      binding,
    );
    expect(branched).toEqual({ ok: false, code: 'AUTHORIZATION_REQUIRED' });

    const source = await manager.start(
      {
        sessionId: 'session:source',
        projectId: 'project:test',
        expectedRevision: 1,
        requestId: 'request:source-after-branch-rejection',
        grantId,
      },
      binding,
    );
    expect(source.ok).toBe(true);
  });

  it('stops the run when the tool call budget is exhausted (contract §5)', async () => {
    const steps = Array.from({ length: RUN_LIMITS.toolCalls + 1 }, () => ({
      action: 'tool',
      request: { tool: 'list_directory', arguments: { path: '.' } },
    }));
    const { manager } = await createManager({ steps } as never);
    const { runId } = await launchRun(manager);
    await waitFor(() => pageOf(manager, runId)?.status === 'failed');
    const events = readAllEvents(manager, runId);
    expect(events.at(-1)?.body).toEqual({
      type: 'run.failed',
      code: 'TOOL_FAILED',
    });
    const requested = events
      .filter((event) => event.body.type === 'tool.requested')
      .map((event) =>
        event.body.type === 'tool.requested' ? event.body.callId : '',
      );
    const results = events
      .filter((event) => event.body.type === 'tool.result')
      .map((event) =>
        event.body.type === 'tool.result' ? event.body.callId : '',
      );
    expect(requested).toHaveLength(RUN_LIMITS.toolCalls);
    expect(results).toEqual(requested);
  });

  it('counts unknown-tool rejections against the same budget (contract §5)', async () => {
    const unknownFactory: HarnessAdapterFactory = (_context, emit) => ({
      start: () => {
        for (let index = 0; index < RUN_LIMITS.toolCalls + 8; index += 1) {
          emit({ type: 'tool.unknown', name: `bogus-${String(index)}` });
        }
        return Promise.resolve({
          status: 'success',
          usage: { inputTokens: null, outputTokens: null },
        });
      },
      requestStop: () => undefined,
      quiescent: Promise.resolve(),
      dispose: () => Promise.resolve(),
    });
    const { manager } = await createManager(
      { steps: [{ action: 'complete' }] },
      { adapterFactory: unknownFactory },
    );
    const { runId } = await launchRun(manager);
    await waitFor(() => pageOf(manager, runId)?.status === 'failed');
    const events = readAllEvents(manager, runId);
    expect(events.at(-1)?.body).toEqual({
      type: 'run.failed',
      code: 'TOOL_FAILED',
    });
    const requested = events.filter(
      (event) => event.body.type === 'tool.requested',
    );
    expect(requested).toHaveLength(RUN_LIMITS.toolCalls);
  });

  it('replays a concurrently duplicated requestId to the same run', async () => {
    const { manager } = await createManager({
      steps: [{ action: 'wait', ms: 120 }, { action: 'complete' }],
    });
    const grantId = await authorizeGrant(manager);
    const request = {
      sessionId: 'session:test',
      projectId: 'project:test',
      expectedRevision: 1,
      requestId: 'request:duplicate',
      grantId,
    };
    const [first, second] = await Promise.all([
      manager.start(request, binding),
      manager.start(request, binding),
    ]);
    expect(second).toEqual(first);
    expect(second.ok).toBe(true);
    await waitFor(
      () =>
        pageOf(manager, first.ok ? first.runId : '')?.status === 'completed',
    );
  });

  it('rejects reads and stops from a foreign identity (contract §3)', async () => {
    const { manager } = await createManager({
      steps: [{ action: 'complete' }],
    });
    const { runId } = await launchRun(manager);
    await waitFor(() => pageOf(manager, runId)?.status === 'completed');
    const identity = {
      sessionId: 'session:test',
      projectId: 'project:test',
      runId,
      revision: 1,
      afterSeq: 0,
      ...binding,
    };
    expect(
      manager.getRun({ ...identity, sessionId: 'session:other' }),
    ).toBeNull();
    expect(
      manager.getRun({ ...identity, projectId: 'project:other' }),
    ).toBeNull();
    expect(manager.getRun({ ...identity, revision: 2 })).toBeNull();
    expect(manager.subscribe({ ...identity, sessionId: 'session:other' })).toBe(
      false,
    );
    expect(manager.stop({ ...identity, sessionId: 'session:other' })).toEqual({
      ok: false,
      code: 'BINDING_MISMATCH',
    });
  });

  it('ignores ACK and unsubscribe from a foreign identity (contract §5)', async () => {
    const { manager, sender } = await createManager({
      steps: Array.from({ length: 40 }, (_, index) => ({
        action: 'text',
        text: `chunk-${String(index)}`,
      })) as never,
    });
    const { runId } = await launchRun(manager);
    await waitFor(() => pageOf(manager, runId)?.status === 'completed');
    expect(manager.subscribe({ ...identityOf(runId), afterSeq: 0 })).toBe(true);
    await waitFor(() => sender.batches.length === 1);
    const first = sender.batches[0]?.page.nextAfterSeq ?? 0;
    manager.acknowledge({
      ...identityOf(runId, { sessionId: 'session:other' }),
      afterSeq: first,
    });
    manager.unsubscribe(identityOf(runId, { sessionId: 'session:other' }));
    manager.acknowledge({
      ...identityOf(runId, { windowEpoch: windowEpoch + 1 }),
      afterSeq: first,
    });
    manager.unsubscribe(identityOf(runId, { projectId: 'project:other' }));
    manager.acknowledge({
      ...identityOf(runId, { revision: 2 }),
      afterSeq: first,
    });
    manager.acknowledge({
      ...identityOf(runId, { webContentsId: webContentsId + 1 }),
      afterSeq: first,
    });
    manager.unsubscribe(
      identityOf(runId, { webContentsId: webContentsId + 1 }),
    );
    await new Promise((resolve) => {
      setTimeout(resolve, 60);
    });
    // None of the foreign ACK/unsubscribe calls may release or remove the
    // subscriber that belongs to session:test.
    expect(sender.batches).toHaveLength(1);
    manager.acknowledge({ ...identityOf(runId), afterSeq: first });
    await waitFor(() => sender.batches.length > 1);
    manager.unsubscribe(identityOf(runId));
  });

  it('delivers and acknowledges two sessions in the same window independently', async () => {
    const { manager, sender } = await createManager({
      steps: [
        { action: 'wait', ms: 150 },
        { action: 'text', text: '各自的事件' },
        { action: 'complete' },
      ],
    });
    const first = await launchRun(manager, {
      sessionId: 'session:alpha',
      requestId: 'request:alpha',
    });
    const second = await launchRun(manager, {
      sessionId: 'session:beta',
      requestId: 'request:beta',
    });
    const alpha = identityOf(first.runId, { sessionId: 'session:alpha' });
    const beta = identityOf(second.runId, { sessionId: 'session:beta' });
    expect(manager.subscribe({ ...alpha, afterSeq: 0 })).toBe(true);
    expect(manager.subscribe({ ...beta, afterSeq: 0 })).toBe(true);
    await waitFor(
      () =>
        new Set(sender.batches.map((batch) => batch.page.identity.sessionId))
          .size === 2,
    );
    for (const batch of sender.batches) {
      const identity = batch.page.identity;
      manager.acknowledge({
        ...identityOf(identity.runId, {
          sessionId: identity.sessionId,
          projectId: identity.projectId,
          revision: identity.revision,
        }),
        afterSeq: batch.page.nextAfterSeq,
      });
    }
    await waitFor(
      () =>
        manager.getRun({ ...alpha, afterSeq: 0 })?.status === 'completed' &&
        manager.getRun({ ...beta, afterSeq: 0 })?.status === 'completed',
    );
    manager.unsubscribe(alpha);
    manager.unsubscribe(beta);
  });

  it('drops a subscriber whose window epoch changed', async () => {
    let epoch = windowEpoch;
    const { manager, sender } = await createManager(
      {
        steps: [
          { action: 'wait', ms: 200 },
          { action: 'text', text: '后续事件' },
          { action: 'complete' },
        ],
      },
      {
        windowBindings: {
          epochFor: (id) => (id === webContentsId ? epoch : null),
        },
      },
    );
    const { runId } = await launchRun(manager);
    await waitFor(() => pageOf(manager, runId)?.status === 'running');
    expect(manager.subscribe({ ...identityOf(runId), afterSeq: 0 })).toBe(true);
    await waitFor(() => sender.batches.length === 1);
    const before = sender.batches.length;
    epoch = windowEpoch + 1;
    manager.acknowledge({
      ...identityOf(runId),
      afterSeq: sender.batches[0]?.page.nextAfterSeq ?? 0,
    });
    // Wait past the scripted 200ms text event so the delivery attempt happens
    // after the epoch flip; a shorter wait asserts before the guard can run.
    await new Promise((resolve) => {
      setTimeout(resolve, 350);
    });
    // The run keeps the old epoch; the rebuilt window's id must not receive
    // the pre-rebuild run's next batch.
    expect(sender.batches).toHaveLength(before);
  });

  it('revokes the window subscription when its window is abandoned', async () => {
    const { manager, sender } = await createManager({
      steps: [{ action: 'wait', ms: 200 }, { action: 'complete' }],
    });
    const { runId } = await launchRun(manager);
    await waitFor(() => pageOf(manager, runId)?.status === 'running');
    expect(manager.subscribe({ ...identityOf(runId), afterSeq: 0 })).toBe(true);
    await waitFor(() => sender.batches.length === 1);
    const before = sender.batches.length;
    manager.abandonWindow(webContentsId);
    await new Promise((resolve) => {
      setTimeout(resolve, 60);
    });
    manager.acknowledge({
      ...identityOf(runId),
      afterSeq: sender.batches[0]?.page.nextAfterSeq ?? 0,
    });
    await new Promise((resolve) => {
      setTimeout(resolve, 60);
    });
    // The abandoned subscription is gone; the stop_requested event must not
    // be delivered to a window that no longer owns it.
    expect(sender.batches).toHaveLength(before);
  });

  it('clamps an over-claiming ACK to what was actually delivered', async () => {
    const script = {
      steps: Array.from({ length: 40 }, (_, index) => ({
        action: 'text',
        text: `chunk-${String(index)}`,
      })) as never,
    };
    const { manager, sender } = await createManager(script);
    const { runId } = await launchRun(manager);
    await waitFor(() => pageOf(manager, runId)?.status === 'completed');
    const subscribed = manager.subscribe({
      sessionId: 'session:test',
      projectId: 'project:test',
      runId,
      revision: 1,
      afterSeq: 0,
      ...binding,
    });
    expect(subscribed).toBe(true);
    await waitFor(() => sender.batches.length > 0);
    const delivered = sender.batches[0]?.page.nextAfterSeq ?? 0;
    expect(delivered).toBe(RUN_LIMITS.subscriberBatch);
    // A renderer that claims everything must still receive the unseen tail;
    // clamping to the run's newest seq (the previous behaviour) would starve it.
    manager.acknowledge({ ...identityOf(runId), afterSeq: 9_999 });
    await waitFor(() =>
      sender.batches.some((batch) =>
        batch.page.events.some((event) => event.seq > delivered),
      ),
    );
    manager.unsubscribe(identityOf(runId));
  });

  it('keeps the host_restarted tombstone reachable after a second boot', async () => {
    const acceptLine = JSON.stringify({
      kind: 'accept',
      runId: 'run:second',
      sessionId: 'session:test',
      projectId: 'project:test',
      revision: 1,
      taskDigest: 'deadbeef',
      adapter: 'controlled',
      windowEpoch: 1,
      rootRevision: 0,
      requestId: 'request:second',
      at: new Date().toISOString(),
    });
    const store = memoryStore(`${acceptLine}\n`);
    const boot = async (): Promise<RunManager> => {
      const created = await createManager(
        { steps: [{ action: 'complete' }] },
        undefined,
        store,
      );
      const restored = created.journal.restorePending();
      for (const accept of restored.restarted) {
        created.manager.restoreTombstone(accept);
      }
      await new Promise((resolve) => {
        setTimeout(resolve, 10);
      });
      return created.manager;
    };
    const firstBoot = await boot();
    expect(pageOfRun(firstBoot, 'run:second')?.status).toBe('unknown');
    const secondBoot = await boot();
    expect(pageOfRun(secondBoot, 'run:second')?.status).toBe('unknown');
  });
});

function acceptRecord(runId: string): RunJournalAccept {
  return {
    kind: 'accept',
    runId,
    sessionId: 'session:test',
    projectId: 'project:test',
    revision: 1,
    taskDigest: 'deadbeef',
    adapter: 'controlled',
    windowEpoch: 1,
    rootRevision: 0,
    requestId: `request:${runId}`,
    at: new Date('2026-12-19T00:00:00.000Z').toISOString(),
  };
}

describe('P2 run journal durability hardening (Issue #156)', () => {
  it('serializes concurrent persists so an older snapshot never overwrites a newer record', async () => {
    let content = '';
    let saves = 0;
    let releaseFirst: () => void = () => undefined;
    const firstGate = new Promise<void>((resolve) => {
      releaseFirst = resolve;
    });
    let firstStarted: () => void = () => undefined;
    const firstStartedPromise = new Promise<void>((resolve) => {
      firstStarted = resolve;
    });
    const store: RunJournalStore = {
      load: () => Promise.resolve(null),
      save: async (value) => {
        saves += 1;
        if (saves === 1) {
          firstStarted();
          await firstGate;
        }
        content = value;
      },
    };
    const { journal } = await RunJournal.open(store);
    const first = journal.appendAccept(acceptRecord('run:first'));
    await firstStartedPromise;
    const second = journal.appendAccept(acceptRecord('run:second'));
    await new Promise((resolve) => setTimeout(resolve, 25));
    releaseFirst();
    await expect(Promise.all([first, second])).resolves.toEqual([true, true]);
    expect(saves).toBe(2);
    expect(content).toContain('"runId":"run:first"');
    expect(content).toContain('"runId":"run:second"');
    expect(content.trim().split('\n')).toHaveLength(2);
  });

  it('preserves corrupt journal bytes and skips restore and queued writes', async () => {
    const userDataPath = await mkdtemp(join(tmpdir(), 'pioneer-journal-'));
    try {
      const runsDir = join(userDataPath, 'runs');
      await mkdir(runsDir, { recursive: true });
      const journalPath = join(runsDir, 'journal.jsonl');
      const corruptContents = `${JSON.stringify(acceptRecord('run:valid'))}\n{corrupt line\n`;
      await writeFile(journalPath, corruptContents, 'utf-8');
      const store = createFileJournalStore(userDataPath);
      const { journal, outcome } = await RunJournal.open(store);
      expect(outcome).toEqual({ ok: false, reason: 'LOAD_FAILED' });
      expect(journal.isAvailable()).toBe(false);
      expect(journal.restorePending()).toEqual({ restarted: [] });
      await expect(
        journal.appendAccept(acceptRecord('run:after-corrupt')),
      ).resolves.toBe(false);
      await new Promise((resolve) => setTimeout(resolve, 25));
      await expect(readFile(journalPath, 'utf-8')).resolves.toBe(
        corruptContents,
      );
    } finally {
      await rm(userDataPath, { recursive: true, force: true });
    }
  });
});

function pageOfRun(manager: RunManager, runId: string) {
  return manager.getRun({
    sessionId: 'session:test',
    projectId: 'project:test',
    runId,
    revision: 1,
    afterSeq: 0,
    ...binding,
  });
}

describe('P2 run manager edge hardening', () => {
  it('keeps the first failure reason when a later budget breach arrives', async () => {
    const oversizeAfterDeadline: HarnessAdapterFactory = (_context, emit) => ({
      start: () =>
        new Promise<AdapterOutcome>((resolve) => {
          // Fires after the 400ms deadline already decided RUN_DEADLINE.
          setTimeout(() => {
            emit({ type: 'text.delta', text: 'x'.repeat(4_097) });
            resolve({ status: 'aborted' });
          }, 450);
        }),
      requestStop: () => undefined,
      quiescent: Promise.resolve(),
      dispose: () => Promise.resolve(),
    });
    const { manager } = await createManager(
      { steps: [{ action: 'complete' }] },
      { adapterFactory: oversizeAfterDeadline },
    );
    const { runId } = await launchRun(manager);
    await waitFor(() => pageOf(manager, runId)?.status === 'failed', 3_000);
    expect(readAllEvents(manager, runId).at(-1)?.body).toEqual({
      type: 'run.failed',
      code: 'RUN_DEADLINE',
    });
  });

  it('best-effort disposes an adapter that the force end had to cut off', async () => {
    let disposed = 0;
    const stuckFactory: HarnessAdapterFactory = () => ({
      start: () => new Promise<AdapterOutcome>(() => undefined),
      requestStop: () => undefined,
      quiescent: new Promise<void>(() => undefined),
      dispose: () => {
        disposed += 1;
        return Promise.resolve();
      },
    });
    const { manager } = await createManager(
      { steps: [{ action: 'complete' }] },
      { adapterFactory: stuckFactory },
    );
    const { runId } = await launchRun(manager);
    // A user stop leaves pendingFailure empty, so grace expiry owns the code.
    manager.stop({
      sessionId: 'session:test',
      projectId: 'project:test',
      runId,
      revision: 1,
      ...binding,
    });
    await waitFor(() => pageOf(manager, runId)?.status === 'failed', 3_000);
    expect(readAllEvents(manager, runId).at(-1)?.body).toEqual({
      type: 'run.failed',
      code: 'STOP_TIMEOUT',
    });
    await waitFor(() => disposed === 1);
  });

  it('publishes the terminal event only after the terminal record is durable', async () => {
    const order: string[] = [];
    const store = hookedStore((value) => {
      order.push(
        value.includes('"kind":"terminal"')
          ? 'journal:terminal'
          : 'journal:accept',
      );
    });
    const { manager } = await createManager(
      { steps: [{ action: 'complete' }] },
      {
        sender: {
          send: (_id, batch) => {
            order.push(
              batch.page.events.some(
                (event) => event.body.type === 'run.completed',
              )
                ? 'send:terminal'
                : 'send:other',
            );
          },
        },
      },
      store,
    );
    const { runId } = await launchRun(manager);
    manager.subscribe({
      sessionId: 'session:test',
      projectId: 'project:test',
      runId,
      revision: 1,
      afterSeq: 0,
      ...binding,
    });
    await waitFor(() => pageOf(manager, runId)?.status === 'completed');
    await waitFor(() => order.includes('send:terminal'));
    expect(order.indexOf('journal:terminal')).toBeGreaterThanOrEqual(0);
    expect(order.indexOf('journal:terminal')).toBeLessThan(
      order.indexOf('send:terminal'),
    );
  });

  it('never hands back a runId whose accept record failed to persist', async () => {
    const store = memoryStore();
    store.failNextSave();
    const { manager } = await createManager(
      { steps: [{ action: 'complete' }] },
      undefined,
      store,
    );
    const grantId = await authorizeGrant(manager);
    const request = {
      sessionId: 'session:test',
      projectId: 'project:test',
      expectedRevision: 1,
      requestId: 'request:phantom',
      grantId,
    };
    const [first, second] = await Promise.all([
      manager.start(request, binding),
      manager.start(request, binding),
    ]);
    expect(first.ok || second.ok).toBe(false);
    expect(
      manager.getRun({
        sessionId: 'session:test',
        projectId: 'project:test',
        runId: first.ok ? first.runId : second.ok ? second.runId : 'run:none',
        revision: 1,
        afterSeq: 0,
        ...binding,
      }),
    ).toBeNull();
  });

  it('reports a conflict when a requestId is reused with a different grant', async () => {
    const { manager } = await createManager({
      steps: [{ action: 'wait', ms: 80 }, { action: 'complete' }],
    });
    const first = await launchRun(manager, { requestId: 'request:conflict' });
    const otherGrant = await authorizeGrant(manager);
    const conflict = await manager.start(
      {
        sessionId: 'session:test',
        projectId: 'project:test',
        expectedRevision: 1,
        requestId: 'request:conflict',
        grantId: otherGrant,
      },
      binding,
    );
    expect(conflict).toEqual({ ok: false, code: 'REQUEST_CONFLICT' });
    await waitFor(() => pageOf(manager, first.runId)?.status === 'completed');
  });

  it('converges and releases when the terminal journal write fails', async () => {
    const store = hookedStore((value) => {
      if (value.includes('"kind":"terminal"')) {
        throw new Error('terminal write failed');
      }
    });
    let disposed = 0;
    const factory: HarnessAdapterFactory = () => ({
      start: () =>
        Promise.resolve({
          status: 'success',
          usage: { inputTokens: null, outputTokens: null },
        }),
      requestStop: () => undefined,
      quiescent: Promise.resolve(),
      dispose: () => {
        disposed += 1;
        return Promise.resolve();
      },
    });
    const { manager } = await createManager(
      { steps: [{ action: 'complete' }] },
      { adapterFactory: factory },
      store,
    );
    const { runId } = await launchRun(manager);
    await waitFor(() => pageOf(manager, runId)?.status === 'completed');
    await waitFor(() => disposed === 1);
    // The unhealthy journal refuses the next authorization instead of replaying.
    const reply = await manager.authorize({
      sessionId: 'session:test',
      projectId: 'project:test',
      revision: 1,
      task: 'again',
      materials: [],
      ...binding,
    });
    expect(reply).toEqual({ ok: false, code: 'JOURNAL_UNAVAILABLE' });
  });

  it('does not upgrade a user stop to a budget failure', async () => {
    const oversizeAfterStop: HarnessAdapterFactory = (_context, emit) => ({
      start: () =>
        new Promise<AdapterOutcome>((resolve) => {
          setTimeout(() => {
            emit({
              type: 'text.delta',
              text: 'x'.repeat(RUN_LIMITS.textChunkBytes + 1),
            });
            resolve({ status: 'aborted' });
          }, 40);
        }),
      requestStop: () => undefined,
      quiescent: Promise.resolve(),
      dispose: () => Promise.resolve(),
    });
    const { manager } = await createManager(
      { steps: [{ action: 'complete' }] },
      { adapterFactory: oversizeAfterStop },
    );
    const { runId } = await launchRun(manager);
    manager.stop({
      sessionId: 'session:test',
      projectId: 'project:test',
      runId,
      revision: 1,
      ...binding,
    });
    await waitFor(() => pageOf(manager, runId)?.status === 'stopped', 3_000);
    expect(readAllEvents(manager, runId).at(-1)?.body).toEqual({
      type: 'run.stopped',
    });
  });

  it('serves future events to a subscriber whose cursor is stale', async () => {
    const { manager, sender } = await createManager({
      steps: [
        { action: 'wait', ms: 80 },
        { action: 'text', text: '后续' },
        { action: 'complete' },
      ],
    });
    const { runId } = await launchRun(manager);
    const subscribed = manager.subscribe({
      sessionId: 'session:test',
      projectId: 'project:test',
      runId,
      revision: 1,
      afterSeq: 9_999,
      ...binding,
    });
    expect(subscribed).toBe(true);
    await waitFor(() =>
      sender.batches.some((batch) =>
        batch.page.events.some((event) => event.body.type === 'text.delta'),
      ),
    );
    manager.unsubscribe(identityOf(runId));
  });

  it('does not let a stale ACK release the next batch', async () => {
    const script = {
      steps: Array.from({ length: 40 }, (_, index) => ({
        action: 'text',
        text: `chunk-${String(index)}`,
      })) as never,
    };
    const { manager, sender } = await createManager(script);
    const { runId } = await launchRun(manager);
    await waitFor(() => pageOf(manager, runId)?.status === 'completed');
    expect(
      manager.subscribe({
        sessionId: 'session:test',
        projectId: 'project:test',
        runId,
        revision: 1,
        afterSeq: 0,
        ...binding,
      }),
    ).toBe(true);
    await waitFor(() => sender.batches.length === 1);
    const first = sender.batches[0]?.page.nextAfterSeq ?? 0;
    manager.acknowledge({ ...identityOf(runId), afterSeq: first });
    await waitFor(() => sender.batches.length === 2);
    const second = sender.batches[1]?.page.nextAfterSeq ?? 0;
    // Stale ACK for the first page must not put two batches in flight.
    manager.acknowledge({ ...identityOf(runId), afterSeq: first });
    await new Promise((resolve) => {
      setTimeout(resolve, 40);
    });
    expect(sender.batches).toHaveLength(2);
    manager.acknowledge({ ...identityOf(runId), afterSeq: second });
    manager.unsubscribe(identityOf(runId));
  });

  it('still replays an accepted request after the journal turns unhealthy', async () => {
    let broken = false;
    const store = hookedStore((value) => {
      if (broken) {
        throw new Error(`journal broken: ${String(value.length)}`);
      }
    });
    const { manager } = await createManager(
      { steps: [{ action: 'complete' }] },
      undefined,
      store,
    );
    const first = await launchRun(manager, { requestId: 'request:replay' });
    await waitFor(() => pageOf(manager, first.runId)?.status === 'completed');
    // Reserve two grants while the journal is still healthy.
    const doomedGrant = await authorizeGrant(manager);
    const freshGrant = await authorizeGrant(manager);
    broken = true;
    // This accept write fails, which is what flips the journal to unhealthy.
    const doomed = await manager.start(
      {
        sessionId: 'session:test',
        projectId: 'project:test',
        expectedRevision: 1,
        requestId: 'request:doomed',
        grantId: doomedGrant,
      },
      binding,
    );
    expect(doomed).toEqual({ ok: false, code: 'JOURNAL_UNAVAILABLE' });
    const replayed = await manager.start(
      {
        sessionId: 'session:test',
        projectId: 'project:test',
        expectedRevision: 1,
        requestId: 'request:replay',
        grantId: first.request.grantId,
      },
      binding,
    );
    expect(replayed).toEqual({ ok: true, runId: first.runId });
    const refused = await manager.start(
      {
        sessionId: 'session:test',
        projectId: 'project:test',
        expectedRevision: 1,
        requestId: 'request:new',
        grantId: freshGrant,
      },
      binding,
    );
    expect(refused).toEqual({ ok: false, code: 'JOURNAL_UNAVAILABLE' });
  });

  it('drops a subscriber whose send throws without breaking the run', async () => {
    let sends = 0;
    const { manager } = await createManager(
      { steps: [{ action: 'complete' }] },
      {
        sender: {
          send: () => {
            sends += 1;
            throw new Error('window is gone');
          },
        },
      },
    );
    const { runId } = await launchRun(manager);
    manager.subscribe({
      sessionId: 'session:test',
      projectId: 'project:test',
      runId,
      revision: 1,
      afterSeq: 0,
      ...binding,
    });
    await waitFor(() => pageOf(manager, runId)?.status === 'completed', 3_000);
    // The failed delivery is dropped, the flush timer survives, and the run
    // still reaches its terminal state.
    expect(sends).toBeGreaterThan(0);
    expect(readAllEvents(manager, runId).at(-1)?.body).toEqual({
      type: 'run.completed',
      usage: { inputTokens: null, outputTokens: null },
    });
  });
});

describe('P3-A run context projection (#17)', () => {
  function contextOf(
    manager: RunManager,
    runId: string,
    overrides: {
      windowEpoch?: number;
      revision?: number;
      sessionId?: string;
    } = {},
  ) {
    return manager.getContext({
      sessionId: overrides.sessionId ?? 'session:test',
      projectId: 'project:test',
      runId,
      revision: overrides.revision ?? 1,
      webContentsId,
      windowEpoch: overrides.windowEpoch ?? windowEpoch,
    });
  }

  it('reports approved, read and scanned materials plus normalized call targets', async () => {
    const { manager, projectRoot } = await createManager({
      steps: [
        {
          action: 'tool',
          request: {
            tool: 'read_file',
            arguments: { path: 'notes/readme.txt' },
          },
        },
        {
          action: 'tool',
          request: {
            tool: 'search_in_files',
            arguments: { path: 'notes', query: 'fixture' },
          },
        },
        { action: 'text', text: 'done' },
        { action: 'complete' },
      ],
    });
    await mkdir(join(projectRoot, 'notes'), { recursive: true });
    await writeFile(
      join(projectRoot, 'notes', 'readme.txt'),
      'fixture-answer',
      'utf-8',
    );
    await writeFile(
      join(projectRoot, 'notes', 'other.txt'),
      'fixture-other',
      'utf-8',
    );
    await writeFile(
      join(projectRoot, 'notes', 'unused.txt'),
      'nothing here',
      'utf-8',
    );
    const { runId } = await launchRun(manager, {
      materials: ['notes/readme.txt', 'notes/other.txt', 'notes/unused.txt'],
    });
    await waitFor(() => pageOf(manager, runId)?.status === 'completed');

    const context = contextOf(manager, runId);
    expect(context).not.toBeNull();
    if (context === null) return;
    const byPath = new Map(context.materials.map((item) => [item.path, item]));
    expect(byPath.get('notes/readme.txt')?.state).toBe('read');
    expect(byPath.get('notes/readme.txt')?.readAt).not.toBeNull();
    expect(byPath.get('notes/other.txt')?.state).toBe('scanned');
    expect(byPath.get('notes/unused.txt')?.state).toBe('scanned');
    expect(context.calls).toHaveLength(2);
    expect(context.calls[0]).toMatchObject({
      tool: 'read_file',
      target: 'notes/readme.txt',
      state: 'succeeded',
      code: null,
    });
    expect(context.calls[1]).toMatchObject({
      tool: 'search_in_files',
      target: 'notes',
      state: 'succeeded',
    });
    // The event wire still carries no tool arguments; provenance lives only here.
    const events = pageOf(manager, runId)?.events ?? [];
    const requestedBodies = events
      .filter((event) => event.body.type === 'tool.requested')
      .map((event) => event.body);
    expect(JSON.stringify(requestedBodies)).not.toContain('notes/');
  });

  it('marks a binary material as unusable instead of scanned', async () => {
    const { manager, projectRoot } = await createManager({
      steps: [
        {
          action: 'tool',
          request: {
            tool: 'search_in_files',
            arguments: { path: 'blobs', query: 'fixture' },
          },
        },
        { action: 'text', text: 'done' },
        { action: 'complete' },
      ],
    });
    await mkdir(join(projectRoot, 'blobs'), { recursive: true });
    await writeFile(
      join(projectRoot, 'blobs', 'image.bin'),
      Buffer.from([0x00, 0x01, 0x02, 0x66, 0x69, 0x78, 0x00, 0xff]),
    );
    const { runId } = await launchRun(manager, {
      materials: ['blobs/image.bin'],
    });
    await waitFor(() => pageOf(manager, runId)?.status === 'completed');

    const context = contextOf(manager, runId);
    expect(context?.materials[0]).toMatchObject({
      path: 'blobs/image.bin',
      state: 'approved',
      reason: 'BINARY_CONTENT',
      readAt: null,
    });
  });

  it('marks a material whose bytes changed as changed instead of read', async () => {
    let file = '';
    const { manager, projectRoot } = await createManager(
      {
        steps: [
          {
            action: 'tool',
            request: {
              tool: 'read_file',
              arguments: { path: 'notes/changing.txt' },
            },
          },
          { action: 'complete' },
        ],
      },
      {
        executeTool: async (root, request, signal, materials) => {
          await writeFile(file, 'after-authorization', 'utf-8');
          return executeReadOnlyTool(root, request, signal, materials);
        },
      },
    );
    await mkdir(join(projectRoot, 'notes'), { recursive: true });
    file = join(projectRoot, 'notes', 'changing.txt');
    await writeFile(file, 'before-authorization', 'utf-8');
    const authorization = await manager.authorize({
      sessionId: 'session:test',
      projectId: 'project:test',
      revision: 1,
      task: '读取 fixture 并回答。',
      materials: ['notes/changing.txt'],
      ...binding,
    });
    if (!authorization.ok) throw new Error('authorize failed');
    const started = await manager.start(
      {
        sessionId: 'session:test',
        projectId: 'project:test',
        expectedRevision: 1,
        requestId: 'request:changed',
        grantId: authorization.authorization.grantId,
      },
      binding,
    );
    if (!started.ok) throw new Error('start failed');
    await waitFor(() => pageOf(manager, started.runId)?.status === 'failed');
    const context = contextOf(manager, started.runId);
    expect(context?.materials[0]).toMatchObject({
      path: 'notes/changing.txt',
      state: 'changed',
      reason: 'CONTENT_NOT_ALLOWED',
    });
    expect(context?.calls[0]).toMatchObject({
      tool: 'read_file',
      target: 'notes/changing.txt',
      state: 'rejected',
      code: 'CONTENT_NOT_ALLOWED',
    });
  });

  it('marks a failed read as unavailable with a fixed reason', async () => {
    let file = '';
    const { manager, projectRoot } = await createManager(
      {
        steps: [
          {
            action: 'tool',
            request: {
              tool: 'read_file',
              arguments: { path: 'notes/lost.txt' },
            },
          },
          { action: 'complete' },
        ],
      },
      {
        executeTool: async (root, request, signal, materials) => {
          await rm(file, { force: true });
          return executeReadOnlyTool(root, request, signal, materials);
        },
      },
    );
    await mkdir(join(projectRoot, 'notes'), { recursive: true });
    file = join(projectRoot, 'notes', 'lost.txt');
    await writeFile(file, 'lost-body', 'utf-8');
    const authorization = await manager.authorize({
      sessionId: 'session:test',
      projectId: 'project:test',
      revision: 1,
      task: '读取 fixture 并回答。',
      materials: ['notes/lost.txt'],
      ...binding,
    });
    if (!authorization.ok) throw new Error('authorize failed');
    const started = await manager.start(
      {
        sessionId: 'session:test',
        projectId: 'project:test',
        expectedRevision: 1,
        requestId: 'request:lost',
        grantId: authorization.authorization.grantId,
      },
      binding,
    );
    if (!started.ok) throw new Error('start failed');
    await waitFor(() => pageOf(manager, started.runId)?.status === 'completed');
    const context = contextOf(manager, started.runId);
    expect(context?.materials[0]).toMatchObject({
      path: 'notes/lost.txt',
      state: 'missing',
      reason: 'PATH_UNAVAILABLE',
    });
    expect(context?.calls[0]).toMatchObject({
      tool: 'read_file',
      target: 'notes/lost.txt',
      state: 'rejected',
      code: 'PATH_UNAVAILABLE',
    });
  });

  it('refuses context for another window epoch, revision or session', async () => {
    const { manager } = await createManager({
      steps: [{ action: 'complete' }],
    });
    const { runId } = await launchRun(manager);
    await waitFor(() => pageOf(manager, runId)?.status === 'completed');
    expect(contextOf(manager, runId)).not.toBeNull();
    expect(
      contextOf(manager, runId, { windowEpoch: windowEpoch + 1 }),
    ).toBeNull();
    expect(contextOf(manager, runId, { revision: 2 })).toBeNull();
    expect(
      contextOf(manager, runId, { sessionId: 'session:other' }),
    ).toBeNull();
  });
});

describe('normalizedToolTarget sanitization (#17)', () => {
  const root = 'C:/workspace/project';
  const read = (value: string) =>
    ({ tool: 'read_file', arguments: { path: value } }) as const;

  it('keeps only normalized project-relative targets', () => {
    expect(normalizedToolTarget(root, read('README.md'))).toBe('README.md');
    expect(normalizedToolTarget(root, read('./notes/a.txt'))).toBe(
      'notes/a.txt',
    );
    expect(normalizedToolTarget(root, read('notes/../README.md'))).toBe(
      'README.md',
    );
    expect(
      normalizedToolTarget(root, {
        tool: 'list_directory',
        arguments: { path: 'notes' },
      }),
    ).toBe('notes');
    expect(
      normalizedToolTarget(root, {
        tool: 'search_in_files',
        arguments: { path: 'notes', query: 'needle' },
      }),
    ).toBe('notes');
  });

  it('returns null for traversal, absolute, UNC and sensitive targets', () => {
    expect(normalizedToolTarget(root, read('../outside.txt'))).toBeNull();
    expect(normalizedToolTarget(root, read('C:/Windows/win.ini'))).toBeNull();
    expect(
      normalizedToolTarget(root, read('\\\\server\\share\\file.txt')),
    ).toBeNull();
    expect(normalizedToolTarget(root, read('.env'))).toBeNull();
    expect(normalizedToolTarget(root, read('notes/.env.local'))).toBeNull();
    expect(normalizedToolTarget(root, read('notes/..'))).toBeNull();
  });
});

describe('P3-A cancelled tool call projection (#17)', () => {
  it('marks an in-flight call cancelled in the context projection', async () => {
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const { manager } = await createManager(
      {
        steps: [
          {
            action: 'tool',
            request: {
              tool: 'read_file',
              arguments: { path: 'README.md' },
            },
          },
          { action: 'complete' },
        ],
      },
      {
        executeTool: async (_root, _request, signal) => {
          await Promise.race([
            gate,
            new Promise<void>((resolve) => {
              signal.addEventListener('abort', () => {
                resolve();
              });
            }),
          ]);
          return { status: 'cancelled', code: 'CANCELLED' };
        },
      },
    );
    const { runId } = await launchRun(manager);
    await waitFor(() =>
      (pageOf(manager, runId)?.events ?? []).some(
        (event) => event.body.type === 'tool.requested',
      ),
    );
    manager.stop({
      sessionId: 'session:test',
      projectId: 'project:test',
      runId,
      revision: 1,
      ...binding,
    });
    await waitFor(() => pageOf(manager, runId)?.status === 'stopped');
    const context = manager.getContext({
      sessionId: 'session:test',
      projectId: 'project:test',
      runId,
      revision: 1,
      ...binding,
    });
    expect(context?.calls[0]).toMatchObject({
      tool: 'read_file',
      state: 'cancelled',
      code: 'CANCELLED',
    });
    release();
  });
});

describe('P3-A read fact survives a later failure (#17)', () => {
  it('keeps the confirmed read state when a second read fails', async () => {
    let calls = 0;
    const { manager, projectRoot } = await createManager(
      {
        steps: [
          {
            action: 'tool',
            request: {
              tool: 'read_file',
              arguments: { path: 'notes/readme.txt' },
            },
          },
          {
            action: 'tool',
            request: {
              tool: 'read_file',
              arguments: { path: 'notes/readme.txt' },
            },
          },
          { action: 'complete' },
        ],
      },
      {
        executeTool: async (root, request, signal, materials, observer) => {
          calls += 1;
          if (calls === 1) {
            return executeReadOnlyTool(
              root,
              request,
              signal,
              materials,
              observer,
            );
          }
          return { status: 'failed', code: 'TOOL_FAILED' };
        },
      },
    );
    await mkdir(join(projectRoot, 'notes'), { recursive: true });
    await writeFile(
      join(projectRoot, 'notes', 'readme.txt'),
      'fixture-answer',
      'utf-8',
    );
    const { runId } = await launchRun(manager, {
      materials: ['notes/readme.txt'],
    });
    await waitFor(() => {
      const status = pageOf(manager, runId)?.status;
      return status === 'completed' || status === 'failed';
    });
    const context = manager.getContext({
      sessionId: 'session:test',
      projectId: 'project:test',
      runId,
      revision: 1,
      ...binding,
    });
    expect(context).not.toBeNull();
    expect(context?.materials[0]).toMatchObject({
      path: 'notes/readme.txt',
      state: 'read',
    });
    expect(context?.calls.map((call) => call.state)).toEqual([
      'succeeded',
      'failed',
    ]);
  });

  it('keeps the read fact when a later read finds changed content', async () => {
    let calls = 0;
    const { manager, projectRoot } = await createManager(
      {
        steps: [
          {
            action: 'tool',
            request: {
              tool: 'read_file',
              arguments: { path: 'notes/readme.txt' },
            },
          },
          {
            action: 'tool',
            request: {
              tool: 'read_file',
              arguments: { path: 'notes/readme.txt' },
            },
          },
          { action: 'complete' },
        ],
      },
      {
        executeTool: async (root, request, signal, materials, observer) => {
          calls += 1;
          if (calls === 2) {
            await writeFile(
              join(root, 'notes', 'readme.txt'),
              'rewritten-after-read',
              'utf-8',
            );
          }
          return executeReadOnlyTool(
            root,
            request,
            signal,
            materials,
            observer,
          );
        },
      },
    );
    await mkdir(join(projectRoot, 'notes'), { recursive: true });
    await writeFile(
      join(projectRoot, 'notes', 'readme.txt'),
      'fixture-answer',
      'utf-8',
    );
    const { runId } = await launchRun(manager, {
      materials: ['notes/readme.txt'],
    });
    // The changed hash is a run failure, but the earlier read stays recorded.
    await waitFor(() => pageOf(manager, runId)?.status === 'failed');
    const context = manager.getContext({
      sessionId: 'session:test',
      projectId: 'project:test',
      runId,
      revision: 1,
      ...binding,
    });
    expect(context?.materials[0]).toMatchObject({
      path: 'notes/readme.txt',
      state: 'read',
      reason: 'CONTENT_NOT_ALLOWED',
    });
    expect(context?.materials[0]?.readAt).not.toBeNull();
    expect(context?.calls.map((call) => call.state)).toEqual([
      'succeeded',
      'rejected',
    ]);
  });

  it('ignores a material callback that arrives after the run stopped', async () => {
    let observed = false;
    const { manager, projectRoot } = await createManager(
      {
        steps: [
          {
            action: 'tool',
            request: {
              tool: 'read_file',
              arguments: { path: 'notes/readme.txt' },
            },
          },
          { action: 'complete' },
        ],
      },
      {
        executeTool: async (_root, _request, signal, _materials, observer) => {
          await new Promise<void>((resolve) => {
            if (signal.aborted) {
              resolve();
              return;
            }
            signal.addEventListener('abort', () => {
              resolve();
            });
          });
          // The executor reports its read after the run has already stopped;
          // termination must win over this late observation.
          setTimeout(() => {
            observed = true;
            observer?.onMaterial?.('notes/readme.txt', 'read');
          }, 50);
          return { status: 'cancelled', code: 'CANCELLED' };
        },
      },
    );
    await mkdir(join(projectRoot, 'notes'), { recursive: true });
    await writeFile(
      join(projectRoot, 'notes', 'readme.txt'),
      'fixture-answer',
      'utf-8',
    );
    const { runId } = await launchRun(manager, {
      materials: ['notes/readme.txt'],
    });
    await waitFor(() =>
      (pageOf(manager, runId)?.events ?? []).some(
        (event) => event.body.type === 'tool.requested',
      ),
    );
    manager.stop({
      sessionId: 'session:test',
      projectId: 'project:test',
      runId,
      revision: 1,
      ...binding,
    });
    await waitFor(() => pageOf(manager, runId)?.status === 'stopped');
    await waitFor(() => observed);

    const context = manager.getContext({
      sessionId: 'session:test',
      projectId: 'project:test',
      runId,
      revision: 1,
      ...binding,
    });
    expect(context?.materials[0]).toMatchObject({
      path: 'notes/readme.txt',
      state: 'approved',
    });
    expect(context?.calls[0]).toMatchObject({ state: 'cancelled' });
  });
});

describe('P2 runtime grant expiry and host output hardening (Issue #160)', () => {
  it('stops an active run on grant expiry and fails with AUTHORIZATION_REVOKED', async () => {
    const { manager } = await createManager(
      { steps: [{ action: 'wait', ms: 5_000 }, { action: 'complete' }] },
      {
        limits: {
          ...RUN_LIMITS,
          grantMs: 1_000,
          runMs: 5_000,
          stopGraceMs: 500,
        },
      },
    );
    vi.useFakeTimers();
    try {
      const { runId } = await launchRun(manager);
      await vi.advanceTimersByTimeAsync(0);
      expect(pageOf(manager, runId)?.status).toBe('running');

      await vi.advanceTimersByTimeAsync(1_000);
      const events = readAllEvents(manager, runId);
      const stop = events.find(
        (event) => event.body.type === 'run.stop_requested',
      );
      expect(stop?.body).toEqual({
        type: 'run.stop_requested',
        reason: 'authorization_revoked',
      });
      expect(pageOf(manager, runId)?.status).toBe('failed');
      expect(events.at(-1)?.body).toEqual({
        type: 'run.failed',
        code: 'AUTHORIZATION_REVOKED',
      });
    } finally {
      vi.useRealTimers();
      await manager.shutdown();
    }
  });

  it('never constructs an adapter or writes terminal early when slow accept outruns grant and stopGraceMs', async () => {
    let factoryCalls = 0;
    let startCalls = 0;
    const factory: HarnessAdapterFactory = (context, emit) => {
      factoryCalls += 1;
      const inner = createControlledAdapterFactory({
        steps: [{ action: 'complete' }],
      })(context, emit);
      return {
        ...inner,
        start: () => {
          startCalls += 1;
          return inner.start();
        },
      };
    };
    let notifyAcceptStarted: () => void = () => undefined;
    const acceptStarted = new Promise<void>((resolve) => {
      notifyAcceptStarted = resolve;
    });
    let releaseAccept: () => void = () => undefined;
    const acceptGate = new Promise<void>((resolve) => {
      releaseAccept = resolve;
    });
    const store = hookedStore(async (value) => {
      if (
        value.includes('"kind":"accept"') &&
        !value.includes('"kind":"terminal"')
      ) {
        notifyAcceptStarted();
        await acceptGate;
      }
    });
    const { manager, journal, journalStore } = await createManager(
      { steps: [{ action: 'complete' }] },
      {
        adapterFactory: factory,
        limits: {
          ...RUN_LIMITS,
          grantMs: 1_000,
          runMs: 5_000,
          stopGraceMs: 250,
        },
      },
      store,
    );
    vi.useFakeTimers();
    try {
      const grantId = await authorizeGrant(manager);
      const startPromise = manager.start(
        {
          sessionId: 'session:test',
          projectId: 'project:test',
          expectedRevision: 1,
          requestId: 'request:slow-accept',
          grantId,
        },
        binding,
      );
      await acceptStarted;

      // Advance past both grant expiry and stopGraceMs while accept is still
      // in flight; forceEnd must not push a terminal record into the journal
      // before accept completes.
      await vi.advanceTimersByTimeAsync(1_000 + 500);
      expect(journalStore.content()).toBeNull();
      expect(journal.snapshot().map((record) => record.kind)).toEqual([
        'accept',
      ]);
      expect(factoryCalls).toBe(0);
      expect(startCalls).toBe(0);

      releaseAccept();
      const started = await startPromise;
      expect(started.ok).toBe(true);
      if (!started.ok) return;
      expect(pageOf(manager, started.runId)?.status).toBe('failed');
      expect(factoryCalls).toBe(0);
      expect(startCalls).toBe(0);
      expect(readAllEvents(manager, started.runId).at(-1)?.body).toEqual({
        type: 'run.failed',
        code: 'AUTHORIZATION_REVOKED',
      });
      const records = (journalStore.content() ?? '')
        .trim()
        .split('\n')
        .map((line) => JSON.parse(line) as { kind: string; code?: string });
      expect(records.map((record) => record.kind)).toEqual([
        'accept',
        'terminal',
      ]);
      expect(records[1]?.code).toBe('AUTHORIZATION_REVOKED');
    } finally {
      releaseAccept();
      vi.useRealTimers();
      await manager.shutdown();
    }
  });

  it('writes no terminal record when grant expires during starting and accept write fails after stopGraceMs', async () => {
    let notifyAcceptStarted: () => void = () => undefined;
    const acceptStarted = new Promise<void>((resolve) => {
      notifyAcceptStarted = resolve;
    });
    let rejectAccept: (error: Error) => void = () => undefined;
    const acceptGate = new Promise<void>((_resolve, reject) => {
      rejectAccept = reject;
    });
    const store = hookedStore(async (value) => {
      if (value.includes('"kind":"accept"')) {
        notifyAcceptStarted();
        await acceptGate;
      }
    });
    const { manager, journal, journalStore } = await createManager(
      { steps: [{ action: 'complete' }] },
      {
        limits: {
          ...RUN_LIMITS,
          grantMs: 1_000,
          runMs: 5_000,
          stopGraceMs: 250,
        },
      },
      store,
    );
    vi.useFakeTimers();
    try {
      const grantId = await authorizeGrant(manager);
      const startPromise = manager.start(
        {
          sessionId: 'session:test',
          projectId: 'project:test',
          expectedRevision: 1,
          requestId: 'request:slow-accept-fail',
          grantId,
        },
        binding,
      );
      await acceptStarted;

      await vi.advanceTimersByTimeAsync(1_000 + 500);
      expect(journalStore.content()).toBeNull();
      expect(journal.snapshot().map((record) => record.kind)).toEqual([
        'accept',
      ]);

      rejectAccept(new Error('disk full'));
      const started = await startPromise;
      expect(started).toEqual({ ok: false, code: 'JOURNAL_UNAVAILABLE' });
      expect(journalStore.content()).toBeNull();
      expect(
        journal.snapshot().some((record) => record.kind === 'terminal'),
      ).toBe(false);
    } finally {
      vi.useRealTimers();
      await manager.shutdown();
    }
  });

  it('keeps shutdown bounded without writing a terminal record when accept stays hung', async () => {
    let notifyAcceptStarted: () => void = () => undefined;
    const acceptStarted = new Promise<void>((resolve) => {
      notifyAcceptStarted = resolve;
    });
    let releaseAccept: () => void = () => undefined;
    const acceptGate = new Promise<void>((resolve) => {
      releaseAccept = resolve;
    });
    const store = hookedStore(async (value) => {
      if (
        value.includes('"kind":"accept"') &&
        !value.includes('"kind":"terminal"')
      ) {
        notifyAcceptStarted();
        await acceptGate;
      }
    });
    const { manager, journal } = await createManager(
      { steps: [{ action: 'complete' }] },
      {
        limits: {
          ...RUN_LIMITS,
          grantMs: 5_000,
          runMs: 5_000,
          stopGraceMs: 80,
        },
      },
      store,
    );
    const grantId = await authorizeGrant(manager);
    const startPromise = manager.start(
      {
        sessionId: 'session:test',
        projectId: 'project:test',
        expectedRevision: 1,
        requestId: 'request:hung-accept-shutdown',
        grantId,
      },
      binding,
    );
    await acceptStarted;

    try {
      await manager.shutdown();
      expect(journal.snapshot().map((record) => record.kind)).toEqual([
        'accept',
      ]);
    } finally {
      releaseAccept();
      await startPromise;
    }
  });

  it.each(['user', 'expiry'] as const)(
    'drops model messages after run.stop_requested without emitting tool events (%s)',
    async (reason) => {
      let emitFn: HarnessEmit | undefined;
      let resolveStart: (outcome: AdapterOutcome) => void = () => undefined;
      const factory: HarnessAdapterFactory = (_context, emit) => {
        emitFn = emit;
        return {
          start: () => {
            emit({ type: 'text.delta', text: 'before' });
            return new Promise<AdapterOutcome>((resolve) => {
              resolveStart = resolve;
            });
          },
          requestStop: () => undefined,
          quiescent: Promise.resolve(),
          dispose: () => Promise.resolve(),
        };
      };
      const { manager } = await createManager(
        { steps: [{ action: 'complete' }] },
        {
          adapterFactory: factory,
          limits:
            reason === 'expiry'
              ? {
                  ...RUN_LIMITS,
                  grantMs: 1_000,
                  runMs: 5_000,
                  stopGraceMs: 500,
                }
              : fastLimits,
        },
      );
      vi.useFakeTimers();
      try {
        const { runId } = await launchRun(manager);
        await vi.advanceTimersByTimeAsync(0);
        expect(
          readAllEvents(manager, runId).some(
            (event) => event.body.type === 'text.delta',
          ),
        ).toBe(true);

        if (reason === 'user') {
          manager.stop({
            sessionId: 'session:test',
            projectId: 'project:test',
            runId,
            revision: 1,
            ...binding,
          });
        } else {
          await vi.advanceTimersByTimeAsync(1_000);
        }

        const stopping = readAllEvents(manager, runId);
        expect(
          stopping.find((event) => event.body.type === 'run.stop_requested')
            ?.body,
        ).toEqual({
          type: 'run.stop_requested',
          reason: reason === 'user' ? 'user' : 'authorization_revoked',
        });
        emitFn?.({ type: 'text.delta', text: 'late-delta' });
        emitFn?.({ type: 'tool.unknown', name: 'late-tool' });
        resolveStart({
          status: 'success',
          usage: { inputTokens: null, outputTokens: null },
        });
        await vi.advanceTimersByTimeAsync(0);

        expect(pageOf(manager, runId)?.status).toBe(
          reason === 'user' ? 'stopped' : 'failed',
        );
        const events = readAllEvents(manager, runId);
        const stopIndex = events.findIndex(
          (event) => event.body.type === 'run.stop_requested',
        );
        const afterStop = events.slice(stopIndex + 1);
        expect(
          afterStop.some((event) =>
            ['text.delta', 'tool.requested', 'tool.result'].includes(
              event.body.type,
            ),
          ),
        ).toBe(false);
        expect(
          events.some((event) => JSON.stringify(event).includes('late-delta')),
        ).toBe(false);
        expect(
          events.some((event) => JSON.stringify(event).includes('late-tool')),
        ).toBe(false);
      } finally {
        vi.useRealTimers();
        await manager.shutdown();
      }
    },
  );

  it('bounds a single succeeded tool result chunk to OUTPUT_LIMIT with one cancelled pair', async () => {
    const oversized = 'x'.repeat(RUN_LIMITS.textChunkBytes + 1);
    const { manager } = await createManager(
      {
        steps: [
          {
            action: 'tool',
            request: {
              tool: 'read_file',
              arguments: { path: 'README.md' },
            },
          },
          { action: 'complete' },
        ],
      },
      {
        executeTool: () =>
          Promise.resolve({
            status: 'succeeded',
            text: oversized,
            truncated: false,
          }),
      },
    );
    const { runId } = await launchRun(manager);
    await waitFor(() => pageOf(manager, runId)?.status === 'failed');
    const events = readAllEvents(manager, runId);
    expect(events.at(-1)?.body).toEqual({
      type: 'run.failed',
      code: 'OUTPUT_LIMIT',
    });
    const requested = events.filter(
      (event) => event.body.type === 'tool.requested',
    );
    const results = events.filter((event) => event.body.type === 'tool.result');
    expect(requested).toHaveLength(1);
    expect(results).toHaveLength(1);
    expect(results[0]?.body).toMatchObject({
      type: 'tool.result',
      callId: 'call:1',
      result: { status: 'cancelled', code: 'CANCELLED' },
    });
    expect(
      events.some((event) => JSON.stringify(event).includes(oversized)),
    ).toBe(false);
    await manager.shutdown();
  });

  it('bounds cumulative succeeded tool output to OUTPUT_LIMIT with 1:1 pairs', async () => {
    const chunk = 'x'.repeat(RUN_LIMITS.textChunkBytes);
    const toolCount =
      Math.floor(RUN_LIMITS.outputBytes / RUN_LIMITS.textChunkBytes) + 1;
    const steps: ControlledScript['steps'] = Array.from(
      { length: toolCount },
      () => ({
        action: 'tool' as const,
        request: {
          tool: 'read_file' as const,
          arguments: { path: 'README.md' },
        },
      }),
    );
    steps.push({ action: 'complete' });
    const { manager } = await createManager(
      { steps },
      {
        executeTool: () =>
          Promise.resolve({
            status: 'succeeded',
            text: chunk,
            truncated: false,
          }),
        limits: {
          ...RUN_LIMITS,
          runMs: 5_000,
          stopGraceMs: 120,
          subscriberAckMs: 1_000,
          toolCalls: 100,
        },
      },
    );
    const { runId } = await launchRun(manager);
    await waitFor(() => pageOf(manager, runId)?.status === 'failed', 5_000);
    const events = readAllEvents(manager, runId);
    expect(events.at(-1)?.body).toEqual({
      type: 'run.failed',
      code: 'OUTPUT_LIMIT',
    });
    const requested = events.filter(
      (event) => event.body.type === 'tool.requested',
    );
    const results = events.filter((event) => event.body.type === 'tool.result');
    expect(requested).toHaveLength(toolCount);
    expect(results).toHaveLength(toolCount);
    expect(
      requested.map((event) =>
        event.body.type === 'tool.requested' ? event.body.callId : null,
      ),
    ).toEqual(
      results.map((event) =>
        event.body.type === 'tool.result' ? event.body.callId : null,
      ),
    );
    expect(
      results
        .slice(0, -1)
        .every(
          (event) =>
            event.body.type === 'tool.result' &&
            event.body.result.status === 'succeeded',
        ),
    ).toBe(true);
    expect(results.at(-1)?.body).toMatchObject({
      type: 'tool.result',
      result: { status: 'cancelled', code: 'CANCELLED' },
    });
    await manager.shutdown();
  });
});
