#!/usr/bin/env node
/**
 * export-capture.mjs — export raw run records into a de-identified M5-A
 * capture directory.
 *
 * Usage:
 *   node tools/experiments/export-capture.mjs \
 *     --journal <journal.ndjson> \
 *     --events <events.ndjson> \
 *     --tasks docs/experiments/m5a/v1/tasks.json \
 *     --metadata <capture-metadata.json> \
 *     --out <capture-directory> \
 *     [--sensitive-root <absolute-path>]
 *
 * The metadata file carries protocolVersion, datasetVersion, evidenceKind,
 * variantId, harnessVersion, repetition, orderIndex, environment (without
 * corpusId / corpusManifestSha256, which are derived from tasks.json),
 * attempts and optional notRun. Journal records and events are filtered to
 * the runIds registered in attempts, then redacted deterministically.
 */

import fs from 'node:fs';
import path from 'node:path';

import { parseArgs, requiredValue, runCli } from './lib/cli.mjs';
import { exportCapture, writeCaptureDirectory } from './lib/export-capture.mjs';
import {
  ExperimentError,
  parseEventsNdjson,
  parseJournalNdjson,
} from './lib/record.mjs';

function readText(file) {
  return fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '');
}

function readJsonFile(file, label) {
  let value;
  try {
    value = JSON.parse(readText(file));
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new ExperimentError(`${label}: invalid JSON (${reason})`);
  }
  return value;
}

function toPosix(value) {
  return value.split(path.sep).join('/');
}

async function main() {
  const { values } = parseArgs(process.argv.slice(2), {
    string: ['journal', 'events', 'tasks', 'metadata', 'out', 'sensitive-root'],
  });
  const journalPath = path.resolve(requiredValue(values, 'journal'));
  const eventsPath = path.resolve(requiredValue(values, 'events'));
  const tasksPath = path.resolve(requiredValue(values, 'tasks'));
  const metadataPath = path.resolve(requiredValue(values, 'metadata'));
  const outDir = path.resolve(requiredValue(values, 'out'));
  const sensitiveRoot = values.get('sensitive-root');

  for (const [label, file] of [
    ['journal', journalPath],
    ['events', eventsPath],
    ['tasks', tasksPath],
    ['metadata', metadataPath],
  ]) {
    if (!fs.existsSync(file)) {
      throw new ExperimentError(`${label} file not found: ${file}`);
    }
  }

  const journalRecords = parseJournalNdjson(
    readText(journalPath),
    path.basename(journalPath),
  );
  const events = parseEventsNdjson(
    readText(eventsPath),
    path.basename(eventsPath),
  );
  const tasksDocument = readJsonFile(tasksPath, 'tasks.json');
  const metadata = readJsonFile(metadataPath, 'capture metadata');
  const artifact = exportCapture({
    journalRecords,
    events,
    tasksDocument,
    metadata,
    sensitiveRoots: sensitiveRoot === undefined ? [] : [sensitiveRoot],
  });
  writeCaptureDirectory(outDir, artifact);

  const runCount = artifact.capture.attempts.filter(
    (attempt) => attempt.runId !== null,
  ).length;
  process.stdout.write(
    `experiment:export-capture: wrote capture with ${artifact.capture.attempts.length} attempt(s) (${runCount} run(s)) to ${toPosix(path.relative(process.cwd(), outDir)) || '.'}\n`,
  );
}

await runCli('export-capture', main);
