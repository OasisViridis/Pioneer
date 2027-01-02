# TheMasterplan Agent Workflow · Pioneer

> 本文件是 Pioneer 仓库的 Agent 交付入口，遵循 TheMasterplan 协议规范（GitHub Flow + Jujutsu 适配）。
> 核心原则：单一交付责任人（Single Delivery Owner），严格执行质量门禁与真实验证，不跳过人类审批。

## 项目事实 (Project Facts)

- **项目名**：Pioneer（模块化智能体交互系统）
- **正式毕业设计题目**：`基于TypeScript的模块化智能体交互系统设计与实现`（用户于 2026-10-08 按导师意见确认）。后续新材料按 [选题收敛说明](选题收敛说明.md) 与 [填表基准](docs/academic/2026-10-08-topic-and-form-baseline.md) 起稿；旧表/旧演示名称不覆盖新题，个人资料只读本地私密档案，不外传。
- **项目目标**：实现模块化智能体交互系统，践行「一切皆 UI」哲学，分两条主线推进。交互层保留 V22 布局（左侧栏、工作区首页、线程、右侧检查器、底部真实终端、命令面板与收件箱），同时支持 Electron 桌面端（`apps/desktop`）与同源 Web SPA（`apps/web`）。控制平面与 Harness 层复用裁剪后的 T3 Code MIT 核心底座（`apps/server` 与 `packages/*`，见 [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md)），承担 SQLite 事件溯源、多驱动调度（Pi / Claude Code / Codex / ACP）、Git 检查点/Worktree、ConPTY 终端与配对认证；在其上已在线接入 ADR-0005 Pre-Tool Auto-Review（`packages/provider-pi/src/server/mcpExtension.ts` + `mcpInjection.ts`）与受护 `GuardedJjVcsDriver`（`apps/server/src/vcs/VcsDriverRegistry.ts`），并提供经契约与冻结实验验证的三槽可定制 Pi 微内核与 `m5a/v1` 导出库模块（`@t3tools/provider-pi/pioneer`）。
- **当前设计基线**：[Pioneer V22](docs/design/pioneer-v22/README.md)（2026-12-15 正式采纳 2026-12-08 定稿展览 Demo 为全新视觉与交互基线，直接取代 v5）。完整规范体系位于 `docs/design/pioneer-v22/`：视觉与组件规范 [DESIGN-SYSTEM.md](docs/design/pioneer-v22/DESIGN-SYSTEM.md)（含丁香灰紫印章 `#B4A6BF` 与对比度审计）、交互与功能规格 [PRODUCT-SPEC.md](docs/design/pioneer-v22/PRODUCT-SPEC.md)、屏幕清单 [SCREEN-MAP.md](docs/design/pioneer-v22/SCREEN-MAP.md)、工程迁移矩阵 [IMPLEMENTATION-MATRIX.md](docs/design/pioneer-v22/IMPLEMENTATION-MATRIX.md)、参考 Token [design-tokens.json](docs/design/pioneer-v22/design-tokens.json) / [design-tokens.css](docs/design/pioneer-v22/design-tokens.css)、完整性清单 [manifest.json](docs/design/pioneer-v22/manifest.json) 与 11 张 1440×900 权威截图 `docs/design/pioneer-v22/screenshots/`；源码参照为 [apps/desktop/src/renderer/exhibition](apps/desktop/src/renderer/exhibition/) 与 `exhibition-make.css`。`docs/design/pioneer-v22/reference/v22-review-orchestration.png` 仅作局部单组件概念参考；12-05 展板目录 `docs/exhibition/boards/` 仅作历史归档（其截图早于 12-08 印章换色，不再作视觉参考）。v5、F9/`925:3`、Hazel v3.2 与 Wonderwall 旧规范只作历史证据，不得再作为当前基线交差。设计基线是目标，不是工程实现证据；展览 Demo 的模拟执行器、模拟 Git/终端以及验收交付与托盘不得凭设计稿或截图写成已实现；真实 Git 状态/检查点与本机 PTY 终端已在工程构建落地，以 TEST_INFRA 与代码证据为准；生产 token 仍以 `design/tokens/pioneer.tokens.json` 为准。
- **默认分支 / 书签**：`main`
- **版本控制基线**：
  - 当前 checkout 为 Git-only（2026-12-06 核对），无 `.jj`；本机 `jj 0.43.0` 可用但未在此副本初始化；Git 为 `2.56.1.windows.1`。
  - Jujutsu 是受支持工作流，不因文档示例自动初始化或转换现有仓库。
- **当前核心验证入口**：
  ```powershell
  pnpm check
  ```
