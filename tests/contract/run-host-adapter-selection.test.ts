import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';

import {
  assembleRunHost,
  createFileJournalStore,
  planRunHostAdapter,
  selectRunHostAdapter,
  type RunHostAdapterOverride,
  type RunHostEnvironment,
  type RunHostJournalIssue,
} from '../../apps/desktop/src/main/run-host';
import { RunJournal } from '../../apps/desktop/src/main/harness/run-journal';

const developmentGate = {
  isPackaged: false,
  acceptanceRunScriptPath: null,
} as const;

describe('run host adapter selection', () => {
  it('uses the Pi adapter when no launch seam is active', () => {
    expect(selectRunHostAdapter({}, developmentGate)).toEqual({ kind: 'pi' });
    expect(
      selectRunHostAdapter(
        { PIONEER_E2E_RUN_ADAPTER: 'controlled' },
        developmentGate,
      ),
    ).toEqual({ kind: 'pi' });
    expect(selectRunHostAdapter({ PIONEER_E2E: '1' }, developmentGate)).toEqual(
      {
        kind: 'pi',
      },
    );
  });

  it('keeps the development E2E guard behavior for the controlled adapter', () => {
    const environment: RunHostEnvironment = {
      PIONEER_E2E: '1',
      PIONEER_E2E_RUN_ADAPTER: 'controlled',
    };

    expect(selectRunHostAdapter(environment, developmentGate)).toEqual({
      kind: 'controlled',
      scriptPath: null,
    });
    expect(
      selectRunHostAdapter(
        {
          ...environment,
          PIONEER_E2E_RUN_SCRIPT: 'C:\\evidence\\run-script.json',
        },
        developmentGate,
      ),
    ).toEqual({
      kind: 'controlled',
      scriptPath: 'C:\\evidence\\run-script.json',
    });
  });

  it('ignores the development E2E variables inside a packaged build', () => {
    expect(
      selectRunHostAdapter(
        {
          PIONEER_E2E: '1',
          PIONEER_E2E_RUN_ADAPTER: 'controlled',
          PIONEER_E2E_RUN_SCRIPT: 'C:\\evidence\\run-script.json',
        },
        { isPackaged: true, acceptanceRunScriptPath: null },
      ),
    ).toEqual({ kind: 'pi' });
  });

  it('selects the controlled adapter only from a packaged acceptance script', () => {
    expect(
      selectRunHostAdapter(
        {},
        {
          isPackaged: true,
          acceptanceRunScriptPath: 'C:\\evidence\\run-script.json',
        },
      ),
    ).toEqual({
      kind: 'controlled',
      scriptPath: 'C:\\evidence\\run-script.json',
    });
  });

  it('uses an injected exhibition override without any environment switch', () => {
    const override: RunHostAdapterOverride = {
      factory: () => {
        throw new Error('unused');
      },
      label: '离线受控演示',
    };

    expect(planRunHostAdapter({}, developmentGate, undefined)).toEqual({
      kind: 'pi',
    });
    expect(
      planRunHostAdapter(
        {
          PIONEER_E2E: '1',
          PIONEER_E2E_RUN_ADAPTER: 'controlled',
        },
        developmentGate,
        undefined,
      ),
    ).toEqual({ kind: 'controlled', scriptPath: null });
    expect(
      planRunHostAdapter(
        { PIONEER_E2E: '1', PIONEER_E2E_RUN_ADAPTER: 'controlled' },
        developmentGate,
        override,
      ),
    ).toEqual({ kind: 'controlled', scriptPath: null });
    expect(
      planRunHostAdapter(
        {},
        { isPackaged: true, acceptanceRunScriptPath: null },
        override,
      ),
    ).toEqual({ kind: 'controlled', scriptPath: null });
  });

  it('assembles the Pi host from the injected environment rather than process.env', async () => {
    const userDataPath = await mkdtemp(join(tmpdir(), 'pioneer-run-host-'));
    const keyVariable = 'PIONEER_ISSUE156_TEST_API_KEY';
    const previous = process.env[keyVariable];
    Reflect.deleteProperty(process.env, keyVariable);
    try {
      const baseEnvironment: RunHostEnvironment = {
        PIONEER_PI_PROVIDER_ID: 'deepseek',
        PIONEER_PI_MODEL_ID: 'injected-model',
        PIONEER_PI_API_KEY_ENV: keyVariable,
      };
      const injected = await assembleRunHost({
        userDataPath,
        environment: {
          ...baseEnvironment,
          [keyVariable]: 'injected-only',
        },
        launchGate: developmentGate,
        resolveProject: () => Promise.resolve(null),
        windowBindings: { epochFor: () => null },
        sender: { send: () => undefined },
      });
      expect(injected.adapterKind).toBe('pi');
      expect(injected.adapterAvailable).toBe(true);
      expect(injected.modelName).toBe('injected-model');
      expect(injected.journalOutcome).toEqual({ ok: true });
      expect(injected.journal.isAvailable()).toBe(true);

      process.env[keyVariable] = 'global-only';
      const globalOnly = await assembleRunHost({
        userDataPath,
        environment: baseEnvironment,
        launchGate: developmentGate,
        resolveProject: () => Promise.resolve(null),
        windowBindings: { epochFor: () => null },
        sender: { send: () => undefined },
      });
      expect(globalOnly.adapterKind).toBe('pi');
      expect(globalOnly.adapterAvailable).toBe(false);
      expect(globalOnly.modelName).toBe('injected-model');
    } finally {
      if (previous === undefined)
        Reflect.deleteProperty(process.env, keyVariable);
      else process.env[keyVariable] = previous;
      await rm(userDataPath, { recursive: true, force: true });
    }
  });

  it('preserves a corrupt journal and reports the load failure while assembling', async () => {
    const userDataPath = await mkdtemp(
      join(tmpdir(), 'pioneer-run-host-corrupt-'),
    );
    try {
      const runsDirectory = join(userDataPath, 'runs');
      await mkdir(runsDirectory, { recursive: true });
      const journalPath = join(runsDirectory, 'journal.jsonl');
      const corruptContents = `${JSON.stringify({
        kind: 'accept',
        runId: 'run:corrupt-fixture',
        sessionId: 'session:test',
        projectId: 'project:test',
        revision: 1,
        taskDigest: 'deadbeef',
        adapter: 'controlled',
        windowEpoch: 1,
        rootRevision: 0,
        requestId: 'request:corrupt-fixture',
        at: new Date('2026-12-19T00:00:00.000Z').toISOString(),
      })}\n{not valid journal json\n`;
      await writeFile(journalPath, corruptContents, 'utf-8');

      const reportedIssues: RunHostJournalIssue[] = [];
      const assembled = await assembleRunHost({
        userDataPath,
        environment: {},
        launchGate: developmentGate,
        resolveProject: () => Promise.resolve(null),
        windowBindings: { epochFor: () => null },
        sender: { send: () => undefined },
        onJournalUnavailable: (issue) => {
          reportedIssues.push(issue);
        },
      });

      expect(assembled.journalOutcome).toEqual({
        ok: false,
        reason: 'LOAD_FAILED',
      });
      expect(assembled.journal.isAvailable()).toBe(false);
      expect(reportedIssues).toEqual([{ reason: 'LOAD_FAILED', journalPath }]);
      await new Promise((resolve) => setTimeout(resolve, 25));
      await expect(readFile(journalPath, 'utf-8')).resolves.toBe(
        corruptContents,
      );

      const warnSpy = vi
        .spyOn(console, 'warn')
        .mockImplementation(() => undefined);
      try {
        await assembleRunHost({
          userDataPath,
          environment: {},
          launchGate: developmentGate,
          resolveProject: () => Promise.resolve(null),
          windowBindings: { epochFor: () => null },
          sender: { send: () => undefined },
        });
        expect(warnSpy).toHaveBeenCalledTimes(1);
        expect(warnSpy.mock.calls[0]?.[0]).toContain('LOAD_FAILED');
        expect(warnSpy.mock.calls[0]?.[0]).toContain(journalPath);
      } finally {
        warnSpy.mockRestore();
      }
    } finally {
      await rm(userDataPath, { recursive: true, force: true });
    }
  });

  it('treats ENOENT as an empty journal but fails closed on EACCES/EBUSY read errors without overwriting history', async () => {
    const userDataPath = await mkdtemp(
      join(tmpdir(), 'pioneer-run-host-enoent-'),
    );
    try {
      // Missing journal file (ENOENT) opens cleanly as empty
      const missingStore = createFileJournalStore(userDataPath);
      await expect(missingStore.load()).resolves.toBeNull();
      const emptyOpen = await RunJournal.open(missingStore);
      expect(emptyOpen.outcome).toEqual({ ok: true });
      expect(emptyOpen.journal.isAvailable()).toBe(true);

      // Non-ENOENT errors (EACCES / EBUSY) must propagate so RunJournal marks LOAD_FAILED
      for (const code of ['EACCES', 'EBUSY'] as const) {
        const error = Object.assign(new Error(`simulated ${code}`), { code });
        const lockedStore = createFileJournalStore(userDataPath, {
          readFile: () => Promise.reject(error),
        });
        await expect(lockedStore.load()).rejects.toMatchObject({ code });
        const opened = await RunJournal.open(lockedStore);
        expect(opened.outcome).toEqual({ ok: false, reason: 'LOAD_FAILED' });
        expect(opened.journal.isAvailable()).toBe(false);
        await expect(
          opened.journal.appendAccept({
            kind: 'accept',
            runId: 'run:blocked',
            sessionId: 'session:s',
            projectId: 'project:p',
            revision: 1,
            taskDigest: 'deadbeef',
            adapter: 'controlled',
            windowEpoch: 1,
            rootRevision: 0,
            requestId: 'req:blocked',
            at: new Date('2026-12-24T00:00:00.000Z').toISOString(),
          }),
        ).resolves.toBe(false);
      }
    } finally {
      await rm(userDataPath, { recursive: true, force: true });
    }
  });
});
