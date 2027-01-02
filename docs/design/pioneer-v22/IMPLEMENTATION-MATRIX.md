# Pioneer V22 · 工程构建迁移矩阵

> **状态：现行基线对照矩阵（2027-01-03 核对，合并主干 `main` `31e45e1`，含 PR #185–#191）**
> **设计基线：** [Pioneer V22](README.md)（`pioneer-v22-2026-12-15`，采纳 2026-12-08 定稿展览 Demo）
> **视觉与行为规格：** [DESIGN-SYSTEM.md](DESIGN-SYSTEM.md) · [PRODUCT-SPEC.md](PRODUCT-SPEC.md) · [SCREEN-MAP.md](SCREEN-MAP.md)
> **历史矩阵（已取代）：** [v5 IMPLEMENTATION-MATRIX.md](../pioneer-v5/IMPLEMENTATION-MATRIX.md)
>
> 本矩阵对照「V22 展览 Demo 真身（`apps/desktop/src/renderer/exhibition/`）」与「当前工程构建（`apps/desktop` 的 `src/renderer/` + `main/` + `shared/`、`apps/server` 与 `apps/web`）」。本表只回答设计项迁移状态与归属，不替代 `pnpm check`、Contract Tests、Server Live Smoke、Real E2E 与 `package:smoke` 证据。
>
> M4 已于 2026-12-15 完成（#129–#131、#141–#145、#152；PR #146–#151、#153–#155）；M5 工程打磨已合入 #156–#158、#160–#162、#164–#165、#168–#170（PR #159 / #163 / #166 / #173 / #175）与 #171（PR #181）；PR #174（实现 #167 的冷启动首帧防浅色闪屏与 Neutral Obsidian Palette C）、PR #176、PR #178、PR #179（`forced-colors` 层、200% DPI CSS 与 #172 空白人工模板）、PR #180 已合并。2026-12-29 本分支落地 R1–R4 重构：Electron 瘦壳（`ServerSupervisor` 托管独立 `@pioneer/server`）、`apps/web` 同源复用 V22 `<App />`、SQLite 事件溯源、Codex/Claude/Pi/ACP 驱动注册、默认 `full-access`、真实 PTY 底部终端、在线 Pi `mcpExtension` ADR-0005 Auto-Review 与 `GuardedJjVcsDriver`；注意 `@t3tools/provider-pi/pioneer` 三槽微内核与 `m5a` 导出器目前为契约测试库模块，未进入在线对话循环。仍开放：#167（在 V22 + `@pioneer/server` 上重立已审阅视觉基线，旧 `pnpm test:visual` 已退役）、#172（Windows 真机 200% DPI / 高对比度 / 真实中文输入法与深色模式人工验收）、#132（真实 Provider 实验仍 `NOT_RUN`）、#133（论文/封版）。[#145](https://github.com/OasisViridis/Pioneer/issues/145) 已将物理 200% DPI 与真实中文输入法人工点验明确交由 #172。

---

## 1. 四态定义

| 状态 | 判定标准 |
| --- | --- |
| `已实现（真实数据）` | 由真实 `@pioneer/server`（经鉴权 WS RPC / 桌面壳桥）或本地真实存储/UI 状态驱动；具体覆盖层级（Contract / Server Smoke / Real E2E）以行内说明与 [TEST_INFRA.md](../../../TEST_INFRA.md) 为准 |
| `部分实现（残余）` | 真实主流程已落地，但仍有明确的视觉、交互、边界差异或未接线项 |
| `未实现（不迁入或后续）` | 工程构建尚未接入，且未承诺在当前里程碑迁入或已明确排除 |
| `展览专属` | 仅用于 2026-12 展览现场演示的模拟控制与预设剧本，按 [ADR-0001](../../adr/0001-exhibition-offline-demo-mode.md) 严禁混入工程构建 |

---

## 2. 工程构建既有底座（不得削弱）

