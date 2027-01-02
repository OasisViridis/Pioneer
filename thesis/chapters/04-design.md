# 第4章 系统设计

本章围绕第 3 章确立的功能、非功能与安全需求，依据 ADR-0001（双构建隔离）、ADR-0003（三轨执行架构）、ADR-0004（独立控制平面与多端拓扑）与 ADR-0005（事前自动审查、分轨认证与分级检查点）阐述 Pioneer 的总体架构、V22 交互系统、三轨驱动与微内核、事件溯源数据模型、安全门控以及编译期隔离设计。本章同时显式区分在线已接线组件与库级契约验证组件，确保设计描述与工程实现事实严格一致。

## 4.1 总体架构设计（双层解耦与多端拓扑）

为克服早期单进程桌面原型中“界面壳、推理循环与本地存储强耦合”的局限，Pioneer 采用“控制平面—多端客户端—三轨执行驱动”解耦的 Monorepo 架构，参考并裁剪 T3 Code（MIT 许可）[40]核心服务端与共享包底座（归属与许可声明见 `THIRD-PARTY-NOTICES.md`）。

![图4-1 控制平面—多端客户端—三轨驱动与安全检查点总体架构图](assets/fig4-1-architecture.png)

系统纵向划分为四层，每层通过强类型契约单向依赖：

1. **客户端交互层（`apps/desktop` 渲染层与 `apps/web`）**：桌面端与浏览器端复用同一套 Pioneer V22 React 组件树（`<App />`），不直接接触本地文件系统或子进程；一切项目、线程、运行、终端与文件预览操作均由 `PioneerServerClient` 经鉴权 HTTP/WS RPC 发往控制平面。桌面端额外通过 `window.pioneerDesktop` 窄桥访问 5 个壳能力。
2. **宿主控制平面层（`apps/server` / `@pioneer/server`）**：运行在持有本地代码仓库的宿主机器上，基于 Effect 与 Node.js 24 原生 `node:sqlite` 承载权威事件账本（`statev2.sqlite`）、多驱动注册表与生命周期、跨驱动上下文交接（`ContextHandoffService`）、RFC 8693 令牌交换与配对授权、ConPTY/PTY 终端管理、Git/可选 `jj` 检查点服务及 `@pioneer/web` 静态资源托管。
3. **三轨智能体驱动层（`packages/provider-*` 与 `apps/server/src/provider/`）**：在统一 `AnyProviderDriver` 契约下并行接入内置客制化 Pi 轨、外部原生专用驱动轨（Codex、Claude Code）以及通用 ACP 协议轨（`AcpRegistryDriver`），外部 CLI 子进程由控制平面按环境变量过滤策略派生并回收。
4. **共享契约与基础设施包（`packages/*`）**：提供前后端协议 Schema、客户端连接运行时、ACP/Codex 协议封装、秘密源抽象、源码控制定义与可选 Tailscale 组网模块。

Monorepo 工作区主要分包及其职责边界如表 4-1 所示。

表: 表4-1 Pioneer Monorepo 分包结构与职责边界
| 工作区路径 | 包角色与定位 | 核心职责 | 实现状态 |
| :--- | :--- | :--- | :--- |
| `apps/desktop` | Electron 瘦壳与 V22 桌面端 | `ServerSupervisor` 托管（开发 `--bootstrap-fd 0` / 打包 `utilityProcess`）、5 通道 `shell-ipc.ts`、V22 渲染层与展览构建入口 | 在线运行时 |
| `apps/server` | 独立控制平面（`@pioneer/server`） | SQLite 事件溯源、WS RPC、RFC 8693 鉴权、多驱动调度、PTY 终端、VCS 检查点、`apps/web` 托管（打包态 Rolldown `bin.mjs`） | 在线运行时 |
| `apps/web` | 同源 Web SPA（`@pioneer/web`） | `WebConnectShell` 引导令牌/配对连接，复用桌面 V22 `<App />`（Webpack 5 构建） | 在线运行时 |
| `apps/mobile` | 原生移动端占位目录 | 预留未来 React Native / Expo 接入位置，当前仅含说明文件不开工 | 占位未开工 |
| `packages/contracts` | `@t3tools/contracts` | 跨端强类型 RPC、事件、鉴权、VCS 与多驱动协议 Schema | 在线运行时 |
| `packages/client-runtime` | `@t3tools/client-runtime` | 连接状态、断线重连与客户端运行时基础能力 | 在线依赖 |
| `packages/shared` | `@t3tools/shared` | `nodeSqliteClient`、进程抽象、`PtyAdapter` 等公共原语 | 在线依赖 |
| `packages/provider-core` | `@t3tools/provider-core` | 统一驱动接口与用量读取器契约 | 在线依赖 |
| `packages/provider-pi` | `@t3tools/provider-pi` | `PiDriver`、`mcpInjection.ts`/`mcpExtension.ts` 在线接缝；`./pioneer` 三槽微内核与导出库 | 混合（见 4.3） |
| `packages/provider-acp`、`provider-acp-registry` | 通用 ACP 协议驱动 | 标准 ACP Client 与 Registry 兼容智能体接入 | 在线注册 |
| `packages/effect-acp`、`effect-codex-app-server` | 协议封装层 | 基于 Effect 的 ACP 与 Codex App Server 通讯适配 | 在线依赖 |
| `packages/source-control-*`、`secret-provider-*`、`tailscale` | 横切基础设施包 | 源码控制定义、秘密源接口与可选 Tailscale 组网辅助 | 按需挂载 |

