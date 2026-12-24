/**
 * M5-A capture export tooling.
 *
 * Turns raw RunJournal records and RunEvent streams into the frozen M5-A
 * capture wire format (`capture.json` + `journal.ndjson` + `events.ndjson`).
 * Raw token counts, timings, statuses, failure codes and tool events are kept
 * verbatim; only sensitive string values are deterministically redacted. A
 * fail-closed de-identification scan runs before any artifact is returned or
 * written, so a sensitive value can never leak into an exported capture.
 */

import fs from 'node:fs';
import path from 'node:path';

import {
  ExperimentError,
  PROTOCOL_ID,
  PROTOCOL_VERSION,
  DATASET_VERSION,
  assertCaptureIsDeidentified,
  buildCaptureResult,
  parseEventsNdjson,
  parseJournalNdjson,
  sha256Hex,
  validateCaptureManifest,
  validateTasksDocument,
} from './record.mjs';

export const CAPTURE_EXPORT_FILE_NAMES = Object.freeze([
  'capture.json',
  'journal.ndjson',
  'events.ndjson',
]);

export const REDACTED_PATH = '[REDACTED:path]';

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function expandSensitiveRoot(root) {
  if (typeof root !== 'string') return [];
  const trimmed = root.replace(/[\\/]+$/, '');
  if (trimmed.length < 3) return [];
  const variants = new Set([trimmed]);
  const posix = trimmed.replaceAll('\\', '/');
  const windows = trimmed.replaceAll('/', '\\');
  if (posix.length >= 3) variants.add(posix);
  if (windows.length >= 3) variants.add(windows);
  return [...variants];
}

function isAsciiAlpha(code) {
  return (code >= 65 && code <= 90) || (code >= 97 && code <= 122);
}

function isWordChar(code) {
  return isAsciiAlpha(code) || (code >= 48 && code <= 57) || code === 95;
}

function isSchemeTailChar(code) {
  return (
    isAsciiAlpha(code) ||
    (code >= 48 && code <= 57) ||
    code === 43 ||
    code === 45 ||
    code === 46
  );
}

