# Pioneer 架构

## 权威与当前边界

开发排期与当前目标见 [`PLAN.md`](PLAN.md)，里程碑状态见 [`themasterplan/ROADMAP.md`](themasterplan/ROADMAP.md)。M1、M1.5、M2、M3（2026-12 毕业设计展）与 **M4（撤展转实装）** 已完成，当前处于 **M5（工程打磨、真实对比实验与论文）**。2026-12-29 起，Option 2 T3 Code MIT 核心底座重构（Unit R1–R4）已在 `codex/arch-t3code-core-replatform` 分支落地（核对 `fb3015f`，测试环境修复 `3ed118d`），待 PR 合入 `main`。

当前产品由 Electron 瘦壳 [`apps/desktop`](apps/desktop/)（V22 renderer + 安全 preload 桥 `window.pioneerDesktop` + `ServerSupervisor`）、独立控制面服务端 `apps/server`（`@pioneer/server`）与同源 Web 客户端 `apps/web`（复用同一套 V22 `<App />`）组成；桌面与 Web 均通过鉴权 HTTP/WS RPC 连接服务端。桌面自身在编译期仍拆分为两种构建形态（详见 [ADR-0001](docs/adr/0001-exhibition-offline-demo-mode.md)）：

- **Engineering Build（工程构建）**：由 `apps/desktop` 渲染层经 `window.pioneerDesktop.getServerConnection()` 获取服务端连接后直连 `@pioneer/server`，不含展览演示剧本。权限档位默认 `full-access`，可切 `auto`（在线 Pi `mcpExtension` 执行 ADR-0005 Auto-Review）/ `auto-accept-edits` / `approval-required`；支持多文件写入与真实本机 PTY 底部终端。对话与线程存服务端 SQLite（`statev2.sqlite`），dock 布局、草稿与打开标签存 renderer `localStorage`。M5 已落地冷启动首帧防浅色闪屏、Neutral Obsidian Palette C 与高对比度/200% DPI CSS 加固，仍开放已审阅视觉回归基线（#167，旧 `pnpm test:visual` 门禁已退役，需在 V22 + `@pioneer/server` 链路上重立基线）、Windows 真机 200% DPI / 高对比度 / 真实中文输入法 / 深色模式人工验收（#172）、真实 Provider 实验（#132，`NOT_RUN`）与论文封版（#133）。
- **Exhibition Build（展览演示构建，已归档并采纳为视觉基线）**：2026-12-08 定稿并用于 12-09–12 离线盲评展台的完整可交互 Demo；展览结束后其视觉体系与组件结构正式采纳为 Pioneer V22 设计基线，源码保留于 `apps/desktop/src/renderer/exhibition/` 并由 `pnpm exhibition:verify` 保证与工程包隔离。

最近一次完整门禁记录见 [`TEST_INFRA.md`](TEST_INFRA.md) 与 CI；本文件不固定测试数字或快照 SHA。

## 已批准的 M2 目标：只读工作区切片（历史契约）

以下 M2 切片仅为 2026-10 历史里程碑契约；其 IPC 门面与目录扫描器已在 2026-12-29 replatform 中移除，现行边界见下节。M2 当时只覆盖以下目标边界：

- 可序列化的项目目录类型、IPC 通道常量、校验 schema 与稳定错误码；
- 一个拥有设置、校验输入与 IPC sender、只读扫描即时子目录的 Electron 主进程；
- 窄 preload 门面 `window.pioneer`，只暴露 `selectRoot()`、`getCatalog()` 与 `rescan()`；
- 一个由 renderer 拥有的 reducer，保持 Project Library 与 Settings 固定，按唯一项目身份打开项目概览标签，遇到已存在标签时聚焦而不是重复打开；
- Jellyfin 风格 Library 海报墙、唯一项目概览标签与最小 Settings；
- Contract Tests 与启动真实 Electron 进程链的 Real E2E。

扫描器不得递归、执行工作区代码、修改选中的根目录或暴露任意文件系统访问。工作区重组、变更、组织抽屉与可逆快照属于 M3 或更晚，不在 M2 内。

## 已实现的边界

