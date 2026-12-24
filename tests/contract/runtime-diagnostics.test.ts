import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import {
  classifyPiRuntimeError,
  diagnosePiPreflight,
} from '../../apps/desktop/src/main/harness/pi-adapter';
import {
  assembleRunHost,
  resolveRunHostExecutorInfo,
} from '../../apps/desktop/src/main/run-host';
import { SettingsView } from '../../apps/desktop/src/renderer/components/SettingsView';
import type { UseSettingsResult } from '../../apps/desktop/src/renderer/hooks/use-settings';
import {
  DIAGNOSTIC_CATEGORY_LABELS,
  classifyRuntimeError,
  findDiagnosticLeak,
  sanitizeDiagnosticText,
  type ExecutorDiagnostic,
  type ExecutorDiagnosticCategory,
} from '../../apps/desktop/src/shared/contracts/runtime-diagnostics';
import {
  DEFAULT_SETTINGS_PREFERENCES,
  SettingsExecutorInfoSchema,
  type SettingsSnapshot,
} from '../../apps/desktop/src/shared/contracts/settings';

const DEVELOPMENT_GATE = {
  isPackaged: false,
  acceptanceRunScriptPath: null,
} as const;

const ENV_SECRET = 'pioneer_live_secret_9f8e7d6c5b4a';

const HOSTILE_LEAK_FRAGMENTS = [
  'sk-proj-1234567890abcdef',
  'Bearer super_secret_bearer_token_42',
  'Bearer abcdef',
  'Basic YWJjZGVm',
  'sk-abcdef',
  'x-api-key: raw_header_secret_99',
  'x_api_key=raw_underscore_secret_88',
  'OPENAI_API_KEY=abcd1234secret',
  'DEEPSEEK_API_KEY: efgh5678secret',
  'MY_ACCESS_TOKEN=ijkl9012secret',
  'https://api.example.com/v1?key=querysecret42&model=deepseek-chat',
  'Authorization: Token token_scheme_secret_77',
  ENV_SECRET,
  'C:\\Users\\Oasis\\AppData\\Local\\Pioneer\\secret.json',
  '/Users/oasis/private/key.pem',
  '/home/oasis/.config/pioneer/keys',
  '    at fetchModel (C:\\Users\\Oasis\\Pioneer\\pi-adapter.ts:214:19)',
  '    at async Object.start (/home/oasis/pioneer/run-host.ts:88:7)',
] as const;

const HOSTILE_BLOB = HOSTILE_LEAK_FRAGMENTS.join('\n');

function assertDiagnosticClean(
  diagnostic: ExecutorDiagnostic,
  secretValues: readonly string[] = [ENV_SECRET],
): void {
  const combined = `${diagnostic.summary}\n${diagnostic.nextStep}`;
  expect(findDiagnosticLeak(combined, secretValues)).toBeNull();
  for (const leak of [
    'sk-proj-1234567890abcdef',
    'super_secret_bearer_token_42',
    'Bearer abcdef',
    'Basic YWJjZGVm',
    'sk-abcdef',
    'raw_header_secret_99',
    'raw_underscore_secret_88',
    'abcd1234secret',
    'efgh5678secret',
    'ijkl9012secret',
    'querysecret42',
    'token_scheme_secret_77',
    ENV_SECRET,
    'C:\\Users\\Oasis',
    '/Users/oasis',
    '/home/oasis',
    'pi-adapter.ts:214:19',
    'run-host.ts:88:7',
  ]) {
    expect(combined).not.toContain(leak);
  }
  expect(diagnostic.summary.trim().length).toBeGreaterThan(0);
  expect(diagnostic.nextStep.trim().length).toBeGreaterThan(0);
}

function makeSettingsSnapshot(
  executor: SettingsSnapshot['executor'],
): SettingsSnapshot {
  return {
    rootPath: null,
    preferences: DEFAULT_SETTINGS_PREFERENCES,
    warning: null,
    data: {
      directory: 'pioneer-data',
      settingsFile: 'pioneer-settings.json',
      sessionStateFile: 'pioneer-session-state.json',
      settingsKeys: ['rootPath', 'theme'],
      backupFiles: [],
    },
    app: {
      version: '0.1.0',
      buildMode: 'development',
      isPackaged: false,
    },
    executor,
  };
}

