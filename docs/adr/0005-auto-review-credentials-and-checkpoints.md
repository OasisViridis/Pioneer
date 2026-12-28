# ADR-0005 · 事前自动审核、分轨认证与分级 Checkpoint 安全模型

- Status: accepted (partially amends [ADR-0001](0001-exhibition-offline-demo-mode.md) Engineering Build grant policy)
- Date: 2026-12-25 (confirmed 2026-12-28)

## Context

此前 [PLAN.md](../../PLAN.md) 防发散红线规定工程构建不做真实命令执行，写入也受限于单文件 64 KiB 与事前静态 `Egress Manifest`。系统按 [ADR-0003](0003-three-track-execution-architecture.md) 与 [ADR-0004](0004-standalone-control-plane-server.md) 引入外部原生驱动与通用 ACP 驱动后，外部代理会自主改写多文件并执行命令。旧的单文件静态围栏已无法覆盖这类场景，需要一套兼顾流畅度、零信任与可逆回退的新安全模型。

## Decision

采用「**事前自动审核 + 分轨凭据隔离 + 分级 Checkpoint 保护**」三支柱模型取代旧的一刀切只读/单文件写围栏：

1. **三档运行权限与事前自动审核（Auto-Review，默认关闭）**：输入器提供 `询问 / 自动审核 / 全权执行` 三档 `Runtime Mode`。新建会话默认采用「全权执行（`full-access`）」，用户按需切至「自动审核」或「询问」；只读工作区仍强制禁止写入，不受默认全权档位影响。启用「自动审核」后分两级判定：第一级走毫秒级确定性规则，安全只读直接放行，路径越界、`.env`/私钥与高危命令直接拦截并弹出权限卡。第二级仅对灰区动作调用 Settings 中独立配置的低延迟裁判模型（经 `pi-ai` 调用，与主对话模型解耦）——低风险放行，高风险转交 V22 就地权限卡。裁判未配置、故障或超 3 秒超时一律 **Fail-Closed 转交人工权限卡**。不做回合结束后的独立 LLM Diff 审查。`m5a/v1` 对比实验继续固定使用确定性策略以保可复现性。
2. **分轨凭据隔离与 BYOS**：内置客制化 Pi 使用 Pioneer 自管凭据（不向任何外部子进程透传）；外部原生驱动与 ACP 驱动采用 BYOS 模式复用用户本机 CLI 登录态，Pioneer 仅做预检与登录引导，并在派生子进程时执行环境变量白名单过滤。
3. **分级 Checkpoint 可逆保护**：优先为 Git 仓库提供回合前轻量快照与可选独立 Git Worktree 隔离。若检测到目录已初始化 `.jj` 且本机可用 `jj`，可选启用受保护的 `GuardedJjAdapter` 提供原生操作日志回滚。非 Git 普通目录平滑降级回既有单文件原子写入日志。

## Considered Options

- **全权执行 + 仅事后 Diff 自动审计**：流畅度最高，但高危破坏动作（如删敏感文件或危险 Shell 命令）已写入磁盘才发现，事后提醒无法拦截不可逆外溢副作用。
- **强制外部 CLI 退化为只读模式**：安全性最高，但基本丧失接入 Claude Code / Codex 的实际工程价值。
- **强绑 Jujutsu（`jj`）作为唯一回滚底座**：回滚体验最好，但给普通 Git 项目和评审环境引入过高的外部工具前置门槛。

## Consequences

- 部分修订 [ADR-0001](0001-exhibition-offline-demo-mode.md) 中 Engineering Build“逐次 Grant 拦截所有读写”的旧表述，以及 [PLAN.md](../../PLAN.md) 与 [V22 PRODUCT-SPEC](../design/pioneer-v22/PRODUCT-SPEC.md) §0.3 / §4.5 / §6 中“工程构建永久禁止真实命令执行、默认起点必须为只读或写入前询问”的旧约束。控制面 RPC 鉴权、外部子进程环境变量白名单、只读工作区写保护与分级 Checkpoint 作为常驻底线不受默认全权档位影响，[ADR-0001](0001-exhibition-offline-demo-mode.md) 的展览/工程编译期隔离原则继续保持。
- `apps/server` 必须实现独立于驱动的策略规则引擎与裁判模型调用通道，确保外部代理无法绕过控制面擅自把当前会话切换到「全权执行」。
- 后续需补齐面向独立 `apps/server` 的凭据存储策略与远程访问鉴权细则。
