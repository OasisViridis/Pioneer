import { createHash } from 'node:crypto';

import {
  RunEventSchema,
  type RunEvent,
} from '../../shared/contracts/pioneer-run';
import {
  RunJournalRecordSchema,
  type RunJournal,
  type RunJournalRecord,
} from './run-journal';
import type { RunManager } from './run-manager';

/**
 * De-identified M5-A experiment capture export for real Product runs.
 *
 * Reads retained journal records and in-memory run events through read-only
 * getters and emits the frozen capture wire files (`capture.json`,
 * `journal.ndjson`, `events.ndjson`). Raw token usage, timestamps, statuses,
 * failure codes and tool events are never rewritten; only sensitive string
 * leaves (paths, home directories, credentials) are redacted deterministically.
 * The result is scanned fail-closed before it is returned.
 */

export const EXPERIMENT_PROTOCOL_ID = 'm5a-harness-context-comparison';
export const EXPERIMENT_CAPTURE_SCHEMA_VERSION = 1 as const;
export const EXPERIMENT_PROTOCOL_VERSION = 1;
export const EXPERIMENT_DATASET_VERSION = 1;
export const EXPERIMENT_CAPTURE_FILE_NAMES = [
  'capture.json',
  'journal.ndjson',
  'events.ndjson',
] as const;

export const EXPERIMENT_EVIDENCE_KINDS = [
  'controlled',
  'real-provider',
] as const;
export const EXPERIMENT_VARIANT_IDS = [
  'pioneer-readonly-tools',
  'fixed-prefix-no-tools',
] as const;
export const EXPERIMENT_NOT_RUN_REASONS = [
  'AUTHORIZATION_MISSING',
  'PROVIDER_UNAVAILABLE',
  'MATERIAL_MISSING',
  'BUDGET_EXHAUSTED',
  'OPERATOR_ABORT',
  'TOOL_UNAVAILABLE',
] as const;

export type ExperimentEvidenceKind = (typeof EXPERIMENT_EVIDENCE_KINDS)[number];
export type ExperimentVariantId = (typeof EXPERIMENT_VARIANT_IDS)[number];
export type ExperimentNotRunReason =
  (typeof EXPERIMENT_NOT_RUN_REASONS)[number];

export class ExperimentCaptureExportError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ExperimentCaptureExportError';
  }
}

export interface ExperimentCaptureEnvironment {
  softwareCommit: string;
  dirty: boolean;
  platform: string;
  nodeVersion: string;
  electronVersion: string;
  provider: string;
  modelId: string;
  endpointOrigin: string;
}

export interface ExperimentCaptureEnvironmentWithCorpus extends ExperimentCaptureEnvironment {
  corpusId: string;
  corpusManifestSha256: string;
}

export interface ExperimentAttemptRegistration {
  attemptId: string;
  taskId: string;
  variantId: ExperimentVariantId;
  repetition: number;
  orderIndex: number;
  runId: string | null;
  status: 'registered';
}

export interface ExperimentNotRunEntry {
  attemptId: string;
  reason: ExperimentNotRunReason;
  note?: string;
}

export interface ExperimentCaptureMetadata {
  protocolVersion?: number;
  datasetVersion?: number;
  evidenceKind: ExperimentEvidenceKind;
  variantId: ExperimentVariantId;
  harnessVersion: string;
  repetition: number;
  orderIndex: number;
  environment: ExperimentCaptureEnvironment & {
    corpusId?: string;
    corpusManifestSha256?: string;
  };
  attempts: readonly ExperimentAttemptRegistration[];
  notRun?: readonly ExperimentNotRunEntry[];
}

export interface ExperimentCaptureManifest {
  schemaVersion: typeof EXPERIMENT_CAPTURE_SCHEMA_VERSION;
  protocolId: string;
  protocolVersion: number;
  datasetVersion: number;
  evidenceKind: ExperimentEvidenceKind;
  variantId: ExperimentVariantId;
  harnessVersion: string;
  repetition: number;
  orderIndex: number;
  environment: ExperimentCaptureEnvironmentWithCorpus;
  attempts: ExperimentAttemptRegistration[];
  notRun: ExperimentNotRunEntry[];
}

export interface ExperimentCaptureFiles {
  'capture.json': string;
  'journal.ndjson': string;
  'events.ndjson': string;
}

export interface ExperimentCaptureArtifact {
  capture: ExperimentCaptureManifest;
  journalRecords: RunJournalRecord[];
  events: RunEvent[];
  files: ExperimentCaptureFiles;
}

export interface ExperimentRedactionOptions {
  sensitiveRoots?: readonly string[];
}

