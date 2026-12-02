# Pioneer 架构

## 权威与当前边界

[`themasterplan/ROADMAP.md`](themasterplan/ROADMAP.md) 是里程碑状态的唯一权威。M1.5 与 M2 已完成，M3 仍为 **IN PROGRESS**。

本节按 2026-11-29 的 `origin/main` `9849378` 核对；本地工作副本 HEAD 为 `b8fc61d`，落后 15 个提交，合并前不要把本地状态当作最新。当前已有阶段交付：

- P2：真实、可停止的只读 Harness（PR #16，2026-10-26）。
- P3：按需运行面板与结果审阅（#17、#21）；面板读取真实运行数据。
- P4：单文件 `edit_file` 与一次运行内连续修改（#19、#20）、真实 Diff、会话分支（#25）。
- 会话状态 v8、关闭保存屏障、真实 Electron 安全边界与 fixture 不变性校验。

#17/#18/#19/#20/#21/#25/#41/#42/#91 等已关闭；当前前沿为 #23→#24，#26/#27 可并行，#30 需要真实采集授权，#33 长期设计入口仍 Open，#37 已关闭。最近一次完整门禁记录见 [`TEST_INFRA.md`](TEST_INFRA.md) 与 CI；本文件不固定测试数字。

当前产品实现是 [`apps/desktop`](apps/desktop/) 的 Electron + React + TypeScript 应用。M2 提供已完成的只读桌面基础，M3 在真实运行、写入与会话能力上扩展，但不削弱 M2 的文件系统与 IPC 边界。命令执行仍关闭，需 #23 的真实命令许可。

## 已批准的 M2 目标：只读工作区切片

M2 只覆盖以下目标边界：

- 可序列化的项目目录类型、IPC 通道常量、校验 schema 与稳定错误码；
- 一个拥有设置、校验输入与 IPC sender、只读扫描即时子目录的 Electron 主进程；
- 窄 preload 门面 `window.pioneer`，只暴露 `selectRoot()`、`getCatalog()` 与 `rescan()`；
- 一个由 renderer 拥有的 reducer，保持 Project Library 与 Settings 固定，按唯一项目身份打开项目概览标签，遇到已存在标签时聚焦而不是重复打开；
- Jellyfin 风格 Library 海报墙、唯一项目概览标签与最小 Settings；
- Contract Tests 与启动真实 Electron 进程链的 Real E2E。

扫描器不得递归、执行工作区代码、修改选中的根目录或暴露任意文件系统访问。工作区重组、变更、组织抽屉与可逆快照属于 M3 或更晚，不在 M2 内。

## 已实现的边界

- `apps/desktop/src/main` 拥有 Electron 生命周期、sender 校验的固定 IPC、`userData` 下隔离的设置与原子会话存储、接受写入的关闭屏障、即时子目录只读扫描，以及 Harness 运行宿主。E2E 运行 seam 需要隔离的 fixture/profile。
- `apps/desktop/src/preload` 通过 `contextBridge` 暴露带类型的 `window.pioneer`：目录、会话、运行与写入都是固定门面，永远不暴露通用 IPC 或文件系统访问。
- `apps/desktop/src/renderer` 拥有 Library、固定 Settings、可键盘操作的会话标签、Conversation 与 Dock 运行面板；会话身份独立于项目身份。当前 Dock 有五个面板：上下文、能力、运行日志、改动与产物（产物为空态）。
- `apps/desktop/src/shared` 包含可序列化契约、固定 IPC 通道名、schema 与稳定警告码，跨进程共用。
- `tests/contract` 覆盖确定性的领域与进程边界行为。`tests/e2e` 启动真实 Electron 链，对 `tests/fixtures/workspaces/library` 运行并校验 fixture 树未被改动。

M2 门面仍保留：

```ts
interface PioneerDesktopApi extends SessionDesktopApi {
  selectRoot(): Promise<CatalogResult | null>;
  getCatalog(): Promise<CatalogResult>;
  rescan(): Promise<CatalogResult>;
}
```

当前 preload 另加固定的 session/run/write 门面；M2 时代的 session 方法 `loadSessionState`、`saveSessionState`、`getSessionActivity`、`finishClose` 与 `onCloseRequested` 仍保留。任何门面都不得暴露 `ipcRenderer`、Node 全局、任意通道或通用文件系统方法。renderer 从不直接读取本地文件。关闭活动会话标签会回到最近活动的有效标签，或回到 Library；保存的会话记录仍可重新打开。

## 设计参考

当前设计目标是 [Pioneer v5 设计基线](docs/design/pioneer-v5/README.md)：功能行为见 [PIONEER-V5-PRODUCT-SPEC.md](docs/design/PIONEER-V5-PRODUCT-SPEC.md)，视觉与组件见 [DESIGN-SYSTEM.md](docs/design/DESIGN-SYSTEM.md)，屏幕清单见 [SCREEN-MAP.md](docs/design/pioneer-v5/SCREEN-MAP.md)。设计稿是目标，不是实现证明；模拟执行器、Git、终端、验收/交付、桌面与托盘都不能写成已实现。

当前 renderer 仍是 Library + Session Tabs + 单个 Dock 的五个运行面板，与 v5 的工作区首页「此刻」、8 模块、标签组、命名布局、命令面板、收件箱、验收交付、终端、桌宠与托盘存在差距；逐项状态与实施票见[实现矩阵](docs/design/pioneer-v5/IMPLEMENTATION-MATRIX.md)。生产 token 已迁移 v5 基础色板、离线 Noto 字体与圆角尺度；12 主题资产池、6 个 SVG 哈希与组件 adoption 仍待后续。

