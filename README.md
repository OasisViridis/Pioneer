# Pioneer

[![License: MITNC-1.0](https://img.shields.io/badge/License-MITNC--1.0-red.svg)](https://github.com/the-shop/mitnc/blob/main/LICENSE)

> **基于TypeScript的模块化智能体交互系统设计与实现**（毕业设计课题）

Pioneer 是一个基于 TypeScript 的模块化智能体交互系统，桌面外壳位于 [apps/desktop](apps/desktop/)，独立控制平面服务端位于 `apps/server/`，同源 Web 端位于 `apps/web/`。界面延续 V22 书封工作区首页、左侧分拣栏、线程对话流、右侧检查器与底部真实终端；后端复用裁剪后的 T3 Code MIT 核心底座（SQLite 事件溯源、多驱动调度、Git 检查点与 ConPTY 终端），在线接入 ADR-0005 Pre-Tool Auto-Review 与受护 `GuardedJjVcsDriver`，并在 `@t3tools/provider-pi/pioneer` 提供经契约测试与冻结实验管线验证的三槽可定制 Pi 微内核及 `m5a/v1` 导出库。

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
| 桌面外壳与打包 | Electron 44 · Electron Forge · Webpack（`--bootstrap-fd 0` 启动 `@pioneer/server`） |
| 控制平面与持久化 | `@pioneer/server`（Effect 4 · Node.js 24 SQLite · WebSocket RPC · ConPTY） |
| 前端界面（桌面 + Web） | React 19 · TypeScript 6 · Webpack 5 + `build.mjs`（`@pioneer/web`）· Style Dictionary V22 Tokens |
| 智能体驱动与扩展 | 在线 ADR-0005 Auto-Review（Pi 扩展）+ 可选 `GuardedJjVcsDriver`；多驱动支持 Claude Code / Codex / Pi / ACP；`@t3tools/provider-pi/pioneer` 3 槽微内核与 `m5a/v1` 导出库 |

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
| `pnpm test:contract` | 桌面壳契约、V22 状态、3 槽 Pi 微内核 + ADR-0005 Auto-Review + `m5a/v1` 导出与真实 `jj` CLI 适配测试 |
| `pnpm test:prototype` | 冻结的 M1 模拟器 210 项 Prototype Tests（非 Electron 证据） |
| `pnpm smoke:server` | 启动真实 `@pioneer/server` 验证鉴权、WS RPC、SQLite、Git 探测与 ConPTY 终端 |
| `pnpm test:e2e` | 构建 `@pioneer/web` + `@pioneer/desktop` 后由 Playwright 启动真实 Electron 对接实时 `@pioneer/server` |
| `pnpm test:experiments` | M5-A 实验导出 / 记录 / 分析 / 冻结工具链的确定性 Node 测试（仅验证工具，不是模型或实验证据） |
| `pnpm exhibition:verify` | 工程构建与离线展览构建的双构建标记隔离校验 |
| `pnpm check` | 依次执行设计检查、格式、lint、全仓类型检查、Contract / Prototype / Server Smoke / Real E2E 与打包冒烟 |

## 目录结构

```text
apps/
├── desktop/     Electron 瘦外壳（ServerSupervisor、原生窗口与安全边界、V22 渲染层与展览隔离入口）
├── server/      @pioneer/server（SQLite 事件溯源、WS RPC、配对认证、Git/GuardedJjVcsDriver、ConPTY 终端）
└── web/         @pioneer/web（复用 V22 前端的独立 Vite SPA，由 @pioneer/server 同源托管）
packages/        裁剪后的 T3 Code MIT 核心包（contracts / provider-pi / provider-claude / provider-codex / client-runtime 等）
tests/           contract / e2e / prototype / repository / design-sync / experiments
docs/            adr / exhibition / design / agents / testing / archive / experiments / research
```

## 协议

源码遵循 [MIT + NO CLAUDE License (MITNC-1.0)](LICENSE) 协议；引入与裁剪的第三方组件声明见 [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md)；离线字体、插画与第三方设计素材保留原作者版权。
