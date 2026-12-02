# Pioneer · 文档导航

## 现役入口

| 找什么                 | 入口                                                                                                                                                                                        |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 里程碑完成状态         | [ROADMAP](../themasterplan/ROADMAP.md)                                                                                                                                                      |
| 当前前沿与后续票       | GitHub [#9](https://github.com/OasisViridis/Pioneer/issues/9) 主地图；[Wayfinder 端到端开发计划](plans/2026-10-10-pioneer-wayfinder-development-plan.md)。P2 于 2026-10-26 合并，当前前沿为 #23→#24，不再以 P3 代称 |
| 设计基线（v5）         | [Pioneer v5](design/pioneer-v5/README.md)、[功能设计规格](design/PIONEER-V5-PRODUCT-SPEC.md)、[屏幕地图](design/pioneer-v5/SCREEN-MAP.md)                                                   |
| 视觉与组件规范         | [DESIGN-SYSTEM](design/DESIGN-SYSTEM.md)                                                                                                                                                    |
| 设计项 → 实现差距      | [实现矩阵](design/pioneer-v5/IMPLEMENTATION-MATRIX.md)；摘要见[功能规格 §18](design/PIONEER-V5-PRODUCT-SPEC.md)                                                                               |
| 长期设计入口           | GitHub [#33](https://github.com/OasisViridis/Pioneer/issues/33)                                                                                                                             |
| v5 实施票              | [#97](https://github.com/OasisViridis/Pioneer/issues/97) 首页/导航、[#99](https://github.com/OasisViridis/Pioneer/issues/99) 面板、[#98](https://github.com/OasisViridis/Pioneer/issues/98) 对话/权限、[#101](https://github.com/OasisViridis/Pioneer/issues/101) 设置、[#100](https://github.com/OasisViridis/Pioneer/issues/100) token/资产、[#96](https://github.com/OasisViridis/Pioneer/issues/96) 文档 |
| 工程实际状态与历史测试 | [证据账本](testing/pioneer-evidence-ledger.md)、[P0 收口](testing/p0-integration-closeout-2026-10-03.md)、[P1 收口](testing/p1-session-closeout-2026-10-03.md)                               |
| 测试怎么分层           | [TEST_INFRA](../TEST_INFRA.md)                                                                                                                                                              |
| Windows 待验项目       | [WC1 人工清单](testing/wc1-windows-manual-2026-10-01.md)                                                                                                                                    |

2026-11-29 核对：`origin/main` 为 `9849378`；本地工作副本 HEAD `b8fc61d` 落后 15 个提交。设计基线、当前 `main`、未整合的本地候选分别判断；设计稿与旧候选的测试通过，不自动证明当前入口已接入。

## 历史与素材

- F9 写回页 `925:3`、[Make F9 原生写回](design/figma-make-f9-writeback-2026-10-02.md)与[冻结源码](design/make/frozen/2026-10-01-f9/README.md)是历史设计证据；当前设计入口是 [v5 基线](design/pioneer-v5/README.md)。
- Hazel v3.2 与 `design/` 中的 v2、v3、v3.1 是历史设计包与资产证据；不要用旧稿重置新基线。
- [历史计划和规格](archive/README.md)：保留迁出的 Superpowers 来源原件，现役版本在 `plans/`、`specs/`。
- [冻结 M1 demos](../demos/README.md) 与 `tests/prototype/` 保持参考和模拟器边界。
- 本地电影、渲染缓存、ThreeUI 来源与 Make 过程截图统一由 [工作区索引](../tmp/WORKSPACE-INDEX.md) 分类；当前 v8 验证见 [10/3 交付记录](testing/cinematic-v8-closeout-2026-10-03.json)。视频是交互展示，不是 Electron / Pi 实现证据。

不为归档移动当前源码、继承候选或素材依赖；不在整理任务中恢复应用开发。
