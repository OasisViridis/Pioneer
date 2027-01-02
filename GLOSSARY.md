# Pioneer

Pioneer 项目的核心领域术语。定义遵循「概念是什么」，不包含实现进度流水账；写作、提 Issue 与写代码时统一使用下表名词。

## Language

### 核心对象

**Workspace（工作区）**：
一个本地项目文件夹及其关联会话的集合，对应首页海报墙中的一张项目卡片。
_Avoid_: 把扫描根目录、窗口或单次对话叫成工作区。

**Session（会话）**：
围绕某个工作区保存的对话历史、草稿、面板布局与运行记录的容器，可包含多次 Run。
_Avoid_: 用标签页、窗口或单次 Run 代称 Session。

**Run（一次执行）**：
在 **Session** 内由用户显式发起的一次智能体任务执行过程，有明确起点与终态（完成、失败或停止）。
_Avoid_: 用 Session 或单条消息代称 Run。

**Control Plane（宿主控制面）**：
Pioneer 侧统一管理 **Workspace**、**Session**、**Run** 生命周期、权限裁决、变更审阅与事件账本的权威控制层，独立于具体推理后端。物理上由独立服务端进程 `apps/server`（`@pioneer/server`）承载，桌面主进程仅作窗口壳与 `ServerSupervisor`。
_Avoid_: 把宿主控制面混同于某一个底层 LLM 循环或外部 CLI 工具。

**Agent Driver（智能体驱动）**：
挂载在 **Control Plane** 之下的可插拔执行后端抽象，负责将控制面的任务请求转译为具体引擎执行，并回传归一化事件。
_Avoid_: 用“模型”或“Provider API 密钥”代称整个驱动层。

**Transcript Handoff（跨驱动交接）**：
在同一条 **Session** 中途切换不同 **Agent Driver** 时，由 **Control Plane** 基于统一事件账本生成精简上下文摘要并交接给新驱动首轮的机制。
_Avoid_: 误认为不同驱动可以直接共享同一原生会话状态。

**Harness（内置运行层）**：
指面向 `m5a/v1` 对比的 Pioneer 可定制 Pi 运行层概念。代码中存在两层产物：在线桌面/Web 对话由 `@t3tools/provider-pi` 的 `PiDriver` 驱动外部 Pi CLI（RPC + `mcpExtension` 前置审核）；三槽 `PioneerPiMicrokernel`（上下文装配、工具/技能注册、前置钩子）目前是由契约测试验证的 `@t3tools/provider-pi/pioneer` 库模块，尚未替换在线对话循环。
_Avoid_: 用单个模型名称或 UI 面板代称 Harness，或把库级三槽微内核当作在线对话循环。

**External Native Driver（外部原生驱动）**：
面向头部外部智能体（如 Claude Code、Codex）的专用 **Agent Driver**，通过各自原生协议接入其自有推理循环、会话恢复与审批能力。
_Avoid_: 把原生专用驱动混同于通用协议适配层或只读日志抓取器。

**ACP Driver（通用 ACP 驱动）**：
遵循开放 Agent Client Protocol（ACP）标准的通用 **Agent Driver**，用于以统一协议接入任意 ACP 兼容外部智能体，缺省能力按协议声明优雅降级。
_Avoid_: 把通用 ACP 驱动视为替代 **Harness** 或头部 **External Native Driver** 的唯一执行路径。

### 界面与布局

**Library（工作区首页）**：
用于浏览本地工作区海报墙、搜索项目与快速发起任务的默认首页。
_Avoid_: 叫成“项目列表弹窗”或“启动页”。

**Session Tab（会话标签）**：
V22 左侧 284px 侧栏中的会话入口（旧版为窗口顶部标签，仅作历史别名）；关闭入口只隐藏入口，不删除会话记录也不中止后台任务。
_Avoid_: 叫成“项目标签”。

**Module（模块）**：
工作台可承载的功能内容单元（包括对话、上下文、改动对比、验收交付、产物预览、执行日志、能力授权、终端）。这是领域概念：验收交付模块只存在于 V22 设计或展览构建，不表示工程构建已实现；终端模块在工程构建中对应直连服务端 PTY 的工作区终端抽屉（与展览模拟终端不同）。
_Avoid_: 把模块混同于权限开关。

**Panel（面板）**：
某一个 Module 在当前会话布局中的具体停靠实例，可开关、调整大小与重组。这是领域概念：当前工程构建右侧检查器提供五个面板（改动 Diff、文件预览、上下文（模型/用量/Git 状态）、运行日志、能力与驱动），底部另有独立的工作区 PTY 终端抽屉；验收交付面板尚未实现。
_Avoid_: 把面板状态当成任务运行状态。

