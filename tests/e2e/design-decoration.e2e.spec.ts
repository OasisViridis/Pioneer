import { expect, test, type Locator } from '@playwright/test';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import type { PioneerDesktopBridge } from '../../apps/desktop/src/shared/contracts/desktop-bridge';
import {
  captureFixtureHash,
  captureFixtureHashAfterClose,
} from './fixture-integrity';
import { closeDesktop, launchDesktop, libraryFixtureRoot } from './session-ui';

interface Asset {
  file: string;
  sha256: string;
  size: number;
  intrinsicWidth: number | null;
}

const policy = JSON.parse(
  readFileSync('design/sync/asset-policy.json', 'utf8'),
) as {
  conversationPool: string[];
  budget: { maxIllustrationsPerView: number; safeTextGap: number };
};
const historical = JSON.parse(
  readFileSync('docs/design/hazel-v3/decoration-policy.json', 'utf8'),
) as { assets: Asset[] };

async function displayedAsset(image: Locator, asset: Asset, size: number) {
  await expect(image).toHaveAttribute('alt', '');
  await expect(image).toHaveAttribute('aria-hidden', 'true');
  await expect(image).toHaveCSS('pointer-events', 'none');
  await expect(image).toHaveCSS('width', `${String(size)}px`);
  await expect(image).toHaveCSS('height', `${String(size)}px`);
  await expect
    .poll(() =>
      image.evaluate((node) => (node as HTMLImageElement).naturalWidth),
    )
    .toBeGreaterThan(0);
  const source = new URL(
    await image.evaluate((node) => (node as HTMLImageElement).currentSrc),
  );
  expect(source.protocol).toBe('file:');
  expect(
    createHash('sha256')
      .update(await readFile(source))
      .digest('hex'),
  ).toBe(asset.sha256);
  if (asset.intrinsicWidth !== null) {
    expect(
      await image.evaluate((node) => (node as HTMLImageElement).naturalWidth),
    ).toBe(asset.intrinsicWidth);
  }
}

