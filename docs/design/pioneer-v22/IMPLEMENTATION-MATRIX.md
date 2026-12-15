# Pioneer V22 · 工程构建迁移矩阵

> **状态：现行基线对照矩阵（2026-12-15 核对）**
> **设计基线：** [Pioneer V22](README.md)（`pioneer-v22-2026-12-15`，采纳 2026-12-08 定稿展览 Demo）
> **视觉与行为规格：** [DESIGN-SYSTEM.md](DESIGN-SYSTEM.md) · [PRODUCT-SPEC.md](PRODUCT-SPEC.md) · [SCREEN-MAP.md](SCREEN-MAP.md)
> **历史矩阵（已取代）：** [v5 IMPLEMENTATION-MATRIX.md](../pioneer-v5/IMPLEMENTATION-MATRIX.md)
>
> 本矩阵用于指导 **M4 撤展转实装**，逐项对照「V22 展览 Demo 真身（`apps/desktop/src/renderer/exhibition/`）」与「当前工程构建（`apps/desktop/src/renderer/` + `main/`）」。本表只回答设计项迁移状态与归属，不替代 `pnpm check`、Real E2E、Visual Regression 或 Packaged Acceptance 证据。

---

## 1. 四态定义

| 状态 | 判定标准 |
| --- | --- |
| `已具备（待样式对齐）` | 工程构建已具备真实主进程/preload/存储或安全底座，只需在 M4 接入 V22 视觉外壳与交互层 |
| `部分实现` | 工程构建已有局部原型或 v5 形态实现（如两列 Dock、顶部 SessionTabStrip、种子渐变海报），但布局、交互或数据模型与 V22 基线有显著差异 |
| `未迁移（仅展览构建）` | 仅存在于 `apps/desktop/src/renderer/exhibition/` 展览构建中，工程构建尚未接入 |
| `展览专属（不迁入工程构建）` | 仅用于 2026-12 展览现场演示的模拟控制与预设剧本，按 [ADR-0001](../../adr/0001-exhibition-offline-demo-mode.md) 严禁混入工程构建 |

---

## 2. 工程构建既有底座（M4 迁移必须保留，不得削弱）

- **安全与进程边界**：Electron `sandbox`、`contextIsolation`、关闭 `nodeIntegration`、窄 `window.pioneer` preload、主进程 `sender` 校验与打包 CSP（`apps/desktop/src/main/window.ts`、`security.ts`、`preload/index.ts`）。
- **真实只读与单文件写入 Harness**：`read_file` / `list_directory` / `search_in_files`、外发材料 SHA-256 绑定与单次 Grant、单文件 `≤64 KiB` `edit_file` 与 change journal（`apps/desktop/src/main/harness/`、`write-execution.ts`）。
- **持久化与崩溃恢复**：会话状态 v8 Zod 校验、原子写入、关闭保存屏障与未收敛运行墓碑（`apps/desktop/src/main/session-state-store.ts`、`window-lifecycle.ts`）。
- **真实只读目录扫描与原生选择器**：`selectRoot()` / `getCatalog()` / `rescan()` 与既有 M2 人工验收证据（`docs/testing/m2-native-picker-smoke.md`）。

---

## 3. 逐模块迁移对照表

### 3.1 全局外壳、侧栏与导航

| V22 设计项 | 展览 Demo 参照 | 工程构建现状 | 状态 | M4 归属 |
| --- | --- | --- | --- | --- |
| 左侧 284px 工作区与线程侧栏（`#F1F0EB`） | `exhibition/Sidebar.tsx` | 当前使用顶部 `SessionTabStrip.tsx`（固定 Library / Settings + 水平标签），无左侧栏 | `未迁移（仅展览构建）` | #130 |
| 单窗口后退/前进历史栈（`Alt+←/→`）与 `Alt+0` 主页 | `exhibition/engine/reducer.ts`、`Sidebar.tsx` | 无历史栈；靠顶部标签切换 | `未迁移（仅展览构建）` | #130 |
| 线程 Triage 三态分拣（进行中 / 已暂缓 / 已收尾）+ 一步撤回 | `exhibition/Sidebar.tsx`、`reducer.ts` | 会话仅区分打开/关闭状态，无 `snoozed/settled` 持久化字段与撤回条 | `未迁移（仅展览构建）` | #130 |
| 侧栏线程搜索 + 混排/按工作区分组 | `exhibition/Sidebar.tsx` | `SessionList.tsx` 位于 Library 下方，仅简单过滤 | `部分实现` | #130 |
| 独立多窗口（`Shift+点击` / `Ctrl+Shift+N`，上限 8 窗） | `main/exhibition/windows.ts`、`window-protocol.ts` | 工程构建仅单主窗口；展览多窗口 IPC 仅在展览入口注册 | `未迁移（仅展览构建）` | 后续按需评估 |
| 左下角「展台工作区」控制与输出节奏 | `exhibition/Sidebar.tsx` | 工程构建严格隔离（`pnpm exhibition:verify` 守卫） | `展览专属（不迁入工程构建）` | 保持隔离 |

