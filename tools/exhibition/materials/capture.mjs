import { chromium } from '@playwright/test';

const out = 'docs/exhibition/assets';
const browser = await chromium.connectOverCDP('http://127.0.0.1:9333');
const context = browser.contexts()[0];
const page = context.pages()[0] ?? (await context.waitForEvent('page'));
await page.waitForLoadState('domcontentloaded');

const redact = async () => {
  await page.evaluate(() => {
    for (const node of document.querySelectorAll('body *')) {
      if (node.children.length > 0) continue;
      const text = node.textContent ?? '';
      if (text.includes('D:/Project/Pioneer') || text.includes('C:\\Users\\')) {
        node.textContent = text
          .replace(/C:\\Users\\[^\\]+/g, '…')
          .replace(/D:\/Project\/Pioneer/g, '…/Pioneer');
      }
    }
  });
};

const badge = async (show) => {
  await page.evaluate((visible) => {
    const existing = document.getElementById('exhibition-badge');
    if (!visible) {
      existing?.remove();
      return;
    }
    if (existing) return;
    const node = document.createElement('div');
    node.id = 'exhibition-badge';
    node.textContent = '离线受控演示 · 不调用真实模型';
    node.style.cssText =
      'position:fixed;right:24px;top:72px;z-index:9999;background:#333c50;color:#fdfcfa;padding:8px 14px;border-radius:8px;font:600 14px "Noto Sans SC",sans-serif;letter-spacing:.04em';
    document.body.appendChild(node);
  }, show);
};

await page.getByRole('heading', { name: '从哪个项目继续？' }).waitFor({ timeout: 30000 });
await redact();
await page.screenshot({ path: `${out}/01-library.png` });

await page.getByRole('tab', { name: '离线演示 · 运行边界' }).first().click();
await page.locator('.workbench').waitFor({ timeout: 30000 });
await redact();
await page.screenshot({ path: `${out}/02-workbench.png` });

const details = page.locator('details.run-log');
await details.first().evaluate((node) => {
  node.open = true;
});
await page.getByRole('button', { name: '启动运行' }).click({ timeout: 10000 });
await page.locator('.run-status', { hasText: '已完成' }).waitFor({
  timeout: 30000,
});
await badge(true);
await redact();
await page.screenshot({ path: `${out}/03-controlled-run.png` });

await page.getByRole('button', { name: '打开运行日志' }).click();
await page.waitForTimeout(600);
await page.screenshot({ path: `${out}/06-run-log.png` });
await badge(false);

await page.getByRole('tab', { name: 'Settings', exact: true }).click();
await page.waitForTimeout(500);
await page.addStyleTag({
  content: '.settings-permission-preview{display:none!important}',
});
await redact();
await page.screenshot({ path: `${out}/05-settings.png` });

await page.getByRole('tab', { name: 'Library', exact: true }).click();
await page.waitForTimeout(500);
await page
  .getByRole('searchbox', { name: '搜索会话与工作区' })
  .fill('观测');
await page.waitForTimeout(400);
await redact();
await page.screenshot({ path: `${out}/07-search.png` });

console.log('captured', await page.title());
process.exit(0);
