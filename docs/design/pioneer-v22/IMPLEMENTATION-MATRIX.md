# Pioneer V22 · 工程构建迁移矩阵

> **状态：现行基线对照矩阵（2026-12-17 核对 · M4 核心迁移已完成合入 `main`）**
> **设计基线：** [Pioneer V22](README.md)（`pioneer-v22-2026-12-15`，采纳 2026-12-08 定稿展览 Demo）
> **视觉与行为规格：** [DESIGN-SYSTEM.md](DESIGN-SYSTEM.md) · [PRODUCT-SPEC.md](PRODUCT-SPEC.md) · [SCREEN-MAP.md](SCREEN-MAP.md)
> **历史矩阵（已取代）：** [v5 IMPLEMENTATION-MATRIX.md](../pioneer-v5/IMPLEMENTATION-MATRIX.md)
>
> 本矩阵逐项对照「V22 展览 Demo 真身（`apps/desktop/src/renderer/exhibition/`）」与「工程构建现状（`apps/desktop/src/renderer/` + `main/`）」。本表只回答设计项迁移状态与归属，不替代 `pnpm check`、Real E2E、Visual Regression 或 Packaged Acceptance 证据。

---

## 1. 状态定义

| 状态 | 判定标准 |
| --- | --- |
| `已迁移（M4 合入 main）` | 工程构建已完成 V22 视觉外壳、交互与真实主进程/preload/存储接线，且通过 `pnpm check` 门禁合入 `main` |
| `部分实现` | 工程构建已接入核心真实能力或局部结构，与 V22 展览参照仍有范围裁剪 |
| `未迁移（仅展览构建）` | 仅存在于 `apps/desktop/src/renderer/exhibition/` 展览构建中，工程构建暂未接入 |
| `展览专属（不迁入工程构建）` | 仅用于 2026-12 展览现场演示的模拟控制与预设剧本，按 [ADR-0001](../../adr/0001-exhibition-offline-demo-mode.md) 严禁混入工程构建 |

---

## 2. 工程构建既有底座（M4 迁移已保留，未削弱）

- **安全与进程边界**：Electron `sandbox`、`contextIsolation`、关闭 `nodeIntegration`、窄 `window.pioneer` preload、主进程 `sender` 校验与打包 CSP（`apps/desktop/src/main/window.ts`、`security.ts`、`preload/index.ts`）。
- **真实只读与单文件写入 Harness**：`read_file` / `list_directory` / `search_in_files`、外发材料 SHA-256 绑定与单次 Grant、单文件 `≤64 KiB` `edit_file` 与 change journal（`apps/desktop/src/main/harness/`、`write-execution.ts`）。
- **持久化与崩溃恢复**：会话状态 v9 Zod 校验（含 Triage 三态）、原子写入、关闭保存屏障与未收敛运行墓碑（`apps/desktop/src/main/session-state-store.ts`、`window-lifecycle.ts`）。
- **真实只读目录扫描与原生选择器**：`selectRoot()` / `getCatalog()` / `rescan()` 与既有 M2 人工验收证据（`docs/testing/m2-native-picker-smoke.md`）。

---

## 3. 逐模块迁移对照表

### 3.1 全局外壳、侧栏与导航

| V22 设计项 | 展览 Demo 参照 | 工程构建现状 | 状态 | 交付追踪 |
| --- | --- | --- | --- | --- |
| 左侧 284px 工作区与线程侧栏（`#F1F0EB`） | `exhibition/Sidebar.tsx` | `SessionTabStrip.tsx` 已重构为 `<aside class="v22-sidebar">` 284px 左侧分拣侧栏，支持折叠/展开 | `已迁移（M4 合入 main）` | #142 / PR #150 |
| 单窗口后退/前进历史栈（`Alt+←/→`）与 `Alt+0` 主页 | `exhibition/engine/reducer.ts`、`Sidebar.tsx` | 已接入 `navigation-history.ts` 单窗口历史栈与 `Alt+←/→`、`Alt+0` 快捷键 | `已迁移（M4 合入 main）` | #141 / #142 |
| 线程 Triage 三态分拣（进行中 / 已暂缓 / 已收尾）+ 一步撤回 | `exhibition/Sidebar.tsx`、`reducer.ts` | 会话状态升级至 v9，持久化 `active/snoozed/settled` 三态并支持侧栏分拣与一步撤回 | `已迁移（M4 合入 main）` | #141 / #142 |
| 侧栏线程搜索 + 混排/按工作区分组 | `exhibition/Sidebar.tsx` | 已接入侧栏实时过滤与按工作区分组切换 | `已迁移（M4 合入 main）` | #142 / PR #150 |
| 独立多窗口（`Shift+点击` / `Ctrl+Shift+N`，上限 8 窗） | `main/exhibition/windows.ts`、`window-protocol.ts` | 工程构建保持单主窗口；展览多窗口 IPC 仅在展览入口注册 | `未迁移（仅展览构建）` | 后续按需评估 |
| 左下角「展台工作区」控制与输出节奏 | `exhibition/Sidebar.tsx` | 工程构建严格隔离（`pnpm exhibition:verify` 守卫） | `展览专属（不迁入工程构建）` | 保持隔离 |