## 4.2 模块化交互系统设计（V22 工作台与设计系统）

交互层遵循 `docs/design/pioneer-v22/` 规范（2026-12-15 正式采纳 2026-12-08 定稿展览 Demo 为视觉与交互基线），以 72 项 W3C DTCG 生产级设计 Token（源定义 `design/tokens/pioneer.tokens.json`）统一驱动深色与浅色双主题样式。设计系统包含丁香灰紫印章色 `#B4A6BF`（须与墨色文字 `#2C3547` 配对以满足 WCAG AA `>= 4.5:1` 对比度），并内置 `forced-colors` 系统高对比度模式防护；桌面窗口冷启动背景色依据已持久化主题偏好在 `LIGHT_WINDOW_BACKGROUND`（`#F6F5F1`）与 `DARK_WINDOW_BACKGROUND`（`#111113`）间选择，以消除冷启动浅色闪屏。

![图4-2 V22 模块化工作区布局与单一检查器切换示意图](assets/fig4-2-v22-workbench.png)

工作台将信息密度按“主视线流—按需检查流—命令终端流”三层展开，主要区域与职责如表 4-2 所示。

表: 表4-2 Pioneer V22 工作台界面区域与设计规格
| 界面区域 | 布局规格与呼出方式 | 核心内容与用户动作 | 与后端通信方式 |
| :--- | :--- | :--- | :--- |
| 左侧分拣侧栏 | 固定 284 px 宽 | 按项目/全部分组展示线程、搜索、三态分拣（进行中/已暂缓/已收尾）与撤回 | `localStorage` + 线程快照 |
| 书封式工作区首页 | 主画布首页标签 | 项目书封卡片、README 摘要、技术栈标识、原生选目录新建工作区 | `window.pioneerDesktop.selectDirectory` + WS RPC |
| 对话主轴与悬浮输入器 | 760 px 居中阅读列 | 多轮流式消息、工具活动摘要、流内就地权限卡（`Y`/`N`/`Esc`）、11 条 `/` 快捷命令、`@` 路径引用、按驱动分组的模型与四档权限菜单 | 鉴权 WS RPC（`sendMessage`、`runtime-request.respond`、`provider.switch`） |
| 右侧单一检查器 | 默认 440 px（340–680 px 调宽；`<560px` 折叠降级 Modal） | `context`（模型、上下文条、Git 状态、Token 用量）、`capabilities`（已探测驱动、版本/登录、技能与模式）、`runlog`（工具活动）、`diff`（服务端聚合统一差异）、`outputs`（顶栏“预览”：工作区文件列表与内容预览） | 鉴权 WS RPC（`getFullThreadDiff`、`readProjectFile` 等） |
| 底部终端抽屉 | 默认高 240 px（拖拽 140–520 px，`Ctrl+J` 或 `/终端`） | 真实本机 ConPTY/PTY Shell 会话，`cwd` 随会话工作树切换 | `attachTerminal` / `writeTerminal` / `clearTerminal` |
| 全局覆盖层 | `Ctrl+K` / `Alt+,` | 命令面板、收件箱通知、设置页（6 个偏好字段、6 个分类页签、配对码生成） | 本地偏好 + 生成配对码 RPC |