- **安全与进程边界**：窄 `window.pioneerDesktop` preload（仅 5 个固定 shell 通道 + `window` 窗口控制），`sandbox: true`、`contextIsolation: true`、关闭 `nodeIntegration`（`apps/desktop/src/main/window.ts` 的 `buildMainWindowWebPreferences`），`security.ts` 导航/权限限制、壳 IPC `sender` 校验与打包 CSP；renderer 业务数据经 Bearer 鉴权 HTTP/WS RPC 连接 `@pioneer/server`（`apps/desktop/src/preload/index.ts`）。
- **多驱动在线运行与事前审核**：`@pioneer/server` 注册 Codex / Claude Code / Pi / ACP Registry 驱动（`apps/server/src/provider/builtInDrivers.ts`）；Pi 在线循环为外部 Pi CLI RPC + `mcpExtension.ts` 前置 `tool_call` 审核（`mcpInjection.ts` 透传 `runtimeMode`），支持默认 `full-access` 及 `auto` / `auto-accept-edits` / `approval-required`。V22 权限卡支持 `Y`/`N`/`Esc`（UI 无 `S` 按钮；部分驱动后端支持 `acceptForSession`）。另有契约测试库 `PioneerPiMicrokernel`（含三槽与 m5a 只读工具）与纯函数 `autoReview.ts` 在 `@t3tools/provider-pi/pioneer` 提供，但未接入在线对话循环。工程前端不提供仅存 `localStorage` 的「只读工作区」开关，权限统一通过 `Runtime Mode` 控制。
- **持久化与跨重启恢复**：项目、线程、消息、运行事件与检查点记录持久化于服务端 SQLite（`statev2.sqlite`，跨重启线程保留有 Real E2E 覆盖）；打开标签、MRU、dock 布局、草稿与置顶存于 renderer `localStorage`（`pioneer.v22.ui-state.v1`），偏好存于 `pioneer.v22.preferences.v1`，主题另持久化至 `userData/pioneer-theme.json`。旧 v9 `session-state-store` 与运行墓碑 JSON 存储已删除，原关闭屏障现为 `closeBlockedReason: () => null`。
- **原生目录选择与项目添加**：`window.pioneerDesktop.selectDirectory()` 调原生目录对话框返回绝对路径（或 `null`），renderer 经 `PioneerServerClient` 调服务端 `project.create` 添加工作区（`pioneer-store.ts`、`client/pioneer-server-client.ts`）。旧 `selectRoot/getCatalog/rescan` 扫描接口已移除；`docs/testing/m2-native-picker-smoke.md` 仅为 M2 旧构建人工证据，不外推当前构建。
- **真实运行事件与改动审阅**：服务端事件溯源投影提供消息流与工具活动（`RunLogPanel`）、运行时权限请求（流内 `PermissionCard`）、VCS 分支/脏状态与按轮次检查点 Diff（`getFullThreadDiff` → `AgentChanges`）以及工作区文件预览（`WorkspaceFilesPanel`）。旧 `run-host` / `result-review` / `RunOutputs` 写后读回链路已移除。
- **深色主题层**：PR #166 落地 `dark-theme.css` 覆盖层、主题偏好持久化、旧设置迁移与原生窗口底色同步（#164/#165）；PR #174 采纳中性曜石黑 Neutral Obsidian Palette C 并落地冷启动首帧防浅色闪屏（原生 `backgroundColor` + preload `--pioneer-initial-theme=` + 零特异性 first-paint CSS）；PR #179 增加 `forced-colors.css` 高对比度层与 200% DPI CSS 修正。**已审阅视觉回归基线仍开放于 #167；物理真机人工验收仍开放于 #172。**
- **M5-A 采集导出**：离线 CLI `pnpm experiment:export`（`tools/experiments/export-capture.mjs`，读取传入的 journal/events NDJSON 文件）与 `@t3tools/provider-pi/pioneer` 库级 `buildM5aCaptureBundle` / `writeM5aCaptureBundle`（契约测试验证与冻结 `build-dataset` / `analyze` 兼容）。主进程导出入口已随 R2 移除，库导出器未接入 UI 或在线自动导出；**检查器里没有 M5-A 对比实验预览 UI**。

---