### 3.2 工作区首页（Home）

| V22 设计项 | 展览 Demo 参照 | 工程构建现状 | 状态 | 交付追踪 |
| --- | --- | --- | --- | --- |
| 抬头（丁香灰紫眉标点 + Serif 30px 问候 + 统一搜索） | `exhibition/Home.tsx` | `ProjectLibrary.tsx` 已迁至 V22 抬头、搜索与重写后简洁中文文案 | `已迁移（M4 合入 main）` | #142 / #152 |
| 「此刻待处理」单行优先条 | `exhibition/Home.tsx` | 已聚合真实运行中/待授权会话并支持一键直达 | `已迁移（M4 合入 main）` | #142 / PR #150 |
| 居中快速发起任务栏（工作区下拉 + 输入框 + Enter） | `exhibition/Home.tsx` | 已接入居中统一快速发起任务栏 | `已迁移（M4 合入 main）` | #142 / PR #150 |
| 书封质感海报墙（`3:4` 书封 + 线稿版画 + `-4deg` 丁香灰紫印章） | `exhibition/Home.tsx` (`Cover`, `Plate`) | `ProjectPoster.tsx` 已迁至 V22 书封视觉，保留真实目录扫描/只读/不可用态 | `已迁移（M4 合入 main）` | #129 / #142 |
| 3 枚预置场景胶囊（`PLAY_SCENARIO`） | `exhibition/Home.tsx`、`scenarios.ts` | 严禁进入工程构建 | `展览专属（不迁入工程构建）` | 保持隔离 |

### 3.3 线程顶栏、对话流与就地授权

| V22 设计项 | 展览 Demo 参照 | 工程构建现状 | 状态 | 交付追踪 |
| --- | --- | --- | --- | --- |
| 44px 线程顶栏（面包屑/内联重命名/分叉胶囊/环境/状态/工具） | `exhibition/Thread.tsx` | `SessionWorkbench.tsx` 已迁至 V22 44px 顶栏，含单行标题省略、分叉回跳与 Triage/检查器入口 | `已迁移（M4 合入 main）` | #143 / #145 |
| 760px 对话流（流式输出、文件芯片、回底胶囊） | `exhibition/Conversation.tsx` | `Conversation.tsx` 已迁至 760px 对话流并接回真实 Harness 运行状态与事件 | `已迁移（M4 合入 main）` | #143 / PR #151 |
| 就地权限卡（四行事实表 + `Y/S/N/Esc` + 折叠态） | `exhibition/Conversation.tsx` (`Approval`) | 已在对话流中就地渲染并绑定主进程单次写入 Grant，文案同步中文化精简 | `已迁移（M4 合入 main）` | #143 / #152 |
| 空线程 Hazel 静默插画 + 起手建议 | `exhibition/Conversation.tsx` (`Empty`) | `HazelCompanion.tsx` 已对齐 V22 静默插画与欢迎排版 | `已迁移（M4 合入 main）` | #143 / PR #151 |
| 底部 20px 悬浮 Composer（`/` 命令、`@` 上下文、环形占用计、停止） | `exhibition/Composer.tsx` | 已接入 `composer-commands.ts`、`/` 命令菜单、`@` 文件引用与环形占用计；未开放命令显式提示暂不支持 | `已迁移（M4 合入 main）` | #143 / #152 |

### 3.4 右侧检查器与底部受限终端