- `apps/desktop/src/main` 负责 Electron 单实例与窗口生命周期、`ServerSupervisor` 子进程启动/停止（`--bootstrap-fd 0`）、5 个固定 `sender` 校验 shell IPC（`getServerConnection`、`selectDirectory`、`revealPath`、`setThemePreference`、`getAppInfo`）及 `window` 窗口控制 IPC。会话/事件账本/Checkpoint/Harness 子进程均在独立 `@pioneer/server` 中运行；E2E 运行 seam 通过环境变量隔离 `userData` 与种子 fixture 目录。
- `apps/desktop/src/preload` 通过 `contextBridge` 暴露带类型的 `window.pioneerDesktop`（`PioneerDesktopBridge`）：`getServerConnection()`、`selectDirectory(): Promise<string | null>`、`revealPath(path)`、`setThemePreference(theme)`、`getAppInfo()` 和 `window`（`getWindowState` / 关闭、最小化、最大化、全屏、退出等）。对话发送、权限响应、文件读取与运行模式切换由 renderer 的 `PioneerServerClient` 通过带 Bearer Token 的 HTTP/WS RPC 发往 `@pioneer/server`，不经 Electron 通用文件 IPC。桥不暴露 `ipcRenderer`、Node 全局、任意通道或通用文件系统方法。关闭会话标签只把会话移出打开列表并记入 `closedSessionIds`，服务端线程仍保留可重新打开。
- `apps/desktop/src/renderer` 拥有 V22 工程外壳（284px 左侧栏、书封首页、线程工作台、命令面板/收件箱/Toast）与底部真实 PTY 终端抽屉（`Ctrl+J` 或 `/终端`）；Settings 仍是工作区内的页面（不是模态弹窗）。右侧检查器为 5 个面板：`改动 Diff`（服务端检查点/轮次 Diff）、`预览`（工作区文件列表与文件预览）、`上下文`（模型、上下文占用、Git 状态、Token 用量）、`运行日志`（工具活动记录）、`能力与授权`（驱动/技能/当前权限模式清单）。验收交付面板、V22 白名单受限终端交互、独立多窗口或 M5-A 对比预览 UI 未实现。会话身份独立于项目身份。
- `apps/desktop/src/shared` 保留 `desktop-bridge.ts`（5 个 shell IPC 通道与桥接口）、`settings.ts`、`workspace.ts`（UI 侧类型）与 `docking.ts`；服务端 WS RPC 契约来自 `@t3tools/contracts`。
- `tests/contract` 覆盖桌面壳 IPC、安全边界、V22 工作台/覆盖层/triage 状态、dock、`@t3tools/provider-pi/pioneer` 3 槽微内核库与 `m5a/v1` 导出兼容、在线 `mcpExtension` Auto-Review 接缝与 `GuardedJjVcsDriver`。`tests/e2e` 启动真实 Electron + `@pioneer/server` 链，验证首帧主题、V22 工作台/覆盖层、窗口生命周期、配对码、Web 静态托管、工作区文件预览、Runtime Mode、真实 ConPTY 终端与跨重启 SQLite 持久化，并校验 `tests/fixtures/workspaces/library` fixture 目录哈希不变。

M2 时代门面（`window.pioneer` 及 `selectRoot`/`getCatalog`/`rescan`/`loadSessionState`/`saveSessionState`/`finishClose` 等方法）已退役删除，仅作历史追溯，不再属于当前接口。

## 设计参考

当前设计目标是 [Pioneer V22 设计基线](docs/design/pioneer-v22/README.md)（2026-12-15 正式采纳 2026-12-08 定稿展览 Demo，丁香灰紫印章 `#B4A6BF`）：视觉与组件规范见 [V22 DESIGN-SYSTEM](docs/design/pioneer-v22/DESIGN-SYSTEM.md)，交互与功能规格见 [V22 PRODUCT-SPEC](docs/design/pioneer-v22/PRODUCT-SPEC.md)，屏幕清单与 1440×900 权威截图见 [V22 SCREEN-MAP](docs/design/pioneer-v22/SCREEN-MAP.md) 与 `docs/design/pioneer-v22/screenshots/`，迁移对照见 [V22 IMPLEMENTATION-MATRIX](docs/design/pioneer-v22/IMPLEMENTATION-MATRIX.md)，参考 token 见 [V22 design-tokens.json](docs/design/pioneer-v22/design-tokens.json)。`docs/design/pioneer-v22/reference/v22-review-orchestration.png` 仅作未合入的局部「评审编排 / 子代理调度」单组件概念参考。V22 是唯一设计入口，直接取代 v5。设计基线是目标，不是工程实现证明：展览 Demo 的模拟执行器、模拟 Diff 与模拟终端不得当作工程证据；验收交付状态机、托盘常驻与工程独立多窗口仍未实现。服务端真实 Git 状态/检查点 Diff 与本机 PTY 终端已在工程构建实现在线链路，但其 UI 细节与 V22 设计仍有差异（见迁移矩阵）。

