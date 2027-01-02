# 第6章 测试与评估

本章严格遵循仓库 `TEST_INFRA.md` 确立的证据分类红线，报告 Pioneer 的分层质量门禁体系、架构迁移后的实跑验证事实、`m5a/v1` 同模型对照实验冻结协议与当前状态，以及现存局限性与效度威胁。全文绝不将冻结 M1 原型测试（Prototype Tests）混作 Electron 运行证明，也绝不将受控先导工具链输出或未执行实验虚构为模型效果结论。

## 6.1 分层测试策略与现行质量门禁体系

针对多进程桌面外壳、独立异步控制平面、真实伪终端、多驱动接缝与冻结实验脚本共存的系统形态，Pioneer 建立六类独立证据层及聚合门禁 `pnpm check`，如表 6-1 所示。

表: 表6-1 现行分层验证体系与证据边界对照表（对齐 `TEST_INFRA.md`）
| 验证层级 | 执行命令 | 测试对象与运行环境 | 证明边界（能证明 / 不能证明） |
| :--- | :--- | :--- | :--- |
| **契约测试** | `pnpm test:contract` | 26 个 Vitest 测试文件：桌面壳 IPC、安全基线、V22 工作台与覆盖层、`@t3tools/provider-pi/pioneer` 三槽微内核与 `m5a/v1` 导出库、在线 `mcpExtension` Auto-Review 接缝、`GuardedJjVcsDriver`（本机含 `jj` 时执行真实 `jj` CLI 检查点捕获/对比/回滚） | 证明模块接口、状态机与接缝契约；不含完整 Electron GUI 渲染 |
| **原型测试** | `pnpm test:prototype` | 冻结的 M1 模拟器（Prototype Tests，210 项用例）及静态/对抗探针 | **仅证明历史 M1 原型状态机行为，不是 Electron 或 E2E 证据** |
| **服务端实时冒烟** | `pnpm smoke:server` | `apps/server/smoke.ts` 拉起真实 `@pioneer/server`（loopback HTTP/WS + `statev2.sqlite`） | 证明 401 拒绝、RFC 8693 换票、WS 票据、快照 RPC、Git 探测与真实 PTY 创建 |
| **真实 E2E** | `pnpm test:e2e` | 先构建 `@pioneer/web` 与 `@pioneer/desktop`，再由 Playwright 驱动真实 Electron（`--bootstrap-fd 0`）对接 `@pioneer/server` | 证明主进程—预加载—渲染层与真实服务端全链路（深色首帧、V22 交互、配对码、Web 静态托管、文件预览、模式切换、真实 ConPTY `Ctrl+J` 与跨重启 SQLite 持久化） |
| **实验工具链测试** | `pnpm test:experiments` | `tests/experiments/*.test.mjs`（44 项确定性 Node 测试） | 仅验证导出脱敏、数据集不变量、缺 usage 保留、分类计数与冻结哈希防漂移；不证明模型行为 |
| **展览双构建隔离** | `pnpm exhibition:verify` | 四组生产 Webpack bundle（工程/展览 × 主进程/渲染层） | 证明零跨界标记泄漏；不构成运行功能证据 |
| **独立与前置门禁** | `pnpm verify:repository` / `pnpm design:check` / `pnpm package:smoke` | 文档规范与 `210` Prototype Tests 措辞门禁；72 项 DTCG Token 与映射同步；最终桌面构建冒烟 | 保障仓库口径、Token 资产一致性与桌面可打包性 |

聚合门禁 `pnpm check` 按固定顺序串行执行：`design:check` → `format:check` → `lint` → `typecheck`（`@pioneer/desktop` + `@pioneer/web`）→ `typecheck:server`（`effect-tsgo`）→ `typecheck:provider-pi`（`effect-tsgo`）→ `test:contract` → `test:prototype` → `smoke:server` → `test:e2e` → `package:smoke`。CI 中另行并行执行 `verify:repository`、`test:experiments` 与 `exhibition:verify`。

### 6.1.1 已退役的历史测试套件说明

在 Option 2 架构迁移中，两套绑定旧版桌面 IPC 底座的历史测试套件已按 `TEST_INFRA.md` 正式退役，不再纳入现行门禁或表 6-1：

