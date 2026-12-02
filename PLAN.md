# Pioneer 开发计划

> 唯一主计划 · 更新于 2026-12-03
> 毕业设计课题：**基于TypeScript的模块化智能体交互系统设计与实现**
> 源码在 [apps/desktop](apps/desktop/)；术语见 [GLOSSARY](GLOSSARY.md)；关键决策见 [docs/adr](docs/adr/)。

---

## 一、当前硬节点（一切排期服从这张表）

| 日期 | 要发生的事 | 谁负责 |
| :--- | :--- | :--- |
| **12.03 – 12.06 晚** | 软件离线 DEMO 化、Figma Make 美术大改、1080p 演示视频、90×180 展板定稿并内部彩排 | 人 + Agent |
| **12.07（硬死线）** | 交指导老师审核全部材料（**逾期需自费打印，且评阅只有一次机会**） | 本人 |
| **12.08** | 教研室统一免费打印 90×180 cm 展板 | 教研室 |
| **12.09** | 现场布展（中午 12:00–14:00 或 晚上 18:00–20:00） | 本人 |
| **12.10 – 12.12** | 正式展览与**评阅教师匿名交叉盲评**（占毕设正式成绩一块） | 本人值守 |
| **2027.02 – 06** | 真实对比实验、毕业论文撰写、终版封版与答辩归档 | 人 + Agent |

---

## 二、M1–M6 阶段总表

> 统一只用 `M1–M6` 一套编号，不再使用旧的 `P0–P5`。

| 阶段 | 时间窗口 | 核心目标 | 状态 |
| :--- | :--- | :--- | :--- |
| **M1** | 2026.09 | 定题、开题汇报与早期交互原型（含 210 项 Prototype Tests） | 已完成 |
| **M1.5** | 2026.09 | 仓库规范、测试分层与基础工程门禁 | 已完成 |
| **M2** | 2026.10 – 11 | Electron 只读桌面底座（海报墙、会话标签、窄 preload、Real E2E） | 已完成 |
| **M3** | **2026.12.03 – 12.07** | **展览冲刺**：全离线可交互 DEMO 软件 + 美术大改 + 1080p 演示视频 + 90×180 展板 | **进行中** |
| **M4** | 2026.12 下旬 – 2027.01 | 撤展转实装：核心对话/权限链真实化、Windows 安装包验收、实验导出入口与工程卫生修复 | 待开始 |
| **M5** | 2027.02 – 03 | 用真实模型跑完 Harness 对比实验，写完毕业论文初稿 | 待开始 |
| **M6** | 2027.04 – 05（6 月缓冲） | 终版代码封版、论文定稿、答辩视频与完整归档 | 待开始 |

---

## 三、M3 展览冲刺任务（12.03 – 12.07，共 7 项）

现场无网络、盲评只看操作体验与视觉完成度。按 [ADR-0001](docs/adr/0001-exhibition-offline-demo-mode.md)，展览版软件彻底以**离线可交互 DEMO** 形态运行；所有交付物明细见 [docs/exhibition/README.md](docs/exhibition/README.md)。

