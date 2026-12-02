#!/usr/bin/env node
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { createJiti } from 'jiti';
import webpack from 'webpack';

const repositoryRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '..',
  '..',
);
const appDir = path.join(repositoryRoot, 'apps', 'desktop');
const workRoot = path.join(repositoryRoot, 'tmp', 'exhibition-isolation');
const productMainOutput = path.join(workRoot, 'product-main');
const exhibitionMainOutput = path.join(workRoot, 'exhibition-main');
const productRendererOutput = path.join(workRoot, 'product-renderer');
const exhibitionRendererOutput = path.join(workRoot, 'exhibition-renderer');
const productPackagedRoot = path.join(appDir, 'out');
const exhibitionPackagedRoot = path.join(appDir, 'out-exhibition');

function readAllFiles(directory) {
  const files = [];
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const entryPath = path.join(directory, entry.name);
    if (entry.isDirectory()) files.push(...readAllFiles(entryPath));
    else files.push(entryPath);
  }
  return files;
}

function readBundleText(directory) {
  return readAllFiles(directory)
    .filter((file) => file.endsWith('.js'))
    .map((file) => readFileSync(file, 'utf8'))
    .join('\n');
}

function readPackagedAsarText(directory) {
  if (!existsSync(directory)) return null;
  const asarFiles = readAllFiles(directory).filter(
    (file) => path.basename(file) === 'app.asar',
  );
  if (asarFiles.length === 0) return null;
  return asarFiles
    .map((file) => readFileSync(file).toString('utf8'))
    .join('\n');
}

function bundle(config, options) {
  const entry =
    typeof options.entry === 'string' && !path.isAbsolute(options.entry)
      ? path.resolve(appDir, options.entry)
      : options.entry;
  const defines = options.defines ?? {};
  return new Promise((resolve, reject) => {
    webpack(
      {
        ...config,
        context: appDir,
        mode: 'production',
        target: options.target,
        devtool: false,
        entry,
        output: {
          path: options.outputPath,
          filename: options.filename,
          ...(options.libraryTarget === undefined
            ? {}
            : { libraryTarget: options.libraryTarget }),
        },
        plugins: [
          ...(config.plugins ?? []),
          ...(Object.keys(defines).length === 0
            ? []
            : [new webpack.DefinePlugin(defines)]),
        ],
      },
      (error, stats) => {
        if (error) {
          reject(error);
          return;
        }
        if (stats === undefined || stats.hasErrors()) {
          reject(
            new Error(
              stats === undefined
                ? 'Webpack returned no stats.'
                : stats.toString({ all: false, errors: true }),
            ),
          );
          return;
        }
        resolve();
      },
    );
  });
}

