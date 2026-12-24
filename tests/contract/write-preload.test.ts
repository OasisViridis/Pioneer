import { createHash } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import { createWriteApi } from '../../apps/desktop/src/preload/write-api';
import { WRITE_IPC_CHANNELS } from '../../apps/desktop/src/shared/contracts/ipc';

const SESSION_ID = 'session:alpha';
const PROJECT_ID = 'project:alpha';
const RUN_ID = 'run:alpha';
const REVISION = 2;
const WINDOW_EPOCH = 3;
const COMPLETED_AT = '2026-11-03T12:00:00.000Z';

function sha256Of(text: string): string {
  return createHash('sha256').update(Buffer.from(text, 'utf8')).digest('hex');
}

function stateOf(text: string) {
  return {
    kind: 'file' as const,
    bytes: Buffer.byteLength(text, 'utf8'),
    sha256: sha256Of(text),
  };
}

const prepareRequest = {
  action: 'prepare' as const,
  sessionId: SESSION_ID,
  projectId: PROJECT_ID,
  runId: RUN_ID,
  revision: REVISION,
  targetPath: 'README.md',
  mode: 'workspace_write' as const,
};

const executionRequest = {
  version: 1 as const,
  sessionId: SESSION_ID,
  projectId: PROJECT_ID,
  runId: RUN_ID,
  revision: REVISION,
  windowEpoch: WINDOW_EPOCH,
  permission: {
    version: 1 as const,
    sessionId: SESSION_ID,
    projectId: PROJECT_ID,
    mode: 'workspace_write' as const,
    scope: 'all_targets' as const,
    protectedPaths: ['.git'],
    webContentsId: 7,
    windowEpoch: WINDOW_EPOCH,
    grantedAt: COMPLETED_AT,
    riskAcknowledged: false,
  },
  targets: [
    {
      path: 'README.md',
      before: stateOf('a'),
      identity: null,
      after: stateOf('b'),
      content: 'b',
    },
  ],
};

const executeAction = {
  action: 'execute' as const,
  request: executionRequest,
};

const prepareReply = {
  ok: true as const,
  request: executionRequest,
  beforePreview: 'a',
};

const executeReply = {
  version: 1 as const,
  ok: false,
  status: 'rejected' as const,
  code: 'INVALID_REQUEST' as const,
  permissionCode: null,
  targets: [],
  verification: 'not_attempted' as const,
  restore: 'not_attempted' as const,
  completedAt: COMPLETED_AT,
  runId: null,
  revision: null,
};

describe('write preload facade', () => {
  it('routes prepare and execute through the single fixed write channel with one validated argument', async () => {
    const invoke = vi
      .fn()
      .mockResolvedValueOnce(prepareReply)
      .mockResolvedValueOnce(executeReply);
    const api = createWriteApi({ invoke });

    await expect(api.prepareWrite(prepareRequest)).resolves.toEqual(
      prepareReply,
    );
    await expect(api.executeWrite(executeAction)).resolves.toEqual(
      executeReply,
    );
    expect(invoke.mock.calls).toEqual([
      [WRITE_IPC_CHANNELS.execution, prepareRequest],
      [WRITE_IPC_CHANNELS.execution, executeAction],
    ]);
  });

  it('rejects invalid requests and extra fields before invoking main', async () => {
    const invoke = vi.fn();
    const api = createWriteApi({ invoke });

    await expect(
      api.prepareWrite({ ...prepareRequest, extra: true } as never),
    ).rejects.toThrow();
    await expect(
      api.prepareWrite({ ...prepareRequest, mode: 'full_access' } as never),
    ).rejects.toThrow();
    await expect(
      api.prepareWrite({ ...prepareRequest, action: 'execute' } as never),
    ).rejects.toThrow();
    await expect(
      api.executeWrite({ ...executeAction, extra: true } as never),
    ).rejects.toThrow();
    await expect(
      api.executeWrite({
        ...executeAction,
        request: { ...executionRequest, extra: true },
      } as never),
    ).rejects.toThrow();
    await expect(
      api.executeWrite({
        action: 'execute',
        request: {
          ...executionRequest,
          permission: {
            ...executionRequest.permission,
            sessionId: 'session:other',
          },
        },
      } as never),
    ).rejects.toThrow();
    expect(invoke).not.toHaveBeenCalled();
  });

  it('rejects malformed main replies including extra fields', async () => {
    const invoke = vi
      .fn()
      .mockResolvedValueOnce({ ...prepareReply, extra: true })
      .mockResolvedValueOnce({ ...executeReply, extra: true });
    const api = createWriteApi({ invoke });

    await expect(api.prepareWrite(prepareRequest)).rejects.toThrow();
    await expect(api.executeWrite(executeAction)).rejects.toThrow();
  });
});
