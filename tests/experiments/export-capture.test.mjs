import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';

import {
  deriveCaptureCorpus,
  exportCapture,
  redactSensitiveString,
  scanAdditionalSensitiveValue,
  writeCaptureDirectory,
} from '../../tools/experiments/lib/export-capture.mjs';
import {
  scanSensitiveValue,
  sha256Hex,
} from '../../tools/experiments/lib/record.mjs';
import {
  REPOSITORY_ROOT,
  SOFTWARE_COMMIT,
  at,
  cleanup,
  createTempRoot,
  makeAccept,
  makeEvent,
  makeTerminal,
  readJson,
  readJsonl,
  runExperimentCli,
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
    attempts: [
      {
        attemptId: 'a-9001',
        taskId: 't01',
        variantId: 'pioneer-readonly-tools',
        repetition: 1,
        orderIndex: 2,
        runId: 'run:export-1',
        status: 'registered',
      },
    ],
    notRun: [],
    ...overrides,
  };
}

function exportFixture() {
  const runId = 'run:export-1';
  const journal = [
    makeAccept({ runId, time: at(0), adapter: 'controlled' }),
    makeAccept({
      runId: 'run:other',
      time: at(1),
      adapter: 'controlled',
      sessionId: 'session:other',
    }),
    makeTerminal({
      runId,
      status: 'completed',
      time: at(2500),
      lastSeq: 6,
    }),
    makeTerminal({
      runId: 'run:other',
      status: 'failed',
      code: 'MODEL_FAILED',
      time: at(2),
      lastSeq: 1,
    }),
  ];
  const events = [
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
      time: at(100),
      adapter: 'controlled',
      body: { type: 'run.started' },
    }),
    makeEvent({
      runId,
      seq: 3,
      time: at(200),
      adapter: 'controlled',
      body: { type: 'tool.requested', callId: 'call:1', tool: 'read_file' },
    }),
    makeEvent({
      runId,
      seq: 4,
      time: at(500),
      adapter: 'controlled',
      body: {
        type: 'tool.result',
        callId: 'call:1',
        result: {
          status: 'succeeded',
          text: 'C:\\Users\\oasis\\secret\\notes.txt Bearer abcdef123456 sk-1234567890abcdef /home/oasis/.ssh/id_rsa',
          truncated: false,
        },
      },
    }),
    makeEvent({
      runId,
      seq: 5,
      time: at(600),
      adapter: 'controlled',
      body: { type: 'text.delta', text: 'ANSWER: https://api.deepseek.com/v1' },
    }),
    makeEvent({
      runId,
      seq: 6,
      time: at(2500),
      adapter: 'controlled',
      body: {
        type: 'run.completed',
        usage: { inputTokens: 321, outputTokens: 45 },
      },
    }),
    makeEvent({
      runId: 'run:other',
      seq: 1,
      time: at(1),
      adapter: 'controlled',
      sessionId: 'session:other',
      body: { type: 'run.accepted' },
    }),
  ];
  return { runId, journal, events };
}

