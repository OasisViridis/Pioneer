import { expect, test } from '@playwright/test';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import {
  captureFixtureHash,
  captureFixtureHashAfterClose,
} from './fixture-integrity';
import {
  closeDesktop,
  desktopDir,
  launchDesktop,
  libraryFixtureRoot,
} from './session-ui';

const LOOPBACK_URL_RE = /^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?(\/|$)/i;

test('packaged CJK fonts load locally at multiple weights without external requests', async ({}, info) => {
  const before = await captureFixtureHash(libraryFixtureRoot);
  const app = await launchDesktop(info.outputPath('user-data'));
  try {
    const page = await app.firstWindow();
    const external: string[] = [];
    await page.route(/^https?:/, (route) => {
      const url = route.request().url();
      if (LOOPBACK_URL_RE.test(url)) {
        return route.continue();
      }
      external.push(url);
      return route.abort();
    });
    await page.reload();
    const fonts = await page.evaluate(async () => {
      const result: number[] = [];
      for (const family of ['Noto Sans SC', 'Noto Serif SC'])
        for (const weight of [400, 500, 700]) {
          const faces = await document.fonts.load(
            `${String(weight)} 16px "${family}"`,
            '代码工作区',
          );
          result.push(faces.filter((face) => face.status === 'loaded').length);
        }
      return result;
    });
    expect(fonts).toEqual([1, 1, 1, 1, 1, 1]);
    expect(external).toEqual([]);
    for (const family of ['NotoSansSC', 'NotoSerifSC']) {
      const packaged = await readFile(
        path.join(
          desktopDir,
          '.webpack/renderer/assets/font-licenses',
          family + '-OFL.txt',
        ),
      );
      const source = await readFile(
        path.join(
          desktopDir,
          'src/renderer/assets/fonts/licenses',
          family + '-OFL.txt',
        ),
      );
      expect(createHash('sha256').update(packaged).digest('hex')).toBe(
        createHash('sha256').update(source).digest('hex'),
      );
    }
  } finally {
    await closeDesktop(app);
    expect(await captureFixtureHashAfterClose(libraryFixtureRoot)).toBe(before);
  }
});
