# ADR-0004 · 独立 Control Plane Server 与多端接入拓扑

- Status: accepted (partially amends [ADR-0001](0001-exhibition-offline-demo-mode.md) Engineering Build main-process runtime scope)
- Date: 2026-12-25 (confirmed 2026-12-28)

## Context

在 [ADR-0003](0003-three-track-execution-architecture.md) 确定三轨执行架构后，系统需要在本机同时托管内置循环与多个外部 CLI 子进程。同时，**Web 端与手机移动端远程访问**也已纳入产品规划。若继续将全部运行时与状态管理放在 Electron 主进程内，既受限于桌面单进程模型，也无法向浏览器与移动客户端提供统一控制面。

## Decision

参考 T3 Code（MIT 许可）的服务端-客户端分离与 Monorepo 分包架构，将 Pioneer 重构为共享契约包、独立 **Control Plane Server** 与多端客户端形态：

1. **Monorepo 分包结构**：
   - `packages/contracts`：前后端与多端共享的强类型通信协议与 Schema；
   - `packages/client-runtime`：连接管理、断线重连与统一客户端状态同步层；
   - `apps/server`：运行在持有本地代码仓库机器上的权威控制面后端；
   - `apps/web`：一套完整的 Pioneer V22 React Web 客户端（同步承担近期电脑与手机浏览器的响应式远程访问）；
   - `apps/desktop`：薄 Electron 桌面壳，本地模式下自动启动并托管 `apps/server` 并加载 `apps/web`，也支持直连远端实例；
   - `apps/mobile`：按 T3 Code 结构预留原生移动端占位符入口，**当前仅占位不开工**，待控制面与 Web 端稳定后再决定启动。
2. **权威执行与事件溯源存储留在宿主服务端**：`apps/server` 使用 Node 24 原生内置的 `node:sqlite`（零 C++ 编译依赖）持久化会话、事件账本与驱动状态。它统一管理多驱动注册表、子进程生命周期、Windows 进程树清理、事前自动审核与 Checkpoint。`pnpm experiment:export` 继续脱敏导出 M5-A 所需的 NDJSON，保持既有实验分析链兼容。
3. **强类型鉴权 RPC 与远程接入边界**：各客户端统一通过强类型 WebSocket RPC 连接 `apps/server`。`apps/server` 默认仅监听 `127.0.0.1` 并强制校验随机高熵 Bearer Token / 配对码，绝不把控制面令牌注入外部 CLI 子进程环境；Web 与手机远程访问优先走局域网/Tailscale 组网绑定加配对码，不默认裸露公网无 TLS 端口。Electron 桌面端在本地模式下通过系统异步 `safeStorage` 单向向 `apps/server` 内存注入内置 Pi 密钥；无头独立启动时改由环境变量或受限权限凭据文件（POSIX 为 `0600`，Windows 为仅当前用户可访问的 NTFS ACL）注入。
4. **跨驱动同会话无缝切换**：输入器模型选择器按驱动分组呈现模型与权限档位；同驱动切模型沿用原生恢复，中途跨驱动切换时由 `apps/server` 在同一 `Session` 内插入 V22 `divider` 并通过 **Transcript Handoff**（基于统一事件账本生成交接摘要）承接上下文。

## Considered Options

- **立即开工原生 `apps/mobile`（React Native / Expo）**：过早引入移动原生构建与双端调试负担；当前保留 `apps/mobile` 占位符并把通信逻辑沉入 `packages/client-runtime`，既保持分包完整又避免分散主线精力。
- **Electron 主进程 + `UtilityProcess`（无网络监听端口）**：单机攻击面最小，但无法原生支撑 Web 与手机远程控制，后续远程化仍需重拆一层 RPC Server。
- **继续沿用单文件 JSON / JSONL 平面存储或引入 `better-sqlite3`**：平面文件难以支撑多端并发订阅与跨驱动检索，而 `better-sqlite3` 在 Windows 打包期存在原生 ABI 编译负担；Node 24 原生 `node:sqlite` 兼顾二者。
- **自建公网 HTTPS + 账号密码/Passkey 鉴权体系**：运维与安全面过重，局域网/Tailscale + 配对令牌已覆盖个人多端远程访问需求。

## Consequences

- 部分修订 [ADR-0001](0001-exhibition-offline-demo-mode.md) 中 Engineering Build“控制逻辑驻留 Electron 主进程”的旧表述，继续保留其展览构建与工程构建编译期隔离原则。
- `apps/server` 暴露本地或远程网络通信接口后，必须强制落实鉴权令牌、来源校验与防自我提权边界，阻断外部 Agent 子进程调用控制面接口自改权限档位，防范本地控制面未鉴权自我提权漏洞。
- 桌面端启动、打包验收与 `pnpm test:e2e` 需适配 `apps/server` 伴随启动与优雅关闭生命周期。
- 跨端界面复用同一套共享契约与 V22 状态投影，桌面与 Web/移动端不再重复实现业务逻辑。
