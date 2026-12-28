# 2026-12-25 外部架构审计报告审阅与入库说明

> 状态：**候选外部评审材料（黑盒审计），非已批准需求、架构规格或里程碑事实**。  
> 审阅对象：[外部架构审计原稿](source/external-architecture-audit-2026-12-25.md)（逐字节留存自用户提供的 `pasted-text.txt`，`50,115` 字节，复制时 SHA-256 为 `B24AFA4ABCC5C3F9EC2497B9AD73575E323AFC577E6C325DB07C6F99CD391D7D`）。  
> 核对日期：2026-12-25；核对基线：`origin/main`（`2ae0ffc`；毕业论文草稿快照当前位于独立分支 `backup/pre-repair-thesis-and-docs-2026-12-24` @ `598d7af`，尚未合入 `main`）。

## 归档边界与原稿说明

原稿在导言明确声明未能读取 `OasisViridis/Pioneer` 仓库内部源码、`package.json`、IPC 定义与完整 README，仅基于 GitHub 公开简介、历史仓库脉络与外部资料做黑盒架构拷问。因此：

- **全文作为研究输入与答辩攻防参考留存**，不自动改写 [PLAN.md](../../PLAN.md)、[ROADMAP](../../themasterplan/ROADMAP.md) 或现行 [Pioneer V22 设计基线](../design/pioneer-v22/README.md)。
- **原稿存在 4 处内嵌图表槽位缺失**：纯文本粘贴稿在第 38、60、78、134 行附近的连续空行处缺失原版配图/架构图，保留原样未人工补画。
- **外部引文未经本轮独立复核**：原稿引用了多项 2025–2026 年论文编号、CVE 编号、GitHub 星标与性能基准，但未附直达参考文献链接。任何条目进入毕业论文或答辩材料前，均须逐条回溯一手来源核验真实性、编号、年份与统计口径。

## 仓库事实纠偏

原稿因黑盒视角，在题目定位、时间线、UI 形态、运行时依赖、安全落地状态与测试工具链六个方面与本仓现状存在显著偏差。下表按代码与文档事实逐项记账：