1. **旧版独立打包验收脚本（`prepare-acceptance-run.mjs` / 原 `pnpm acceptance:packaged`）**：随旧版桌面 IPC / `run-journal` 运行层被 `@pioneer/server` 替代而退役，历史记录留存于 `docs/testing/`。
2. **重构前视觉像素回归套件（`design-visual.e2e.spec.ts` / 原 `pnpm test:visual`）**：随旧 IPC 测试脚手架主动退役，目前仓库**暂无自动化像素级 diff 门禁**；PR #175 产生的浅色主题历史 PNG 仅归档于 `tests/e2e/visual-baselines/`，新 V22 + `@pioneer/server` 深色视觉基线仍待在 `#167` 中补采并经人工审阅确立。

## 6.2 工程功能、安全边界与打包验证结果

依据仓库提交记录 `docs/testing/2026-12-29-replatform-decision-log.tsv`（第 30 行 verify 记录，即第 27 条数据行），在 Option 2 重构完成提交 `6fad98f` 上曾记录过一轮全门禁实跑结果（随后 `fb3015f` 仅提交了该决策日志 TSV，未修改任何源代码；`3ed118d` 修正了 `vitest.config.ts` 中 hoisted React 解析与 `tests/contract/hash-tree.test.ts` 的 Windows junction 链接；PR 1 后续修复提交 `e6ca556`–`a0dfceb` 进一步补齐了 `PI_PRESENTATION` `"auto"` 模式声明、缺失环境变量 Fail-Closed 默认值 `"approval-required"`、`realpath` 符号链接越界加固、控制平面环境令牌剥离、CSP 源规范化以及流式期间 HTTP 重同步合并与 401 断连，并将契约测试扩充至 26 个文件 / 216 项用例）。本论文不将历史提交日志冒充定稿提交的最终重跑结果，表 6-2 如实区分历史记录基线与定稿前待重跑回填槽位。

表: 表6-2 工程质量门禁记录与定稿重跑回填表
| 门禁项目 | 历史基线记录（`6fad98f`，引自 `decision-log.tsv`） | 论文定稿提交实跑回填 |
| :--- | :--- | :--- |
| 冻结协议校验 `freeze --verify` | 退出码 0 | `[待在论文定稿提交上重跑并回填日期、SHA 与结果]` |
| 文档规范 `pnpm verify:repository` | 6/6 通过（注：本分支恢复 `thesis/` 后已复核通过） | `[待在论文定稿提交上重跑并回填]` |
| 设计系统 `pnpm design:check` | 134/134 通过（72 项 Token 与同步断言） | `[待在论文定稿提交上重跑并回填]` |
| 格式 / Lint / 多包类型检查（含 `effect-tsgo`） | 退出码 0 | `[待在论文定稿提交上重跑并回填]` |
| 契约测试 `pnpm test:contract` | 194/194 通过（含实时 Auto-Review 接缝与真实 `jj` CLI） | `[待在论文定稿提交上重跑并回填]` |
| 冻结原型测试 `pnpm test:prototype` | Prototype Tests 210/210 通过（非 Electron 证据） | `[待在论文定稿提交上重跑并回填]` |
| 服务端实时冒烟 `pnpm smoke:server` | 退出码 0 | `[待在论文定稿提交上重跑并回填]` |
| 真实 E2E `pnpm test:e2e` | 12/12 通过（真实 Electron + `@pioneer/server`） | `[待在论文定稿提交上重跑并回填]` |
| 实验工具链 `pnpm test:experiments` | 44/44 通过 | `[待在论文定稿提交上重跑并回填]` |
| 双构建隔离 `pnpm exhibition:verify` | 退出码 0 | `[待在论文定稿提交上重跑并回填]` |
| 桌面构建冒烟 `pnpm package:smoke` | 退出码 0（`6fad98f` 全门禁日志覆盖） | `[待在论文定稿提交上重跑并回填]` |

注：原生目录选择器属于确定性 E2E fixture seam 之外的系统对话框，其人工验收证据保存在 `docs/testing/m2-native-picker-smoke.md`；物理 Windows 200% DPI、`forced-colors` 高对比度、真实中文输入法（IME）与深色主题真机手感仍未完成（开放于 `#172`）。

## 6.3 M5-A 同模型对照实验设计与当前状态

### 6.3.1 冻结协议设计（`docs/experiments/m5a/v1/`）