## 3. 逐模块迁移对照表（2026-12-29）

### 3.1 全局外壳、侧栏与导航

| V22 设计项 | 展览 Demo 参照 | 工程构建现状 | 状态 | 归属 / 备注 |
| --- | --- | --- | --- | --- |
| 左侧 284px 工作区与线程侧栏（`#F1F0EB`） | `exhibition/Sidebar.tsx` | 组件仍名为 `SessionTabStrip.tsx`，实际渲染 V22 284px 左侧栏（`session-tabs.css`），支持 `Ctrl+B` 收起与展开浮钮 | `已实现（真实数据）` | #142（PR #150） |
| 单窗口后退/前进历史栈（`Alt+←/→`）与 `Alt+0` 主页 | `exhibition/engine/reducer.ts`、`Sidebar.tsx` | `navigation-history.ts` 与 `App.tsx` 已接线，`Alt+0` / `Alt+←` / `Alt+→` 真实导航 | `已实现（真实数据）` | #141（PR #147） |
| 线程 Triage 三态分拣（进行中 / 已暂缓 / 已收尾）+ 一步撤回 | `exhibition/Sidebar.tsx`、`reducer.ts` | `triage.ts` 与 `session-workspace-reducer.ts` 已落地；triage 经服务端 `thread.snooze` / `thread.unsnooze` / settle 状态命令持久化，标签开关状态存本地 `localStorage`，撤回条真实可用 | `已实现（真实数据）` | #141（PR #147）；Contract / Real E2E 覆盖 |
| 侧栏线程搜索 + 混排/按工作区分组 | `exhibition/Sidebar.tsx` | `SessionTabStrip.tsx` 已实现搜索、混排/分组与已收尾分页 | `已实现（真实数据）` | #142 / #162 |
| 独立多窗口（`Shift+点击` / `Ctrl+Shift+N`，上限 8 窗） | `main/exhibition/windows.ts`、`window-protocol.ts` | 工程构建只有单主窗口；多窗口 IPC 仅在展览入口注册 | `未实现（不迁入或后续）` | 后续按需评估 |
| 左下角「展台工作区」控制与输出节奏 | `exhibition/Sidebar.tsx` | 工程构建严格隔离（`pnpm exhibition:verify` 守卫） | `展览专属` | 保持隔离 |

### 3.2 工作区首页（Home）

| V22 设计项 | 展览 Demo 参照 | 工程构建现状 | 状态 | 归属 / 备注 |
| --- | --- | --- | --- | --- |
| 抬头（丁香灰紫眉标点 + Serif 30px 问候 + 统一搜索） | `exhibition/Home.tsx` | `ProjectLibrary.tsx` 已迁入 V22 眉标、问候、统一搜索与真实目录/会话过滤 | `已实现（真实数据）` | #142（PR #150） |
| 「此刻待处理」单行优先条 | `exhibition/Home.tsx` | `ProjectLibrary.tsx` 接入真实待处理聚合（由 `buildPrioritizedInbox` 驱动） | `已实现（真实数据）` | #142 / #157 |
| 居中快速发起任务栏（工作区下拉 + 输入框 + Enter） | `exhibition/Home.tsx` | `v22-quick-launch` 已接入真实工作区目录并创建真实会话；PR #175（#168）移除重复首页输入并保留真实快速发起 | `已实现（真实数据）` | #142 / #162；#168（PR #175）已完成 |
| 书封质感海报墙（`3:4` 书封 + 线稿版画 + `-4deg` 丁香灰紫印章） | `exhibition/Home.tsx` (`Cover`, `Plate`) | `ProjectPoster.tsx` 已使用 `V22_COVER_TINT`、版画 `V22CoverPlate`、`v22-cover__seal` 与真实目录/置顶/不可用态；PR #175（#168）清理旧 v5 徽标与冗余工具行 | `已实现（真实数据）` | #142 / #150 / #158；#168（PR #175）已完成 |
| 3 枚预置场景胶囊（`PLAY_SCENARIO`） | `exhibition/Home.tsx`、`scenarios.ts` | 严禁进入工程构建 | `展览专属` | 保持隔离 |

