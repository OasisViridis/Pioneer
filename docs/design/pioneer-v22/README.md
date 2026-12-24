# Pioneer V22 · 当前设计基线

> **状态：正式采纳为全新视觉与交互基线（2026-12-15 展览收尾定稿）**
> **基线 ID：** `pioneer-v22-2026-12-15`（源自 2026-12-08 展览定稿桌面 Demo，丁香灰紫印章 `#B4A6BF`）
> **规范体系：** [视觉与组件规范](DESIGN-SYSTEM.md) · [交互与功能规格](PRODUCT-SPEC.md) · [屏幕地图](SCREEN-MAP.md) · [工程迁移矩阵](IMPLEMENTATION-MATRIX.md)
> **参考 Token 与证据：** [design-tokens.json](design-tokens.json) · [design-tokens.css](design-tokens.css) · [manifest.json](manifest.json) · [1440×900 权威截图](screenshots/)
> **源码参照：** [apps/desktop/src/renderer/exhibition](../../../apps/desktop/src/renderer/exhibition) · [exhibition-make.css](../../../apps/desktop/src/renderer/exhibition/styles/exhibition-make.css)

## 1. 这份基线是什么

2026-12-10 至 12-12 毕业设计展结束后，Pioneer 正式采纳**2026-12-08 定稿的展览可交互 Demo** 作为项目全新的**唯一前端视觉与交互设计基线**，并在此目录补齐完整设计规范。

**V22 彻底取代 Pioneer v5。** v5（`pioneer-v5-2026-11-29`）、F9/`925:3`、Hazel v3.2 与 Wonderwall 旧规范仅保留为历史证据，**禁止再作为当前设计入口、实现目标或交付依据**。

本基线描述的是**设计目标与视觉权威**，不是工程构建的运行证明：

- **展览构建**（`apps/desktop/src/renderer/exhibition/`）完整呈现了 V22 视觉与交互形态，但其执行器、模型列表、文件系统、Git、终端与验收交付均为离线模拟。
- **工程构建**（`apps/desktop/src/renderer/`）已在 M4 按 [IMPLEMENTATION-MATRIX.md](IMPLEMENTATION-MATRIX.md) 完成 V22 外壳迁移（284px 左侧栏、书封首页、线程工作台与右侧 5 面板检查器）；M5 已落地冷启动首帧防浅色闪屏与中性曜石黑 Palette C（PR #174）、`forced-colors.css` 高对比度层与 200% DPI CSS 修正（PR #179）；仍开放已审阅深色视觉回归基线（#167）与 Windows 真机 200% DPI / 高对比度 / 真实中文输入法 / 深色模式人工验收（#172）。验收交付、终端抽屉、独立多窗口与托盘仍未实现。
- 真实能力、安全边界与验证层级始终以 `apps/desktop`、[README.md](../../../README.md) 与 [TEST_INFRA.md](../../../TEST_INFRA.md) 为准。

## 2. 规范文档索引

| 想知道 | 读什么 |
| --- | --- |
| 色彩（含丁香灰紫 `#B4A6BF` 对比度审计）、字体、圆角、阴影、Z-Index、60 图标、组件与动效 | [DESIGN-SYSTEM.md](DESIGN-SYSTEM.md) |
| 深色模式中性曜石黑权威色板（Neutral Obsidian Palette C：`#111113` / `#18181B` / `#0B0B0C` / `#202024`）、4 暗色书封、25 组 WCAG 2.2 对比度与默认浅色保障 | [DARK-MODE.md](DARK-MODE.md) |
| 信息架构、导航历史、Triage 分拣、10 态运行机、就地授权、`/*` / `@`、6 检查器面板与快捷键 | [PRODUCT-SPEC.md](PRODUCT-SPEC.md) |
| 全量屏幕对象树与 11 张 1440×900 真实 Electron 权威截图 | [SCREEN-MAP.md](SCREEN-MAP.md) · [screenshots/](screenshots/) |
| V22 各模块 → 工程构建 `apps/desktop` 迁移现状（2026-12-25 核对）与 M5 残余 | [IMPLEMENTATION-MATRIX.md](IMPLEMENTATION-MATRIX.md) |
| 机读设计 Token 与参考 CSS 变量（含终端暗色板、书封四色、布局边界） | [design-tokens.json](design-tokens.json) · [design-tokens.css](design-tokens.css) |
| 基线版本、变更历史与 11 张截图 SHA-256 完整性清单 | [manifest.json](manifest.json) |
| 局部未合入概念参考：评审编排 / 子代理调度 | [reference/v22-review-orchestration.png](reference/v22-review-orchestration.png) |
| 生产 Token 管线与组件映射现状 | [design/tokens/pioneer.tokens.json](../../../design/tokens/pioneer.tokens.json) · [design/README.md](../../../design/README.md) |
| 展览构建隔离与 2026-12 展览归档 | [docs/testing/exhibition-build.md](../../testing/exhibition-build.md) · [docs/exhibition/README.md](../../exhibition/README.md) · [ADR-0001](../../adr/0001-exhibition-offline-demo-mode.md) |

