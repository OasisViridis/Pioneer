import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';

import {
  exportCapture,
  redactSensitiveString,
  scanAdditionalSensitiveValue,
  writeCaptureDirectory,
} from '../../tools/experiments/lib/export-capture.mjs';
import { scanSensitiveValue } from '../../tools/experiments/lib/record.mjs';
import {
  REPOSITORY_ROOT,
  SOFTWARE_COMMIT,
  at,
  cleanup,
  createRepositoryTempRoot,
  createTempRoot,
  makeAccept,
  makeEvent,
  makeTerminal,
  makeTombstone,
  readJson,
  readJsonl,
  runExperimentCli,
  sha256,
  writeJson,
  writeNdjson,
} from './helpers.mjs';

const TASKS_PATH = path.join(
  REPOSITORY_ROOT,
  'docs',
  'experiments',
  'm5a',
  'v1',
  'tasks.json',
);
const PROTOCOL_PATH = path.join(
  REPOSITORY_ROOT,
  'docs',
  'experiments',
  'm5a',
  'v1',
  'protocol.json',
);
const PLAN_PATH = path.join(
  REPOSITORY_ROOT,
  'docs',
  'experiments',
  'm5a',
  'v1',
  'analysis-plan.json',
);

function baseMetadata(overrides = {}) {
  return {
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
      provider: 'none',
      modelId: 'none',
      endpointOrigin: 'https://none.invalid',
    },
    attempts: [],
    notRun: [],
    ...overrides,
  };
}