在布局稳定性设计上，系统严格执行四项不变量：① **仅用户动作改变界面布局**（后台事件与权限请求到达不自动抢夺焦点或强制弹开抽屉）；② **关闭标签或收起面板不等于删除记录或停止远端线程**（`CLOSE_TAB` 仅更新 `openSessionIds` 与 `closedSessionIds`）；③ **状态表达严禁猜测**（显式区分 `idle`、`queued`、`running`、`waiting`、`completed`、`failed`、`stopped` 等服务端投影态）；④ **装饰性视觉元素不承担交互或状态指示职责**。同时需说明，`outputs` 面板在当前工程构建中承载工作区文件预览（非旧版写后读回审阅），`context` 面板不再维护已退役的 SHA-256 外发材料清单（Egress Manifest），且 V22 排队条列表 UI、验收交付面板与检查器 Sheet 模式（`isInspectorSheetMode`）尚未在界面接线。

## 4.3 三轨执行层与三槽 Pi 微内核设计

依据 ADR-0003，Pioneer 在 `apps/server/src/provider/builtInDrivers.ts` 中将四类驱动注册至统一 `BUILT_IN_DRIVERS` 数组（`CodexDriver`、`ClaudeDriver`、`PiDriver`、`AcpRegistryDriver`），实现“头部原生能力不折损、长尾生态按标准接入、可控实验微内核独立演化”的三轨并行设计。各轨定位与当前接入边界如表 4-3 所示。

表: 表4-3 三轨执行架构驱动分类与当前证据边界
| 执行轨道 | 对应驱动实现 | 运行协议与子进程形态 | ADR-0005 审核接缝状态 |
| :--- | :--- | :--- | :--- |
| 轨道 1：内置客制化 Pi（在线） | `PiDriver`（`@t3tools/provider-pi`） | 拉起外部 `pi` CLI `--mode rpc`（`@earendil-works/pi-coding-agent`） | **在线已接线**：`mcpInjection.ts` 注入 `mcpExtension.ts` 执行 Tier 1/2 |
| 轨道 1：Pi 三槽微内核（库模块） | `@t3tools/provider-pi/pioneer` | 纯 TypeScript 可组合类 `PioneerPiMicrokernel` 与 `m5aCaptureExporter` | **库级契约验证**：仅被契约测试消费，未替换在线对话主循环 |
| 轨道 2：外部原生专用驱动 | `CodexDriver`、`ClaudeDriver` | 分别对接 Codex App Server 与 `@anthropic-ai/claude-agent-sdk` | 走各自原生适配器权限/模式语义（未统一挂载 `mcpExtension.ts`） |
| 轨道 3：通用 ACP 协议驱动 | `AcpRegistryDriver`（`@t3tools/provider-acp*`） | 标准 Agent Client Protocol（ACP）JSON-RPC 通道 | 按协议能力声明优雅降级，无厂商特判 |

为避免在线运行链路与论文实验库模块口径混淆，系统将 Pi 微内核显式解耦为三个正交插槽（位于 `packages/provider-pi/src/pioneer/microkernel.ts`）：

1. **上下文装配器（`ContextAssembler`）**：封装“如何把任务题面与材料集合装配为模型输入”的策略变量，内置 `OnDemandContextAssembler`（对应 `m5a/v1` V1 随需工具取用）与 `FixedPrefixContextAssembler`（对应 V0 固定前缀 57,344 B 截断 + 8,192 B 预留 = 65,536 B），支持在不变更调度框架的情况下切换实验臂。
2. **工具与技能注册表（`ToolSkillRegistry`）**：提供按名字注册、作用域限制（`allowedRelativePaths`）与类型化结果返回的能力目录（`DefaultToolSkillRegistry` 内置只读检索原语）。
3. **执行前拦截钩子链（`PreToolHook`）**：以可组合管道 `composePreToolHooks` 串联确定性规则与裁判策略，返回三值裁决 `{ decision: "allow" | "deny" | "require_approval", origin, reason }`；单次运行超出 `maxToolCalls` 上限时直接以 `BUDGET_EXCEEDED` 拒绝。

在跨驱动切换设计（ADR-0004）上，前端输入器模型菜单按驱动实例分组呈现；同驱动切换模型沿用原生会话恢复，跨驱动实例切换时由 `pioneer-store.setModelSelection` 发送 `provider.switch` 命令，服务端由 `ContextHandoffService` 与 `ProviderSwitchService` 基于统一事件账本生成交接上下文，使同一 `Session` 在不丢失历史主线的前提下平滑切换执行后端。

