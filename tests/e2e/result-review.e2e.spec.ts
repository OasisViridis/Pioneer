import { cp, mkdir, readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import {
  test,
  expect,
  _electron as electron,
  type ElectronApplication,
  type Locator,
  type Page,
} from '@playwright/test';

import { newSessionForProject } from './session-ui';
import {
  captureFixtureHash,
  captureFixtureHashAfterClose,
} from './fixture-integrity';

/**
 * Issue #21 Real E2E: the 改动 and 产物 panels show the file a run actually
 * wrote, name its session/run/revision, and re-check the current disk content.
 * The controlled adapter drives the real main → preload → renderer path and
 * the real file IO; the temporary workspace copy is the only writable target.
 * A later external edit must be reported as stale, never as a passing result.
 */

const desktop = path.join(process.cwd(), 'apps/desktop');
const fixtures = path.join(process.cwd(), 'tests/fixtures/workspaces/library');
const executablePath = createRequire(path.join(desktop, 'package.json'))(
  'electron',
) as string;

test.setTimeout(90_000);

const launchApplication = async (
  workspace: string,
  userData: string,
  script: string,
): Promise<ElectronApplication> => {
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    PIONEER_E2E: '1',
    PIONEER_E2E_ROOT: workspace,
    PIONEER_E2E_USER_DATA: userData,
    PIONEER_E2E_RUN_ADAPTER: 'controlled',
    PIONEER_E2E_RUN_SCRIPT: script,
  };
  delete env.ELECTRON_RUN_AS_NODE;
  return electron.launch({
    executablePath,
    args: [desktop],
    env: Object.fromEntries(
      Object.entries(env).filter(
        (entry): entry is [string, string] => entry[1] !== undefined,
      ),
    ),
  });
};

type PanelLabel = '改动' | '产物';

const panelIds: Record<PanelLabel, string> = {
  改动: 'diff',
  产物: 'outputs',
};

const dockPanel = (page: Page, label: PanelLabel): Locator =>
  page.locator(`.dock-panel[data-panel-id="${panelIds[label]}"]`);

const openPanel = async (page: Page, label: PanelLabel): Promise<void> => {
  await page.getByLabel('模块', { exact: true }).click();
  const item = page
    .locator('details.module-picker')
    .getByRole('button', { name: label });
  await expect(item).toBeVisible();
  if ((await item.getAttribute('aria-pressed')) !== 'true') await item.click();
  await page.getByLabel('模块', { exact: true }).press('Escape');
  await expect(dockPanel(page, label)).toBeVisible();
};

const resizeWorkbench = async (
  application: ElectronApplication,
  width: number,
  height: number,
): Promise<void> => {
  await application.evaluate(
    ({ BrowserWindow }, size) => {
      BrowserWindow.getAllWindows()[0]?.setContentSize(size.width, size.height);
    },
    { width, height },
  );
};

interface FixtureCopy {
  workspace: string;
  userData: string;
  target: string;
  original: string;
  before: string;
  after: string;
}

async function prepareWorkspace(testInfo: {
  outputPath: (name: string) => string;
}): Promise<FixtureCopy> {
  const workspace = testInfo.outputPath('workspace');
  const userData = testInfo.outputPath('user-data');
  await mkdir(userData, { recursive: true });
  await cp(fixtures, workspace, { recursive: true });
  const target = path.join(workspace, 'alpha-app/README.md');
  const original = await readFile(target, 'utf8');
  const before =
    original +
    '\n## Setup\n\nInstall the dependencies.\nStart the application.\n\nThis unchanged section is outside the diff.\n';
  await writeFile(target, before);
  const after = before.replace(
    'An alpha application fixture.',
    'A result-reviewed application fixture.',
  );
  return { workspace, userData, target, original, before, after };
}

async function startWriteRun(page: Page): Promise<void> {
  await page.locator('details.run-log summary').click();
  await page
    .getByRole('textbox', { name: '运行任务' })
    .fill('把 README 的介绍改成结果审阅后的说明。');
  await page
    .getByRole('combobox', { name: '文件权限' })
    .selectOption('workspace_write');
  await page.getByRole('radio', { name: /README.md/ }).check();
  await page.getByRole('button', { name: '启动运行', exact: true }).click();
  await expect(page.locator('.run-status')).toContainText('已完成', {
    timeout: 15_000,
  });
  await expect(
    page.getByText('已修改文件：README.md', { exact: true }),
  ).toBeVisible();
}

