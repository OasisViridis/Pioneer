import { chromium } from '@playwright/test';
import { pathToFileURL } from 'node:url';

const root = process.cwd().replaceAll('\\', '/');
const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport: { width: 2245, height: 3179 } });
await page.goto(pathToFileURL(`${root}/docs/exhibition/board.html`).href);
await page.evaluate(() => document.fonts.ready);
await page.waitForFunction(() =>
  [...document.images].every((image) => image.complete),
);
await page.pdf({
  path: 'docs/exhibition/Pioneer-个人展板-A1.pdf',
  width: '594mm',
  height: '841mm',
  printBackground: true,
  margin: { top: '0', right: '0', bottom: '0', left: '0' },
});

await page.setViewportSize({ width: 1920, height: 1080 });
await page.goto(pathToFileURL(`${root}/docs/exhibition/board-screen.html`).href);
await page.evaluate(() => document.fonts.ready);
await page.waitForFunction(() =>
  [...document.images].every((image) => image.complete),
);
await page.screenshot({
  path: 'docs/exhibition/Pioneer-展台屏幕-1920x1080.png',
});
await browser.close();
console.log('rendered board');