function makeUseSettings(
  overrides: Partial<UseSettingsResult> = {},
): UseSettingsResult {
  return {
    phase: 'ready',
    snapshot: makeSettingsSnapshot({
      kind: 'pi',
      available: false,
      modelName: null,
      reason: null,
      diagnostic: null,
    }),
    preferences: DEFAULT_SETTINGS_PREFERENCES,
    resolvedTheme: 'light',
    loadError: null,
    saveStatus: 'idle',
    saveError: null,
    resetStatus: 'idle',
    resetError: null,
    resetBackupPath: null,
    updatePreferences: () => undefined,
    retryLoad: () => undefined,
    retrySave: () => undefined,
    resetPreferences: () => Promise.resolve(),
    ...overrides,
  };
}

describe('runtime diagnostic classification and zero-leak sanitization (#171)', () => {
  it('classifies all 4 failure modes into actionable Chinese copy with zero secret, stack, or path leakage', () => {
    const cases: readonly {
      label: string;
      error: unknown;
      expectedCategory: ExecutorDiagnosticCategory;
      summaryPattern: RegExp;
      nextStepPattern: RegExp;
    }[] = [
      {
        label: 'missing credentials / HTTP 401',
        error: Object.assign(
          new Error(`HTTP 401 Unauthorized: invalid_api_key\n${HOSTILE_BLOB}`),
          { status: 401 },
        ),
        expectedCategory: 'missing_credentials',
        summaryPattern: /缺少凭据|API Key 无效/,
        nextStepPattern: /环境变量|API Key|重启/,
      },
      {
        label: 'unreachable model / ECONNREFUSED',
        error: Object.assign(
          new Error(`fetch failed: ECONNREFUSED\n${HOSTILE_BLOB}`),
          { code: 'ECONNREFUSED' },
        ),
        expectedCategory: 'model_unreachable',
        summaryPattern: /模型不可达/,
        nextStepPattern: /网络|PIONEER_PI_MODEL_ID|PIONEER_PI_ENDPOINT/,
      },
      {
        label: 'timeout / ETIMEDOUT',
        error: Object.assign(new Error(`request timed out\n${HOSTILE_BLOB}`), {
          code: 'ETIMEDOUT',
        }),
        expectedCategory: 'timeout',
        summaryPattern: /超时/,
        nextStepPattern: /重试|上下文/,
      },
      {
        label: 'rate limit / HTTP 429',
        error: Object.assign(
          new Error(
            `429 Too Many Requests: rate_limit_exceeded\n${HOSTILE_BLOB}`,
          ),
          { statusCode: 429 },
        ),
        expectedCategory: 'rate_limited',
        summaryPattern: /限流|429/,
        nextStepPattern: /稍候|配额|重试/,
      },
    ];

    for (const item of cases) {
      const diagnostic = classifyPiRuntimeError(item.error, {
        apiKeyEnv: 'DEEPSEEK_API_KEY',
        secretValues: [ENV_SECRET],
      });
      expect(diagnostic.category, item.label).toBe(item.expectedCategory);
      expect(diagnostic.summary, item.label).toMatch(item.summaryPattern);
      expect(diagnostic.nextStep, item.label).toMatch(item.nextStepPattern);
      assertDiagnosticClean(diagnostic, [ENV_SECRET]);
    }
  });

  it('handles nested and cyclic cause chains without crashing or leaking', () => {
    const root: Record<string, unknown> = {
      message: `404 model_not_found ${HOSTILE_BLOB}`,
      response: { status: 404 },
    };
    const wrapper: Record<string, unknown> = {
      message: 'outer wrapper',
      cause: root,
    };
    root.cause = wrapper;

    const diagnostic = classifyRuntimeError(wrapper, {
      secretValues: [ENV_SECRET],
    });
    expect(diagnostic.category).toBe('model_unreachable');
    assertDiagnosticClean(diagnostic, [ENV_SECRET]);
  });

  it('gives structured HTTP statuses strict precedence over message keywords and classifies plain AbortError as timeout', () => {
    const authWithTimeoutMessage = Object.assign(
      new Error('401 Unauthorized: request timed out while validating token'),
      { status: 401 },
    );
    const authDiag = classifyPiRuntimeError(authWithTimeoutMessage, {
      apiKeyEnv: 'DEEPSEEK_API_KEY',
    });
    expect(authDiag.category).toBe('missing_credentials');
    assertDiagnosticClean(authDiag);

    const notFoundWithRateMessage = Object.assign(
      new Error('404 Not Found: rate limit header absent'),
      { statusCode: 404 },
    );
    expect(classifyPiRuntimeError(notFoundWithRateMessage).category).toBe(
      'model_unreachable',
    );

    const domAbort = new DOMException(
      'This operation was aborted',
      'AbortError',
    );
    const domAbortDiag = classifyPiRuntimeError(domAbort);
    expect(domAbortDiag.category).toBe('timeout');
    assertDiagnosticClean(domAbortDiag);

    const plainAbort = Object.assign(new Error('This operation was aborted'), {
      name: 'AbortError',
    });
    const plainAbortDiag = classifyPiRuntimeError(plainAbort);
    expect(plainAbortDiag.category).toBe('timeout');
    assertDiagnosticClean(plainAbortDiag);
  });

  it('redacts query params, prefixed env vars, and 6-char Bearer/Basic/sk tokens without false positives or ReDoS', () => {
    const queryUrl =
      'https://api.example.com/v1?key=abcd1234secret&model=deepseek-chat&token=tok98765#done';
    const redactedQuery = sanitizeDiagnosticText(queryUrl);
    expect(redactedQuery).toContain('model=deepseek-chat');
    expect(redactedQuery).not.toContain('abcd1234secret');
    expect(redactedQuery).not.toContain('tok98765');
    expect(findDiagnosticLeak(queryUrl)).toBe('credential-query');
    expect(findDiagnosticLeak(redactedQuery)).toBeNull();

    const envVars =
      'OPENAI_API_KEY=abcd1234secret DEEPSEEK_API_KEY: efgh5678secret MY_ACCESS_TOKEN=ijkl9012secret Authorization: Bearer abcdef Basic YWJjZGVm sk-abcdef';
    const redactedEnv = sanitizeDiagnosticText(envVars);
    for (const secret of [
      'abcd1234secret',
      'efgh5678secret',
      'ijkl9012secret',
      'abcdef',
      'YWJjZGVm',
    ]) {
      expect(redactedEnv).not.toContain(secret);
    }
    expect(findDiagnosticLeak(envVars)).not.toBeNull();
    expect(findDiagnosticLeak(redactedEnv)).toBeNull();
    expect(findDiagnosticLeak('Authorization: Bearer abcdef')).toBe(
      'credential-bearer',
    );
    expect(findDiagnosticLeak('Basic YWJjZGVm')).toBe('credential-basic');
    expect(findDiagnosticLeak('sk-abcdef')).toBe('credential-sk');

    // Benign JSON/telemetry fields must not trigger false positives
    const benign =
      'inputTokens: 120, outputTokens: null, tokenCount: 5, apiKeyEnv: DEEPSEEK_API_KEY, model=deepseek-chat';
    expect(findDiagnosticLeak(benign)).toBeNull();
    expect(sanitizeDiagnosticText(benign)).toBe(benign);

    // 80 KiB adversarial ReDoS payloads must finish in O(n) linear time (< 200ms)
    const adversarialParens = `\n    at foo ${'('.repeat(80_000)}`;
    const adversarialRepeatedAt = 'at a ('.repeat(13_500);
    const adversarialUnderscores = `${'a_'.repeat(40_000)}=value`;

    const startedAt = performance.now();
    expect(findDiagnosticLeak(adversarialParens)).toBeNull();
    sanitizeDiagnosticText(adversarialParens);
    expect(findDiagnosticLeak(adversarialRepeatedAt)).toBeNull();
    sanitizeDiagnosticText(adversarialRepeatedAt);
    expect(findDiagnosticLeak(adversarialUnderscores)).toBeNull();
    sanitizeDiagnosticText(adversarialUnderscores);
    const elapsedMs = performance.now() - startedAt;
    expect(elapsedMs).toBeLessThan(200);
  });

  it('redacts API keys, headers, raw stacks, and absolute paths in sanitizeDiagnosticText', () => {
    const raw = [
      'Failed calling provider:',
      ...HOSTILE_LEAK_FRAGMENTS,
      'https://tokensecret@api.example.com/v1',
      '\\\\fileserver\\share\\keys.txt',
      'file:///C:/Users/Oasis/app.js',
      '~/.ssh/id_rsa',
      '%USERPROFILE%\\secrets.env',
    ].join('\n');

    const sanitized = sanitizeDiagnosticText(raw, [ENV_SECRET]);
    expect(findDiagnosticLeak(sanitized, [ENV_SECRET])).toBeNull();
    for (const secret of [
      'sk-proj-1234567890abcdef',
      'super_secret_bearer_token_42',
      'raw_header_secret_99',
      'raw_underscore_secret_88',
      'token_scheme_secret_77',
      'tokensecret',
      ENV_SECRET,
      'C:\\Users\\Oasis',
      '/Users/oasis',
      '/home/oasis',
      'fileserver',
      'pi-adapter.ts:214:19',
      'run-host.ts:88:7',
      'id_rsa',
      'secrets.env',
    ]) {
      expect(sanitized).not.toContain(secret);
    }
  });

  it('produces actionable preflight diagnostics in pi-adapter and run-host without leaking secrets', async () => {
    const missingConfig = diagnosePiPreflight({});
    expect(missingConfig.available).toBe(false);
    expect(missingConfig.diagnostic?.category).toBe('missing_credentials');
    if (missingConfig.diagnostic === null)
      throw new Error('expected diagnostic');
    assertDiagnosticClean(missingConfig.diagnostic);

    const missingKey = diagnosePiPreflight({
      PIONEER_PI_PROVIDER_ID: 'deepseek',
      PIONEER_PI_MODEL_ID: 'deepseek-chat',
      PIONEER_PI_API_KEY_ENV: 'PIONEER_TEST_EMPTY_KEY',
    });
    expect(missingKey.available).toBe(false);
    expect(missingKey.diagnostic?.category).toBe('missing_credentials');
    expect(missingKey.diagnostic?.summary).toContain('PIONEER_TEST_EMPTY_KEY');
    expect(missingKey.diagnostic?.nextStep).toContain('PIONEER_TEST_EMPTY_KEY');
    if (missingKey.diagnostic === null) throw new Error('expected diagnostic');
    assertDiagnosticClean(missingKey.diagnostic);

    const hostileEnvName = diagnosePiPreflight({
      PIONEER_PI_PROVIDER_ID: 'deepseek',
      PIONEER_PI_MODEL_ID: 'deepseek-chat',
      PIONEER_PI_API_KEY_ENV: 'C:\\Users\\Oasis\\sk-1234567890abcdef',
    });
    expect(hostileEnvName.available).toBe(false);
    if (hostileEnvName.diagnostic === null)
      throw new Error('expected diagnostic');
    assertDiagnosticClean(hostileEnvName.diagnostic);

    const unsupportedProvider = diagnosePiPreflight({
      PIONEER_PI_PROVIDER_ID: 'unknown-vendor',
      PIONEER_PI_MODEL_ID: 'm1',
      PIONEER_PI_API_KEY_ENV: 'MY_KEY',
      MY_KEY: ENV_SECRET,
    });
    expect(unsupportedProvider.available).toBe(false);
    expect(unsupportedProvider.diagnostic?.category).toBe('model_unreachable');
    if (unsupportedProvider.diagnostic === null) {
      throw new Error('expected diagnostic');
    }
    assertDiagnosticClean(unsupportedProvider.diagnostic, [ENV_SECRET]);

    const insecureEndpoint = diagnosePiPreflight({
      PIONEER_PI_PROVIDER_ID: 'deepseek',
      PIONEER_PI_MODEL_ID: 'deepseek-chat',
      PIONEER_PI_API_KEY_ENV: 'MY_KEY',
      PIONEER_PI_ENDPOINT: 'http://insecure.local/v1',
      MY_KEY: ENV_SECRET,
    });
    expect(insecureEndpoint.available).toBe(false);
    expect(insecureEndpoint.diagnostic?.category).toBe('model_unreachable');
    if (insecureEndpoint.diagnostic === null) {
      throw new Error('expected diagnostic');
    }
    assertDiagnosticClean(insecureEndpoint.diagnostic, [ENV_SECRET]);

    const userDataPath = await mkdtemp(join(tmpdir(), 'pioneer-diag-host-'));
    try {
      const host = await assembleRunHost({
        userDataPath,
        environment: {
          PIONEER_PI_PROVIDER_ID: 'deepseek',
          PIONEER_PI_MODEL_ID: 'deepseek-chat',
          PIONEER_PI_API_KEY_ENV: 'MISSING_KEY_ENV',
        },
        launchGate: DEVELOPMENT_GATE,
        resolveProject: () => Promise.resolve(null),
        windowBindings: { epochFor: () => null },
        sender: { send: () => undefined },
      });
      const info = SettingsExecutorInfoSchema.parse(
        resolveRunHostExecutorInfo(host),
      );
      expect(info.available).toBe(false);
      expect(info.diagnostic?.category).toBe('missing_credentials');
      expect(info.reason).toContain('MISSING_KEY_ENV');
      expect(info.reason).not.toContain('假装');
      if (info.diagnostic !== undefined && info.diagnostic !== null) {
        assertDiagnosticClean(info.diagnostic);
      }

      const nullInfo = SettingsExecutorInfoSchema.parse(
        resolveRunHostExecutorInfo(null),
      );
      expect(nullInfo.available).toBe(false);
      expect(nullInfo.diagnostic?.category).toBe('runtime_error');
    } finally {
      await rm(userDataPath, { recursive: true, force: true });
    }
  });

  it('renders all 4 diagnostic modes in SettingsView and scrubs hostile leaks defensively', () => {
    const categories: readonly ExecutorDiagnosticCategory[] = [
      'missing_credentials',
      'model_unreachable',
      'timeout',
      'rate_limited',
    ];

    for (const category of categories) {
      const diagnostic: ExecutorDiagnostic = {
        category,
        summary: `测试诊断摘要（${DIAGNOSTIC_CATEGORY_LABELS[category]}）`,
        nextStep: '请按提示调整配置后重试。',
      };
      const html = renderToStaticMarkup(
        createElement(SettingsView, {
          rootPath: null,
          chooseRoot: () => Promise.resolve(),
          error: null,
          stale: false,
          warnings: [],
          busy: false,
          settings: makeUseSettings({
            snapshot: makeSettingsSnapshot({
              kind: 'pi',
              available: false,
              modelName: 'deepseek-chat',
              reason: `${diagnostic.summary} ${diagnostic.nextStep}`,
              diagnostic,
            }),
          }),
        }),
      );
      expect(html).toContain(DIAGNOSTIC_CATEGORY_LABELS[category]);
      expect(html).toContain(diagnostic.summary);
      expect(html).toContain(`下一步：${diagnostic.nextStep}`);
    }

    // Defensive renderer check: even if raw leaky strings with patterned keys,
    // headers, stacks, or local paths reach SettingsView props (renderer never
    // holds env secret values — main blocks those before IPC), none may render.
    const rendererHostileBlob = HOSTILE_LEAK_FRAGMENTS.filter(
      (fragment) => fragment !== ENV_SECRET,
    ).join('\n');
    const hostileHtml = renderToStaticMarkup(
      createElement(SettingsView, {
        rootPath: null,
        chooseRoot: () => Promise.resolve(),
        error: null,
        stale: false,
        warnings: [],
        busy: false,
        settings: makeUseSettings({
          phase: 'error',
          loadError: `Load failed ${rendererHostileBlob}`,
          saveStatus: 'error',
          saveError: `Save failed ${rendererHostileBlob}`,
          resetStatus: 'error',
          resetError: `Reset failed ${rendererHostileBlob}`,
          snapshot: makeSettingsSnapshot({
            kind: 'pi',
            available: false,
            modelName: 'deepseek-chat',
            reason: `Raw reason ${rendererHostileBlob}`,
            diagnostic: {
              category: 'rate_limited',
              summary: `Rate limit ${rendererHostileBlob}`,
              nextStep: `Retry after ${rendererHostileBlob}`,
            },
          }),
        }),
      }),
    );
    // Exclude the static design-preview section (which intentionally displays
    // a fixed illustrative scope string) and verify zero leaks across all
    // rendered settings/error/diagnostic markup.
    const dynamicHtml =
      hostileHtml.split('settings-permission-preview')[0] ?? '';
    expect(dynamicHtml).toContain('settings-callout');
    expect(dynamicHtml).toContain('settings-error');
    expect(findDiagnosticLeak(dynamicHtml)).toBeNull();
    for (const secret of [
      'sk-proj-1234567890abcdef',
      'super_secret_bearer_token_42',
      'raw_header_secret_99',
      'raw_underscore_secret_88',
      'token_scheme_secret_77',
      'C:\\Users\\Oasis',
      '/Users/oasis',
      '/home/oasis',
      'pi-adapter.ts:214:19',
      'run-host.ts:88:7',
    ]) {
      expect(hostileHtml).not.toContain(secret);
    }

    // Legacy reason-only snapshot (without structured diagnostic) is also scrubbed.
    const reasonOnlyHtml = renderToStaticMarkup(
      createElement(SettingsView, {
        rootPath: null,
        chooseRoot: () => Promise.resolve(),
        error: null,
        stale: false,
        warnings: [],
        busy: false,
        settings: makeUseSettings({
          snapshot: makeSettingsSnapshot({
            kind: 'pi',
            available: false,
            modelName: null,
            reason: `Legacy failure ${rendererHostileBlob}`,
            diagnostic: null,
          }),
        }),
      }),
    );
    const dynamicReasonHtml =
      reasonOnlyHtml.split('settings-permission-preview')[0] ?? '';
    expect(dynamicReasonHtml).toContain('不可用原因：');
    expect(findDiagnosticLeak(dynamicReasonHtml)).toBeNull();
  });
});
