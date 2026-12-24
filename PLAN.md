# Pioneer 开发计划

> 唯一主计划 · 更新于 2026-12-24（M4 已完成，进入 M5 工程打磨与论文准备）
> 毕业设计课题：**基于TypeScript的模块化智能体交互系统设计与实现**
> 源码在 [apps/desktop](apps/desktop/)；术语见 [GLOSSARY](GLOSSARY.md)；关键决策见 [docs/adr](docs/adr/)；当前视觉与交互基线见 [Pioneer V22](docs/design/pioneer-v22/README.md)。

---

## 一、阶段节点总览

| 日期 | 要发生的事 | 负责 | 状态 |
| :--- | :--- | :--- | :--- |
| **2026.12.03 – 12.12** | M3 展览冲刺、导师审核、90×180 展板打印、现场布展与交叉盲评 | 人 + Agent | **已完成** |
| **2026.12.15** | 展览收尾：正式采纳 12-08 定稿展览 Demo 为 Pioneer V22 视觉基线并补齐完整设计规范 | 人 + Agent | **已完成** |
| **2026.12 下旬 – 2027.01** | **M4 撤展转实装**：工程卫生清理、V22 生产 Token 与核心界面迁移、真实对话/权限链实装、Windows 安装包验收、M5-A 采集导出 | 人 + Agent | **已完成（2026-12-15）** |
| **2026.12 下旬 – 2027.03** | **M5 工程打磨、真实对比实验与论文初稿**：V22 工程界面打磨收尾、真实 Provider 同模型对照实验、论文图表与核心章节撰写 | 人 + Agent | **进行中（当前）** |
| **2027.04 – 06** | **M6 终版封版与答辩归档**：论文定稿、终版答辩演示视频、代码与实验数据完整归档 | 人 + Agent | 待开始 |

---

## 二、M1–M6 阶段总表

> 统一只用 `M1–M6` 一套编号，不再使用旧的 `P0–P5`。正式里程碑状态以 [ROADMAP](themasterplan/ROADMAP.md) 为准。

| 阶段 | 时间窗口 | 核心目标 | 状态 |
| :--- | :--- | :--- | :--- |
| **M1** | 2026.09 | 定题、开题汇报与早期交互原型（含 210 项 Prototype Tests） | 已完成 |
| **M1.5** | 2026.09 | 仓库规范、测试分层与基础工程门禁 | 已完成 |
| **M2** | 2026.10 – 11 | Electron 只读桌面底座（海报墙、会话标签、窄 preload、Real E2E） | 已完成 |
| **M3** | 2026.12.03 – 12.12 | 展览冲刺与正式布展：V22 离线可交互 Demo、1080p 无声演示视频、90×180 展板与双二维码 | **已完成** |
| **M4** | **2026.12 下旬 – 2027.01** | **撤展转实装**：清理工作树、按 V22 视觉基线迁移生产 Token 与核心界面、真实对话/权限链实装、安装包验收与 M5-A 导出入口 | **已完成（2026-12-15）** |
| **M5** | 2026.12 下旬 – 2027.03 | V22 工程打磨收尾、用真实模型跑完 Harness 对比实验，写完毕业论文初稿 | **进行中** |
| **M6** | 2027.04 – 05（6 月缓冲） | 终版代码封版、论文定稿、答辩视频与完整归档 | 待开始 |

---

## 三、M3 展览交付归档摘要（已完成）

2026-12-10 至 12-12 毕业设计展与匿名交叉盲评已顺利结束。按 [ADR-0001](docs/adr/0001-exhibition-offline-demo-mode.md) 交付的离线可交互 Demo 已正式采纳为 Pioneer 全新视觉与交互基线；完整归档与隐私红线见 [docs/exhibition/README.md](docs/exhibition/README.md)：

- **V22 视觉与交互基线定稿**：2026-12-08 定稿展览 Demo（左侧栏 + 书封海报墙 + 丁香灰紫印章 `#B4A6BF` + 就地权限卡 + 6 面板检查器 + 独立多窗口），规范体系已补齐于 [docs/design/pioneer-v22/](docs/design/pioneer-v22/README.md)（含 `DESIGN-SYSTEM.md`、`PRODUCT-SPEC.md`、`SCREEN-MAP.md`、`IMPLEMENTATION-MATRIX.md`、参考 Token 与 11 张 1440×900 权威截图）。
- **展板与演示物料归档**：学院模板展板送审源与屏幕版归档于 [docs/exhibition/boards/](docs/exhibition/README.md)，原始设计归档于 [docs/archive/exhibition-board-2026-12-05/](docs/archive/exhibition-board-2026-12-05/README.md)。
- **隔离边界保留**：`pnpm exhibition:verify` 隔离校验持续有效，确保展览剧本与模拟数据绝不漏入工程构建。

---

## 四、当前与后续任务骨架（M4 已归档，M5–M6 开放项，截至 2026-12-24）

M5 工程打磨 #156–#158、#160–#162、#164–#165、#169、#170 已通过 PR [#159](https://github.com/OasisViridis/Pioneer/pull/159)、[#163](https://github.com/OasisViridis/Pioneer/pull/163)、[#166](https://github.com/OasisViridis/Pioneer/pull/166)、[#173](https://github.com/OasisViridis/Pioneer/pull/173) 合入；深色模式规范、`dark-theme.css`、主题偏好持久化与原生窗口底色同步已落地（#164/#165）。以下按 [V22 工程迁移矩阵](docs/design/pioneer-v22/IMPLEMENTATION-MATRIX.md) 推进：

### M4 已完成并归档（2026-12-15）