test('artifact panel shows the recorded file, current version and no fake verification', async ({}, info) => {
  const fixtureHash = await captureFixtureHash(fixtures);
  const copy = await prepareWorkspace(info);
  const script = info.outputPath('script.json');
  await writeFile(
    script,
    JSON.stringify({
      steps: [
        {
          action: 'tool',
          request: { tool: 'read_file', arguments: { path: 'README.md' } },
        },
        {
          action: 'tool',
          request: {
            tool: 'edit_file',
            arguments: {
              path: 'README.md',
              oldText: 'An alpha application fixture.',
              newText: 'A result-reviewed application fixture.',
            },
          },
        },
        {
          action: 'tool',
          request: { tool: 'read_file', arguments: { path: 'README.md' } },
        },
        { action: 'text', text: '已修改所选说明文字。' },
        { action: 'complete' },
      ],
    }),
  );
  const app = await launchApplication(copy.workspace, copy.userData, script);
  try {
    const page = await app.firstWindow();
    await resizeWorkbench(app, 1600, 1400);
    await newSessionForProject(page, 'alpha-app', 'result-review');
    await startWriteRun(page);
    await expect.poll(() => readFile(copy.target, 'utf8')).toBe(copy.after);

    await openPanel(page, '产物');
    const outputs = dockPanel(page, '产物');
    await expect(outputs.locator('.run-outputs__identity')).toContainText(
      'README.md',
    );
    await expect(outputs.locator('.run-outputs__identity')).toContainText(
      '会话 · result-review',
    );
    await expect(outputs.locator('.run-outputs__identity')).toContainText(
      /运行 run:[0-9a-f]{32} · 修订 1/,
    );
    await expect(outputs.locator('.run-outputs__badge')).toHaveText(
      '已写入并核对',
    );
    await expect(
      outputs.getByText('当前文件与本次运行已核对的写入一致。', {
        exact: true,
      }),
    ).toBeVisible();
    await expect(outputs.locator('.run-outputs__preview')).toContainText(
      'A result-reviewed application fixture.',
    );
    await expect(outputs.locator('.run-outputs__preview')).toContainText(
      'This unchanged section is outside the diff.',
    );

    await outputs.getByRole('tab', { name: '文件清单' }).click();
    await expect(
      outputs.getByText('UTF-8 文本', { exact: true }),
    ).toBeVisible();
    await expect(
      outputs.getByText('运行后版本', { exact: true }),
    ).toBeVisible();
    await expect(outputs.getByText('当前版本', { exact: true })).toBeVisible();
    await expect(outputs.locator('.metadata-list')).toContainText(
      /SHA-256 [0-9a-f]{12}…/,
    );

    await outputs.getByRole('tab', { name: '验收记录' }).click();
    await expect(outputs.getByText('独立验收', { exact: true })).toBeVisible();
    await expect(outputs.getByText('未运行', { exact: true })).toBeVisible();
    await expect(
      outputs.getByText(
        '本次运行只记录了写入后的读回核对；没有执行测试、自动验收或人工验收，预览不构成“通过”。',
        { exact: true },
      ),
    ).toBeVisible();

    // A later external edit flips the same record to stale.
    await writeFile(
      copy.target,
      `${copy.after}\n## Changed outside Pioneer\n\nNot part of the run.\n`,
    );
    await outputs.getByRole('tab', { name: '界面预览' }).click();
    await outputs.getByRole('button', { name: '重新核对' }).click();
    await expect(
      outputs.getByText(
        '当前文件在本次运行后已变化；下面的 Diff 和核对只描述当时的内容，不能证明当前文件。',
        { exact: true },
      ),
    ).toBeVisible();
    await expect(outputs.locator('.run-outputs__preview')).toContainText(
      'Changed outside Pioneer',
    );

    // The Diff keeps the historical patch and marks it stale too.
    await openPanel(page, '改动');
    const diff = dockPanel(page, '改动');
    await expect(
      diff.getByText('本次运行 · 已写入并核对', { exact: true }),
    ).toBeVisible();
    await diff.getByRole('button', { name: '重新核对' }).click();
    await expect(
      diff.getByText(
        '当前文件在本次运行后已变化；下面的 Diff 和核对只描述当时的内容，不能证明当前文件。',
        { exact: true },
      ),
    ).toBeVisible();
    await expect(diff.getByLabel('文本改动')).toContainText(
      '+ A result-reviewed application fixture.',
    );

    await page.screenshot({ path: info.outputPath('result-review.png') });
  } finally {
    await app.close();
    expect(await captureFixtureHashAfterClose(fixtures)).toBe(fixtureHash);
    await writeFile(copy.target, copy.original);
    expect(await captureFixtureHash(copy.workspace)).toBe(fixtureHash);
  }
});