## 4.4 数据模型、事件溯源与多端鉴权设计

为支撑桌面端与浏览器端并发订阅、幂等命令执行与跨重启恢复，控制平面将持久化状态与桌面局部界面状态严格分层，并采用回环监听 + 两段式令牌鉴权保护所有控制面接口。

![图4-3 桌面与 Web 客户端鉴权及事件溯源流转图](assets/fig4-3-auth-and-state-flow.png)

系统分层持久化边界如表 4-4 所示。

表: 表4-4 系统分层持久化介质与状态归属
| 状态类别 | 存储介质与路径 | 关键模块 / 键名 | 一致性与生命周期 |
| :--- | :--- | :--- | :--- |
| 项目、线程、消息、事件账本 | `@pioneer/server` SQLite `statev2.sqlite` | `OrchestrationEventStore.ts`、`Migrations.ts` | 事务追加有序事件序列，支持投影重放与跨重启恢复 |
| 幂等命令回执与驱动运行态 | `@pioneer/server` SQLite `statev2.sqlite` | `OrchestrationCommandReceipts.ts`、`ProviderSessionRuntime.ts` | 防止断线重连重复执行写命令，记录驱动会话映射 |
| 配对授权、连接设备与会话认证 | `@pioneer/server` SQLite `statev2.sqlite` | `AuthPairingLinks.ts`、`AuthSessions.ts`、`AuthConnectDevices.ts` | 支撑 RFC 8693 换票、设备管理与令牌吊销 |
| 桌面冷启动主题偏好 | Electron `userData/pioneer-theme.json` | `apps/desktop/src/main/index.ts` | 仅存主题选项，确保首帧窗口底色无闪屏 |
| 渲染层 UI 工作台布局与草稿 | 浏览器 / 渲染器 `localStorage` | `pioneer.v22.ui-state.v1`、`pioneer.v22.preferences.v1` | 存打开标签、MRU、Dock 布局与草稿（已移除旧版 UI-only 只读工作区锁） |

在连接与鉴权流程设计上，桌面本地模式由 `ServerSupervisor` 动态分配 `127.0.0.1` 空闲端口，生成 32 字节随机高熵 `bootstrapToken`：开发态通过子进程 `stdin`（`--bootstrap-fd 0`）单向写入引导 JSON，打包态则在保持 `FuseV1Options.RunAsNode: false` 安全熔丝下通过 Electron `utilityProcess.fork` 启动随包分发的 `resources/server/bin.mjs` 并经 `--bootstrap-parent-port` / `child.postMessage` 移交引导载荷（两者均不将令牌暴露于命令行参数或子进程环境变量）；服务端就绪后暴露 `/.well-known/t3/environment`，客户端随即将 `bootstrapToken` 或用户生成的配对码提交至 `POST /oauth/token`（遵循 RFC 8693 `urn:ietf:params:oauth:grant-type:token-exchange`）[37]换取 `access_token`。升级 WebSocket RPC 时，客户端再携带 Bearer 令牌调用 `POST /api/auth/websocket-ticket` 获取单次性 WS 票据，以 `/ws?orchestrationProtocol=2&wsTicket=...` 完成握手。所有未认证业务请求均被拒绝（HTTP 401）。`apps/web` 的 `WebConnectShell` 额外支持从 URL `#token=` 片段读取配对引导令牌并在 `sessionStorage`（键 `pioneer.web.connection.v1`）缓存当前会话连接态。

## 4.5 安全模型与分级检查点设计（ADR-0005）

引入多文件改写与真实终端能力后，早期“全面关闭命令执行 + 单文件 64 KiB 写上限 + 静态 `Egress Manifest`”的围栏不再适配实际工程协作。ADR-0005 确立了“**事前两级自动审查 + 分轨凭据隔离 + 分级 Checkpoint 可逆保护**”三支柱安全模型。

![图4-4 ADR-0005 Pre-Tool Auto-Review 判定状态机图](assets/fig4-4-autoreview-safety-gate.png)

系统提供的四档 `RuntimeMode` 枚举（定义于 `apps/desktop/src/shared/contracts/workspace.ts`）与在线 Pi 扩展 `mcpExtension.ts` 的实际判定行为如表 4-5 所示。

