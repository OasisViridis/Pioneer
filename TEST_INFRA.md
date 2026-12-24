# Pioneer Test Taxonomy (TEST_INFRA)

> Current verification taxonomy for the Pioneer repository. Milestone status is authoritative only in [`themasterplan/ROADMAP.md`](themasterplan/ROADMAP.md).

## Test levels

| Level                   | Scope and evidence boundary                                                                                                                                                                                                                                                                                                                                                                                     | Command                                |
| ----------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------- |
| **Contract Tests**      | Deterministic TypeScript units for shared contracts, normalized paths, scanner behavior, IPC/sender validation, settings write scope and theme migration, runtime configuration, session state v9 and triage/navigation migration, tab invariants, renderer state projections, live inspector/overlay state, runtime diagnostics/redaction, dark-theme startup/native background, security hardening, forced-colors and 200% DPI guards, and the experiment capture export pipeline.                                                                                                                                                                                                                                                     | `pnpm test:contract`                   |
| **Prototype Tests**     | The frozen M1 simulator: the moved 210-case suite plus static and adversarial probes. It verifies historical prototype behavior only, not an Electron product.                                                                                                                                                                                                                                                  | Executable now: `pnpm test:prototype`. |
| **Real E2E**            | Playwright launches the real Electron process chain, crosses main → preload → renderer, and exercises the V22 engineering shell (284px sidebar, book-cover Home, thread workbench, inline permission card and 5-panel inspector), Settings, session state v9 persistence/lifecycle, command palette/inbox overlays, dark-theme cold-start first-paint, and read-only plus single-file `edit_file` approval/result-review flows against committed fixtures, verifying fixture immutability after close. E2E windows render fully transparent, stay out of the taskbar, and are never activated so a local gate run does not interrupt the desktop; PIONEER_E2E_SHOW_WINDOW=1 opts in to watching the run.                                                                                                                                                                                                     | `pnpm test:e2e`                        |
| **Visual Regression**   | Playwright renders the real Electron app at 1440/900/640 and compares reviewed Windows PNG baselines with `updateSnapshots: none`. Current reviewed baselines are 4 light-theme PNGs refreshed in PR #175: `conversation-1440/900/640.png` plus `long-text-focus-reduced-motion.png`; dark-theme baselines remain open in #167. The environment snapshot records OS build, Electron/Chromium, font hashes, DPR, locale, fixed time, reduced motion and color scheme; the runner image is provenance only because GitHub-hosted `windows-2025` image versions roll forward. It runs in a separate Windows CI job and uploads expected/actual/diff plus a failure trace; it does not replace behavior, authorization, stop or isolation checks. | `pnpm test:visual`                     |
| **Packaged Acceptance** | Packages `apps/desktop`, then launches the shipped `@pioneer-desktop.exe` through the doubly-gated acceptance seam (`PIONEER_ACCEPTANCE=1` in a packaged build only) and drives the real renderer over Chromium CDP. Proves startup, workspace scan, one completed read-only run with a real `read_file` result, one `accept` and one `terminal` journal record sharing a run id, and unchanged fixture hashes. | `pnpm acceptance:packaged`             |
| **Experiment Tooling Tests** | Deterministic Node tests for the M5-A experiment pipeline under `tools/experiments`: capture export redaction/de-identification, dataset field invariants, missing-usage retention, failure/stop/timeout/tombstone/not-run classification, and freeze-manifest drift. It validates tooling only; it is not model behaviour and not experiment evidence. | `pnpm test:experiments` |

## Aggregate gate

The primary gate is `pnpm check`. It runs, in order: design check; format check; strict lint; desktop typecheck; Contract Tests; frozen Prototype Tests; Real E2E (including its package build); and a final package smoke. The duplicate final build is intentional. M4 is **COMPLETE**; `pnpm check` continues as the primary quality gate for M5.

Visual Regression is deliberately outside `pnpm check` and runs as a second required job in `quality.yml`; the separate job keeps the pixel comparison on one Windows runner and uploads its diff artifacts. A green `pnpm check` alone does not claim the visual baseline passed.

Packaged Acceptance is deliberately outside `pnpm check` because it repackages the desktop app and starts the shipped executable; run it per milestone and on any change to the launch seam, packaging configuration, or run-layer main code.

## Evidence boundaries

- The frozen M1 **Prototype Tests** result is **210/210 passed** and covers the historical 18-function simulator plus static/adversarial probes. It is not Electron proof.
- The native directory picker is outside the deterministic E2E fixture seam; M2 manual acceptance evidence was completed in [`docs/testing/m2-native-picker-smoke.md`](docs/testing/m2-native-picker-smoke.md), and subsequent fixture seams must not pretend to substitute for manual verification.
- No renderer mock can support a Real E2E claim: that claim requires the Electron main → preload → renderer flow against filesystem fixtures.
- The V22 (and historical v5) interaction prototype and Make screenshots belong to no test-evidence layer; visual regression only accepts real Electron baselines.
- Physical Windows 200% DPI, High Contrast (`forced-colors`), real Chinese IME, and dark-mode manual QA remain open in [#172](https://github.com/OasisViridis/Pioneer/issues/172). PR #179 added `forced-colors.css`, 200% DPI CSS guards, and the blank checklist [`docs/testing/issue172-windows-manual-qa.md`](docs/testing/issue172-windows-manual-qa.md); automated tests or CSS cannot substitute for physical Windows observation.
- Packaged Acceptance is a packaged-artifact proof, not a provider proof: it uses the deterministic controlled adapter, so it does not show a real model provider working inside the shipped build. See [`docs/testing/issue53-packaged-acceptance.md`](docs/testing/issue53-packaged-acceptance.md) and [`docs/testing/issue13-real-provider.md`](docs/testing/issue13-real-provider.md).
- Playwright's `_electron.launch` cannot attach to the shipped build because the `EnableNodeCliInspectArguments` fuse is off; the packaged acceptance spec therefore drives the renderer over CDP. The run journal carries the terminal state; the main-process startup report carries the launch facts, while the renderer is only asked what a person would see: the run status, the run-log panel and the tool result text.
- The report's `channels` field and the spec's expectation both come from `acceptanceChannels()`, which reads the shared contract maps. Agreeing lists therefore prove the packaged asar carries the current channel table rather than a stale one; they do not prove a handler was registered or exercised at runtime.
- See [`TEST_READY.md`](TEST_READY.md) for the historical M1 readiness record, not a current product-runtime certification.

## Current commands

```powershell
pnpm format:check     # Prettier check over current engineering sources
pnpm lint             # strict type-aware TypeScript and React lint
pnpm typecheck        # desktop TypeScript compiler check
pnpm test:contract    # deterministic contract suites (contracts, v9 session/state, diagnostics, security, dark startup, capture export)
pnpm test:prototype   # frozen M1 Prototype Tests and probes
pnpm test:e2e         # real Electron Playwright flow (incl. dark-theme startup)
pnpm test:visual      # reviewed Windows pixel baseline comparison (separate CI job; 4 light baselines, dark #167)
pnpm design:visual:candidate  # capture candidate screenshots; never accepts a baseline
pnpm test:experiments # M5-A experiment export/record/analysis/freeze tooling (not in pnpm check)
pnpm experiment:export  # export a real run's journal/events into a de-identified M5-A capture directory
pnpm acceptance:packaged  # packaged build + one read-only run (not in pnpm check)
pnpm package:smoke    # final package build smoke
pnpm check            # full authoritative gate in the order above
pnpm check:m15        # retained M1.5 repository/prototype regression gate
```
