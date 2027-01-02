# Pioneer V22 Dark-Mode Visual Baselines (`v22-dark`)

Candidate/baseline screenshots captured from real Windows Electron running Pioneer V22 mounted onto live `@pioneer/server` for Issue #167. The 4 historical light-theme PNGs and `environment.txt` in `tests/e2e/visual-baselines/` remain untouched.

## Review Provenance

- **Reviewer:** Gemini Helium performed high-resolution multimodal visual inspection of the initial dark captures and the refreshed captures after removing the UI-only read-only workspace toggle.
- **Scope caveat:** Issue #167's original brief requested Claude Opus 5.5 review. Physical Windows manual QA remains open in #172. This directory does not close #172 or assert physical human QA sign-off.
- **Base commit:** `e8ff8e5171841883ce8f81077ef1aa933281f7f8` (5 captures refreshed for V22 polish covering `WorkspaceFilesPanel` segmented tabs, `.v22-composer-menu` width, `.settings-shortcuts` grid/`kbd` wrapping, and loopback pairing callout copy; `v22-dark-home-1440.png` and `v22-dark-palette-1440.png` are unaffected and retained from prior captures).
- **Capture command:**

  ```powershell
  pnpm design:visual:candidate
  ```

  Set `PIONEER_VISUAL_OUT_DIR` to write captures to a custom directory instead of `tests/e2e/test-output/visual/candidates`.

- **Capture environment:** Windows x64, real Electron (`1440x900` content size), `pioneer-theme.json` seeded to `'dark'`, `reducedMotion: 'reduce'`, `colorScheme: 'dark'`, `ELECTRON_RUN_AS_NODE` unset, `document.fonts.ready` awaited, `animations: 'disabled'`.
- **Fixture library:** `tests/fixtures/workspaces/library/` contains `alpha-app`, `beta-notes`, and `broken-metadata` (no `gamma-docs` fixture exists in the repository). `alpha-app` is pinned for the Home screenshot; `beta-notes` is used for the thread workbench with the runtime-mode menu open.
- **Reproducibility note:** Ephemeral loopback ports, environment IDs, pairing tokens, and `sessionId`-keyed Hazel companion motifs differ between launches.

## Committed Artifacts

| File                                          |  Bytes | SHA-256                                                            | View                                                                                                                                    |
| --------------------------------------------- | -----: | ------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------- |
| `v22-dark-home-1440.png`                      | 365386 | `e438ef28ce4eb3b34a46f1e19b4efb16d7c3452a9cde893d87984a5c69c5efae` | Home book covers (`alpha-app` pinned, `broken-metadata`, `beta-notes`), quick-launch, sidebar                                           |
| `v22-dark-thread-1440.png`                    | 113387 | `ad177310185cfefab217986538f0ddc925a392317037168254f82b4f3726b3d3` | Writable thread workbench (`beta-notes`), Hazel motif, floating Composer, single-line runtime-mode dropdown                             |
| `v22-dark-inspector-terminal-1440.png`        | 147990 | `156e90ece641d6b4f414dee631e7f3d6c75816c08239b66ee1a18b80209a906a` | Right Inspector `预览` (`README.md`) segmented pill tabs + bottom real ConPTY terminal (`Ctrl+J`, `echo PIONEER_DARK_OK`)               |
| `v22-dark-settings-permissions-1440.png`      | 207960 | `69fab1d14dbebcccf443cf02449326dff2c5eb00b6da0740a8c10d0f907472a8` | Settings -> `外观与动效` (`深色` selected), 3-column shortcut grid (`Y / N / Esc` single line), top of 4-state `PermissionCard` preview |
| `v22-dark-settings-permission-cards-1440.png` | 282763 | `211f10792c31598a13669ce6f616b93b9a024843773aa0f573ad306aa2714615` | Settings scrolled to show single-line shortcut grid and all 4 `PermissionCard` states unclipped                                         |
| `v22-dark-settings-connection-1440.png`       | 175862 | `40dc924658135cd136fbdc56afb5b7b9f68ab6277845ed3cb75999de657828a7` | Settings -> `连接与驱动` with live `已连接`, loopback pairing notice, minted pairing token, and 3 probed drivers                        |
| `v22-dark-palette-1440.png`                   | 152337 | `8fd4c0b2295b708cef63c2f536ad8a5e0abfd73e82f7280d3d478759bbcdce6b` | Command Palette (`Ctrl+K`) open over dark thread                                                                                        |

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

### V22 Polish Refinements

- `apps/desktop/src/renderer/components/RunDetailPanels.tsx` and `apps/desktop/src/renderer/styles/session-workbench.css`: Restored the `run-outputs` class and segmented pill styling for `.run-outputs .local-tabs` / `[role='tab']` (`--hazel-tool-surface` track, `--hazel-surface` active tab pill) for both light and dark modes, also reactivating existing `dark-theme.css` and `forced-colors.css` selectors.
- `apps/desktop/src/renderer/styles/session-workbench.css`: Sized `.v22-composer-menu` with `width: max-content; max-width: min(440px, calc(100vw - 48px))` and aligned `.v22-composer-menu__item` check icons cleanly with `justify-content: space-between` and `flex-shrink: 0`.
- `apps/desktop/src/renderer/styles/settings.css`: Kept `.settings-shortcuts kbd` on a single line (`white-space: nowrap; flex-shrink: 0;`) and widened `.settings-shortcuts__grid` to `repeat(auto-fit, minmax(min(100%, 18rem), 1fr))` so all 11 shortcut rows sit cleanly without orphan wraps or narrow-viewport overflow.
- `apps/desktop/src/renderer/components/SettingsView.tsx`: Labeled loopback pairing URLs (`127.0.0.1`, `localhost`, `[::1]`) as `本机浏览器地址：` with a short remote-access hint while preserving the `.settings-callout` `配对令牌：` contract.

### Remaining Base-Branch Notes

- `alpha-app`, `broken-metadata`, and `beta-notes` render with `代码`, `图像`, and `文档` cover tints respectively in the retained home capture.
- In `v22-dark-thread-1440.png`, the header briefly displays `新会话` before the rename echo settles (`dark-thread-review` appears in subsequent views).