1. **重建计划与文档**（[#122](https://github.com/OasisViridis/Pioneer/issues/122)，**已完成**）：落地 `PLAN.md`、2 份 ADR、清洗 `GLOSSARY.md`、归档旧文档与旧展览草稿，清理 GitHub Issue 队列。 *(Agent)*
2. **美术大改**（[#123](https://github.com/OasisViridis/Pioneer/issues/123)）：用 Figma Make 迭代新版视觉，落地应用 `.ico` 图标、演示工作区海报封面、桌宠与空态插画定稿、v5 资产同步。 *(人主控 Figma Make，Agent 接入代码)*
3. **离线演示软件交互**（[#124](https://github.com/OasisViridis/Pioneer/issues/124)）：补齐对话流式气泡、可点击权限卡、8 模块外壳、命令面板 `Ctrl+K` 与收件箱的离线可交互体验，全界面无死链报错。 *(Agent)*
4. **离线演示剧本与展台便携包**（[#125](https://github.com/OasisViridis/Pioneer/issues/125)）：编排 2–3 套高光离线剧本（读项目 → 点权限卡 → 流式改代码 → 看 Diff → 验收交付），配一键重置数据与免联网 Windows 便携包。 *(Agent)*
5. **1080p 演示视频**（[#126](https://github.com/OasisViridis/Pioneer/issues/126)）：2–3 分钟流畅实机录屏，配清晰章节卡与大号中文字幕，确保嘈杂展厅看得清；**不做口语讲解与人声配音**。 *(人 + Agent)*
6. **90×180 cm 学院模板展板**（[#127](https://github.com/OasisViridis/Pioneer/issues/127)）：严格沿用群内 `.ai` 版式，放入精修截图与简介；**姓名、学号、导师姓名与两张 A4 二维码只在本地最终出打印稿时填入，不入 Git 仓库**。 *(人主控合图)*
7. **作品集网页、双二维码实测与 12.6 晚彩排**（[#128](https://github.com/OasisViridis/Pioneer/issues/128)）：更新阿里云作品集/视频链接，手机实测评分码与作品码跳转，12.7 上午交导师审核。 *(本人)*

---

## 四、撤展后任务骨架（M4–M6，共 5 项）

12.12 撤展后再按当时情况细拆，先定大桩：

8. **[M4] 工程卫生修复**（[#129](https://github.com/OasisViridis/Pioneer/issues/129)）：刷新 v5 改动后的 Windows 视觉基线（`pnpm test:visual`），清理积压的旧 worktree 与本地废弃分支。
9. **[M4] 核心能力转实装 & Windows 成品**（[#130](https://github.com/OasisViridis/Pioneer/issues/130)）：把展览演示中的对话流式与权限卡核心链路接回真实 Pi Harness，完成 Windows 独立安装包冷启动/会话恢复验收。
10. **[M4] 实验采集导出入口**（[#131](https://github.com/OasisViridis/Pioneer/issues/131)）：补齐把运行 journal 与事件流一键导出为 `M5-A` 标准采集包的入口。
11. **[M5] 真实对比实验**（[#132](https://github.com/OasisViridis/Pioneer/issues/132)）：在获得真实 Provider 授权后，跑完同模型同任务的 Harness 对比实验并生成论文图表。
12. **[M5/M6] 论文、封版与答辩**（[#133](https://github.com/OasisViridis/Pioneer/issues/133)）：完成论文初稿与终稿、录制终版答辩演示视频、冻结工程与数据归档。

---

## 五、明确不做的事（防发散红线）

- **12.07 前绝对不碰**：现场联网调用真实模型、命令行沙箱执行（原 #23）、任意多层 `PNode` 递归分栏树、关闭到托盘与自绘窗口三点灯、演示视频口语讲解与人声配音。
- **撤展后默认不碰**：除非导师明确要求，否则继续砍掉 `PNode` 多层递归树、受限命令行沙箱、完整 Git 客户端与托盘常驻，把时间全部留给真实对比实验和毕业论文。
- **数据与隐私边界**：工程构建（Engineering Build）绝不混入演示剧本数据；个人姓名、学号、导师姓名、API Key 绝不提交进 Git 仓库。

---

## 六、日常协作入口

- **发任务 / 看待办**：直接看 GitHub Issues（4 个 Milestone + 扁平短卡片，书写规范见 [docs/agents/issue-tracker.md](docs/agents/issue-tracker.md)）。
- **改代码前看边界**：[ADR-0001](docs/adr/0001-exhibition-offline-demo-mode.md)（演示与工程构建分离）、[ADR-0002](docs/adr/0002-flat-plan-and-issue-governance.md)（扁平计划规则）、[v5 设计基线](docs/design/pioneer-v5/README.md)。
- **验证命令**：日常门禁跑 `pnpm check`（含 `verify:repository`、设计校验、lint、typecheck、Contract Tests、Prototype Tests 与 Real E2E）；具体分层见 [TEST_INFRA.md](TEST_INFRA.md)。