**Layout（布局）**：
一个会话内各个可见面板的排列结构与尺寸比例。这是领域概念：当前工程构建的 dock 布局、已存布局与导航标签由客户端本地 `localStorage` 持久化，对话与运行记录由服务端持久化；布局为两列 Dock 调整（拖拽换位与权重调整），而非任意递归自由停靠。
_Avoid_: 混称为“模式”或“场景”。

### 权限与运行

**Capability（能力）**：
系统当前支持执行的动作边界（如读取与搜索文件、编辑工作区文件、执行 shell/PTY 命令，实际可用范围取决于驱动能力与当前 Runtime Mode），说明“系统能做什么”。
_Avoid_: 把“系统具备某种能力”误写成“本次已授权使用”。

**Grant（运行授权）**：
运行权限层面对高风险工具调用作出的临时放行决定。当前 V22 权限卡按单次工具调用确认（`accept` / `decline`，有效期为仅本次工具调用）；部分外部驱动后端支持会话级批准（`acceptForSession`），但 V22 卡片未提供该按钮。
_Avoid_: 把点击查看内容或意图讨论当成 Grant，或把单次工具确认写成 Run 级长期许可。

**Runtime Mode（运行权限档位）**：
某条 **Session** 当前允许的自治程度，代码枚举含 `approval-required`（逐次询问）、`auto`（自动审查）、`auto-accept-edits`（自动编辑）与 `full-access`（完全访问，默认档），决定高副作用调用直接放行、自动评估还是转交人工确认。
_Avoid_: 叫成“模型模式”或“系统安全总开关”。

**Auto-Review（自动审核）**：
在 **Runtime Mode** 处于自动审核档位时，于高副作用动作执行前由确定性规则与裁判模型共同完成的自动安全评估。现行在线 Pi 扩展（`mcpExtension.ts`）在所有档位先执行敏感路径/越界/高危命令确定性检查；`auto` 档的灰区调用交 HTTP 裁判端点（`PIONEER_AUTO_REVIEW_JUDGE_URL`）评估，未配置、异常、高风险或超 3 秒超时一律 Fail-Closed 转人工权限卡。该在线扩展钩子当前随 Pi 驱动注入，尚未改为 Settings 内嵌模型配置。
_Avoid_: 混同于事后代码审查或全权自动放行。

**Checkpoint（变更检查点）**：
在支持的工作区执行修改前后由服务端捕获的可逆恢复点。Git 仓库使用 Git 检查点；无 `.git` 且已有 `.jj`、本机 `jj` 可用时可通过受护 `GuardedJjVcsDriver` 记录/恢复操作点（适配器自身绝不执行 `initRepository`）。非 Git 普通目录当前标记为无检查点（`missing`），旧单文件原子日志降级已移除；V22 前端当前展示检查点 Diff，尚未提供一键回退按钮。
_Avoid_: 把 **Diff** 预览当成已建立 Checkpoint。

**Egress Manifest（外发材料清单）**：
历史安全模型中的外发材料确认清单，其实现模块已随 T3 Code replatform 从工程运行时移除。现行工程对话不再以 Run 级 Egress Manifest 绑定外发材料（`@` 引用仅插入路径文本），相关只读材料范围约束保留在库级三槽微内核的 `m5a/v1` 实验工具与上下文中。
_Avoid_: 把工作区只读权限当成允许全部外发，或把历史 Egress Manifest 写成当前在线机制。

**Diff（改动对比）**：
任务执行前后文件内容的差异视图，用于审阅实际变更。
_Avoid_: 把看到 Diff 当成已经验收或交付。

**Check & Deliver（验收与交付）**：
Check 指任务结果通过自动检查或人工核对的状态；Deliver 指验收通过后的显式确认发布动作。
_Avoid_: 把“文件已改写”或“打开了预览”直接写成已完成交付。

### 构建形态

**Exhibition Build（展览演示构建）**：
专用于线下展台与评审体验的离线便携构建，内置可控任务剧本与全套可交互 DEMO 面板，不依赖网络与真实模型凭证。
_Avoid_: 把展览构建中的剧本演示数据当作真实模型运行证据。

**Engineering Build（工程构建）**：
用于日常开发、自动化测试与 M5 学术对比实验的正式构建，客户端通过鉴权 HTTP/WS RPC 连接 `@pioneer/server` **Control Plane**，运行真实 **Agent Driver** 与安全校验，不含任何展览演示剧本。
_Avoid_: 在工程构建中混入演示假数据或跳过安全校验。
