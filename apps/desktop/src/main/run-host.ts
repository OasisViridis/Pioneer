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
  piCredentialPresent,
  resolvePiRuntimeConfig,
} from './harness/pi-adapter';

export function runJournalFilePath(userDataPath: string): string {
  return join(userDataPath, 'runs', 'journal.jsonl');
}

/**
 * Atomic whole-file journal storage on top of the shared writer, so two writers
 * can never share one temporary file and a failed write leaves no fragment.
 */
export function createFileJournalStore(userDataPath: string): RunJournalStore {
  const directory = join(userDataPath, 'runs');
  const file = runJournalFilePath(userDataPath);
  return {
    load: async () => {
      try {
        return await readFile(file, 'utf-8');
      } catch {
        return null;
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
    const config = resolvePiRuntimeConfig(environment);
    adapterAvailable =
      config !== null && piCredentialPresent(config, environment);
    adapterFactory =
      config !== null
        ? createPiAdapterFactory(config, environment)
        : (): never => {
            throw new Error('Pi run adapter is not configured.');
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
  };
}
