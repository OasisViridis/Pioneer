# Pioneer 开发计划

> 唯一主计划 · 更新于 2026-12-17（M4 已完成合入 `main`，下一阶段进入 M5 真实对比实验与论文初稿）
> 毕业设计课题：**基于TypeScript的模块化智能体交互系统设计与实现**
> 源码在 [apps/desktop](apps/desktop/)；术语见 [GLOSSARY](GLOSSARY.md)；关键决策见 [docs/adr](docs/adr/)；当前视觉与交互基线见 [Pioneer V22](docs/design/pioneer-v22/README.md)。

---

## 一、阶段节点总览

| 日期 | 要发生的事 | 负责 | 状态 |
| :--- | :--- | :--- | :--- |
| **2026.12.03 – 12.12** | M3 展览冲刺、导师审核、90×180 展板打印、现场布展与交叉盲评 | 人 + Agent | **已完成** |
| **2026.12.15** | **M4 撤展转实装**：V22 生产 Token（72 项）与工程界面迁移、会话 Triage v9、M5-A 采集导出、UI 中文文案重写、`windows-2025` 视觉基线刷新与独立安装包冷启动验收 | 人 + Agent | **已完成** |
| **2027.02 – 03** | **M5 真实对比实验与论文初稿**：真实 Provider 同模型对照实验（#132）、论文图表与核心章节撰写 | 人 + Agent | **待开始（下一阶段）** |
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
| **M4** | 2026.12.15 | 撤展转实装：V22 生产 Token 与工程界面迁移、会话 Triage v9、M5-A 导出入口、UI 文案重写、视觉基线刷新与安装包冷启动验收 | **已完成** |
| **M5** | **2027.02 – 03** | **用真实模型跑完 Harness 对比实验，写完毕业论文初稿** | **待开始（下一阶段）** |
| **M6** | 2027.04 – 05（6 月缓冲） | 终版代码封版、论文定稿、答辩视频与完整归档 | 待开始 |

---

## 三、M3 与 M4 已完成归档摘要

- **M3 展览交付归档（2026-12-10 – 12-12）**：按 [ADR-0001](docs/adr/0001-exhibition-offline-demo-mode.md) 交付的离线可交互 Demo 已正式采纳为 [Pioneer V22 设计基线](docs/design/pioneer-v22/README.md)（含 11 张 1440×900 权威截图与完整规范）；展板与物料归档见 [docs/exhibition/README.md](docs/exhibition/README.md)，`pnpm exhibition:verify` 持续守卫构建隔离。
- **M4 工程实装交付（2026-12-15，#129 / #130 / #131 全部合入 `main`）**：生产 Token 升级至 72 项 DTCG Token（含 `rail #F1F0EB`、丁香灰紫 `seal #B4A6BF` 与 14 项 WCAG 对比度断言）；工程构建完成 V22 左侧 284px 分拣侧栏、书封首页、760px 对话流、就地权限卡、悬浮输入器、右侧单一检查器、命令面板/收件箱/设置覆盖层、会话状态 v9（Triage 三态）与全量中文 UI 文案重写；补齐脱敏实验采集导出命令 `pnpm experiment:export`；刷新 `windows-2025` 1440/900/640 视觉基线并跑通 `pnpm acceptance:packaged`（物理显示器 200% DPI 缩放与真机中文 IME 手感留待人类点验）。

---

## 四、后续待办骨架（M5–M6，共 2 项）

1. **[M5] 真实对比实验**（[#132](https://github.com/OasisViridis/Pioneer/issues/132)）：在获得显式 Provider、模型与预算授权后，使用 `pnpm experiment:export` 与 `docs/experiments/m5a/v1/` 冻结方案跑完同模型同任务的 Harness 对比实验并生成论文图表数据。
2. **[M5/M6] 论文、封版与答辩**（[#133](https://github.com/OasisViridis/Pioneer/issues/133)）：完成毕业论文初稿与终稿、录制终版答辩演示视频、冻结代码与实验数据归档。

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