function buildAbortedAndMixedFixture() {
  const leakyDetails = [
    'C:\\Users\\Oasis\\Desktop\\secret.txt',
    '\\\\?\\UNC\\fileserver\\share\\private.txt',
    '\\\\.\\pipe\\pioneer-secret',
    '/Users/oasis/.env',
    '/home/oasis/.ssh/id_rsa',
    '~/notes/key.txt',
    'https://tokensecret@api.example.com/v1',
    'https://api.example.com/v1?key=querysecret42&model=deepseek-chat',
    'OPENAI_API_KEY=openai9988secret',
    'DEEPSEEK_API_KEY: deepseek7766secret',
    'MY_ACCESS_TOKEN=accesstoken5544',
    'sk-1234567890abcdef',
    'sk-abcdef',
    'Bearer bearertoken123456',
    'Authorization: Bearer abcdef',
    'Basic YWJjZGVm',
    'x-api-key: rawheader999',
    'x_api_key=underscorekey888',
    'Authorization: Token schemesecret777',
    '    at callProvider (pi-adapter.ts:310:15)',
  ].join('\n');

  const journal = [
    // 1. Completed with reported usage
    makeAccept({ runId: 'run:ok-usage', time: at(0), adapter: 'controlled' }),
    makeTerminal({
      runId: 'run:ok-usage',
      status: 'completed',
      time: at(1500),
      lastSeq: 6,
    }),
    // 2. Completed with missing usage (null)
    makeAccept({
      runId: 'run:ok-missing-usage',
      time: at(2000),
      adapter: 'controlled',
    }),
    makeTerminal({
      runId: 'run:ok-missing-usage',
      status: 'completed',
      time: at(3500),
      lastSeq: 4,
    }),
    // 3. Stopped by user abort
    makeAccept({
      runId: 'run:user-stopped',
      time: at(4000),
      adapter: 'controlled',
    }),
    makeTerminal({
      runId: 'run:user-stopped',
      status: 'stopped',
      code: null,
      time: at(5200),
      lastSeq: 5,
      stopRequestedAt: at(5000),
    }),
    // 4. Timeout (RUN_DEADLINE)
    makeAccept({ runId: 'run:timeout', time: at(6000), adapter: 'controlled' }),
    makeTerminal({
      runId: 'run:timeout',
      status: 'failed',
      code: 'RUN_DEADLINE',
      time: at(126_000),
      lastSeq: 6,
      stopRequestedAt: at(125_500),
    }),
    // 5. Aborted by host restart (tombstone, no terminal)
    makeAccept({
      runId: 'run:tombstone',
      time: at(130_000),
      adapter: 'controlled',
    }),
    makeTombstone({ runId: 'run:tombstone', time: at(135_000) }),
  ];

  const events = [
    // run:ok-usage (t01 pass literal: https://api.deepseek.com/v1)
    makeEvent({
      runId: 'run:ok-usage',
      seq: 1,
      time: at(0),
      adapter: 'controlled',
      body: { type: 'run.accepted' },
    }),
    makeEvent({
      runId: 'run:ok-usage',
      seq: 2,
      time: at(100),
      adapter: 'controlled',
      body: { type: 'run.started' },
    }),
    makeEvent({
      runId: 'run:ok-usage',
      seq: 3,
      time: at(200),
      adapter: 'controlled',
      body: { type: 'tool.requested', callId: 'call:1', tool: 'read_file' },
    }),
    makeEvent({
      runId: 'run:ok-usage',
      seq: 4,
      time: at(400),
      adapter: 'controlled',
      body: {
        type: 'tool.result',
        callId: 'call:1',
        result: { status: 'succeeded', text: leakyDetails, truncated: false },
      },
    }),
    makeEvent({
      runId: 'run:ok-usage',
      seq: 5,
      time: at(600),
      adapter: 'controlled',
      body: { type: 'text.delta', text: 'ANSWER: https://api.deepseek.com/v1' },
    }),
    makeEvent({
      runId: 'run:ok-usage',
      seq: 6,
      time: at(1500),
      adapter: 'controlled',
      body: {
        type: 'run.completed',
        usage: { inputTokens: 420, outputTokens: 64 },
      },
    }),

    // run:ok-missing-usage
    makeEvent({
      runId: 'run:ok-missing-usage',
      seq: 1,
      time: at(2000),
      adapter: 'controlled',
      body: { type: 'run.accepted' },
    }),
    makeEvent({
      runId: 'run:ok-missing-usage',
      seq: 2,
      time: at(2100),
      adapter: 'controlled',
      body: { type: 'run.started' },
    }),
    makeEvent({
      runId: 'run:ok-missing-usage',
      seq: 3,
      time: at(2400),
      adapter: 'controlled',
      body: {
        type: 'text.delta',
        text: `ANSWER: https://api.deepseek.com/v1\n${leakyDetails}`,
      },
    }),
    makeEvent({
      runId: 'run:ok-missing-usage',
      seq: 4,
      time: at(3500),
      adapter: 'controlled',
      body: {
        type: 'run.completed',
        usage: { inputTokens: null, outputTokens: null },
      },
    }),

    // run:user-stopped
    makeEvent({
      runId: 'run:user-stopped',
      seq: 1,
      time: at(4000),
      adapter: 'controlled',
      body: { type: 'run.accepted' },
    }),
    makeEvent({
      runId: 'run:user-stopped',
      seq: 2,
      time: at(4100),
      adapter: 'controlled',
      body: { type: 'run.started' },
    }),
    makeEvent({
      runId: 'run:user-stopped',
      seq: 3,
      time: at(4500),
      adapter: 'controlled',
      body: {
        type: 'text.delta',
        text: `partial before stop\n${leakyDetails}`,
      },
    }),
    makeEvent({
      runId: 'run:user-stopped',
      seq: 4,
      time: at(5000),
      adapter: 'controlled',
      body: { type: 'run.stop_requested', reason: 'user' },
    }),
    makeEvent({
      runId: 'run:user-stopped',
      seq: 5,
      time: at(5200),
      adapter: 'controlled',
      body: { type: 'run.stopped' },
    }),

    // run:timeout
    makeEvent({
      runId: 'run:timeout',
      seq: 1,
      time: at(6000),
      adapter: 'controlled',
      body: { type: 'run.accepted' },
    }),
    makeEvent({
      runId: 'run:timeout',
      seq: 2,
      time: at(6100),
      adapter: 'controlled',
      body: { type: 'run.started' },
    }),
    makeEvent({
      runId: 'run:timeout',
      seq: 3,
      time: at(6500),
      adapter: 'controlled',
      body: { type: 'tool.requested', callId: 'call:to1', tool: 'read_file' },
    }),
    makeEvent({
      runId: 'run:timeout',
      seq: 4,
      time: at(125_500),
      adapter: 'controlled',
      body: { type: 'run.stop_requested', reason: 'deadline' },
    }),
    makeEvent({
      runId: 'run:timeout',
      seq: 5,
      time: at(125_700),
      adapter: 'controlled',
      body: {
        type: 'tool.result',
        callId: 'call:to1',
        result: { status: 'cancelled', code: 'CANCELLED' },
      },
    }),
    makeEvent({
      runId: 'run:timeout',
      seq: 6,
      time: at(126_000),
      adapter: 'controlled',
      body: { type: 'run.failed', code: 'RUN_DEADLINE' },
    }),

    // run:tombstone
    makeEvent({
      runId: 'run:tombstone',
      seq: 1,
      time: at(130_000),
      adapter: 'controlled',
      body: { type: 'run.accepted' },
    }),
    makeEvent({
      runId: 'run:tombstone',
      seq: 2,
      time: at(130_100),
      adapter: 'controlled',
      body: { type: 'run.started' },
    }),
    makeEvent({
      runId: 'run:tombstone',
      seq: 3,
      time: at(135_000),
      adapter: 'controlled',
      body: { type: 'run.unknown', reason: 'host_restarted' },
    }),
  ];

  const metadata = baseMetadata({
    attempts: [
      {
        attemptId: 'a-7001',
        taskId: 't01',
        variantId: 'pioneer-readonly-tools',
        repetition: 1,
        orderIndex: 2,
        runId: 'run:ok-usage',
        status: 'registered',
      },
      {
        attemptId: 'a-7002',
        taskId: 't01',
        variantId: 'pioneer-readonly-tools',
        repetition: 2,
        orderIndex: 2,
        runId: 'run:ok-missing-usage',
        status: 'registered',
      },
      {
        attemptId: 'a-7003',
        taskId: 't01',
        variantId: 'pioneer-readonly-tools',
        repetition: 3,
        orderIndex: 2,
        runId: 'run:user-stopped',
        status: 'registered',
      },
      {
        attemptId: 'a-7004',
        taskId: 't02',
        variantId: 'pioneer-readonly-tools',
        repetition: 1,
        orderIndex: 23,
        runId: 'run:timeout',
        status: 'registered',
      },
      {
        attemptId: 'a-7005',
        taskId: 't02',
        variantId: 'pioneer-readonly-tools',
        repetition: 2,
        orderIndex: 23,
        runId: 'run:tombstone',
        status: 'registered',
      },
      {
        attemptId: 'a-7006',
        taskId: 't02',
        variantId: 'pioneer-readonly-tools',
        repetition: 3,
        orderIndex: 23,
        runId: null,
        status: 'registered',
      },
    ],
    notRun: [
      {
        attemptId: 'a-7006',
        reason: 'OPERATOR_ABORT',
        note: 'aborted before launch at C:\\Users\\Oasis\\run.ps1',
      },
    ],
  });

  return { journal, events, metadata };
}

