import { mkdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';

import { writeFileAtomic } from './atomic-file';

import {
  RunJournal,
  type JournalOutcome,
  type RunJournalStore,
} from './harness/run-journal';
import {
  RunManager,
  type ProjectBinding,
  type RunManagerDependencies,
  type RunSenderPort,
  type WindowBindingPort,
} from './harness/run-manager';
import type { HarnessAdapterFactory } from './harness/adapter-seam';
import {
  createControlledAdapterFactory,
  loadControlledScript,
} from './harness/controlled-adapter';
import {
  createPiAdapterFactory,
  diagnosePiPreflight,
} from './harness/pi-adapter';
import {
  formatExecutorDiagnosticReason,
  type ExecutorDiagnostic,
} from '../shared/contracts/runtime-diagnostics';
import type { SettingsExecutorInfo } from '../shared/contracts/settings';

export function runJournalFilePath(userDataPath: string): string {
  return join(userDataPath, 'runs', 'journal.jsonl');
}

export interface FileJournalStoreDependencies {
  readFile?: (path: string, encoding: 'utf-8') => Promise<string>;
}

/**
 * Atomic whole-file journal storage on top of the shared writer, so two writers
 * can never share one temporary file and a failed write leaves no fragment.
 * Only a missing file (ENOENT) opens as empty; transient locks or permission
 * errors (EACCES, EBUSY, EPERM, I/O) propagate so RunJournal fails closed
 * instead of overwriting prior run history.
 */
export function createFileJournalStore(
  userDataPath: string,
  dependencies: FileJournalStoreDependencies = {},
): RunJournalStore {
  const directory = join(userDataPath, 'runs');
  const file = runJournalFilePath(userDataPath);
  const read =
    dependencies.readFile ??
    ((target: string, encoding: 'utf-8') => readFile(target, encoding));
  return {
    load: async () => {
      try {
        return await read(file, 'utf-8');
      } catch (error) {
        if ((error as NodeJS.ErrnoException | null)?.code === 'ENOENT') {
          return null;
        }
        throw error;
      }
    },
    save: async (content: string) => {
      await mkdir(directory, { recursive: true });
      await writeFileAtomic(file, content);
    },
  };
}

export interface RunHostEnvironment {
  PIONEER_E2E?: string;
  PIONEER_E2E_RUN_ADAPTER?: string;
  PIONEER_E2E_RUN_SCRIPT?: string;
  PIONEER_PI_PROVIDER_ID?: string;
  PIONEER_PI_MODEL_ID?: string;
  PIONEER_PI_ENDPOINT?: string;
  PIONEER_PI_API_KEY_ENV?: string;
  [key: string]: string | undefined;
}

export interface RunHostJournalIssue {
  readonly reason: NonNullable<JournalOutcome['reason']>;
  readonly journalPath: string;
}

export interface AssembledRunHost {
  manager: RunManager;
  journal: RunJournal;
  journalOutcome: JournalOutcome;
  adapterKind: 'controlled' | 'pi';
  adapterAvailable: boolean;
  modelName: string | null;
  /** Returns the current sanitized preflight or latest runtime diagnostic. */
  getDiagnostic: () => ExecutorDiagnostic | null;
}

type RunManagerResolveProject = RunManagerDependencies['resolveProject'];
export type { ProjectBinding, WindowBindingPort, RunSenderPort };

/**
 * The adapter source this launch may use. `controlled` carries the script it
 * must load (null means the adapter's default script); `pi` carries nothing, so
 * an illegal "Pi with a script" state cannot be written down.
 */
export type RunHostAdapterSelection =
  | { readonly kind: 'controlled'; readonly scriptPath: string | null }
  | { readonly kind: 'pi' };

export interface RunHostAdapterOverride {
  readonly factory: HarnessAdapterFactory;
  readonly label: string;
}

export interface RunHostLaunchGate {
  isPackaged: boolean;
  /** Resolved by the packaged acceptance seam; null in every other launch. */
  acceptanceRunScriptPath: string | null;
}

/**
 * Decides which adapter source this launch may use. A packaged build never
 * reads the development E2E variables at all: it selects the controlled
 * adapter only through a script path the acceptance seam already validated.
 * A development launch keeps the E2E guard unchanged. A renderer request
 * cannot reach either branch.
 */
export function selectRunHostAdapter(
  environment: RunHostEnvironment,
  gate: RunHostLaunchGate,
): RunHostAdapterSelection {
  if (gate.isPackaged) {
    return gate.acceptanceRunScriptPath === null
      ? { kind: 'pi' }
      : { kind: 'controlled', scriptPath: gate.acceptanceRunScriptPath };
  }

  if (
    environment.PIONEER_E2E === '1' &&
    environment.PIONEER_E2E_RUN_ADAPTER === 'controlled'
  ) {
    const scriptPath = environment.PIONEER_E2E_RUN_SCRIPT;
    return {
      kind: 'controlled',
      scriptPath:
        scriptPath === undefined || scriptPath.length === 0 ? null : scriptPath,
    };
  }

  return { kind: 'pi' };
}

/**
 * The launch profile is the only source that may override adapter selection
 * outside the E2E and packaged acceptance seams. An environment variable can
 * never produce this override, so the product launch stays on Pi.
 */
export function planRunHostAdapter(
  environment: RunHostEnvironment,
  gate: RunHostLaunchGate,
  override: RunHostAdapterOverride | undefined,
): RunHostAdapterSelection {
  if (override !== undefined) return { kind: 'controlled', scriptPath: null };
  return selectRunHostAdapter(environment, gate);
}

/**
 * Assembles the run host. The controlled adapter is injected only through the
 * development/E2E launch guard, the packaged acceptance seam, or an in-process
 * exhibition launch profile (never a renderer request); production uses the Pi
 * adapter, which without an authorized provider config refuses admission and
 * is recorded as NOT_RUN instead of replaying anything.
 */
export async function assembleRunHost(dependencies: {
  userDataPath: string;
  environment?: RunHostEnvironment;
  resolveProject: RunManagerResolveProject;
  windowBindings: WindowBindingPort;
  sender: RunSenderPort;
  /** Says whether this launch is a packaged build and, if so, the acceptance script. */
  launchGate: RunHostLaunchGate;
  /** Exhibition builds inject their own in-process factory; product leaves it unset. */
  adapterOverride?: RunHostAdapterOverride;
  /** Invoked when the run journal cannot be loaded cleanly on startup. */
  onJournalUnavailable?: (issue: RunHostJournalIssue) => void;
}): Promise<AssembledRunHost> {
  const environment = dependencies.environment ?? process.env;
  const journalStore = createFileJournalStore(dependencies.userDataPath);
  const { journal, outcome: journalOutcome } =
    await RunJournal.open(journalStore);

  const selection = planRunHostAdapter(
    environment,
    dependencies.launchGate,
    dependencies.adapterOverride,
  );

  const adapterKind = selection.kind;
  let adapterFactory: HarnessAdapterFactory;
  let adapterAvailable: boolean;
  let modelName: string | null = null;
  let latestDiagnostic: ExecutorDiagnostic | null = null;

  if (dependencies.adapterOverride !== undefined) {
    adapterAvailable = true;
    adapterFactory = dependencies.adapterOverride.factory;
    modelName = dependencies.adapterOverride.label;
  } else if (selection.kind === 'controlled') {
    adapterAvailable = true;
    adapterFactory =
      selection.scriptPath !== null
        ? createControlledAdapterFactory(
            await loadControlledScript(selection.scriptPath),
          )
        : createControlledAdapterFactory();
  } else {
    const preflight = diagnosePiPreflight(environment);
    const config = preflight.config;
    adapterAvailable = preflight.available;
    latestDiagnostic = preflight.diagnostic;
    adapterFactory =
      config !== null
        ? createPiAdapterFactory(config, environment, {
            onDiagnostic: (diagnostic) => {
              latestDiagnostic = diagnostic;
            },
          })
        : (): never => {
            throw new Error('Pi 执行器尚未完成配置。');
          };
    modelName = config?.modelId ?? null;
  }

  const manager = new RunManager({
    journal,
    adapterFactory,
    adapterKind,
    modelName,
    adapterAvailable,
    resolveProject: dependencies.resolveProject,
    windowBindings: dependencies.windowBindings,
    sender: dependencies.sender,
    editDependencies: {
      resolveProjectRoot: async (projectId) =>
        (await dependencies.resolveProject(projectId))?.root ?? null,
      journalPath: join(dependencies.userDataPath, 'write-journal.jsonl'),
    },
  });

  if (journalOutcome.ok) {
    const restored = journal.restorePending();
    for (const accept of restored.restarted) {
      manager.restoreTombstone(accept);
    }
  } else {
    const issue: RunHostJournalIssue = {
      reason: journalOutcome.reason ?? 'LOAD_FAILED',
      journalPath: runJournalFilePath(dependencies.userDataPath),
    };
    if (dependencies.onJournalUnavailable !== undefined) {
      dependencies.onJournalUnavailable(issue);
    } else {
      console.warn(
        `[pioneer:run-host] Run journal unavailable (${issue.reason}); run admissions disabled until ${issue.journalPath} is repaired or replaced.`,
      );
    }
  }

  return {
    manager,
    journal,
    journalOutcome,
    adapterKind,
    adapterAvailable,
    modelName,
    getDiagnostic: () => latestDiagnostic,
  };
}

/**
 * Projects the assembled run host into the narrow Settings executor status
 * snapshot. All diagnostics are pre-sanitized and contain zero credentials,
 * stack traces, or local absolute paths.
 */
export function resolveRunHostExecutorInfo(
  host: AssembledRunHost | null,
): SettingsExecutorInfo {
  if (host === null) {
    const diagnostic: ExecutorDiagnostic = {
      category: 'runtime_error',
      summary: '本机执行器尚未初始化。',
      nextStep: '请稍候片刻或重启应用后重试。',
    };
    return {
      kind: 'pi',
      available: false,
      modelName: null,
      reason: formatExecutorDiagnosticReason(diagnostic),
      diagnostic,
    };
  }
  const diagnostic = host.getDiagnostic();
  if (host.adapterKind === 'controlled') {
    return {
      kind: 'controlled',
      available: host.adapterAvailable,
      modelName: host.modelName,
      reason: host.adapterAvailable
        ? null
        : '受控测试适配器尚未就绪。请检查开发或验收启动参数后重试。',
      diagnostic: null,
    };
  }
  if (!host.adapterAvailable) {
    const fallback: ExecutorDiagnostic = {
      category: 'missing_credentials',
      summary: '缺少模型运行时配置或 API 凭据。',
      nextStep:
        '请设置 PIONEER_PI_PROVIDER_ID、PIONEER_PI_MODEL_ID、PIONEER_PI_API_KEY_ENV 及对应 API Key 后重启应用。',
    };
    const effective = diagnostic ?? fallback;
    return {
      kind: 'pi',
      available: false,
      modelName: host.modelName,
      reason: formatExecutorDiagnosticReason(effective),
      diagnostic: effective,
    };
  }
  return {
    kind: 'pi',
    available: true,
    modelName: host.modelName,
    reason:
      diagnostic === null ? null : formatExecutorDiagnosticReason(diagnostic),
    diagnostic,
  };
}
