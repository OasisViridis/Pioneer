# Pioneer Test Taxonomy (TEST_INFRA)

> Current verification taxonomy for the Pioneer repository. Milestone status is authoritative only in [`themasterplan/ROADMAP.md`](themasterplan/ROADMAP.md).

## Test levels

| Level | Scope and evidence boundary | Command |
| --- | --- | --- |
| **Contract Tests** | Deterministic TypeScript suites covering desktop shell IPC (`apps/desktop/src/main/shell-ipc.ts`), window lifecycle/controls/background/restore bounds, security hardening, forced-colors and 200% DPI guards, V22 workbench/overlay/permission-card/triage state, packaged `utilityProcess` `--bootstrap-parent-port` bootstrap (`server-bootstrap-parent-port.test.ts`), exhibition build & demo engine, the `@t3tools/provider-pi/pioneer` 3-slot microkernel + `m5a/v1` capture export library, the live `mcpInjection`/`mcpExtension` ADR-0005 Auto-Review runtime seam, and `GuardedJjVcsDriver` (verifies `initRepository` refusal + Git-only non-detection everywhere, plus live `jj` op capture/diff/restore when `jj` CLI is installed locally). | `pnpm test:contract` |
| **Prototype Tests** | The frozen M1 simulator: the moved 210-case suite plus static and adversarial probes. It verifies historical prototype behavior only, not an Electron product. | Executable now: `pnpm test:prototype`. |
| **Server Live Smoke** | Boots the real `@pioneer/server` process (`apps/server/smoke.ts`) over loopback HTTP/WS with SQLite `statev2.sqlite`, verifying 401 rejection, RFC 8693 Bearer token exchange, WS auth ticket minting, shell snapshot RPC, Git VCS probing, and live PTY terminal creation. | `pnpm smoke:server` |
| **Real E2E** | Builds `@pioneer/web` and `@pioneer/desktop`, then Playwright launches the real Electron process chain (`--bootstrap-fd 0` `DesktopBackendBootstrap`) against a live `@pioneer/server`. Covers dark-theme cold start, offline fonts, design mappings/decoration, V22 inspector/overlays, window lifecycle, pairing-code minting, `@pioneer/web` static HTTP serving, workspace file preview, runtime mode switching (`/自动审查` / `/完全访问`), real ConPTY bottom terminal (`Ctrl+J`), and cross-restart SQLite thread persistence. E2E windows render transparently off-taskbar unless `PIONEER_E2E_SHOW_WINDOW=1` is set. | `pnpm test:e2e` |
| **Experiment Tooling Tests** | Deterministic Node tests for the frozen M5-A experiment pipeline under `tools/experiments`: capture export redaction/de-identification, dataset field invariants, missing-usage retention, failure/stop/timeout/tombstone/not-run classification, and freeze-manifest drift. Validates tooling only; not model behavior or experiment evidence. | `pnpm test:experiments` |
| **Exhibition Build Isolation** | Verifies zero product marker leaks into exhibition builds and zero exhibition marker leaks into engineering builds. | `pnpm exhibition:verify` |
| **Packaged Server Smoke** | Launches the packaged Electron `.exe` with stripped `PATH` (`C:\Windows\System32;C:\Windows`, zero external `node.exe`) and verifies `FuseV1Options.RunAsNode: false`, `utilityProcess` `--bootstrap-parent-port` startup, CDP UI, ConPTY terminal, and SQLite persistence. | `pnpm smoke:packaged` |

## Aggregate gate

The primary gate is `pnpm check`. It runs, in order: `design:check`; `format:check`; `lint`; `typecheck` (`@pioneer/desktop` + `@pioneer/web`); `typecheck:server` (`effect-tsgo`); `typecheck:provider-pi` (`effect-tsgo`); Contract Tests; frozen Prototype Tests; Server Live Smoke; Real E2E (including `@pioneer/web` and `@pioneer/desktop` builds); and a final package smoke.

`pnpm verify:repository`, `pnpm test:experiments`, and `pnpm exhibition:verify` remain fast standalone gates and run alongside `pnpm check` in CI (`quality.yml`).

## Retired legacy suites

- **Legacy Packaged Acceptance (`prepare-acceptance-run.mjs`)**: Retired when the legacy pre-replatform desktop IPC/run-journal layer was replaced by `@pioneer/server` (T3 Code MIT core). Historical M4/M5 notes remain under `docs/testing/`.
- **Pre-replatform Visual Regression (`design-visual.e2e.spec.ts`)**: Intentionally retired with the legacy IPC harness (there is currently no automated pixel-diff CI gate); historical PR #175 light-theme PNGs stay archived in `tests/e2e/visual-baselines/`, and 6 reviewed 1440×900 dark-theme PNG baselines captured via `pnpm design:visual:candidate` are stored in `tests/e2e/visual-baselines/v22-dark/` (PR #187/#189/#190).

## Evidence boundaries

- The frozen M1 **Prototype Tests** result is **210/210 passed** and covers the historical 18-function simulator plus static/adversarial probes. It is not Electron proof.
- The native directory picker is outside the deterministic E2E fixture seam; M2 manual acceptance evidence was completed in [`docs/testing/m2-native-picker-smoke.md`](docs/testing/m2-native-picker-smoke.md).
- No renderer mock can support a Real E2E claim: that claim requires the real Electron main -> preload -> renderer + live `@pioneer/server` process chain.
- The V22 (and historical v5) exhibition demo and Make screenshots belong to no test-evidence layer.
- Physical Windows 200% DPI, High Contrast (`forced-colors`), real Chinese IME, and dark-mode manual QA remain open in [#172](https://github.com/OasisViridis/Pioneer/issues/172) ([`docs/testing/issue172-windows-manual-qa.md`](docs/testing/issue172-windows-manual-qa.md)); automated tests or CSS cannot substitute for physical Windows observation.
- See [`TEST_READY.md`](TEST_READY.md) for the historical M1 readiness record, not a current product-runtime certification.

## Current commands

```powershell
pnpm verify:repository  # documentation normalization and 210 Prototype Tests wording gate
pnpm design:check       # 72 DTCG tokens, design types, assets, mappings, and design-sync tests
pnpm format:check       # Prettier check over engineering sources and tests
pnpm lint               # strict type-aware TypeScript and React lint
pnpm typecheck          # @pioneer/desktop and @pioneer/web TypeScript compiler check
pnpm typecheck:server   # @pioneer/server Effect/tsgo compiler check
pnpm typecheck:provider-pi # @t3tools/provider-pi Effect/tsgo compiler check
pnpm test:contract      # deterministic contract suites + 3-slot Pi microkernel + live GuardedJjVcsDriver
pnpm test:prototype     # frozen M1 Prototype Tests (210 cases + adversarial probes)
pnpm smoke:server       # live @pioneer/server HTTP/WS/SQLite/Git/PTY smoke check
pnpm test:e2e           # build @pioneer/web + @pioneer/desktop and run real Electron Playwright E2E
pnpm test:experiments   # frozen M5-A experiment export/dataset/analysis/freeze tooling tests
pnpm exhibition:verify  # verify engineering vs exhibition build marker isolation
pnpm design:visual:candidate # capture 1440x900 V22 dark candidate PNGs via Playwright
pnpm smoke:packaged     # verify packaged .exe utilityProcess launch with stripped PATH
pnpm package:smoke      # final Electron package build smoke
pnpm check              # full aggregate quality gate in the order above
pnpm check:m15          # retained M1.5 repository/prototype regression gate
```