test('export CLI produces a capture that build-dataset and analyze consume end to end', () => {
  const root = createTempRoot();
  try {
    const { runId, journal, events } = exportFixture();
    const journalPath = path.join(root, 'raw-journal.ndjson');
    const eventsPath = path.join(root, 'raw-events.ndjson');
    const metadataPath = path.join(root, 'metadata.json');
    const capturesRoot = path.join(root, 'captures');
    const captureDir = path.join(capturesRoot, 'exported');
    writeNdjson(journalPath, journal);
    writeNdjson(eventsPath, events);
    writeJson(metadataPath, baseMetadata());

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
    ]);
    assert.equal(exported.status, 0, exported.stderr);
    assert.match(
      exported.stdout,
      /wrote capture with 1 attempt\(s\) \(1 run\(s\)\)/,
    );

    const tasksDocument = readJson(TASKS_PATH);
    const files = [...tasksDocument.corpus.files]
      .sort((left, right) =>
        left.path < right.path ? -1 : left.path > right.path ? 1 : 0,
      )
      .map((file) => ({
        path: file.path,
        sha256: file.sha256,
        bytes: file.bytes,
      }));
    const expectedManifestSha = sha256Hex(JSON.stringify(files));

    const capture = readJson(path.join(captureDir, 'capture.json'));
    assert.equal(capture.environment.corpusId, tasksDocument.corpus.corpusId);
    assert.equal(capture.environment.corpusManifestSha256, expectedManifestSha);
    assert.equal(capture.attempts.length, 1);
    assert.equal(capture.attempts[0].runId, runId);

    const outputJournal = readJsonl(path.join(captureDir, 'journal.ndjson'));
    assert.equal(outputJournal.length, 2);
    assert.ok(outputJournal.every((record) => record.runId === runId));
    assert.equal(outputJournal[1].status, 'completed');
    assert.equal(outputJournal[1].at, at(2500));
    assert.equal(outputJournal[0].at, at(0));

    const outputEvents = readJsonl(path.join(captureDir, 'events.ndjson'));
    assert.equal(outputEvents.length, 6);
    assert.ok(outputEvents.every((event) => event.runId === runId));
    const toolResult = outputEvents.find(
      (event) => event.body.type === 'tool.result',
    );
    assert.equal(toolResult.body.result.status, 'succeeded');
    assert.match(
      toolResult.body.result.text,
      /\[REDACTED:windows-absolute-path\]/,
    );
    assert.match(toolResult.body.result.text, /\[REDACTED:credential-bearer\]/);
    assert.match(toolResult.body.result.text, /\[REDACTED:credential-sk\]/);
    assert.match(
      toolResult.body.result.text,
      /\[REDACTED:posix-absolute-path\]/,
    );
    for (const secret of [
      'C:\\Users\\oasis',
      'sk-1234567890abcdef',
      'abcdef123456',
      '/home/oasis',
    ]) {
      assert.equal(toolResult.body.result.text.includes(secret), false);
    }
    const completed = outputEvents.find(
      (event) => event.body.type === 'run.completed',
    );
    assert.deepEqual(completed.body.usage, {
      inputTokens: 321,
      outputTokens: 45,
    });
    assert.equal(completed.at, at(2500));
    assert.equal(completed.seq, 6);
    const answer = outputEvents.find(
      (event) => event.body.type === 'text.delta',
    );
    assert.equal(answer.body.text, 'ANSWER: https://api.deepseek.com/v1');
    for (const event of outputEvents) {
      assert.equal(scanSensitiveValue(JSON.stringify(event)), null);
    }
    assert.equal(
      fs
        .readFileSync(path.join(captureDir, 'events.ndjson'), 'utf8')
        .includes('run:other'),
      false,
    );

    const outDir = path.join(root, 'out');
    const built = runExperimentCli('build-dataset.mjs', [
      '--captures',
      capturesRoot,
      '--tasks',
      TASKS_PATH,
      '--out',
      outDir,
    ]);
    assert.equal(built.status, 0, built.stderr);
    const rows = readJsonl(path.join(outDir, 'dataset.jsonl'));
    assert.equal(rows.length, 1);
    const row = rows[0];
    assert.equal(row.attemptId, 'a-9001');
    assert.equal(row.run.status, 'completed');
    assert.equal(row.run.startedAt, at(0));
    assert.equal(row.run.terminalAt, at(2500));
    assert.equal(row.run.durationMs, 2500);
    assert.equal(row.run.lastSeq, 6);
    assert.deepEqual(row.run.toolCalls, {
      requested: 1,
      succeeded: 1,
      rejected: 0,
      failed: 0,
      cancelled: 0,
    });
    assert.deepEqual(row.usage, {
      inputTokens: 321,
      outputTokens: 45,
      source: 'reported',
      estimated: null,
    });
    assert.equal(row.result.verdict, 'pass');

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
    const summary = readJson(path.join(outDir, 'summary.json'));
    assert.equal(summary.evidenceKind, 'controlled');
    assert.equal(summary.denominator.plannedDenominator, 1);
    assert.equal(summary.denominator.executedCount, 1);
  } finally {
    cleanup(root);
  }
});

