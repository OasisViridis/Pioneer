import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import type {
  AdapterOutcome,
  HarnessAdapterFactory,
} from '../../apps/desktop/src/main/harness/adapter-seam';
import {
  assertExperimentCaptureDeidentified,
  buildExperimentCaptureArtifact,
  exportExperimentCapture,
  redactExperimentString,
  redactExperimentValue,
  scanExperimentSensitiveValue,
  type ExperimentCaptureMetadata,
  type ExperimentCaptureScanFile,
} from '../../apps/desktop/src/main/harness/experiment-capture-export';
import {
  RunJournal,
  type RunJournalStore,
} from '../../apps/desktop/src/main/harness/run-journal';
import {
  RunManager,
  type RunSenderPort,
} from '../../apps/desktop/src/main/harness/run-manager';
import { RUN_LIMITS } from '../../apps/desktop/src/shared/contracts/pioneer-run';

const webContentsId = 11;
const windowEpoch = 2;
const binding = { webContentsId, windowEpoch };
const SOFTWARE_COMMIT = '13ccfe5f0c9f8cc376aec08eb21cd91162719237';

const TASKS_DOCUMENT = {
  schemaVersion: 1,
  protocolId: 'm5a-harness-context-comparison',
  protocolVersion: 1,
  datasetVersion: 1,
  corpus: {
    corpusId: 'pioneer-demos-m1-frozen',
    root: 'demos',
    files: [
      {
        path: 'demos/README.md',
        sha256: 'a'.repeat(64),
        bytes: 123,
      },
    ],
  },
  tasks: [{ taskId: 't01' }, { taskId: 't02' }, { taskId: 't03' }],
};

const EXPECTED_CORPUS_SHA = createHash('sha256')
  .update(
    JSON.stringify([
      { path: 'demos/README.md', sha256: 'a'.repeat(64), bytes: 123 },
    ]),
    'utf8',
  )
  .digest('hex');

function memoryStore(): RunJournalStore {
  let content: string | null = null;
  return {
    load: () => Promise.resolve(content),
    save: (value) => {
      content = value;
      return Promise.resolve();
    },
  };
}

const sender: RunSenderPort = {
  send: () => undefined,
};

function scriptedAdapterFactory(): HarnessAdapterFactory {
  return (context, emit) => {
    let resolveQuiescent = (): void => undefined;
    const quiescent = new Promise<void>((resolve) => {
      resolveQuiescent = resolve;
    });
    const run = async (): Promise<AdapterOutcome> => {
      if (context.task === 'fixture:tool') {
        const request = {
          tool: 'read_file' as const,
          arguments: { path: 'notes/notes.txt' },
        };
        emit({ type: 'tool.request', request });
        await context.tools.execute(request);
        emit({ type: 'text.delta', text: 'ANSWER: alpha' });
        return {
          status: 'success',
          usage: { inputTokens: 111, outputTokens: 22 },
        };
      }
      if (context.task === 'fixture:fail') {
        emit({
          type: 'text.delta',
          text: 'Failure at C:\\Users\\oasis\\leak.txt with sk-1234567890abcdef',
        });
        return { status: 'failure', code: 'MODEL_FAILED' };
      }
      emit({
        type: 'text.delta',
        text: [
          'win C:\\Users\\oasis\\private\\file.txt',
          'posix /home/oasis/.ssh/id_rsa',
          'home ~/.netrc',
          'key sk-abcdef12345678',
          'Bearer abcdef12345678',
          'api_key=supersecretvalue',
        ].join(' | '),
      });
      return {
        status: 'success',
        usage: { inputTokens: 1234, outputTokens: 567 },
      };
    };
    let startPromise: Promise<AdapterOutcome> | null = null;
    return {
      start: () => {
        startPromise = run().finally(() => {
          resolveQuiescent();
        });
        return startPromise;
      },
      requestStop: () => undefined,
      quiescent,
      dispose: async () => {
        await startPromise?.catch(() => undefined);
      },
    };
  };
}

async function waitFor(probe: () => boolean, timeoutMs = 3_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (!probe()) {
    if (Date.now() > deadline) throw new Error('waitFor timed out');
    await new Promise((resolve) => {
      setTimeout(resolve, 10);
    });
  }
}

