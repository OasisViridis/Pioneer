# ROADMAP · Pioneer

> 正式里程碑状态表（2026.09 — 2027.06）。具体排期、分工与当前任务只维护在根目录 [PLAN.md](../PLAN.md)。
> 课题：**基于TypeScript的模块化智能体交互系统设计与实现**

| 阶段 | 时间窗口 | 核心目标 | 状态 | 备注 |
| :--- | :--- | :--- | :--- | :--- |
| **M1** | 2026.09 | 定题、开题汇报与早期交互原型 | **COMPLETE** | 冻结原型与 210 项 Prototype Tests 保留为历史基线 |
| **M1.5** | 2026.09 | 仓库规范、测试分层与基础工程门禁 | **COMPLETE** | `pnpm check:m15` 门禁已通过 |
| **M2** | 2026.10 – 11 | Electron 只读桌面底座 | **COMPLETE** | 海报墙、会话标签、窄 preload、Contract 与 Real E2E 已通过 |
| **M3** | 2026.12.03 – 12.12 | 展览冲刺与正式布展（V22 离线 Demo + 视频/展板） | **COMPLETE** | 展览与交叉盲评已结束；12-08 定稿展览 Demo 正式采纳为 [Pioneer V22 视觉基线](../docs/design/pioneer-v22/README.md) 并补齐设计规范 |
| **M4** | 2026.12 下旬 – 2027.01 | 撤展转实装与实验准备 | **COMPLETE** | 2026-12-15 完成（#129–#131、#141–#145、#152；PR #146–#151、#153–#155）；#131 交付时的导出为 CLI / 当时的主进程入口（主进程入口后于 2026-12-29 replatform 移除；当前保留离线 CLI 与库级导出器），检查器无 M5-A 对比预览 UI；#145 的物理 200% DPI / 真实中文 IME 人工点验转入开放 #172 |
| **M5** | 2026.12 下旬 – 2027.03 | 工程打磨、真实对比实验与论文初稿 | **IN PROGRESS** | 工程打磨 #156–#158、#160–#162、#164–#165、#168–#170 已合入（PR #159/#163/#166/#173/#175），#171 经 PR #181 合并；PR #174（实现 #167 的首帧防闪屏与 Neutral Obsidian Palette C）、#176、#178、#179（forced-colors / 200% DPI CSS 与 #172 空白模板）、#180 已合并。另：M5 架构主线已按 Option 2 在分支 `codex/arch-t3code-core-replatform` 完成 T3 Code MIT 核心底座裁剪接入与 Unit R1–R4（独立 `@pioneer/server` + SQLite、鉴权 WS RPC、多驱动注册、V22 桌面瘦壳与 Web 同源 SPA、真实 PTY 终端、Pi 在线 `mcpExtension` ADR-0005 Auto-Review、受护 `GuardedJjVcsDriver` 注册，以及契约测试库 `@t3tools/provider-pi/pioneer` 三槽微内核与 `m5a/v1` 导出器），冻结于 `fb3015f`（测试环境修复 `3ed118d`），待 PR 合入 `main`。注意三槽微内核与库导出器未直接接入在线对话循环；`test:visual` 与 `acceptance:packaged` 旧门禁已退役。仍开放 #167（已审阅视觉基线，需在 V22 + `@pioneer/server` 链路上重立）、#172（物理真机人工 QA，未完成）、#132（真实 Provider 实验仍 `NOT_RUN`）与 #133（论文/封版） |
| **M6** | 2027.04 – 05（6 月缓冲） | 终版封版与答辩归档 | **PENDING** | #133 论文定稿、代码封版、答辩视频与完整归档 |
