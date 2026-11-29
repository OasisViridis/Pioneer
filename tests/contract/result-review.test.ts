import { createHash } from 'node:crypto';
import { mkdtemp, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import type { RunEdit } from '../../apps/desktop/src/shared/contracts/agent-edit';
import type { RunContext } from '../../apps/desktop/src/shared/contracts/run-context';
import type { RunSnapshot } from '../../apps/desktop/src/shared/contracts/run-context';
import type { RunIdentity } from '../../apps/desktop/src/shared/contracts/pioneer-run';
import {
  ResultReviewSchema,
  resultReviewVerdict,
  type ResultReview,
} from '../../apps/desktop/src/shared/contracts/result-review';
import type { SessionWorkspaceState } from '../../apps/desktop/src/shared/contracts/session-workspace';
import { ResultReviewService } from '../../apps/desktop/src/main/result-review';
import {
  recordedResultText,
  recordedVersionLabel,
} from '../../apps/desktop/src/renderer/state/result-review';

const identity: RunIdentity = {
  sessionId: 'session:alpha',
  projectId: 'project:alpha',
  runId: 'run:alpha',
  revision: 1,
};
const owner = { webContentsId: 1, windowEpoch: 1 };

const edit = (overrides: Partial<RunEdit> = {}): RunEdit => ({
  path: 'README.md',
  before: 'old content',
  after: 'new content',
  state: 'applied',
  code: null,
  ...overrides,
});

const snapshot = (source: RunEdit): RunSnapshot => ({
  identity,
  status: 'completed',
  tools: ['read_file', 'edit_file'],
  materials: [],
  calls: [],
  edit: source,
  recordedAt: '2026-11-28T10:00:00.000Z',
});

function reviewWith(
  recorded: Partial<ResultReview['recorded']>,
  current: ResultReview['current'],
): ResultReview {
  return {
    identity,
    path: 'README.md',
    recordedAt: null,
    observedAt: '2026-11-28T10:00:01.000Z',
    recorded: {
      state: 'applied',
      code: null,
      beforeBytes: 11,
      afterBytes: 11,
      beforeSha256: 'a'.repeat(64),
      afterSha256: 'b'.repeat(64),
      preserved: false,
      ...recorded,
    },
    current,
  };
}

const temporaryDirectories: string[] = [];

async function projectWith(content: string | Uint8Array): Promise<string> {
  const created = await mkdtemp(path.join(tmpdir(), 'pioneer-result-review-'));
  // Windows CI can expose the temp directory through an 8.3/junction path;
  // the write path resolver requires the root to be its own canonical path.
  const root = await realpath(created);
  temporaryDirectories.push(root);
  await writeFile(path.join(root, 'README.md'), content);
  return root;
}

afterEach(async () => {
  await Promise.all(
    temporaryDirectories
      .splice(0)
      .map((directory) => rm(directory, { recursive: true, force: true })),
  );
});

function service(input: {
  root: string;
  live?: RunContext | null;
  persisted?: SessionWorkspaceState | null;
  reveal?: (absolutePath: string) => void;
  projectAvailable?: boolean;
}): ResultReviewService {
  return new ResultReviewService({
    liveContext: () => input.live ?? null,
    loadSessionState: () => Promise.resolve(input.persisted ?? null),
    resolveProject: () =>
      Promise.resolve(
        input.projectAvailable === false ? null : { root: input.root },
      ),
    reveal: input.reveal,
    now: () => new Date('2026-11-28T10:00:01.000Z'),
  });
}

describe('result review verdict', () => {
  const current = {
    status: 'available' as const,
    bytes: 11,
    sha256: 'b'.repeat(64),
    text: 'new content',
  };

  it('only an applied result with the verified after hash is current', () => {
    expect(resultReviewVerdict(reviewWith({}, current))).toBe(
      'matches_applied',
    );
    expect(
      resultReviewVerdict(
        reviewWith({}, { ...current, sha256: 'c'.repeat(64) }),
      ),
    ).toBe('changed_after_run');
  });

  it('does not turn a verified record with a later failed attempt into a clean success', () => {
    expect(
      resultReviewVerdict(reviewWith({ code: 'TARGET_CHANGED' }, current)),
    ).toBe('applied_with_later_attempt');
    expect(
      resultReviewVerdict(
        reviewWith(
          { code: 'TARGET_CHANGED' },
          { ...current, sha256: 'c'.repeat(64) },
        ),
      ),
    ).toBe('changed_after_run');
    expect(
      recordedResultText({ state: 'applied', code: null, preserved: false }),
    ).toBe('已写入并核对');
    expect(
      recordedResultText({
        state: 'applied',
        code: 'TARGET_CHANGED',
        preserved: false,
      }),
    ).toContain('后续写入未应用或未确认');
    expect(
      recordedVersionLabel({
        state: 'unverified',
        code: null,
        preserved: false,
      }),
    ).toContain('未确认');
    expect(
      recordedVersionLabel({
        state: 'unverified',
        code: null,
        preserved: true,
      }),
    ).toBe('此前已核对版本');
    expect(
      recordedResultText({ state: 'pending', code: null, preserved: true }),
    ).toContain('最新写入待核对');
  });

  it('distinguishes unchanged and changed attempts that were not applied', () => {
    expect(
      resultReviewVerdict(
        reviewWith(
          { state: 'not_applied' },
          { ...current, sha256: 'a'.repeat(64), text: 'old content' },
        ),
      ),
    ).toBe('unchanged_not_applied');
    expect(
      resultReviewVerdict(
        reviewWith(
          { state: 'not_applied' },
          { ...current, sha256: 'c'.repeat(64), text: 'other' },
        ),
      ),
    ).toBe('changed_since_attempt');
  });

  it('never certifies an unverified write', () => {
    expect(
      resultReviewVerdict(reviewWith({ state: 'unverified' }, current)),
    ).toBe('matches_unverified');
    expect(
      resultReviewVerdict(
        reviewWith(
          { state: 'unverified' },
          { ...current, sha256: 'a'.repeat(64), text: 'old content' },
        ),
      ),
    ).toBe('unchanged_unverified');
    expect(
      resultReviewVerdict(
        reviewWith(
          { state: 'unverified' },
          { ...current, sha256: 'c'.repeat(64), text: 'other' },
        ),
      ),
    ).toBe('changed_unverified');
  });

  it('keeps missing, unsupported, oversized and unreadable distinct', () => {
    for (const status of [
      'missing',
      'unsupported',
      'too_large',
      'unreadable',
    ] as const) {
      expect(resultReviewVerdict(reviewWith({}, { status }))).toBe(status);
    }
    expect(resultReviewVerdict(reviewWith({ state: 'pending' }, current))).toBe(
      'pending',
    );
  });
});

describe('result review main lookup', () => {
  it('binds a live run edit to the current file and reports a match', async () => {
    const root = await projectWith('new content');
    const live: RunContext = {
      identity,
      status: 'completed',
      materials: [],
      calls: [],
      edit: edit(),
    };
    const reply = await service({ root, live }).get(identity, owner);
    expect(reply.ok).toBe(true);
    if (!reply.ok) return;
    expect(ResultReviewSchema.parse(reply.review)).toEqual(reply.review);
    expect(reply.review.current.status).toBe('available');
    expect(resultReviewVerdict(reply.review)).toBe('matches_applied');
    expect(reply.review.path).toBe('README.md');
  });

  it('reads the file again on every call so a later edit becomes stale', async () => {
    const root = await projectWith('new content');
    const live: RunContext = {
      identity,
      status: 'completed',
      materials: [],
      calls: [],
      edit: edit(),
    };
    const results = service({ root, live });
    const first = await results.get(identity, owner);
    expect(first.ok && resultReviewVerdict(first.review)).toBe(
      'matches_applied',
    );
    await writeFile(path.join(root, 'README.md'), 'changed afterwards');
    const second = await results.get(identity, owner);
    expect(second.ok).toBe(true);
    if (!second.ok) return;
    expect(resultReviewVerdict(second.review)).toBe('changed_after_run');
    expect(second.review.current.status).toBe('available');
  });

  it('uses the persisted terminal summary after a restart', async () => {
    const root = await projectWith('new content');
    const state = {
      sessions: [
        {
          id: identity.sessionId,
          project: { id: identity.projectId },
          lastRunView: snapshot(edit()),
        },
      ],
    } as unknown as SessionWorkspaceState;
    const reply = await service({ root, persisted: state }).get(
      identity,
      owner,
    );
    expect(reply.ok).toBe(true);
    if (!reply.ok) return;
    expect(reply.review.recordedAt).toBe('2026-11-28T10:00:00.000Z');
    expect(resultReviewVerdict(reply.review)).toBe('matches_applied');
  });

  it('refuses a summary that names another run', async () => {
    const root = await projectWith('new content');
    const state = {
      sessions: [
        {
          id: identity.sessionId,
          project: { id: identity.projectId },
          lastRunView: {
            ...snapshot(edit()),
            identity: { ...identity, runId: 'run:other' },
          },
        },
      ],
    } as unknown as SessionWorkspaceState;
    const reply = await service({ root, persisted: state }).get(
      identity,
      owner,
    );
    expect(reply).toEqual({ ok: false, code: 'RESULT_NOT_FOUND' });
  });

  it('marks a preserved verified version after a later pending attempt', async () => {
    const root = await projectWith('new content');
    const live: RunContext = {
      identity,
      status: 'running',
      materials: [],
      calls: [
        {
          callId: 'call:1',
          tool: 'edit_file',
          target: 'README.md',
          state: 'succeeded',
          code: null,
          at: '2026-11-28T10:00:00.000Z',
        },
      ],
      edit: edit({ state: 'pending' }),
    };
    const reply = await service({ root, live }).get(identity, owner);
    expect(reply.ok).toBe(true);
    if (!reply.ok) return;
    expect(reply.review.recorded.preserved).toBe(true);
    expect(reply.review.recorded.afterSha256).toBe(
      createHash('sha256').update('new content').digest('hex'),
    );
  });

  it('reports an empty result as empty instead of faking content', async () => {
    const root = await projectWith('');
    const live: RunContext = {
      identity,
      status: 'completed',
      materials: [],
      calls: [],
      edit: edit({ after: '' }),
    };
    const reply = await service({ root, live }).get(identity, owner);
    expect(reply.ok).toBe(true);
    if (!reply.ok) return;
    expect(reply.review.recorded.afterBytes).toBe(0);
    expect(reply.review.current).toEqual({
      status: 'available',
      bytes: 0,
      sha256: createHash('sha256').update('').digest('hex'),
      text: '',
    });
    expect(resultReviewVerdict(reply.review)).toBe('matches_applied');
  });

  it('reports missing, binary, oversized and unreadable targets honestly', async () => {
    const live: RunContext = {
      identity,
      status: 'completed',
      materials: [],
      calls: [],
      edit: edit(),
    };
    const missingRoot = await projectWith('new content');
    await rm(path.join(missingRoot, 'README.md'));
    const missing = await service({ root: missingRoot, live }).get(
      identity,
      owner,
    );
    expect(missing.ok && missing.review.current).toEqual({ status: 'missing' });

    const binaryRoot = await projectWith(Buffer.from([0x66, 0x6f, 0x00, 0xff]));
    const binary = await service({ root: binaryRoot, live }).get(
      identity,
      owner,
    );
    expect(binary.ok && binary.review.current.status).toBe('unreadable');

    const oversizedRoot = await projectWith('a'.repeat(70_000));
    const oversized = await service({ root: oversizedRoot, live }).get(
      identity,
      owner,
    );
    expect(oversized.ok && oversized.review.current).toEqual({
      status: 'too_large',
    });
  });

  it('rejects traversal paths from a recorded edit without reading outside the project', async () => {
    const root = await projectWith('new content');
    const live: RunContext = {
      identity,
      status: 'completed',
      materials: [],
      calls: [],
      edit: edit({ path: '../outside.txt' }),
    };
    const reply = await service({ root, live }).get(identity, owner);
    expect(reply).toEqual({ ok: false, code: 'RESULT_NOT_FOUND' });
  });

  it('does not invent a result when the project or record is unavailable', async () => {
    const root = await projectWith('new content');
    const noProject = await service({
      root,
      live: {
        identity,
        status: 'completed',
        materials: [],
        calls: [],
        edit: edit(),
      },
      projectAvailable: false,
    }).get(identity, owner);
    expect(noProject).toEqual({ ok: false, code: 'PROJECT_UNAVAILABLE' });

    const noRecord = await service({ root }).get(identity, owner);
    expect(noRecord).toEqual({ ok: false, code: 'RESULT_NOT_FOUND' });
  });

  it('reveals only an existing recorded target and never a fake path', async () => {
    const root = await projectWith('new content');
    const revealed: string[] = [];
    const live: RunContext = {
      identity,
      status: 'completed',
      materials: [],
      calls: [],
      edit: edit(),
    };
    const results = service({
      root,
      live,
      reveal: (absolutePath) => revealed.push(absolutePath),
    });
    expect(await results.reveal(identity, owner)).toEqual({ ok: true });
    expect(revealed).toEqual([path.join(root, 'README.md')]);

    await rm(path.join(root, 'README.md'));
    revealed.length = 0;
    expect(await results.reveal(identity, owner)).toEqual({
      ok: false,
      code: 'RESULT_NOT_FOUND',
    });
    expect(revealed).toEqual([]);
  });
});