test('corrupt or truncated journal, events, and capture archives are rejected with zero partial output', () => {
  const root = createTempRoot();
  try {
    const { journal, events, metadata } = buildAbortedAndMixedFixture();
    const journalPath = path.join(root, 'journal.ndjson');
    const eventsPath = path.join(root, 'events.ndjson');
    const metadataPath = path.join(root, 'metadata.json');
    writeNdjson(journalPath, journal);
    writeNdjson(eventsPath, events);
    writeJson(metadataPath, metadata);

    // 1. Truncated / bad JSON line in raw journal fails export-capture without writing output
    const badJournalPath = path.join(root, 'bad-journal.ndjson');
    fs.writeFileSync(
      badJournalPath,
      `${JSON.stringify(journal[0])}\n{"kind":"terminal","runId":"truncated\n`,
      'utf8',
    );
    const badJournalOut = path.join(root, 'out-bad-journal');
    const badJournalRun = runExperimentCli('export-capture.mjs', [
      '--journal',
      badJournalPath,
      '--events',
      eventsPath,
      '--tasks',
      TASKS_PATH,
      '--metadata',
      metadataPath,
      '--out',
      badJournalOut,
    ]);
    assert.equal(badJournalRun.status, 1);
    assert.match(badJournalRun.stderr, /invalid JSON/i);
    assert.equal(
      fs.existsSync(path.join(badJournalOut, 'capture.json')),
      false,
    );

    // 2. Missing required field in raw events fails export-capture
    const badEventsPath = path.join(root, 'bad-events.ndjson');
    const brokenEvent = structuredClone(events[0]);
    delete brokenEvent.seq;
    writeNdjson(badEventsPath, [brokenEvent, ...events.slice(1)]);
    const badEventsOut = path.join(root, 'out-bad-events');
    const badEventsRun = runExperimentCli('export-capture.mjs', [
      '--journal',
      journalPath,
      '--events',
      badEventsPath,
      '--tasks',
      TASKS_PATH,
      '--metadata',
      metadataPath,
      '--out',
      badEventsOut,
    ]);
    assert.equal(badEventsRun.status, 1);
    assert.match(badEventsRun.stderr, /seq/);
    assert.equal(fs.existsSync(path.join(badEventsOut, 'capture.json')), false);

    // 3. Export a valid capture, then test tampered/corrupt archive cases in build-dataset
    const validCaptureDir = path.join(root, 'valid-capture');
    const goodExport = runExperimentCli('export-capture.mjs', [
      '--journal',
      journalPath,
      '--events',
      eventsPath,
      '--tasks',
      TASKS_PATH,
      '--metadata',
      metadataPath,
      '--out',
      validCaptureDir,
    ]);
    assert.equal(goodExport.status, 0, goodExport.stderr);

    // 3a. Corrupt capture.json (malformed JSON)
    const corruptManifestRoot = path.join(root, 'corrupt-manifest');
    fs.cpSync(validCaptureDir, path.join(corruptManifestRoot, 'c1'), {
      recursive: true,
    });
    fs.writeFileSync(
      path.join(corruptManifestRoot, 'c1', 'capture.json'),
      '{"schemaVersion": 1, "broken": ',
      'utf8',
    );
    const outCorruptManifest = path.join(root, 'out-corrupt-manifest');
    const resCorruptManifest = runExperimentCli('build-dataset.mjs', [
      '--captures',
      corruptManifestRoot,
      '--tasks',
      TASKS_PATH,
      '--out',
      outCorruptManifest,
    ]);
    assert.equal(resCorruptManifest.status, 1);
    assert.match(resCorruptManifest.stderr, /invalid JSON/i);
    assert.equal(
      fs.existsSync(path.join(outCorruptManifest, 'dataset.jsonl')),
      false,
    );

    // 3b. Missing events.ndjson inside capture directory
    const missingEventsRoot = path.join(root, 'missing-events');
    fs.cpSync(validCaptureDir, path.join(missingEventsRoot, 'c1'), {
      recursive: true,
    });
    fs.rmSync(path.join(missingEventsRoot, 'c1', 'events.ndjson'));
    const outMissingEvents = path.join(root, 'out-missing-events');
    const resMissingEvents = runExperimentCli('build-dataset.mjs', [
      '--captures',
      missingEventsRoot,
      '--tasks',
      TASKS_PATH,
      '--out',
      outMissingEvents,
    ]);
    assert.equal(resMissingEvents.status, 1);
    assert.match(resMissingEvents.stderr, /events\.ndjson/);
    assert.equal(
      fs.existsSync(path.join(outMissingEvents, 'dataset.jsonl')),
      false,
    );

    // 3c. Truncated JSON line inside journal.ndjson of capture archive
    const truncatedArchiveRoot = path.join(root, 'truncated-archive');
    fs.cpSync(validCaptureDir, path.join(truncatedArchiveRoot, 'c1'), {
      recursive: true,
    });
    fs.appendFileSync(
      path.join(truncatedArchiveRoot, 'c1', 'journal.ndjson'),
      '{"kind":"accept", broken\n',
      'utf8',
    );
    const outTruncatedArchive = path.join(root, 'out-truncated-archive');
    const resTruncatedArchive = runExperimentCli('build-dataset.mjs', [
      '--captures',
      truncatedArchiveRoot,
      '--tasks',
      TASKS_PATH,
      '--out',
      outTruncatedArchive,
    ]);
    assert.equal(resTruncatedArchive.status, 1);
    assert.match(resTruncatedArchive.stderr, /invalid JSON/i);
    assert.equal(
      fs.existsSync(path.join(outTruncatedArchive, 'dataset.jsonl')),
      false,
    );
  } finally {
    cleanup(root);
  }
});

