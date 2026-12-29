import {
  _electron as electron,
  type ElectronApplication,
  type Page,
} from '@playwright/test';
import { mkdir } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';

export const repositoryRoot = process.cwd();
export const desktopDir = path.join(repositoryRoot, 'apps', 'desktop');
export const libraryFixtureRoot = path.join(
  repositoryRoot,
  'tests',
  'fixtures',
  'workspaces',
  'library',
);
export const electronExecutablePath = createRequire(
  path.join(desktopDir, 'package.json'),
)('electron') as string;

export async function launchDesktop(
  userDataDir: string,
  overrides: Record<string, string> = {},
): Promise<ElectronApplication> {
  await mkdir(userDataDir, { recursive: true });
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    PIONEER_E2E: '1',
    PIONEER_E2E_ROOT: libraryFixtureRoot,
    PIONEER_E2E_USER_DATA: userDataDir,
    ...overrides,
  };
  delete env.ELECTRON_RUN_AS_NODE;
  return electron.launch({
    executablePath: electronExecutablePath,
    args: [desktopDir],
    env: Object.fromEntries(
      Object.entries(env).filter(
        (entry): entry is [string, string] => entry[1] !== undefined,
      ),
    ),
  });
}

export async function closeDesktop(
  application: ElectronApplication | null,
): Promise<void> {
  if (application === null) return;
  try {
    await application.close();
  } catch {
    application.process().kill();
  }
}

/** Drive the public UI; project identity and conversation identity remain separate. */
export async function newSessionForProject(
  page: Page,
  projectName: string,
  title = projectName,
): Promise<void> {
  await page.getByRole('tab', { name: '主页', exact: true }).click();
  await page
    .getByRole('button', { name: `打开项目 ${projectName}`, exact: true })
    .click();
  await page.getByRole('button', { name: '新建会话', exact: true }).click();
  await page.getByRole('button', { name: '重命名会话', exact: true }).click();
  await page
    .getByRole('textbox', { name: '会话名称', exact: true })
    .fill(title);
  await page.getByRole('button', { name: '保存名称', exact: true }).click();
}