test('S1 decoration follows the current single-workspace pool, geometry and empty-state budget', async ({}, info) => {
  test.setTimeout(90_000);
  const before = await captureFixtureHash(libraryFixtureRoot);
  const userData = info.outputPath('user-data');
  let app = await launchDesktop(userData);
  try {
    let page = await app.firstWindow();
    await expect(
      page.getByRole('button', { name: '打开项目 alpha-app', exact: true }),
    ).toBeVisible();

    // Seed 11 real threads in @pioneer/server whose trailing ASCII char codes
    // 65..75 ('A'..'K') span every remainder mod 11 cleanly.
    const threadIds = await page.evaluate(async (count: number) => {
      const bridge = (
        window as unknown as { pioneerDesktop?: PioneerDesktopBridge }
      ).pioneerDesktop;
      if (bridge === undefined) throw new Error('Missing pioneerDesktop');
      const conn = await bridge.getServerConnection();
      const shellRes = await fetch(
        `${conn.httpBaseUrl}/api/orchestration/shell`,
        {
          headers: {
            Authorization: `Bearer ${conn.accessToken}`,
            'x-t3-orchestration-protocol': '2',
          },
        },
      );
      const shell = (await shellRes.json()) as {
        projects: { id: string; title: string }[];
      };
      const alpha = shell.projects.find((p) => p.title === 'alpha-app');
      if (!alpha) throw new Error('Missing alpha-app project');

      const ticketRes = await fetch(
        `${conn.httpBaseUrl}/api/auth/websocket-ticket`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${conn.accessToken}`,
            'Content-Type': 'application/json',
          },
          body: '{}',
        },
      );
      const { ticket } = (await ticketRes.json()) as { ticket: string };
      const ws = new WebSocket(
        `${conn.wsBaseUrl}/ws?orchestrationProtocol=2&wsTicket=${encodeURIComponent(ticket)}`,
      );
      await new Promise<void>((resolve, reject) => {
        ws.addEventListener(
          'open',
          () => {
            resolve();
          },
          { once: true },
        );
        ws.addEventListener(
          'error',
          () => {
            reject(new Error('WS failed'));
          },
          { once: true },
        );
      });

      const created: string[] = [];
      for (let i = 0; i < count; i += 1) {
        const suffix = String.fromCharCode(65 + i);
        const threadId = `thr-deco-${suffix}`;
        created.push(threadId);
        const reqId = String(i + 1);
        await new Promise<void>((resolve, reject) => {
          const timer = window.setTimeout(() => {
            ws.removeEventListener('message', onMsg);
            reject(new Error(`Timed out creating thread ${threadId}`));
          }, 10_000);
          const onMsg = (event: MessageEvent): void => {
            const parsed = JSON.parse(String(event.data)) as unknown;
            const list = Array.isArray(parsed) ? parsed : [parsed];
            for (const msg of list) {
              const rec = msg as {
                _tag?: string;
                requestId?: string | number;
                exit?: { _tag?: string; cause?: unknown };
              };
              if (rec._tag === 'Exit' && String(rec.requestId) === reqId) {
                window.clearTimeout(timer);
                ws.removeEventListener('message', onMsg);
                if (rec.exit?._tag === 'Success') {
                  resolve();
                } else {
                  reject(
                    new Error(
                      `thread.create failed for ${threadId}: ${JSON.stringify(rec.exit)}`,
                    ),
                  );
                }
                return;
              }
            }
          };
          ws.addEventListener('message', onMsg);
          ws.send(
            JSON.stringify({
              _tag: 'Request',
              id: reqId,
              tag: 'orchestration.dispatchCommand',
              payload: {
                type: 'thread.create',
                commandId: `cmd-deco-${suffix}`,
                threadId,
                projectId: alpha.id,
                title: `S1 theme ${String(i)}`,
                modelSelection: { instanceId: 'pi', model: 'default' },
                runtimeMode: 'full-access',
                interactionMode: 'default',
                branch: null,
                worktreePath: null,
                createdBy: 'user',
                creationSource: 'web',
              },
              headers: [],
            }),
          );
        });
      }
      ws.close();

      window.localStorage.setItem(
        'pioneer.v22.ui-state.v1',
        JSON.stringify({
          openSessionIds: created,
          activeTabId: created[0],
          mruTabIds: [...created, 'library'],
          readOnlyProjectIds: [],
          closedSessionIds: [],
          sessionUi: {},
        }),
      );
      return created;
    }, policy.conversationPool.length);

    expect(threadIds).toHaveLength(11);
    await page.reload();
    await app.evaluate(({ BrowserWindow }) =>
      BrowserWindow.getAllWindows()[0]?.setContentSize(1440, 1000),
    );

    const image = page.locator('.conversation-welcome .hazel-companion');
    const visited = new Set<string>();
    for (let i = 0; i < policy.conversationPool.length; i += 1) {
      await page
        .getByRole('tab', { name: `S1 theme ${String(i)}`, exact: true })
        .click();
      const name =
        policy.conversationPool[(65 + i) % policy.conversationPool.length];
      const asset = historical.assets.find((a) => a.file === name);
      if (!asset) throw new Error('Missing independent asset policy entry');
      await displayedAsset(image, asset, asset.size);
      await expect(page.locator('.hazel-companion:visible')).toHaveCount(
        policy.budget.maxIllustrationsPerView,
      );
      await expect(
        page.locator('.module-content .hazel-companion'),
      ).toHaveCount(0);
      for (const selector of ['h2', 'p']) {
        const art = await image.boundingBox();
        const text = await page
          .locator(`.conversation-welcome > ${selector}`)
          .boundingBox();
        if (!art || !text) throw new Error('Missing decoration geometry');
        expect(art.x - text.x - text.width).toBeGreaterThanOrEqual(
          policy.budget.safeTextGap - 1,
        );
      }
      visited.add(asset.file);
    }
    expect(visited.size).toBe(11);

    const illustrationIndex = policy.conversationPool.findIndex(
      (file) => file === 'greendou-listening.png',
    );
    const sessionIndex = Array.from({ length: 11 }, (_, i) => i).find(
      (i) => (65 + i) % 11 === illustrationIndex,
    );
    if (sessionIndex === undefined) {
      throw new Error('Missing illustration fixture');
    }
    await page
      .getByRole('tab', {
        name: `S1 theme ${String(sessionIndex)}`,
        exact: true,
      })
      .click();
    await page
      .getByRole('textbox', { name: '给 Agent 的消息' })
      .fill('装饰保持静态，本机草稿不丢失');
    const source = await image.getAttribute('src');
    await page.screenshot({ path: info.outputPath('s1-decoration-1440.png') });

    await closeDesktop(app);
    app = await launchDesktop(userData);
    page = await app.firstWindow();
    await expect(page.locator('.hazel-companion')).toHaveAttribute(
      'src',
      source ?? '',
    );
    await expect(
      page.getByRole('textbox', { name: '给 Agent 的消息' }),
    ).toHaveValue('装饰保持静态，本机草稿不丢失');

    for (const width of [900, 640]) {
      await app.evaluate(
        ({ BrowserWindow }, value) =>
          BrowserWindow.getAllWindows()[0]?.setContentSize(value, 1000),
        width,
      );
      await expect(page.locator('.hazel-companion')).toHaveCSS('width', '64px');
      await expect(page.locator('.hazel-companion:visible')).toHaveCount(1);
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= window.innerWidth,
        ),
      ).toBe(true);
      await page.screenshot({
        path: info.outputPath(`s1-decoration-${String(width)}.png`),
      });
    }

    await app.evaluate(({ BrowserWindow }) =>
      BrowserWindow.getAllWindows()[0]?.setContentSize(1120, 1000),
    );
    await page.getByText('模块', { exact: true }).click();
    await page.getByRole('button', { name: '+ 上下文', exact: true }).click();
    await page
      .getByRole('separator', { name: '左右分栏宽度', exact: true })
      .press('End');
    await expect(page.locator('.hazel-companion')).toBeHidden();
    await page.getByLabel('布局操作', { exact: true }).click();
    await page
      .getByRole('button', { name: '恢复默认布局', exact: true })
      .first()
      .click();
    await expect(page.locator('.hazel-companion')).toBeVisible();
    await expect(
      page.getByRole('button', { name: '澄清任务', exact: true }),
    ).toHaveCount(0);
    await expect(
      page.getByRole('heading', { name: '意图摘要', exact: true }),
    ).toHaveCount(0);
  } finally {
    await closeDesktop(app);
    expect(await captureFixtureHashAfterClose(libraryFixtureRoot)).toBe(before);
  }
});
