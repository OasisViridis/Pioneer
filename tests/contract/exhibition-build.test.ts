import {
  mkdtempSync,
  mkdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

import { createExhibitionLaunchProfile } from '../../apps/desktop/src/main/exhibition/profile';
import { scanWorkspace } from '../../apps/desktop/src/main/catalog/scanner';
import {
  EXHIBITION_ADAPTER_LABEL,
  EXHIBITION_BUILD_MARKER,
  EXHIBITION_WINDOW_TITLE,
} from '../../apps/desktop/src/main/exhibition/markers';
import {
  EXHIBITION_SEED_PROJECTS,
  EXHIBITION_SEED_SESSION_MARKERS,
  buildExhibitionSeedState,
  resolveExhibitionUserDataPath,
  writeExhibitionSeed,
} from '../../apps/desktop/src/main/exhibition/seed-data';
import { getLaunchProfile } from '../../apps/desktop/src/main/launch-profile';
import {
  SESSION_STATE_VERSION,
  SessionStateRecordSchema,
} from '../../apps/desktop/src/shared/session-state';

const appDir = join(process.cwd(), 'apps', 'desktop');
const readAppFile = (relativePath: string): string =>
  readFileSync(join(appDir, relativePath), 'utf8');

describe('exhibition launch profile', () => {
  it('is inactive in the product entry until a build injects it', () => {
    expect(getLaunchProfile()).toBeNull();
  });

  it('separates the exhibition profile under the per-user data directory', () => {
    const appData = join('C:', 'Users', 'fixture', 'AppData', 'Roaming');
    expect(resolveExhibitionUserDataPath(appData)).toBe(
      join(appData, 'Pioneer Exhibition'),
    );
  });

  it('uses a 1920x1080 demo window and a visible offline label', () => {
    const profile = createExhibitionLaunchProfile(
      join(
        'C:',
        'Users',
        'fixture',
        'AppData',
        'Roaming',
        'Pioneer Exhibition',
      ),
    );

    expect(profile.window).toEqual({
      width: 1920,
      height: 1080,
      title: EXHIBITION_WINDOW_TITLE,
    });
    expect(profile.adapterLabel).toBe(EXHIBITION_ADAPTER_LABEL);
    expect(profile.adapterLabel).toContain('非真实模型');
    expect(typeof profile.prepareData).toBe('function');
  });
});

describe('exhibition seed library', () => {
  const workspaceRoot = join('C:', 'PioneerExhibition', 'seed-workspace');

  it('builds three stable workspace summaries and valid session state', () => {
    const first = buildExhibitionSeedState(workspaceRoot);
    const second = buildExhibitionSeedState(workspaceRoot);

    expect(first).toEqual(second);
    expect(first.sessions).toHaveLength(3);
    expect(
      new Set(first.sessions.map((session) => session.project.id)).size,
    ).toBe(3);
    expect(first.sessions.map((session) => session.title)).toEqual(
      EXHIBITION_SEED_SESSION_MARKERS,
    );
    const record = SessionStateRecordSchema.parse({
      version: SESSION_STATE_VERSION,
      state: first,
    });
    expect(record.state.sessions).toHaveLength(3);
    expect(
      EXHIBITION_SEED_PROJECTS.map((project) => project.directory),
    ).toEqual(first.sessions.map((session) => session.project.name));
  });

  it('contains no checked-in machine or protocol paths', () => {
    const checkedInSeedText = JSON.stringify(EXHIBITION_SEED_PROJECTS);

    expect(checkedInSeedText).not.toMatch(/[A-Za-z]:\\\\Users/i);
    expect(checkedInSeedText).not.toMatch(/file:\/\//i);
    expect(checkedInSeedText).not.toMatch(/(^|[\\/])Users[\\/]/);
  });

  it('writes isolated seed files and clears previous state on every run', () => {
    const container = mkdtempSync(join(tmpdir(), 'pioneer-exhibition-seed-'));
    try {
      const userDataPath = join(container, 'profile');
      mkdirSync(userDataPath, { recursive: true });
      writeExhibitionSeed(userDataPath);

      const settings = JSON.parse(
        readFileSync(join(userDataPath, 'pioneer-settings.json'), 'utf8'),
      ) as { rootPath: string };
      const record = JSON.parse(
        readFileSync(join(userDataPath, 'pioneer-session-state.json'), 'utf8'),
      ) as { version: number; state: { sessions: unknown[] } };

      expect(settings.rootPath).toBe(
        realpathSync.native(join(userDataPath, 'seed-workspace')),
      );
      expect(record.version).toBe(SESSION_STATE_VERSION);
      expect(record.state.sessions).toHaveLength(3);

      writeFileSync(
        join(userDataPath, 'pioneer-session-state.json'),
        '{corrupt',
        'utf8',
      );
      writeFileSync(
        join(userDataPath, 'seed-workspace', 'Pioneer-Exhibition', 'stale.txt'),
        'stale',
        'utf8',
      );
      writeExhibitionSeed(userDataPath);

      const restored = JSON.parse(
        readFileSync(join(userDataPath, 'pioneer-session-state.json'), 'utf8'),
      ) as { version: number };
      expect(restored.version).toBe(SESSION_STATE_VERSION);
      expect(() =>
        readFileSync(
          join(
            userDataPath,
            'seed-workspace',
            'Pioneer-Exhibition',
            'stale.txt',
          ),
          'utf8',
        ),
      ).toThrow();
    } finally {
      rmSync(container, { force: true, recursive: true });
    }
  });
  it('keeps session project identity aligned with a real catalog scan', async () => {
    const container = mkdtempSync(join(tmpdir(), 'pioneer-exhibition-scan-'));
    try {
      const userDataPath = join(container, 'profile');
      mkdirSync(userDataPath, { recursive: true });
      writeExhibitionSeed(userDataPath);
      const workspaceRoot = join(userDataPath, 'seed-workspace');
      const state = buildExhibitionSeedState(
        realpathSync.native(workspaceRoot),
      );
      const catalog = await scanWorkspace(workspaceRoot);

      expect(catalog.warnings).toEqual([]);

      const catalogProjectIds = catalog.projects
        .map((project) => project.id)
        .sort();
      expect(catalogProjectIds).toEqual(
        state.sessions.map((session) => session.project.id).sort(),
      );

      const persisted = JSON.parse(
        readFileSync(join(userDataPath, 'pioneer-session-state.json'), 'utf8'),
      ) as { state: { sessions: { project: { id: string } }[] } };
      expect(catalogProjectIds).toEqual(
        persisted.state.sessions.map((session) => session.project.id).sort(),
      );
    } finally {
      rmSync(container, { force: true, recursive: true });
    }
  });
});

describe('exhibition build separation', () => {
  it('keeps the product main entry graph free of exhibition modules', () => {
    const productEntry = readAppFile('src/main/index.ts');
    const productWebpack = readAppFile('webpack.main.config.ts');
    const exhibitionWebpack = readAppFile('webpack.main.exhibition.config.ts');
    const exhibitionEntry = readAppFile('src/main/exhibition-index.ts');

    expect(productEntry).not.toContain('exhibition-index');
    expect(productEntry).not.toMatch(/from '\.\/exhibition/);
    expect(productWebpack).toContain("entry: './src/main/index.ts'");
    expect(productWebpack).toContain('PIONEER_EXHIBITION_BUILD');
    expect(exhibitionWebpack).toContain(
      "entry: './src/main/exhibition-index.ts'",
    );
    expect(exhibitionEntry).toContain("'./exhibition/activate'");
    expect(exhibitionEntry).toContain("'./index'");
  });

  it('does not reuse the E2E or acceptance launch switches', () => {
    for (const file of [
      'src/main/exhibition/activate.ts',
      'src/main/exhibition/profile.ts',
      'src/main/exhibition/seed-data.ts',
      'src/main/exhibition/demo-script.ts',
      'src/main/exhibition/markers.ts',
    ]) {
      const source = readAppFile(file);
      expect(source).not.toContain('PIONEER_E2E');
      expect(source).not.toContain('PIONEER_ACCEPTANCE');
    }
  });

  it('names the isolation marker only in exhibition-owned code', () => {
    expect(readAppFile('src/main/exhibition/markers.ts')).toContain(
      EXHIBITION_BUILD_MARKER,
    );
    expect(readAppFile('src/main/index.ts')).not.toContain(
      EXHIBITION_BUILD_MARKER,
    );
  });

  it('keeps the renderer entry graphs and build markers separated', () => {
    const productRendererConfig = readAppFile('webpack.renderer.config.ts');
    const exhibitionRendererConfig = readAppFile(
      'webpack.renderer.exhibition.config.ts',
    );
    const exhibitionForgeConfig = readAppFile('forge.exhibition.config.ts');
    const productRendererEntry = readAppFile('src/renderer/index.tsx');
    const exhibitionRendererEntry = readAppFile(
      'src/renderer/exhibition-index.tsx',
    );

    expect(productRendererConfig).toContain('PIONEER_EXHIBITION_BUILD');
    expect(productRendererConfig).toContain(JSON.stringify(false));
    expect(productRendererConfig).not.toContain(
      'src/renderer/exhibition-index.tsx',
    );

    expect(exhibitionRendererConfig).toContain('PIONEER_EXHIBITION_BUILD');
    expect(exhibitionRendererConfig).toContain(JSON.stringify(true));
    expect(exhibitionRendererConfig).toMatch(
      /\.\/src\/renderer\/exhibition-index\.tsx/,
    );
    expect(exhibitionForgeConfig).toMatch(
      /\.\/src\/renderer\/exhibition-index\.tsx/,
    );

    expect(productRendererEntry).not.toContain('exhibition');
    expect(exhibitionRendererEntry).toContain('./exhibition/');
    expect(exhibitionRendererEntry).toContain('EXHIBITION_CORNER_BADGE_LABEL');
  });
});