### 3.2 工作区首页（Home）

| V22 设计项 | 展览 Demo 参照 | 工程构建现状 | 状态 | M4 归属 |
| --- | --- | --- | --- | --- |
| 抬头（丁香灰紫眉标点 + Serif 30px 问候 + 统一搜索） | `exhibition/Home.tsx` | `ProjectLibrary.tsx` 仍为 v5/M2 时期样式与英文混合文案 | `部分实现` | #130 |
| 「此刻待处理」单行优先条 | `exhibition/Home.tsx` | 尚未聚合真实运行中/待授权会话 | `未迁移（仅展览构建）` | #130 |
| 居中快速发起任务栏（工作区下拉 + 输入框 + Enter） | `exhibition/Home.tsx` | `ProjectLibrary.tsx` 有卡片级快速任务，非居中统一发起栏 | `部分实现` | #130 |
| 书封质感海报墙（`3:4` 书封 + 线稿版画 + `-4deg` 丁香灰紫印章） | `exhibition/Home.tsx` (`Cover`, `Plate`) | `ProjectPoster.tsx` 使用 seed 渐变封面，保留真实扫描目录/置顶/只读/不可用态 | `部分实现` | #130 + #129 |
| 3 枚预置场景胶囊（`PLAY_SCENARIO`） | `exhibition/Home.tsx`、`scenarios.ts` | 严禁进入工程构建 | `展览专属（不迁入工程构建）` | 保持隔离 |

### 3.3 线程顶栏、对话流与就地授权

| V22 设计项 | 展览 Demo 参照 | 工程构建现状 | 状态 | M4 归属 |
| --- | --- | --- | --- | --- |
| 44px 线程顶栏（面包屑/内联重命名/分叉胶囊/环境/状态/工具） | `exhibition/Thread.tsx` | `SessionWorkbench.tsx` + `SessionTitle.tsx` 已有重命名、分支回跳与模块菜单，未切 V22 布局 | `部分实现` | #130 |
| 760px 对话流（6 种 Block、流式输出、文件芯片、回底胶囊） | `exhibition/Conversation.tsx` | `Conversation.tsx` 仅列表渲染用户消息，流式输出仍在 `RunDetailPanels.tsx` 运行日志内 | `部分实现` | #130 |
| 就地权限卡（四行事实表 + `Y/S/N/Esc` + 折叠态） | `exhibition/Conversation.tsx` (`Approval`) | `PermissionCard.tsx` 仅作设置页静态预览；真实授权由主进程 Grant + 运行控制承载，尚未合流进对话流 | `部分实现` | #130 |
| 空线程 Hazel 静默插画 + 起手建议 | `exhibition/Conversation.tsx` (`Empty`) | 已有 `HazelCompanion.tsx` 单次静默渲染，视觉与布局待对齐 V22 | `已具备（待样式对齐）` | #130 |
| 底部 20px 悬浮 Composer（`/` 12 命令、`@` 上下文、环形占用计、排队与停止） | `exhibition/Composer.tsx` | 现有输入区为简单 textarea + 发送/运行按钮，无 `/` `@` 菜单、环形占用计与运行中排队 | `部分实现` | #130 |

### 3.4 右侧检查器（6 Surface）与底部受限终端

