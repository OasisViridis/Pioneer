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
const productOutput = path.join(workRoot, 'product-main');
const exhibitionOutput = path.join(workRoot, 'exhibition-main');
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

function bundle(config, outputPath) {
  const entry =
    typeof config.entry === 'string'
      ? path.resolve(appDir, config.entry)
      : config.entry;
  return new Promise((resolve, reject) => {
    webpack(
      {
        ...config,
        context: appDir,
        mode: 'production',
        target: 'electron-main',
        devtool: false,
        entry,
        output: {
          path: outputPath,
          filename: 'main.js',
          libraryTarget: 'commonjs2',
        },
        plugins: [
          ...(config.plugins ?? []),
          new webpack.DefinePlugin({
            MAIN_WINDOW_WEBPACK_ENTRY: JSON.stringify(
              'file:///build-isolation/index.html',
            ),
            MAIN_WINDOW_PRELOAD_WEBPACK_ENTRY: JSON.stringify(
              '/build-isolation/preload.js',
            ),
          }),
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
  const requiredMarkers = [
    markers.EXHIBITION_BUILD_MARKER,
    markers.EXHIBITION_WINDOW_TITLE,
    markers.EXHIBITION_ADAPTER_LABEL,
    ...seed.EXHIBITION_SEED_PROJECTS.map((project) => project.directory),
    ...seed.EXHIBITION_SEED_SESSION_MARKERS,
  ];

  rmSync(workRoot, { force: true, recursive: true });
  mkdirSync(workRoot, { recursive: true });

  const productConfig = await loadDefault('webpack.main.config.ts');
  const exhibitionConfig = await loadDefault(
    'webpack.main.exhibition.config.ts',
  );
  await bundle(productConfig, productOutput);
  await bundle(exhibitionConfig, exhibitionOutput);
  const productText = readBundleText(productOutput);
  const exhibitionText = readBundleText(exhibitionOutput);
  const productHits = requiredMarkers.filter((marker) =>
    productText.includes(marker),
  );
  const missingFromExhibition = requiredMarkers.filter(
    (marker) => !exhibitionText.includes(marker),
  );

  const productAsarText = readPackagedAsarText(productPackagedRoot);
  const exhibitionAsarText = readPackagedAsarText(exhibitionPackagedRoot);
  const packagedProductHits =
    productAsarText === null
      ? null
      : requiredMarkers.filter((marker) => productAsarText.includes(marker));
  const packagedExhibitionMissing =
    exhibitionAsarText === null
      ? null
      : requiredMarkers.filter(
          (marker) => !exhibitionAsarText.includes(marker),
        );
  const packagedPassed =
    (packagedProductHits === null || packagedProductHits.length === 0) &&
    (packagedExhibitionMissing === null ||
      packagedExhibitionMissing.length === 0);

  const passed =
    productHits.length === 0 &&
    missingFromExhibition.length === 0 &&
    packagedPassed;

  const report = {
    kind: 'pioneer-exhibition-build-isolation',
    generatedAt: new Date().toISOString(),
    markers: requiredMarkers,
    product: {
      bundle: path.relative(repositoryRoot, productOutput),
      markersFound: productHits,
    },
    exhibition: {
      bundle: path.relative(repositoryRoot, exhibitionOutput),
      missingMarkers: missingFromExhibition,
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
    `[exhibition:verify] product markers: ${productHits.length === 0 ? 'none' : productHits.join(', ')}`,
  );
  console.log(
    `[exhibition:verify] exhibition missing markers: ${missingFromExhibition.length === 0 ? 'none' : missingFromExhibition.join(', ')}`,
  );
  console.log(`[exhibition:verify] report: ${reportPath}`);
  if (!passed) process.exitCode = 1;
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
