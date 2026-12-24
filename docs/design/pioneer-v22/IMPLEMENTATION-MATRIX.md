# Pioneer V22 · 工程构建迁移矩阵

> **状态：现行基线对照矩阵（2026-12-25 核对，main `bd5058f`）**
> **设计基线：** [Pioneer V22](README.md)（`pioneer-v22-2026-12-15`，采纳 2026-12-08 定稿展览 Demo）
> **视觉与行为规格：** [DESIGN-SYSTEM.md](DESIGN-SYSTEM.md) · [PRODUCT-SPEC.md](PRODUCT-SPEC.md) · [SCREEN-MAP.md](SCREEN-MAP.md)
> **历史矩阵（已取代）：** [v5 IMPLEMENTATION-MATRIX.md](../pioneer-v5/IMPLEMENTATION-MATRIX.md)
>
> 本矩阵对照「V22 展览 Demo 真身（`apps/desktop/src/renderer/exhibition/`）」与「当前工程构建（`apps/desktop/src/renderer/` + `main/` + `shared/`）」。本表只回答设计项迁移状态与归属，不替代 `pnpm check`、Real E2E、Visual Regression 或 Packaged Acceptance 证据。
>
> M4 已于 2026-12-15 完成（#129–#131、#141–#145、#152；PR #146–#151、#153–#155）；M5 工程打磨已合入 #156–#158、#160–#162、#164–#165、#168–#170（PR #159 / #163 / #166 / #173 / #175）与 #171（PR #181）；PR #174（实现 #167 的冷启动首帧防浅色闪屏与 Neutral Obsidian Palette C）、PR #176、PR #178、PR #179（`forced-colors` 层、200% DPI CSS 与 #172 空白人工模板）、PR #180 已合并。仍开放：#167（已审阅深色视觉回归基线）、#172（Windows 真机 200% DPI / 高对比度 / 真实中文输入法与深色模式人工验收）、#132（真实 Provider 实验仍 `NOT_RUN`）、#133（论文/封版）。[#145](https://github.com/OasisViridis/Pioneer/issues/145) 已将物理 200% DPI 与真实中文输入法人工点验明确交由 #172。

---

## 1. 四态定义

| 状态 | 判定标准 |
| --- | --- |
| `已实现（真实数据）` | 工程构建由真实主进程 / preload / 存储 / Harness 数据驱动，已有对应 Contract 与 Real E2E 覆盖 |
| `部分实现（残余）` | 真实主流程已落地，但仍有明确的视觉、交互、边界差异或未接线项 |
| `未实现（不迁入或后续）` | 工程构建尚未接入，且未承诺在当前里程碑迁入或已明确排除 |
| `展览专属` | 仅用于 2026-12 展览现场演示的模拟控制与预设剧本，按 [ADR-0001](../../adr/0001-exhibition-offline-demo-mode.md) 严禁混入工程构建 |

---

## 2. 工程构建既有底座（不得削弱）

- **安全与进程边界**：Electron `sandbox`、`contextIsolation`、关闭 `nodeIntegration`、窄 `window.pioneer` preload、主进程 `sender` 校验与打包 CSP（`apps/desktop/src/main/window.ts`、`security.ts`、`preload/index.ts`）。
- **真实只读与单文件写入 Harness**：`read_file` / `list_directory` / `search_in_files`、外发材料 SHA-256 绑定与**单次 Grant**、单文件 `≤64 KiB` `edit_file` 与 change journal；**没有会话级 `S`（session）授权**（`apps/desktop/src/main/harness/`、`write-execution.ts`）。
- **持久化与崩溃恢复**：**会话状态 v9** Zod 校验（`SESSION_STATE_VERSION = 9`，含 v8→v9 迁移、triage 三态与单窗口导航历史，PR #147）、原子写入、关闭保存屏障与未收敛运行墓碑（`apps/desktop/src/main/session-state-store.ts`、`window-lifecycle.ts`）。
- **真实只读目录扫描与原生选择器**：`selectRoot()` / `getCatalog()` / `rescan()` 与既有 M2 人工验收证据（`docs/testing/m2-native-picker-smoke.md`）。
- **真实运行与结果复核**：真实运行 journal / 事件流、单文件写入授权、写后读回与结果审阅（`apps/desktop/src/main/run-host.ts`、`result-review.ts`、`apps/desktop/src/renderer/components/RunOutputs.tsx`）。
- **深色主题层**：PR #166 落地 `dark-theme.css` 覆盖层、主题偏好持久化、旧设置迁移与原生窗口底色同步（#164/#165）；PR #174 采纳中性曜石黑 Neutral Obsidian Palette C 并落地冷启动首帧防浅色闪屏（原生 `backgroundColor` + preload `--pioneer-initial-theme=` + 零特异性 first-paint CSS）；PR #179 增加 `forced-colors.css` 高对比度层与 200% DPI CSS 修正。**已审阅深色视觉回归基线仍开放于 #167；物理真机人工验收仍开放于 #172。**
- **M5-A 采集导出**：主进程与 CLI 入口（`pnpm experiment:export`）把真实 journal / 事件流脱敏导出为采集包（#131，PR #148）；PR #181（#171）加固运行时中文诊断、零泄漏脱敏与受控导出演练/回归测试，不替代真实 Provider 实验；**不是检查器里的对比实验预览 UI**。

