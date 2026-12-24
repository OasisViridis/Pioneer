import { realpathSync } from 'node:fs';
import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  isPathInsideOrEqual,
  requireExistingAbsoluteDirectory,
} from '../../apps/desktop/src/main/launch-paths';

const temporaryDirectories: string[] = [];

async function createTemporaryDirectory(): Promise<string> {
  const directory = await mkdtemp(join(tmpdir(), 'pioneer-launch-paths-'));
  temporaryDirectories.push(directory);
  return directory;
}

afterEach(async () => {
  await Promise.all(
    temporaryDirectories
      .splice(0)
      .map((directory) => rm(directory, { recursive: true, force: true })),
  );
});

describe('launch path validation', () => {
  it('rejects a regular file passed as an existing absolute directory', async () => {
    const directory = await createTemporaryDirectory();
    const file = join(directory, 'not-a-directory.txt');
    await writeFile(file, 'hello', 'utf8');

    expect(() =>
      requireExistingAbsoluteDirectory('PIONEER_E2E_ROOT', file),
    ).toThrow(/PIONEER_E2E_ROOT must be an existing absolute directory/);
  });

  it('canonicalizes a linked directory to its real path', async (context) => {
    const directory = await createTemporaryDirectory();
    const realDirectory = join(directory, 'real');
    const linkedDirectory = join(directory, 'linked');
    await mkdir(realDirectory);
    try {
      await symlink(
        realDirectory,
        linkedDirectory,
        process.platform === 'win32' ? 'junction' : 'dir',
      );
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      if (
        code === 'EPERM' ||
        code === 'EACCES' ||
        code === 'ENOTSUP' ||
        code === 'UNKNOWN'
      ) {
        context.skip();
        return;
      }
      throw error;
    }

    const canonical = requireExistingAbsoluteDirectory(
      'PIONEER_E2E_ROOT',
      linkedDirectory,
    );

    expect(canonical).toBe(realpathSync(realDirectory));
    expect(canonical).not.toBe(linkedDirectory);
  });

  it('rejects a sibling directory that shares a prefix and accepts equality', () => {
    const parent = process.platform === 'win32' ? 'C:\\alpha' : '/alpha';
    const sibling = `${parent}2`;
    expect(isPathInsideOrEqual(parent, sibling)).toBe(false);
    expect(isPathInsideOrEqual(parent, parent)).toBe(true);
    expect(isPathInsideOrEqual(parent, join(parent, 'nested'))).toBe(true);
  });

  it('folds path case on Windows', (context) => {
    if (process.platform !== 'win32') {
      context.skip();
      return;
    }
    expect(isPathInsideOrEqual('C:\\Alpha', 'c:\\alpha')).toBe(true);
    expect(isPathInsideOrEqual('C:\\Alpha', 'c:\\alpha\\file.txt')).toBe(true);
    expect(isPathInsideOrEqual('C:\\Alpha', 'c:\\Alpha2')).toBe(false);
  });
});
