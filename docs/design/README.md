# Pioneer 设计文档总入口

> **状态（2026-12-15 展览收尾定稿；2026-12-25 核对）**：[docs/design/pioneer-v22](pioneer-v22/README.md) 已正式采纳 2026-12-08 定稿展览 Demo 为**全新唯一视觉与交互设计基线**，彻底取代 v5，并补齐完整规范体系。本文只做导航与边界说明；设计基线不等于工程实现完成，工程构建已在 M4 按迁移矩阵完成外壳迁移，M5 继续收口已审阅深色视觉基线（#167）与 Windows 真机 200% DPI / 高对比度 / 中文输入法 / 深色模式人工验收（#172）等残余；#132 与 #133 仍开放。

## 1. 当前基线

| 想知道 | 读什么 | 状态 |
| --- | --- | --- |
| 基线总览、边界与维护纪律 | [pioneer-v22/README.md](pioneer-v22/README.md) | **当前基线**（`pioneer-v22-2026-12-15`，采纳展览定稿 Demo） |
| 视觉与组件设计规范（色板/对比度/排版/组件/动效） | [pioneer-v22/DESIGN-SYSTEM.md](pioneer-v22/DESIGN-SYSTEM.md) | **当前视觉规范**（丁香灰紫印章 `#B4A6BF`） |
| 交互与功能设计规格（导航/分拣/状态机/权限/快捷键） | [pioneer-v22/PRODUCT-SPEC.md](pioneer-v22/PRODUCT-SPEC.md) | **当前功能规格** |
| 屏幕清单、对象关系与 11 张 1440×900 权威截图 | [pioneer-v22/SCREEN-MAP.md](pioneer-v22/SCREEN-MAP.md) · [pioneer-v22/screenshots](pioneer-v22/screenshots) | **当前屏幕地图与权威截图** |
| V22 → 工程构建 `apps/desktop` 迁移对照矩阵 | [pioneer-v22/IMPLEMENTATION-MATRIX.md](pioneer-v22/IMPLEMENTATION-MATRIX.md) | **现行迁移对照**（2026-12-25 核对；M4 已落地，M5 残余见开放 Issue） |
| 参考 Token 与完整性校验清单 | [pioneer-v22/design-tokens.json](pioneer-v22/design-tokens.json) · [design-tokens.css](pioneer-v22/design-tokens.css) · [manifest.json](pioneer-v22/manifest.json) | **设计参考值与 SHA-256 证据**，非生产 token |
| V22 展览 Demo 源码参照 | [apps/desktop/src/renderer/exhibition](../../apps/desktop/src/renderer/exhibition) · [exhibition-make.css](../../apps/desktop/src/renderer/exhibition/styles/exhibition-make.css) | **视觉与交互实现参照**（工程构建已于 M4 完成外壳迁移） |
| 局部未合入概念参考 | [v22-review-orchestration.png](pioneer-v22/reference/v22-review-orchestration.png) | 仅作「评审编排 / 子代理调度」单组件概念参考 |
| v5 历史基线 | [pioneer-v5/README.md](pioneer-v5/README.md) | 历史证据；不再是当前入口 |
| v5 功能规格与视觉规范 | [PIONEER-V5-PRODUCT-SPEC.md](PIONEER-V5-PRODUCT-SPEC.md)、[DESIGN-SYSTEM.md](DESIGN-SYSTEM.md) | v5 时期历史归档；不决定新界面 |
| v5 实现审计 | [pioneer-v5/IMPLEMENTATION-MATRIX.md](pioneer-v5/IMPLEMENTATION-MATRIX.md) | 历史审计（2026-11-29 基线） |

