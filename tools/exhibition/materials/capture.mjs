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
      if (text.includes('C:\\Users\\')) {
        node.textContent = text.replace(/C:\\Users\\[^\\]+/g, '…');
      }
    }
  });
};

await page.getByRole('heading', { name: '从哪个项目继续？' }).waitFor({ timeout: 30000 });
await redact();
await page.screenshot({ path: `${out}/01-library.png` });

const sessionTab = page.getByRole('tab', { name: '离线演示 · 运行边界' }).first();
await sessionTab.click();
await page.locator('.workbench').waitFor({ timeout: 30000 });
await redact();
await page.screenshot({ path: `${out}/02-workbench.png` });

const details = page.locator('details.run-log');
if (await details.count()) {
  await details.first().evaluate((node) => {
    node.open = true;
  });
  await page.getByRole('button', { name: '启动运行' }).click({ timeout: 10000 });
  await page.waitForTimeout(1200);
  await page.screenshot({ path: `${out}/03-controlled-run.png` });
  await page.waitForTimeout(2500);
  await page.screenshot({ path: `${out}/04-run-result.png` });
}

await page.getByRole('tab', { name: 'Settings', exact: true }).click();
await page.waitForTimeout(500);
await redact();
await page.screenshot({ path: `${out}/05-settings.png` });

console.log('captured', await page.title());
process.exit(0);
