import { execFileSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';

interface GuardedJjSmokeSummary {
  hasGitDriver: boolean;
  hasJjDriver: boolean;
  initErrorTag: string;
  gitOnlyJjDetect: unknown;
  gitOnlyAutoKind: string | null;
  jjLive: {
    available: boolean;
    detectedKind: string | null;
    unrecordedRestoreReturned: boolean | null;
    diffContainsEdit: boolean;
    restoredOriginalContent: boolean;
  };
}

describe('ADR-0005 GuardedJjVcsDriver registered in @pioneer/server VcsDriverRegistry', () => {
  it('registers jj alongside git, refuses initRepository, stays inactive on Git-only repos, and runs real jj op checkpoint capture/diff/restore', () => {
    const stdout = execFileSync(
      process.execPath,
      ['apps/server/src/vcs/guarded-jj.smoke.ts'],
      {
        cwd: process.cwd(),
        encoding: 'utf8',
        timeout: 30_000,
      },
    );
    const lines = stdout
      .trim()
      .split(/\r?\n/)
      .filter((line) => line.trim().startsWith('{'));
    const lastLine = lines.at(-1);
    expect(lastLine).toBeTruthy();
    const result = JSON.parse(lastLine ?? '{}') as GuardedJjSmokeSummary;

    expect(result.hasGitDriver).toBe(true);
    expect(result.hasJjDriver).toBe(true);
    expect(result.initErrorTag).toBe('VcsUnsupportedOperationError');
    expect(result.gitOnlyJjDetect).toBeNull();
    expect(result.gitOnlyAutoKind).toBe('git');

    if (result.jjLive.available) {
      expect(result.jjLive.detectedKind).toBe('jj');
      expect(result.jjLive.diffContainsEdit).toBe(true);
      expect(result.jjLive.unrecordedRestoreReturned).toBe(false);
      expect(result.jjLive.restoredOriginalContent).toBe(true);
    }
  });
});
