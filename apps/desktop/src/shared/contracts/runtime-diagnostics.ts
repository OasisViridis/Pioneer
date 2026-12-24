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

const STACK_FRAME_LINE_PATTERN =
  /(?:^|\r?\n)[ \t]*at[ \t]+[^\r\n]+?(?:\([^\r\n)]*:\d+:\d+\)|:\d+:\d+)\)?/g;
const INLINE_STACK_FRAME_PATTERN =
  /\bat[ \t]+(?:new[ \t]+)?(?:[A-Za-z_$][\w$.<>]*[ \t]+\([^)\r\n]+:\d+:\d+\)|(?:file:\/\/\/|[A-Za-z]:[\\/]|\/)[^\s)\r\n]+:\d+:\d+)/g;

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
  [/\bBasic\s+[A-Za-z0-9+/=]{10,}/gi, 'Basic [已脱敏]'],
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
    /\b(x[_-]?api[_-]?key|api[_-]?key|apikey|access[_-]?token|refresh[_-]?token|auth[_-]?token|id[_-]?token|session[_-]?token|client[_-]?secret|secret[_-]?key|private[_-]?key|password|passwd)\b(["']?\s*[:=]\s*)(["']?)([^\s"'&,;]{4,})\3/gi,
    '$1$2$3[已脱敏]$3',
  ],
  [STACK_FRAME_LINE_PATTERN, ''],
  [INLINE_STACK_FRAME_PATTERN, ''],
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
      /\bBasic\s+(?!\[已脱敏\]|\[REDACTED:)[A-Za-z0-9+/=]{10,}/i.test(value),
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
    name: 'credential-assignment',
    test: (value) =>
      /\b(?:x[_-]?api[_-]?key|api[_-]?key|apikey|access[_-]?token|refresh[_-]?token|auth[_-]?token|id[_-]?token|session[_-]?token|client[_-]?secret|secret[_-]?key|private[_-]?key|password|passwd)\b["']?\s*[:=]\s*["']?(?!\[已脱敏\]|\[REDACTED:)[^\s"'&,;]{4,}/i.test(
        value,
      ),
  },
  {
    name: 'credential-url-userinfo',
    test: (value) => hasUnredactedUrlUserinfo(value),
  },
  {
    name: 'stack-trace',
    test: (value) =>
      /(?:^|\r?\n)[ \t]*at[ \t]+[^\r\n]+:\d+:\d+\)?/.test(value) ||
      /\bat[ \t]+(?:new[ \t]+)?[A-Za-z_$][\w$.<>]*[ \t]+\([^)\r\n]+:\d+:\d+\)/.test(
        value,
      ),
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
  for (const [pattern, replacement] of DIAGNOSTIC_REDACTION_RULES) {
    output = output.replace(pattern, replacement);
  }
  output = output.replace(/\s+/g, ' ').trim();
  if (output.length === 0) return fallback;
  if (output.length > MAX_DIAGNOSTIC_TEXT_LENGTH) {
    output = `${output.slice(0, MAX_DIAGNOSTIC_TEXT_LENGTH - 1)}…`;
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

  // 1. Rate limit / HTTP 429
  if (
    signals.statuses.includes(429) ||
    /\b429\b|rate[_\s-]?limit|too many requests|quota[_\s-]?exceeded|insufficient[_\s-]?quota|throttl|retry[-\s]?after/i.test(
      combinedText,
    )
  ) {
    return sanitizeExecutorDiagnostic(
      buildRateLimitedDiagnostic(),
      options.secretValues,
    );
  }

  // 2. Timeout / HTTP 408 / 504
  if (
    signals.statuses.includes(408) ||
    signals.statuses.includes(504) ||
    [...upperCodes].some((code) => TIMEOUT_ERROR_CODES.has(code)) ||
    namesLower.includes('timeouterror') ||
    /\b408\b|\b504\b|timed?\s*out|timeout|deadline\s*exceeded|request\s+took\s+too\s+long|gateway\s+timeout/i.test(
      combinedText,
    )
  ) {
    return sanitizeExecutorDiagnostic(
      buildTimeoutDiagnostic(),
      options.secretValues,
    );
  }

  // 3. Structured HTTP 401/403 takes precedence over message heuristics
  if (signals.statuses.includes(401) || signals.statuses.includes(403)) {
    return sanitizeExecutorDiagnostic(
      buildMissingCredentialsDiagnostic(options.apiKeyEnv),
      options.secretValues,
    );
  }

  // 4. Structured unreachable status/code (404/502/503 or transport code)
  if (
    signals.statuses.includes(404) ||
    signals.statuses.includes(502) ||
    signals.statuses.includes(503) ||
    [...upperCodes].some((code) => UNREACHABLE_ERROR_CODES.has(code))
  ) {
    return sanitizeExecutorDiagnostic(
      buildModelUnreachableDiagnostic(),
      options.secretValues,
    );
  }

  // 5. Missing credentials / invalid API key from message text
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

  // 6. Unreachable model / endpoint / network from message text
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