当前工程构建 renderer 已按 [V22 迁移矩阵](docs/design/pioneer-v22/IMPLEMENTATION-MATRIX.md) 完成 M4 外壳迁移，并在 2026-12-29 replatform 后接入 `@pioneer/server`：左侧 284px 分拣侧栏、书封首页、760px 对话流、就地权限卡、右侧 5 面板检查器、底部真实 PTY 终端抽屉与命令面板 / 收件箱 / Toast 覆盖层；V22 视觉与交互参照实现仍位于展览构建 `apps/desktop/src/renderer/exhibition/`。**已实现与仍开放项**：Settings 是工作区页面而非模态弹窗；焦点环为 2px outline 而非 V22 双层焦点环；`isInspectorSheetMode` 已定义但未接入 `DockSurface`；V22 排队条/排队列表 UI 未实现（运行中提交的消息由服务端排在活跃 Run 之后）、V22 权限卡 `S` 按钮未开放（部分驱动后端支持 `acceptForSession`）、验收交付、V22 白名单受限终端交互（真实本机 PTY 终端抽屉已实现，直连服务端 PTY，无命令白名单）、独立多窗口、托盘与 M5-A 对比预览 UI 均未实现；M5-A 采集导出入口为离线 CLI 脚本 `pnpm experiment:export`（`tools/experiments/export-capture.mjs`，读外部 NDJSON 文件）或 `@t3tools/provider-pi/pioneer` 库函数，主进程导出入口已移除。生产 token 已通过 #146 迁入 **72 个 V22 DTCG token**（含 `rail #F1F0EB`、丁香灰紫 `seal #B4A6BF`、书封四色与暗色终端色板）。深色模式已由 PR #174 采纳中性曜石黑 Neutral Obsidian Palette C 并落地冷启动首帧防浅色闪屏（主进程原生 `backgroundColor` + preload `--pioneer-initial-theme=` + 零特异性 first-paint CSS），PR #179 落地 `forced-colors.css` 高对比度层与 200% DPI CSS 修正；已审阅视觉回归基线（#167，旧 `test:visual` 退役后需在 V22 + `@pioneer/server` 重立）与 Windows 真机 200% DPI / 高对比度 / 真实中文输入法 / 深色模式人工验收（#172，空白模板见 [issue172-windows-manual-qa.md](docs/testing/issue172-windows-manual-qa.md)）仍未完成。PR #175（#168）已清理旧徽标、冗余工具行与重复首页入口；PR #181（#171）已落地运行时中文诊断、零泄漏脱敏与受控 M5-A 导出演练/回归测试（其旧主进程诊断链路随后随 replatform 退役）。组件映射 JSON 仍保留历史 S0 轻量索引状态。

v5（[历史基线](docs/design/pioneer-v5/README.md)）、F9 回填页 `925:3`、冻结 Make F9 与 Hazel v3.2 是历史设计证据，不再是当前入口。更早的 DEMO Lab（`132:2`）与 D03/D04 契约描述当时的 M3 实现，也不是当前 UI 目标。`WindowChrome` 未作为组件挂载，应用当前使用原生窗口外观；托盘未实现（`trayAvailable: () => false`），需 #27 的 Windows 交付决定。冻结 HTML demos 与电影素材独立于桌面运行时。当前工程构建 renderer 使用 `SessionWorkbench` 与 `SessionTabStrip`，会话入口、检查器 Dock 与保存布局已经接通；不包含意图摘要或意图核对。旧 `ProjectWorkspace` 组件已随架构清理删除。

## 正式的桌面契约

目标目录必须在 Electron 边界上可序列化。`ProjectSummary` 是 renderer 本地映射的工作区摘要，含归一化路径派生的 `id`、显示元数据、Git 存在性、修改时间与确定性的封面 seed。项目与线程由 `@pioneer/server` 通过 WS RPC 投影返回并持久化于服务端 SQLite（`statev2.sqlite`），不写进工作区文件。主题偏好写入 `userData/pioneer-theme.json`；dock 布局、草稿与打开标签存 renderer `localStorage`。

