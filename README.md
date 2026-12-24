# Pioneer

[![License: MITNC-1.0](https://img.shields.io/badge/License-MITNC--1.0-red.svg)](https://github.com/the-shop/mitnc/blob/main/LICENSE)

> **基于TypeScript的模块化智能体交互系统设计与实现**（毕业设计课题）

Pioneer 是一个桌面端模块化智能体工作台，工程源码位于 [apps/desktop](apps/desktop/)。它用工作区首页管理本地项目，用左侧栏与线程承载多任务对话，并将上下文、改动对比、运行日志、能力与授权等内容按需展开为右侧检查器。

## 导航入口

- **当前开发计划与排期**：[PLAN.md](PLAN.md)
- **核心术语与建筑边界**：[GLOSSARY.md](GLOSSARY.md) · [docs/adr/](docs/adr/)
- **2026-12 展览归档与收尾**：[docs/exhibition/README.md](docs/exhibition/README.md)
- **里程碑状态表**：[themasterplan/ROADMAP.md](themasterplan/ROADMAP.md)
- **设计基线（V22）**：[docs/design/pioneer-v22/README.md](docs/design/pioneer-v22/README.md) · [视觉规范](docs/design/pioneer-v22/DESIGN-SYSTEM.md) · [交互规格](docs/design/pioneer-v22/PRODUCT-SPEC.md) · [屏幕地图](docs/design/pioneer-v22/SCREEN-MAP.md) · [迁移矩阵](docs/design/pioneer-v22/IMPLEMENTATION-MATRIX.md)
- **测试分层与证据边界**：[TEST_INFRA.md](TEST_INFRA.md)
- **Agent 协作与 Issue 规范**：[AGENTS.md](AGENTS.md) · [docs/agents/issue-tracker.md](docs/agents/issue-tracker.md)

## 技术栈

| 模块 | 选型 |
| :--- | :--- |
| 桌面外壳与打包 | Electron 44 · Electron Forge · Webpack |
| 前端界面 | React 19 · TypeScript 6 · Style Dictionary Tokens |
| 状态与校验 | Zod 4 · 主进程原子会话存储（v9） |
| 智能体内核（工程构建） | `pi-agent-core` / `pi-ai` 1.4.0 |

## 快速开始

环境要求：Node.js `>= 24`、pnpm `11.7.0`（Windows 环境）。

```powershell
# 安装依赖
pnpm install

# 启动桌面端开发模式（工程构建）
pnpm dev

# 启动离线展览演示构建
pnpm exhibition:start
```

## 质量门禁

| 命令 | 验证内容 |
| :--- | :--- |
| `pnpm verify:repository` | 文档规范、相对链接与术语边界校验 |
| `pnpm test:contract` | 共享契约、路径边界、IPC、设置、会话状态 v9、检查器/覆盖层状态、运行时诊断与安全加固单元测试 |
| `pnpm test:prototype` | 冻结的 M1 模拟器 210 项 Prototype Tests（非 Electron 证据） |
| `pnpm test:e2e` | Playwright 启动真实 Electron 走通 V22 外壳、深色冷启动首帧、会话持久化 v9、检查器与运行/写入流程 |
| `pnpm test:visual` | Windows 1440/900/640 浅色像素基线回归（独立 CI 任务；4 份浅色基线经 PR #175 刷新，深色基线待 #167） |
| `pnpm test:experiments` | M5-A 实验导出 / 记录 / 分析 / 冻结工具链的确定性 Node 测试（仅验证工具，不是模型或实验证据） |
| `pnpm experiment:export` | 将一次真实运行的 journal 与事件流脱敏导出为 M5-A 采集包（CLI / 主进程入口） |
| `pnpm acceptance:packaged` | 重新打包并驱动成品 `@pioneer-desktop.exe` 完成一次只读运行（独立于 `pnpm check`） |
| `pnpm check` | 依次执行设计检查、格式、lint、typecheck、三层测试与打包冒烟 |

## 目录结构

```text
apps/desktop/src/
├── main/        Electron 主进程（窗口、存储、扫描、Harness 宿主、展览隔离入口）
├── preload/     contextBridge 暴露的窄接口 window.pioneer
├── renderer/    React 界面（工程构建：V22 左侧栏 / 书封首页 / 线程 / 5 面板检查器；展览构建：V22 离线 Demo）
└── shared/      跨进程共享的 Zod schema、IPC 通道与状态契约
tests/           contract / e2e / prototype / repository / design-sync / experiments
docs/            adr / exhibition / design / agents / testing / archive / experiments / research
```

## 协议

源码遵循 [MIT + NO CLAUDE License (MITNC-1.0)](LICENSE) 协议；离线字体、插画与第三方设计素材保留原作者版权。