### 3.3 线程顶栏、对话流与就地授权

| V22 设计项 | 展览 Demo 参照 | 工程构建现状 | 状态 | 归属 / 备注 |
| --- | --- | --- | --- | --- |
| 44px 线程顶栏（面包屑/内联重命名/分叉胶囊/环境/状态/工具） | `exhibition/Thread.tsx` | `SessionWorkbench.tsx` + `SessionTitle.tsx` 已迁入 V22 顶栏、分叉胶囊、环境与运行状态；顶栏另有真实「终端」按钮与本地工作区标签，分支名来自 `detail.vcsStatus?.branch` | `部分实现（残余）` | #143（PR #151）；部分顶栏信息按 V22 响应式断点简化 |
| 760px 对话流（6 种 Block、流式输出、文件芯片、回底胶囊） | `exhibition/Conversation.tsx` | `Conversation.tsx` 通过服务端订阅渲染真实流式用户/助手文本消息（当前助手消息为纯文本气泡 + 复制按钮，无文件芯片）、工具活动折叠摘要与就地权限卡，支持 `<96px` 回底跟随、复制与从来源分叉；尚未实现 V22 的 6 类 Block 分型（如模型切换 `divider` 块）与按任意消息索引分叉（当前 `forkThread` 用 `latest_stable`） | `部分实现（残余）` | #143（PR #151）；不伪造展览 Block 类型 |
| 就地权限卡（四行事实表 + `Y/S/N/Esc` + 折叠态） | `exhibition/Conversation.tsx` (`Approval`) | 工程构建已将 `PermissionCard` 接入真实服务端待决请求（`Conversation.tsx`），四行事实为操作/范围/接收方/有效期，按钮为「允许本次」「拒绝」，支持 `Y`/`N`/`Esc`；无 `S` 按钮（部分驱动后端支持 `acceptForSession` 但未在 V22 UI 暴露）。常规设置页已移除旧版静态权限卡预览（PR #190，仅保留 `#design-preview=permission-card` 测试隔离哈希）。残余：卡片标题/副文案当前固定为读取确认文案，未按写/命令类型变化 | `部分实现（残余）` | #143（PR #151）；单次工具调用有效期 |
| 空线程 Hazel 静默插画 + 起手建议 | `exhibition/Conversation.tsx` (`Empty`) | `HazelCompanion.tsx` 与 V22 空线程欢迎语已接入；PR #175（#168）清理旧版徽标与冗余工具行，但 V22 起手建议卡片仍未迁入 | `部分实现（残余）` | #143 / #168（PR #175）；装饰仍为单次静默、不可点击 |
| 底部 20px 悬浮 Composer（`/` 12 命令、`@` 上下文、环形占用计、运行中排队与停止） | `exhibition/Composer.tsx` | 悬浮 Composer 有 `/` **11 条**工程命令（`/改动` `/预览` `/文件` `/日志` `/上下文` `/能力` `/终端` `/完全访问` `/自动审查` `/逐次询问` `/分叉`），`/验收` 未纳入；支持 `@` 搜索工作区文件并插入路径文本、上下文环形占用计与运行中「停止」按钮；模型菜单按驱动分组、权限菜单含 4 种 `RuntimeMode`（默认 `full-access`）。尚无 V22 排队条/排队列表 UI（运行中按 Enter 发送的消息由服务端排在活跃运行之后）；`@` 引用不做 SHA-256 外发绑定 | `部分实现（残余）` | #143 / #158 / #162 / #168；默认 `full-access` |

### 3.4 右侧检查器（5 个真实 Surface）与底部终端

