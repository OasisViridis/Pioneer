import { describe, expect, it, vi } from 'vitest';

import type {
  AdapterMessage,
  HarnessContext,
} from '../../apps/desktop/src/main/harness/adapter-seam';
import {
  createPiAdapterFactory,
  resolvePiRuntimeConfig,
} from '../../apps/desktop/src/main/harness/pi-adapter';
import {
  findDiagnosticLeak,
  type ExecutorDiagnostic,
} from '../../apps/desktop/src/shared/contracts/runtime-diagnostics';
import type { ToolOutcome } from '../../apps/desktop/src/main/harness/read-only-tools';
import { RUN_LIMITS } from '../../apps/desktop/src/shared/contracts/pioneer-run';
import type { ReadOnlyToolRequest } from '../../apps/desktop/src/shared/contracts/read-only-tools';

const feedback = vi.hoisted(
  (): {
    results: unknown[];
    model: unknown;
    streamFn: ((...args: unknown[]) => unknown) | undefined;
    streamArgs: unknown[];
    stopReason: string;
    errorMessage: string | undefined;
    promptError: Error | undefined;
    getModelReturnsUndefined: boolean;
    agentConstructions: number;
  } => ({
    results: [],
    model: undefined,
    streamFn: undefined,
    streamArgs: [],
    stopReason: 'stop',
    errorMessage: undefined,
    promptError: undefined,
    getModelReturnsUndefined: false,
    agentConstructions: 0,
  }),
);

/**
 * Offline Pi adapter coverage. Both upstream packages and the provider module
 * are replaced by in-process fakes that reproduce only the calls the adapter
 * makes, so no request is ever built, no network is touched and no real
 * credential is read. The fake Agent starts a tool without awaiting it, which
 * is the "callback outlives the loop" case quiescence must cover.
 */

vi.mock('@earendil-works/pi-ai', () => ({
  PI_AI_VERSION: 'test',
  InMemoryCredentialStore: class {
    readonly kind = 'memory';
  },
  InMemoryModelsStore: class {
    readonly kind = 'memory';
  },
  Type: {
    Object: () => ({}),
    String: () => ({}),
  },
  createModels: () => ({
    setProvider: () => undefined,
    getModel: () =>
      feedback.getModelReturnsUndefined ? undefined : { id: 'test-model' },
    refresh: () => Promise.resolve(),
    streamSimple: (...args: unknown[]) => {
      feedback.streamArgs = args;
      throw new Error('no provider request may be built');
    },
  }),
}));

vi.mock('@earendil-works/pi-ai/providers/deepseek', () => ({
  deepseekProvider: () => ({ id: 'deepseek' }),
}));
vi.mock('@earendil-works/pi-ai/providers/opencode-go', () => ({
  opencodeGoProvider: () => ({ id: 'opencode-go' }),
}));

vi.mock('@earendil-works/pi-agent-core', () => {
  interface FakeTool {
    name: string;
    execute: (
      callId: string,
      params: Record<string, string>,
    ) => Promise<unknown>;
  }
  interface FakeOptions {
    initialState?: { tools?: FakeTool[]; model?: unknown };
    streamFn?: (...args: unknown[]) => unknown;
  }
  class Agent {
    state: { messages: unknown[] } = { messages: [] };
    readonly #tools: FakeTool[];
    constructor(options: FakeOptions) {
      feedback.agentConstructions += 1;
      this.#tools = options.initialState?.tools ?? [];
      feedback.model = options.initialState?.model;
      feedback.streamFn = options.streamFn;
    }
    abort(): void {
      // The fake holds no resources to release.
    }
    prompt(): Promise<void> {
      if (feedback.promptError !== undefined) {
        return Promise.reject(feedback.promptError);
      }
      const tool =
        this.#tools.find((tool) => tool.name === 'edit_file') ?? this.#tools[0];
      if (tool !== undefined) {
        // Deliberately not awaited: the callback may still be running when the
        // loop resolves, so only the tool counter can prove quiescence.
        void tool
          .execute('fake-call', {
            path: 'a.txt',
            oldText: 'old',
            newText: 'new',
          })
          .then((result) => {
            feedback.results.push(result);
          });
      }
      this.state.messages = [
        {
          role: 'assistant',
          stopReason: feedback.stopReason,
          ...(feedback.errorMessage !== undefined
            ? { errorMessage: feedback.errorMessage }
            : {}),
          content: [{ type: 'text', text: '满'.repeat(2000) }],
        },
      ];
      return Promise.resolve();
    }
  }
  return { PI_AGENT_CORE_VERSION: 'test', Agent };
});