async function setupManager() {
  const journalStore = memoryStore();
  const { journal } = await RunJournal.open(journalStore);
  const projectRoot = await realpath(
    await mkdtemp(join(tmpdir(), 'pioneer-capture-')),
  );
  await mkdir(join(projectRoot, 'notes'), { recursive: true });
  await writeFile(
    join(projectRoot, 'notes', 'notes.txt'),
    [
      'C:\\Users\\oasis\\project\\secret.txt',
      'POSIX /home/oasis/.ssh/id_rsa',
      'key sk-1234567890abcdef',
      'Bearer abcdef12345678',
      '-----BEGIN PRIVATE KEY-----',
      'MIIBVQ==',
      '-----END PRIVATE KEY-----',
    ].join('\n'),
    'utf8',
  );
  const manager = new RunManager({
    journal,
    adapterFactory: scriptedAdapterFactory(),
    adapterKind: 'controlled',
    adapterAvailable: true,
    modelName: null,
    resolveProject: () =>
      Promise.resolve({ root: projectRoot, projectName: 'fixture' }),
    windowBindings: {
      epochFor: (id) => (id === webContentsId ? windowEpoch : null),
    },
    sender,
    limits: { ...RUN_LIMITS, runMs: 5_000, stopGraceMs: 500 },
  });
  return { manager, journal, projectRoot };
}

async function launchRun(
  manager: RunManager,
  options: {
    sessionId: string;
    requestId: string;
    task: string;
    materials?: string[];
  },
): Promise<string> {
  const authorization = await manager.authorize({
    sessionId: options.sessionId,
    projectId: 'project:test',
    revision: 1,
    task: options.task,
    materials: options.materials ?? [],
    ...binding,
  });
  if (!authorization.ok) {
    throw new Error(`authorize failed: ${authorization.code}`);
  }
  const started = await manager.start(
    {
      sessionId: options.sessionId,
      projectId: 'project:test',
      expectedRevision: 1,
      requestId: options.requestId,
      grantId: authorization.authorization.grantId,
    },
    binding,
  );
  if (!started.ok) throw new Error(`start failed: ${started.code}`);
  return started.runId;
}