test('redaction is deterministic, covers paths and credentials, and preserves raw numbers', () => {
  const source =
    'root=/custom/My Project/file.txt win=C:\\Users\\oasis\\project\\a.txt posix=/home/oasis/.ssh/id_rsa unc=\\\\server\\share\\a.txt Bearer abcdef12345678 sk-1234567890abcdef api_key=supersecretvalue ghp_123456789012345678901234 -----BEGIN PRIVATE KEY-----\nMIIBVQ\n-----END PRIVATE KEY-----';
  const first = redactSensitiveString(source, {
    sensitiveRoots: ['/custom/My Project'],
  });
  const second = redactSensitiveString(source, {
    sensitiveRoots: ['/custom/My Project'],
  });
  assert.equal(first, second);
  assert.match(first, /\[REDACTED:path\]/);
  assert.match(first, /\[REDACTED:windows-absolute-path\]/);
  assert.match(first, /\[REDACTED:posix-absolute-path\]/);
  assert.match(first, /\[REDACTED:unc-path\]/);
  assert.match(first, /\[REDACTED:credential-bearer\]/);
  assert.match(first, /\[REDACTED:credential-sk\]/);
  assert.match(first, /\[REDACTED:credential-assignment\]/);
  assert.match(first, /\[REDACTED:credential-token\]/);
  assert.match(first, /\[REDACTED:credential-pem\]/);
  assert.equal(scanSensitiveValue(first), null);
  assert.equal(scanAdditionalSensitiveValue(first), null);
  for (const secret of [
    '/custom/My Project',
    'C:\\Users\\oasis',
    '/home/oasis',
    '\\\\server\\share',
    'abcdef12345678',
    'sk-1234567890abcdef',
    'supersecretvalue',
    'ghp_123456789012345678901234',
    'MIIBVQ',
  ]) {
    assert.equal(first.includes(secret), false, `leaked ${secret}`);
  }

  const root = createTempRoot();
  try {
    const tasksDocument = readJson(TASKS_PATH);
    const corpus = deriveCaptureCorpus(tasksDocument);
    const runId = 'run:export-2';
    const journalRecords = [
      makeAccept({ runId, time: at(1000), adapter: 'controlled' }),
      makeTerminal({
        runId,
        status: 'failed',
        code: 'MODEL_FAILED',
        time: at(4321),
        lastSeq: 4,
      }),
    ];
    const events = [
      makeEvent({
        runId,
        seq: 1,
        time: at(1000),
        adapter: 'controlled',
        body: { type: 'run.accepted' },
      }),
      makeEvent({
        runId,
        seq: 2,
        time: at(1100),
        adapter: 'controlled',
        body: {
          type: 'text.delta',
          text: 'failed for C:\\Users\\oasis\\secret.txt with sk-abcdef12345678',
        },
      }),
      makeEvent({
        runId,
        seq: 3,
        time: at(1200),
        adapter: 'controlled',
        body: { type: 'run.stop_requested', reason: 'deadline' },
      }),
      makeEvent({
        runId,
        seq: 4,
        time: at(4321),
        adapter: 'controlled',
        body: { type: 'run.failed', code: 'MODEL_FAILED' },
      }),
    ];
    const metadata = baseMetadata({
      environment: {
        ...baseMetadata().environment,
        provider: 'C:\\Users\\oasis\\provider',
      },
      attempts: [
        {
          attemptId: 'a-9002',
          taskId: 't01',
          variantId: 'pioneer-readonly-tools',
          repetition: 1,
          orderIndex: 3,
          runId,
          status: 'registered',
        },
      ],
    });
    const artifact = exportCapture({
      journalRecords,
      events,
      tasksDocument,
      metadata,
    });
    assert.equal(
      artifact.capture.environment.corpusManifestSha256,
      corpus.corpusManifestSha256,
    );
    assert.equal(
      artifact.capture.environment.provider,
      '[REDACTED:windows-absolute-path]',
    );
    const parsedJournal = artifact.journalRecords;
    assert.equal(parsedJournal[1].status, 'failed');
    assert.equal(parsedJournal[1].code, 'MODEL_FAILED');
    assert.equal(parsedJournal[1].at, at(4321));
    assert.equal(parsedJournal[1].stopRequestedAt, null);
    const parsedEvents = artifact.events;
    assert.equal(parsedEvents[3].body.code, 'MODEL_FAILED');
    assert.equal(parsedEvents[3].at, at(4321));
    assert.equal(parsedEvents[2].body.reason, 'deadline');
    assert.match(
      parsedEvents[1].body.text,
      /\[REDACTED:windows-absolute-path\]/,
    );
    assert.match(parsedEvents[1].body.text, /\[REDACTED:credential-sk\]/);
    assert.equal(
      parsedEvents.some((event) => event.body.type === 'run.completed'),
      false,
    );
  } finally {
    cleanup(root);
  }
});