const URL_AUTHORITY_DELIMITER = /[/?#@\s]/;

function hasValidUrlSchemeBefore(value, sep, floor) {
  for (let index = sep - 1; index >= floor; index -= 1) {
    const code = value.charCodeAt(index);
    if (!isSchemeTailChar(code)) return false;
    if (
      isAsciiAlpha(code) &&
      (index === 0 || !isWordChar(value.charCodeAt(index - 1)))
    ) {
      return true;
    }
  }
  return false;
}

function findUrlUserinfoSpans(value) {
  const spans = [];
  let searchFrom = 0;
  let schemeFloor = 0;
  while (searchFrom < value.length) {
    const sep = value.indexOf('://', searchFrom);
    if (sep === -1) break;
    const authorityStart = sep + 3;
    let end = authorityStart;
    while (
      end < value.length &&
      !URL_AUTHORITY_DELIMITER.test(value[end] ?? '')
    ) {
      end += 1;
    }
    if (
      end > authorityStart &&
      value[end] === '@' &&
      hasValidUrlSchemeBefore(value, sep, schemeFloor)
    ) {
      spans.push([authorityStart, end]);
      searchFrom = end + 1;
      schemeFloor = end + 1;
    } else {
      searchFrom = Math.max(authorityStart, end);
      schemeFloor = authorityStart;
    }
  }
  return spans;
}

function redactUrlUserinfo(value) {
  const spans = findUrlUserinfoSpans(value);
  if (spans.length === 0) return value;
  let output = '';
  let cursor = 0;
  for (const [start, end] of spans) {
    output += value.slice(cursor, start);
    output += '[REDACTED:credential-url-userinfo]';
    cursor = end;
  }
  output += value.slice(cursor);
  return output;
}

function hasUnredactedUrlUserinfo(value) {
  for (const [start] of findUrlUserinfoSpans(value)) {
    if (value.slice(start, start + 10).toUpperCase() !== '[REDACTED:') {
      return true;
    }
  }
  return false;
}

function isAsciiDigit(code) {
  return code >= 48 && code <= 57;
}

function isStackIdentChar(code) {
  return (
    isWordChar(code) || code === 36 || code === 46 || code === 60 || code === 62
  );
}

function endsWithLocationLineCol(segment) {
  let end = segment.length;
  if (end === 0) return false;
  const hasClosingParen = segment.charCodeAt(end - 1) === 41;
  if (hasClosingParen) end -= 1;

  let index = end - 1;
  let colDigits = 0;
  while (index >= 0 && isAsciiDigit(segment.charCodeAt(index))) {
    index -= 1;
    colDigits += 1;
  }
  if (colDigits === 0 || index < 0 || segment.charCodeAt(index) !== 58) {
    return false;
  }
  index -= 1;

  let lineDigits = 0;
  while (index >= 0 && isAsciiDigit(segment.charCodeAt(index))) {
    index -= 1;
    lineDigits += 1;
  }
  if (lineDigits === 0 || index < 0 || segment.charCodeAt(index) !== 58) {
    return false;
  }

  let fileStart = 0;
  if (hasClosingParen) {
    const openParen = segment.lastIndexOf('(', index - 1);
    if (openParen === -1) return false;
    fileStart = openParen + 1;
  }
  const filePart = segment.slice(fileStart, index).trim();
  if (filePart.length === 0) return false;
  for (let pos = 0; pos < filePart.length; pos += 1) {
    const code = filePart.charCodeAt(pos);
    if (isAsciiAlpha(code) || code === 46 || code === 47 || code === 92) {
      return true;
    }
  }
  return false;
}

function isStackFrameLine(line) {
  let start = 0;
  while (
    start < line.length &&
    (line.charCodeAt(start) === 32 || line.charCodeAt(start) === 9)
  ) {
    start += 1;
  }
  if (line.charCodeAt(start) !== 97 || line.charCodeAt(start + 1) !== 116) {
    return false;
  }
  const sep = line.charCodeAt(start + 2);
  if (sep !== 32 && sep !== 9) return false;
  return endsWithLocationLineCol(
    line
      .trimEnd()
      .slice(start + 3)
      .trimStart(),
  );
}

function findInlineStackFrameSpans(line) {
  const spans = [];
  let searchFrom = 0;
  while (searchFrom < line.length) {
    const atIndex = line.indexOf('at', searchFrom);
    if (atIndex === -1) break;
    const afterAt = atIndex + 2;
    const prevOk = atIndex === 0 || !isWordChar(line.charCodeAt(atIndex - 1));
    const sep = line.charCodeAt(afterAt);
    if (!prevOk || (sep !== 32 && sep !== 9)) {
      searchFrom = afterAt;
      continue;
    }

    let cursor = afterAt;
    while (
      cursor < line.length &&
      (line.charCodeAt(cursor) === 32 || line.charCodeAt(cursor) === 9)
    ) {
      cursor += 1;
    }
    if (
      line.startsWith('async ', cursor) ||
      line.startsWith('async\t', cursor)
    ) {
      cursor += 6;
      while (
        cursor < line.length &&
        (line.charCodeAt(cursor) === 32 || line.charCodeAt(cursor) === 9)
      ) {
        cursor += 1;
      }
    }
    if (line.startsWith('new ', cursor) || line.startsWith('new\t', cursor)) {
      cursor += 4;
      while (
        cursor < line.length &&
        (line.charCodeAt(cursor) === 32 || line.charCodeAt(cursor) === 9)
      ) {
        cursor += 1;
      }
    }

    const looksLikeBarePath =
      line.startsWith('file:///', cursor) ||
      line.charCodeAt(cursor) === 47 ||
      (cursor + 2 < line.length &&
        isAsciiAlpha(line.charCodeAt(cursor)) &&
        line.charCodeAt(cursor + 1) === 58 &&
        (line.charCodeAt(cursor + 2) === 47 ||
          line.charCodeAt(cursor + 2) === 92));
    if (looksLikeBarePath) {
      let end = cursor;
      while (
        end < line.length &&
        line.charCodeAt(end) !== 32 &&
        line.charCodeAt(end) !== 9 &&
        line.charCodeAt(end) !== 41
      ) {
        end += 1;
      }
      if (endsWithLocationLineCol(line.slice(cursor, end))) {
        spans.push([atIndex, end]);
        searchFrom = end;
        continue;
      }
      searchFrom = Math.max(afterAt, end);
      continue;
    }

    const nameStart = cursor;
    while (cursor < line.length && isStackIdentChar(line.charCodeAt(cursor))) {
      cursor += 1;
    }
    if (cursor > nameStart) {
      let spaceEnd = cursor;
      while (
        spaceEnd < line.length &&
        (line.charCodeAt(spaceEnd) === 32 || line.charCodeAt(spaceEnd) === 9)
      ) {
        spaceEnd += 1;
      }
      if (spaceEnd > cursor && line.charCodeAt(spaceEnd) === 40) {
        let parenCursor = spaceEnd + 1;
        while (
          parenCursor < line.length &&
          line.charCodeAt(parenCursor) !== 41 &&
          line.charCodeAt(parenCursor) !== 40
        ) {
          parenCursor += 1;
        }
        if (
          parenCursor < line.length &&
          line.charCodeAt(parenCursor) === 41 &&
          endsWithLocationLineCol(line.slice(spaceEnd, parenCursor + 1))
        ) {
          spans.push([atIndex, parenCursor + 1]);
          searchFrom = parenCursor + 1;
          continue;
        }
        searchFrom = parenCursor;
        continue;
      }
    }

    searchFrom = Math.max(afterAt, cursor);
  }
  return spans;
}

function redactStackFrames(value) {
  const lines = value.split('\n');
  const outLines = [];
  for (const rawLine of lines) {
    const hasCr = rawLine.endsWith('\r');
    const line = hasCr ? rawLine.slice(0, -1) : rawLine;
    if (isStackFrameLine(line)) {
      outLines.push('[REDACTED:stack-trace]');
      continue;
    }
    const spans = findInlineStackFrameSpans(line);
    if (spans.length === 0) {
      outLines.push(rawLine);
      continue;
    }
    let rebuilt = '';
    let cursor = 0;
    for (const [start, end] of spans) {
      rebuilt += line.slice(cursor, start);
      rebuilt += '[REDACTED:stack-trace]';
      cursor = end;
    }
    rebuilt += line.slice(cursor);
    outLines.push(hasCr ? `${rebuilt}\r` : rebuilt);
  }
  return outLines.join('\n');
}

function hasStackFrame(value) {
  for (const rawLine of value.split('\n')) {
    const line = rawLine.endsWith('\r') ? rawLine.slice(0, -1) : rawLine;
    if (isStackFrameLine(line) || findInlineStackFrameSpans(line).length > 0) {
      return true;
    }
  }
  return false;
}

const REDACTION_RULES = Object.freeze([
  [
    /-----BEGIN ([A-Z ]*)PRIVATE KEY-----[\s\S]*?-----END \1PRIVATE KEY-----/g,
    '[REDACTED:credential-pem]',
  ],
  [/-----BEGIN [A-Z ]*PRIVATE KEY-----/g, '[REDACTED:credential-pem]'],
  [/-----END [A-Z ]*PRIVATE KEY-----/g, '[REDACTED:credential-pem]'],
  [
    /\bBearer\s+[A-Za-z0-9._~+/=-]{6,}/gi,
    'Bearer [REDACTED:credential-bearer]',
  ],
  [/\bBasic\s+[A-Za-z0-9+/=]{6,}/gi, 'Basic [REDACTED:credential-basic]'],
  [
    /\bAuthorization\b\s*:\s*(?!Bearer\b|Basic\b)(?:(?:Token|ApiKey|Api-Key|Key)\s+)?[^\s"',;]{4,}/gi,
    'Authorization: [REDACTED:credential-authorization]',
  ],
  [
    /(^|[^A-Za-z0-9])sk-[`*_~]*[A-Za-z0-9_-]{6,}/gi,
    '$1[REDACTED:credential-sk]',
  ],
  [
    /\b(?:gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|xox[baprs]-[A-Za-z0-9-]{10,}|AIza[0-9A-Za-z_-]{20,}|AKIA[0-9A-Z]{16}|glpat-[A-Za-z0-9_-]{20,}|npm_[A-Za-z0-9]{20,})/g,
    '[REDACTED:credential-token]',
  ],
  [
    /([?&](?:key|api[_-]?key|token|access[_-]?token|secret|signature)=)([^\s"'&#,;]{4,})/gi,
    '$1[REDACTED:credential-query]',
  ],
  [
    /(^|[^A-Za-z0-9_-])((?:[A-Za-z0-9]+[_-]){0,6}(?:api[_-]?key|apikey|access[_-]?token|refresh[_-]?token|auth[_-]?token|bearer[_-]?token|id[_-]?token|session[_-]?token|client[_-]?secret|secret[_-]?key|private[_-]?key|password|passwd)|(?:[A-Za-z0-9]+[_-]){1,6}(?:token|secret))\b(["']?\s*[:=]\s*)(["']?)([^\s"'&,;]{4,})\4/gi,
    '$1$2$3$4[REDACTED:credential-assignment]$4',
  ],
  [
    /(^|[^A-Za-z0-9])%(?:USERPROFILE|HOMEPATH|APPDATA|LOCALAPPDATA|TEMP|TMP)%[\\/][^\s"'<>|?*\r\n]*/gi,
    '$1[REDACTED:path]',
  ],
  [/(^|\s)\$(?:HOME|USER)\/[^\s"'<>|?*\r\n]*/g, '$1[REDACTED:path]'],
  [/(^|\s)~\/[^\s"'<>|?*\r\n]*/g, '$1[REDACTED:path]'],
  [/\\\\\?\\UNC\\[^\s"'<>|?*\r\n]*/gi, '[REDACTED:unc-path]'],
  [
    /\\\\\?\\[A-Za-z]:[\\/][^\s"'<>|?*\r\n]*/g,
    '[REDACTED:windows-absolute-path]',
  ],
  [/\\\\(?:\?|\.)\\[^\s"'<>|?*\r\n]*/g, '[REDACTED:windows-extended-path]'],
  [/\\\\[A-Za-z0-9._-]+\\[^\s"'<>|?\r\n]*/g, '[REDACTED:unc-path]'],
  [
    /(^|[^A-Za-z0-9])[A-Za-z]:[\\/][^\s"'<>|?*\r\n]*/g,
    '$1[REDACTED:windows-absolute-path]',
  ],
  [
    /(^|[^A-Za-z0-9_/.-])\/(?:Users|home|tmp|var|etc|opt|mnt|root|private|srv|Volumes|proc|sys|dev)(?:\/[^\s"'<>|?*\r\n]*)*/g,
    '$1[REDACTED:posix-absolute-path]',
  ],
]);

/**
 * Deterministically redact paths and credentials from a single string. The
 * replacement text depends only on the matched value shape, never on random
 * ids or timestamps, so exports are byte-deterministic.
 */
export function redactSensitiveString(value, { sensitiveRoots = [] } = {}) {
  if (typeof value !== 'string') return value;
  let output = value;
  const roots = [
    ...new Set(sensitiveRoots.flatMap((root) => expandSensitiveRoot(root))),
  ].sort((left, right) => right.length - left.length);
  for (const root of roots) {
    const flags = /^[A-Za-z]:[\\/]|\\/.test(root) ? 'gi' : 'g';
    const pattern = new RegExp(
      `${escapeRegExp(root)}(?:[\\\\/][^\\s"'<>|?*\\r\\n]*)?`,
      flags,
    );
    output = output.replace(pattern, REDACTED_PATH);
  }
  output = redactUrlUserinfo(output);
  output = redactStackFrames(output);
  for (const [pattern, replacement] of REDACTION_RULES) {
    output = output.replace(pattern, replacement);
  }
  return output;
}

/** Deep-clone a JSON-like value, redacting every string leaf. */
export function redactSensitiveDeep(value, options = {}) {
  if (typeof value === 'string') return redactSensitiveString(value, options);
  if (Array.isArray(value)) {
    return value.map((item) => redactSensitiveDeep(item, options));
  }
  if (value !== null && typeof value === 'object') {
    const output = {};
    for (const [key, child] of Object.entries(value)) {
      output[key] = redactSensitiveDeep(child, options);
    }
    return output;
  }
  return value;
}

const EXTRA_SENSITIVE_PATTERNS = Object.freeze([
  {
    name: 'credential-google',
    test: (value) => /\bAIza[0-9A-Za-z_-]{20,}/.test(value),
  },
  {
    name: 'credential-github',
    test: (value) =>
      /\b(?:gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,})/.test(
        value,
      ),
  },
  {
    name: 'credential-slack',
    test: (value) => /\bxox[baprs]-[A-Za-z0-9-]{10,}/.test(value),
  },
  {
    name: 'credential-aws',
    test: (value) => /\bAKIA[0-9A-Z]{16}\b/.test(value),
  },
  {
    name: 'credential-bearer',
    test: (value) =>
      /\bBearer\s+(?!\[REDACTED:)[A-Za-z0-9._~+/=-]{6,}/i.test(value),
  },
  {
    name: 'credential-sk',
    test: (value) =>
      /(?:^|[^A-Za-z0-9])sk-[`*_~]*[A-Za-z0-9_-]{6,}/i.test(value),
  },
  {
    name: 'credential-query',
    test: (value) =>
      /[?&](?:key|api[_-]?key|token|access[_-]?token|secret|signature)=(?!\[REDACTED:)[^\s"'&#,;]{4,}/i.test(
        value,
      ),
  },
  {
    name: 'credential-assignment',
    test: (value) =>
      /(?:^|[^A-Za-z0-9_-])(?:(?:[A-Za-z0-9]+[_-]){0,6}(?:api[_-]?key|apikey|access[_-]?token|refresh[_-]?token|auth[_-]?token|bearer[_-]?token|id[_-]?token|session[_-]?token|client[_-]?secret|secret[_-]?key|private[_-]?key|password|passwd)|(?:[A-Za-z0-9]+[_-]){1,6}(?:token|secret))\b["']?\s*[:=]\s*["']?(?!\[REDACTED:)[^\s"'&,;]{4,}/i.test(
        value,
      ),
  },
  {
    name: 'stack-trace',
    test: (value) => hasStackFrame(value),
  },
  {
    name: 'windows-extended-path',
    test: (value) => value.includes('\\\\?\\') || value.includes('\\\\.\\'),
  },
  {
    name: 'credential-authorization',
    test: (value) =>
      /\bAuthorization\b\s*:\s*(?!Bearer|Basic|\[REDACTED:)[^\s"',;]{4,}/i.test(
        value,
      ),
  },
  {
    name: 'credential-basic',
    test: (value) => /\bBasic\s+(?!\[REDACTED:)[A-Za-z0-9+/=]{6,}/i.test(value),
  },
  {
    name: 'credential-url-userinfo',
    test: (value) => hasUnredactedUrlUserinfo(value),
  },
  {
    name: 'user-home',
    test: (value) =>
      /(^|\s)(?:~\/|\$(?:HOME|USER)\/|%(?:USERPROFILE|HOMEPATH|APPDATA|LOCALAPPDATA|TEMP|TMP)%[\\/])/.test(
        value,
      ),
  },
  {
    name: 'posix-absolute-path',
    test: (value) => /(?:^|\s)\/(?:srv|Volumes|proc|sys|dev)\//.test(value),
  },
]);

/** Returns the first additional sensitive pattern name, or null. */
export function scanAdditionalSensitiveValue(value) {
  if (typeof value !== 'string') return null;
  for (const pattern of EXTRA_SENSITIVE_PATTERNS) {
    if (pattern.test(value)) return pattern.name;
  }
  return null;
}

function walkStringFields(value, fieldPath, visit) {
  if (typeof value === 'string') {
    visit(value, fieldPath);
    return;
  }
  if (Array.isArray(value)) {
    value.forEach((item, index) => {
      walkStringFields(item, `${fieldPath}[${index}]`, visit);
    });
    return;
  }
  if (value !== null && typeof value === 'object') {
    for (const [key, child] of Object.entries(value)) {
      walkStringFields(
        child,
        fieldPath === '' ? key : `${fieldPath}.${key}`,
        visit,
      );
    }
  }
}

function parseNdjsonValues(text, file) {
  const values = [];
  const lines = text.split('\n');
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index].trim();
    if (line.length === 0) continue;
    let value;
    try {
      value = JSON.parse(line);
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      throw new ExperimentError(
        `${file}:${index + 1}: invalid JSON (${reason})`,
      );
    }
    values.push({ value, line: index + 1 });
  }
  return values;
}

function assertNoAdditionalSecrets(files) {
  const violations = [];
  for (const file of files) {
    if (file.format === 'ndjson') {
      for (const { value, line } of parseNdjsonValues(file.text, file.file)) {
        walkStringFields(value, '', (stringValue, fieldPath) => {
          const pattern = scanAdditionalSensitiveValue(stringValue);
          if (pattern !== null) {
            violations.push({
              file: file.file,
              line,
              field: fieldPath,
              pattern,
            });
          }
        });
      }
      continue;
    }
    let value;
    try {
      value = JSON.parse(file.text);
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      throw new ExperimentError(`${file.file}: invalid JSON (${reason})`);
    }
    walkStringFields(value, '', (stringValue, fieldPath) => {
      const pattern = scanAdditionalSensitiveValue(stringValue);
      if (pattern !== null) {
        violations.push({
          file: file.file,
          line: 1,
          field: fieldPath,
          pattern,
        });
      }
    });
  }
  if (violations.length > 0) {
    const first = violations[0];
    const suffix =
      violations.length > 1 ? ` (+${violations.length - 1} more)` : '';
    throw new ExperimentError(
      `${first.file}:${first.line}:${first.field}: sensitive content (${first.pattern})${suffix}`,
      violations.map(
        (violation) =>
          `${violation.file}:${violation.line}:${violation.field}: sensitive content (${violation.pattern})`,
      ),
    );
  }
}

function sortedCorpusFiles(corpus) {
  return [...corpus.files]
    .sort((left, right) =>
      left.path < right.path ? -1 : left.path > right.path ? 1 : 0,
    )
    .map((file) => ({
      path: file.path,
      sha256: file.sha256,
      bytes: file.bytes,
    }));
}

/** Derive `corpusId` and `corpusManifestSha256` from tasks.json. */
export function deriveCaptureCorpus(tasksDocument, label = 'tasks.json') {
  const tasks = validateTasksDocument(tasksDocument, label);
  if (tasks.corpus === undefined) {
    throw new ExperimentError(
      `${label}.corpus is required to derive capture corpus metadata`,
    );
  }
  return {
    corpusId: tasks.corpus.corpusId,
    corpusManifestSha256: sha256Hex(
      JSON.stringify(sortedCorpusFiles(tasks.corpus)),
    ),
    tasks,
  };
}

function ndjsonText(records) {
  return (
    records.map((record) => JSON.stringify(record)).join('\n') +
    (records.length > 0 ? '\n' : '')
  );
}

/**
 * Build a validated M5-A capture artifact from raw records, events, tasks and
 * capture metadata. Throws before returning anything when validation or the
 * de-identification post-check fails.
 */
export function exportCapture({
  journalRecords,
  events,
  tasksDocument,
  metadata,
  sensitiveRoots = [],
}) {
  if (!Array.isArray(journalRecords)) {
    throw new ExperimentError('journalRecords: expected an array');
  }
  if (!Array.isArray(events)) {
    throw new ExperimentError('events: expected an array');
  }
  if (
    metadata === null ||
    typeof metadata !== 'object' ||
    Array.isArray(metadata)
  ) {
    throw new ExperimentError('capture metadata: expected an object');
  }
  const { tasks, corpusId, corpusManifestSha256 } = deriveCaptureCorpus(
    tasksDocument,
    'tasks.json',
  );
  const rawEnvironment =
    metadata.environment !== null &&
    typeof metadata.environment === 'object' &&
    !Array.isArray(metadata.environment)
      ? metadata.environment
      : {};
  if (
    rawEnvironment.corpusId !== undefined &&
    rawEnvironment.corpusId !== corpusId
  ) {
    throw new ExperimentError(
      `capture metadata environment.corpusId "${String(rawEnvironment.corpusId)}" does not match tasks.json corpus.corpusId "${corpusId}"`,
    );
  }
  if (
    rawEnvironment.corpusManifestSha256 !== undefined &&
    rawEnvironment.corpusManifestSha256 !== corpusManifestSha256
  ) {
    throw new ExperimentError(
      'capture metadata environment.corpusManifestSha256 does not match the manifest derived from tasks.json',
    );
  }
  const environment = {
    ...rawEnvironment,
    corpusId,
    corpusManifestSha256,
  };
  const attempts = metadata.attempts;
  const notRun = metadata.notRun ?? [];
  const rawCapture = {
    schemaVersion: 1,
    protocolId: PROTOCOL_ID,
    protocolVersion: metadata.protocolVersion ?? PROTOCOL_VERSION,
    datasetVersion: metadata.datasetVersion ?? DATASET_VERSION,
    evidenceKind: metadata.evidenceKind,
    variantId: metadata.variantId,
    harnessVersion: metadata.harnessVersion,
    repetition: metadata.repetition,
    orderIndex: metadata.orderIndex,
    environment,
    attempts,
    notRun,
  };

  const attemptRunIds = new Set(
    (Array.isArray(attempts) ? attempts : [])
      .map((attempt) =>
        attempt !== null &&
        typeof attempt === 'object' &&
        typeof attempt.runId === 'string'
          ? attempt.runId
          : null,
      )
      .filter((runId) => runId !== null),
  );
  const filterOwned = (record) =>
    record !== null &&
    typeof record === 'object' &&
    typeof record.runId === 'string' &&
    attemptRunIds.has(record.runId);
  const options = { sensitiveRoots };
  const capture = redactSensitiveDeep(rawCapture, options);
  const redactedJournal = journalRecords
    .filter(filterOwned)
    .map((record) => redactSensitiveDeep(record, options));
  const redactedEvents = events
    .filter(filterOwned)
    .map((event) => redactSensitiveDeep(event, options));

  const captureText = `${JSON.stringify(capture, null, 2)}\n`;
  const journalText = ndjsonText(redactedJournal);
  const eventsText = ndjsonText(redactedEvents);
  const scanFiles = [
    { file: 'capture.json', text: captureText, format: 'json' },
    { file: 'journal.ndjson', text: journalText, format: 'ndjson' },
    { file: 'events.ndjson', text: eventsText, format: 'ndjson' },
  ];
  assertCaptureIsDeidentified(scanFiles);
  assertNoAdditionalSecrets(scanFiles);

  const manifest = validateCaptureManifest(JSON.parse(captureText));
  const parsedJournal = parseJournalNdjson(journalText, 'journal.ndjson');
  const parsedEvents = parseEventsNdjson(eventsText, 'events.ndjson');
  buildCaptureResult({
    capture: manifest,
    journalRecords: parsedJournal,
    events: parsedEvents,
    tasks: tasks.tasks,
    answerByteCap: tasks.answerByteCap,
    captureHashes: {
      captureManifestSha256: sha256Hex(captureText),
      journalSha256: sha256Hex(journalText),
      eventsSha256: sha256Hex(eventsText),
    },
    label: 'export',
  });

  return {
    capture: manifest,
    journalRecords: parsedJournal,
    events: parsedEvents,
    files: {
      'capture.json': captureText,
      'journal.ndjson': journalText,
      'events.ndjson': eventsText,
    },
  };
}

/**
 * Write an exported artifact to a capture directory. The fail-closed
 * de-identification check runs again before anything touches the filesystem.
 */
export function writeCaptureDirectory(outDir, artifact) {
  if (
    artifact === null ||
    typeof artifact !== 'object' ||
    artifact.files === null ||
    typeof artifact.files !== 'object'
  ) {
    throw new ExperimentError('capture artifact: expected files');
  }
  const files = CAPTURE_EXPORT_FILE_NAMES.map((name) => {
    const text = artifact.files[name];
    if (typeof text !== 'string') {
      throw new ExperimentError(`capture artifact: missing file "${name}"`);
    }
    return {
      file: name,
      text,
      format: name === 'capture.json' ? 'json' : 'ndjson',
    };
  });
  assertCaptureIsDeidentified(files);
  assertNoAdditionalSecrets(files);
  validateCaptureManifest(JSON.parse(files[0].text));
  parseJournalNdjson(files[1].text, 'journal.ndjson');
  parseEventsNdjson(files[2].text, 'events.ndjson');

  fs.mkdirSync(outDir, { recursive: true });
  for (const { file, text } of files) {
    fs.writeFileSync(path.join(outDir, file), text, 'utf8');
  }
}