---

## 3. 逐模块迁移对照表（2026-12-25）

### 3.1 全局外壳、侧栏与导航

| V22 设计项 | 展览 Demo 参照 | 工程构建现状 | 状态 | 归属 / 备注 |
| --- | --- | --- | --- | --- |
| 左侧 284px 工作区与线程侧栏（`#F1F0EB`） | `exhibition/Sidebar.tsx` | 组件仍名为 `SessionTabStrip.tsx`，实际渲染 V22 284px 左侧栏（`session-tabs.css`），支持 `Ctrl+B` 收起与展开浮钮 | `已实现（真实数据）` | #142（PR #150） |
| 单窗口后退/前进历史栈（`Alt+←/→`）与 `Alt+0` 主页 | `exhibition/engine/reducer.ts`、`Sidebar.tsx` | `navigation-history.ts` 与 `App.tsx` 已接线，`Alt+0` / `Alt+←` / `Alt+→` 真实导航 | `已实现（真实数据）` | #141（PR #147） |
| 线程 Triage 三态分拣（进行中 / 已暂缓 / 已收尾）+ 一步撤回 | `exhibition/Sidebar.tsx`、`reducer.ts` | `triage.ts`、`session-workspace-reducer.ts` 与 v9 持久化已落地；撤回条真实可用 | `已实现（真实数据）` | #141（PR #147）；Contract / Real E2E 覆盖 |
| 侧栏线程搜索 + 混排/按工作区分组 | `exhibition/Sidebar.tsx` | `SessionTabStrip.tsx` 已实现搜索、混排/分组与已收尾分页 | `已实现（真实数据）` | #142 / #162 |
| 独立多窗口（`Shift+点击` / `Ctrl+Shift+N`，上限 8 窗） | `main/exhibition/windows.ts`、`window-protocol.ts` | 工程构建只有单主窗口；多窗口 IPC 仅在展览入口注册 | `未实现（不迁入或后续）` | 后续按需评估 |
| 左下角「展台工作区」控制与输出节奏 | `exhibition/Sidebar.tsx` | 工程构建严格隔离（`pnpm exhibition:verify` 守卫） | `展览专属` | 保持隔离 |

### 3.2 工作区首页（Home）

| V22 设计项 | 展览 Demo 参照 | 工程构建现状 | 状态 | 归属 / 备注 |
| --- | --- | --- | --- | --- |
| 抬头（丁香灰紫眉标点 + Serif 30px 问候 + 统一搜索） | `exhibition/Home.tsx` | `ProjectLibrary.tsx` 已迁入 V22 眉标、问候、统一搜索与真实目录/会话过滤 | `已实现（真实数据）` | #142（PR #150） |
| 「此刻待处理」单行优先条 | `exhibition/Home.tsx` | `ProjectLibrary.tsx` 接入真实待处理聚合（由 `buildPrioritizedInbox` 驱动） | `已实现（真实数据）` | #142 / #157 |
| 居中快速发起任务栏（工作区下拉 + 输入框 + Enter） | `exhibition/Home.tsx` | `v22-quick-launch` 已接入真实工作区目录并创建真实会话；PR #175（#168）移除重复首页输入并保留真实快速发起 | `已实现（真实数据）` | #142 / #162；#168（PR #175）已完成 |
| 书封质感海报墙（`3:4` 书封 + 线稿版画 + `-4deg` 丁香灰紫印章） | `exhibition/Home.tsx` (`Cover`, `Plate`) | `ProjectPoster.tsx` 已使用 `V22_COVER_TINT`、版画 `V22CoverPlate`、`v22-cover__seal` 与真实目录/置顶/只读/不可用态；PR #175（#168）清理旧 v5 徽标与冗余工具行 | `已实现（真实数据）` | #142 / #150 / #158；#168（PR #175）已完成 |
| 3 枚预置场景胶囊（`PLAY_SCENARIO`） | `exhibition/Home.tsx`、`scenarios.ts` | 严禁进入工程构建 | `展览专属` | 保持隔离 |