当前实现状态以 `apps/desktop`、[V22 基线](pioneer-v22/README.md)、[TEST_INFRA.md](../../TEST_INFRA.md) 与 [ROADMAP.md](../../themasterplan/ROADMAP.md) 为准。v5 UI 实施票（[#97](https://github.com/OasisViridis/Pioneer/issues/97)、[#99](https://github.com/OasisViridis/Pioneer/issues/99)、[#98](https://github.com/OasisViridis/Pioneer/issues/98)、[#101](https://github.com/OasisViridis/Pioneer/issues/101)、[#100](https://github.com/OasisViridis/Pioneer/issues/100)）与文档对齐跟踪 [#96](https://github.com/OasisViridis/Pioneer/issues/96) 均为 v5 时期记录，不再代表当前设计目标。

## 2. 生产 token 与组件映射

- 唯一生产输入仍是 [design/tokens/pioneer.tokens.json](../../design/tokens/pioneer.tokens.json)，运行时 `tokens.css` 由 `pnpm tokens:build` 生成。
- 组件索引与验收记录在 [design/sync](../../design/sync)（[映射验收](../../design/sync/mapping-acceptance.md)），历史交付在 [design/deliveries](../../design/deliveries)。
- 生产 token 已从 v5 基础色板迁入 **72 个 V22 DTCG token**（[#129](https://github.com/OasisViridis/Pioneer/issues/129) / PR [#146](https://github.com/OasisViridis/Pioneer/pull/146)，含 `rail`、`seal #B4A6BF`、书封四色与暗色终端色板）；深色模式通过独立 `dark-theme.css` 覆盖层与主题偏好持久化落地（#164/#165，PR [#166](https://github.com/OasisViridis/Pioneer/pull/166)），并在 PR #174 采纳中性曜石黑 Palette C 与冷启动首帧防浅色闪屏；Windows 高对比度 `forced-colors.css` 与 200% DPI CSS 修正在 PR #179 落地，真机人工验收 #172 仍开放。
- 组件映射索引 [component-mappings.json](../../design/sync/component-mappings.json) 仍是 S0 轻量索引（#35，`officialCodeConnectPublished: false`；#168 的 PR #175 刷新了映射源 blob 哈希）；12 主题资产池、6 个 SVG 哈希与组件 adoption **尚未迁移**，迁移需要单独提案、对比度与视觉基线更新、新票与人类审批。
- 不要为了“对齐 V22 截图”或任何旧截图手改生产 token、映射 JSON 或运行时 CSS；设计与实现分开记录。

## 3. 历史与证据（不删除、不覆盖）

| 时期 | 入口 | 现值 |
| --- | --- | --- |
| v5（2026-11-29 – 2026-12-06） | [pioneer-v5](pioneer-v5/README.md)、[功能规格](PIONEER-V5-PRODUCT-SPEC.md)、[视觉规范](DESIGN-SYSTEM.md) | 被 V22 直接取代；只作历史证据，不再决定新界面 |
| F9 / `925:3` | [F9 写回记录](figma-make-f9-writeback-2026-10-02.md)、[Make 交接](figma-archive-make-handoff-2026-10-01.md) | 历史设计证据；不再决定新界面 |
| Hazel v3.2 | [hazel-v3/README.md](hazel-v3/README.md) | 历史设计包与资产证据 |
| v2 / Wonderwall | [WONDERWALL-DESIGN-SPEC.md](WONDERWALL-DESIGN-SPEC.md)、[workbench-product-spec.md](workbench-product-spec.md)、[design-specs/README.md](../../design-specs/README.md) | 已归档的旧规范 |
| design reset | [design-reset-handoff.md](design-reset-handoff.md)、[development-reset.md](development-reset.md) | 历史重建与验收记录 |
| S0–S3 | [S0 研究交付](../research/design-sync-s0/README.md)、[design/README.md](../../design/README.md) | 设计同步研究/交付证据；生产 token 已按 V22 迁移，组件映射仍是 S0 轻量索引 |
| design deliveries | [design/deliveries](../../design/deliveries) | S1–S3 时期的交付 JSON，历史证据 |
| 旧规范样例 | [design-specs/README.md](../../design-specs/README.md) | Wonderwall-Pi / Apple 蓝旧规范，已归档 |
| 旧 Figma 桥接 | [figma-bridge/README.md](../../figma-bridge/README.md) | Wonderwall-Pi 时期工具，已弃用 |

旧文档顶部的历史横幅指向 v5 或更早基线时，正文仍保留原日期、原结论与证据；存在历史文件不等于它仍是当前规范。当前规范统一指向 V22。

## 4. 推荐阅读顺序

1. [pioneer-v22/README.md](pioneer-v22/README.md) — 先确认基线、边界与规范索引。
2. [pioneer-v22/DESIGN-SYSTEM.md](pioneer-v22/DESIGN-SYSTEM.md) — 掌握色彩（含丁香灰紫印章 `#B4A6BF`）、排版、圆角、组件与动效规范。
3. [pioneer-v22/PRODUCT-SPEC.md](pioneer-v22/PRODUCT-SPEC.md) — 掌握导航历史、三态分拣、10 态运行机、权限卡与快捷键行为。
4. [pioneer-v22/SCREEN-MAP.md](pioneer-v22/SCREEN-MAP.md) 与 [pioneer-v22/screenshots](pioneer-v22/screenshots) — 对照 11 张 1440×900 权威截图。
5. [pioneer-v22/IMPLEMENTATION-MATRIX.md](pioneer-v22/IMPLEMENTATION-MATRIX.md) — 核对工程构建迁移现状与 M5 残余。
6. 实现前读 [design/README.md](../../design/README.md) 与 [TEST_INFRA.md](../../TEST_INFRA.md)，确认生产 token 管线与验证层级。
7. 需要追溯历史时再读 [pioneer-v5](pioneer-v5/README.md)；v5 与 12-05 旧展板截图只作历史证据，不作当前基线。

## 5. 设计 ≠ 实现

- V22 与 v5 原型里的执行器、文件系统、Git、终端、模型、GitHub、托盘与桌面均为模拟；设计稿不授予真实能力，也不扩大权限。
- “设计已含”不等于“已经实现”。任何“已实现/已通过”必须指向真实事件、代码与测试；截图、Make 原型和静态示例不能充当运行证据。
- 关闭、停止、验收、交付、发布分别表达；不得用同一成功态掩盖差异。
- 冲突时，真实运行契约、安全边界与权限合同优先于设计稿。现行设计/功能以 V22 为准，生产 token 仍以 `design/tokens` 为准。