| V22 设计项 | 展览 Demo 参照 | 工程构建现状 | 状态 | 归属 / 备注 |
| --- | --- | --- | --- | --- |
| 单一右侧可调宽/可最大化/窄窗转 Sheet 检查器（默认 440px） | `exhibition/Inspector.tsx`、`Thread.tsx` | `DockSurface.tsx` 已有 V22 检查器标签栏、`+` 面板增删菜单（5 项，`INSPECTOR_SURFACE_ORDER`）、最大化与收起，宽度由 dock 比例/拖拽控制；**`isInspectorSheetMode` 只定义于 `inspector-state.ts`，未接入 `DockSurface`**；实际 compact 阈值为 `<560px`（设计稿为 `<460px`），窄窗走紧凑折叠菜单 + Modal 临时展开而非 Sheet；未提供独立 440px 默认宽度与 340–680px 键盘步进 | `部分实现（残余）` | #144（PR #153）；见 `inspector-state.ts` / `inspector-ui-store.ts` |
| `改动 Diff`（文件折叠、行内/并排、隐藏测试） | `exhibition/Inspector.tsx` (`DiffPanel`) | `AgentChanges.tsx` 基于 `@pioneer/server` 返回的线程检查点/VCS unified diff（`getFullThreadDiff`）渲染只读 diff，支持行内/并排切换、隐藏测试、折叠与复制路径；非 Git 仓库空态提示只支持 Git 改动，无「一键应用」；PR #179 补 200% DPI 吸顶工具栏 CSS | `已实现（真实数据）` | #144 / #162 / #169；#179 补 200% DPI CSS（真机人工验收 #172） |
| `预览`（真实文件结果审阅） | `exhibition/Inspector.tsx` (`Preview`) | `WorkspaceFilesPanel`（`RunDetailPanels.tsx`）通过服务端 `listProjectEntries` / `readProjectFile` RPC 展示真实工作区文件列表（最多前 80 项）、文本预览与在系统文件夹中定位；不再针对 `edit_file` 做写后读回记录对比，也**没有 M5-A 对比实验表/柱状图预览 UI** | `已实现（真实数据）` | #143 / #144；Real E2E 覆盖工作区文件预览 |
| `上下文`（占用条 + 三组列表与切换） | `exhibition/Inspector.tsx` (`Context`) | `RunContextPanel` 展示真实上下文占用条、驱动/模型、项目目录与工作树路径、Git 分支/工作树脏状态与 Token 输入/输出用量；V22 三组上下文材料列表（已加入/建议加入/已移出）未实现 | `部分实现（残余）` | #144 |
| `运行日志`（等宽三列结构化日志） | `exhibition/Inspector.tsx` (`Logs`) | `RunDetailPanels.tsx` 的 `RunLogPanel` 基于服务端 thread detail 的 `toolItems`（工具活动条目）渲染时间/级别/内容三列；由 Contract / 渲染测试覆盖 | `已实现（真实数据）` | #144 |
| `能力与授权`（能力边界清单 + 已签发 Grant 列表） | `exhibition/Inspector.tsx` (`Caps`) | `RunCapabilitiesPanel` 展示服务端探测到的真实驱动列表（当前驱动、driver 类型、模型数、版本、登录/安装/就绪状态）、当前会话运行模式标签及当前驱动已发现的技能列表；**没有已签发 Grant 列表与撤销功能** | `部分实现（残余）` | #144 |
| `验收交付`（已应用→验收→交付三段门禁） | `exhibition/Inspector.tsx` (`Deliver`) | 工程构建没有真实后端验收/交付状态机，`/验收` 命令亦被排除；不得伪造验收或交付状态 | `未实现（不迁入或后续）` | 待真实执行验证链路后再评估 |
| 底部受限终端抽屉（`#151A23`、`Ctrl+J`） | `exhibition/Terminal.tsx` | 工程构建已实现底部**真实本机 PTY 终端抽屉**（`TerminalDrawer.tsx`）：`Ctrl+J`、顶栏「终端」或 `/终端` 均可开合，连接 `@pioneer/server` PTY（`cwd` 为 worktree 或项目根目录），支持命令历史、Ctrl+C、清屏与高度拖拽（140–520px），已由 Real E2E 执行 `echo` 验证。与 V22 设计的残余差异：它是直接执行命令的真实 PTY，**不是白名单受限终端**；默认高 240px（设计 220px） | `部分实现（残余）` | 真实 PTY 已实现；白名单受限交互未实现 |

