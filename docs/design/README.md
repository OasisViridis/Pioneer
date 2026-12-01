# Pioneer 设计文档总入口

> **状态（2026-11-29 起）**：最新原型 [docs/design/pioneer-v5](pioneer-v5/README.md) 是**绝对设计基线**。本文只做导航与边界说明，不定义新的设计内容；设计基线不等于实现完成；v5 基础色板/字体/圆角已迁移到生产 token，资产池与组件映射仍待后续。

## 1. 当前基线

| 想知道 | 读什么 | 状态 |
| --- | --- | --- |
| 基线来源、范围、迁移决策 | [pioneer-v5/README.md](pioneer-v5/README.md) | 当前基线（Figma Make ZIP，`pioneer-v5-2026-11-29`） |
| 产品定位、屏幕、功能、状态机、交互规则 | [PIONEER-V5-PRODUCT-SPEC.md](PIONEER-V5-PRODUCT-SPEC.md) | 当前功能设计规格 |
| 色彩、字体、组件、动效、无障碍 | [DESIGN-SYSTEM.md](DESIGN-SYSTEM.md) | 当前视觉与组件规范 |
| 屏幕清单与对象关系 | [pioneer-v5/SCREEN-MAP.md](pioneer-v5/SCREEN-MAP.md) | 当前屏幕地图 |
| 设计项 → 当前实现 → Issue | [pioneer-v5/IMPLEMENTATION-MATRIX.md](pioneer-v5/IMPLEMENTATION-MATRIX.md) | 当前实现审计（2026-11-29），含 #97–#101 实施票与 D-01–D-10 决策 |
| 源文件与完整性 | [pioneer-v5/manifest.json](pioneer-v5/manifest.json)、[pioneer-v5/2026-11-29-pioneer-v5-design.zip](pioneer-v5/2026-11-29-pioneer-v5-design.zip) | 设计证据 |
| 设计 token 参考值 | [pioneer-v5/design-tokens.json](pioneer-v5/design-tokens.json)、[pioneer-v5/design-tokens.css](pioneer-v5/design-tokens.css) | **参考值**，不是生产 token |

当前实现状态以 `apps/desktop`、[实现矩阵](pioneer-v5/IMPLEMENTATION-MATRIX.md)、[TEST_INFRA.md](../../TEST_INFRA.md) 与 [ROADMAP.md](../../themasterplan/ROADMAP.md) 为准。v5 UI 实施票为 [#97](https://github.com/OasisViridis/Pioneer/issues/97)（首页/导航）、[#99](https://github.com/OasisViridis/Pioneer/issues/99)（面板）、[#98](https://github.com/OasisViridis/Pioneer/issues/98)（对话/权限）、[#101](https://github.com/OasisViridis/Pioneer/issues/101)（设置）、[#100](https://github.com/OasisViridis/Pioneer/issues/100)（token/资产）；文档对齐跟踪为 [#96](https://github.com/OasisViridis/Pioneer/issues/96)。

## 2. 生产 token 与组件映射

- 唯一生产输入仍是 [design/tokens/pioneer.tokens.json](../../design/tokens/pioneer.tokens.json)，运行时 `tokens.css` 由 `pnpm tokens:build` 生成。
- 组件索引与验收记录在 [design/sync](../../design/sync)（[映射验收](../../design/sync/mapping-acceptance.md)），历史交付在 [design/deliveries](../../design/deliveries)。
- 这些仍是 **F9 / S1 状态**：v5 的 18 色、12 主题与字体差异**尚未迁移**，迁移需要单独提案、对比度与视觉基线更新、新票与人类审批。
- 不要为了“对齐 v5 截图”手改生产 token、映射 JSON 或运行时 CSS；设计与实现分开记录。

## 3. 历史与证据（不删除、不覆盖）

| 时期 | 入口 | 现值 |
| --- | --- | --- |
| F9 / `925:3` | [F9 写回记录](figma-make-f9-writeback-2026-10-02.md)、[Make 交接](figma-archive-make-handoff-2026-10-01.md) | 历史设计证据；不再决定新界面 |
| Hazel v3.2 | [hazel-v3/README.md](hazel-v3/README.md) | 历史设计包与资产证据 |
| v2 / Wonderwall | [WONDERWALL-DESIGN-SPEC.md](WONDERWALL-DESIGN-SPEC.md)、[workbench-product-spec.md](workbench-product-spec.md)、[design-specs/README.md](../../design-specs/README.md) | 已归档的旧规范 |
| design reset | [design-reset-handoff.md](design-reset-handoff.md)、[development-reset.md](development-reset.md) | 历史重建与验收记录 |
| S0–S3 | [S0 研究交付](../research/design-sync-s0/README.md)、[design/README.md](../../design/README.md) | 设计同步研究/交付证据；当前仍是 F9/S1 |
| design deliveries | [design/deliveries](../../design/deliveries) | S1–S3 时期的交付 JSON，历史证据 |
| 旧规范样例 | [design-specs/README.md](../../design-specs/README.md) | Wonderwall-Pi / Apple 蓝旧规范，已归档 |
| 旧 Figma 桥接 | [figma-bridge/README.md](../../figma-bridge/README.md) | Wonderwall-Pi 时期工具，已弃用 |

旧文档顶部的历史横幅指向 v5 后，正文仍保留原日期、原结论与证据；存在历史文件不等于它仍是当前规范。

## 4. 推荐阅读顺序

1. [pioneer-v5/README.md](pioneer-v5/README.md) — 先确认基线、范围与迁移边界。
2. [PIONEER-V5-PRODUCT-SPEC.md](PIONEER-V5-PRODUCT-SPEC.md) — 再读功能行为。
3. [DESIGN-SYSTEM.md](DESIGN-SYSTEM.md) — 然后读视觉与组件。
4. [pioneer-v5/SCREEN-MAP.md](pioneer-v5/SCREEN-MAP.md) — 最后按屏幕对照对象关系。
5. 实现前读 [design/README.md](../../design/README.md) 与 [TEST_INFRA.md](../../TEST_INFRA.md)，确认生产 token 与验证层级。

## 5. 设计 ≠ 实现

- v5 原型里的执行器、文件系统、Git、终端、模型、GitHub、托盘与桌面均为模拟；设计稿不授予真实能力，也不扩大权限。
- “设计已含”不等于“已经实现”。任何“已实现/已通过”必须指向真实事件、代码与测试；截图、Make 原型和静态示例不能充当运行证据。
- 关闭、停止、验收、交付、发布分别表达；不得用同一成功态掩盖差异。
- 冲突时，真实运行契约、安全边界与权限合同优先于设计稿。现行设计/功能以 v5 为准，生产 token 仍以 `design/tokens` 为准。
