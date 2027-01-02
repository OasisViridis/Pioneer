# 第2章 相关技术与理论基础

## 2.1 控制平面、智能体驱动与 Harness 概念辨析

在大语言模型驱动的软件工程智能体系统中，基础模型本身仅具备无状态的文本预测与结构化函数调用生成能力；要使其在本地计算机环境中安全、持续地完成检索、分析、代码修改与终端验证任务，必须由外围宿主体系承担状态管理、协议适配与环境安全职责[1, 17, 18]。在传统单内核视角下，这些职责常被笼统归入单一的“Harness”概念。依据本课题 ADR-0003 的架构收敛，本文将执行体系显式拆分为**宿主控制平面（Control Plane）**与可插拔**智能体驱动（Agent Driver）**两个正交层次，并将 **Harness** 术语收窄为内置可定制 Pi 微内核层：

1. **宿主控制平面（Control Plane）**：驻留于独立后端进程（`@pioneer/server`），负责会话与线程编排、SQLite 事件溯源持久化、多驱动注册与跨驱动上下文交接（Transcript Handoff）、鉴权 WebSocket RPC、真实 PTY 终端托管以及分级版本检查点（Checkpoint）。
2. **智能体驱动（Agent Driver）**：遵循统一事件与能力契约接入控制平面的执行后端，包含内置客制化 Pi 轨、外部原生专用驱动轨（Codex、Claude Code）以及通用 ACP 协议轨，各驱动独立处理模型会话协议与工具循环，避免在控制平面内堆积厂商特判。
3. **内置 Harness 微内核要素**：面向可控实验与细粒度策略挂载，参考工具调用领域的主流架构拆解[19, 35]，将内置微内核划分为五个正交要素：模型接口适配层（Model Provider Adapter）、上下文装配器（Context Assembler，遵循最小充分原则以缓解上下文腐化[22, 23]）、工具与技能注册表（Tool & Skill Registry，遵循 ACI 设计原则[18]）、有序事件流引擎（Event Stream Loop）以及独立于提示词的确定性权限闸门（Pre-Tool Permission Gate）[35]。

## 2.2 TypeScript 强类型体系与多端桌面架构

### 2.2.1 TypeScript 严格模式、`effect-tsgo` 与运行时契约边界

TypeScript 通过静态类型推断、判别联合类型（Discriminated Unions）及严格空值检查，能够在编译阶段拦截大量字段拼写错误、空指针引用与状态分支遗漏[24, 25]。本工程仓库统一采用 TypeScript `6.0.3`（桌面端与 Web 端执行 `tsc --noEmit` 严格检查）；针对重度使用 Effect 服务依赖注入与错误通道建模的服务端 `@pioneer/server` 及驱动包 `@t3tools/provider-pi`，进一步采用 `effect-tsgo`（`@effect/tsgo 0.76.2` 配合 `tsc@7.0.2`）执行类型检查，以在编译期静态校验环境依赖是否完整满足。

由于 TypeScript 在编译为 JavaScript 后会完全擦除类型信息，静态类型本身无法拦截来自损坏磁盘记录、外部 HTTP/WS 载荷、CLI 输出或模型返回中的非法结构[26]。因此，系统在所有跨进程、网络 RPC 与持久化边界处结合运行时 Schema 校验框架（桌面与 Web 侧使用 Zod `4.5.4`，服务端 `@pioneer/server` 使用 Zod `^4.6.5`［锁定解析 `4.6.7`］，契约包 `packages/contracts` 仅使用 `effect/Schema`），形成“编译期静态约束 + 边界期运行时反序列化校验”的双重防线。

### 2.2.2 Electron 瘦外壳与独立本地控制平面拓扑

Electron 将 Chromium 渲染引擎与 Node.js 运行时组合为多进程应用，其安全性取决于严格的权限隔离[26, 34]。在早期单进程桌面原型中，会话原子写盘、文件扫描与智能体推理循环往往全部堆积在 Electron 主进程内；该模式不仅使桌面壳职责过重，也无法直接向同源浏览器客户端开放统一会话控制。

为此，本系统将桌面端演进为**薄 Electron 壳 + 独立 `@pioneer/server` 控制平面 + 同源 `@pioneer/web` SPA**的三元拓扑：

- **Electron 主进程（瘦外壳）**：仅负责单实例锁与原生窗口生命周期、`ServerSupervisor` 托管（开发态以 `--bootstrap-fd 0` 通过标准输入管道、打包态在保持 `RunAsNode: false` 安全熔丝下通过 Electron `utilityProcess` 与 `--bootstrap-parent-port` 单向传递启动配置与高熵引导令牌，退出时清理进程树）、主题偏好保存以及 `shell-ipc.ts` 注册的 5 个固定壳 IPC 通道（获取服务端连接信息、原生目录选择、资源管理器定位、设置主题偏好、读取应用信息）和窗口控制子接口。
- **预加载桥接层（Preload Bridge）**：在 `contextIsolation: true`、`nodeIntegration: false` 与 `sandbox: true` 安全基线下，通过 `contextBridge.exposeInMainWorld` 向渲染层暴露窄门面 `window.pioneerDesktop`（类型 `PioneerDesktopBridge`），严禁将通用 `ipcRenderer`、任意文件系统模块或 Node 原生能力透传至前端[34]。
- **渲染层与同源 Web 客户端**：桌面端渲染进程加载自身 Webpack 打包入口，浏览器端通过 `@pioneer/server` 托管的 `apps/web` 入口经 `WebConnectShell` 接入；两者复用同一套 V22 React `<App />` 组件，并通过 `PioneerServerClient` 以带 Bearer 令牌的 HTTP 与鉴权 WebSocket RPC 直接与 `@pioneer/server` 通信。

