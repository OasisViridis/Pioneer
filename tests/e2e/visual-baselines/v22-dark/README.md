# Pioneer V22 Dark-Mode Visual Baselines (`v22-dark`)

Candidate/baseline screenshots captured from real Windows Electron running Pioneer V22 mounted onto live `@pioneer/server` for Issue #167. The 4 historical light-theme PNGs and `environment.txt` in `tests/e2e/visual-baselines/` remain untouched.

## Review Provenance

- **Reviewer:** Gemini Helium performed high-resolution multimodal visual inspection of the initial dark captures and the refreshed captures after removing the UI-only read-only workspace toggle.
- **Scope caveat:** Issue #167's original brief requested Claude Opus 5.5 review. Physical Windows manual QA remains open in #172. This directory does not close #172 or assert physical human QA sign-off.
- **Base commit:** `f9fb286ea89210231ebbb317c8679e5494583215` (following PR #187; refreshed 6 captures showing `alpha-app` after removing the UI-only read-only workspace toggle; `v22-dark-thread-1440.png` does not show `alpha-app` and is retained from `f9fb286ea89210231ebbb317c8679e5494583215`).
- **Capture command:**

  ```powershell
  pnpm design:visual:candidate
  ```

  Set `PIONEER_VISUAL_OUT_DIR` to write captures to a custom directory instead of `tests/e2e/test-output/visual/candidates`.

- **Capture environment:** Windows x64, real Electron (`1440x900` content size), `pioneer-theme.json` seeded to `'dark'`, `reducedMotion: 'reduce'`, `colorScheme: 'dark'`, `ELECTRON_RUN_AS_NODE` unset, `document.fonts.ready` awaited, `animations: 'disabled'`.
- **Fixture library:** `tests/fixtures/workspaces/library/` contains `alpha-app`, `beta-notes`, and `broken-metadata` (no `gamma-docs` fixture exists in the repository). `alpha-app` is pinned for the Home screenshot; `beta-notes` is used for the thread workbench with the runtime-mode menu open.
- **Reproducibility note:** Ephemeral loopback ports, environment IDs, pairing tokens, and `sessionId`-keyed Hazel companion motifs differ between launches.

## Committed Artifacts

| File                                          |  Bytes | SHA-256                                                            | View                                                                                                            |
| --------------------------------------------- | -----: | ------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------- |
| `v22-dark-home-1440.png`                      | 365386 | `e438ef28ce4eb3b34a46f1e19b4efb16d7c3452a9cde893d87984a5c69c5efae` | Home book covers (`alpha-app` pinned, `broken-metadata`, `beta-notes`), quick-launch, sidebar                   |
| `v22-dark-thread-1440.png`                    | 116638 | `ad3a4ca3e687462fb8d174e3b0aca222418ab17abce362e52c438ac29e8a69cc` | Writable thread workbench (`dark-thread-review`), Hazel motif, floating Composer, runtime-mode dropdown         |
| `v22-dark-inspector-terminal-1440.png`        | 147147 | `7009d67231391a5d3515269c48f5ef57f153dedce6f6eef8d5dd9962ca511f83` | Right Inspector `预览` (`README.md`) + bottom real ConPTY terminal (`Ctrl+J`, `echo PIONEER_DARK_OK`)           |
| `v22-dark-settings-permissions-1440.png`      | 225662 | `f77af0ea9c23663169068446475b2d760983dab92d74e230f2e065da74cab8fb` | Settings -> `外观与动效` (`深色` selected), shortcut grid, top of 4-state `PermissionCard` preview              |
| `v22-dark-settings-permission-cards-1440.png` | 282495 | `84099148beb54bd34237e521d5f25040b5ebfa0ef5ea6d70a4060d8a0afd53a0` | Settings scrolled to show all 4 `PermissionCard` states (`Awaiting`, `Denied`, `Expired`, `Approved`) unclipped |
| `v22-dark-settings-connection-1440.png`       | 171694 | `c8ba97dfac271f618dd7dc3eafb7b44b92b6315804466296842feac0455dd70e` | Settings -> `连接与驱动` with live `已连接`, minted pairing token, and 3 probed drivers                         |
| `v22-dark-palette-1440.png`                   | 152337 | `8fd4c0b2295b708cef63c2f536ad8a5e0abfd73e82f7280d3d478759bbcdce6b` | Command Palette (`Ctrl+K`) open over dark thread                                                                |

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
- `alpha-app`, `broken-metadata`, and `beta-notes` render with `代码`, `图像`, and `文档` cover tints respectively.