| V22 设计项 | 展览 Demo 参照 | 工程构建现状 | 状态 | M4 归属 |
| --- | --- | --- | --- | --- |
| 单一右侧可调宽/可最大化/窄窗转 Sheet 检查器（默认 440px） | `exhibition/Inspector.tsx`、`Thread.tsx` | 现有 `DockSurface.tsx` 为固定两列 Dock + `ResizeHandle`，非右侧单一标签式检查器 | `部分实现` | #130 |
| `改动 Diff`（文件折叠、行内/并排、隐藏测试） | `exhibition/Inspector.tsx` (`DiffPanel`) | `AgentChanges.tsx` 已有基于真实 journal 的只读 hunk diff，缺并排切换与隐藏测试 | `已具备（待样式对齐）` | #130 |
| `上下文`（占用条 + 三组列表与切换） | `exhibition/Inspector.tsx` (`Context`) | `RunDetailPanels.tsx` 已有外发材料选择与 SHA-256 绑定，缺 V22 分组管理 UI | `已具备（待样式对齐）` | #130 |
| `运行日志`（等宽三列结构化日志） | `exhibition/Inspector.tsx` (`Logs`) | `RunDetailPanels.tsx` 已有真实运行事件日志，待对齐 V22 排版 | `已具备（待样式对齐）` | #130 |
| `能力与授权`（能力边界清单 + 已签发 Grant 列表） | `exhibition/Inspector.tsx` (`Caps`) | 已有只读能力与单次 Grant 摘要，待接入 V22 面板视图 | `已具备（待样式对齐）` | #130 |
| `预览`（代码摘要 / M5-A 实验对比表与柱状图） | `exhibition/Inspector.tsx` (`Preview`) | `RunOutputs.tsx` 当前为空态；M4 结合 #131 接入真实产物与 M5-A 采集预览 | `未迁移（仅展览构建）` | #131 |
| `验收交付`（已应用→验收→交付三段门禁） | `exhibition/Inspector.tsx` (`Deliver`) | 无真实后端验收/交付状态机；需先有真实执行验证链路再接入 | `未迁移（仅展览构建）` | M4/M5 按需 |
| 底部受限终端抽屉（`#151A23`、`Ctrl+J`） | `exhibition/Terminal.tsx` | 工程构建**默认不开放命令行执行**（遵循 `PLAN.md` 红线，除非单独授权） | `展览专属（不迁入工程构建）` | 默认不启用 |

### 3.5 全局覆盖层、Token 与视觉回归

| V22 设计项 | 展览 Demo 参照 | 工程构建现状 | 状态 | M4 归属 |
| --- | --- | --- | --- | --- |
| 命令面板（`Ctrl+K`）与收件箱浮层 | `exhibition/Overlays.tsx` | 工程构建尚未实现 | `未迁移（仅展览构建）` | #130 |
| 设置弹窗（`Alt+,`）与通知 Toast | `exhibition/Overlays.tsx` | 工程构建已有完整持久化 `SettingsView.tsx`（固定标签，6 类偏好 + 坏档恢复），待决定维持页面或切弹窗 | `已具备（待样式对齐）` | #130 |
| V22 完整色彩/圆角/书封/印章 Token（含 `#B4A6BF`） | `exhibition-make.css`、`design-tokens.json` | `design/tokens/pioneer.tokens.json` 仍为 v5 44-token 集，缺 `rail / seal / cover / term` 等 | `部分实现` | #129 |
| Windows 视觉回归基线（`pnpm test:visual`） | `docs/design/pioneer-v22/screenshots/` | 当前像素基线仍对应 v5 工程界面 | `待刷新` | #129 |

---

## 4. M4 推荐推进顺序

1. **Token 与工程卫生先行（#129）**：清理展览期遗留工作树/分支；在 `design/tokens/pioneer.tokens.json` 补齐 V22 生产 Token（含 `rail`、`seal #B4A6BF`、书封色系与对比度测试），避免组件迁移期间硬编码散落。
2. **核心对话与就地授权转实装（#130）**：把工程构建的 `SessionWorkbench`、流式输出与真实单次 Grant 接入 V22 左侧栏 + 书封首页 + 760px 对话流 + 就地权限卡 + 右侧单一检查器（先接真实已有的 `改动 Diff / 上下文 / 运行日志 / 能力与授权` 四面板）。
3. **M5-A 采集导出与预览联动（#131）**：在真实工作台接通运行 journal 一键导出 `M5-A` 采集包，并将预览面板对接真实产物。
4. **刷新视觉回归基线与安装包验收（#129 / #130）**：在 V22 工程界面落定后，同步刷新 Windows 1440/900/640 `pnpm test:visual` 像素基线并跑通 `pnpm acceptance:packaged`。