### 3.3 线程顶栏、对话流与就地授权

| V22 设计项 | 展览 Demo 参照 | 工程构建现状 | 状态 | 归属 / 备注 |
| --- | --- | --- | --- | --- |
| 44px 线程顶栏（面包屑/内联重命名/分叉胶囊/环境/状态/工具） | `exhibition/Thread.tsx` | `SessionWorkbench.tsx` + `SessionTitle.tsx` 已迁入 V22 顶栏、分叉胶囊、环境与运行状态 | `部分实现（残余）` | #143（PR #151）；部分顶栏信息按 V22 响应式断点简化 |
| 760px 对话流（6 种 Block、流式输出、文件芯片、回底胶囊） | `exhibition/Conversation.tsx` | `Conversation.tsx` 已有真实流式输出、文件芯片、智能滚动跟随与「回底」胶囊；对话块种类少于展览 Demo | `部分实现（残余）` | #143（PR #151）；不伪造展览 Block 类型 |
| 就地权限卡（四行事实表 + `Y/S/N/Esc` + 折叠态） | `exhibition/Conversation.tsx` (`Approval`) | `Conversation.tsx` 已实现真实写入授权卡：`允许本次 [Y]` / `拒绝 [N]` / `Esc`、四行事实表与折叠结果；**没有会话级 `S` 授权**，仅单次运行生效 | `部分实现（残余）` | #143（PR #151）；`PermissionCard.tsx` 仍为设置页设计预览 |
| 空线程 Hazel 静默插画 + 起手建议 | `exhibition/Conversation.tsx` (`Empty`) | `HazelCompanion.tsx` 与 V22 空线程欢迎语已接入；PR #175（#168）清理旧版徽标与冗余工具行，但 V22 起手建议卡片仍未迁入 | `部分实现（残余）` | #143 / #168（PR #175）；装饰仍为单次静默、不可点击 |
| 底部 20px 悬浮 Composer（`/` 12 命令、`@` 上下文、环形占用计、运行中排队与停止） | `exhibition/Composer.tsx` | `Conversation.tsx` 已实现悬浮 Composer、`/` 9 条工程命令（`/自动` `/终端` `/验收` 明确排除）、`@` 引用、上下文环形计与停止按钮；PR #175 增加圆角 `.composer.v22-composer` 焦点环与 inset textarea；**运行中消息排队未实现** | `部分实现（残余）` | #143 / #158 / #162 / #168；工程安全起点不含自动写 |

### 3.4 右侧检查器（5 个真实 Surface）与底部受限终端