## 3. 核心交互骨架与四条不变量

1. **左侧栏（`284px`）**：工作区与线程侧栏；主导航（`Alt+0`）、线程搜索、混排/按工作区分组、进行中/已暂缓/已收尾三态分拣与一步撤回、底栏设置/命令面板/收件箱/新窗口。
2. **工作区首页**：丁香灰紫印章眉标 + Serif 30px「今天想推进哪一件事？」、此刻待处理条、居中快速发起任务栏、`3:4` 书封质感海报墙（单击进最近线程，`Shift` 点击新窗口打开）。
3. **线程工作台**：44px 顶栏、760px 对话流、6 类对话块、就地权限卡（`Y/S/N/Esc`）、20px 底部悬浮输入器（`/` 12 命令、`@` 引用、环形上下文计）。
4. **右侧检查器（默认 `440px`）**：`改动 Diff / 预览 / 验收交付 / 上下文 / 运行日志 / 能力与授权` 六面板，支持 `340–680px` 调宽、最大化及窄窗 `<460px` 自动切 Sheet。
5. **底部受限终端抽屉（默认 `220px`）**：`#151A23` 暗色层，按需展开（`Ctrl+J`），不改动主对话结构；工程构建默认保持关闭。
6. **覆盖层与独立窗口**：命令面板（`Ctrl+K`）、收件箱浮层、设置弹窗（`Alt+,`）、右下角 Toast；独立窗口上限 8 窗。

**四条交互不变量**：

1. **只有用户动作改变布局。** 结果与授权到达只更新入口与数量，不自动开面板、不切标签、不抢焦点、不滚走。
2. **关闭不是删除，不是停止。** 收起面板、暂缓或收尾线程不销毁数据，也不终止运行。
3. **说不确定，不猜。** 执行、授权、拒绝、停止、应用、验收、交付严格分层表达。
4. **装饰不承担状态。** 书封版画与空线程单次 Hazel 插画不可点击，不传达任何状态。

## 4. 视觉基线速览

| 角色 | 参考值 | 说明 |
| --- | --- | --- |
| 画布 / 纸面 / 侧栏 | `#F6F5F1` / `#FDFCFA` / `#F1F0EB` | 暖纸墨层次与 1px 细边 |
| 主墨 / 次墨 / 控件边 | `#2C3547` / `#64696F` / `#858D92` | `control` 仅用于图标与边界 |
| 藏蓝 / 深藏蓝 | `#333C50` / `#252C3B` | 主按钮、运行态、焦点外环 |
| **丁香灰紫印章** | **`#B4A6BF`**（高光 `#CAC0D3`，文字 `#2C3547`） | 2026-12-08 替换旧朱砂 `#B8492F`；前景必用深墨（5.36:1 AA） |
| 成功 / 授权警示 / 危险 | `#DCE9DF`/`#2F5E45` · `#F1E9DE`/`#5F4A2F` · `#EBDADA`/`#944B59` | 全部满足 WCAG AA |
| 书封四色 | `#DFE6EC` / `#E6E1D4` / `#E3E5E1` / `#ECDFE0` | 配各自深墨与 3px 纸纹 |
| 暗色终端 | `#151A23` | 全量前景对比度 ≥ 5.6:1 |
| 离线字体 | `Noto Sans SC` / `Noto Serif SC` / `Consolas` | 零远程字体依赖 |

完整色板、对比度实测、排版、圆角、阴影、Z-Index、60 图标与组件细节见 [DESIGN-SYSTEM.md](DESIGN-SYSTEM.md)。

## 5. 维护与交付纪律

- V22 基线变更必须先记录来源、日期、理由与影响面，再同步更新本目录全部规范、[manifest.json](manifest.json) 与 [screenshots/](screenshots/)。
- 新界面、新 Issue 与 PR 必须引用本基线与 [IMPLEMENTATION-MATRIX.md](IMPLEMENTATION-MATRIX.md)；**不得再引用 v5 或 12-05 旧展板朱砂截图作为设计依据**。
- 生产 Token 改动必须通过 `design/tokens/pioneer.tokens.json` + `pnpm tokens:build` + 对比度与视觉回归基线同批交付，严禁手改运行时 `tokens.css`。
- 修改设计文档后运行 `pnpm verify:repository` 与 `pnpm design:check`。
