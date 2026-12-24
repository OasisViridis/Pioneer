import assert from 'node:assert/strict';
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
// Living documentation checked by the identity/format gate.
// Explicitly excluded: historical snapshots under docs/archive/**, dated
// historical notes such as docs/research/2026-12-06-*.md and
// docs/testing/*-2026-*.md, and superseded baselines under docs/design/pioneer-v5/.
// Dated historical sections inside an otherwise living doc (for example the
// ledger's earlier entries) stay in the file; the E2E check below only rejects
// a 210 claim explicitly labelled E2E and still requires local Prototype wording.
const currentDocs = [
  'README.md',
  'AGENTS.md',
  'PLAN.md',
  'PROJECT.md',
  'GLOSSARY.md',
  'TEST_INFRA.md',
  'TEST_READY.md',
  'themasterplan/THEMASTERPLAN.md',
  'themasterplan/ROADMAP.md',
  'figma-bridge/README.md',
  '开题PPT逐页文案.md',
  'docs/design/README.md',
  'docs/design/pioneer-v22/README.md',
  'docs/design/pioneer-v22/DESIGN-SYSTEM.md',
  'docs/design/pioneer-v22/PRODUCT-SPEC.md',
  'docs/design/pioneer-v22/SCREEN-MAP.md',
  'docs/design/pioneer-v22/DARK-MODE.md',
  'docs/design/pioneer-v22/IMPLEMENTATION-MATRIX.md',
  'docs/testing/pioneer-evidence-ledger.md',
  'docs/testing/issue172-windows-manual-qa.md',
  'docs/experiments/m5a/real-pilot-status.md',
  'docs/agents/delivery.md',
  'docs/agents/domain.md',
  'docs/agents/issue-tracker.md',
  'docs/agents/triage-labels.md',
];

const testTruthDocs = [
  'README.md',
  'AGENTS.md',
  'PLAN.md',
  'PROJECT.md',
  'GLOSSARY.md',
  'TEST_INFRA.md',
  'TEST_READY.md',
  'themasterplan/ROADMAP.md',
  'docs/design/README.md',
  'docs/design/pioneer-v22/README.md',
  'docs/design/pioneer-v22/DESIGN-SYSTEM.md',
  'docs/design/pioneer-v22/PRODUCT-SPEC.md',
  'docs/design/pioneer-v22/SCREEN-MAP.md',
  'docs/design/pioneer-v22/DARK-MODE.md',
  'docs/design/pioneer-v22/IMPLEMENTATION-MATRIX.md',
  'docs/testing/pioneer-evidence-ledger.md',
  'docs/testing/issue172-windows-manual-qa.md',
  'docs/experiments/m5a/real-pilot-status.md',
  'docs/agents/delivery.md',
  'docs/agents/domain.md',
  'docs/agents/issue-tracker.md',
  'docs/agents/triage-labels.md',
];

function assert210ClaimsArePrototypeQualified(content, relativePath) {
  const lines = content.split(/\r?\n/);

  for (const [lineIndex, line] of lines.entries()) {
    if (!/\b210\b/i.test(line)) continue;

    const lineNumber = lineIndex + 1;
    // Every clause carrying a 210 claim must stand on its own: a separate
    // Electron E2E count in another clause is fine, but the 210 claim itself
    // may never be labelled E2E.
    for (const clause of line.split(/[,，、;；|]/)) {
      if (!/\b210\b/i.test(clause)) continue;
      assert.doesNotMatch(
        clause,
        /\be2e\b/i,
        `${relativePath}:${lineNumber} labels a 210 claim as E2E`,
      );
    }
    assert.ok(
      /\bprototype\b/i.test(line),
      `${relativePath}:${lineNumber} must qualify its 210 claim as Prototype Tests`,
    );
  }
}

function assertProjectDoesNotClassifyPrototypeTiersAsE2E(content) {
  const normalized = content.replace(/\r?\n/g, ' ');
  const tierRange = '\\bTiers?\\s*1\\s*(?:[-–—]|to)\\s*4\\b';
  const e2e = '\\b(?:Real\\s+)?E2E\\b';

  assert.doesNotMatch(
    normalized,
    new RegExp(`(?:${tierRange}[^.]{0,240}${e2e}|${e2e}[^.]{0,240}${tierRange})`, 'i'),
    'PROJECT.md must not classify the M1 Prototype Test tiers as an E2E suite',
  );
}