test('aborted, stopped, timeout, and missing-usage runs redact cleanly and recompute byte-identically', () => {
  const root = createRepositoryTempRoot();
  try {
    const { journal, events, metadata } = buildAbortedAndMixedFixture();
    const journalPath = path.join(root, 'raw-journal.ndjson');
    const eventsPath = path.join(root, 'raw-events.ndjson');
    const metadataPath = path.join(root, 'metadata.json');
    writeNdjson(journalPath, journal);
    writeNdjson(eventsPath, events);
    writeJson(metadataPath, metadata);

    const runPipeline = (tag) => {
      const capturesRoot = path.join(root, `captures-${tag}`);
      const captureDir = path.join(capturesRoot, 'v1-mixed');
      const outDir = path.join(root, `out-${tag}`);

      const exported = runExperimentCli('export-capture.mjs', [
        '--journal',
        journalPath,
        '--events',
        eventsPath,
        '--tasks',
        TASKS_PATH,
        '--metadata',
        metadataPath,
        '--out',
        captureDir,
        '--sensitive-root',
        REPOSITORY_ROOT,
      ]);
      assert.equal(exported.status, 0, exported.stderr);

      const built = runExperimentCli('build-dataset.mjs', [
        '--captures',
        capturesRoot,
        '--tasks',
        TASKS_PATH,
        '--out',
        outDir,
      ]);
      assert.equal(built.status, 0, built.stderr);

      const analyzed = runExperimentCli('analyze.mjs', [
        '--dataset',
        path.join(outDir, 'dataset.jsonl'),
        '--tasks',
        TASKS_PATH,
        '--protocol',
        PROTOCOL_PATH,
        '--plan',
        PLAN_PATH,
        '--out',
        outDir,
      ]);
      assert.equal(analyzed.status, 0, analyzed.stderr);

      return { captureDir, outDir };
    };

    const first = runPipeline('r1');
    const second = runPipeline('r2');

    // Recomputability invariant: raw exports, dataset, answers, and build-report
    // are byte-identical across independent runs; summary.json records relative
    // input paths (out-r1 vs out-r2) so all computed metrics must match identically,
    // and rerunning analyze on the same dataset is byte-identical.
    for (const file of ['capture.json', 'journal.ndjson', 'events.ndjson']) {
      const a = fs.readFileSync(path.join(first.captureDir, file), 'utf8');
      const b = fs.readFileSync(path.join(second.captureDir, file), 'utf8');
      assert.equal(sha256(a), sha256(b), `capture file ${file} drifted`);
    }
    for (const file of [
      'dataset.jsonl',
      'answers.ndjson',
      'build-report.json',
    ]) {
      const a = fs.readFileSync(path.join(first.outDir, file), 'utf8');
      const b = fs.readFileSync(path.join(second.outDir, file), 'utf8');
      assert.equal(sha256(a), sha256(b), `output file ${file} drifted`);
    }
    const summaryA = readJson(path.join(first.outDir, 'summary.json'));
    const summaryB = readJson(path.join(second.outDir, 'summary.json'));
    const normalizeSummary = (value) => {
      const copy = structuredClone(value);
      delete copy.generatedAt;
      delete copy.inputs;
      if (
        copy.answersVerification &&
        typeof copy.answersVerification === 'object'
      ) {
        delete copy.answersVerification.path;
      }
      return copy;
    };
    assert.deepEqual(
      normalizeSummary(summaryA),
      normalizeSummary(summaryB),
      'recomputed summary metrics drifted across independent runs',
    );
    const normalizeMarkdown = (value) =>
      value
        .replace(/generatedAt: .+/g, 'generatedAt: <ts>')
        .replace(/out-r[12]/g, 'out-rN');
    assert.equal(
      normalizeMarkdown(
        fs.readFileSync(path.join(first.outDir, 'summary.md'), 'utf8'),
      ),
      normalizeMarkdown(
        fs.readFileSync(path.join(second.outDir, 'summary.md'), 'utf8'),
      ),
      'recomputed summary.md drifted across independent runs',
    );

    // De-identification proof across every exported & derived artifact
    const forbiddenSubstrings = [
      'C:\\Users\\Oasis',
      'fileserver',
      'pioneer-secret',
      '/Users/oasis',
      '/home/oasis',
      '~/notes',
      'tokensecret',
      'querysecret42',
      'openai9988secret',
      'deepseek7766secret',
      'accesstoken5544',
      'sk-1234567890abcdef',
      'sk-abcdef',
      'bearertoken123456',
      'Bearer abcdef',
      'YWJjZGVm',
      'rawheader999',
      'underscorekey888',
      'schemesecret777',
      'pi-adapter.ts:310:15',
    ];
    for (const [dir, names] of [
      [first.captureDir, ['capture.json', 'journal.ndjson', 'events.ndjson']],
      [
        first.outDir,
        [
          'dataset.jsonl',
          'answers.ndjson',
          'build-report.json',
          'summary.json',
          'summary.md',
        ],
      ],
    ]) {
      for (const name of names) {
        const text = fs.readFileSync(path.join(dir, name), 'utf8');
        assert.equal(
          scanSensitiveValue(text),
          null,
          `${name} failed record.mjs sensitive scan`,
        );
        assert.equal(
          scanAdditionalSensitiveValue(text),
          null,
          `${name} failed export-capture additional sensitive scan`,
        );
        for (const forbidden of forbiddenSubstrings) {
          assert.equal(
            text.includes(forbidden),
            false,
            `${name} leaked "${forbidden}"`,
          );
        }
      }
    }

    // Verify classification of aborted, stopped, timeout, missing-usage, and not_run rows
    const rows = readJsonl(path.join(first.outDir, 'dataset.jsonl'));
    assert.equal(rows.length, 6);
    const byId = new Map(rows.map((row) => [row.attemptId, row]));

    assert.equal(byId.get('a-7001').run.status, 'completed');
    assert.equal(byId.get('a-7001').usage.source, 'reported');
    assert.equal(byId.get('a-7001').usage.inputTokens, 420);

    assert.equal(byId.get('a-7002').run.status, 'completed');
    assert.equal(byId.get('a-7002').usage.source, 'missing');
    assert.equal(byId.get('a-7002').usage.inputTokens, null);
    assert.equal(byId.get('a-7002').usage.outputTokens, null);

    assert.equal(byId.get('a-7003').run.status, 'stopped');
    assert.equal(byId.get('a-7003').run.stopReason, 'user');
    assert.equal(byId.get('a-7003').usage.source, 'missing');

    assert.equal(byId.get('a-7004').run.status, 'failed');
    assert.equal(byId.get('a-7004').run.failureCode, 'RUN_DEADLINE');
    assert.equal(byId.get('a-7004').run.stopReason, null);
    assert.equal(byId.get('a-7004').run.toolCalls.cancelled, 1);

    assert.equal(byId.get('a-7005').run.status, 'unknown');
    assert.equal(byId.get('a-7005').run.terminalAt, null);
    assert.equal(byId.get('a-7005').run.durationMs, null);

    assert.equal(byId.get('a-7006').run.status, 'not_run');
    assert.equal(byId.get('a-7006').run.notRunReason, 'OPERATOR_ABORT');
    assert.match(
      byId.get('a-7006').notes,
      /\[REDACTED:windows-absolute-path\]/,
    );

    const summary = readJson(path.join(first.outDir, 'summary.json'));
    assert.deepEqual(summary.denominator, {
      plannedDenominator: 6,
      executedCount: 5,
      coverage: 0.8333,
    });
    assert.deepEqual(summary.counts.status, {
      completed: 2,
      failed: 1,
      stopped: 1,
      unknown: 1,
      not_run: 1,
    });
    assert.equal(summary.counts.timedOut, 1);
    assert.equal(summary.usageCoverage.reported, 1);
    assert.equal(summary.usageCoverage.missing, 5);
    assert.equal(summary.answersVerification.present, true);
    assert.equal(summary.answersVerification.mismatched, 0);
  } finally {
    cleanup(root);
  }
});