async function main() {
  const jiti = createJiti(import.meta.url);
  const loadDefault = async (relativePath) => {
    const loaded = await jiti.import(path.join(appDir, relativePath));
    return loaded.default ?? loaded;
  };
  const markers = await jiti.import(
    path.join(appDir, 'src/main/exhibition/markers.ts'),
  );
  const seed = await jiti.import(
    path.join(appDir, 'src/main/exhibition/seed-data.ts'),
  );
  const rendererMarkers = await jiti.import(
    path.join(appDir, 'src/renderer/exhibition/markers.ts'),
  );
  const requiredMainMarkers = [
    markers.EXHIBITION_BUILD_MARKER,
    markers.EXHIBITION_WINDOW_TITLE,
    markers.EXHIBITION_ADAPTER_LABEL,
    ...seed.EXHIBITION_SEED_PROJECTS.map((project) => project.directory),
    ...seed.EXHIBITION_SEED_SESSION_MARKERS,
  ];
  const requiredRendererMarkers = [
    rendererMarkers.EXHIBITION_RENDERER_MARKER,
    rendererMarkers.EXHIBITION_CORNER_BADGE_LABEL,
  ];

  rmSync(workRoot, { force: true, recursive: true });
  mkdirSync(workRoot, { recursive: true });

  const productMainConfig = await loadDefault('webpack.main.config.ts');
  const exhibitionMainConfig = await loadDefault(
    'webpack.main.exhibition.config.ts',
  );
  const productRendererConfig = await loadDefault('webpack.renderer.config.ts');
  const exhibitionRendererConfig = await loadDefault(
    'webpack.renderer.exhibition.config.ts',
  );

  await bundle(productMainConfig, {
    entry: './src/main/index.ts',
    filename: 'main.js',
    libraryTarget: 'commonjs2',
    outputPath: productMainOutput,
    target: 'electron-main',
    defines: {
      MAIN_WINDOW_WEBPACK_ENTRY: JSON.stringify(
        'file:///build-isolation/index.html',
      ),
      MAIN_WINDOW_PRELOAD_WEBPACK_ENTRY: JSON.stringify(
        '/build-isolation/preload.js',
      ),
    },
  });
  await bundle(exhibitionMainConfig, {
    entry: './src/main/exhibition-index.ts',
    filename: 'main.js',
    libraryTarget: 'commonjs2',
    outputPath: exhibitionMainOutput,
    target: 'electron-main',
    defines: {
      MAIN_WINDOW_WEBPACK_ENTRY: JSON.stringify(
        'file:///build-isolation/index.html',
      ),
      MAIN_WINDOW_PRELOAD_WEBPACK_ENTRY: JSON.stringify(
        '/build-isolation/preload.js',
      ),
    },
  });
  await bundle(productRendererConfig, {
    entry: './src/renderer/index.tsx',
    filename: 'renderer.js',
    outputPath: productRendererOutput,
    target: 'web',
  });
  await bundle(exhibitionRendererConfig, {
    entry: './src/renderer/exhibition-index.tsx',
    filename: 'renderer.js',
    outputPath: exhibitionRendererOutput,
    target: 'web',
  });

  const productMainText = readBundleText(productMainOutput);
  const exhibitionMainText = readBundleText(exhibitionMainOutput);
  const productRendererText = readBundleText(productRendererOutput);
  const exhibitionRendererText = readBundleText(exhibitionRendererOutput);

  const productMainHits = requiredMainMarkers.filter((marker) =>
    productMainText.includes(marker),
  );
  const exhibitionMainMissing = requiredMainMarkers.filter(
    (marker) => !exhibitionMainText.includes(marker),
  );
  const productRendererHits = requiredRendererMarkers.filter((marker) =>
    productRendererText.includes(marker),
  );
  const exhibitionRendererMissing = requiredRendererMarkers.filter(
    (marker) => !exhibitionRendererText.includes(marker),
  );

  const allRequiredMarkers = [
    ...requiredMainMarkers,
    ...requiredRendererMarkers,
  ];

  const productAsarText = readPackagedAsarText(productPackagedRoot);
  const exhibitionAsarText = readPackagedAsarText(exhibitionPackagedRoot);
  const packagedProductHits =
    productAsarText === null
      ? null
      : allRequiredMarkers.filter((marker) => productAsarText.includes(marker));
  const packagedExhibitionMissing =
    exhibitionAsarText === null
      ? null
      : allRequiredMarkers.filter(
          (marker) => !exhibitionAsarText.includes(marker),
        );
  const packagedPassed =
    (packagedProductHits === null || packagedProductHits.length === 0) &&
    (packagedExhibitionMissing === null ||
      packagedExhibitionMissing.length === 0);

  const passed =
    productMainHits.length === 0 &&
    exhibitionMainMissing.length === 0 &&
    productRendererHits.length === 0 &&
    exhibitionRendererMissing.length === 0 &&
    packagedPassed;

  const report = {
    kind: 'pioneer-exhibition-build-isolation',
    generatedAt: new Date().toISOString(),
    markers: {
      main: requiredMainMarkers,
      renderer: requiredRendererMarkers,
    },
    product: {
      main: {
        bundle: path.relative(repositoryRoot, productMainOutput),
        markersFound: productMainHits,
      },
      renderer: {
        bundle: path.relative(repositoryRoot, productRendererOutput),
        markersFound: productRendererHits,
      },
    },
    exhibition: {
      main: {
        bundle: path.relative(repositoryRoot, exhibitionMainOutput),
        missingMarkers: exhibitionMainMissing,
      },
      renderer: {
        bundle: path.relative(repositoryRoot, exhibitionRendererOutput),
        missingMarkers: exhibitionRendererMissing,
      },
    },
    packagedProduct:
      packagedProductHits === null
        ? { checked: false }
        : {
            checked: true,
            root: path.relative(repositoryRoot, productPackagedRoot),
            markersFound: packagedProductHits,
          },
    packagedExhibition:
      packagedExhibitionMissing === null
        ? { checked: false }
        : {
            checked: true,
            root: path.relative(repositoryRoot, exhibitionPackagedRoot),
            missingMarkers: packagedExhibitionMissing,
          },
    passed,
  };
  const reportPath = path.join(workRoot, 'report.json');
  writeFileSync(reportPath, `${JSON.stringify(report, null, 2)}\n`, 'utf8');

  console.log(
    `[exhibition:verify] product main markers: ${productMainHits.length === 0 ? 'none' : productMainHits.join(', ')}`,
  );
  console.log(
    `[exhibition:verify] product renderer markers: ${productRendererHits.length === 0 ? 'none' : productRendererHits.join(', ')}`,
  );
  console.log(
    `[exhibition:verify] exhibition main missing markers: ${exhibitionMainMissing.length === 0 ? 'none' : exhibitionMainMissing.join(', ')}`,
  );
  console.log(
    `[exhibition:verify] exhibition renderer missing markers: ${exhibitionRendererMissing.length === 0 ? 'none' : exhibitionRendererMissing.join(', ')}`,
  );
  console.log(`[exhibition:verify] report: ${reportPath}`);
  if (!passed) process.exitCode = 1;
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
