import { z } from 'zod';

/**
 * Shared preflight and runtime diagnostic contract for the Pi execution host.
 *
 * All user-facing diagnostics are built from fixed Chinese templates covering
 * the four primary provider failure modes (missing credentials, unreachable
 * model/endpoint, timeout, rate limit) plus a safe fallback. Raw provider error
 * messages, API keys, HTTP authorization headers, local absolute paths, and
 * raw stack frames never cross into user-facing copy.
 */

export const EXECUTOR_DIAGNOSTIC_CATEGORIES = [
  'missing_credentials',
  'model_unreachable',
  'timeout',
  'rate_limited',
  'runtime_error',
] as const;

export const ExecutorDiagnosticCategorySchema = z.enum(
  EXECUTOR_DIAGNOSTIC_CATEGORIES,
);

export type ExecutorDiagnosticCategory = z.infer<
  typeof ExecutorDiagnosticCategorySchema
>;

export const ExecutorDiagnosticSchema = z
  .object({
    category: ExecutorDiagnosticCategorySchema,
    summary: z.string().min(1).max(240),
    nextStep: z.string().min(1).max(240),
  })
  .strict();

export type ExecutorDiagnostic = z.infer<typeof ExecutorDiagnosticSchema>;

export const DIAGNOSTIC_CATEGORY_LABELS: Readonly<
  Record<ExecutorDiagnosticCategory, string>
> = Object.freeze({
  missing_credentials: '缺少凭据',
  model_unreachable: '模型不可达',
  timeout: '请求超时',
  rate_limited: '请求限流',
  runtime_error: '运行异常',
});

const SAFE_ENV_VAR_NAME = /^[A-Za-z_][A-Za-z0-9_]{0,127}$/;
const MAX_DIAGNOSTIC_TEXT_LENGTH = 240;