function parseNdjson(text: string): unknown[] {
  return text
    .split('\n')
    .filter((line) => line.trim().length > 0)
    .map((line) => JSON.parse(line) as unknown);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

describe('experiment capture export from real RunManager and RunJournal', () => {
  it('exports runs with raw usage, timestamps, statuses and tool events preserved and sensitive values redacted', async () => {
    const { manager, journal, projectRoot } = await setupManager();
    try {
      const toolRunId = await launchRun(manager, {
        sessionId: 'session:tool',
        requestId: 'request:tool',
        task: 'fixture:tool',
        materials: ['notes/notes.txt'],
      });
      await waitFor(
        () =>
          manager.getRunEventsSnapshot(toolRunId)?.at(-1)?.body.type ===
            'run.completed' &&
          journal
            .listRecords()
            .some(
              (record) =>
                record.kind === 'terminal' && record.runId === toolRunId,
            ),
      );
      const usageRunId = await launchRun(manager, {
        sessionId: 'session:usage',
        requestId: 'request:usage',
        task: 'fixture:usage',
      });
      await waitFor(
        () =>
          manager.getRunEventsSnapshot(usageRunId)?.at(-1)?.body.type ===
            'run.completed' &&
          journal
            .listRecords()
            .some(
              (record) =>
                record.kind === 'terminal' && record.runId === usageRunId,
            ),
      );
      const failRunId = await launchRun(manager, {
        sessionId: 'session:fail',
        requestId: 'request:fail',
        task: 'fixture:fail',
      });
      await waitFor(
        () =>
          manager.getRunEventsSnapshot(failRunId)?.at(-1)?.body.type ===
            'run.failed' &&
          journal
            .listRecords()
            .some(
              (record) =>
                record.kind === 'terminal' && record.runId === failRunId,
            ),
      );

      const metadata: ExperimentCaptureMetadata = {
        protocolVersion: 1,
        datasetVersion: 1,
        evidenceKind: 'controlled',
        variantId: 'pioneer-readonly-tools',
        harnessVersion: 'v1',
        repetition: 1,
        orderIndex: 2,
        environment: {
          softwareCommit: SOFTWARE_COMMIT,
          dirty: false,
          platform: 'win32-x64',
          nodeVersion: '24.17.0',
          electronVersion: '44.2.0',
          provider: 'controlled',
          modelId: 'controlled-adapter',
          endpointOrigin: 'https://none.invalid',
        },
        attempts: [
          {
            attemptId: 'a-9001',
            taskId: 't01',
            variantId: 'pioneer-readonly-tools',
            repetition: 1,
            orderIndex: 2,
            runId: toolRunId,
            status: 'registered',
          },
          {
            attemptId: 'a-9002',
            taskId: 't02',
            variantId: 'pioneer-readonly-tools',
            repetition: 2,
            orderIndex: 3,
            runId: usageRunId,
            status: 'registered',
          },
          {
            attemptId: 'a-9003',
            taskId: 't03',
            variantId: 'pioneer-readonly-tools',
            repetition: 3,
            orderIndex: 4,
            runId: failRunId,
            status: 'registered',
          },
        ],
        notRun: [],
      };

      const originalJournal = journal
        .listRecords()
        .filter((record) =>
          [toolRunId, usageRunId, failRunId].includes(record.runId),
        );
      const originalEvents = [
        ...(manager.getRunEventsSnapshot(toolRunId) ?? []),
        ...(manager.getRunEventsSnapshot(usageRunId) ?? []),
        ...(manager.getRunEventsSnapshot(failRunId) ?? []),
      ].sort((left, right) => {
        if (left.runId < right.runId) return -1;
        if (left.runId > right.runId) return 1;
        return left.seq - right.seq;
      });
      const artifact = exportExperimentCapture({
        journal,
        manager,
        tasksDocument: TASKS_DOCUMENT,
        metadata,
        sensitiveRoots: [projectRoot],
      });

      expect(artifact.capture.environment.corpusId).toBe(
        'pioneer-demos-m1-frozen',
      );
      expect(artifact.capture.environment.corpusManifestSha256).toBe(
        EXPECTED_CORPUS_SHA,
      );
      expect(artifact.capture.attempts).toHaveLength(3);
      expect(manager.getRunEventsSnapshot('run:missing')).toBeNull();

      const parsedCapture = JSON.parse(
        artifact.files['capture.json'],
      ) as ExperimentCaptureMetadata;
      expect(parsedCapture.variantId).toBe('pioneer-readonly-tools');
      const parsedJournal = parseNdjson(artifact.files['journal.ndjson']);
      expect(parsedJournal).toEqual(originalJournal);
      const parsedEvents = parseNdjson(artifact.files['events.ndjson']);
      expect(parsedEvents).toHaveLength(originalEvents.length);

      for (const [index, original] of originalEvents.entries()) {
        const parsed = parsedEvents[index];
        if (!isRecord(parsed)) throw new Error('expected event record');
        const body = parsed.body;
        if (!isRecord(body)) throw new Error('expected event body');
        expect(parsed.runId).toBe(original.runId);
        expect(parsed.sessionId).toBe(original.sessionId);
        expect(parsed.projectId).toBe(original.projectId);
        expect(parsed.revision).toBe(original.revision);
        expect(parsed.seq).toBe(original.seq);
        expect(parsed.at).toBe(original.at);
        expect(parsed.source).toBe(original.source);
        expect(parsed.adapter).toBe(original.adapter);
        expect(body.type).toBe(original.body.type);
      }

      const toolEvents = parsedEvents.filter(
        (event): event is Record<string, unknown> =>
          isRecord(event) && event.runId === toolRunId,
      );
      const toolResult = toolEvents.find(
        (event) => isRecord(event.body) && event.body.type === 'tool.result',
      );
      if (
        !isRecord(toolResult) ||
        !isRecord(toolResult.body) ||
        !isRecord(toolResult.body.result)
      ) {
        throw new Error('missing tool.result');
      }
      const toolText = toolResult.body.result.text;
      expect(typeof toolText).toBe('string');
      if (typeof toolText === 'string') {
        expect(toolText).toContain('[REDACTED:windows-absolute-path]');
        expect(toolText).toContain('[REDACTED:posix-absolute-path]');
        expect(toolText).toContain('[REDACTED:credential-sk]');
        expect(toolText).toContain('[REDACTED:credential-bearer]');
        expect(toolText).toContain('[REDACTED:credential-pem]');
        for (const secret of [
          'C:\\Users\\oasis',
          '/home/oasis',
          'sk-1234567890abcdef',
          'abcdef12345678',
          'MIIBVQ',
        ]) {
          expect(toolText).not.toContain(secret);
        }
      }
      expect(toolResult.body.result.status).toBe('succeeded');

      const usageEvents = parsedEvents.filter(
        (event): event is Record<string, unknown> =>
          isRecord(event) && event.runId === usageRunId,
      );
      const usageCompleted = usageEvents.find(
        (event) => isRecord(event.body) && event.body.type === 'run.completed',
      );
      if (!isRecord(usageCompleted) || !isRecord(usageCompleted.body)) {
        throw new Error('missing usage run.completed');
      }
      expect(usageCompleted.body.usage).toEqual({
        inputTokens: 1234,
        outputTokens: 567,
      });
      const usageDelta = usageEvents.find(
        (event) => isRecord(event.body) && event.body.type === 'text.delta',
      );
      if (
        !isRecord(usageDelta) ||
        !isRecord(usageDelta.body) ||
        typeof usageDelta.body.text !== 'string'
      ) {
        throw new Error('missing usage text.delta');
      }
      const usageText = usageDelta.body.text;
      expect(usageText).not.toContain(projectRoot);
      expect(usageText).toContain('[REDACTED:path]');
      expect(usageText).toContain('[REDACTED:windows-absolute-path]');
      expect(usageText).toContain('[REDACTED:posix-absolute-path]');
      expect(usageText).toContain('[REDACTED:credential-sk]');
      expect(usageText).toContain('[REDACTED:credential-bearer]');
      expect(usageText).toContain('[REDACTED:credential-assignment]');
      for (const secret of [
        'C:\\Users\\oasis',
        '/home/oasis',
        '~/.netrc',
        'sk-abcdef12345678',
        'Bearer abcdef12345678',
        'supersecretvalue',
      ]) {
        expect(usageText).not.toContain(secret);
      }

      const failRunEvents = manager.getRunEventsSnapshot(failRunId) ?? [];
      const originalFailTerminal = journal
        .listRecords()
        .find(
          (record) => record.kind === 'terminal' && record.runId === failRunId,
        );
      const parsedFailTerminal = parsedJournal.find(
        (record) =>
          isRecord(record) &&
          record.runId === failRunId &&
          record.kind === 'terminal',
      );
      expect(parsedFailTerminal).toEqual(originalFailTerminal);
      expect(
        failRunEvents.some(
          (event) =>
            event.body.type === 'run.failed' &&
            event.body.code === 'MODEL_FAILED',
        ),
      ).toBe(true);
      expect(
        parsedEvents.some(
          (event) =>
            isRecord(event) &&
            event.runId === failRunId &&
            isRecord(event.body) &&
            event.body.type === 'run.failed' &&
            event.body.code === 'MODEL_FAILED',
        ),
      ).toBe(true);

      const scanFiles: ExperimentCaptureScanFile[] = [
        {
          file: 'capture.json',
          text: artifact.files['capture.json'],
          format: 'json',
        },
        {
          file: 'journal.ndjson',
          text: artifact.files['journal.ndjson'],
          format: 'ndjson',
        },
        {
          file: 'events.ndjson',
          text: artifact.files['events.ndjson'],
          format: 'ndjson',
        },
      ];
      expect(() => {
        assertExperimentCaptureDeidentified(scanFiles);
      }).not.toThrow();
      for (const file of scanFiles) {
        for (const secret of [
          'C:\\\\Users\\\\oasis',
          '/home/oasis',
          'sk-1234567890abcdef',
          'sk-abcdef12345678',
          'abcdef12345678',
          'supersecretvalue',
          projectRoot,
        ]) {
          expect(file.text).not.toContain(secret);
        }
      }
    } finally {
      await manager.shutdown();
      await rm(projectRoot, { recursive: true, force: true });
    }
  });

  it('redacts paths, home directories and credentials deterministically without mutating input', () => {
    const source = [
      'C:\\Users\\oasis\\project\\file.txt',
      'D:\\Archive\\other.txt',
      '/home/oasis/.ssh/id_rsa',
      '~/private/notes.txt',
      '\\\\fileserver\\share\\a.txt',
      'Bearer abcdef12345678',
      'sk-1234567890abcdef',
      'api_key=supersecretvalue',
      'ghp_123456789012345678901234',
      '-----BEGIN PRIVATE KEY-----',
      'MIIBVQ==',
      '-----END PRIVATE KEY-----',
    ].join(' | ');
    const redacted = redactExperimentString(source, {
      sensitiveRoots: ['C:\\Users\\oasis\\project'],
    });
    expect(
      redactExperimentString(source, {
        sensitiveRoots: ['C:\\Users\\oasis\\project'],
      }),
    ).toBe(redacted);
    expect(redacted).toContain('[REDACTED:path]');
    expect(redacted).toContain('[REDACTED:windows-absolute-path]');
    expect(redacted).toContain('[REDACTED:posix-absolute-path]');
    expect(redacted).toContain('[REDACTED:unc-path]');
    expect(redacted).toContain('[REDACTED:credential-bearer]');
    expect(redacted).toContain('[REDACTED:credential-sk]');
    expect(redacted).toContain('[REDACTED:credential-assignment]');
    expect(redacted).toContain('[REDACTED:credential-token]');
    expect(redacted).toContain('[REDACTED:credential-pem]');
    expect(scanExperimentSensitiveValue(redacted)).toBeNull();

    for (const raw of [
      'C:\\Users\\oasis\\file.txt',
      '/home/oasis/.ssh/id_rsa',
      'Bearer abcdef12345678',
      'sk-1234567890abcdef',
      '-----BEGIN PRIVATE KEY-----',
      'ghp_123456789012345678901234',
    ]) {
      expect(scanExperimentSensitiveValue(raw)).not.toBeNull();
    }
    expect(scanExperimentSensitiveValue('ANSWER: alpha')).toBeNull();

    const original = {
      nested: {
        text: 'secret sk-1234567890abcdef at C:\\Users\\oasis\\file.txt',
      },
      list: ['Bearer abcdef12345678', 42],
    };
    const snapshot = structuredClone(original);
    const cloned = redactExperimentValue(original);
    expect(original).toEqual(snapshot);
    expect(cloned).not.toEqual(snapshot);
    expect(JSON.stringify(cloned)).not.toContain('sk-1234567890abcdef');
    expect(JSON.stringify(cloned)).not.toContain('C:\\Users\\oasis');
    expect(cloned.list[1]).toBe(42);
  });

  it('de-identification scan is fail-closed and export rejects invalid metadata or missing runs', () => {
    const leakyFiles: ExperimentCaptureScanFile[] = [
      {
        file: 'capture.json',
        text: JSON.stringify({
          environment: { corpusId: 'C:\\Users\\oasis\\secret' },
        }),
        format: 'json',
      },
    ];
    expect(() => {
      assertExperimentCaptureDeidentified(leakyFiles);
    }).toThrow(/windows-absolute-path/);
    expect(() => {
      assertExperimentCaptureDeidentified([
        {
          file: 'events.ndjson',
          text: `${JSON.stringify({
            body: { type: 'text.delta', text: 'token sk-1234567890abcdef' },
          })}\n`,
          format: 'ndjson',
        },
      ]);
    }).toThrow(/credential-sk/);
    expect(() => {
      assertExperimentCaptureDeidentified([
        {
          file: 'events.ndjson',
          text: `${JSON.stringify({
            body: { type: 'text.delta', text: 'clean answer' },
          })}\n`,
          format: 'ndjson',
        },
      ]);
    }).not.toThrow();

    expect(() =>
      buildExperimentCaptureArtifact({
        journalRecords: [],
        events: [],
        tasksDocument: TASKS_DOCUMENT,
        metadata: {
          evidenceKind: 'controlled',
          variantId: 'pioneer-readonly-tools',
          harnessVersion: 'v1',
          repetition: 1,
          orderIndex: 2,
          environment: {
            softwareCommit: SOFTWARE_COMMIT,
            dirty: false,
            platform: 'win32-x64',
            nodeVersion: '24.17.0',
            electronVersion: '44.2.0',
            provider: 'controlled',
            modelId: 'controlled-adapter',
            endpointOrigin: 'https://none.invalid',
          },
          attempts: [
            {
              attemptId: 'a-9004',
              taskId: 't01',
              variantId: 'pioneer-readonly-tools',
              repetition: 1,
              orderIndex: 2,
              runId: 'run:missing',
              status: 'registered',
            },
          ],
        },
      }),
    ).toThrow(/no journal accept record/);

    expect(() =>
      buildExperimentCaptureArtifact({
        journalRecords: [],
        events: [],
        tasksDocument: TASKS_DOCUMENT,
        metadata: {
          evidenceKind: 'controlled',
          variantId: 'pioneer-readonly-tools',
          harnessVersion: 'v1',
          repetition: 1,
          orderIndex: 2,
          environment: {
            softwareCommit: SOFTWARE_COMMIT,
            dirty: false,
            platform: 'win32-x64',
            nodeVersion: '24.17.0',
            electronVersion: '44.2.0',
            provider: 'controlled',
            modelId: 'controlled-adapter',
            endpointOrigin: 'https://none.invalid',
            corpusId: 'wrong-corpus',
          },
          attempts: [
            {
              attemptId: 'a-9005',
              taskId: 't01',
              variantId: 'pioneer-readonly-tools',
              repetition: 1,
              orderIndex: 2,
              runId: 'run:missing',
              status: 'registered',
            },
          ],
        },
      }),
    ).toThrow(/corpusId/);

    expect(() =>
      exportExperimentCapture({
        journal: { listRecords: () => [] },
        manager: { getRunEventsSnapshot: () => null },
        tasksDocument: TASKS_DOCUMENT,
        metadata: {
          evidenceKind: 'controlled',
          variantId: 'pioneer-readonly-tools',
          harnessVersion: 'v1',
          repetition: 1,
          orderIndex: 2,
          environment: {
            softwareCommit: SOFTWARE_COMMIT,
            dirty: false,
            platform: 'win32-x64',
            nodeVersion: '24.17.0',
            electronVersion: '44.2.0',
            provider: 'controlled',
            modelId: 'controlled-adapter',
            endpointOrigin: 'https://none.invalid',
          },
          attempts: [
            {
              attemptId: 'a-9006',
              taskId: 't01',
              variantId: 'pioneer-readonly-tools',
              repetition: 1,
              orderIndex: 2,
              runId: 'run:missing',
              status: 'registered',
            },
          ],
        },
      }),
    ).toThrow(/events are unavailable/);
  });
});

describe('experiment capture de-identification gaps (Issue #160)', () => {
  it('redacts and scans token-only URL userinfo while preserving normal URLs and emails', () => {
    const tokenOnly = 'https://tokenonly@example.com/path?q=1';
    const redacted = redactExperimentString(tokenOnly);
    expect(redacted).toBe(
      'https://[REDACTED:credential-url-userinfo]@example.com/path?q=1',
    );
    expect(scanExperimentSensitiveValue(tokenOnly)).toBe(
      'credential-url-userinfo',
    );
    expect(scanExperimentSensitiveValue(redacted)).toBeNull();
    expect(redactExperimentString(redacted)).toBe(redacted);

    const withPassword = redactExperimentString(
      'https://user:secret@example.com/path',
    );
    expect(withPassword).not.toContain('secret');
    expect(scanExperimentSensitiveValue(withPassword)).toBeNull();

    const benign = [
      'https://example.com/docs/getting-started',
      'http://localhost:3000/main_window?email=a@b',
      'http://localhost:3000?email=a@b',
      'https://example.com#x@y',
      'user@example.com',
      'mailto:user@example.com',
      'ANSWER: alpha',
    ].join(' | ');
    expect(redactExperimentString(benign)).toBe(benign);
    for (const value of benign.split(' | ')) {
      expect(scanExperimentSensitiveValue(value)).toBeNull();
    }

    expect(() => {
      assertExperimentCaptureDeidentified([
        {
          file: 'events.ndjson',
          text: `${JSON.stringify({
            body: { type: 'text.delta', text: tokenOnly },
          })}\n`,
          format: 'ndjson',
        },
      ]);
    }).toThrow(/credential-url-userinfo/);
  });

  it('redacts and scans extended-length UNC and device paths', () => {
    const extendedUnc = String.raw`\\?\UNC\fileserver\share\secret.txt`;
    const extendedDrive = String.raw`\\?\C:\Users\oasis\secret.txt`;
    const devicePipe = String.raw`\\.\pipe\pioneer-secret`;

    const redactedUnc = redactExperimentString(extendedUnc);
    expect(redactedUnc).toContain('[REDACTED:unc-path]');
    expect(redactedUnc).not.toContain('fileserver');
    expect(redactedUnc).not.toContain('secret');
    expect(scanExperimentSensitiveValue(redactedUnc)).toBeNull();

    const redactedDrive = redactExperimentString(extendedDrive);
    expect(redactedDrive).toContain('[REDACTED:windows-absolute-path]');
    expect(redactedDrive).not.toContain('oasis');
    expect(scanExperimentSensitiveValue(redactedDrive)).toBeNull();

    const redactedPipe = redactExperimentString(devicePipe);
    expect(redactedPipe).toContain('[REDACTED:windows-extended-path]');
    expect(redactedPipe).not.toContain('pioneer-secret');
    expect(scanExperimentSensitiveValue(redactedPipe)).toBeNull();

    expect(scanExperimentSensitiveValue(extendedUnc)).not.toBeNull();
    expect(scanExperimentSensitiveValue(extendedDrive)).not.toBeNull();
    expect(scanExperimentSensitiveValue(devicePipe)).not.toBeNull();

    expect(() => {
      assertExperimentCaptureDeidentified([
        {
          file: 'events.ndjson',
          text: `${JSON.stringify({
            body: { type: 'text.delta', text: extendedUnc },
          })}\n`,
          format: 'ndjson',
        },
      ]);
    }).toThrow(/unc-path/);
  });

  it('scans and redacts 80 KiB repeated scheme-like characters in linear time (#170)', () => {
    const repeatedDots = 'a.'.repeat(40_960);
    const trailingNoAt = `${repeatedDots}://host/path`;
    const trailingSecret = `${repeatedDots}https://tokensecret@example.com/path`;

    const startedAt = performance.now();
    expect(scanExperimentSensitiveValue(repeatedDots)).toBeNull();
    expect(redactExperimentString(repeatedDots)).toBe(repeatedDots);
    expect(scanExperimentSensitiveValue(trailingNoAt)).toBeNull();
    expect(redactExperimentString(trailingNoAt)).toBe(trailingNoAt);
    expect(scanExperimentSensitiveValue(trailingSecret)).toBe(
      'credential-url-userinfo',
    );
    const redactedSecret = redactExperimentString(trailingSecret);
    expect(redactedSecret).toBe(
      `${repeatedDots}https://[REDACTED:credential-url-userinfo]@example.com/path`,
    );
    expect(scanExperimentSensitiveValue(redactedSecret)).toBeNull();
    const elapsedMs = performance.now() - startedAt;
    expect(elapsedMs).toBeLessThan(500);

    // Unicode whitespace matches JS \s semantics for URL authority boundaries.
    const nbspFollowedBySecret = 'http://user\u00a0https://secret@host/path';
    const fullwidthFollowedBySecret =
      'http://user\u3000https://secret@host/path';
    const nbspBeforeAt = 'http://\u00a0user@host/path';
    expect(scanExperimentSensitiveValue(nbspFollowedBySecret)).toBe(
      'credential-url-userinfo',
    );
    expect(redactExperimentString(nbspFollowedBySecret)).toBe(
      'http://user\u00a0https://[REDACTED:credential-url-userinfo]@host/path',
    );
    expect(scanExperimentSensitiveValue(fullwidthFollowedBySecret)).toBe(
      'credential-url-userinfo',
    );
    expect(redactExperimentString(fullwidthFollowedBySecret)).toBe(
      'http://user\u3000https://[REDACTED:credential-url-userinfo]@host/path',
    );
    expect(scanExperimentSensitiveValue(nbspBeforeAt)).toBeNull();
    expect(redactExperimentString(nbspBeforeAt)).toBe(nbspBeforeAt);
  });

  it('redacts and scans x-api-key, x_api_key, Authorization Token schemes, and raw stack traces (#171)', () => {
    const headerSecret =
      'x-api-key: rawsecret999 | x_api_key=underscoresecret888 | Authorization: Token schemesecret777';
    const redactedHeaders = redactExperimentString(headerSecret);
    expect(redactedHeaders).not.toContain('rawsecret999');
    expect(redactedHeaders).not.toContain('underscoresecret888');
    expect(redactedHeaders).not.toContain('schemesecret777');
    expect(scanExperimentSensitiveValue(headerSecret)).not.toBeNull();
    expect(scanExperimentSensitiveValue(redactedHeaders)).toBeNull();

    const stackText =
      'Error: model failed\n    at callProvider (pi-adapter.ts:241:11)\n    at async Object.start (run-host.ts:99:5)';
    const redactedStack = redactExperimentString(stackText);
    expect(redactedStack).toContain('[REDACTED:stack-trace]');
    expect(redactedStack).not.toContain('pi-adapter.ts:241:11');
    expect(redactedStack).not.toContain('run-host.ts:99:5');
    expect(scanExperimentSensitiveValue(stackText)).toBe('stack-trace');
    expect(scanExperimentSensitiveValue(redactedStack)).toBeNull();

    expect(() => {
      assertExperimentCaptureDeidentified([
        {
          file: 'events.ndjson',
          text: `${JSON.stringify({
            body: { type: 'text.delta', text: stackText },
          })}\n`,
          format: 'ndjson',
        },
      ]);
    }).toThrow(/stack-trace/);

    // Query params, prefixed env assignments, and 6-char Bearer/Basic/sk tokens
    const extendedSecrets = [
      'https://api.example.com/v1?key=abcd1234secret&model=deepseek',
      'OPENAI_API_KEY=abcd1234secret',
      'DEEPSEEK_API_KEY: efgh5678secret',
      'MY_ACCESS_TOKEN=ijkl9012secret',
      'Authorization: Bearer abcdef',
      'Basic YWJjZGVm',
      'sk-abcdef',
    ].join(' | ');
    const redactedExtended = redactExperimentString(extendedSecrets);
    expect(redactedExtended).toContain('model=deepseek');
    for (const secret of [
      'abcd1234secret',
      'efgh5678secret',
      'ijkl9012secret',
      'abcdef',
      'YWJjZGVm',
    ]) {
      expect(redactedExtended).not.toContain(secret);
    }
    expect(scanExperimentSensitiveValue(redactedExtended)).toBeNull();
    expect(
      scanExperimentSensitiveValue('https://api.example.com/v1?key=abcd1234'),
    ).toBe('credential-query');
    expect(scanExperimentSensitiveValue('OPENAI_API_KEY=abcd1234secret')).toBe(
      'credential-assignment',
    );
    expect(scanExperimentSensitiveValue('Authorization: Bearer abcdef')).toBe(
      'credential-bearer',
    );
    expect(scanExperimentSensitiveValue('sk-abcdef')).toBe('credential-sk');
    expect(
      scanExperimentSensitiveValue('inputTokens: 120, outputTokens: null'),
    ).toBeNull();

    // Linear-time stack redaction on 80 KiB adversarial input
    const adversarial = `\n    at foo ${'('.repeat(80_000)}`;
    const startedAt = performance.now();
    expect(scanExperimentSensitiveValue(adversarial)).toBeNull();
    expect(redactExperimentString(adversarial)).toBe(adversarial);
    expect(performance.now() - startedAt).toBeLessThan(200);
  });
});