为在同模型、同任务与可复算口径下考察信息供给方式差异，项目冻结了 `m5a/v1` 对照实验方案（`protocolId: m5a-harness-context-comparison`，`frozenAt: 2026-11-03T01:40:00+08:00`，冻结基线 `13ccfe5f0c9f8cc376aec08eb21cd91162719237`，受 `freeze-manifest.json` 保护的 13 个文件涵盖 4 份协议 JSON 与 9 个 `.mjs` 脚本）。核心参数如下：

1. **实验变体**：`V1`（`pioneer-readonly-tools`，按需只读工具 `read_file` / `list_directory` / `search_in_files` + 随需取用材料）对比 `V0`（`fixed-prefix-no-tools`，无工具单次请求，按固定文件顺序拼接 57,344 B 材料前缀并预留 8,192 B 提示与题面指令，合计 65,536 B / 64 KiB 输入预算，超限标记 `[TRUNCATED_AT_64KiB]`）。
2. **冻结语料与结构性披露**：采用冻结的 M1 参考实现 `demos/` 6 个文件，总量 396,500 B（语料清单哈希 `1557594df4dbdd7324dd4ffa4dcbf6c71607c6e99dfd5ee967f023f52bdc7f42`）。57,344 B 前缀仅覆盖 `demos/00-pioneer-workbench.html` 的前 44.9%（占总语料 14.5%），12 条任务中有 11 条的证据位于窗口之外，仅 `t05` 落在可见窗口内；该结构性差距必须在实验报告中单列披露，不得直接归因为 Harness 优劣。
3. **任务与重复设计**：共 12 条确定性只读任务，均匀分布于精确事实定位（`locate-exact-fact`）、聚合计数（`aggregate-count`）、跨文件综合（`cross-file-synthesis`）与负向防幻觉范围判断（`negative-scope`）4 个类别（各 3 条）。采用 2 变体 × 12 任务 × 3 重复 = 72 次登记尝试，执行顺序按固定种子 `m5a-2026-11-03-v1` 的 SHA-256 键序交错排列。
4. **评分、分母与统计口径**：统一要求末行输出 `ANSWER: <ASCII 值>`，经归一化与字面量 rubric 确定性判分，并通过同目录 `answers.ndjson` 支持第三方独立复算。采用三层分母（计划分母 `plannedDenominator`、已执行 `executedCount`、覆盖率 `coverage`），`not_run` 计入计划分母而不计入已执行分母，缺 `usage` 保持 `null`（标记 `source=missing`）严禁补零；主分析单位为 **12 个任务配对**（先计算各任务 3 次通过率再求差值分布），探索性精确符号检验仅标注 `exploratory-only`。正式运行总预算上限设为输入 3,000,000 tokens、输出 300,000 tokens、墙上时间 6 小时（未确认价目表前不换算货币金额）。

### 6.3.2 受控先导工具链验证（`evidenceKind=controlled`）

为在未获真实 Provider 授权前检验导出—建集—评分—分析管线完整性，仓库运行了基于合成采集包的受控先导（`docs/experiments/m5a/pilot-controlled/`，全部行标记 `evidenceKind=controlled`、`provider=none`）。其**唯一合法结论**是验证了工具链与分类边界正确性：`build-dataset.mjs` 接受 2 个采集包、拒绝 0 个，写出 18 行 `dataset.jsonl` 与 12 条 `answers.ndjson`（语料清单校验通过）；`analyze.mjs` 退出码 0，`plannedDenominator=18`、`executedCount=16`，覆盖了缺 `usage`（保持 `null`）、`failed`（`MODEL_FAILED` / `RUN_DEADLINE`）、`stopped`（`user`）、`unknown`（`host_restarted`）与 `not_run`（`AUTHORIZATION_MISSING` / `PROVIDER_UNAVAILABLE`）边界，`answers.ndjson` 复算 12/12 一致，且 13 个冻结清单内文件哈希全部匹配（仓库内另含 2 个后增导出脚本 `export-capture.mjs` 与 `lib/export-capture.mjs`，导致现行工作树下 `freeze --verify` 因未跟踪文件差异退出码为 1）。**遵照学术诚实红线，本章不引用任何受控先导中的合成完成率、合成 token 或合成耗时数字，也不将其视为模型或 Harness 效能证据。**

### 6.3.3 真实模型先导（`#132`）状态：`NOT_RUN`

