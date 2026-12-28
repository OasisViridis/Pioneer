# ADR-0003 · 三轨执行后端与自有客制化 Pi 微内核架构

- Status: accepted (partially amends [ADR-0001](0001-exhibition-offline-demo-mode.md) Engineering Build runtime scope)
- Date: 2026-12-25 (confirmed 2026-12-28)

## Context

此前 Pioneer 在启动时仅装配单一全局执行后端（`pi-agent-core` 内置适配器或受控测试适配器），将宿主控制面与 LLM 推理循环耦合在单一 `Harness` 概念下。当前答辩周期留有充足迭代空间。系统既要保留毕业设计主线中「轻量上下文、能力模块化与可测量对比实验（`m5a/v1`）」的学术核心，也需要接入生态中主流外部编程智能体，以实证验证控制面的低变化成本模块化能力。

## Decision

Pioneer 将执行体系明确拆分为 **Control Plane（宿主控制面）** 与可插拔 **Agent Driver（智能体驱动）**，并在驱动层落地三轨并行的执行架构：

1. **Built-in Harness（内置客制化 Pi）**：复用 `@earendil-works/pi-agent-core` 与 `@earendil-works/pi-ai` 的循环与模型传输骨架。对外只拆出三个可插拔模块口：上下文装配器（用于 `m5a/v1` 省 Token 对比实验）、工具与 Skill 包注册、工具执行前拦截钩子（对接事前自动审核与人工权限卡）。多代理编排留在外层控制面，不写入单轮循环内部。
2. **External Native Drivers（头部原生专用驱动）**：首批针对 **Claude Code** 与 **Codex** 保留原生专用驱动，直接对接各自原生协议。这样能完整保留它们的一等会话生命周期、推理参数与审批原语。
3. **ACP Driver（通用 ACP 驱动）**：内置标准 Agent Client Protocol（ACP）Client 栈，承接长尾及官方 ACP Registry 中的兼容智能体；不在通用 ACP 层为第三方编写厂商特判，缺失能力按协议能力声明优雅降级。

同时保留原有 `m5a/v1` 对比实验主线，并新增「核心控制面低变化成本接入多驱动 + 内置客制化 Pi 与外部原生代理对比」作为毕业论文第二层实证。

## Considered Options

- **仅保留内置 Pi 适配器**：可控性最高、工程最轻，但无法验证异构外部代理的架构解耦，产品形态与答辩差异化上限受限。
- **全面替换为纯 ACP 客户端（弃用内置 Pi）**：会使上下文组装与工具策略黑盒化在外部 CLI 中，直接破坏 `m5a/v1` 对 Harness 变量的细粒度控制。
- **彻底抛弃 `pi-agent-core` 从零重写循环或 Fork `pi-ai` 全量自维护**：重复造底层循环与多模型 HTTP/SSE 协议轮子，维护成本高且偏离“模块化智能体交互系统”的核心贡献点。

## Consequences

- 部分修订 [ADR-0001](0001-exhibition-offline-demo-mode.md) 中 Engineering Build“所有调用与读写均由单一 Pi Harness 承载”的旧表述，继续保留其展览构建与工程构建编译期隔离原则。
- `GLOSSARY.md` 中的 `Harness` 术语收窄为 Pioneer 自有内置运行层，控制面与外部驱动语义清晰分离。
- 启动期单一全局 `adapterKind` 装配模式需重构为多驱动注册表与统一事件/能力契约，用户在输入器模型选择界面即可选用不同驱动下的模型。
- 引入外部原生 CLI 与 ACP 进程后，进程隔离、凭据边界、自动审核与跨文件回滚等横切问题需在后续独立 ADR 中明确拍板。