test('current documentation uses the canonical Pioneer identity', async () => {
  for (const relativePath of currentDocs) {
    const content = await readFile(path.join(repoRoot, relativePath), 'utf8');
    assert.doesNotMatch(content, /Pionner/i, `${relativePath} contains the legacy misspelling`);
    assert.doesNotMatch(content, /D:[\\/]+Project[\\/]+demo-thesis-2027/i, `${relativePath} contains the legacy checkout`);
    assert.doesNotMatch(content, /file:\/\/[\/]?[a-z]:\//i, `${relativePath} contains an absolute file link`);
  }
});

test('every current 210 claim is locally qualified as Prototype Tests', async () => {
  for (const relativePath of testTruthDocs) {
    const content = await readFile(path.join(repoRoot, relativePath), 'utf8');
    assert210ClaimsArePrototypeQualified(content, relativePath);
  }
});

test('current docs link to the implemented desktop application directory', async () => {
  const desktopDirectory = path.join(repoRoot, 'apps', 'desktop');
  assert.ok((await stat(desktopDirectory)).isDirectory(), 'apps/desktop must exist');

  for (const relativePath of ['README.md', 'PROJECT.md']) {
    const content = await readFile(path.join(repoRoot, relativePath), 'utf8');
    assert.match(
      content,
      /\[[^\]]*apps\/desktop[^\]]*\]\(apps\/desktop\/?\)/i,
      `${relativePath} must link to the implemented desktop directory`,
    );
  }
});

test('PROJECT keeps the M1 prototype tiers out of the Real E2E taxonomy', async () => {
  const project = await readFile(path.join(repoRoot, 'PROJECT.md'), 'utf8');
  assertProjectDoesNotClassifyPrototypeTiersAsE2E(project);
});

test('taxonomy policy rejects an E2E label for M1 prototype tiers', () => {
  assert.throws(
    () => assertProjectDoesNotClassifyPrototypeTiersAsE2E('M6 runs E2E validation (Tiers 1-4).'),
    /must not classify the M1 Prototype Test tiers as an E2E suite/,
  );
  assert.doesNotThrow(() =>
    assertProjectDoesNotClassifyPrototypeTiersAsE2E(
      'The four M1 simulator tiers are Prototype Tests evidence.',
    ),
  );
});

test('210 claim qualification rejects E2E and unqualified claims', () => {
  assert.throws(
    () => assert210ClaimsArePrototypeQualified('210/210 E2E passed', 'README.md'),
    /labels a 210 claim as E2E/,
  );
  for (const line of [
    '210/210 Prototype E2E passed',
    '210 项 Electron E2E (Prototype)',
    '210-case E2E Prototype Tests',
    'E2E Prototype Tests: 210/210',
  ]) {
    assert.throws(
      () => assert210ClaimsArePrototypeQualified(line, 'README.md'),
      /labels a 210 claim as E2E/,
      line,
    );
  }
  assert.throws(
    () => assert210ClaimsArePrototypeQualified('210/210 passed', 'README.md'),
    /must qualify its 210 claim as Prototype Tests/,
  );
  assert.throws(
    () => assert210ClaimsArePrototypeQualified(
      '[EXEC] Progress: 210/210 (100%)',
      'TEST_READY.md',
    ),
    /must qualify its 210 claim as Prototype Tests/,
  );
  assert.doesNotThrow(
    () => assert210ClaimsArePrototypeQualified('Prototype Tests: 210/210 passed', 'README.md'),
  );
  assert.doesNotThrow(
    () => assert210ClaimsArePrototypeQualified(
      '[Prototype Tests] Progress: 210/210 (100%)',
      'TEST_READY.md',
    ),
  );
  assert.doesNotThrow(
    () => assert210ClaimsArePrototypeQualified(
      '124 Contract, 210 Prototype, 18 real Electron E2E, exit 0',
      'docs/testing/pioneer-evidence-ledger.md',
    ),
  );
});
