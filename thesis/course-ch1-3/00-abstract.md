# 基于TypeScript的模块化智能体交互系统设计与实现

# 摘　　要

大语言模型在代码理解与工具调用上的进步，让桌面端智能体开始直接参与本地项目的检索、编辑与调试。不过在实际使用中，这类工具仍有两处明显短板。在界面组织上，多数产品把任务输入、模型回复、工具执行细节和文件改动集中混排在同一条对话时间线中，项目一多就很难快速切换和核对；在运行底座上，部分工具习惯在系统提示词里不断叠加长规则并一次性注入全部工具定义，结果反而加重了上下文干扰，同时把外部不可信文本和本地文件权限绑在一起也容易引发越权风险。

为了解决这些问题，本文设计了一套基于 TypeScript 的桌面端模块化智能体交互系统。前端按“界面可组合”的思路拆分为左侧分拣侧栏、书封式工作区首页、居中对话主轴、就地权限卡片和右侧按需切换的检查器，使上下文、文件差异、运行日志和授权能力都能独立查看而互不遮挡。系统底座则基于 Electron 的主进程、预加载桥接脚本与渲染进程实现隔离，通过窄接口暴露受限能力，并接入 `pi-agent-core` 与 `pi-ai` 内核，在路径遏制和每轮单次授权的约束下完成只读检索与受控文件编辑。本文还设计了版本化原子会话存储和脱敏实验导出机制，为后续完整实现与同模型对照评估提供结构基础。

**关键词**：模块化交互；智能体；TypeScript；Electron；人机协同

---PAGEBREAK---

# Design and Implementation of a Modular Agent Interaction System in TypeScript

# Abstract

Advances in code comprehension and tool invocation have enabled desktop AI agents to participate directly in inspecting, editing, and debugging local software repositories. In practice, however, existing desktop tools still suffer from two structural drawbacks. At the interface level, packing task prompts, model responses, tool execution details, and file changes into a single linear chat stream makes it hard to manage multiple projects or verify edits. At the runtime level, piling long instructions and full tool schemas into system prompts degrades context quality and increases overhead, while connecting untrusted external inputs directly to local file operations creates permission and injection hazards.

To address these issues, this thesis designs a desktop modular agent interaction system built with TypeScript. Following a composable interface design, the frontend separates the workspace into a left triage rail, a cover-style workspace home, a centered conversation stream, inline permission cards, and an on-demand right inspector for viewing context, file diffs, execution logs, and active capabilities. At the runtime layer, an Electron architecture isolates renderer filesystem access behind a narrow typed preload bridge, enforces workspace path containment, and integrates the `pi-agent-core` and `pi-ai` kernel so that read-only inspection and bounded file edits run only under per-run explicit approval. Versioned atomic session persistence and a de-identified experiment export design are also defined to support subsequent implementation and controlled evaluation.

**Keywords**: modular interaction; AI agent; TypeScript; Electron; human-AI collaboration