| 原稿假设 / 判断 | 本仓可核实事实 | 证据入口 | 处置 |
| :--- | :--- | :--- | :--- |
| 课题名称写作「模块化 AI Agent 交互系统的设计与实现」，并按计算机/软件工程专业口径评审 | 已于 2026-10-08 按导师意见确认正式题目为《基于TypeScript的模块化智能体交互系统设计与实现》，属数字媒体技术专业 2027 届毕业设计 | [选题收敛说明](../../选题收敛说明.md)、[填表基准](../academic/2026-10-08-topic-and-form-baseline.md) | 论文与答辩口径一律以 2026-10-08 正式题目和数媒专业定位为准 |
| 判断距春季盲审仅余 12–16 周，要求立即启动 12 周 P0/P1/P2 重构冲刺 | 唯一硬锚点为 2027 年 6 月毕业；M4 已于 2026-12-15 完成，M5（2026.12 下旬 – 2027.03）已进入 `IN PROGRESS`（工程打磨、深色主题与 S1 安全加固等多批 PR 已合入，仍开放 #167/#172/#132/#133），M6（2027.04–06）为封版与答辩 | [PLAN.md](../../PLAN.md)、[ROADMAP](../../themasterplan/ROADMAP.md) | 不采纳“12 周推倒重构”排期，维持 M5/M6 收敛节奏 |
| 沿用早期公开简介中的「海报墙 → 多标签会话 → 可停靠面板（假定 Dockview / FlexLayout / `xterm.js` / Popout 窗口）」 | M4 工程构建已迁至 Pioneer V22（284px 分拣侧栏 + 书封首页 + 760px 对话流 + 就地权限卡 + 悬浮输入器 + 右侧单一检查器 + 全局覆盖层，会话存储 v9 含 Triage 三态）；未引入 Dockview、FlexLayout 或 `xterm.js`；[PLAN.md](../../PLAN.md) 已将递归 `PNode` 分栏树、真实命令行沙箱、完整 Git 远端客户端与托盘常驻列入防发散红线 | [Pioneer V22](../design/pioneer-v22/README.md)、[迁移矩阵](../design/pioneer-v22/IMPLEMENTATION-MATRIX.md)、[apps/desktop/package.json](../../apps/desktop/package.json) | 保留 V22 实装边界，不回退到多窗 Popout 或第三方停靠引擎 |
| 担忧自研推理循环、硬编码 CLI 封装、`child_process`（`shell: true` 僵尸进程）、`chokidar` `EBUSY` 锁冲突、同步 `safeStorage` 及本地无鉴权 HTTP/WS 端口 | 工程构建在主进程内嵌 `@earendil-works/pi-agent-core` 与 `@earendil-works/pi-ai` `1.4.0`；`apps/desktop/src/` 中 `child_process`、`chokidar`、`safeStorage`、`shell.openExternal` 均零命中，且不暴露本地管理 HTTP/WS 端口 | [apps/desktop/package.json](../../apps/desktop/package.json)、[pi-adapter.ts](../../apps/desktop/src/main/harness/pi-adapter.ts)、[index.ts](../../apps/desktop/src/main/index.ts) | 上述 Windows 子进程与文件监听陷阱当前未触发，记为未来若引入外部 CLI/终端/监听时的前置检查项 |
| 将三区沙箱、窄 Preload、`senderFrame` 校验、导航/弹窗拦截、`@electron/fuses`、敏感路径写保护列为待建 P0 | 大部分红线已落地：`window.ts` 锁定 `contextIsolation: true`、`nodeIntegration: false`、`sandbox: true`；`security.ts` 配置 CSP、`will-navigate`、`will-redirect`（`isAllowedRedirectUrl`）、`will-attach-webview` 与 `setWindowOpenHandler` deny；`preload/index.ts` 暴露窄契约 `window.pioneer`；`ipc.ts` 校验 `event.senderFrame === trustedContents.mainFrame` 及渲染 URL；`forge.config.ts` 已启用 `@electron/fuses`（关闭 `RunAsNode` / `EnableNodeOptionsEnvironmentVariable` / `EnableNodeCliInspectArguments`，开启 `EnableCookieEncryption` / `EnableEmbeddedAsarIntegrityValidation` / `OnlyLoadAppFromAsar`）；`scanner.ts` 只读扫描不执行仓库脚本；`read-only-tool-policy.ts` 与 `write-execution.ts` 以 `isSensitiveEntryName` 拦截隐藏点文件/点目录、密钥与凭据文件名，`write-execution.ts` 负责原子写与受控写入执行（`WRITE_LIMITS.targetBytes` = 1 MiB），`agent-edit.ts` 实施 `edit_file` 64 KiB（`EDIT_FILE_BYTES`）限制，`read-only-tools.ts` 实施只读 64 KiB 限制；PR #180 已进一步补齐结果审阅 provenance、Windows 8.3 短名别名拦截与 grant/search 预算收敛 | [window.ts](../../apps/desktop/src/main/window.ts)、[security.ts](../../apps/desktop/src/main/security.ts)、[preload/index.ts](../../apps/desktop/src/preload/index.ts)、[ipc.ts](../../apps/desktop/src/main/ipc.ts)、[forge.config.ts](../../apps/desktop/forge.config.ts)、[scanner.ts](../../apps/desktop/src/main/catalog/scanner.ts)、[read-only-tool-policy.ts](../../apps/desktop/src/main/harness/read-only-tool-policy.ts)、[read-only-tools.ts](../../apps/desktop/src/main/harness/read-only-tools.ts)、[agent-edit.ts](../../apps/desktop/src/main/harness/agent-edit.ts)、[write-execution.ts](../../apps/desktop/src/main/write-execution.ts)、[security-hardening-s1.test.ts](../../tests/contract/security-hardening-s1.test.ts) | 可在后续小修中顺手复核三处细节：是否显式调用全局 `app.enableSandbox()`、打包后留存 `npx @electron/fuses read` 文本证据供论文引用、以及确认非点文件配置（如根目录规范文件）的写入审批边界 |
| 将 Vitest、Playwright `_electron` 与对比实验安排在重构第 9–12 周 | 仓库已建立完整分层门禁：`pnpm check`（含设计检查、格式、lint、typecheck、Contract / Prototype / Real E2E 三层测试与打包冒烟）、`pnpm test:visual`（Windows 1440/900/640 像素基线）、`pnpm acceptance:packaged`（成品安装包冷启动只读验收）以及冻结的 M5-A 对比实验协议与脱敏采集/分析工具链（各层用例数与证据边界见 `TEST_INFRA.md`） | [TEST_INFRA.md](../../TEST_INFRA.md)、[docs/experiments/README.md](../experiments/README.md) | 保持既有门禁与实验证据分级，不把受控先导混入真实实验结果 |

## 可吸收参考与暂不采纳边界

### 1. 可直接服务 M5/M6 论文与答辩准备的输入（不扩工程范围）

