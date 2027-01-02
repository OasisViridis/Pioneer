'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { createRequire } = require('node:module');
const { pathToFileURL } = require('node:url');

const desktopDir = path.resolve(__dirname, '..');
const repoRoot = path.resolve(desktopDir, '..', '..');
const serverSrcDir = path.join(repoRoot, 'apps', 'server', 'src');
const webDir = path.join(repoRoot, 'apps', 'web');
const webDistDir = path.join(webDir, 'dist');
const outDir = path.join(desktopDir, 'build', 'server');

const EXTERNAL_PACKAGES = [
  'node-pty',
  'koffi',
  'ffi-rs',
  '@ff-labs/fff-node',
  '@anthropic-ai/claude-agent-sdk',
  'jsonc-parser',
  'undici',
  'bufferutil',
  'utf-8-validate',
];

const REQUIRED_PACKAGES = [
  'node-pty',
  'koffi',
  'ffi-rs',
  '@ff-labs/fff-node',
  '@anthropic-ai/claude-agent-sdk',
  'jsonc-parser',
  'undici',
];

function isExternalId(id) {
  return EXTERNAL_PACKAGES.some(
    (name) => id === name || id.startsWith(`${name}/`),
  );
}

function walkFiles(dir, acc = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walkFiles(full, acc);
    else if (entry.isFile()) acc.push(full);
  }
  return acc;
}

function findPackageDir(packageName, fromDir = repoRoot) {
  const direct = path.join(fromDir, 'node_modules', packageName);
  if (fs.existsSync(path.join(direct, 'package.json'))) {
    return fs.realpathSync(direct);
  }

  const rootHoisted = path.join(repoRoot, 'node_modules', packageName);
  if (fs.existsSync(path.join(rootHoisted, 'package.json'))) {
    return fs.realpathSync(rootHoisted);
  }

  const req = createRequire(path.join(fromDir, 'package.json'));
  try {
    let current = path.dirname(req.resolve(packageName));
    while (current !== path.dirname(current)) {
      const manifestPath = path.join(current, 'package.json');
      if (fs.existsSync(manifestPath)) {
        const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
        if (manifest.name === packageName) return fs.realpathSync(current);
      }
      current = path.dirname(current);
    }
  } catch {
    return undefined;
  }
  return undefined;
}

function copyPackageTree(
  sourceDir,
  targetDir,
  insideNodePty = false,
  insideNodePtyPrebuilds = false,
) {
  fs.mkdirSync(targetDir, { recursive: true });
  const entries = fs.readdirSync(sourceDir, { withFileTypes: true });
  for (const entry of entries) {
    if (entry.name.endsWith('.pdb')) continue;
    if (insideNodePty && (entry.name === 'src' || entry.name === 'third_party'))
      continue;
    const src = path.join(sourceDir, entry.name);
    const dest = path.join(targetDir, entry.name);
    if (insideNodePtyPrebuilds && entry.isDirectory()) {
      // Keep only the target platform/arch prebuilds (drop darwin/linux/win32-arm64 prebuilds).
      if (entry.name !== `${process.platform}-${process.arch}`) continue;
    }
    if (entry.isDirectory()) {
      if (entry.name === 'node_modules') {
        // Preserve claude-agent-sdk's bundled nested zod, avoid other packages' trees.
        const isClaudeSdk =
          path.basename(targetDir) === 'claude-agent-sdk' &&
          targetDir.includes('@anthropic-ai');
        if (!isClaudeSdk) continue;
      }
      const childInsideNodePty =
        insideNodePty || path.basename(targetDir) === 'node-pty';
      const childIsPrebuildsRoot =
        insideNodePtyPrebuilds ||
        (path.basename(targetDir) === 'node-pty' && entry.name === 'prebuilds');
      copyPackageTree(src, dest, childInsideNodePty, childIsPrebuildsRoot);
    } else if (entry.isFile() || entry.isSymbolicLink()) {
      try {
        fs.copyFileSync(src, dest);
      } catch (error) {
        throw new Error(
          `Failed to stage ${src} -> ${dest}: ${error instanceof Error ? error.message : String(error)}`,
        );
      }
    }
  }
}

function firstExistingPackage(candidates) {
  for (const name of candidates) {
    const dir = findPackageDir(name);
    if (dir !== undefined) return { name, dir };
  }
  return undefined;
}

