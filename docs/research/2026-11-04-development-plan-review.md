**Pioneer 开发计划审阅与调整建议 · 2026-11-04**

结论：依赖粒度过粗、规划状态失真、通用基础设施先于实际任务价值扩张，这三项有直接证据。代码存在可具体消除的重复，但不能把文件长度、安全校验或所有自研代码都当作问题。项目已经正确复用了 Pi、Electron Forge、React、Zod 和 Style Dictionary，也有固定版本的上游研究；需要改进的是把这种研究方式用于每次重要选择。

本报告是审阅建议，不替代现行里程碑或已接受的权限决定。GitHub 依赖、Issue 状态、生产代码及原有未提交计划均未修改。

**依据与边界**

- 审阅代码固定为远程 main [`c8521f20`](https://github.com/OasisViridis/Pioneer/tree/c8521f20f58a855895916a186e63169ea7f3832c)。本地 `origin/main` 与远程 API 返回相同 SHA，通过 `git archive` 导出只读分析。
- 当前工作目录在旧分支 `feat/intent-summary-removal`、`c246bf8`，且两份计划已有未提交修改；不能以这个目录的代码代表当前主线。
- 已查询全部 Issues、开放 PR、#17—#32 等票的原生依赖和 #29 交付评论；统计保存于[状态快照](2026-11-04-development-plan-snapshot.json)。状态随后可能变化。
- 这是静态计划、实现与来源审阅；没有重新运行主线产品测试、真实 Provider、Windows 人工验收，也没有测量开发吞吐或维护工时。以下复杂度与排期判断不是性能实测结论。

**1. 优先修正的问题**

| 优先级 | 发现与证据 | 影响 | 最小调整 |
| --- | --- | --- | --- |
| P1 | #17—#32 的 16 张票中，11 张开放、10 张有开放 blocker；24 条总依赖中仍有 14 条开放阻塞边，只有 #19 没有开放 blocker，且它已有在途 PR。#21 正文允许先做只读审阅，原生依赖却要求整个 #20 完成。 | 可独立实现的用户功能也进入长队；票文与领取规则互相矛盾。 | 区分开工所需产物和最终验收条件，按下表改依赖及范围。 |
| P1 | [#9](https://github.com/OasisViridis/Pioneer/issues/9) 顶部仍称 #13 开发中、PR #16 未合并、真实 Provider 为 NOT_RUN；实际 #13/#17/#25 已关闭。主线计划仍写 #13 开放，且保留已由 #41 删除的意图核对；ROADMAP 仍预设 M4 WebSocket/SSE。 | Agent 从不同入口得到不同施工方向，可能重做已交付功能、恢复已删除交互或新增无需求传输。 | #9 只维护当前队列与链接；ROADMAP 只维护里程碑；规格保留行为要求，删除重复进度镜像。历史记录明确标日期。 |
| P1 | [#29 关闭说明](https://github.com/OasisViridis/Pioneer/issues/29#issuecomment-6584787923) 明确交付 [PR #67](https://github.com/OasisViridis/Pioneer/pull/67) 未合并，真实先导未运行；依赖 API 已把 #29 算作解除。 | 原生 closed 状态无法证明下游所需工具、协议和数据在主线可用。 | 下游开始消费时核对具体 merge SHA、产物及适用证据；#9 明示“票已关闭、产物待合并、真实先导待运行”。文档决策票可按其接受条件关闭，不能把所有关闭都解释为代码已交付。 |
| P1 | 当前写入 UI 的 main 入口生成 `原文本 + WRITE_EXECUTION_PREVIEW_MARKER`，不是来自任务结果的通用修改建议；renderer 仅展示追加片段。但共享写入契约已支持最多 16 个目标、执行器已有批次日志与失败分类。 | 安全底座投入已较多，用户从真实任务获得有用修改的链路仍缺一段；继续扩充操作矩阵会延迟价值验证。 | 下一条交付接通“一次真实任务 → 单个文本建议 → 审阅 → 批准 → 写盘 → 冲突拒绝/安全恢复”，暂不扩到通用批量编辑。 |
| P2 | `RunPort` 在 renderer 手写一遍授权、启动、停止、游标和上下文请求结构；shared 的 `RunDesktopApi` 已定义同类方法。 | 同一协议修改需要跨文件同步，手写 `code: string` 还弱化错误类型。 | 直接使用 shared 类型的 `Pick`，或按方法引用参数/返回类型；保留测试 seam，不引入新框架。 |
| P2 | 设计交付已扩展到 11 个 `tools/design-*.mjs`、2,808 行（含空行/注释，不含 Worker/测试），包含自建 Git tree/commit/ref/PR 发布与回传；#37 仍开放。 | 自动化本身成为持续开发的产品；维护收益尚不能由代码量或通过测试推断。 | 保留已工作的 tokens、映射和视觉校验；新增 webhook/回传能力按真实重复需求安排，保持不阻塞产品队列；比较现有薄适配与官方 CLI/成熟 Action 的维护成本。 |

上述写入是**真实磁盘行为的受控安全切片**，不应指为伪造执行，也不因此要求重新打开 #19 的既有授权决定。问题是产品价值链尚未完整。PR #83 的 head `051fd30a` 中也仍保留该固定 marker；本报告不干预该 PR 的当前交付。

代码依据均绑定主线快照：[写入准备](https://github.com/OasisViridis/Pioneer/blob/c8521f20f58a855895916a186e63169ea7f3832c/apps/desktop/src/main/write-execution.ts#L214)、[追加预览](https://github.com/OasisViridis/Pioneer/blob/c8521f20f58a855895916a186e63169ea7f3832c/apps/desktop/src/renderer/components/ChangeApprovalReview.tsx#L98)、[目标上限](https://github.com/OasisViridis/Pioneer/blob/c8521f20f58a855895916a186e63169ea7f3832c/apps/desktop/src/shared/contracts/write-permission.ts#L22)、[RunPort](https://github.com/OasisViridis/Pioneer/blob/c8521f20f58a855895916a186e63169ea7f3832c/apps/desktop/src/renderer/state/run-view.ts#L77)、[RunDesktopApi](https://github.com/OasisViridis/Pioneer/blob/c8521f20f58a855895916a186e63169ea7f3832c/apps/desktop/src/shared/contracts/run-ipc.ts#L153)、[设计发布实现](https://github.com/OasisViridis/Pioneer/blob/c8521f20f58a855895916a186e63169ea7f3832c/tools/design-delivery.mjs#L460)。

**2. 逐票解阻方案**

箭头表示前项完成后后项才能领取。当前最长未完成路径有 7 张票、6 条边，例如：

```mermaid
flowchart LR
  A[19 修改] --> B[20 恢复]
  B --> C[21 结果审阅]
  B --> D[23 限定命令]
  C --> E[24 M3 验收]
  D --> E
  E --> F[27 Windows]
  F --> G[31 终验]
  G --> H[32 归档]
```

这不是循环依赖，也不说明所有边都错误；问题是把完整工作包完成当成独立小切片开工的必要条件。现有领取规则与设计自动化都会执行这个阻塞：见[frontier 规则](https://github.com/OasisViridis/Pioneer/blob/c8521f20f58a855895916a186e63169ea7f3832c/docs/agents/issue-tracker.md)及 [design gate](https://github.com/OasisViridis/Pioneer/blob/c8521f20f58a855895916a186e63169ea7f3832c/tools/design-delivery.mjs#L427)。仅在正文写“可以并行”不能解除机器门禁。

| 既有票 | 原生依赖调整建议 | 可交付范围 | 仍须满足的条件 |
| --- | --- | --- | --- |
| [#19](https://github.com/OasisViridis/Pioneer/issues/19) | 保留 #17/#18 | 完成当前 PR 的承诺，再以同一工作包的小 PR 接真实单文件建议；不重新发一组研究/决策票。 | 现有授权、目标版本校验、结果来源与取消语义。当前 PR 不被临时强塞新范围。 |
| [#20](https://github.com/OasisViridis/Pioneer/issues/20) | 保留 #19 | 首先支持已交付单文件操作的恢复；批量恢复另列未支持范围。 | 不覆盖用户新编辑；恢复前核对当前状态；失败保留现场。 |
| [#21](https://github.com/OasisViridis/Pioneer/issues/21) | 将 #20 换为 #19 的可消费结果交付；#17 已完成 | 优先复用已有 Changes 面板，展示真实来源、建议/已应用/失效状态；已有实现不再做第二套。 | 与恢复相关的最终状态在 #20 可用后集成验收；不将只读 UI 当作恢复已完成。 |
| [#26](https://github.com/OasisViridis/Pioneer/issues/26) | 删除整票对 #20 的开工阻塞，先接受只读切片范围 | 一个利用现有 read/list/search 的可重复 Runbook；复用既有 schema、预算和宿主策略。 | 写能力仍等待 #19/#20；若保留在本票承诺内，未完成前不能整票关闭。 |
| [#27](https://github.com/OasisViridis/Pioneer/issues/27) | 将 #24/#26 移到按所含功能适用的最终候选清单；保留已闭 #25 历史关系 | 独立安装、源码目录外启动、升级/坏档保护、输入法与 DPI 验证立即可推进。复用已闭 #53 的成品自动化。 | 后续功能改变成品时按影响复验；M3 未验收不能声称最终全功能包完成。 |
| [#30](https://github.com/OasisViridis/Pioneer/issues/30) | 对当前只读实验移除 #24/#26；保留 #29 的具体产物门 | #29 协议是只读检索对比，不依赖命令执行或通用能力库；实现章节与分析准备可先行。 | PR #67 所需产物先可消费，补齐真实采集入口与运行授权；正式数据固定软件/协议版本，不能混入受控先导。若实验增加写操作，再增加该操作的必要前置。 |
| [#23](https://github.com/OasisViridis/Pioneer/issues/23)、[#24](https://github.com/OasisViridis/Pioneer/issues/24) | 保留 #23←#22/#20，#24←#21/#23 | 一项已批准的命令与 M3 验收。 | 这是副作用与里程碑的真实前置；本轮不以“简化”为由取消已承诺命令或安全要求。 |
| #28、#31、#32 | 保留现有依赖 | 可选陪伴、最终验收、归档。 | 核心交付继续不依赖 #28；#31/#32 是合理汇总门。 |
| [#37](https://github.com/OasisViridis/Pioneer/issues/37) | 继续独立于产品主链 | 已有设计交付的维护与真实集成验收。 | 保留现有用户承诺和未完成状态；任何缩减范围单独记录接受决定，不能把未验证 webhook 标为完成。 |

该方案合计删除 5 条整票硬依赖、替换 1 条；按本次快照，开放阻塞边由 14 降到 9，开放被阻塞票由 10 降到 7。#19/#26/#27 可形成独立入口；#30 虽不再被写入链阻塞，仍缺 #67 合并产物、采集入口与真实运行条件。这些数字是图结构变化，**不是交付提速承诺或必须达到的 KPI**。执行时同步正文及自动化消费规则，不只删 GitHub 边。

**3. 代码与复用：按收益排序，避免一次性重写**

| 对象 | 判断 | 建议 |
| --- | --- | --- |
| Pi Agent loop、模型流与停止 | 已复用 `pi-agent-core`/`pi-ai` 1.4.0，并非重新造 loop。 | 保持；新增需求先核对固定版本能力。不要为“成熟框架”再接一套 Agent SDK。 |
| RunPort 与 shared 协议 | 有可直接消除的类型重复。 | 作为第一个小重构；统一类型后运行 typecheck 与现有 Run/IPC 回归。允许测试 adapter 填同一接口，不要求创建抽象类。 |
| RunManager / RunViewStore | 当前各约 1,509 / 925 行，只作为审查定位；真正问题是授权、事件投递、上下文投影、持久化回调集中变化。 | 在下一次触及相关职责时提取私有模块或纯投影函数，一次只动一种职责；保持一个 Run 权威状态，不扩展新的 public API，不按行数机械拆文件。 |
| 写入与恢复 | 首个 UI 操作仅为追加，执行层已接受批量目标。文件系统事务不能假定由 Git 或某个库自动解决。 | 产品支持矩阵先固定为一种单文件文本操作；复用已有 `atomic-file`、路径检查、journal。既有多目标契约的缩减需兼容性评估，不能直接删除。拒绝默认整目录回滚和自动补偿覆盖。 |
| 文本 Diff | 当前几十行追加预览与当前固定 marker 相匹配，不是完整 Diff 算法。 | 要支持任意文本替换时，先试成熟 [jsdiff](https://github.com/kpdecker/jsdiff) 的文本差异能力；测试 CRLF、Unicode、缺尾换行与超限输入。不要自行扩为通用 diff/merge 引擎，也不要为成品引入系统 Git 安装依赖。 |
| 停靠布局 | 主线明确是自研两列布局，未安装 Dockview；旧计划的名称不能视为实际依赖。 | 若需求仍是两列，保留简单实现；只有确需任意分组/浮窗才比较 [Dockview](https://dockview.dev/) 与维护现有代码，核对所选版本许可、持久化与键盘行为。当前不建议迁移。 |
| 设计发布 | 已有安全输入校验与不覆盖人工改动的专用逻辑，不能整批换工具后丢掉。 | 本地路径比较 [gh pr create](https://cli.github.com/manual/gh_pr_create)，CI 路径比较 [create-pull-request](https://github.com/peter-evans/create-pull-request)。只在支持现有授权、去重、分支保护与最终 SHA 校验时替换通用发布部分；保留项目专属策略。 |
| 测试与证据 | 三层测试及真实 Provider/人工验证有清楚职责，不能因排期长而混淆。 | 保持交付 `pnpm check`。日常用受影响测试快速反馈；同一个事实只保留一份版本化记录，其他文档引用。外部回填不成为无关产品改动的额外验收门。 |

明确保留：main 的授权与窗口身份校验、路径/符号链接防逃逸、外发材料范围、目标版本比较、停止超时、真实副作用记录、坏档保护。ACK/分页补读、多窗口和历史恢复已有现行需求，不能未经替代方案验证就删除。旧 ProjectWorkspace/RuntimeLifecycle 已从当前主线删除，本轮不重复建议清理它们。

Pi 的取舍已有[固定版本研究](https://github.com/OasisViridis/Pioneer/blob/c8521f20f58a855895916a186e63169ea7f3832c/docs/research/2026-10-23-p2-pi-host-adapter.md)和[上游 Agent 源码](https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/agent/src/agent.ts)。`coding-agent` 的会话持久化/分支能力不等于需要替换现有 Pioneer Session；这会引入迁移和双写成本。Schema、工具名称或模型提示也不能替代宿主权限检查。

**4. 将“Agent 自行选规则”改为有依据的默认选择**

这里首先指**开发 Agent 如何作工程决策**，不应直接推导成取消产品里的智能体能力。日常可逆实现仍由 Agent 执行；涉及新增框架、通用状态机、传输或权限语义时，在现有 Issue/PR 中补一小段比较即可，不再派生 research → decision → implementation 三连票。

每次重要选择用五行记录：

1. 用户现在要完成的具体动作与现有缺口。
2. 仓库已有能力、成熟库/官方实践、最小自研三个候选；不适用的说明原因。
3. 官方文档/源码链接与适用版本；核对许可、平台和权限边界。
4. 本次选择及明确不支持的范围；替代方案为何更重或不满足需求。
5. 最小行为验证、失败时如何撤回，以及以后何种实际需求才值得升级。

一般选择无需新增审批；扩大外发/写入/命令权限、改变已接受产品范围及发布合并仍按既有要求处理。调研做到足以辨别候选和验证关键风险即可，不要求穷尽生态。

| 一手实践 | 可采用的规则 | 在本项目中的落点 |
| --- | --- | --- |
| [DORA：小批次交付](https://dora.dev/capabilities/working-in-small-batches/) | 工作应可独立验证，尽量在小时至数天内完成；批次拆小后不再重新捆成一个大验收等待链。 | 一个小 PR 交付一条用户行为或必要安全不变量；长周期 Issue 内用清单推进，不按每个接口/失败码增票。 |
| [Google：代码审阅关注点](https://google.github.io/eng-practices/review/reviewer/looking-for.html) | 审查是否需要此复杂度，以及是否为了当前不需要的通用性过度设计。 | 评估新增状态、重复规则和调用方负担；“多拆几个文件”不能自动证明简洁。 |
| [Fowler：YAGNI](https://martinfowler.com/bliki/Yagni.html) | 未出现需求的能力可以延后，持续重构与可变更性仍有价值。 | 暂不扩展多文件操作、第三方插件广度和新传输；不回退已验收的安全功能或会话分支。 |
| [Anthropic：Building effective agents](https://www.anthropic.com/research/building-effective-agents) | 明确、可描述的步骤优先固定 workflow，需要灵活探索时再用自主 agent，并验证复杂度收益。 | 文件批准、发布、回填走确定规则；代码探索可继续用 Pi Agent。该文注明工具生态已变化，此处采用设计原则，不照搬旧 SDK 推荐。 |

**5. 下一轮实施顺序与验收结果**

下表是顺序建议，不是未经估算的工期承诺。保持一个主要整合负责人，独立研究、成品验证与文稿可以并行；单一负责人不等于所有工作都必须沿一个总串行队列。

| 顺序 | 使用既有入口 | 本轮应看得到的结果 |
| --- | --- | --- |
| 先校正计划 | #9、现役计划、ROADMAP | 当前 main、开放 PR 与下一项一致；#29 的合并/真实先导缺口显式可见；已删意图卡和非必要新传输不再成为未来任务。采用后用本报告替换相应旧段落，不长期增加第四份进度源。 |
| 收完在途工作 | #19 / PR #83，#29 / PR #67 | 各自按已有范围审阅、验证并完成正常交接；真实模型数据缺口继续保留。本报告不授权合并。 |
| 跑通最小有用修改 | #19/#20/#21 | 单文件建议来自实际任务结果，完整改动可审阅；批准内容与落盘一致；目标被用户改过时拒绝；恢复不覆盖用户新编辑。实际支持范围与产品文案一致。 |
| 并行验证可用产品 | #27，必要时 #26 的只读切片 | 源码树外安装/启动/会话恢复；一个确有用户用途的只读 Runbook。没有写能力不因此等待整个 P4。 |
| 并行准备实验 | #29/#30 | 协议与采集工具可消费；受控验证与真实先导分开；基于已批准材料完成真实先导后，才决定正式预算和冻结数据。 |
| 后续补全承诺 | #23/#24，#31/#32 | 限定命令与 M3 验收保留；最终冻结、论文和归档只消费对应版本的真实成果。#37 与 #28 不扩大产品关键路径。 |

评价改善用现有 Issue/PR 时间戳和验证记录即可：观察等待 blocker 的时间、从开工到可运行演示的时间、因重复协议/过期文档造成的返工、自动化每次需人工修复的次数。先收集基线，再判断改动有效；不预设节省比例，也不为这些指标再建一个管理平台。

本轮产物只有审阅建议与状态快照。当前工作目录的 `pnpm verify:repository` 已通过（6/6）；未运行主线完整 `pnpm check`，产品运行结果继续以各自版本的既有记录为准。