test('a restart keeps the recorded result bound and detects a changed file', async ({}, info) => {
  const fixtureHash = await captureFixtureHash(fixtures);
  const copy = await prepareWorkspace(info);
  const script = info.outputPath('script.json');
  await writeFile(
    script,
    JSON.stringify({
      steps: [
        {
          action: 'tool',
          request: { tool: 'read_file', arguments: { path: 'README.md' } },
        },
        {
          action: 'tool',
          request: {
            tool: 'edit_file',
            arguments: {
              path: 'README.md',
              oldText: 'An alpha application fixture.',
              newText: 'A restarted result-reviewed application fixture.',
            },
          },
        },
        { action: 'text', text: '已修改所选说明文字。' },
        { action: 'complete' },
      ],
    }),
  );
  const expected = copy.before.replace(
    'An alpha application fixture.',
    'A restarted result-reviewed application fixture.',
  );
  let app = await launchApplication(copy.workspace, copy.userData, script);
  try {
    let page = await app.firstWindow();
    await resizeWorkbench(app, 1600, 1400);
    await newSessionForProject(page, 'alpha-app', 'restart-result');
    await startWriteRun(page);
    await expect.poll(() => readFile(copy.target, 'utf8')).toBe(expected);
    await openPanel(page, '产物');
    await expect(
      dockPanel(page, '产物').getByText(
        '当前文件与本次运行已核对的写入一致。',
        { exact: true },
      ),
    ).toBeVisible();
    await page.getByRole('button', { name: '保存布局', exact: true }).click();
    await expect
      .poll(async () => {
        const content = await readFile(
          path.join(copy.userData, 'pioneer-session-state.json'),
          'utf8',
        ).catch(() => '');
        return content.includes(
          'A restarted result-reviewed application fixture.',
        );
      })
      .toBe(true);
    await app.close();

    app = await launchApplication(copy.workspace, copy.userData, script);
    page = await app.firstWindow();
    await resizeWorkbench(app, 1600, 1400);
    await page
      .getByRole('tab', { name: 'restart-result', exact: true })
      .click();
    const outputs = dockPanel(page, '产物');
    await expect(outputs).toBeVisible();
    await expect(outputs.locator('.run-outputs__identity')).toContainText(
      '会话 · restart-result',
    );
    await expect(
      outputs.getByText('当前文件与本次运行已核对的写入一致。', {
        exact: true,
      }),
    ).toBeVisible();
    await expect(outputs.locator('.run-outputs__preview')).toContainText(
      'A restarted result-reviewed application fixture.',
    );

    await writeFile(copy.target, `${expected}\n## Changed after restart\n`);
    await outputs.getByRole('button', { name: '重新核对' }).click();
    await expect(
      outputs.getByText(
        '当前文件在本次运行后已变化；下面的 Diff 和核对只描述当时的内容，不能证明当前文件。',
        { exact: true },
      ),
    ).toBeVisible();
  } finally {
    await app.close();
    expect(await captureFixtureHashAfterClose(fixtures)).toBe(fixtureHash);
    await writeFile(copy.target, copy.original);
    expect(await captureFixtureHash(copy.workspace)).toBe(fixtureHash);
  }
});

