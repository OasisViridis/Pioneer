import { mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';

import { afterEach, describe, expect, it, vi } from 'vitest';

const fsAliases = vi.hoisted(() => new Map<string, string>());
vi.mock('node:fs/promises', async (importOriginal) => {
  const actual = await importOriginal<typeof import('node:fs/promises')>();
  return {
    ...actual,
    realpath: async (
      target: Parameters<typeof actual.realpath>[0],
      options?: Parameters<typeof actual.realpath>[1],
    ): Promise<string> => {
      const aliased = fsAliases.get(String(target));
      if (aliased !== undefined) return aliased;
      const base = actual.realpath as (
        path: Parameters<typeof actual.realpath>[0],
        options?: Parameters<typeof actual.realpath>[1],
      ) => Promise<string>;
      return base(target, options);
    },
  };
});

import type { BrowserWindow } from 'electron';

import type { RunEdit } from '../../apps/desktop/src/shared/contracts/agent-edit';
import { SESSION_IPC_CHANNELS } from '../../apps/desktop/src/shared/contracts/session-ipc';
import type {
  RunContext,
  RunSnapshot,
} from '../../apps/desktop/src/shared/contracts/run-context';
import type { RunIdentity } from '../../apps/desktop/src/shared/contracts/pioneer-run';
import type { SessionWorkspaceState } from '../../apps/desktop/src/shared/contracts/session-workspace';
import type { WriteReviewPrepare } from '../../apps/desktop/src/shared/contracts/write-execution';
import { RUN_LIMITS } from '../../apps/desktop/src/shared/contracts/pioneer-run';
import type { IpcInvokeEventLike } from '../../apps/desktop/src/main/ipc';
import { normalizeRootPath } from '../../apps/desktop/src/main/catalog/path-policy';
import { buildEgressManifest } from '../../apps/desktop/src/main/harness/egress-materials';
import {
  RunJournal,
  type RunJournalStore,
} from '../../apps/desktop/src/main/harness/run-journal';
import { RunManager } from '../../apps/desktop/src/main/harness/run-manager';
import { createControlledAdapterFactory } from '../../apps/desktop/src/main/harness/controlled-adapter';
import { executeReadOnlyTool } from '../../apps/desktop/src/main/harness/read-only-tools';
import { ResultReviewService } from '../../apps/desktop/src/main/result-review';
import {
  isAllowedRedirectUrl,
  secureMainWindow,
} from '../../apps/desktop/src/main/security';
import {
  registerSessionStateIpc,
  snapshotMatchesRunContext,
} from '../../apps/desktop/src/main/session-state-ipc';
import {
  prepareControlledReview,
  type WriteExecutionDependencies,
  type WriteExecutionExpectation,
} from '../../apps/desktop/src/main/write-execution';
import {
  initialSessionWorkspaceState,
  sessionWorkspaceReducer,
} from '../../apps/desktop/src/renderer/state/session-workspace-reducer';

const identity: RunIdentity = {
  sessionId: 'session:alpha',
  projectId: 'alpha',
  runId: 'run:alpha',
  revision: 1,
};
const owner = { webContentsId: 1, windowEpoch: 1 };
const temporaryDirectories: string[] = [];

async function makeTempRoot(prefix: string): Promise<string> {
  const root = await realpath(await mkdtemp(join(tmpdir(), prefix)));
  temporaryDirectories.push(root);
  return root;
}

afterEach(async () => {
  fsAliases.clear();
  vi.restoreAllMocks();
  await Promise.all(
    temporaryDirectories
      .splice(0)
      .map((directory) => rm(directory, { recursive: true, force: true })),
  );
});

function editOf(path: string, after = 'after'): RunEdit {
  return {
    path,
    before: 'before',
    after,
    state: 'applied',
    code: null,
  };
}

function snapshotOf(editPath: string, after = 'after'): RunSnapshot {
  return {
    identity,
    status: 'completed',
    tools: ['read_file', 'edit_file'],
    materials: [],
    calls: [],
    edit: editOf(editPath, after),
    recordedAt: '2026-12-24T00:00:00.000Z',
  };
}

function contextOf(snapshot: RunSnapshot): RunContext {
  return {
    identity: snapshot.identity,
    status: 'completed',
    materials: snapshot.materials,
    calls: snapshot.calls,
    ...(snapshot.edit === undefined ? {} : { edit: snapshot.edit }),
  };
}

function sessionStateWith(snapshot: RunSnapshot): SessionWorkspaceState {
  const project = {
    id: 'alpha',
    name: 'Alpha',
    absolutePath: 'C:/Projects/alpha',
    description: null,
    technologies: [],
    hasGitRepository: false,
    lastModifiedAt: '2026-10-03T00:00:00.000Z',
    coverSeed: 'alpha',
  };
  let state = sessionWorkspaceReducer(initialSessionWorkspaceState, {
    type: 'CREATE_SESSION',
    id: 'session:alpha',
    project,
  });
  state = sessionWorkspaceReducer(state, {
    type: 'BUMP_RUN_REVISION',
    id: 'session:alpha',
    revision: snapshot.identity.revision,
  });
  return sessionWorkspaceReducer(state, {
    type: 'RECORD_RUN_SNAPSHOT',
    id: 'session:alpha',
    snapshot,
  });
}

function sessionIpcHarness(options: {
  initial?: SessionWorkspaceState | null;
  liveRunContext?: (
    identity: RunIdentity,
  ) => RunContext | null | Promise<RunContext | null>;
}) {
  let stored: SessionWorkspaceState | null = options.initial ?? null;
  const handlers = new Map<
    string,
    (event: IpcInvokeEventLike, ...args: unknown[]) => Promise<unknown>
  >();
  const frame = { url: 'file:///C:/Pioneer/index.html' };
  const contents = { id: 42, mainFrame: frame, getURL: () => frame.url };
  const save = vi.fn((state: SessionWorkspaceState) => {
    stored = state;
    return Promise.resolve();
  });
  const load = vi.fn(() => Promise.resolve(stored));
  registerSessionStateIpc({
    ipcMain: {
      handle: (channel, handler) => {
        handlers.set(channel, handler);
      },
    },
    mainWindow: { webContents: contents },
    expectedRendererUrl: frame.url,
    store: { load, save },
    lifecycle: { connect: vi.fn(), finish: vi.fn() },
    ...(options.liveRunContext === undefined
      ? {}
      : { liveRunContext: options.liveRunContext }),
  });
  const event: IpcInvokeEventLike = { sender: contents, senderFrame: frame };
  const invoke = (channel: string, ...args: unknown[]) => {
    const handler = handlers.get(channel);
    if (handler === undefined) throw new Error(`missing handler ${channel}`);
    return handler(event, ...args);
  };
  return { invoke, save, load, stored: () => stored };
}

describe('P0 #1 result-review trust boundary', () => {
  it('strips a forged renderer lastRunView before save and refuses review/reveal', async () => {
    const root = await makeTempRoot('pioneer-s1-review-');
    await writeFile(join(root, 'README.md'), 'after', 'utf8');
    await writeFile(join(root, 'package.json'), '{"secret":true}', 'utf8');
    const forged = sessionStateWith(snapshotOf('package.json'));
    const harness = sessionIpcHarness({
      initial: null,
      liveRunContext: () => null,
    });
    await harness.invoke(SESSION_IPC_CHANNELS.save, forged);
    expect(harness.save).toHaveBeenCalledTimes(1);
    const saved = harness.stored();
    expect(saved?.sessions[0]?.lastRunView).toBeNull();

    const revealed: string[] = [];
    const review = new ResultReviewService({
      liveContext: () => null,
      loadSessionState: () => Promise.resolve(saved),
      resolveProject: () => Promise.resolve({ root }),
      reveal: (absolutePath) => revealed.push(absolutePath),
      now: () => new Date('2026-12-24T00:00:01.000Z'),
    });
    expect(await review.get(identity, owner)).toEqual({
      ok: false,
      code: 'RESULT_NOT_FOUND',
    });
    expect(await review.reveal(identity, owner)).toEqual({
      ok: false,
      code: 'RESULT_NOT_FOUND',
    });
    expect(revealed).toEqual([]);
  });

  it('keeps a snapshot that exactly matches main-owned live run context', async () => {
    const snapshot = snapshotOf('README.md');
    const context = contextOf(snapshot);
    expect(snapshotMatchesRunContext(snapshot, context)).toBe(true);
    const harness = sessionIpcHarness({
      initial: null,
      liveRunContext: () => context,
    });
    await harness.invoke(SESSION_IPC_CHANNELS.save, sessionStateWith(snapshot));
    expect(harness.stored()?.sessions[0]?.lastRunView).toEqual(snapshot);
  });

  it('strips a snapshot whose edit path differs from main live context', async () => {
    const legitimate = contextOf(snapshotOf('README.md'));
    const harness = sessionIpcHarness({
      initial: null,
      liveRunContext: () => legitimate,
    });
    await harness.invoke(
      SESSION_IPC_CHANNELS.save,
      sessionStateWith(snapshotOf('package.json')),
    );
    expect(harness.stored()?.sessions[0]?.lastRunView).toBeNull();
  });

  it('preserves an identical previously persisted snapshot across restart', async () => {
    const snapshot = snapshotOf('README.md');
    const persisted = sessionStateWith(snapshot);
    const updated = sessionWorkspaceReducer(persisted, {
      type: 'UPDATE_DRAFT',
      id: 'session:alpha',
      value: 'keep',
    });
    const harness = sessionIpcHarness({
      initial: persisted,
      liveRunContext: () => null,
    });
    await harness.invoke(SESSION_IPC_CHANNELS.save, updated);
    expect(harness.stored()?.sessions[0]?.lastRunView).toEqual(snapshot);
    expect(harness.stored()?.sessions[0]?.draft).toBe('keep');
  });

  it('requires main journal provenance for persisted review and reveal', async () => {
    const root = await makeTempRoot('pioneer-s1-provenance-');
    await writeFile(join(root, 'README.md'), 'after', 'utf8');
    await writeFile(join(root, 'package.json'), '{"secret":true}', 'utf8');
    const forgedState = sessionStateWith(snapshotOf('package.json'));
    const revealed: string[] = [];
    const denied = new ResultReviewService({
      liveContext: () => null,
      loadSessionState: () => Promise.resolve(forgedState),
      resolveProject: () => Promise.resolve({ root }),
      reveal: (absolutePath) => revealed.push(absolutePath),
      hasRunProvenance: () => false,
      now: () => new Date('2026-12-24T00:00:01.000Z'),
    });
    expect(await denied.get(identity, owner)).toEqual({
      ok: false,
      code: 'RESULT_NOT_FOUND',
    });
    expect(await denied.reveal(identity, owner)).toEqual({
      ok: false,
      code: 'RESULT_NOT_FOUND',
    });
    expect(revealed).toEqual([]);

    const legitimateState = sessionStateWith(snapshotOf('README.md'));
    const proven = new ResultReviewService({
      liveContext: () => null,
      loadSessionState: () => Promise.resolve(legitimateState),
      resolveProject: () => Promise.resolve({ root }),
      reveal: (absolutePath) => revealed.push(absolutePath),
      hasRunProvenance: (candidate) =>
        candidate.runId === identity.runId &&
        candidate.sessionId === identity.sessionId &&
        candidate.projectId === identity.projectId &&
        candidate.revision === identity.revision,
      now: () => new Date('2026-12-24T00:00:01.000Z'),
    });
    const reply = await proven.get(identity, owner);
    expect(reply.ok).toBe(true);
    expect(await proven.reveal(identity, owner)).toEqual({ ok: true });
    expect(revealed).toEqual([join(root, 'README.md')]);
  });
});

function registerFsAlias(root: string, aliasName: string, realName: string) {
  const target = join(root, realName);
  for (const base of new Set([root, normalizeRootPath(root)])) {
    fsAliases.set(join(base, aliasName), target);
    fsAliases.set(resolve(base, aliasName), target);
  }
}

describe('P0 #2 canonical leaf and 8.3 alias bypass', () => {
  it('rejects sensitive and alternate-name leaves in egress materials', async () => {
    const root = await makeTempRoot('pioneer-s1-egress-');
    await writeFile(join(root, 'credentials.json'), 'secret', 'utf8');
    await writeFile(join(root, 'CREDEN~1.JSO'), 'secret', 'utf8');
    await writeFile(join(root, '.env'), 'token', 'utf8');
    await writeFile(join(root, 'CREDENTIALS.JSON'), 'secret', 'utf8');
    registerFsAlias(root, 'CREDEN~1.JSO', 'credentials.json');

    for (const path of [
      'credentials.json',
      '.env',
      'CREDENTIALS.JSON',
      'CREDEN~1.JSO',
    ]) {
      await expect(buildEgressManifest(root, [path])).rejects.toMatchObject({
        code: 'MATERIAL_NOT_ALLOWED',
      });
    }
    for (const path of ['credentials.json ', 'credentials.json.']) {
      await expect(buildEgressManifest(root, [path])).rejects.toMatchObject({
        code: 'INVALID_REQUEST',
      });
    }
  });

  it('accepts a raw temp root under a short-name ancestor while rejecting alias leaves', async () => {
    const rawRoot = await mkdtemp(join(tmpdir(), 'pioneer-s1-egress-raw-'));
    temporaryDirectories.push(rawRoot);
    const canonicalRoot = await realpath(rawRoot);
    await writeFile(join(rawRoot, 'ok.txt'), 'approved', 'utf8');
    await writeFile(join(rawRoot, 'credentials.json'), 'secret', 'utf8');
    await writeFile(join(rawRoot, 'CREDEN~1.JSO'), 'secret', 'utf8');
    registerFsAlias(canonicalRoot, 'CREDEN~1.JSO', 'credentials.json');
    if (rawRoot !== canonicalRoot)
      registerFsAlias(rawRoot, 'CREDEN~1.JSO', 'credentials.json');

    const manifest = await buildEgressManifest(rawRoot, ['ok.txt']);
    expect(manifest).toHaveLength(1);
    expect(manifest[0]?.path).toBe('ok.txt');
    await expect(
      buildEgressManifest(rawRoot, ['CREDEN~1.JSO']),
    ).rejects.toMatchObject({ code: 'MATERIAL_NOT_ALLOWED' });
    await expect(
      buildEgressManifest(rawRoot, ['credentials.json']),
    ).rejects.toMatchObject({ code: 'MATERIAL_NOT_ALLOWED' });
  });

  it('reports missing project roots as INVALID_REQUEST', async () => {
    const root = await makeTempRoot('pioneer-s1-egress-missing-');
    await expect(
      buildEgressManifest(join(root, 'does-not-exist'), ['ok.txt']),
    ).rejects.toMatchObject({ code: 'INVALID_REQUEST' });
  });

  it('rejects alias or trailing-dot leaves in controlled write preparation', async () => {
    const root = await makeTempRoot('pioneer-s1-write-');
    await writeFile(join(root, 'credentials.json'), 'secret', 'utf8');
    await writeFile(join(root, 'CREDEN~1.JSO'), 'secret', 'utf8');
    registerFsAlias(root, 'CREDEN~1.JSO', 'credentials.json');
    const dependencies: WriteExecutionDependencies = {
      resolveProjectRoot: () => Promise.resolve(root),
      journalPath: join(dirname(root), 'write-journal.jsonl'),
    };
    const expectation: WriteExecutionExpectation = {
      webContentsId: 42,
      windowEpoch: 1,
    };
    const prepare = (targetPath: string): WriteReviewPrepare => ({
      action: 'prepare',
      sessionId: 'session:alpha',
      projectId: 'project:test',
      runId: 'run:alpha',
      revision: 1,
      targetPath,
      mode: 'workspace_write',
    });

    expect(
      await prepareControlledReview(
        dependencies,
        prepare('CREDEN~1.JSO'),
        expectation,
      ),
    ).toEqual({ ok: false, code: 'TARGET_LINK_NOT_ALLOWED' });
    expect(
      await prepareControlledReview(
        dependencies,
        prepare('credentials.json'),
        expectation,
      ),
    ).toEqual({ ok: false, code: 'TARGET_UNREADABLE' });
    expect(
      await prepareControlledReview(
        dependencies,
        prepare('credentials.json.'),
        expectation,
      ),
    ).toEqual({ ok: false, code: 'INVALID_REQUEST' });
  });
});

function memoryJournalStore(): RunJournalStore {
  let content: string | null = null;
  return {
    load: () => Promise.resolve(content),
    save: (value) => {
      content = value;
      return Promise.resolve();
    },
  };
}

async function createAuthorizeManager(
  options: { now?: () => number; grantMs?: number } = {},
): Promise<RunManager> {
  const { journal } = await RunJournal.open(memoryJournalStore());
  const projectRoot = await makeTempRoot('pioneer-s1-run-');
  return new RunManager({
    journal,
    adapterFactory: createControlledAdapterFactory({
      steps: [{ action: 'complete' }],
    }),
    adapterKind: 'controlled',
    adapterAvailable: true,
    modelName: null,
    resolveProject: () =>
      Promise.resolve({ root: projectRoot, projectName: 'fixture' }),
    windowBindings: { epochFor: (id) => (id === 7 ? 3 : null) },
    sender: { send: () => undefined },
    limits: {
      ...RUN_LIMITS,
      ...(options.grantMs === undefined ? {} : { grantMs: options.grantMs }),
    },
    ...(options.now === undefined ? {} : { now: options.now }),
  });
}

function authorizeInput(sessionId: string, revision = 1) {
  return {
    sessionId,
    projectId: 'project:test',
    revision,
    task: 'bounded authorize probe',
    materials: [],
    webContentsId: 7,
    windowEpoch: 3,
  };
}

describe('P2 #6 bounded pending grants and session revisions', () => {
  it('caps unspent grants and prunes expired entries before refusing', async () => {
    let now = 1_000;
    const manager = await createAuthorizeManager({
      now: () => now,
      grantMs: 10,
    });
    for (let index = 0; index < 64; index += 1) {
      const reply = await manager.authorize(
        authorizeInput(`session:pending${String(index)}`),
      );
      expect(reply.ok).toBe(true);
    }
    expect(await manager.authorize(authorizeInput('session:overflow'))).toEqual(
      { ok: false, code: 'CAPACITY_EXCEEDED' },
    );
    // Once the pending grants expire they are pruned and capacity returns.
    now += 100;
    const afterExpiry = await manager.authorize(
      authorizeInput('session:after-expiry'),
    );
    expect(afterExpiry.ok).toBe(true);
  });

  it('bounds the session revision watermark while keeping recent monotonicity', async () => {
    let now = 10_000;
    const manager = await createAuthorizeManager({
      now: () => now,
      grantMs: 1,
    });
    for (let index = 0; index < 1_032; index += 1) {
      const reply = await manager.authorize(
        authorizeInput(`session:flood${String(index)}`, 5),
      );
      expect(reply.ok).toBe(true);
      now += 10;
    }
    const map = (
      manager as unknown as {
        sessionLastRevision: Map<string, number>;
      }
    ).sessionLastRevision;
    expect(map.size).toBeLessThanOrEqual(1_024);
    expect(
      await manager.authorize(authorizeInput('session:flood1031', 4)),
    ).toEqual({ ok: false, code: 'STALE_REVISION' });
  });

  it('retains revision watermarks for sessions holding an unspent grant', async () => {
    let now = 20_000;
    const manager = await createAuthorizeManager({
      now: () => now,
      grantMs: 1,
    });
    const kept = await manager.authorize(authorizeInput('session:kept', 5));
    expect(kept.ok).toBe(true);
    if (!kept.ok) return;
    const grants = (
      manager as unknown as {
        grants: Map<string, { expiresAt: number }>;
      }
    ).grants;
    const pending = grants.get(kept.authorization.grantId);
    if (pending === undefined) throw new Error('missing pending grant');
    pending.expiresAt = now + 1_000_000;
    for (let index = 0; index < 1_030; index += 1) {
      now += 10;
      const reply = await manager.authorize(
        authorizeInput(`session:grantflood${String(index)}`, 5),
      );
      expect(reply.ok).toBe(true);
    }
    const revisions = (
      manager as unknown as {
        sessionLastRevision: Map<string, number>;
      }
    ).sessionLastRevision;
    expect(revisions.size).toBeLessThanOrEqual(1_024);
    expect(revisions.has('session:kept')).toBe(true);
    expect(await manager.authorize(authorizeInput('session:kept', 4))).toEqual({
      ok: false,
      code: 'STALE_REVISION',
    });
  });
});

describe('P2 #8 redirect and webview guards', () => {
  it('blocks foreign redirects and every webview attachment', () => {
    type Listener = (...args: unknown[]) => void;
    const listeners = new Map<string, Listener[]>();
    const onHeadersReceived = vi.fn();
    const webContents = {
      on: (event: string, listener: Listener) => {
        const list = listeners.get(event) ?? [];
        list.push(listener);
        listeners.set(event, list);
        return webContents;
      },
      setWindowOpenHandler: vi.fn(),
      session: { webRequest: { onHeadersReceived } },
    };
    const entryUrl = 'http://localhost:3017/main_window';
    secureMainWindow({ webContents } as unknown as BrowserWindow, entryUrl);

    const redirect = listeners.get('will-redirect')?.[0];
    expect(redirect).toBeDefined();
    for (const allowed of [
      entryUrl,
      `${entryUrl}/`,
      `${entryUrl}/#home`,
      `${entryUrl}/index.html`,
    ]) {
      const event = { preventDefault: vi.fn() };
      redirect?.(event, allowed);
      expect(event.preventDefault).not.toHaveBeenCalled();
    }
    for (const blocked of [
      'http://localhost:3017/other',
      'http://localhost:3017/main_window2',
      'https://evil.invalid/main_window/',
      `${entryUrl}?next=https://evil.invalid`,
      'not a url',
    ]) {
      const event = { preventDefault: vi.fn() };
      redirect?.(event, blocked);
      expect(event.preventDefault).toHaveBeenCalledTimes(1);
    }
    expect(
      isAllowedRedirectUrl(
        'file:///C:/Pioneer/index.html#session=1',
        'file:///C:/Pioneer/index.html',
      ),
    ).toBe(true);
    expect(
      isAllowedRedirectUrl(
        'file:///C:/Pioneer/other.html',
        'file:///C:/Pioneer/index.html',
      ),
    ).toBe(false);

    const webview = listeners.get('will-attach-webview')?.[0];
    expect(webview).toBeDefined();
    const blockedWebview = { preventDefault: vi.fn() };
    webview?.(blockedWebview, {}, { src: 'https://evil.invalid' });
    expect(blockedWebview.preventDefault).toHaveBeenCalledTimes(1);
  });
});

describe('P2 #10 bounded search traversal', () => {
  it('stops walking after the directory budget and reports truncation', async () => {
    const root = await makeTempRoot('pioneer-s1-search-');
    const tree = join(root, 'tree');
    await mkdir(tree, { recursive: true });
    const names = Array.from(
      { length: 270 },
      (_, index) => `d${String(index).padStart(4, '0')}`,
    );
    await Promise.all(
      names.map((name) => mkdir(join(tree, name), { recursive: true })),
    );
    const outcome = await executeReadOnlyTool(
      root,
      { tool: 'search_in_files', arguments: { path: 'tree', query: 'needle' } },
      new AbortController().signal,
    );
    expect(outcome.status).toBe('succeeded');
    if (outcome.status !== 'succeeded') return;
    expect(outcome.truncated).toBe(true);
  });

  it('cancels a search when the signal aborts during traversal', async () => {
    const root = await makeTempRoot('pioneer-s1-search-abort-');
    await mkdir(join(root, 'tree'), { recursive: true });
    const controller = new AbortController();
    controller.abort();
    const outcome = await executeReadOnlyTool(
      root,
      { tool: 'search_in_files', arguments: { path: 'tree', query: 'needle' } },
      controller.signal,
    );
    expect(outcome).toEqual({ status: 'cancelled', code: 'CANCELLED' });
  });
});