| V22 设计项 | 展览 Demo 参照 | 工程构建现状 | 状态 | 归属 / 备注 |
| --- | --- | --- | --- | --- |
| 单一右侧可调宽/可最大化/窄窗转 Sheet 检查器（默认 440px） | `exhibition/Inspector.tsx`、`Thread.tsx` | `DockSurface.tsx` 已有 V22 检查器标签栏、`+` 面板菜单、最大化与收起，宽度由 dock 比例/拖拽控制；**`isInspectorSheetMode` 只定义于 `inspector-state.ts`，未接入 `DockSurface`**；窄窗走紧凑折叠菜单而非 Sheet；未提供独立 440px 默认宽度与 340–680px 键盘步进 | `部分实现（残余）` | #144（PR #153）；见 `inspector-state.ts` / `inspector-ui-store.ts` |
| `改动 Diff`（文件折叠、行内/并排、隐藏测试） | `exhibition/Inspector.tsx` (`DiffPanel`) | `AgentChanges.tsx` 基于真实 journal 渲染只读 hunk diff，支持行内/并排切换、隐藏测试、复制路径；无「一键应用」；PR #179 补 200% DPI 吸顶工具栏 CSS | `已实现（真实数据）` | #144 / #162 / #169；#179 补 200% DPI CSS（真机人工验收 #172） |
| `预览`（真实文件结果审阅） | `exhibition/Inspector.tsx` (`Preview`) | `RunOutputs.tsx` 对真实 `edit_file` 结果做写后读回审阅（当前文件、记录结果、无伪造验收）；**没有 M5-A 对比实验表/柱状图预览** | `已实现（真实数据）` | #143 / #144；#131 导出为 CLI / 主进程入口（PR #148） |
| `上下文`（占用条 + 三组列表与切换） | `exhibition/Inspector.tsx` (`Context`) | `RunContextPanel` 已展示真实上下文占用条、外发材料清单（SHA-256 / 状态）与本次授权摘要；V22 三组列表（已加入/建议加入/已移出）未完全对齐 | `部分实现（残余）` | #144 |
| `运行日志`（等宽三列结构化日志） | `exhibition/Inspector.tsx` (`Logs`) | `RunDetailPanels.tsx` 的 `RunLogPanel` 基于真实运行事件日志与 V22 排版 | `已实现（真实数据）` | #144 |
| `能力与授权`（能力边界清单 + 已签发 Grant 列表） | `exhibition/Inspector.tsx` (`Caps`) | `RunCapabilitiesPanel` 展示真实能力边界（只读工具、单文件写入、执行环境未启用）与运行调用；**没有会话级/长期 Grant 列表与撤销** | `部分实现（残余）` | #144；仅单次运行 Grant |
| `验收交付`（已应用→验收→交付三段门禁） | `exhibition/Inspector.tsx` (`Deliver`) | 工程构建没有真实后端验收/交付状态机，`/验收` 命令亦被排除；不得伪造验收或交付状态 | `未实现（不迁入或后续）` | 待真实执行验证链路后再评估 |
| 底部受限终端抽屉（`#151A23`、`Ctrl+J`） | `exhibition/Terminal.tsx` | 工程构建默认不开放命令执行（遵循 `PLAN.md` 红线），无终端抽屉，`/终端` 命令被排除 | `未实现（不迁入或后续）` | 默认不启用 |

### 3.5 全局覆盖层、设置、Token 与视觉回归