function isAsciiDigit(code: number): boolean {
  return code >= 48 && code <= 57;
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
  // Require at least one letter, dot, or path separator so pure timestamps like (10:20:30) do not match.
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
  const trimmedEnd = line.trimEnd();
  return endsWithLocationLineCol(trimmedEnd.slice(start + 3).trimStart());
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

/**
 * Single-pass O(n) finder for inline JS/Node stack frames (e.g.
 * `at fnName (file.ts:10:5)` or `at C:\app\file.ts:10:5`). Never backtracks
 * across repeated `(` characters.
 */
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

    // Case 1: bare path location `at /path/file.ts:10:5` or `at C:\file.ts:10:5` or `at file:///...`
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

    // Case 2: `at fnName (file.ts:10:5)`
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

function redactStackFrames(value: string, replacement: string): string {
  const lines = value.split('\n');
  const outLines: string[] = [];
  for (const rawLine of lines) {
    const line = rawLine.endsWith('\r') ? rawLine.slice(0, -1) : rawLine;
    if (isStackFrameLine(line)) {
      if (replacement.length > 0) outLines.push(replacement);
      continue;
    }
    const spans = findInlineStackFrameSpans(line);
    if (spans.length === 0) {
      outLines.push(line);
      continue;
    }
    let rebuilt = '';
    let cursor = 0;
    for (const [start, end] of spans) {
      rebuilt += line.slice(cursor, start);
      rebuilt += replacement;
      cursor = end;
    }
    rebuilt += line.slice(cursor);
    outLines.push(rebuilt);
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

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function isAsciiAlpha(code: number): boolean {
  return (code >= 65 && code <= 90) || (code >= 97 && code <= 122);
}

function isWordChar(code: number): boolean {
  return isAsciiAlpha(code) || (code >= 48 && code <= 57) || code === 95;
}

function isSchemeTailChar(code: number): boolean {
  return (
    isAsciiAlpha(code) ||
    (code >= 48 && code <= 57) ||
    code === 43 ||
    code === 45 ||
    code === 46
  );
}

const URL_AUTHORITY_DELIMITER = /[/?#@\s]/;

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

function findUrlUserinfoSpans(value: string): [number, number][] {
  const spans: [number, number][] = [];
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

function redactUrlUserinfo(value: string): string {
  const spans = findUrlUserinfoSpans(value);
  if (spans.length === 0) return value;
  let output = '';
  let cursor = 0;
  for (const [start, end] of spans) {
    output += value.slice(cursor, start);
    output += '[已脱敏]';
    cursor = end;
  }
  output += value.slice(cursor);
  return output;
}

function hasUnredactedUrlUserinfo(value: string): boolean {
  for (const [start] of findUrlUserinfoSpans(value)) {
    if (
      !value.startsWith('[已脱敏]', start) &&
      value.slice(start, start + 10).toUpperCase() !== '[REDACTED:'
    ) {
      return true;
    }
  }
  return false;
}

const DIAGNOSTIC_REDACTION_RULES: readonly (readonly [RegExp, string])[] = [
  [
    /-----BEGIN ([A-Z ]*)PRIVATE KEY-----[\s\S]*?-----END \1PRIVATE KEY-----/g,
    '[已脱敏]',
  ],
  [/-----BEGIN [A-Z ]*PRIVATE KEY-----/g, '[已脱敏]'],
  [/-----END [A-Z ]*PRIVATE KEY-----/g, '[已脱敏]'],
  [/\bBearer\s+[A-Za-z0-9._~+/=-]{6,}/gi, 'Bearer [已脱敏]'],
  [/\bBasic\s+[A-Za-z0-9+/=]{6,}/gi, 'Basic [已脱敏]'],
  [
    /\bAuthorization\b\s*:\s*(?!Bearer\b|Basic\b)(?:(?:Token|ApiKey|Api-Key|Key)\s+)?[^\s"',;]{4,}/gi,
    'Authorization: [已脱敏]',
  ],
  [/(^|[^A-Za-z0-9])sk-[`*_~]*[A-Za-z0-9_-]{6,}/gi, '$1[已脱敏]'],
  [
    /\b(?:gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|xox[baprs]-[A-Za-z0-9-]{10,}|AIza[0-9A-Za-z_-]{20,}|AKIA[0-9A-Z]{16}|glpat-[A-Za-z0-9_-]{20,}|npm_[A-Za-z0-9]{20,})/g,
    '[已脱敏]',
  ],
  [
    /([?&](?:key|api[_-]?key|token|access[_-]?token|secret|signature)=)([^\s"'&#,;]{4,})/gi,
    '$1[已脱敏]',
  ],
  [
    /(^|[^A-Za-z0-9_-])((?:[A-Za-z0-9]+[_-]){0,6}(?:api[_-]?key|apikey|access[_-]?token|refresh[_-]?token|auth[_-]?token|bearer[_-]?token|id[_-]?token|session[_-]?token|client[_-]?secret|secret[_-]?key|private[_-]?key|password|passwd)|(?:[A-Za-z0-9]+[_-]){1,6}(?:token|secret))\b(["']?\s*[:=]\s*)(["']?)([^\s"'&,;]{4,})\4/gi,
    '$1$2$3$4[已脱敏]$4',
  ],
  [/file:\/\/\/[^\s"'<>|?*\r\n]+/gi, '[已脱敏路径]'],
  [
    /(^|[^A-Za-z0-9])%(?:USERPROFILE|HOMEPATH|APPDATA|LOCALAPPDATA|TEMP|TMP)%[\\/][^\s"'<>|?*\r\n]*/gi,
    '$1[已脱敏路径]',
  ],
  [/(^|\s)\$(?:HOME|USER)\/[^\s"'<>|?*\r\n]*/g, '$1[已脱敏路径]'],
  [/(^|\s)~\/[^\s"'<>|?*\r\n]*/g, '$1[已脱敏路径]'],
  [/\\\\\?\\UNC\\[^\s"'<>|?*\r\n]*/gi, '[已脱敏路径]'],
  [/\\\\\?\\[A-Za-z]:[\\/][^\s"'<>|?*\r\n]*/g, '[已脱敏路径]'],
  [/\\\\(?:\?|\.)\\[^\s"'<>|?*\r\n]*/g, '[已脱敏路径]'],
  [/\\\\[A-Za-z0-9._-]+\\[^\s"'<>|?\r\n]*/g, '[已脱敏路径]'],
  [/(^|[^A-Za-z0-9])[A-Za-z]:[\\/][^\s"'<>|?*\r\n]*/g, '$1[已脱敏路径]'],
  [
    /(^|[^A-Za-z0-9_/.-])\/(?:Users|home|tmp|var|etc|opt|mnt|root|private|srv|Volumes|proc|sys|dev)(?:\/[^\s"'<>|?*\r\n]*)*/g,
    '$1[已脱敏路径]',
  ],
];

const DIAGNOSTIC_LEAK_CHECKS: readonly {
  name: string;
  test: (value: string) => boolean;
}[] = [
  {
    name: 'credential-pem',
    test: (value) => /-----BEGIN [A-Z ]*PRIVATE KEY-----/.test(value),
  },
  {
    name: 'credential-bearer',
    test: (value) =>
      /\bBearer\s+(?!\[已脱敏\]|\[REDACTED:)[A-Za-z0-9._~+/=-]{6,}/i.test(
        value,
      ),
  },
  {
    name: 'credential-basic',
    test: (value) =>
      /\bBasic\s+(?!\[已脱敏\]|\[REDACTED:)[A-Za-z0-9+/=]{6,}/i.test(value),
  },
  {
    name: 'credential-authorization',
    test: (value) =>
      /\bAuthorization\b\s*:\s*(?!Bearer|Basic|\[已脱敏\]|\[REDACTED:)[^\s"',;]{4,}/i.test(
        value,
      ),
  },
  {
    name: 'credential-sk',
    test: (value) =>
      /(?:^|[^A-Za-z0-9])sk-[`*_~]*[A-Za-z0-9_-]{6,}/i.test(value),
  },
  {
    name: 'credential-token',
    test: (value) =>
      /\b(?:gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|xox[baprs]-[A-Za-z0-9-]{10,}|AIza[0-9A-Za-z_-]{20,}|AKIA[0-9A-Z]{16}|glpat-[A-Za-z0-9_-]{20,}|npm_[A-Za-z0-9]{20,})/.test(
        value,
      ),
  },
  {
    name: 'credential-query',
    test: (value) =>
      /[?&](?:key|api[_-]?key|token|access[_-]?token|secret|signature)=(?!\[已脱敏\]|\[REDACTED:)[^\s"'&#,;]{4,}/i.test(
        value,
      ),
  },
  {
    name: 'credential-assignment',
    test: (value) =>
      /(?:^|[^A-Za-z0-9_-])(?:(?:[A-Za-z0-9]+[_-]){0,6}(?:api[_-]?key|apikey|access[_-]?token|refresh[_-]?token|auth[_-]?token|bearer[_-]?token|id[_-]?token|session[_-]?token|client[_-]?secret|secret[_-]?key|private[_-]?key|password|passwd)|(?:[A-Za-z0-9]+[_-]){1,6}(?:token|secret))\b["']?\s*[:=]\s*["']?(?!\[已脱敏\]|\[REDACTED:)[^\s"'&,;]{4,}/i.test(
        value,
      ),
  },
  {
    name: 'credential-url-userinfo',
    test: (value) => hasUnredactedUrlUserinfo(value),
  },
  {
    name: 'stack-trace',
    test: (value) => hasStackFrame(value),
  },
  {
    name: 'windows-absolute-path',
    test: (value) => /(?:^|[^A-Za-z0-9])[A-Za-z]:[\\/]/.test(value),
  },
  {
    name: 'unc-or-extended-path',
    test: (value) =>
      value.includes('\\\\?\\') ||
      value.includes('\\\\.\\') ||
      /\\\\[A-Za-z0-9._-]+\\/.test(value),
  },
  {
    name: 'posix-absolute-path',
    test: (value) =>
      /(?:^|[^A-Za-z0-9_/.-])\/(?:Users|home|tmp|var|etc|opt|mnt|root|private|srv|Volumes|proc|sys|dev)\//.test(
        value,
      ),
  },
  {
    name: 'user-home-path',
    test: (value) =>
      /(?:^|\s)(?:~\/|\$(?:HOME|USER)\/|%(?:USERPROFILE|HOMEPATH|APPDATA|LOCALAPPDATA|TEMP|TMP)%[\\/])/i.test(
        value,
      ),
  },
  {
    name: 'file-url',
    test: (value) => /file:\/\/\//i.test(value),
  },
];

/**
 * Strips secrets, raw stack traces, and local absolute paths from arbitrary
 * diagnostic text before it can be persisted or rendered.
 */
export function sanitizeDiagnosticText(
  text: string,
  secretValues: readonly string[] = [],
  fallback = '操作失败，请检查配置后重试。',
): string {
  let output = text;
  const secrets = [...new Set(secretValues)]
    .filter((secret) => secret.length >= 4)
    .sort((left, right) => right.length - left.length);
  for (const secret of secrets) {
    output = output.replace(new RegExp(escapeRegExp(secret), 'g'), '[已脱敏]');
  }
  output = redactUrlUserinfo(output);
  output = redactStackFrames(output, '');
  for (const [pattern, replacement] of DIAGNOSTIC_REDACTION_RULES) {
    output = output.replace(pattern, replacement);
  }
  output = output.replace(/\s+/g, ' ').trim();
  if (output.length === 0) return fallback;
  if (output.length > MAX_DIAGNOSTIC_TEXT_LENGTH) {
    let cut = output.slice(0, MAX_DIAGNOSTIC_TEXT_LENGTH - 1);
    const lastOpen = cut.lastIndexOf('[');
    if (lastOpen !== -1 && lastOpen > cut.lastIndexOf(']')) {
      cut = cut.slice(0, lastOpen);
    }
    output = `${cut.replace(/[\s:=]+$/, '').trimEnd()}…`;
  }
  return findDiagnosticLeak(output, secrets) === null ? output : fallback;
}

/** Returns the first detected sensitive leak class in a string, or null. */
export function findDiagnosticLeak(
  text: string,
  secretValues: readonly string[] = [],
): string | null {
  for (const secret of secretValues) {
    if (secret.length >= 4 && text.includes(secret)) {
      return 'env-secret-value';
    }
  }
  for (const check of DIAGNOSTIC_LEAK_CHECKS) {
    if (check.test(text)) return check.name;
  }
  return null;
}

function safeEnvVarName(name: string | undefined): string | null {
  if (name === undefined) return null;
  const trimmed = name.trim();
  if (!SAFE_ENV_VAR_NAME.test(trimmed)) return null;
  if (findDiagnosticLeak(trimmed) !== null) return null;
  return trimmed;
}

export function buildPreflightMissingConfigDiagnostic(): ExecutorDiagnostic {
  return {
    category: 'missing_credentials',
    summary: '缺少模型运行时配置（Provider、模型 ID 或凭据环境变量名未设置）。',
    nextStep:
      '请在启动前设置 PIONEER_PI_PROVIDER_ID、PIONEER_PI_MODEL_ID、PIONEER_PI_API_KEY_ENV 及对应 API Key，然后重启应用。',
  };
}

export function buildPreflightMissingCredentialDiagnostic(
  apiKeyEnv?: string,
): ExecutorDiagnostic {
  const safeName = safeEnvVarName(apiKeyEnv);
  return {
    category: 'missing_credentials',
    summary:
      safeName === null
        ? '缺少凭据：指定的 API Key 环境变量未设置或为空。'
        : `缺少凭据：环境变量 ${safeName} 未设置或为空。`,
    nextStep:
      safeName === null
        ? '请在启动前导出有效的 API Key 环境变量，然后重启应用。'
        : `请在启动前导出环境变量 ${safeName}，然后重启应用。`,
  };
}

export function buildPreflightUnsupportedProviderDiagnostic(): ExecutorDiagnostic {
  return {
    category: 'model_unreachable',
    summary: '模型不可达：当前配置的 Provider 不在支持列表中。',
    nextStep:
      '请将 PIONEER_PI_PROVIDER_ID 设为受支持的 Provider（如 deepseek、openai、anthropic），然后重启应用。',
  };
}

export function buildPreflightInvalidEndpointDiagnostic(): ExecutorDiagnostic {
  return {
    category: 'model_unreachable',
    summary: '模型不可达：自定义端点地址格式无效或未使用 HTTPS。',
    nextStep:
      '请将 PIONEER_PI_ENDPOINT 改为有效的 https:// 端点地址（或清空以使用默认端点），然后重启应用。',
  };
}

export function buildMissingCredentialsDiagnostic(
  apiKeyEnv?: string,
): ExecutorDiagnostic {
  const safeName = safeEnvVarName(apiKeyEnv);
  return {
    category: 'missing_credentials',
    summary: '缺少凭据或 API Key 无效，模型服务拒绝了鉴权请求。',
    nextStep:
      safeName === null
        ? '请检查 API Key 环境变量是否有效且具备该模型权限，修正后重启应用重试。'
        : `请检查环境变量 ${safeName} 的值是否有效且具备该模型权限，修正后重启应用重试。`,
  };
}

export function buildModelUnreachableDiagnostic(): ExecutorDiagnostic {
  return {
    category: 'model_unreachable',
    summary: '模型不可达：无法连接到模型端点，或所选模型 ID 不存在。',
    nextStep:
      '请检查网络连接、代理设置，以及 PIONEER_PI_MODEL_ID 与 PIONEER_PI_ENDPOINT 配置后重试。',
  };
}

export function buildTimeoutDiagnostic(): ExecutorDiagnostic {
  return {
    category: 'timeout',
    summary: '请求超时：模型服务未在限定时间内返回完整响应。',
    nextStep:
      '请检查网络连通性与端点响应状态，稍后重试或缩小单次任务上下文范围。',
  };
}

export function buildRateLimitedDiagnostic(): ExecutorDiagnostic {
  return {
    category: 'rate_limited',
    summary: '请求触发限流（HTTP 429）或账户配额限制，当前调用被暂时拒绝。',
    nextStep: '请稍候片刻再重试，或检查账户并发配额与套餐额度后继续。',
  };
}

export function buildRuntimeFallbackDiagnostic(): ExecutorDiagnostic {
  return {
    category: 'runtime_error',
    summary: '模型运行异常，未能完成本次请求。',
    nextStep: '请在“设置 → 连接”核对执行器状态与服务可用性后重试。',
  };
}

export function formatExecutorDiagnosticReason(
  diagnostic: ExecutorDiagnostic,
): string {
  return `${diagnostic.summary} ${diagnostic.nextStep}`;
}

export function sanitizeExecutorDiagnostic(
  diagnostic: ExecutorDiagnostic,
  secretValues: readonly string[] = [],
): ExecutorDiagnostic {
  const fallback = buildRuntimeFallbackDiagnostic();
  return {
    category: diagnostic.category,
    summary: sanitizeDiagnosticText(
      diagnostic.summary,
      secretValues,
      fallback.summary,
    ),
    nextStep: sanitizeDiagnosticText(
      diagnostic.nextStep,
      secretValues,
      fallback.nextStep,
    ),
  };
}

interface ExtractedErrorSignals {
  statuses: number[];
  codes: string[];
  names: string[];
  messages: string[];
}

function readNumericStatus(candidate: Record<string, unknown>): number[] {
  const found: number[] = [];
  for (const key of ['status', 'statusCode', 'httpStatus']) {
    const value = candidate[key];
    if (typeof value === 'number' && Number.isInteger(value)) {
      found.push(value);
    }
  }
  const response = candidate.response;
  if (typeof response === 'object' && response !== null) {
    const responseRecord = response as Record<string, unknown>;
    if (
      typeof responseRecord.status === 'number' &&
      Number.isInteger(responseRecord.status)
    ) {
      found.push(responseRecord.status);
    }
  }
  return found;
}

function collectErrorSignals(
  error: unknown,
  signals: ExtractedErrorSignals,
  depth = 0,
  visited = new Set<unknown>(),
): void {
  if (depth > 5 || error === null || error === undefined) return;
  if (typeof error === 'string') {
    signals.messages.push(error);
    return;
  }
  if (typeof error !== 'object') return;
  if (visited.has(error)) return;
  visited.add(error);

  const record = error as Record<string, unknown>;
  signals.statuses.push(...readNumericStatus(record));
  if (typeof record.code === 'string') signals.codes.push(record.code);
  if (typeof record.name === 'string') signals.names.push(record.name);
  if (typeof record.message === 'string') signals.messages.push(record.message);
  if (typeof record.errorMessage === 'string') {
    signals.messages.push(record.errorMessage);
  }
  if (record.error !== undefined) {
    collectErrorSignals(record.error, signals, depth + 1, visited);
  }
  if (record.cause !== undefined) {
    collectErrorSignals(record.cause, signals, depth + 1, visited);
  }
}

const TIMEOUT_ERROR_CODES = new Set([
  'ETIMEDOUT',
  'ESOCKETTIMEDOUT',
  'UND_ERR_CONNECT_TIMEOUT',
  'UND_ERR_HEADERS_TIMEOUT',
  'UND_ERR_BODY_TIMEOUT',
  'ABORT_ERR',
]);

const UNREACHABLE_ERROR_CODES = new Set([
  'ECONNREFUSED',
  'ECONNRESET',
  'ENOTFOUND',
  'EAI_AGAIN',
  'EHOSTUNREACH',
  'ENETUNREACH',
  'EPIPE',
  'UND_ERR_SOCKET',
  'ERR_INVALID_URL',
  'DEPTH_ZERO_SELF_SIGNED_CERT',
  'UNABLE_TO_VERIFY_LEAF_SIGNATURE',
]);

/**
 * Classifies a runtime provider/transport error into one of the four actionable
 * Chinese diagnostics without echoing any raw error details, secrets, paths, or
 * stack traces.
 */
export function classifyRuntimeError(
  error: unknown,
  options: { apiKeyEnv?: string; secretValues?: readonly string[] } = {},
): ExecutorDiagnostic {
  const signals: ExtractedErrorSignals = {
    statuses: [],
    codes: [],
    names: [],
    messages: [],
  };
  collectErrorSignals(error, signals);

  const combinedText = signals.messages.join(' ');
  const upperCodes = new Set(signals.codes.map((code) => code.toUpperCase()));
  const namesLower = signals.names.map((name) => name.toLowerCase());

  // Phase 1: Structured HTTP status codes take strict precedence over message heuristics.
  if (signals.statuses.includes(429)) {
    return sanitizeExecutorDiagnostic(
      buildRateLimitedDiagnostic(),
      options.secretValues,
    );
  }
  if (signals.statuses.includes(408) || signals.statuses.includes(504)) {
    return sanitizeExecutorDiagnostic(
      buildTimeoutDiagnostic(),
      options.secretValues,
    );
  }
  if (signals.statuses.includes(401) || signals.statuses.includes(403)) {
    return sanitizeExecutorDiagnostic(
      buildMissingCredentialsDiagnostic(options.apiKeyEnv),
      options.secretValues,
    );
  }
  if (
    signals.statuses.includes(404) ||
    signals.statuses.includes(502) ||
    signals.statuses.includes(503)
  ) {
    return sanitizeExecutorDiagnostic(
      buildModelUnreachableDiagnostic(),
      options.secretValues,
    );
  }

  // Phase 2: Structured error codes and error names (including plain AbortError / TimeoutError).
  if (
    [...upperCodes].some((code) => TIMEOUT_ERROR_CODES.has(code)) ||
    namesLower.includes('timeouterror') ||
    namesLower.includes('aborterror')
  ) {
    return sanitizeExecutorDiagnostic(
      buildTimeoutDiagnostic(),
      options.secretValues,
    );
  }
  if ([...upperCodes].some((code) => UNREACHABLE_ERROR_CODES.has(code))) {
    return sanitizeExecutorDiagnostic(
      buildModelUnreachableDiagnostic(),
      options.secretValues,
    );
  }

  // Phase 3: Message-level fallback heuristics.
  if (
    /\b429\b|rate[_\s-]?limit|too many requests|quota[_\s-]?exceeded|insufficient[_\s-]?quota|throttl|retry[-\s]?after/i.test(
      combinedText,
    )
  ) {
    return sanitizeExecutorDiagnostic(
      buildRateLimitedDiagnostic(),
      options.secretValues,
    );
  }
  if (
    /\b408\b|\b504\b|timed?\s*out|timeout|deadline\s*exceeded|request\s+took\s+too\s+long|gateway\s+timeout/i.test(
      combinedText,
    )
  ) {
    return sanitizeExecutorDiagnostic(
      buildTimeoutDiagnostic(),
      options.secretValues,
    );
  }
  if (
    /\b401\b|\b403\b|unauthorized|forbidden|invalid[_\s-]?api[_\s-]?key|incorrect[_\s-]?api[_\s-]?key|missing[_\s-]?(?:api[_\s-]?key|credentials?)|authentication[_\s-]?(?:failed|error|required)|invalid[_\s-]?auth|(?:x-)?api[_\s-]?key\s+(?:is\s+)?(?:missing|required|invalid|expired)/i.test(
      combinedText,
    )
  ) {
    return sanitizeExecutorDiagnostic(
      buildMissingCredentialsDiagnostic(options.apiKeyEnv),
      options.secretValues,
    );
  }
  if (
    /\b404\b|\b502\b|\b503\b|model[_\s-]?not[_\s-]?found|unknown[_\s-]?model|does\s+not\s+exist|fetch\s+failed|network|socket\s+hang\s+up|econnrefused|econnreset|enotfound|eai_again|unreachable|bad\s+gateway|service\s+unavailable|dns/i.test(
      combinedText,
    )
  ) {
    return sanitizeExecutorDiagnostic(
      buildModelUnreachableDiagnostic(),
      options.secretValues,
    );
  }

  return sanitizeExecutorDiagnostic(
    buildRuntimeFallbackDiagnostic(),
    options.secretValues,
  );
}