preload 门面刻意保持狭窄，只暴露 5 个固定 shell 操作与 `window` 窗口控制，不增加通用文件系统方法。业务操作由 renderer 的 `PioneerServerClient` 走鉴权 HTTP/WS RPC 到 `@pioneer/server`。关闭活动会话标签时，服务端会话记录仍然存在，可再次打开。

## 验证分类与完成边界

- **Contract Tests**：桌面壳 IPC、窗口生命周期与安全边界、V22 工作台/覆盖层/权限卡/triage 状态、dock、`@t3tools/provider-pi/pioneer` 3 槽微内核库与 `m5a/v1` 导出兼容、在线 `mcpInjection`/`mcpExtension` ADR-0005 Auto-Review 接缝及 `GuardedJjVcsDriver` 护栏的确定性测试。命令：`pnpm test:contract`。
- **Prototype Tests**：冻结的 M1 模拟器加静态/对抗探针，现可执行 `pnpm test:prototype`；Prototype Tests 210/210 是历史原型证据，永远不是 Electron 证明。
- **Server Live Smoke**：启动真实 `@pioneer/server` 进程，验证 401 鉴权、RFC 8693 Bearer 换票、WS RPC 快照、SQLite 持久化、Git 探测与 PTY 终端。命令：`pnpm smoke:server`。
- **Real E2E**：构建 `@pioneer/web` 与 `@pioneer/desktop` 后由 Playwright 启动真实 Electron，跨越 main → preload → renderer 对接实时 `@pioneer/server`，对文件系统 fixture 运行并校验 fixture 不变性。命令：`pnpm test:e2e`。
- **Experiment Tooling Tests**：M5-A 导出/记录/分析/冻结工具链的确定性 Node 测试；只验证工具，不是模型行为或实验证据。命令：`pnpm test:experiments`。
- **Exhibition Build Isolation**：校验展览标记与工程标记互不泄漏。命令：`pnpm exhibition:verify`。
- **Package Smoke**：构建桌面安装包并验证打包产物。命令：`pnpm package:smoke`（已包含在 `pnpm check` 内）。
- **已退役门禁**：旧 Packaged Acceptance（`prepare-acceptance-run.mjs` / `pnpm acceptance:packaged`）在旧桌面 IPC/run-journal 层被 `@pioneer/server` 取代时退役；重构前像素对比 Visual Regression（`design-visual.e2e.spec.ts` / `pnpm test:visual`）随旧 IPC harness 退役，当前无自动像素 diff 检查，PR #175 的 4 份浅色 PNG 仅归档于 `tests/e2e/visual-baselines/`。
- `pnpm check` 是主门禁，依次执行 `design:check` → `format:check` → `lint` → `typecheck`（desktop+web）→ `typecheck:server` → `typecheck:provider-pi` → Contract Tests → Prototype Tests → Server Live Smoke → Real E2E → `package:smoke`。

原生目录选择器不在确定性 E2E fixture seam 内；renderer mock 不能建立 Real E2E 结论。V22 与历史 v5 交互原型及 Make 截图不属于任何测试证据层。

## M1 历史原型清单与契约

单文件 demos 是冻结的 M1 参考实现。允许改动策略与视觉交接边界见 [`demos/README.md`](demos/README.md)。它们不是产品运行时，不得被未来的 Electron 应用导入。

前功能矩阵与模拟器接口形状是 **历史 M1 原型契约**，不是正式 M2 API，明确包括 `EventBus`、`approveIntent`、`rewindToNode`、`applyReorganization`、`rollback`、模拟标签方法、场景切换器、组织抽屉与快照流。它们只记录原型行为，不建立当前的文件系统、IPC、Electron 或产品契约。

M1 模拟器的四层覆盖是历史 **Prototype Tests** 分层，保留为原型证据，不是正式实现边界。

- `demos/00-pioneer-workbench.html` — 整合工作台参考；
- `demos/01-bookshelf-workspace.html` — Jellyfin 风格工作区参考；
- `demos/02-session-intent-card.html` — 模块化执行会话参考；
- `demos/03-wrapup-and-gallery.html` — 收尾与产物库参考；
- `demos/04-ppt-presentation-demo.html` — 答辩演示参考。

新的交互表现属于 V22 renderer（桌面与 `apps/web` 复用），控制面/驱动/持久化领域行为属于 `apps/server`（`@pioneer/server`）。

## 历史切片（不是当前实现契约）

以下内容记录早期 M3 切片，均已被后续实现或决策取代；保留用于追溯，不作为当前 API、UI 或权限证明。

