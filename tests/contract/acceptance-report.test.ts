import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';

import {
  acceptanceChannels,
  buildPackagedAcceptanceReport,
  writePackagedAcceptanceReport,
} from '../../apps/desktop/src/main/acceptance-report';
import {
  IPC_CHANNELS,
  WRITE_IPC_CHANNELS,
} from '../../apps/desktop/src/shared/contracts/ipc';
import { RUN_IPC_CHANNELS } from '../../apps/desktop/src/shared/contracts/run-ipc';
import {
  SESSION_CLOSE_REQUESTED_CHANNEL,
  SESSION_IPC_CHANNELS,
} from '../../apps/desktop/src/shared/contracts/session-ipc';
import { SETTINGS_IPC_CHANNELS } from '../../apps/desktop/src/shared/contracts/settings';

const temporaryDirectories: string[] = [];

afterEach(async () => {
  await Promise.all(
    temporaryDirectories
      .splice(0)
      .map((directory) => rm(directory, { force: true, recursive: true })),
  );
});

const fixedNow = (): Date => new Date('2026-11-02T00:00:00.000Z');

describe('packaged acceptance startup report', () => {
  it('copies the catalog and run host facts without sharing their arrays', () => {
    const report = buildPackagedAcceptanceReport({
      isPackaged: true,
      electronVersion: '44.2.0',
      nodeVersion: 'v24.20.0',
      platform: 'win32',
      processId: 4242,
      startedAt: '2026-11-02T00:00:00.000Z',
      userDataRoot: 'C:\\profile',
      executablePath: 'C:\\app\\@pioneer-desktop.exe',
      catalog: {
        rootPath: 'C:\\workspace',
        projects: [
          {
            id: 'project-1',
            name: 'alpha-app',
            absolutePath: 'C:\\workspace\\alpha-app',
          },
        ],
        warnings: [{ code: 'METADATA_INVALID', path: 'C:\\workspace\\bad' }],
      },
      runHost: {
        adapterKind: 'controlled',
        adapterAvailable: true,
        modelName: null,
      },
      now: fixedNow,
    });

    expect(report).toEqual({
      kind: 'pioneer-packaged-acceptance-startup',
      schemaVersion: 1,
      isPackaged: true,
      electronVersion: '44.2.0',
      nodeVersion: 'v24.20.0',
      platform: 'win32',
      processId: 4242,
      startedAt: '2026-11-02T00:00:00.000Z',
      reportedAt: '2026-11-02T00:00:00.000Z',
      userDataRoot: 'C:\\profile',
      executablePath: 'C:\\app\\@pioneer-desktop.exe',
      workspaceRoot: 'C:\\workspace',
      projects: [
        {
          id: 'project-1',
          name: 'alpha-app',
          absolutePath: 'C:\\workspace\\alpha-app',
        },
      ],
      warnings: [{ code: 'METADATA_INVALID', path: 'C:\\workspace\\bad' }],
      adapterKind: 'controlled',
      adapterAvailable: true,
      modelName: null,
      channels: acceptanceChannels(),
    });
    // The builder must copy the channel list, not share the source array.
    report.channels.push('mutated:after-build');
    expect(acceptanceChannels()).not.toContain('mutated:after-build');
  });

  it('reports the union of every wired channel map exactly once', () => {
    const expectedUnion = [
      ...Object.values(IPC_CHANNELS),
      ...Object.values(WRITE_IPC_CHANNELS),
      ...Object.values(SETTINGS_IPC_CHANNELS),
      ...Object.values(SESSION_IPC_CHANNELS),
      SESSION_CLOSE_REQUESTED_CHANNEL,
      ...Object.values(RUN_IPC_CHANNELS),
    ];
    const channels = acceptanceChannels();

    expect(new Set(channels).size).toBe(channels.length);
    expect(new Set(channels)).toEqual(new Set(expectedUnion));
    expect(channels).toEqual(expect.arrayContaining(expectedUnion));
    expect(channels).toContain(SETTINGS_IPC_CHANNELS.load);
    expect(channels).toContain(WRITE_IPC_CHANNELS.execution);
  });

  it('writes the report through a temporary sibling and leaves no temp file', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'pioneer-report-'));
    temporaryDirectories.push(directory);
    const reportPath = join(directory, 'startup-report.json');
    const report = buildPackagedAcceptanceReport({
      isPackaged: true,
      electronVersion: '44.2.0',
      nodeVersion: 'v24.20.0',
      platform: 'win32',
      processId: 4242,
      startedAt: '2026-11-02T00:00:00.000Z',
      userDataRoot: 'C:\\profile',
      executablePath: 'C:\\app\\@pioneer-desktop.exe',
      catalog: { rootPath: null, projects: [], warnings: [] },
      runHost: {
        adapterKind: 'pi',
        adapterAvailable: false,
        modelName: null,
      },
      now: fixedNow,
    });

    await writePackagedAcceptanceReport(reportPath, report);

    expect(JSON.parse(await readFile(reportPath, 'utf-8'))).toEqual(report);
    expect(await readdir(directory)).toEqual(['startup-report.json']);
  });
});