截至本稿撰写日，依据 `docs/experiments/m5a/real-pilot-status.md`，真实模型先导（工单 `#132`，历史编号 `#29`）状态为 **`NOT_RUN`**。未运行原因在于尚未取得具体 Provider 名称、endpoint origin、确切 model id、凭证注入方式、允许外发材料范围、token/时间预算上限与价目表授权；按运行合同，工单标签与历史 `#13` 的 A09 单次验证均不得自动推导为本实验的调用许可。真实实验结果占位汇总如表 6-3 所示。

表: 表6-3 M5-A 真实模型对照实验（`#132`，`evidenceKind=real-provider`）结果回填表
| 评估维度 | 统计口径与输出字段 | 当前状态 / 实测值 |
| :--- | :--- | :--- |
| 实验执行状态 | `real-pilot-status.md` 状态 / 授权完整性 | **`NOT_RUN`**（授权字段未齐备） |
| 计划 / 已执行 / 覆盖率 | `plannedDenominator=72`、`executedCount`、`coverage` | `[待 #132 真实实验完成后回填]` |
| 主指标（任务级配对差值） | 12 任务 `V1 - V0` 均值、中位数、极值与完整分布 | `[待 #132 真实实验完成后回填]` |
| 描述性尝试级完成率 | `completed_pass / planned`（Wilson 95% CI，非主结论） | `[待 #132 真实实验完成后回填]` |
| Provider 报告 token 用量 | `usageCoverage` 覆盖率及 `reported` 子集均值/中位数/总量 | `[待 #132 真实实验完成后回填]` |
| 端到端耗时与工具往返 | `durationMs` 中位数 / P90、`toolCalls` 请求/成功/拒绝/取消分布 | `[待 #132 真实实验完成后回填]` |
| 探索性配对检验与一致性 | 精确符号检验（`exploratory-only`）与同格 pass 分布（0/1/2/3） | `[待 #132 真实实验完成后回填]` |

**禁止表述自检清单**（摘自 `docs/experiments/m5a/real-pilot-status.md` §5）：在 `#132` 取得授权并完成真实采集前，本文严格禁止出现以下五类表述：① 不得声称“Pioneer 比全量上下文方案更快 / 更省 token”；② 不得声称“样本量或成本已验证”；③ 不得用受控先导的完成率、token 或耗时冒充真实模型结果；④ 不得用 `#13` 的 A09 单次验证记录顶替本实验 72 次登记样本；⑤ 不得从旧授权、旧结果或票据标签推导新的外部调用许可。

## 6.4 局限性与效度威胁

1. **真实模型对照实验尚未运行（`#132`）**：在未完成 72 次真实 Provider 采集前，本文只能论证交互架构、安全机制与实验管线的工程可实现性与可复算性，无法就上下文效率或任务完成率给出实证结论。
2. **物理 Windows 真机人工验收开放（`#172`）**：`docs/testing/issue172-windows-manual-qa.md` 仍为未勾选模板，物理 Windows 200% DPI 缩放、系统高对比度（`forced-colors`）、真实中文输入法（IME）候选框与深色主题观感尚待真机人工核查。
3. **自动视觉像素回归待重构（`#167`）**：重构前旧套件 `design-visual.e2e.spec.ts` 已随旧 IPC 脚手架退役，目前尚无针对 V22 + `@pioneer/server` 深色基线的自动化像素 diff 门禁。
4. **实验协议内部与外部效度限制**：`m5a/v1` 中 V0 为刻意弱基线（无检索、无工具且仅覆盖 14.5% 语料），且 V1 与 V0 同时改变信息供给方式与工具可用性（存在双因子混淆），同时仅使用 12 个冻结原型页面任务、未做功效分析且不包含真实用户研究（User Study），因此未来即使完成运行，结论亦只能限定于同类只读检索任务，不可外推为通用编程效能或主观可用性结论。
5. **微内核与跨驱动安全收敛边界**：`@t3tools/provider-pi/pioneer` 三槽微内核目前停留在库级契约验证阶段，尚未取代 `PiDriver` 的外部 CLI 主循环，也未与 Codex/Claude/ACP 进行统一在线实验对比；同时 `mcpExtension.ts` 的在线 Tier 1/2 钩子目前仅覆盖 Pi 驱动，`readOnlyProjectIds` 也仍停留于渲染层 UI 锁定，跨驱动统一策略执行与只读服务端硬阻断尚待后续迭代补齐。