const textEncoder = new TextEncoder();
const bytesOf = (value: string): number => textEncoder.encode(value).byteLength;

const piConfig = {
  providerId: 'deepseek',
  modelId: 'test-model',
  endpoint: null,
  apiKeyEnv: 'PIONEER_TEST_API_KEY',
} as const;

interface Deferred<T> {
  promise: Promise<T>;
  resolve: (value: T) => void;
}

function createDeferred<T>(): Deferred<T> {
  let settle: (value: T) => void = () => undefined;
  const promise = new Promise<T>((resolve) => {
    settle = resolve;
  });
  return {
    promise,
    resolve: (value: T) => {
      settle(value);
    },
  };
}

function context(
  execute: (request: ReadOnlyToolRequest) => Promise<ToolOutcome>,
): HarnessContext {
  return {
    identity: {
      sessionId: 'session:s',
      projectId: 'project:p',
      runId: 'run:r',
      revision: 1,
    },
    task: '回答问题。',
    abort: new AbortController().signal,
    tools: { execute },
  };
}

function textChunks(messages: AdapterMessage[]): string[] {
  const chunks: string[] = [];
  for (const message of messages) {
    if (message.type === 'text.delta') chunks.push(message.text);
  }
  return chunks;
}

function noopExecute(): Promise<ToolOutcome> {
  throw new Error('no tool may run in this case');
}