export interface ExperimentCaptureScanFile {
  file: string;
  text: string;
  format: 'json' | 'ndjson';
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function expandSensitiveRoot(root: string): string[] {
  const trimmed = root.replace(/[\\/]+$/, '');
  if (trimmed.length < 3) return [];
  const variants = new Set<string>([trimmed]);
  const posix = trimmed.replaceAll('\\', '/');
  const windows = trimmed.replaceAll('/', '\\');
  if (posix.length >= 3) variants.add(posix);
  if (windows.length >= 3) variants.add(windows);
  return [...variants];
}

function isAsciiAlpha(code: number): boolean {
  return (code >= 65 && code <= 90) || (code >= 97 && code <= 122);
}

function isWordChar(code: number): boolean {
  return (
    isAsciiAlpha(code) || (code >= 48 && code <= 57) || code === 95 /* _ */
  );
}

function isSchemeTailChar(code: number): boolean {
  return (
    isAsciiAlpha(code) ||
    (code >= 48 && code <= 57) ||
    code === 43 /* + */ ||
    code === 45 /* - */ ||
    code === 46 /* . */
  );
}

const URL_AUTHORITY_DELIMITER = /[/?#@\s]/;

function isUrlAuthorityDelimiter(ch: string): boolean {
  return URL_AUTHORITY_DELIMITER.test(ch);
}

function hasValidUrlSchemeBefore(
  value: string,
  sep: number,
  floor: number,
): boolean {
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

/**
 * Linear-time scan for `scheme://userinfo@` spans. Anchoring on `://` avoids
 * quadratic backtracking when an input repeats `[a-z0-9+.-]` characters
 * without a following scheme separator.
 */
function findUrlUserinfoSpans(value: string): [number, number][] {
  const spans: [number, number][] = [];
  let searchFrom = 0;
  let schemeFloor = 0;
  while (searchFrom < value.length) {
    const sep = value.indexOf('://', searchFrom);
    if (sep === -1) break;
    const authorityStart = sep + 3;
    let end = authorityStart;
    while (end < value.length && !isUrlAuthorityDelimiter(value[end] ?? '')) {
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

function redactUrlUserinfo(value: string): string {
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

function hasUnredactedUrlUserinfo(value: string): boolean {
  for (const [start] of findUrlUserinfoSpans(value)) {
    if (value.slice(start, start + 10).toUpperCase() !== '[REDACTED:') {
      return true;
    }
  }
  return false;
}

function isAsciiDigit(code: number): boolean {
  return code >= 48 && code <= 57;
}

function isStackIdentChar(code: number): boolean {
  return (
    isWordChar(code) ||
    code === 36 /* $ */ ||
    code === 46 /* . */ ||
    code === 60 /* < */ ||
    code === 62 /* > */
  );
}

function endsWithLocationLineCol(segment: string): boolean {
  let end = segment.length;
  if (end === 0) return false;
  const hasClosingParen = segment.charCodeAt(end - 1) === 41; /* ) */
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
    if (
      isAsciiAlpha(code) ||
      code === 46 /* . */ ||
      code === 47 /* / */ ||
      code === 92 /* \ */
    ) {
      return true;
    }
  }
  return false;
}

function isStackFrameLine(line: string): boolean {
  let start = 0;
  while (
    start < line.length &&
    (line.charCodeAt(start) === 32 || line.charCodeAt(start) === 9)
  ) {
    start += 1;
  }
  if (
    line.charCodeAt(start) !== 97 /* a */ ||
    line.charCodeAt(start + 1) !== 116 /* t */
  ) {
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

function findInlineStackFrameSpans(line: string): [number, number][] {
  const spans: [number, number][] = [];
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
      line.charCodeAt(cursor) === 47 /* / */ ||
      (cursor + 2 < line.length &&
        isAsciiAlpha(line.charCodeAt(cursor)) &&
        line.charCodeAt(cursor + 1) === 58 /* : */ &&
        (line.charCodeAt(cursor + 2) === 47 ||
          line.charCodeAt(cursor + 2) === 92));
    if (looksLikeBarePath) {
      let end = cursor;
      while (
        end < line.length &&
        line.charCodeAt(end) !== 32 &&
        line.charCodeAt(end) !== 9 &&
        line.charCodeAt(end) !== 41 /* ) */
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
      if (spaceEnd > cursor && line.charCodeAt(spaceEnd) === 40 /* ( */) {
        let parenCursor = spaceEnd + 1;
        while (
          parenCursor < line.length &&
          line.charCodeAt(parenCursor) !== 41 /* ) */ &&
          line.charCodeAt(parenCursor) !== 40 /* ( */
        ) {
          parenCursor += 1;
        }
        if (
          parenCursor < line.length &&
          line.charCodeAt(parenCursor) === 41 /* ) */ &&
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

function redactStackFrames(value: string): string {
  const lines = value.split('\n');
  const outLines: string[] = [];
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

function hasStackFrame(value: string): boolean {
  for (const rawLine of value.split('\n')) {
    const line = rawLine.endsWith('\r') ? rawLine.slice(0, -1) : rawLine;
    if (isStackFrameLine(line) || findInlineStackFrameSpans(line).length > 0) {
      return true;
    }
  }
  return false;
}

const REDACTION_RULES: readonly (readonly [RegExp, string])[] = [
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
];

/** Deterministically redact paths and credentials from one string. */
export function redactExperimentString(
  value: string,
  options: ExperimentRedactionOptions = {},
): string {
  let output = value;
  const roots = [
    ...new Set(
      (options.sensitiveRoots ?? []).flatMap((root) =>
        expandSensitiveRoot(root),
      ),
    ),
  ].sort((left, right) => right.length - left.length);
  for (const root of roots) {
    const flags = /^[A-Za-z]:[\\/]|\\/.test(root) ? 'gi' : 'g';
    const pattern = new RegExp(
      `${escapeRegExp(root)}(?:[\\\\/][^\\s"'<>|?*\\r\\n]*)?`,
      flags,
    );
    output = output.replace(pattern, '[REDACTED:path]');
  }
  output = redactUrlUserinfo(output);
  output = redactStackFrames(output);
  for (const [pattern, replacement] of REDACTION_RULES) {
    output = output.replace(pattern, replacement);
  }
  return output;
}

/** Deep-clone a JSON-like value, redacting every string leaf. */
export function redactExperimentValue<T>(
  value: T,
  options: ExperimentRedactionOptions = {},
): T {
  if (typeof value === 'string') {
    return redactExperimentString(value, options) as T;
  }
  if (Array.isArray(value)) {
    return value.map((item: unknown) =>
      redactExperimentValue(item, options),
    ) as T;
  }
  if (isRecord(value)) {
    const output: Record<string, unknown> = {};
    for (const [key, child] of Object.entries(value)) {
      output[key] = redactExperimentValue(child, options);
    }
    return output as T;
  }
  return value;
}

interface SensitivePattern {
  name: string;
  test: (value: string) => boolean;
}

const SENSITIVE_PATTERNS: readonly SensitivePattern[] = [
  {
    name: 'windows-absolute-path',
    test: (value) => /(?:^|[^A-Za-z0-9])[A-Za-z]:[\\/]/.test(value),
  },
  {
    name: 'unc-path',
    test: (value) =>
      /\\\\\?\\UNC\\/i.test(value) || /\\\\[A-Za-z0-9._-]+\\/.test(value),
  },
  {
    name: 'windows-extended-path',
    test: (value) => value.includes('\\\\?\\') || value.includes('\\\\.\\'),
  },
  {
    name: 'posix-absolute-path',
    test: (value) =>
      /(?:^|\s)\/(?:Users|home|tmp|var|etc|opt|mnt|root|private)\//.test(value),
  },
  {
    name: 'credential-sk',
    test: (value) =>
      /(?:^|[^A-Za-z0-9])sk-[`*_~]*[A-Za-z0-9_-]{6,}/i.test(value),
  },
  {
    name: 'credential-bearer',
    test: (value) =>
      /\bBearer\s+(?!\[REDACTED:)[A-Za-z0-9._~+/=-]{6,}/i.test(value),
  },
  {
    name: 'credential-pem',
    test: (value) => /-----BEGIN [A-Z ]*PRIVATE KEY-----/.test(value),
  },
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
    name: 'posix-absolute-path-extra',
    test: (value) => /(?:^|\s)\/(?:srv|Volumes|proc|sys|dev)\//.test(value),
  },
];

/** Returns the first sensitive pattern name found in a string, or null. */
export function scanExperimentSensitiveValue(value: string): string | null {
  for (const pattern of SENSITIVE_PATTERNS) {
    if (pattern.test(value)) return pattern.name;
  }
  return null;
}

function walkStringFields(
  value: unknown,
  fieldPath: string,
  visit: (stringValue: string, path: string) => void,
): void {
  if (typeof value === 'string') {
    visit(value, fieldPath);
    return;
  }
  if (Array.isArray(value)) {
    value.forEach((item: unknown, index) => {
      walkStringFields(item, `${fieldPath}[${String(index)}]`, visit);
    });
    return;
  }
  if (isRecord(value)) {
    for (const [key, child] of Object.entries(value)) {
      walkStringFields(
        child,
        fieldPath === '' ? key : `${fieldPath}.${key}`,
        visit,
      );
    }
  }
}

function parseNdjsonValues(
  text: string,
  file: string,
): { value: unknown; line: number }[] {
  const values: { value: unknown; line: number }[] = [];
  const lines = text.split('\n');
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index]?.trim() ?? '';
    if (line.length === 0) continue;
    let value: unknown;
    try {
      value = JSON.parse(line) as unknown;
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      throw new ExperimentCaptureExportError(
        `${file}:${String(index + 1)}: invalid JSON (${reason})`,
      );
    }
    values.push({ value, line: index + 1 });
  }
  return values;
}

/**
 * Fail-closed scan of capture wire files: throws if any string field matches a
 * sensitive path or credential pattern. Nothing is rewritten here.
 */
export function assertExperimentCaptureDeidentified(
  files: readonly ExperimentCaptureScanFile[],
): void {
  const violations: string[] = [];
  for (const file of files) {
    const entries =
      file.format === 'ndjson'
        ? parseNdjsonValues(file.text, file.file)
        : [
            {
              value: (() => {
                try {
                  return JSON.parse(file.text) as unknown;
                } catch (error) {
                  const reason =
                    error instanceof Error ? error.message : String(error);
                  throw new ExperimentCaptureExportError(
                    `${file.file}: invalid JSON (${reason})`,
                  );
                }
              })(),
              line: 1,
            },
          ];
    for (const entry of entries) {
      walkStringFields(entry.value, '', (stringValue, fieldPath) => {
        const pattern = scanExperimentSensitiveValue(stringValue);
        if (pattern !== null) {
          violations.push(
            `${file.file}:${String(entry.line)}:${fieldPath}: sensitive content (${pattern})`,
          );
        }
      });
    }
  }
  if (violations.length > 0) {
    const first = violations[0] ?? 'sensitive content';
    const suffix =
      violations.length > 1 ? ` (+${String(violations.length - 1)} more)` : '';
    throw new ExperimentCaptureExportError(`${first}${suffix}`);
  }
}

interface ParsedTasks {
  corpusId: string;
  corpusManifestSha256: string;
  taskIds: ReadonlySet<string>;
}

function parseTasksForExport(
  tasksDocument: unknown,
  label = 'tasks.json',
): ParsedTasks {
  if (!isRecord(tasksDocument)) {
    throw new ExperimentCaptureExportError(`${label}: expected a JSON object`);
  }
  const corpus = tasksDocument.corpus;
  if (!isRecord(corpus)) {
    throw new ExperimentCaptureExportError(
      `${label}.corpus: expected an object`,
    );
  }
  const corpusId = corpus.corpusId;
  if (
    typeof corpusId !== 'string' ||
    corpusId.length === 0 ||
    corpusId.length > 64
  ) {
    throw new ExperimentCaptureExportError(
      `${label}.corpus.corpusId: expected a 1-64 character string`,
    );
  }
  const rawFiles = corpus.files;
  if (!Array.isArray(rawFiles)) {
    throw new ExperimentCaptureExportError(
      `${label}.corpus.files: expected an array`,
    );
  }
  const files: { path: string; sha256: string; bytes: number }[] = [];
  rawFiles.forEach((rawFile: unknown, index) => {
    if (!isRecord(rawFile)) {
      throw new ExperimentCaptureExportError(
        `${label}.corpus.files[${String(index)}]: expected an object`,
      );
    }
    const path = rawFile.path;
    const sha256 = rawFile.sha256;
    const bytes = rawFile.bytes;
    if (typeof path !== 'string' || path.length === 0) {
      throw new ExperimentCaptureExportError(
        `${label}.corpus.files[${String(index)}].path: expected a non-empty string`,
      );
    }
    if (typeof sha256 !== 'string' || !/^[0-9a-f]{64}$/.test(sha256)) {
      throw new ExperimentCaptureExportError(
        `${label}.corpus.files[${String(index)}].sha256: expected 64 lowercase hex`,
      );
    }
    if (
      typeof bytes !== 'number' ||
      !Number.isSafeInteger(bytes) ||
      bytes < 0
    ) {
      throw new ExperimentCaptureExportError(
        `${label}.corpus.files[${String(index)}].bytes: expected a non-negative integer`,
      );
    }
    files.push({ path, sha256, bytes });
  });
  files.sort((left, right) =>
    left.path < right.path ? -1 : left.path > right.path ? 1 : 0,
  );
  const taskIds = new Set<string>();
  const rawTasks = tasksDocument.tasks;
  if (Array.isArray(rawTasks)) {
    rawTasks.forEach((rawTask: unknown, index) => {
      if (!isRecord(rawTask)) return;
      const taskId = rawTask.taskId;
      if (typeof taskId !== 'string' || !/^t[0-9]{2}$/.test(taskId)) {
        throw new ExperimentCaptureExportError(
          `${label}.tasks[${String(index)}].taskId: expected tNN`,
        );
      }
      if (taskIds.has(taskId)) {
        throw new ExperimentCaptureExportError(
          `${label}.tasks: duplicate taskId "${taskId}"`,
        );
      }
      taskIds.add(taskId);
    });
  }
  return {
    corpusId,
    corpusManifestSha256: createHash('sha256')
      .update(JSON.stringify(files), 'utf8')
      .digest('hex'),
    taskIds,
  };
}

/** Derive `corpusId` and `corpusManifestSha256` from tasks.json. */
export function deriveExperimentCaptureCorpus(
  tasksDocument: unknown,
  label = 'tasks.json',
): { corpusId: string; corpusManifestSha256: string } {
  const parsed = parseTasksForExport(tasksDocument, label);
  return {
    corpusId: parsed.corpusId,
    corpusManifestSha256: parsed.corpusManifestSha256,
  };
}

const CAPTURE_KEYS = [
  'schemaVersion',
  'protocolId',
  'protocolVersion',
  'datasetVersion',
  'evidenceKind',
  'variantId',
  'harnessVersion',
  'repetition',
  'orderIndex',
  'environment',
  'attempts',
  'notRun',
] as const;

const ENVIRONMENT_KEYS = [
  'softwareCommit',
  'dirty',
  'platform',
  'nodeVersion',
  'electronVersion',
  'provider',
  'modelId',
  'endpointOrigin',
  'corpusId',
  'corpusManifestSha256',
] as const;

const ATTEMPT_KEYS = [
  'attemptId',
  'taskId',
  'variantId',
  'repetition',
  'orderIndex',
  'runId',
  'status',
] as const;

const ATTEMPT_ID_PATTERN = /^[a-z0-9][a-z0-9-]{1,63}$/;
const TASK_ID_PATTERN = /^t[0-9]{2}$/;

function failManifest(message: string): never {
  throw new ExperimentCaptureExportError(`capture.json: ${message}`);
}

function assertExactKeys(
  value: Record<string, unknown>,
  allowed: readonly string[],
  label: string,
): void {
  for (const key of Object.keys(value)) {
    if (!allowed.includes(key)) {
      failManifest(`${label}: unknown field "${key}"`);
    }
  }
  for (const key of allowed) {
    if (!Object.prototype.hasOwnProperty.call(value, key)) {
      failManifest(`${label}: missing field "${key}"`);
    }
  }
}

function assertBoundedString(
  value: unknown,
  label: string,
  min: number,
  max: number,
  pattern?: RegExp,
): asserts value is string {
  if (typeof value !== 'string') {
    failManifest(`${label}: expected a string`);
  }
  if (value.length < min || value.length > max) {
    failManifest(`${label}: length must be ${String(min)}-${String(max)}`);
  }
  if (pattern !== undefined && !pattern.test(value)) {
    failManifest(`${label}: has an invalid format`);
  }
}

function assertIntegerRange(
  value: unknown,
  label: string,
  min: number,
  max: number,
): asserts value is number {
  if (
    typeof value !== 'number' ||
    !Number.isSafeInteger(value) ||
    value < min ||
    value > max
  ) {
    failManifest(
      `${label}: expected an integer in ${String(min)}-${String(max)}`,
    );
  }
}

/** Validate a capture manifest against the frozen M5-A strict shape. */
export function validateExperimentCaptureManifest(
  value: unknown,
  label = 'capture.json',
): ExperimentCaptureManifest {
  if (!isRecord(value)) {
    throw new ExperimentCaptureExportError(`${label}: expected an object`);
  }
  assertExactKeys(value, CAPTURE_KEYS, label);
  if (value.schemaVersion !== EXPERIMENT_CAPTURE_SCHEMA_VERSION) {
    failManifest(
      `${label}.schemaVersion: expected ${String(EXPERIMENT_CAPTURE_SCHEMA_VERSION)}`,
    );
  }
  if (value.protocolId !== EXPERIMENT_PROTOCOL_ID) {
    failManifest(`${label}.protocolId: expected "${EXPERIMENT_PROTOCOL_ID}"`);
  }
  assertIntegerRange(
    value.protocolVersion,
    `${label}.protocolVersion`,
    1,
    Number.MAX_SAFE_INTEGER,
  );
  assertIntegerRange(
    value.datasetVersion,
    `${label}.datasetVersion`,
    1,
    Number.MAX_SAFE_INTEGER,
  );
  if (
    typeof value.evidenceKind !== 'string' ||
    !(EXPERIMENT_EVIDENCE_KINDS as readonly string[]).includes(
      value.evidenceKind,
    )
  ) {
    failManifest(`${label}.evidenceKind: invalid evidence kind`);
  }
  if (
    typeof value.variantId !== 'string' ||
    !(EXPERIMENT_VARIANT_IDS as readonly string[]).includes(value.variantId)
  ) {
    failManifest(`${label}.variantId: invalid variant id`);
  }
  const variantId = value.variantId as ExperimentVariantId;
  assertBoundedString(value.harnessVersion, `${label}.harnessVersion`, 1, 32);
  assertIntegerRange(value.repetition, `${label}.repetition`, 1, 3);
  assertIntegerRange(value.orderIndex, `${label}.orderIndex`, 1, 72);

  const environment = value.environment;
  if (!isRecord(environment)) {
    failManifest(`${label}.environment: expected an object`);
  }
  assertExactKeys(environment, ENVIRONMENT_KEYS, `${label}.environment`);
  assertBoundedString(
    environment.softwareCommit,
    `${label}.environment.softwareCommit`,
    40,
    40,
    /^[0-9a-f]{40}$/,
  );
  if (typeof environment.dirty !== 'boolean') {
    failManifest(`${label}.environment.dirty: expected a boolean`);
  }
  assertBoundedString(
    environment.platform,
    `${label}.environment.platform`,
    1,
    64,
  );
  assertBoundedString(
    environment.nodeVersion,
    `${label}.environment.nodeVersion`,
    1,
    32,
  );
  assertBoundedString(
    environment.electronVersion,
    `${label}.environment.electronVersion`,
    1,
    32,
  );
  assertBoundedString(
    environment.provider,
    `${label}.environment.provider`,
    1,
    64,
  );
  assertBoundedString(
    environment.modelId,
    `${label}.environment.modelId`,
    1,
    128,
  );
  assertBoundedString(
    environment.endpointOrigin,
    `${label}.environment.endpointOrigin`,
    1,
    512,
    /^https:\/\/[^/?#@]+$/,
  );
  assertBoundedString(
    environment.corpusId,
    `${label}.environment.corpusId`,
    1,
    64,
  );
  assertBoundedString(
    environment.corpusManifestSha256,
    `${label}.environment.corpusManifestSha256`,
    64,
    64,
    /^[0-9a-f]{64}$/,
  );

  const rawAttempts = value.attempts;
  if (!Array.isArray(rawAttempts) || rawAttempts.length === 0) {
    failManifest(`${label}.attempts: expected a non-empty array`);
  }
  const attemptIds = new Set<string>();
  const runIds = new Set<string>();
  rawAttempts.forEach((rawAttempt: unknown, index) => {
    const path = `${label}.attempts[${String(index)}]`;
    if (!isRecord(rawAttempt)) failManifest(`${path}: expected an object`);
    assertExactKeys(rawAttempt, ATTEMPT_KEYS, path);
    assertBoundedString(
      rawAttempt.attemptId,
      `${path}.attemptId`,
      1,
      64,
      ATTEMPT_ID_PATTERN,
    );
    if (attemptIds.has(rawAttempt.attemptId)) {
      failManifest(`${path}.attemptId: duplicate attemptId`);
    }
    attemptIds.add(rawAttempt.attemptId);
    assertBoundedString(
      rawAttempt.taskId,
      `${path}.taskId`,
      3,
      3,
      TASK_ID_PATTERN,
    );
    if (rawAttempt.variantId !== variantId) {
      failManifest(`${path}.variantId: must match the capture variantId`);
    }
    assertIntegerRange(rawAttempt.repetition, `${path}.repetition`, 1, 3);
    assertIntegerRange(rawAttempt.orderIndex, `${path}.orderIndex`, 1, 72);
    const runId = rawAttempt.runId;
    if (runId !== null) {
      assertBoundedString(runId, `${path}.runId`, 1, 512);
      if (runIds.has(runId)) failManifest(`${path}.runId: duplicate runId`);
      runIds.add(runId);
    }
    if (rawAttempt.status !== 'registered') {
      failManifest(`${path}.status: expected "registered"`);
    }
  });

  const rawNotRun = value.notRun;
  if (!Array.isArray(rawNotRun)) {
    failManifest(`${label}.notRun: expected an array`);
  }
  const notRunIds = new Set<string>();
  rawNotRun.forEach((rawEntry: unknown, index) => {
    const path = `${label}.notRun[${String(index)}]`;
    if (!isRecord(rawEntry)) failManifest(`${path}: expected an object`);
    for (const key of Object.keys(rawEntry)) {
      if (key !== 'attemptId' && key !== 'reason' && key !== 'note') {
        failManifest(`${path}: unknown field "${key}"`);
      }
    }
    assertBoundedString(
      rawEntry.attemptId,
      `${path}.attemptId`,
      1,
      64,
      ATTEMPT_ID_PATTERN,
    );
    if (notRunIds.has(rawEntry.attemptId)) {
      failManifest(`${path}.attemptId: duplicate notRun entry`);
    }
    notRunIds.add(rawEntry.attemptId);
    if (
      typeof rawEntry.reason !== 'string' ||
      !(EXPERIMENT_NOT_RUN_REASONS as readonly string[]).includes(
        rawEntry.reason,
      )
    ) {
      failManifest(`${path}.reason: invalid not_run reason`);
    }
    if (rawEntry.note !== undefined) {
      assertBoundedString(rawEntry.note, `${path}.note`, 0, 512);
    }
  });

  for (const attempt of rawAttempts) {
    const record = attempt as ExperimentAttemptRegistration;
    if (record.runId === null && !notRunIds.has(record.attemptId)) {
      failManifest(
        `${label}.attempts: attempt "${record.attemptId}" has no run and no notRun record`,
      );
    }
    if (record.runId !== null && notRunIds.has(record.attemptId)) {
      failManifest(
        `${label}.notRun: attempt "${record.attemptId}" has runId but is marked not_run`,
      );
    }
  }
  for (const entry of rawNotRun) {
    const notRun = entry as ExperimentNotRunEntry;
    if (!attemptIds.has(notRun.attemptId)) {
      failManifest(
        `${label}.notRun: attemptId "${notRun.attemptId}" is not registered`,
      );
    }
  }
  return value as unknown as ExperimentCaptureManifest;
}

function ndjsonText(records: readonly unknown[]): string {
  return (
    records.map((record) => JSON.stringify(record)).join('\n') +
    (records.length > 0 ? '\n' : '')
  );
}

function validateJournalRecords(
  records: readonly unknown[],
  label: string,
): RunJournalRecord[] {
  const output: RunJournalRecord[] = [];
  records.forEach((record, index) => {
    const parsed = RunJournalRecordSchema.safeParse(record);
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      throw new ExperimentCaptureExportError(
        `${label}:${String(index + 1)}: ${issue?.message ?? 'invalid journal record'}`,
      );
    }
    output.push(parsed.data);
  });
  return output;
}

function validateRunEvents(
  events: readonly unknown[],
  label: string,
): RunEvent[] {
  const output: RunEvent[] = [];
  events.forEach((event, index) => {
    const parsed = RunEventSchema.safeParse(event);
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      throw new ExperimentCaptureExportError(
        `${label}:${String(index + 1)}: ${issue?.message ?? 'invalid run event'}`,
      );
    }
    output.push(parsed.data);
  });
  return output;
}

export interface BuildExperimentCaptureInput {
  journalRecords: readonly RunJournalRecord[];
  events: readonly RunEvent[];
  tasksDocument: unknown;
  metadata: ExperimentCaptureMetadata;
  sensitiveRoots?: readonly string[];
}

/**
 * Build a de-identified capture artifact from raw records, events, tasks and
 * capture metadata. Validation and the de-identification scan are fail-closed.
 */
export function buildExperimentCaptureArtifact(
  input: BuildExperimentCaptureInput,
): ExperimentCaptureArtifact {
  const tasks = parseTasksForExport(input.tasksDocument, 'tasks.json');
  const metadata = input.metadata;
  if (
    metadata.environment.corpusId !== undefined &&
    metadata.environment.corpusId !== tasks.corpusId
  ) {
    throw new ExperimentCaptureExportError(
      `capture metadata environment.corpusId "${metadata.environment.corpusId}" does not match tasks.json corpusId "${tasks.corpusId}"`,
    );
  }
  if (
    metadata.environment.corpusManifestSha256 !== undefined &&
    metadata.environment.corpusManifestSha256 !== tasks.corpusManifestSha256
  ) {
    throw new ExperimentCaptureExportError(
      'capture metadata environment.corpusManifestSha256 does not match the manifest derived from tasks.json',
    );
  }
  const environment: ExperimentCaptureEnvironmentWithCorpus = {
    softwareCommit: metadata.environment.softwareCommit,
    dirty: metadata.environment.dirty,
    platform: metadata.environment.platform,
    nodeVersion: metadata.environment.nodeVersion,
    electronVersion: metadata.environment.electronVersion,
    provider: metadata.environment.provider,
    modelId: metadata.environment.modelId,
    endpointOrigin: metadata.environment.endpointOrigin,
    corpusId: tasks.corpusId,
    corpusManifestSha256: tasks.corpusManifestSha256,
  };
  const rawCapture: ExperimentCaptureManifest = {
    schemaVersion: EXPERIMENT_CAPTURE_SCHEMA_VERSION,
    protocolId: EXPERIMENT_PROTOCOL_ID,
    protocolVersion: metadata.protocolVersion ?? EXPERIMENT_PROTOCOL_VERSION,
    datasetVersion: metadata.datasetVersion ?? EXPERIMENT_DATASET_VERSION,
    evidenceKind: metadata.evidenceKind,
    variantId: metadata.variantId,
    harnessVersion: metadata.harnessVersion,
    repetition: metadata.repetition,
    orderIndex: metadata.orderIndex,
    environment,
    attempts: [...metadata.attempts],
    notRun: [...(metadata.notRun ?? [])],
  };
  const attemptRunIds = new Set(
    rawCapture.attempts
      .map((attempt) => attempt.runId)
      .filter((runId): runId is string => runId !== null),
  );
  for (const attempt of rawCapture.attempts) {
    if (tasks.taskIds.size > 0 && !tasks.taskIds.has(attempt.taskId)) {
      throw new ExperimentCaptureExportError(
        `capture metadata attempt "${attempt.attemptId}" references unknown taskId "${attempt.taskId}"`,
      );
    }
  }
  const options: ExperimentRedactionOptions = {
    sensitiveRoots: input.sensitiveRoots ?? [],
  };
  const capture = redactExperimentValue(rawCapture, options);
  const journalRecords = input.journalRecords
    .filter((record) => attemptRunIds.has(record.runId))
    .map((record) => redactExperimentValue(record, options));
  const events = input.events
    .filter((event) => attemptRunIds.has(event.runId))
    .map((event) => redactExperimentValue(event, options));

  const captureText = `${JSON.stringify(capture, null, 2)}\n`;
  const journalText = ndjsonText(journalRecords);
  const eventsText = ndjsonText(events);
  const scanFiles: ExperimentCaptureScanFile[] = [
    { file: 'capture.json', text: captureText, format: 'json' },
    { file: 'journal.ndjson', text: journalText, format: 'ndjson' },
    { file: 'events.ndjson', text: eventsText, format: 'ndjson' },
  ];
  assertExperimentCaptureDeidentified(scanFiles);

  const manifest = validateExperimentCaptureManifest(capture);
  const validatedJournal = validateJournalRecords(
    journalRecords,
    'journal.ndjson',
  );
  const validatedEvents = validateRunEvents(events, 'events.ndjson');
  const acceptedRunIds = new Set(
    validatedJournal
      .filter((record) => record.kind === 'accept')
      .map((record) => record.runId),
  );
  for (const attempt of manifest.attempts) {
    if (attempt.runId !== null && !acceptedRunIds.has(attempt.runId)) {
      throw new ExperimentCaptureExportError(
        `no journal accept record for runId "${attempt.runId}"`,
      );
    }
  }

  return {
    capture: manifest,
    journalRecords: validatedJournal,
    events: validatedEvents,
    files: {
      'capture.json': captureText,
      'journal.ndjson': journalText,
      'events.ndjson': eventsText,
    },
  };
}

export interface ExportExperimentCaptureInput {
  journal: Pick<RunJournal, 'listRecords'>;
  manager: Pick<RunManager, 'getRunEventsSnapshot'>;
  tasksDocument: unknown;
  metadata: ExperimentCaptureMetadata;
  runIds?: readonly string[];
  sensitiveRoots?: readonly string[];
}

/**
 * Collect retained journal records and event snapshots for registered runs,
 * then build a de-identified capture artifact.
 */
export function exportExperimentCapture(
  input: ExportExperimentCaptureInput,
): ExperimentCaptureArtifact {
  const requestedRunIds =
    input.runIds !== undefined
      ? [...new Set(input.runIds)]
      : [
          ...new Set(
            input.metadata.attempts
              .map((attempt) => attempt.runId)
              .filter((runId): runId is string => runId !== null),
          ),
        ];
  const runIdSet = new Set(requestedRunIds);
  const journalRecords = input.journal
    .listRecords()
    .filter((record) => runIdSet.has(record.runId));
  const events: RunEvent[] = [];
  for (const runId of requestedRunIds) {
    const snapshot = input.manager.getRunEventsSnapshot(runId);
    if (snapshot === null) {
      throw new ExperimentCaptureExportError(
        `run "${runId}" events are unavailable in the RunManager`,
      );
    }
    events.push(...snapshot);
  }
  events.sort((left, right) => {
    if (left.runId < right.runId) return -1;
    if (left.runId > right.runId) return 1;
    return left.seq - right.seq;
  });
  return buildExperimentCaptureArtifact({
    journalRecords,
    events,
    tasksDocument: input.tasksDocument,
    metadata: input.metadata,
    sensitiveRoots: input.sensitiveRoots,
  });
}