- **质量门禁 (Quality Gates)**：
  - **Repository Normalization**：`pnpm verify:repository`，校验文档中无绝对 file 协议链接，规范化 210 原型必须限定为 Prototype Tests 声明与路径引用。
  - **Contract Tests**：`pnpm test:contract`，验证桌面壳 IPC、安全边界、V22 工作台与覆盖层状态、`@t3tools/provider-pi/pioneer` 3 槽微内核库 + `m5a/v1` 导出兼容、在线 `mcpInjection`/`mcpExtension` ADR-0005 Auto-Review 接缝，以及 `GuardedJjVcsDriver` 护栏（本机安装 `jj` 时同步执行真实 `jj` CLI 检查点捕获/对比/回滚）。
  - **Prototype Tests**：`pnpm test:prototype`，冻结 M1 Prototype Tests 为 210/210；这是模拟器和探针证据，不是 Electron proof。
  - **Server Live Smoke**：`pnpm smoke:server`，启动真实 `@pioneer/server`，验证 401 鉴权、RFC 8693 Bearer 换票、WS RPC 快照、SQLite 持久化、Git 探测与 ConPTY 终端。
  - **Real E2E**：`pnpm test:e2e`，构建 `@pioneer/web` 与 `@pioneer/desktop` 后由 Playwright 启动真实 Electron（`--bootstrap-fd 0` `DesktopBackendBootstrap`）对接实时 `@pioneer/server`，验证深色首帧、V22 交互、配对码与 Web 静态托管、ConPTY 终端及跨重启 SQLite 持久化。
  - **Experiment Tooling & Exhibition Isolation**：`pnpm test:experiments`（冻结 M5-A 实验工具链 44 项）与 `pnpm exhibition:verify`（工程/展览双构建隔离校验）。
  - `pnpm check` 依次执行 `design:check`、格式、lint、desktop/web/server/provider-pi 类型检查、Contract / Prototype / Server Live Smoke / Real E2E 与最终 `package:smoke`。旧版 IPC 打包验收与重构前视觉基线已随架构迁移退役，详见 [TEST_INFRA.md](TEST_INFRA.md)。
- **工作流规范**：
  - 采用 TheMasterplan 单一交付责任人机制，子代理可协助编码与调研，但主交付责任人统管最终 Diff 审阅、VCS 提交与人类交接；
  - 已有 `.jj` 的工作副本优先使用 `jj`；当前 Git-only 副本使用 Git，保留继承的未跟踪候选，不切分支覆盖或整包提交；
  - 任何合并与破坏性清理未经人类明确许可不得执行。

## 权威顺序 (Authority Order)

1. 系统安全、隐私、本地数据保护要求（数据不出本机、零意外删除）
2. 受保护分支与发布限制
3. 当前用户明确指令与已接受的 Issue 决定（授权范围内，不越过上述边界）
4. 根部 `AGENTS.md` 与 `themasterplan/THEMASTERPLAN.md` 架构总纲
5. 项目架构、设计规范（`docs/design/`）与测试清单（`tests/`）
6. README 与辅助说明文档

## Context Router 与开工检查

- 日常开发、规范与计划修改：先读 [交付工作流](docs/agents/delivery.md)，首次写入前记录任务来源、工作区/基线、范围和验证入口。缺项先核实，不覆盖已有 worktree 或在途 PR。
- 设计基线：当前设计基线为 [docs/design/pioneer-v22/README.md](docs/design/pioneer-v22/README.md)（2026-12-15 正式采纳 12-08 定稿展览 Demo，丁香灰紫印章 `#B4A6BF`），视觉与组件规范见 [V22 DESIGN-SYSTEM](docs/design/pioneer-v22/DESIGN-SYSTEM.md)，交互规格见 [V22 PRODUCT-SPEC](docs/design/pioneer-v22/PRODUCT-SPEC.md)，屏幕清单与权威截图见 [V22 SCREEN-MAP](docs/design/pioneer-v22/SCREEN-MAP.md) 与 `docs/design/pioneer-v22/screenshots/`，迁移对照见 [V22 IMPLEMENTATION-MATRIX](docs/design/pioneer-v22/IMPLEMENTATION-MATRIX.md)，参考 token 为 [V22 design-tokens.json](docs/design/pioneer-v22/design-tokens.json)；`docs/design/pioneer-v22/reference/v22-review-orchestration.png` 仅作局部单组件概念参考。v5 功能规格与视觉规范只作历史参考，不再决定新界面。设计基线与截图不构成运行证据；实现状态以 `apps/desktop`、[TEST_INFRA](TEST_INFRA.md) 与 [ROADMAP](themasterplan/ROADMAP.md) 为准。
- Issue 认领、依赖和进度：[Issue tracker](docs/agents/issue-tracker.md)；标签含义见 [triage](docs/agents/triage-labels.md)。原生依赖解除后仍要核对上游实际产物，closed 不等于已合并/可消费。
- 产品范围与里程碑：[PLAN.md](PLAN.md)、[ROADMAP](themasterplan/ROADMAP.md)、[ADR](docs/adr/)；具体实现只读所需规格与共享契约。
- 验证与 PR：[TEST_INFRA](TEST_INFRA.md)、[PR 模板](.github/pull_request_template.md)。push 前完整门禁与最终 Diff 审阅；独立技术审阅绑定候选，Agent 审阅不代替人类批准。
- 单一交付责任人按交付单元计算，不把整个仓库强制串行。独立任务可并行，涉及同一接口先明确写入者。日常已授权的安全工作不逐步确认；合并/发布/破坏性操作仍需明确授权。