function stageRuntimePackages(serverOutDir) {
  const nodeModulesOut = path.join(serverOutDir, 'node_modules');
  const staged = new Map();

  const stagePackage = (name, resolvedDir, required) => {
    if (staged.has(name)) return;
    if (resolvedDir === undefined) {
      if (required) {
        throw new Error(
          `Required runtime package '${name}' is missing from node_modules.`,
        );
      }
      return;
    }

    const target = path.join(nodeModulesOut, name);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    copyPackageTree(resolvedDir, target);
    staged.set(name, resolvedDir);

    // Stage non-optional package.json dependencies that are not already present.
    const manifest = JSON.parse(
      fs.readFileSync(path.join(resolvedDir, 'package.json'), 'utf8'),
    );
    const dependencies = manifest.dependencies || {};
    for (const depName of Object.keys(dependencies)) {
      if (staged.has(depName)) continue;
      // Skip packages that provide their dependency in nested node_modules.
      const nestedDep = path.join(
        target,
        'node_modules',
        depName,
        'package.json',
      );
      if (fs.existsSync(nestedDep)) continue;
      stagePackage(depName, findPackageDir(depName, resolvedDir), true);
    }
  };

  for (const name of REQUIRED_PACKAGES) {
    stagePackage(name, findPackageDir(name), true);
  }

  // Optional externals bundled by WebSocket / native loaders when present.
  for (const name of ['bufferutil', 'utf-8-validate']) {
    stagePackage(name, findPackageDir(name), false);
  }

  // Platform-specific native packages derived from host process.platform / process.arch.
  const { platform, arch } = process;
  const platformSpecs = [
    {
      label: 'koffi native binary',
      candidates: [`@koromix/koffi-${platform}-${arch}`],
      required: true,
    },
    {
      label: 'ffi-rs native binary',
      candidates:
        platform === 'win32'
          ? [`@yuuang/ffi-rs-win32-${arch}-msvc`]
          : platform === 'darwin'
            ? [
                `@yuuang/ffi-rs-darwin-${arch}`,
                '@yuuang/ffi-rs-darwin-universal',
              ]
            : [
                `@yuuang/ffi-rs-linux-${arch}-gnu`,
                `@yuuang/ffi-rs-linux-${arch}-musl`,
              ],
      required: true,
    },
    {
      label: 'fff native binary',
      candidates:
        platform === 'win32'
          ? [`@ff-labs/fff-bin-win32-${arch}`]
          : platform === 'darwin'
            ? [`@ff-labs/fff-bin-darwin-${arch}`]
            : [
                `@ff-labs/fff-bin-linux-${arch}-gnu`,
                `@ff-labs/fff-bin-linux-${arch}-musl`,
              ],
      required: true,
    },
    {
      label: 'claude-agent-sdk native binary',
      candidates: [`@anthropic-ai/claude-agent-sdk-${platform}-${arch}`],
      required: false,
    },
  ];

  for (const spec of platformSpecs) {
    const found = firstExistingPackage(spec.candidates);
    if (found === undefined) {
      if (spec.required) {
        throw new Error(
          `Required ${spec.label} package missing for ${platform}-${arch} (tried: ${spec.candidates.join(', ')}).`,
        );
      }
      continue;
    }
    stagePackage(found.name, found.dir, spec.required);
  }
}

function dirSizeBytes(dir) {
  let total = 0;
  for (const file of walkFiles(dir)) {
    total += fs.statSync(file).size;
  }
  return total;
}

async function main() {
  const webIndex = path.join(webDistDir, 'index.html');
  if (!fs.existsSync(webIndex)) {
    console.log(
      '[bundle:server] apps/web/dist/index.html missing; building @pioneer/web...',
    );
    const cleanEnv = { ...process.env };
    delete cleanEnv.ELECTRON_RUN_AS_NODE;
    execFileSync(process.execPath, [path.join(webDir, 'build.mjs')], {
      cwd: webDir,
      stdio: 'inherit',
      env: cleanEnv,
    });
  }
  if (!fs.existsSync(webIndex)) {
    throw new Error(`Web build did not produce ${webIndex}`);
  }

  fs.rmSync(outDir, { recursive: true, force: true });
  fs.mkdirSync(outDir, { recursive: true });

  const assets = {};
  for (const file of walkFiles(serverSrcDir)) {
    if (/\.raw\.(html|js|mjs|cjs)$/.test(file)) {
      const rel = path.relative(serverSrcDir, file).replaceAll('\\', '/');
      assets[rel] = fs.readFileSync(file, 'utf8');
    }
  }
  const mcpExtensionSource = fs.readFileSync(
    path.join(
      repoRoot,
      'packages',
      'provider-pi',
      'src',
      'server',
      'mcpExtension.ts',
    ),
    'utf8',
  );

  const req = createRequire(path.join(repoRoot, 'package.json'));
  const rolldownPath = req.resolve('rolldown');
  const { rolldown } = await import(pathToFileURL(rolldownPath).href);

  const startedAt = Date.now();
  const bundle = await rolldown({
    cwd: repoRoot,
    input: path.join(serverSrcDir, 'bin.ts'),
    platform: 'node',
    external: isExternalId,
    transform: {
      define: {
        __T3CODE_SERVER_ASSETS__: JSON.stringify(assets),
        __T3CODE_PI_MCP_EXTENSION__: JSON.stringify(mcpExtensionSource),
      },
    },
    onwarn(warning) {
      if (warning.code === 'CIRCULAR_DEPENDENCY') return;
      console.warn('[bundle:server][warn]', warning.code, warning.message);
    },
  });
  try {
    await bundle.write({
      dir: outDir,
      format: 'esm',
      entryFileNames: 'bin.mjs',
      codeSplitting: false,
      sourcemap: false,
    });
  } finally {
    await bundle.close();
  }

  fs.cpSync(webDistDir, path.join(outDir, 'client'), { recursive: true });
  stageRuntimePackages(outDir);

  for (const requiredPath of [
    path.join(outDir, 'bin.mjs'),
    path.join(outDir, 'client', 'index.html'),
    path.join(outDir, 'node_modules', 'node-pty'),
  ]) {
    if (!fs.existsSync(requiredPath)) {
      throw new Error(
        `Server bundle staging verification failed: missing ${requiredPath}`,
      );
    }
  }

  const binBytes = fs.statSync(path.join(outDir, 'bin.mjs')).size;
  const ptyBytes = dirSizeBytes(path.join(outDir, 'node_modules', 'node-pty'));
  console.log(
    `[bundle:server] staged ${outDir} in ${String(Date.now() - startedAt)}ms (bin.mjs ${(binBytes / 1024 / 1024).toFixed(2)} MiB, node-pty ${(ptyBytes / 1024 / 1024).toFixed(2)} MiB, raw assets ${String(Object.keys(assets).length)})`,
  );
}

main().catch((error) => {
  console.error('[bundle:server] failed:', error);
  process.exit(1);
});
