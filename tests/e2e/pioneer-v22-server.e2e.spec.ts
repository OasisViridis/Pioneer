import { expect, test } from '@playwright/test';
import type { PioneerDesktopBridge } from '../../apps/desktop/src/shared/contracts/desktop-bridge';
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

test('live @pioneer/server E2E: SQLite thread persistence, PTY terminal Ctrl+J, workspace file preview, pairing token & @pioneer/web serving', async ({}, info) => {
  test.setTimeout(90_000);
  const before = await captureFixtureHash(libraryFixtureRoot);
  const userDataDir = info.outputPath('user-data');

  let app = await launchDesktop(userDataDir);
  try {
    let page = await app.firstWindow();
    await app.evaluate(({ BrowserWindow }) => {
      BrowserWindow.getAllWindows()[0]?.setContentSize(1280, 840);
    });

    // 1. Settings -> 连接与驱动 shows live @pioneer/server connection, probed drivers, and mints a pairing code.
    await page.getByRole('tab', { name: '设置', exact: true }).click();
    await page.getByRole('tab', { name: '连接与驱动', exact: true }).click();
    await expect(page.locator('.settings-badge--ok')).toHaveText('已连接');
    await expect(page.locator('#settings-panel-connection')).toContainText(
      'http://127.0.0.1:',
    );
    await expect(page.locator('#settings-panel-connection')).toContainText(
      '已探测驱动',
    );
    await page.getByRole('button', { name: '生成配对码', exact: true }).click();
    await expect(page.locator('.settings-callout')).toContainText('配对令牌：');

    // 2. Verify @pioneer/server serves the standalone @pioneer/web SPA over HTTP.
    const httpBaseUrl = await page.evaluate(async () => {
      const bridge = (
        window as unknown as { pioneerDesktop?: PioneerDesktopBridge }
      ).pioneerDesktop;
      if (bridge === undefined) throw new Error('Missing pioneerDesktop');
      const conn = await bridge.getServerConnection();
      return conn.httpBaseUrl;
    });
    const webRes = await fetch(`${httpBaseUrl}/`);
    expect(webRes.status).toBe(200);
    const webHtml = await webRes.text();
    expect(webHtml).toContain('Pioneer Web');
    expect(webHtml).toMatch(/<div id="?root"?><\/div>/);

    // 3. Create a real thread on alpha-app, inspect workspace files via @pioneer/server, and switch runtime mode.
    await newSessionForProject(page, 'alpha-app', 'server-live-e2e');
    const composer = page.getByRole('textbox', {
      name: '给 Agent 的消息',
      exact: true,
    });
    await composer.fill('/文件');
    await composer.press('Enter');
    const outputsPanel = page.locator('.dock-panel[data-panel-id="outputs"]');
    await expect(outputsPanel).toBeVisible();
    await expect(
      outputsPanel.getByRole('button', { name: /README\.md/ }),
    ).toBeVisible();
    await outputsPanel.getByRole('button', { name: /README\.md/ }).click();
    await expect(outputsPanel.locator('.change-review__lines')).toContainText(
      'alpha',
    );

    // Switch RuntimeMode via slash command and verify badge updates.
    await composer.fill('/自动审查');
    await composer.press('Enter');
    await expect(page.locator('.v22-composer__controls')).toContainText(
      '自动审查',
    );
    await composer.fill('/完全访问');
    await composer.press('Enter');
    await expect(page.locator('.v22-composer__controls')).toContainText(
      '完全访问',
    );

    // 4. Open real bottom PTY Terminal with Ctrl+J and execute a live command.
    await page.keyboard.press('Control+j');
    const terminal = page.getByRole('region', {
      name: '工作区终端',
      exact: true,
    });
    await expect(terminal).toBeVisible();
    await expect(terminal).toContainText('PTY 运行中', { timeout: 15_000 });
    const terminalInput = terminal.getByRole('textbox', {
      name: '终端命令',
      exact: true,
    });
    await expect(terminalInput).toBeFocused();
    await terminalInput.fill('echo PIONEER_E2E_PTY_OK');
    await terminalInput.press('Enter');
    await expect(terminal.locator('.v22-terminal__log')).toContainText(
      'PIONEER_E2E_PTY_OK',
      { timeout: 15_000 },
    );

    // Close terminal cleanly with Escape.
    await terminalInput.press('Escape');
    await expect(terminal).toHaveCount(0);

    // 5. Restart Electron against the same userDataDir and verify SQLite thread persistence.
    await closeDesktop(app);
    app = await launchDesktop(userDataDir);
    page = await app.firstWindow();
    await expect(
      page.getByRole('tab', { name: 'server-live-e2e', exact: true }),
    ).toBeVisible();
  } finally {
    await closeDesktop(app);
    expect(await captureFixtureHashAfterClose(libraryFixtureRoot)).toBe(before);
  }
});