test('writeCaptureDirectory rejects leaked x-api-key, token-only URL userinfo, extended paths, and stack traces', () => {
  const root = createTempRoot();
  try {
    const tasksDocument = readJson(TASKS_PATH);
    const runId = 'run:leak-guard';
    const artifact = exportCapture({
      journalRecords: [
        makeAccept({ runId, time: at(0), adapter: 'controlled' }),
        makeTerminal({ runId, status: 'completed', time: at(500), lastSeq: 2 }),
      ],
      events: [
        makeEvent({
          runId,
          seq: 1,
          time: at(0),
          adapter: 'controlled',
          body: { type: 'run.accepted' },
        }),
        makeEvent({
          runId,
          seq: 2,
          time: at(500),
          adapter: 'controlled',
          body: { type: 'run.completed', usage: null },
        }),
      ],
      tasksDocument,
      metadata: baseMetadata({
        attempts: [
          {
            attemptId: 'a-7100',
            taskId: 't01',
            variantId: 'pioneer-readonly-tools',
            repetition: 1,
            orderIndex: 2,
            runId,
            status: 'registered',
          },
        ],
      }),
    });

    const tamper = (text) => {
      const copy = structuredClone(artifact);
      const events = artifact.events.map((event, index) =>
        index === 1
          ? { ...event, source: 'model', body: { type: 'text.delta', text } }
          : event,
      );
      copy.files['events.ndjson'] =
        events.map((event) => JSON.stringify(event)).join('\n') + '\n';
      return copy;
    };

    const leaks = [
      ['https://api.example.com/v1?key=abcd1234secret', /credential-query/],
      ['OPENAI_API_KEY=abcd1234secret', /credential-assignment/],
      ['DEEPSEEK_API_KEY: abcd1234secret', /credential-assignment/],
      ['MY_ACCESS_TOKEN=abcd1234secret', /credential-assignment/],
      ['Authorization: Bearer abcdef', /credential-bearer/],
      ['Basic YWJjZGVm', /credential-basic/],
      ['sk-abcdef', /credential-sk/],
      ['x-api-key: rawsecret999', /credential-assignment/],
      ['x_api_key=underscoresecret888', /credential-assignment/],
      ['https://tokenonly@api.example.com/v1', /credential-url-userinfo/],
      ['\\\\?\\UNC\\server\\share\\file.txt', /unc-path|windows-extended-path/],
      ['\\\\.\\pipe\\pioneer-secret', /unc-path|windows-extended-path/],
      ['Error: fail\n    at callModel (pi-adapter.ts:12:4)', /stack-trace/],
    ];

    for (const [index, [payload, expectedPattern]] of leaks.entries()) {
      const redacted = redactSensitiveString(payload);
      assert.equal(scanSensitiveValue(redacted), null);
      assert.equal(scanAdditionalSensitiveValue(redacted), null);

      const outDir = path.join(root, `leak-${index}`);
      assert.throws(
        () => writeCaptureDirectory(outDir, tamper(payload)),
        expectedPattern,
      );
      assert.equal(fs.existsSync(path.join(outDir, 'events.ndjson')), false);
    }

    // Benign tokens/fields must never false-positive
    assert.equal(
      scanAdditionalSensitiveValue(
        'inputTokens: 120, outputTokens: null, tokenCount: 5, model=deepseek-chat',
      ),
      null,
    );

    // 80 KiB adversarial ReDoS payload must complete in O(n) linear time (< 200ms)
    const adversarial = `\n    at foo ${'('.repeat(80_000)}`;
    const startedAt = performance.now();
    assert.equal(scanAdditionalSensitiveValue(adversarial), null);
    assert.equal(redactSensitiveString(adversarial), adversarial);
    assert.ok(
      performance.now() - startedAt < 200,
      'stack-trace redaction/scanning exceeded 200ms on 80 KiB adversarial input',
    );
  } finally {
    cleanup(root);
  }
});
