import { expect, test } from '@playwright/test';
import {
  captureFixtureHash,
  captureFixtureHashAfterClose,
} from './fixture-integrity';
import {
  closeDesktop,
  launchDesktop,
  libraryFixtureRoot,
  newSessionForProject,
} from './session-ui';

test('native window resize, minimize and restore preserve a draft across reload', async ({}, info) => {
  const before = await captureFixtureHash(libraryFixtureRoot);
  const app = await launchDesktop(info.outputPath('user-data'));
  try {
    const page = await app.firstWindow();
    await newSessionForProject(page, 'alpha-app', 'window-lifecycle');
    const draft = page.getByRole('textbox', {
      name: '给 Agent 的消息',
      exact: true,
    });
    await draft.fill('原生窗口变化不丢失草稿');
    await expect(page.locator('.save-status')).toContainText('@pioneer/server');
    await app.evaluate(({ BrowserWindow }) =>
      BrowserWindow.getAllWindows()[0]?.minimize(),
    );
    await expect
      .poll(() =>
        app.evaluate(({ BrowserWindow }) =>
          BrowserWindow.getAllWindows()[0]?.isMinimized(),
        ),
      )
      .toBe(true);
    await app.evaluate(({ BrowserWindow }) => {
      const w = BrowserWindow.getAllWindows()[0];
      w?.restore();
      w?.setContentSize(640, 800);
    });
    await expect
      .poll(() =>
        app.evaluate(({ BrowserWindow }) =>
          BrowserWindow.getAllWindows()[0]?.isMinimized(),
        ),
      )
      .toBe(false);
    await expect(draft).toHaveValue('原生窗口变化不丢失草稿');
    await page.reload();
    await expect(draft).toHaveValue('原生窗口变化不丢失草稿');
    expect(app.windows()).toHaveLength(1);
  } finally {
    await closeDesktop(app);
    expect(await captureFixtureHashAfterClose(libraryFixtureRoot)).toBe(before);
  }
});