test('writeCaptureDirectory is fail-closed and never writes sensitive leaks', () => {
  const root = createTempRoot();
  try {
    const tasksDocument = readJson(TASKS_PATH);
    const runId = 'run:export-3';
    const journalRecords = [
      makeAccept({ runId, time: at(0), adapter: 'controlled' }),
      makeTerminal({
        runId,
        status: 'completed',
        time: at(1000),
        lastSeq: 2,
      }),
    ];
    const events = [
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
        time: at(1000),
        adapter: 'controlled',
        body: { type: 'run.completed', usage: null },
      }),
    ];
    const artifact = exportCapture({
      journalRecords,
      events,
      tasksDocument,
      metadata: baseMetadata({
        attempts: [
          {
            attemptId: 'a-9003',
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

    const tamperEventText = (text) => {
      const tampered = structuredClone(artifact);
      const tamperedEvents = artifact.events.map((event, index) =>
        index === 1
          ? {
              ...event,
              source: 'model',
              body: { type: 'text.delta', text },
            }
          : event,
      );
      tampered.files['events.ndjson'] =
        tamperedEvents.map((event) => JSON.stringify(event)).join('\n') + '\n';
      return tampered;
    };

    const windowsLeak = tamperEventText('leak C:\\Users\\oasis\\secret.txt');
    const outWindows = path.join(root, 'out-windows');
    assert.throws(
      () => writeCaptureDirectory(outWindows, windowsLeak),
      /sensitive content \(windows-absolute-path\)/,
    );
    assert.equal(fs.existsSync(path.join(outWindows, 'capture.json')), false);
    assert.equal(fs.existsSync(path.join(outWindows, 'events.ndjson')), false);

    const tokenLeak = tamperEventText('leak ghp_123456789012345678901234');
    const outToken = path.join(root, 'out-token');
    assert.throws(
      () => writeCaptureDirectory(outToken, tokenLeak),
      /sensitive content \(credential-github\)/,
    );
    assert.equal(fs.existsSync(path.join(outToken, 'capture.json')), false);

    const goodOut = path.join(root, 'out-good');
    writeCaptureDirectory(goodOut, artifact);
    assert.equal(fs.existsSync(path.join(goodOut, 'capture.json')), true);
    assert.equal(fs.existsSync(path.join(goodOut, 'journal.ndjson')), true);
    assert.equal(fs.existsSync(path.join(goodOut, 'events.ndjson')), true);

    const metadata = baseMetadata({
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
    });
    assert.throws(
      () =>
        exportCapture({
          journalRecords: [],
          events: [],
          tasksDocument,
          metadata,
        }),
      /no journal accept record|no runId/,
    );
  } finally {
    cleanup(root);
  }
});