### 输入 / 审阅 / 输出 / 自定（历史）

`输入 / 审阅 / 输出 / 自定` 描述的是历史纵向切片；当前 UI 使用会话内面板，不使用模式标签，也不要求意图摘要或意图核对。

- **输入** 同时拥有任务编写与执行前的 Intent Review；Intent Review 不是顶层 **审阅** 场景。
- **审阅** 预留给未来执行运行时之后的文件与 Diff 审阅。
- **输出** 预留给生成产物与 `打开 → 文件夹内打开 → 复制 → 复制路径`。
- **自定** 预留给用户组合的工作区模块。
- 历史切片终止于 TaskIntent 状态 `ready`；它不执行项目代码、不改工作区文件、不启动 Agent runtime、不新增通用文件系统 IPC，也不声称批准导致执行。
- TaskIntent 的 `draft → reviewing → ready` 契约已随 #41/PR #50 移除，不再是当前产品契约。

见 [`docs/design/M3-INTERACTION-CONTRACT.md`](docs/design/M3-INTERACTION-CONTRACT.md)（历史）。

### RuntimeSession bootstrap（历史）

该切片消费已批准的 `TaskIntent.status = ready`，创建本地可序列化的 `RuntimeSession` bootstrap 记录。

- bootstrap 消费已批准的 TaskIntent 快照，不重新解释原始指令或静默重生成计划；
- bootstrapped session 只是 `initialized`，不表示模型访问、工具执行、项目文件变更、事件流或运行中的 Agent 进程；
- 契约把执行能力记为关闭，后续运行时必须跨过新的显式授权边界；
- 不新增通用文件系统 IPC 或 preload 能力。

见 [`docs/design/M3-RUNTIME-SESSION-CONTRACT.md`](docs/design/M3-RUNTIME-SESSION-CONTRACT.md)（历史）。

### RuntimeLifecycle / event skeleton（历史）

该切片在已初始化的 Runtime Session 外建立本地 `RuntimeLifecycle`。

- lifecycle 从 `initialized` 开始，并有一条确定性的 `session.initialized` 事件；
- 显式用户动作可推进到 `start_requested`，并追加恰好一条 `runtime.start_requested` 事件；
- 事件序号连续，event id 由 session 身份加序号派生；
- 重复 start 请求被拒绝；
- 事件骨架不伪造时间戳、token 用量、工具输出或执行结果；
- 记录 `start_requested` 不启用模型、工具、文件写入、IPC 或 Runtime 进程。

见 [`docs/design/M3-RUNTIME-LIFECYCLE-CONTRACT.md`](docs/design/M3-RUNTIME-LIFECYCLE-CONTRACT.md)（历史）。

## M3 及之后的排除项（已按 replatform 更新）

已随 replatform 落地：真实命令执行与本机 PTY 终端、多文件写入（按 Runtime Mode 与权限卡控制）、WebSocket RPC 事件/快照传输、服务端 SQLite 跨重启会话持久化、服务端 Git 检查点与可选受护 `jj` 检查点（V22 未接一键回滚按钮）。仍未实现/排除：V22 白名单受限终端与一键验收交付状态机、托盘常驻、工程独立多窗口、多层递归自由分栏（`PNode`）、V22 一键 Git stage/commit/push 客户端面板，以及 Electron 主进程的通用文件系统 IPC（文件操作走服务端 RPC）。

## 仓库结构

```text
Pioneer/
├── apps/
│   ├── desktop/           # Electron 瘦壳（main/preload/renderer/shared，V22 UI 与展览构建）
│   ├── server/            # @pioneer/server 控制面（SQLite、多驱动、Checkpoint、PTY、WS RPC）
│   ├── web/               # 同源 V22 Web SPA（复用桌面 <App />，Webpack 5 构建）
│   └── mobile/            # 移动端占位目录（暂不开工）
├── packages/              # 裁剪的 T3 Code @t3tools/* 包及 @t3tools/provider-pi/pioneer 库
├── PROJECT.md
├── TEST_INFRA.md
├── TEST_READY.md
├── demos/                 # frozen M1 reference assets
├── tests/prototype/       # frozen M1 Prototype Tests and probes
├── tests/contract/        # deterministic TypeScript contract suites
├── tests/e2e/             # Playwright Real E2E against Electron + @pioneer/server
├── tests/fixtures/        # committed read-only Real E2E workspaces
└── tests/repository/      # repository-policy gate
```
