# Pioneer V22 Dark-Mode Visual Baselines (`v22-dark`)

Candidate/baseline screenshots captured from real Windows Electron running Pioneer V22 mounted onto live `@pioneer/server` for Issue #167. The 4 historical light-theme PNGs and `environment.txt` in `tests/e2e/visual-baselines/` remain untouched.

## Review Provenance

- **Reviewer:** Gemini Helium performed high-resolution multimodal visual inspection of `before/` and `after/` captures (never delegated to DS). Second high-resolution inspection by Gemini Neon runs before opening stacked PR 2.
- **Scope caveat:** Issue #167's original brief requested Claude Opus 5.5 review. Physical Windows manual QA remains open in #172. This directory does not close #172 or assert physical human QA sign-off.
- **Base commit:** `a0dfceba0073a0723faf4e5a83c14aad5931512f` (stacked PR 2 targeting `codex/arch-t3code-core-replatform`).
- **Capture command:**

  ```powershell
  $env:PIONEER_VISUAL_OUT_DIR = 'C:/Users/90223/.pstack/store/Pioneer/2027-01-02-takeover/dark-screenshots/after'
  pnpm design:visual:candidate
  ```

- **Capture environment:** Windows x64, real Electron (`1440x900` content size), `pioneer-theme.json` seeded to `'dark'`, `reducedMotion: 'reduce'`, `colorScheme: 'dark'`, `ELECTRON_RUN_AS_NODE` unset, `document.fonts.ready` awaited, `animations: 'disabled'`.
- **Fixture library:** `tests/fixtures/workspaces/library/` contains `alpha-app`, `beta-notes`, and `broken-metadata` (no `gamma-docs` fixture exists in the repository). `alpha-app` is set read-only and pinned for the Home screenshot; `beta-notes` is used for the writable thread workbench so the runtime-mode menu opens.
- **Reproducibility note:** Ephemeral loopback ports, environment IDs, pairing tokens, and `sessionId`-keyed Hazel companion motifs differ between launches.

## Committed Artifacts

| File                                          |  Bytes | SHA-256                                                            | View                                                                                                            |
| --------------------------------------------- | -----: | ------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------- |
| `v22-dark-home-1440.png`                      | 348405 | `901adcddf6e8505240e3d17e7826be546154769ce3714f5cb685dc30157998b3` | Home book covers (`alpha-app` read-only + pinned, `broken-metadata`, `beta-notes`), quick-launch, sidebar       |
| `v22-dark-thread-1440.png`                    | 116638 | `ad3a4ca3e687462fb8d174e3b0aca222418ab17abce362e52c438ac29e8a69cc` | Writable thread workbench (`dark-thread-review`), Hazel motif, floating Composer, runtime-mode dropdown         |
| `v22-dark-inspector-terminal-1440.png`        | 143327 | `a710f237670bc650e17656e8cf1bacd5e37608590589542c32cc42c185229472` | Right Inspector `预览` (`README.md`) + bottom real ConPTY terminal (`Ctrl+J`, `echo PIONEER_DARK_OK`)           |
| `v22-dark-settings-permissions-1440.png`      | 224972 | `ff6d5d1a18c2b4a2423eb189ba6bb6bdf0aec03cdb16ad995cfa3bad984659a1` | Settings -> `外观与动效` (`深色` selected), shortcut grid, top of 4-state `PermissionCard` preview              |
| `v22-dark-settings-permission-cards-1440.png` | 281793 | `f33868540cad6fdb548eae034d462af1c538c36632e53b02eba148460b760fab` | Settings scrolled to show all 4 `PermissionCard` states (`Awaiting`, `Denied`, `Expired`, `Approved`) unclipped |
| `v22-dark-settings-connection-1440.png`       | 171411 | `b74bb4110f87fe76dec1462403908815326cf0f2c28684f49e577b2391507724` | Settings -> `连接与驱动` with live `已连接`, minted pairing token, and 3 probed drivers                         |
| `v22-dark-palette-1440.png`                   | 146614 | `6d00f77e1d06605eb8ab6993aac386032206db85c142569865d57e0098ed8373` | Command Palette (`Ctrl+K`) open over dark thread                                                                |

## Visual Audit Findings and Refinements

### Fixed in `apps/desktop/src/renderer/styles/dark-theme.css`

- **Terminal drawer cold-blue cast and focus ring:** Overrode `--hazel-term` (`#0d0d0f`), `--hazel-term-text` (`#ececef`), `--hazel-term-muted` (`#9a9aa2`), and `.v22-terminal*` rules to align with Neutral Obsidian Palette C (replacing hardcoded `#151a23` slate-blue and hardcoded hex/rgba controls), and moved the stark white input `:focus-visible` box onto a subtle `.v22-terminal__form:focus-within` border highlight.
- **Restrained dark focus/selection outlines:** Softened `.v22-palette__search:focus-within` from a 2px bright `#e4e4e8` inset border to a 1px `--hazel-control` ring, and softened `.project-poster--selected .project-poster__button` from a stark 2px `#e4e4e8` outline to a 1.5px translucent ring.
- **Settings connection polish:** Matched `.settings-badge--ok` and `.settings-badge--bad` border colors to their semantic tints, recessed `.settings-callout` onto `--hazel-canvas`, and styled `.settings-callout code` as a monospace pill.
- **4-state `PermissionCard` semantic theming:** Added state-specific dark borders, note bars, and message inks for `Awaiting`, `Denied`, `Expired`, and `Approved` using `DARK-MODE.md` tokens, and dimmed disabled primary action buttons.
- **Disabled primary button glow:** Added `:root[data-theme='dark'] .button--primary:disabled { opacity: 0.35; cursor: default; }`.

### Restored Pre-Replatform V22 Class Names (Base R2 Regressions)

- `apps/desktop/src/renderer/components/Conversation.tsx`: Restored `.v22-composer-dock`, `.v22-composer-wrap`, `.composer.v22-composer`, `.v22-composer__footer`, `.v22-chip-btn`, `.v22-composer-option`, `.v22-context-ring`, and `.button.v22-save-btn` dropped during Unit R2 (`e1037c1`), updating the pinned blob SHA in `design/sync/component-mappings.json`.
- `apps/desktop/src/renderer/components/SettingsView.tsx`: Restored `.settings-shortcuts__grid` / `.settings-shortcuts__item` and `.settings-permission-preview__grid` dropped during Unit R2 (`e1037c1`).

### Remaining Base-Branch Notes (Out of Scope for Dark-Theme Layer)

- `WorkspaceFilesPanel` `文件列表` / `文件预览` tabs retain raw button borders because `result-review.css` was removed in Unit R2 (`e1037c1`).
- The runtime-mode menu's first description wraps its last three characters (`行工具`) inside `.v22-composer-menu` (`max-width: 340px`), and the multi-key shortcut cap (`Y / N / Esc`) wraps inside `.settings-shortcuts__item`.
- `alpha-app` and `beta-notes` both resolve to the `doc` cover tint from existing fixture metadata.