- **答辩攻防叙事**：第七节关于“为什么不是套壳工作台”“Windows 11 上 Electron 与 Tauri/WebView2 的内存与同构权衡”“可观测不等于自动可信任”“零信任边界与安全红线”的辩护角度，可直接提炼进论文第 1、4、6 章及答辩问答提纲（具体数字须回溯一手出处后再引用）。
- **交互监督评估视角**：第三节强调的“认知可达性 + 因果控制力”与“防范整洁界面诱发虚假信心”的观点，适合用于校准论文对就地权限卡、改动对比与停止/恢复闭环的论述。
- **人因评估备选补充**：当前冻结的 M5-A（`docs/experiments/m5a/v1/`）面向同模型同任务的 Harness 量化对比；若论文第六章需要补充交互侧主观与任务评估，可评估增设小规模被试内对照（SUS 原版 10 题 + Raw NASA-TLX），但需另行立项并独立留存原始记录，不修改已冻结的 `m5a/v1` 协议。

### 2. 与核对基线（`2ae0ffc`）冲突、默认不采纳的重构提议

> 注：本节反映 2026-12-25 核对基线 `2ae0ffc` 时的现行路线图判断；后续若通过新 ADR 修订路线图，以最新 [PLAN.md](../../PLAN.md) 与 `docs/adr/` 为准。

- **替换 Pi 底座为 ACP Client（`@agentclientprotocol/sdk`）与多异构 CLI 适配**：当前工程已固定复用 Pi 1.4.0 且 M4 已封口；接入外部 CLI 子进程会额外引入跨代理维护与子进程清理面，与 M5/M6 聚焦实验与论文的目标冲突。
- **新增 MCP Apps（`ui://` 沙箱 iframe）第三方扩展面板与 `UtilityProcess` / `MessagePort` 重写**：超出当前毕设验收边界，不作计划内工程承诺。
- **将 `TheMasterplan` 与 Guarded Jujutsu（`jj`）重写为应用内置 VCS 回滚引擎**：当前 `PLAN.md` 明确不做完整 Git/VCS 客户端，且不应为成品引入系统级 VCS 二进制运行依赖；`TheMasterplan` 继续作为交付治理方法论，不在 M5 阶段硬塞进桌面运行时。

### 3. 外部数据与引文采用门槛

原稿中所有外部数字与案例（包括但不限于 `CVE-2026-82533`、`CVE-2026-70094`、`CVE-2026-48124`、`arXiv:2507.08149`、`arXiv:2609.00006`、`arXiv:2611.13287`、`arXiv:2612.01143v1`、竞品星标数及 Electron/Tauri 实测对比数值）均属于**待核实二手转述**。在毕业论文正文、参考文献或答辩 PPT 引用任意一条前，必须核实原始公告、论文或官方仓库的一手页面，并按 `GB/T 7714-2025` 补全作者、题名、出处、日期与可访问链接。

## 二轮白盒审计衔接索引

若后续按原稿第八节发起二轮白盒代码审查，本仓库对应入口如下：

1. **目录树与依赖清单**：根目录 `package.json`、[apps/desktop/package.json](../../apps/desktop/package.json)、[README.md](../../README.md)
2. **主进程安全、IPC 与 Preload**：[apps/desktop/src/main/index.ts](../../apps/desktop/src/main/index.ts)、[window.ts](../../apps/desktop/src/main/window.ts)、[security.ts](../../apps/desktop/src/main/security.ts)、[ipc.ts](../../apps/desktop/src/main/ipc.ts)、[forge.config.ts](../../apps/desktop/forge.config.ts)、[apps/desktop/src/preload/index.ts](../../apps/desktop/src/preload/index.ts)
3. **Harness 适配与写入边界**：[apps/desktop/src/main/harness/pi-adapter.ts](../../apps/desktop/src/main/harness/pi-adapter.ts)、[run-manager.ts](../../apps/desktop/src/main/harness/run-manager.ts)、[read-only-tool-policy.ts](../../apps/desktop/src/main/harness/read-only-tool-policy.ts)、[read-only-tools.ts](../../apps/desktop/src/main/harness/read-only-tools.ts)、[agent-edit.ts](../../apps/desktop/src/main/harness/agent-edit.ts)、[write-execution.ts](../../apps/desktop/src/main/write-execution.ts)
4. **V22 渲染界面与会话持久化**：[apps/desktop/src/renderer/](../../apps/desktop/src/renderer/)、[session-state-store.ts](../../apps/desktop/src/main/session-state-store.ts)
5. **毕业论文与学术基线**：[选题收敛说明](../../选题收敛说明.md)、[填表基准](../academic/2026-10-08-topic-and-form-baseline.md)（毕业论文草稿 `thesis/` 当前保存在分支 `backup/pre-repair-thesis-and-docs-2026-12-24` @ `598d7af`）