## 2.3 Effect 服务层、事件溯源持久化、鉴权 RPC 与协议栈

### 2.3.1 Effect 4 服务编排与 Node.js 24 原生 `node:sqlite`

独立控制平面 `@pioneer/server` 采用 Effect `4.2.2`[41]（配合 `@effect/platform-node 4.2.0` 与 `@effect/platform-node-shared 4.2.2`）组织异步资源生命周期、结构化并发、错误代数与依赖图（Layer），确保子进程退出、WS 断开与文件锁定等边界异常均具备类型化追踪与可靠资源回收。

在本地持久化层面，平面 JSON/JSONL 文件难以支撑多端并发订阅、幂等命令去重与结构化索引检索，而传统 `better-sqlite3` 等原生 C++ 附加模块在 Windows 与 Electron 打包环境下存在 ABI 编译负担。系统基于 Node.js `>=24`（本机验证版本 `v24.17.0`）内置的原生 `node:sqlite` 模块[36]构建 `statev2.sqlite` 事件溯源存储（含事件表、命令回执表、运行状态表及模式迁移链），在不引入额外原生 SQLite 编译依赖的前提下实现事务级崩溃一致性[27]。

### 2.3.2 WebSocket RPC 与 RFC 8693 令牌交换鉴权

为使桌面客户端与同源 Web 客户端安全访问本地控制平面，`@pioneer/server` 默认仅监听回环地址 `127.0.0.1` 并拒绝一切未鉴权请求（返回 HTTP 401）。客户端建立连接遵循两段式鉴权流程：首先通过 OAuth 2.0 令牌交换规范（RFC 8693）[37]在 `/oauth/token` 端点以启动引导令牌（bootstrap token）或配对授权换取短期访问令牌（access token）；随后在升级 WebSocket RPC 前调用 `/api/auth/websocket-ticket` 换取单次性 WS 鉴权票据（ticket），并通过 `/ws?orchestrationProtocol=2&wsTicket=...` 建立强类型双向 RPC 通道。此外，系统内置配对码授权存储与环境变量过滤机制，防止控制面令牌泄漏至外部智能体子进程。

### 2.3.3 ACP 协议、ConPTY 终端与 Git/Jujutsu（`jj`）检查点

在外部生态与本地开发环境对接方面，系统引入三项关键基础设施：

1. **Agent Client Protocol（ACP）与驱动注册表**：除为头部代理 Codex 与 Claude Code 提供原生专用驱动以保留完整推理参数与审批原语外，系统内置 `packages/provider-acp` 与 `packages/provider-acp-registry` 对接标准 ACP 协议[38]，承接兼容生态智能体并按能力声明优雅降级。
2. **伪终端（ConPTY / `node-pty`）**：`@pioneer/server` 通过 `node-pty`（`1.2.0-beta.15`）封装 Windows ConPTY 与 POSIX PTY[42]，向前端底部终端抽屉提供真实交互式 Shell 会话，会话工作目录自动绑定当前线程的 `worktreePath` 或项目根路径。
3. **Git 与 Jujutsu（`jj`）分级检查点**：系统默认使用 Git 仓库对象与可选 Worktree 机制进行修改前后快照与统一差异（Unified Diff）生成；对于已存在 `.jj` 目录且本机安装 `jj` CLI 的仓库，可通过受护适配器 `GuardedJjVcsDriver` 读取并回滚由本适配器记录的操作日志 ID（`opId`）[39]，在不强制用户切换版本控制工具的前提下提供更细粒度的可逆保护。

## 2.4 React 可组合界面与人机协同设计理论

本系统的前端交互层以 React `19.2.8` 为核心，采用自研状态归约器（Reducer）与两列受控 Dock 布局原语，配合遵循 W3C Design Tokens 规范的 Style Dictionary `5.7.1` 构建管线，将色彩、字号、间距与对比度断言固化为 72 项生产级设计 Token（涵盖 V22 权威深色主题与浅色主题，以及丁香灰紫印章色 `#B4A6BF` 与墨色文字 `#2C3547` 的对比度约束）。相比重型第三方黑盒停靠库，自研受控布局状态机在窄视口自适应、键盘可达性与确定性 E2E 断言上更具可控性。

在交互设计原则层面，系统以四组经典理论为指导：

1. **执行/评估鸿沟与构想鸿沟弥合**：Norman 提出缩减“执行鸿沟”与“评估鸿沟”[30]，Subramonyam 等人进一步提出 LLM 交互中的“构想鸿沟”[2]。书封式工作区首页与快捷命令降低启动门槛，右侧单一检查器实时呈现上下文、Diff、文件预览与日志则直接缓解评估鸿沟。
2. **渐进式披露（Progressive Disclosure）**：Nielsen 主张将核心信息置于主视线流、将高密度细节推迟至按需展开的次级视图[33]。系统因此维持 760 px 干净对话主轴，将详细检查视图收拢至右侧按需检查器，将终端收纳于底部可折叠抽屉（`Ctrl+J`）。
3. **混合主动（Mixed-Initiative）与分级自主权**：Amershi 等人的 18 条人机交互准则[32]与分级自主权框架[13]强调能力边界可见、随时中止及风险匹配授权。系统在输入器内提供四档 `Runtime Mode`，并在高风险调用处通过流内就地权限卡将最终裁决权交回用户。
4. **以人为中心的 AI（HCAI）治理**：Shneiderman 论证“高自动化”与“高人类控制”可以并行不悖[31]。通过独立于提示词的两级事前自动审查（ADR-0005）与服务端事件账本及检查点记录，系统在保留代理高效执行的同时维持可审阅、可追溯与可回滚的人类监督边界。