### 3.5 全局覆盖层、设置、Token 与视觉回归

| V22 设计项 | 展览 Demo 参照 | 工程构建现状 | 状态 | 归属 / 备注 |
| --- | --- | --- | --- | --- |
| 命令面板（`Ctrl+K`）与收件箱浮层 | `exhibition/Overlays.tsx` | `V22Overlays.tsx` 已实现真实命令面板、收件箱浮层与 Toast；命令分组、焦点回退与 ARIA 已打磨；PR #178 补 IME Esc 与收件箱焦点进入/回退，PR #179 补 200% DPI 收件箱最大高度修正 | `已实现（真实数据）` | #144 / #162 / #169；PR #178 / #179（真机人工验收 #172） |
| 设置弹窗（`Alt+,`） | `exhibition/Overlays.tsx` | `SettingsView.tsx` 是**工作区页面**而非 V22 模态弹窗（`Alt+,` 切换导航到设置页）；6 个偏好字段经 `localStorage` 持久化（主题经壳桥同步写入 `userData/pioneer-theme.json`），设 6 个分类页签；「连接与驱动」页展示实时 `@pioneer/server` 连接、已探测驱动列表并支持生成远程配对码（配对码生成有 Real E2E 覆盖）；常规设置页已移除旧版静态权限卡预览（PR #190，仅留测试哈希 `#design-preview=permission-card`） | `部分实现（残余）` | #144 / #171（PR #181）；PR #190 收敛 |
| 通知 Toast | `exhibition/Overlays.tsx` | `Toasts` 已接入真实事件、4.5s 自动消失、焦点与关闭规则 | `已实现（真实数据）` | #144 |
| 深色模式（`DARK-MODE.md`） | 展览参考色板 | PR #166 落地 `dark-theme.css` 覆盖层、`preferences.theme` 持久化与旧设置迁移；PR #174 采纳中性曜石黑 Neutral Obsidian Palette C 并落地冷启动首帧防浅色闪屏（原生 `backgroundColor` + preload `--pioneer-initial-theme=` + 零特异性 first-paint CSS）；PR #179 落地 `forced-colors.css` 高对比度层与 200% DPI CSS 修正；**已审阅视觉回归基线仍开放 #167，物理真机人工验收 #172 未完成** | `部分实现（残余）` | #164/#165（PR #166）、#167（PR #174）、#179（PR #179）；开放 #167 / #172 |
| V22 完整色彩/圆角/书封/印章 Token（含 `#B4A6BF`） | `exhibition-make.css`、`design-tokens.json` | `design/tokens/pioneer.tokens.json` 已迁入 **72 个 V22 DTCG token**（含 `rail`、`seal`、`seal-highlight`、书封四色与暗色终端色板），对比度测试通过 | `已实现（真实数据）` | #129（PR #146） |
| 品牌 `Mark`、60 枚图标与书封版画 | `exhibition/ui.tsx`、`exhibition-make.css` | `V22Primitives.tsx` 已提供 V22 图标、Mark、书封四色与线稿版画；PR #175（#168）刷新 `design/sync/component-mappings.json` 的映射源 blob；仍是 S0 轻量索引，12 主题资产池与 6 个 SVG 哈希未迁移 | `部分实现（残余）` | #144 / #168（PR #175）；组件映射 / 资产池另案 |
| 焦点环（双层 `2px paper + 3.5px navy 70%`） | `exhibition-make.css` `.pi-focus` | PR #175 为圆角 `.composer.v22-composer` 增加焦点环；其余控件仍使用 `outline: 2px solid var(--pioneer-focus)`，未完全改为 V22 双层焦点环 | `部分实现（残余）` | #168（PR #175）；视觉对齐后续处理 |
| Windows 视觉回归基线 | `docs/design/pioneer-v22/screenshots/` | Windows 自动像素对比视觉回归门禁（旧 `pnpm test:visual`）已随重构前 E2E harness 退役，当前 `pnpm check` 与 CI 均无自动像素 diff 检查（见 [TEST_INFRA.md](../../../TEST_INFRA.md)）；PR #175 的 4 份浅色 PNG 归档于 `tests/e2e/visual-baselines/`；PR #187/#189/#190 已引入 `pnpm design:visual:candidate` 并在 `tests/e2e/visual-baselines/v22-dark/` 固化 6 张经审阅的 1440×900 深色 PNG 基线 | `部分实现（无自动像素 diff CI）` | #167（已补采深色基线）；物理真机人工验收开放 #172 |
| Windows 高对比度（`forced-colors`）与 200% DPI CSS | DESIGN-SYSTEM §9.2、[issue172-windows-manual-qa.md](../../testing/issue172-windows-manual-qa.md) | PR #179 新增 `forced-colors.css` 覆盖层与 200% DPI 收件箱 / 检查器吸顶工具栏 CSS 修正；空白人工 QA 模板已提交但未填写 | `部分实现（残余）` | PR #179；物理真机人工验收仍开放 #172，不得以自动测试替代 |