- **[M4] 工程卫生修复与 V22 Token 生产化**（[#129](https://github.com/OasisViridis/Pioneer/issues/129)，PR [#146](https://github.com/OasisViridis/Pioneer/pull/146) / [#155](https://github.com/OasisViridis/Pioneer/pull/155)）：将 V22 新增色板（`rail #F1F0EB`、丁香灰紫 `seal #B4A6BF`、书封四色、暗色终端色板等）迁入 `design/tokens/pioneer.tokens.json`，共 72 个 V22 DTCG token 并补齐对比度断言；刷新 Windows 视觉回归基线（`pnpm test:visual`）。
- **[M4] 核心能力转实装 & V22 工程界面迁移**（[#130](https://github.com/OasisViridis/Pioneer/issues/130)；[#141](https://github.com/OasisViridis/Pioneer/issues/141)–[#145](https://github.com/OasisViridis/Pioneer/issues/145)、[#152](https://github.com/OasisViridis/Pioneer/issues/152)；PR [#147](https://github.com/OasisViridis/Pioneer/pull/147)、[#149](https://github.com/OasisViridis/Pioneer/pull/149)–[#151](https://github.com/OasisViridis/Pioneer/pull/151)、[#153](https://github.com/OasisViridis/Pioneer/pull/153)–[#155](https://github.com/OasisViridis/Pioneer/pull/155)）：会话状态升级为 **v9**（triage 三态与单窗口导航历史，PR [#147](https://github.com/OasisViridis/Pioneer/pull/147)）；工程构建迁入 V22 左侧 284px 侧栏、书封首页、线程工作台、就地权限卡与右侧 5 面板检查器，并完成 Windows 安装包冷启动/只读运行验收（`pnpm acceptance:packaged`）。[#145](https://github.com/OasisViridis/Pioneer/issues/145) 明确把物理 200% DPI 与真实中文输入法人工点验交给开放中的 [#172](https://github.com/OasisViridis/Pioneer/issues/172)。
- **[M4] 实验采集导出入口**（[#131](https://github.com/OasisViridis/Pioneer/issues/131)，PR [#148](https://github.com/OasisViridis/Pioneer/pull/148)）：CLI（`pnpm experiment:export`）与主进程采集导出入口已落地，把真实运行 journal 与事件流脱敏导出为 M5-A 采集包。检查器的「预览」面板对真实文件结果进行写后读回审阅，**没有 M5-A 对比实验预览 UI**。

### 当前与后续开放项（M5–M6）

1. **[M5] 深色模式首帧防闪屏、暗色视觉基线与暗色色板精修**（[#167](https://github.com/OasisViridis/Pioneer/issues/167)）：冷启动首帧防浅色闪屏与深色视觉基线仍待落地。
2. **[M5] 清理空线程旧版徽标与冗余工具行、精简首页双入口并刷新视觉基线**（[#168](https://github.com/OasisViridis/Pioneer/issues/168)）。
3. **[M5] 真实模型运行前自检、实验导出端到端演练与错误诊断文案打磨**（[#171](https://github.com/OasisViridis/Pioneer/issues/171)）：演练采集导出链路的端到端路径。
4. **[M5] Windows 真机 200% DPI、高对比度、真实中文输入法与深色模式人工验收**（[#172](https://github.com/OasisViridis/Pioneer/issues/172)）：承接 [#145](https://github.com/OasisViridis/Pioneer/issues/145) 的真人点验。
5. **[M5] 真实 Provider 对比实验**（[#132](https://github.com/OasisViridis/Pioneer/issues/132)）：当前状态 `NOT_RUN`，在获得真实 Provider 授权后，跑完同模型同任务的 Harness 对比实验并生成论文图表。
6. **[M5/M6] 论文、封版与答辩**（[#133](https://github.com/OasisViridis/Pioneer/issues/133)）：完成论文初稿与终稿、录制终版答辩演示视频、冻结工程与数据归档。

---

## 五、明确不做的事（防发散红线）

- **撤展后默认不碰**：除非导师明确要求，否则继续砍掉 `PNode` 多层递归分栏树、真实命令行沙箱执行（原 #23）、完整 Git 远端客户端与关闭到托盘常驻，把时间集中投入 V22 核心实装、真实对比实验和毕业论文。
- **不以设计稿削弱安全边界**：展览 Demo 的「展台控制」「预置剧本」「模拟终端」「自动写入」不直接迁入工程构建；所有真实写入保持工作区防逃逸、64 KiB 单文件限制与显式授权。
- **数据与隐私边界**：工程构建（Engineering Build）绝不混入演示剧本数据；个人姓名、学号、导师姓名、API Key 绝不提交进 Git 仓库。

---

## 六、日常协作入口

- **发任务 / 看待办**：直接看 GitHub Issues（Milestone + 标签，书写规范见 [docs/agents/issue-tracker.md](docs/agents/issue-tracker.md)）。
- **改代码前看边界**：[V22 设计基线](docs/design/pioneer-v22/README.md)（含 [视觉规范](docs/design/pioneer-v22/DESIGN-SYSTEM.md)、[功能规格](docs/design/pioneer-v22/PRODUCT-SPEC.md)、[迁移矩阵](docs/design/pioneer-v22/IMPLEMENTATION-MATRIX.md)）、[ADR-0001](docs/adr/0001-exhibition-offline-demo-mode.md)（演示与工程构建分离）、[ADR-0002](docs/adr/0002-flat-plan-and-issue-governance.md)（扁平计划规则）。
- **验证命令**：日常门禁跑 `pnpm check`（含设计检查、格式、lint、typecheck、Contract / Prototype / Real E2E 与打包冒烟）与 `pnpm verify:repository`；具体分层见 [TEST_INFRA.md](TEST_INFRA.md)。