F9 回填页 `925:3`、冻结 Make F9 与 Hazel v3.2 是历史设计证据，不再是当前入口。更早的 DEMO Lab（`132:2`）与 D03/D04 契约描述当时的 M3 实现，也不是当前 UI 目标。`WindowChrome` 未接线，应用当前使用原生窗口外观；托盘未实现，需 #27 的 Windows 交付决定。冻结 HTML demos 与电影素材独立于桌面运行时。当前 renderer 使用 `SessionWorkbench`，会话标签、Dock 与保存布局已经接通；不包含意图摘要或意图核对。`ProjectWorkspace` 是未挂载的历史参考。

## 正式的桌面契约

目标目录必须在 Electron 边界上可序列化。`ProjectSummary` 有归一化路径派生的 `id`、显示元数据、Git 存在性、修改时间与确定性的封面 seed。`CatalogResult` 包含选中的根、项目列表、结构化警告与扫描时间。主进程把设置与校验后的会话记录保存在 Electron `userData` 下，而不是工作区文件。

preload 门面刻意保持狭窄。它只增加固定的会话、运行与写入操作，不增加通用文件系统方法。renderer 不直接读取本地文件。关闭活动会话标签时，保存的会话记录仍然存在，可再次打开。

## 验证分类与完成边界

- **Contract Tests**：共享 schema、归一化路径、扫描器、IPC、设置、安全、运行时配置与标签 reducer 的确定性 TypeScript 单元。命令：`pnpm test:contract`。
- **Prototype Tests**：冻结的 M1 模拟器加静态/对抗探针，现可执行 `pnpm test:prototype`；历史 210 项结果是 Prototype Tests 证据，永远不是 Electron 证明。
- **Real E2E**：Playwright 启动 Electron，跨越 main → preload → renderer，对文件系统 fixture 运行并校验 fixture 不变性。命令：`pnpm test:e2e`。
- **Visual Regression**：在独立 Windows job 用真实 Electron 截图与 1440/900/640 基线比较，不在 `pnpm check` 内，也不替代行为、授权、停止或隔离验证。
- **Packaged Acceptance**：打包桌面应用，通过双重开关 `PIONEER_ACCEPTANCE=1` 驱动成品 `@pioneer-desktop.exe` 完成一次只读运行。命令：`pnpm acceptance:packaged`；因为要重新打包，保持独立于 `pnpm check`。
- **Experiment Tooling Tests**：M5-A 记录/分析/冻结工具链的确定性 Node 测试；只验证工具，不是模型行为或实验证据。命令：`pnpm test:experiments`。
- `pnpm check` 是主门禁，按固定顺序运行 design check、格式、lint、类型检查、三层 check-time 证据与最终 package smoke。

原生目录选择器不在确定性 E2E fixture seam 内；renderer mock 不能建立 Real E2E 结论。v5 交互原型与 Make 截图不属于任何测试证据层。

## M1 历史原型清单与契约

单文件 demos 是冻结的 M1 参考实现。允许改动策略与视觉交接边界见 [`demos/README.md`](demos/README.md)。它们不是产品运行时，不得被未来的 Electron 应用导入。

前功能矩阵与模拟器接口形状是 **历史 M1 原型契约**，不是正式 M2 API，明确包括 `EventBus`、`approveIntent`、`rewindToNode`、`applyReorganization`、`rollback`、模拟标签方法、场景切换器、组织抽屉与快照流。它们只记录原型行为，不建立当前的文件系统、IPC、Electron 或产品契约。

M1 模拟器的四层覆盖是历史 **Prototype Tests** 分层，保留为原型证据，不是正式实现边界。

- `demos/00-pioneer-workbench.html` — 整合工作台参考；
- `demos/01-bookshelf-workspace.html` — Jellyfin 风格工作区参考；
- `demos/02-session-intent-card.html` — 模块化执行会话参考；
- `demos/03-wrapup-and-gallery.html` — 收尾与产物库参考；
- `demos/04-ppt-presentation-demo.html` — 答辩演示参考。

新的产品领域行为属于 `apps/desktop` 的 Electron + React + TypeScript 应用。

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

## M3 及之后的排除项

工作区级重组、可逆快照、自动回滚与跨重启文件恢复、shell 命令执行与真实终端、通用文件系统 IPC、外部/运行时事件传输（WebSocket/SSE）、分支之外的会话树、插件运行时与自由停靠工作区仍属于后续 M3/M4 工作，需要单独设计、授权与验证。模型访问、三项只读工具与单文件 `edit_file` 已实现，并保持在 run contract、单次 Grant 与运行级写入授权边界内；命令执行不在其中。

## 仓库结构

```text
Pioneer/
├── apps/desktop/          # Electron main, preload, renderer, and shared contracts
├── PROJECT.md
├── TEST_INFRA.md
├── TEST_READY.md
├── demos/                 # frozen M1 reference assets
├── tests/prototype/       # frozen M1 Prototype Tests and probes
├── tests/contract/        # deterministic TypeScript contract suites
├── tests/e2e/             # Playwright Real E2E and fixture-integrity checks
├── tests/fixtures/        # committed read-only Real E2E workspaces
└── tests/repository/      # repository-policy gate
```