表: 表4-5 运行模式枚举与在线 Pi Pre-Tool Auto-Review 判定策略
| `RuntimeMode` 枚举值 | 界面文案 | 默认态 | Tier 1 确定性高危规则 | 普通读写与命令放行行为 |
| :--- | :--- | :--- | :--- | :--- |
| `full-access` | 完全访问 | **是** | **仍先行拦截**（敏感路径/越界/高危命令弹权限卡） | 其余调用直接放行 |
| `auto` | 自动审查 | 否 | **先行拦截** | 内置只读直接放行；其余经 Tier 2 独立裁判（3 s 超时 Fail-Closed） |
| `auto-accept-edits` | 自动编辑 | 否 | **先行拦截** | 内置只读与工作区编辑自动放行；命令与越界编辑弹窗确认 |
| `approval-required` | 逐次询问 | 否 | **先行拦截** | 内置只读直接放行；其余调用均弹出流内权限卡 |

在两级审查设计细节上：**Tier 1（确定性规则）** 匹配敏感文件名（如 `.env`、私钥文件）、敏感路径段、越界路径（`isPathInsideWorkspace` 检查 `..` 逃逸）以及高危命令正则集合，在所有运行模式下优先运行，无法被提示词注入绕过。**Tier 2（独立裁判模型）** 仅在 `auto` 模式下触发：将工具名、参数与工作区根路径 POST 至环境变量 `PIONEER_AUTO_REVIEW_JUDGE_URL` 指定的端点（可选 Bearer 凭据 `PIONEER_AUTO_REVIEW_JUDGE_TOKEN`），并施加 `AbortSignal.timeout(3000)` 硬超时；仅当 HTTP 2xx 且返回 `risk === "low"` 时放行，凡未配置、网络错误、HTTP 异常、返回高风险或超过 3 s 超时，一律 **Fail-Closed** 回退至 `ctx.ui.confirm` 就地权限卡交由人类裁决。

在分轨凭据隔离方面，`mcpInjection.ts` 在构造子进程启动环境时显式清除继承自父进程的 `T3_MCP_URL_ENV`、`T3_MCP_BEARER_ENV`、`T3_MCP_BROWSER_TOOLS_ENV` 与 `T3_PI_MCP_EXTENSION_PATH_ENV`，确保控制面访问令牌与跨会话凭据绝不外泄给智能体子进程；外部原生驱动（Codex / Claude Code）复用用户本机既有登录态（BYOS 模式）。

在分级检查点方面，`VcsDriverRegistry` 注册 `git` 与 `jj`（`GuardedJjVcsDriver`）双驱动，默认优先探测 Git 并支持独立 Worktree 隔离与按轮次聚合 Diff；仅当工作区无 `.git`、已存在 `.jj` 且 `jj` CLI 可用时，才回退启用 `GuardedJjVcsDriver`。`GuardedJjVcsDriver` 施加三条硬护栏：① 拒绝执行 `initRepository`（绝不自动初始化或转换 Git 仓库）；② 仅探测磁盘上已存在的 `.jj`；③ 内存中维护本适配器自录的 `recordedCheckpoints` 映射，**拒绝回滚任何未记录或外部传入的任意 `opId`**。非 Git 普通目录在现行 `CheckpointService` 中标记为 `missing`（已移除旧版单文件原子写入日志降级）。此外需如实指出：当前 `mcpExtension.ts` 仅随 Pi 进程注入，尚未统一覆盖 Codex 与 Claude Code 原生驱动；早期仅保存在前端 `localStorage` 的只读工作区开关（PR #188）与常规设置页中的旧版静态权限卡预览（PR #190，现仅保留 `#design-preview=permission-card` 测试隔离哈希入口）已按工程收敛要求移除，权限控制统一归口至 `Runtime Mode` 与按需触发的流内权限卡。

## 4.6 展览与工程双构建隔离设计（ADR-0001）

为使答辩与展览演示用离线交互剧本（`apps/desktop/src/renderer/exhibition/`）绝不污染生产工程包，同时防止真实产品调用代码渗入离线展演包，系统维持编译期双构建隔离设计。两套构建使用独立启动入口（`electron-forge start` 与 `apps/desktop/scripts/exhibition-forge.cjs`）、独立 Webpack 常量定义与独立打包输出目录（`out/` 与 `out-exhibition/`），并由 `tools/exhibition/verify-build-isolation.mjs` 在无人工介入条件下编译四组生产模式 bundle（工程主进程/渲染层、展览主进程/渲染层），扫描并断言展览标记零泄漏至工程构建、工程标记零泄漏至展览构建。