| V22 设计项 | 展览 Demo 参照 | 工程构建现状 | 状态 | 交付追踪 |
| --- | --- | --- | --- | --- |
| 单一右侧可调宽/可最大化/窄窗转 Sheet 检查器（默认 440px） | `exhibition/Inspector.tsx`、`Thread.tsx` | 已接入 `inspector-state.ts`、`Ctrl+I` 切换、最大化、窄窗适配与 `1024×768` 双栏断点 | `已迁移（M4 合入 main）` | #144 / PR #153 |
| `改动 Diff`（文件折叠、行内/并排、隐藏测试） | `exhibition/Inspector.tsx` (`DiffPanel`) | `AgentChanges.tsx` 已支持基于真实 journal 的行内/并排切换与隐藏测试过滤 | `已迁移（M4 合入 main）` | #144 / PR #153 |
| `上下文`（占用条 + 列表与外发选择） | `exhibition/Inspector.tsx` (`Context`) | `RunDetailPanels.tsx` 已对齐 V22 上下文面板与 SHA-256 外发绑定 | `已迁移（M4 合入 main）` | #144 / #152 |
| `运行日志`（等宽三列结构化日志） | `exhibition/Inspector.tsx` (`Logs`) | `RunDetailPanels.tsx` 已对齐 V22 三列结构化等宽日志 | `已迁移（M4 合入 main）` | #144 / #152 |
| `能力与授权`（能力边界清单 + 已签发 Grant 列表） | `exhibition/Inspector.tsx` (`Caps`) | 已对齐 V22 能力与授权视图 | `已迁移（M4 合入 main）` | #144 / #152 |
| `产物 / 文件预览` 与 M5-A 采集导出 | `exhibition/Inspector.tsx` (`Preview`) | `RunOutputs.tsx` 已提供文件预览与真实读回核对；M5-A 脱敏采集导出由 `pnpm experiment:export` 与主进程 `experiment-capture-export.ts` 提供（不含实验图表内嵌） | `部分实现` | #131 / #144 |
| `验收交付`（已应用→验收→交付三段门禁） | `exhibition/Inspector.tsx` (`Deliver`) | 无真实后端验收/交付状态机；不虚构通过态 | `未迁移（仅展览构建）` | 后续按需评估 |
| 底部受限终端抽屉（`#151A23`、`Ctrl+J`） | `exhibition/Terminal.tsx` | 工程构建**默认不开放命令行执行**（遵循 `PLAN.md` 红线） | `展览专属（不迁入工程构建）` | 默认不启用 |

### 3.5 全局覆盖层、Token 与视觉回归

| V22 设计项 | 展览 Demo 参照 | 工程构建现状 | 状态 | 交付追踪 |
| --- | --- | --- | --- | --- |
| 命令面板（`Ctrl+K`）与收件箱浮层 | `exhibition/Overlays.tsx` | `V22Overlays.tsx` + `command-palette.ts` 已实现并有 Real Electron E2E 覆盖 | `已迁移（M4 合入 main）` | #144 / PR #153 |
| 设置（`Alt+,`）与通知 Toast | `exhibition/Overlays.tsx` | `SettingsView.tsx` 与 Toast 已对齐 V22 样式及快捷键切换，保留 6 类持久化偏好与坏档恢复 | `已迁移（M4 合入 main）` | #144 / #152 |
| V22 完整色彩/圆角/书封/印章 Token（含 `#B4A6BF`） | `exhibition-make.css`、`design-tokens.json` | `design/tokens/pioneer.tokens.json` 已升级至 72 项 DTCG Token + 14 项 WCAG 对比度校验 | `已迁移（M4 合入 main）` | #129 / PR #146 |
| Windows 视觉回归基线（`pnpm test:visual`） | `docs/design/pioneer-v22/screenshots/` | `tests/e2e/visual-baselines/` 4 张 `windows-2025`（`10.0.26100`）PNG 与 `environment.txt` 已刷新并双门禁全绿 | `已迁移（M4 合入 main）` | #145 / PR #155 |

---

## 4. M4 收口记录与后续边界

- **已完成（2026-12-15 合入 `main`）**：`#129`（PR `#146`）、`#141`（PR `#147`）、`#131`（PR `#148`）、纯状态底座（PR `#149`）、`#142`（PR `#150`）、`#143`（PR `#151`）、`#144`（PR `#153`）、`#152`（PR `#154`）、`#145`（PR `#155`）。
- **明确维持未迁入项**：独立多窗口、模拟终端、`验收交付`状态机、展览预置剧本与展台控制均未迁入工程构建，按红线继续由 `pnpm exhibition:verify` 守卫隔离。
- **下一阶段**：进入 M5（[#132](https://github.com/OasisViridis/Pioneer/issues/132) 真实 Provider 对比实验），界面无阻断项。