describe('P2 Pi adapter (offline fakes, no credential)', () => {
  it('uses the pinned Pi OpenCode Go provider with an explicitly configured key variable', async () => {
    const config = resolvePiRuntimeConfig({
      PIONEER_PI_PROVIDER_ID: 'opencode-go',
      PIONEER_PI_MODEL_ID: 'deepseek-v4.1-flash',
      PIONEER_PI_API_KEY_ENV: 'PIONEER_TEST_API_KEY',
      PIONEER_PI_ENDPOINT: 'https://opencode.ai/inference/go/openai/v1',
    });
    expect(config?.providerId).toBe('opencode-go');
    if (!config) throw new Error('missing test config');
    const adapter = createPiAdapterFactory(config, {
      PIONEER_TEST_API_KEY: 'test-only',
    })(
      context(() =>
        Promise.resolve({
          status: 'succeeded',
          text: 'fixture',
          truncated: false,
        }),
      ),
      () => undefined,
    );
    try {
      expect((await adapter.start()).status).toBe('success');
      await adapter.quiescent;
      expect(feedback.model).toMatchObject({ baseUrl: config.endpoint });
      expect(() => feedback.streamFn?.(feedback.model, {}, {})).toThrow(
        'no provider request may be built',
      );
      expect(feedback.streamArgs[2]).toMatchObject({
        apiKey: 'test-only',
        sessionId: 'session:s',
        maxTokens: RUN_LIMITS.modelOutputTokens,
      });
    } finally {
      await adapter.dispose();
    }
  });
  it('reports a provider error as failure even when the Pi loop resolves normally', async () => {
    feedback.stopReason = 'error';
    const adapter = createPiAdapterFactory(piConfig, {
      PIONEER_TEST_API_KEY: 'test-only',
    })(
      context(() =>
        Promise.resolve({
          status: 'succeeded',
          text: 'fixture',
          truncated: false,
        }),
      ),
      () => undefined,
    );
    try {
      await expect(adapter.start()).resolves.toEqual({
        status: 'failure',
        code: 'MODEL_FAILED',
      });
      await adapter.quiescent;
    } finally {
      feedback.stopReason = 'stop';
      await adapter.dispose();
    }
  });
  it('aborts before provider or tool work when the signal is already aborted', async () => {
    feedback.results = [];
    feedback.model = undefined;
    feedback.streamFn = undefined;
    feedback.streamArgs = [];
    feedback.agentConstructions = 0;
    const controller = new AbortController();
    controller.abort();
    const execute = vi.fn(noopExecute);
    const adapter = createPiAdapterFactory(piConfig, {
      PIONEER_TEST_API_KEY: 'test-only',
    })({ ...context(execute), abort: controller.signal }, () => undefined);
    try {
      await expect(adapter.start()).resolves.toEqual({ status: 'aborted' });
      await expect(adapter.quiescent).resolves.toBeUndefined();
      expect(execute).not.toHaveBeenCalled();
      expect(feedback.agentConstructions).toBe(0);
      expect(feedback.streamFn).toBeUndefined();
      expect(feedback.streamArgs).toEqual([]);
      expect(feedback.results).toEqual([]);
    } finally {
      await adapter.dispose();
    }
  });

  it('aborts before provider or tool work when stop is requested before start', async () => {
    feedback.results = [];
    feedback.model = undefined;
    feedback.streamFn = undefined;
    feedback.streamArgs = [];
    feedback.agentConstructions = 0;
    const execute = vi.fn(noopExecute);
    const adapter = createPiAdapterFactory(piConfig, {
      PIONEER_TEST_API_KEY: 'test-only',
    })(context(execute), () => undefined);
    try {
      adapter.requestStop();
      await expect(adapter.start()).resolves.toEqual({ status: 'aborted' });
      await expect(adapter.quiescent).resolves.toBeUndefined();
      expect(execute).not.toHaveBeenCalled();
      expect(feedback.agentConstructions).toBe(0);
      expect(feedback.streamFn).toBeUndefined();
      expect(feedback.streamArgs).toEqual([]);
      expect(feedback.results).toEqual([]);
    } finally {
      await adapter.dispose();
    }
  });

  it('returns actionable edit feedback to Pi as a tool error without throwing', async () => {
    feedback.results = [];
    const adapter = createPiAdapterFactory(piConfig, {
      PIONEER_TEST_API_KEY: 'test-only',
    })(
      {
        ...context(() =>
          Promise.resolve({ status: 'rejected', code: 'INVALID_TOOL_REQUEST' }),
        ),
        editTarget: 'a.txt',
      },
      () => undefined,
    );
    try {
      expect((await adapter.start()).status).toBe('success');
      await adapter.quiescent;
      expect(feedback.results).toHaveLength(1);
      expect(feedback.results[0]).toMatchObject({
        isError: true,
        details: { tool: 'edit_file', code: 'INVALID_TOOL_REQUEST' },
      });
      expect(JSON.stringify(feedback.results[0])).toContain('精确唯一匹配');
    } finally {
      await adapter.dispose();
    }
  });
  it('registers the real edit tool only with a main-owned target and forwards exact arguments', async () => {
    const execute = vi.fn((): Promise<ToolOutcome> =>
      Promise.resolve({
        status: 'succeeded',
        text: 'applied',
        truncated: false,
      }),
    );
    const adapter = createPiAdapterFactory(piConfig, {
      PIONEER_TEST_API_KEY: 'test-only',
    })({ ...context(execute), editTarget: 'a.txt' }, () => undefined);
    await adapter.start();
    await adapter.quiescent;
    expect(execute).toHaveBeenCalledWith({
      tool: 'edit_file',
      arguments: { path: 'a.txt', oldText: 'old', newText: 'new' },
    });
    await adapter.dispose();
  });
  it('never claims quiescence before start() ran', async () => {
    const adapter = createPiAdapterFactory(piConfig, {})(
      context(noopExecute),
      () => undefined,
    );
    let quiet = false;
    void adapter.quiescent.then(() => {
      quiet = true;
    });
    await new Promise((resolve) => setTimeout(resolve, 5));
    expect(quiet).toBe(false);
    await expect(adapter.start()).resolves.toEqual({
      status: 'failure',
      code: 'MODEL_FAILED',
    });
    await expect(adapter.quiescent).resolves.toBeUndefined();
    expect(quiet).toBe(true);
    await adapter.dispose();
  });

  it('waits for an in-flight tool and chunks text by UTF-8 bytes', async () => {
    const messages: AdapterMessage[] = [];
    const tool = createDeferred<ToolOutcome>();
    const adapter = createPiAdapterFactory(piConfig, {
      PIONEER_TEST_API_KEY: 'test-only-value',
    })(
      context(() => tool.promise),
      (message) => {
        messages.push(message);
      },
    );
    let quiet = false;
    void adapter.quiescent.then(() => {
      quiet = true;
    });
    await expect(adapter.start()).resolves.toEqual({
      status: 'success',
      usage: { inputTokens: null, outputTokens: null },
    });

    const chunks = textChunks(messages);
    expect(chunks.length).toBeGreaterThan(1);
    expect(chunks.join('')).toBe('满'.repeat(2000));
    for (const chunk of chunks) {
      expect(chunk.length).toBeGreaterThan(0);
      expect(bytesOf(chunk)).toBeLessThanOrEqual(RUN_LIMITS.textChunkBytes);
      expect(
        new TextDecoder('utf-8', { fatal: true }).decode(
          textEncoder.encode(chunk),
        ),
      ).toBe(chunk);
    }

    // The loop ended, but the tool callback it started is still outstanding.
    await new Promise((resolve) => setTimeout(resolve, 5));
    expect(quiet).toBe(false);

    tool.resolve({
      status: 'succeeded',
      text: 'tool-output',
      truncated: false,
    });
    await expect(adapter.quiescent).resolves.toBeUndefined();
    expect(quiet).toBe(true);
    await adapter.dispose();
  });

  it('emits sanitized diagnostics across all 4 runtime failure modes with zero secret or stack leakage', async () => {
    const secret = 'sk-pi-adapter-secret-99887766';
    const leakySuffix =
      ` Bearer ${secret} x-api-key: ${secret} C:\\Users\\Oasis\\secret.ts\n` +
      '    at streamSimple (C:\\Users\\Oasis\\pi-adapter.ts:310:15)';

    // (a) Missing credential at runtime
    const missingCreds: (ExecutorDiagnostic | null)[] = [];
    const missingAdapter = createPiAdapterFactory(
      piConfig,
      {},
      {
        onDiagnostic: (diagnostic) => missingCreds.push(diagnostic),
      },
    )(context(noopExecute), () => undefined);
    await expect(missingAdapter.start()).resolves.toEqual({
      status: 'failure',
      code: 'MODEL_FAILED',
    });
    await missingAdapter.dispose();
    expect(missingCreds).toHaveLength(1);
    expect(missingCreds[0]?.category).toBe('missing_credentials');

    // (b) Model unreachable (not found in catalog)
    const missingModel: (ExecutorDiagnostic | null)[] = [];
    feedback.getModelReturnsUndefined = true;
    const modelAdapter = createPiAdapterFactory(
      piConfig,
      { PIONEER_TEST_API_KEY: secret },
      { onDiagnostic: (diagnostic) => missingModel.push(diagnostic) },
    )(context(noopExecute), () => undefined);
    try {
      await expect(modelAdapter.start()).resolves.toEqual({
        status: 'failure',
        code: 'MODEL_FAILED',
      });
    } finally {
      feedback.getModelReturnsUndefined = false;
      await modelAdapter.dispose();
    }
    expect(missingModel).toHaveLength(1);
    expect(missingModel[0]?.category).toBe('model_unreachable');

    // (c) Timeout error thrown by SDK (transport disconnect path preserved)
    const timeouts: (ExecutorDiagnostic | null)[] = [];
    const messages: AdapterMessage[] = [];
    feedback.promptError = Object.assign(
      new Error(`ETIMEDOUT connecting to endpoint${leakySuffix}`),
      { code: 'ETIMEDOUT' },
    );
    const timeoutAdapter = createPiAdapterFactory(
      piConfig,
      { PIONEER_TEST_API_KEY: secret },
      { onDiagnostic: (diagnostic) => timeouts.push(diagnostic) },
    )(context(noopExecute), (message) => messages.push(message));
    try {
      await expect(timeoutAdapter.start()).resolves.toEqual({
        status: 'aborted',
      });
    } finally {
      feedback.promptError = undefined;
      await timeoutAdapter.dispose();
    }
    expect(messages).toContainEqual({ type: 'disconnect' });
    expect(timeouts).toHaveLength(1);
    expect(timeouts[0]?.category).toBe('timeout');

    // (d) Rate limit via assistant stopReason='error' + leaky errorMessage
    const rateLimits: (ExecutorDiagnostic | null)[] = [];
    feedback.stopReason = 'error';
    feedback.errorMessage = `429 Too Many Requests: rate_limit_exceeded${leakySuffix}`;
    const rateAdapter = createPiAdapterFactory(
      piConfig,
      { PIONEER_TEST_API_KEY: secret },
      { onDiagnostic: (diagnostic) => rateLimits.push(diagnostic) },
    )(
      context(() =>
        Promise.resolve({
          status: 'succeeded',
          text: 'fixture',
          truncated: false,
        }),
      ),
      () => undefined,
    );
    try {
      await expect(rateAdapter.start()).resolves.toEqual({
        status: 'failure',
        code: 'MODEL_FAILED',
      });
      await rateAdapter.quiescent;
    } finally {
      feedback.stopReason = 'stop';
      feedback.errorMessage = undefined;
      await rateAdapter.dispose();
    }
    expect(rateLimits).toHaveLength(1);
    expect(rateLimits[0]?.category).toBe('rate_limited');

    for (const diagnostic of [
      ...missingCreds,
      ...missingModel,
      ...timeouts,
      ...rateLimits,
    ]) {
      if (diagnostic === null) throw new Error('expected non-null diagnostic');
      const serialized = `${diagnostic.summary} ${diagnostic.nextStep}`;
      expect(findDiagnosticLeak(serialized, [secret])).toBeNull();
      expect(serialized).not.toContain(secret);
      expect(serialized).not.toContain('C:\\Users\\Oasis');
      expect(serialized).not.toContain('pi-adapter.ts:310:15');
    }

    // (e) Subsequent healthy run clears stale diagnostic via onDiagnostic(null)
    const lifecycleEvents: (ExecutorDiagnostic | null)[] = [];
    const factory = createPiAdapterFactory(
      piConfig,
      { PIONEER_TEST_API_KEY: secret },
      { onDiagnostic: (diagnostic) => lifecycleEvents.push(diagnostic) },
    );
    feedback.stopReason = 'error';
    feedback.errorMessage = 'HTTP 429 rate limit';
    const failing = factory(
      context(() =>
        Promise.resolve({
          status: 'succeeded',
          text: 'fixture',
          truncated: false,
        }),
      ),
      () => undefined,
    );
    try {
      await failing.start();
      await failing.quiescent;
    } finally {
      feedback.stopReason = 'stop';
      feedback.errorMessage = undefined;
      await failing.dispose();
    }
    expect(lifecycleEvents.at(-1)?.category).toBe('rate_limited');

    const healthy = factory(
      context(() =>
        Promise.resolve({
          status: 'succeeded',
          text: 'fixture',
          truncated: false,
        }),
      ),
      () => undefined,
    );
    try {
      await expect(healthy.start()).resolves.toEqual({
        status: 'success',
        usage: { inputTokens: null, outputTokens: null },
      });
      await healthy.quiescent;
    } finally {
      await healthy.dispose();
    }
    expect(lifecycleEvents.at(-1)).toBeNull();
  });
});