---

## 4. 当前开放项与明确未实现边界

### M5 开放工单（4 项）

1. [#167](https://github.com/OasisViridis/Pioneer/issues/167)：已审阅视觉回归基线（PR #174 已落地冷启动首帧防浅色闪屏与 Neutral Obsidian Palette C；旧 `pnpm test:visual` 已退役，需在 V22 + `@pioneer/server` 链路上重新采集并审阅浅色/深色基线）。
2. [#172](https://github.com/OasisViridis/Pioneer/issues/172)：Windows 真机 200% DPI、高对比度、真实中文输入法与深色模式人工验收（承接 #145；PR #179 已落地 CSS 与空白模板 [issue172-windows-manual-qa.md](../../testing/issue172-windows-manual-qa.md)，真机人工验收未完成）。
3. [#132](https://github.com/OasisViridis/Pioneer/issues/132)：真实 Provider 对比实验，当前 `NOT_RUN`，等待授权；见 [real-pilot-status](../../experiments/m5a/real-pilot-status.md)（须遵守其 §5）。
4. [#133](https://github.com/OasisViridis/Pioneer/issues/133)：论文撰写、终版代码封版与答辩归档（M5/M6）。

### 明确未实现或边界外

- **V22 界面的完整 Git 客户端（stage / commit / push / 远端管理面板）与一键检查点回滚按钮**：未实现。但 `@pioneer/server` 已提供 Git 状态探测、检查点/Worktree 与 Diff RPC，工程界面顶栏、上下文与 Diff 面板展示真实分支、工作树状态和多文件 Diff；`GuardedJjVcsDriver` 已在服务端 `VcsDriverRegistry` 注册（绝不自动 `jj init`）。
- **真实本机 PTY 终端与命令执行：已实现**（默认 `full-access` 运行模式，底部终端经服务端 PTY 执行命令）；V22 设计的**白名单受限终端**未实现（当前无命令白名单拦截层）。
- 验收交付状态机：未实现，不伪造通过或交付状态。
- 托盘常驻：未实现（`trayAvailable: () => false`）。
- 工程构建独立多窗口：未实现（仅展览构建）。
- **V22 权限卡 UI 的会话级 `S` 授权与长期 Grant 管理列表**：未实现（卡片仅提供允许本次/拒绝与 `Y`/`N`/`Esc`；单次权限有效期为本次工具调用）。注：服务端协议与 Claude/Codex 适配器对符合条件的请求支持 `acceptForSession`，只是 V22 卡片未暴露该入口。
- **Composer 运行中排队 UI（排队条、已排队条数与队列管理）**：未实现；客户端在运行中发送时仍发 `start_immediately`，服务端 Orchestrator 会将消息排入当前活跃 Run 之后执行。
- M5-A 对比实验预览 UI：未实现；导出入口为离线 CLI `pnpm experiment:export`（需 NDJSON 文件输入）及 `@t3tools/provider-pi/pioneer` 库导出函数（契约测试验证），无主进程导出入口。
- 自由停靠工作区 / 多层递归分栏树：不在当前范围。