test('an empty result is shown as empty, not a fake preview', async ({}, info) => {
  const fixtureHash = await captureFixtureHash(fixtures);
  const copy = await prepareWorkspace(info);
  const script = info.outputPath('script.json');
  await writeFile(
    script,
    JSON.stringify({
      steps: [
        {
          action: 'tool',
          request: { tool: 'read_file', arguments: { path: 'README.md' } },
        },
        {
          action: 'tool',
          request: {
            tool: 'edit_file',
            arguments: {
              path: 'README.md',
              oldText: copy.before,
              newText: '',
            },
          },
        },
        { action: 'complete' },
      ],
    }),
  );
  const app = await launchApplication(copy.workspace, copy.userData, script);
  try {
    const page = await app.firstWindow();
    await resizeWorkbench(app, 1600, 1400);
    await newSessionForProject(page, 'alpha-app', 'empty-result');
    await startWriteRun(page);
    await expect.poll(() => readFile(copy.target, 'utf8')).toBe('');

    await openPanel(page, '产物');
    const outputs = dockPanel(page, '产物');
    await expect(outputs.locator('.run-outputs__badge')).toHaveText(
      '已写入并核对',
    );
    await expect(
      outputs.getByText('当前文件为空。', { exact: true }),
    ).toBeVisible();
    await expect(outputs.locator('.run-outputs__preview')).toHaveCount(0);

    await outputs.getByRole('tab', { name: '文件清单' }).click();
    await expect(
      outputs.getByText('运行后版本', { exact: true }),
    ).toBeVisible();
    await expect(outputs.locator('.metadata-list')).toContainText('0 B');
    await outputs.getByRole('tab', { name: '验收记录' }).click();
    await expect(outputs.getByText('未运行', { exact: true })).toBeVisible();
  } finally {
    await app.close();
    expect(await captureFixtureHashAfterClose(fixtures)).toBe(fixtureHash);
    await writeFile(copy.target, copy.original);
    expect(await captureFixtureHash(copy.workspace)).toBe(fixtureHash);
  }
});

test('a failed run shows a real failure, not an empty success', async ({}, info) => {
  const fixtureHash = await captureFixtureHash(fixtures);
  const copy = await prepareWorkspace(info);
  const script = info.outputPath('script.json');
  await writeFile(
    script,
    JSON.stringify({ steps: [{ action: 'fail', code: 'MODEL_FAILED' }] }),
  );
  const app = await launchApplication(copy.workspace, copy.userData, script);
  try {
    const page = await app.firstWindow();
    await resizeWorkbench(app, 1600, 1400);
    await newSessionForProject(page, 'alpha-app', 'failed-result');
    await page.locator('details.run-log summary').click();
    await page
      .getByRole('textbox', { name: '运行任务' })
      .fill('这次运行会失败。');
    await page
      .getByRole('combobox', { name: '文件权限' })
      .selectOption('workspace_write');
    await page.getByRole('radio', { name: /README.md/ }).check();
    await page.getByRole('button', { name: '启动运行', exact: true }).click();
    await expect(page.locator('.run-status')).toContainText('模型调用失败', {
      timeout: 15_000,
    });

    await openPanel(page, '产物');
    const outputs = dockPanel(page, '产物');
    await expect(
      outputs.getByRole('heading', {
        name: '本次运行失败，没有可审阅的文件结果',
      }),
    ).toBeVisible();
    await expect(outputs.locator('.run-outputs__preview')).toHaveCount(0);
    await expect(outputs.getByText('已写入并核对')).toHaveCount(0);

    await outputs.getByRole('tab', { name: '文件清单' }).click();
    await expect(
      outputs.getByRole('heading', {
        name: '本次运行失败，没有可审阅的文件结果',
      }),
    ).toBeVisible();
    await outputs.getByRole('tab', { name: '验收记录' }).click();
    await expect(
      outputs.getByRole('heading', {
        name: '本次运行失败，没有可验收的文件结果',
      }),
    ).toBeVisible();

    await openPanel(page, '改动');
    const diff = dockPanel(page, '改动');
    await expect(
      diff.getByText('暂无改动可查看。', { exact: true }),
    ).toBeVisible();
    await expect(diff.getByText('已写入并核对')).toHaveCount(0);
  } finally {
    await app.close();
    expect(await captureFixtureHashAfterClose(fixtures)).toBe(fixtureHash);
    await writeFile(copy.target, copy.original);
    expect(await captureFixtureHash(copy.workspace)).toBe(fixtureHash);
  }
});
