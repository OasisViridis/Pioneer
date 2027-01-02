# 基于TypeScript的模块化智能体交互系统设计与实现

# 摘　　要

随着大语言模型推理与工具调用能力的演进，人工智能智能体（AI Agent）正逐步从单轮问答辅助转向面向本地代码库与复杂任务流的自主执行。然而，现有桌面端智能体工具在交互界面组织与运行底座两个维度上仍面临明显局限：一方面，线性对话流难以清晰承载多项目并发上下文、过程状态、文件差异与工具授权；另一方面，过度堆叠系统提示词与冗余工具模式（Schema）会引发上下文腐化并推高调用开销，同时直接将外部不可信输入暴露于本地文件系统接口亦存在越权与注入风险。

针对上述问题，本文以“界面可组合、能力可装配”的双重模块化原则为指导，设计并实现了基于 TypeScript 的桌面端模块化智能体交互系统 Pioneer。系统在交互层遵循渐进式披露与混合主动交互理念，构建由左侧 284 px 分拣侧栏、书封式工作区首页、760 px 对话主轴、就地权限卡及右侧按需单一检查器组成的工作台布局，将上下文、改动对比、运行日志与能力授权转化为独立可观测单元；在工程底座层采用 Electron 主进程、预加载桥接层与渲染层架构，实施窄接口类型化通信、工作区路径遏制与显式授权下的受控工具执行，并集成基于契约测试、冻结原型、真实 Electron 端到端测试与视觉回归的分层质量保障体系及脱敏实验导出链路，以支撑后续同模型条件下的量化对比评估。

**关键词**：模块化交互；智能体；TypeScript；Electron；人机协同

---PAGEBREAK---

# Design and Implementation of a Modular Agent Interaction System in TypeScript

# Abstract

With the rapid progress of large language models in multi-step reasoning and tool invocation, AI agents are shifting from single-turn conversational assistants to autonomous task-execution partners for local software repositories. Nevertheless, existing desktop agent tools remain constrained in both user interface organization and runtime harness engineering. Linear chat threads struggle to present concurrent project context, execution traces, file diffs, and tool authorizations without elevating user cognitive load, while over-specialized system prompts and bloated tool schemas induce context rot and degrade instruction following. Moreover, exposing local filesystem capabilities to untrusted external inputs introduces significant authorization and injection risks.

To address these challenges, this thesis designs and implements Pioneer, a desktop modular agent interaction system built in TypeScript around dual modularity: composable user interfaces and assembleable runtime capabilities. Guided by progressive disclosure and mixed-initiative interaction principles, the frontend organizes workspaces through a 284 px triage rail, a cover-oriented project home, a 760 px primary thread stream, inline permission cards, and an on-demand single right inspector exposing context, diffs, execution logs, and capabilities. At the runtime layer, an Electron main-preload-renderer architecture enforces a narrow typed IPC boundary, workspace path containment, and explicit user approval before bounded file modifications, integrated with the `pi-agent-core` and `pi-ai` kernel. A stratified verification suite combining contract tests, frozen prototype probes, real Electron end-to-end tests, and visual regression is paired with an anonymized experiment export pipeline for controlled evaluation.

**Keywords**: modular interaction; AI agent; TypeScript; Electron; human-AI collaboration