## 测试真相与里程碑边界

- [`TEST_INFRA.md`](TEST_INFRA.md) 是 Contract Tests、Prototype Tests、Server Live Smoke、Real E2E、Experiment Tooling 与 Exhibition Isolation 的验证分类和命令边界。
- `pnpm test:contract`、`pnpm test:prototype`、`pnpm smoke:server`、`pnpm test:e2e`、`pnpm test:experiments` 与 `pnpm exhibition:verify` 都是可执行的真实命令，证据层级不可混用。
- 文档格式与词汇边界由 `pnpm verify:repository` 机械校验（严禁绝对路径链接，210 声明必须限定为 Prototype Tests）。修改文档后应优先运行此项验证。
- 原生目录选择器不在确定性 E2E fixture seam 内；没有穿越 Electron main → preload → renderer 的真实流程，不能宣称 Real E2E。
- 原生目录选择器不属于确定性 E2E seam；M2 的人工验收证据已完成并保存在 `docs/testing/m2-native-picker-smoke.md`，后续 fixture seam 仍不得冒充该类人工证据。
- 里程碑状态只以 [`themasterplan/ROADMAP.md`](themasterplan/ROADMAP.md) 为准。
- `demos/` 与 `tests/prototype/` 是冻结的 M1 参考实现与测试证据，其内嵌文案沿用当时的题目口径（「基于模块化架构的桌面任务助理 Agent 交互系统」），**不代表当前课题定位**。当前题目与定位以 [`选题收敛说明.md`](选题收敛说明.md) 为准，开题汇报以 Figma `Pioneer-PPT` 为权威源。

## 常用工作流命令 (Git + TheMasterplan)

当前工作副本为 Git-only，使用标准 Git 配合 TheMasterplan 门禁流程。若工作副本具备 `.jj`，请参阅 [Jujutsu 工作流](docs/workflow/jujutsu.md)。

当前排期与目标维护在 [PLAN.md](PLAN.md)，可执行工单见 GitHub Issues（书写与分组规范见 [docs/agents/issue-tracker.md](docs/agents/issue-tracker.md)）；正式里程碑状态由 [ROADMAP](themasterplan/ROADMAP.md) 维护，历史验证不自动认证当前改动。

```powershell
# 1. 检查当前工作副本状态与变更
git status --short

# 2. 核对具体差异
git diff

# 3. 运行本地仓库规范化与门禁（提交前通过 .githooks 自动拦截轻量错误）
pnpm verify:repository
pnpm check
```

## 终端环境与命令规范 (PowerShell & Tool Economy)

- **原生 PowerShell 执行**：Windows 宿主下底层 Shell 为原生 PowerShell，直接运行 cmdlet，**严禁在外层包裹 `powershell -Command "..."` 或 `cmd /c "..."`**，避免引号转义损坏和变量提前展开。
- **多文件批量探测**：探测多文件存在性时，优先使用数组管道表达：
  ```powershell
  'file1', 'file2' | ForEach-Object { "$_ : $(Test-Path $_)" }
  ```
- **目录探索预算控制**：在根目录下探索时使用非递归 `Get-ChildItem`，**严禁对根目录直接执行 `Get-ChildItem -Path . -Depth 1`**（会导致 `tmp/`、`tests/` 等深层子目录的百余个文件展开，造成输出截断与上下文爆炸）。
- **临时产物与日志隔离**：一次性维护/探针脚本放于 `tmp/` 或 `.scratch/`，临时日志输出至 `logs/` 或 `tmp/`，严禁在项目根目录下平铺临时产物；根目录已配置 `.gitignore` 拦截 `logs/`、`.scratch/`、`kdocs_*`、`meeting_*` 与 `pioneer-cinematic-*`。

## Agent skills

### Issue tracker

GitHub issues tracked via the `gh` CLI. See `docs/agents/issue-tracker.md`.

### Triage labels

Minimal status (`ready-for-agent`, `ready-for-human`, `blocked`, `superseded`) and domain labels (`art`, `ui`, `demo`, `exhibition`, `engineering`, `experiment`, `docs`). See `docs/agents/triage-labels.md`.

### Domain docs

Single-context domain docs (`GLOSSARY.md` + `docs/adr/`). See `docs/agents/domain.md`.