| V22 设计项 | 展览 Demo 参照 | 工程构建现状 | 状态 | 归属 / 备注 |
| --- | --- | --- | --- | --- |
| 命令面板（`Ctrl+K`）与收件箱浮层 | `exhibition/Overlays.tsx` | `V22Overlays.tsx` 已实现真实命令面板、收件箱浮层与 Toast；命令分组、焦点回退与 ARIA 已打磨；PR #178 补 IME Esc 与收件箱焦点进入/回退，PR #179 补 200% DPI 收件箱最大高度修正 | `已实现（真实数据）` | #144 / #162 / #169；PR #178 / #179（真机人工验收 #172） |
| 设置弹窗（`Alt+,`） | `exhibition/Overlays.tsx` | `SettingsView.tsx` 是**工作区页面**而非 V22 模态弹窗；`Alt+,` 导航到设置页；6 项偏好（含主题）与坏档恢复真实持久化；PR #181（#171）增加运行时中文执行器诊断与安全回退提示 | `部分实现（残余）` | #144 / #171（PR #181）；保留页面形态 |
| 通知 Toast | `exhibition/Overlays.tsx` | `Toasts` 已接入真实事件、4.5s 自动消失、焦点与关闭规则 | `已实现（真实数据）` | #144 |
| 深色模式（`DARK-MODE.md`） | 展览参考色板 | PR #166 落地 `dark-theme.css` 覆盖层、`preferences.theme` 持久化与旧设置迁移；PR #174 采纳中性曜石黑 Neutral Obsidian Palette C 并落地冷启动首帧防浅色闪屏（原生 `backgroundColor` + preload `--pioneer-initial-theme=` + 零特异性 first-paint CSS）；PR #179 落地 `forced-colors.css` 高对比度层与 200% DPI CSS 修正；**已审阅深色视觉回归基线仍开放 #167，物理真机人工验收 #172 未完成** | `部分实现（残余）` | #164/#165（PR #166）、#167（PR #174）、#179（PR #179）；开放 #167 / #172 |
| V22 完整色彩/圆角/书封/印章 Token（含 `#B4A6BF`） | `exhibition-make.css`、`design-tokens.json` | `design/tokens/pioneer.tokens.json` 已迁入 **72 个 V22 DTCG token**（含 `rail`、`seal`、`seal-highlight`、书封四色与暗色终端色板），对比度测试通过 | `已实现（真实数据）` | #129（PR #146） |
| 品牌 `Mark`、60 枚图标与书封版画 | `exhibition/ui.tsx`、`exhibition-make.css` | `V22Primitives.tsx` 已提供 V22 图标、Mark、书封四色与线稿版画；PR #175（#168）刷新 `design/sync/component-mappings.json` 的映射源 blob；仍是 S0 轻量索引，12 主题资产池与 6 个 SVG 哈希未迁移 | `部分实现（残余）` | #144 / #168（PR #175）；组件映射 / 资产池另案 |
| 焦点环（双层 `2px paper + 3.5px navy 70%`） | `exhibition-make.css` `.pi-focus` | PR #175 为圆角 `.composer.v22-composer` 增加焦点环；其余控件仍使用 `outline: 2px solid var(--pioneer-focus)`，未完全改为 V22 双层焦点环 | `部分实现（残余）` | #168（PR #175）；视觉对齐后续处理 |
| Windows 视觉回归基线（`pnpm test:visual`） | `docs/design/pioneer-v22/screenshots/` | 已审阅的 4 份浅色基线经 PR #175（#168）刷新：`conversation-1440/900/640.png` + `long-text-focus-reduced-motion.png`；**深色基线仍开放 #167** | `部分实现（残余）` | #145（PR #155）→ #168（PR #175）；深色基线 #167 |
| Windows 高对比度（`forced-colors`）与 200% DPI CSS | DESIGN-SYSTEM §9.2、[issue172-windows-manual-qa.md](../../testing/issue172-windows-manual-qa.md) | PR #179 新增 `forced-colors.css` 覆盖层与 200% DPI 收件箱 / 检查器吸顶工具栏 CSS 修正；空白人工 QA 模板已提交但未填写 | `部分实现（残余）` | PR #179；物理真机人工验收仍开放 #172，不得以自动测试替代 |

---

## 4. 当前开放项与明确未实现边界

### M5 开放工单（4 项）

1. [#167](https://github.com/OasisViridis/Pioneer/issues/167)：已审阅深色视觉回归基线（PR #174 已落地冷启动首帧防浅色闪屏与 Neutral Obsidian Palette C）。
2. [#172](https://github.com/OasisViridis/Pioneer/issues/172)：Windows 真机 200% DPI、高对比度、真实中文输入法与深色模式人工验收（承接 #145；PR #179 已落地 CSS 与空白模板 [issue172-windows-manual-qa.md](../../testing/issue172-windows-manual-qa.md)，真机人工验收未完成）。
3. [#132](https://github.com/OasisViridis/Pioneer/issues/132)：真实 Provider 对比实验，当前 `NOT_RUN`，等待授权；见 [real-pilot-status](../../experiments/m5a/real-pilot-status.md)。
4. [#133](https://github.com/OasisViridis/Pioneer/issues/133)：论文撰写、终版代码封版与答辩归档（M5/M6）。

### 明确未实现或边界外

- 模拟 / 真实 Git 工作树客户端与提交：未实现。
- 真实受限终端与命令执行：未实现，工程构建默认关闭。
- 验收交付状态机：未实现，不伪造通过或交付状态。
- 托盘常驻：未实现（`trayAvailable: () => false`）。
- 工程构建独立多窗口：未实现（仅展览构建）。
- 会话级 `S` 授权 / 长期 Grant：未实现；写入授权仅单次运行。
- Composer 运行中消息排队：未实现。
- 检查器 M5-A 对比实验预览 UI：未实现；M5-A 导出是 CLI / 主进程入口。
- 自由停靠工作区 / 多层递归分栏树：不在当前范围。
