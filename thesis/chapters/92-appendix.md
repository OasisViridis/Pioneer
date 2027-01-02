# 附　　录

## 附录 A 核心验证命令与门禁入口

以下脚本定义核对自仓库根目录 `package.json` 与 `TEST_INFRA.md`，用于在干净工作区复核系统质量边界。

表: 表A-1 Pioneer 现行核心验证命令清单
| 命令 | 作用与证据层级 |
| :--- | :--- |
| `pnpm verify:repository` | 文档规范化、无绝对路径链接及 `210` 仅限 Prototype Tests 措辞校验 |
| `pnpm design:check` | 72 项 DTCG Token、设计类型、资产与设计映射同步校验 |
| `pnpm format:check` | Prettier 格式检查 |
| `pnpm lint` | 严格类型感知 ESLint 检查 |
| `pnpm typecheck` | `@pioneer/desktop` 与 `@pioneer/web` TypeScript 编译器检查 |
| `pnpm typecheck:server` | `@pioneer/server` Effect / `effect-tsgo` 检查 |
| `pnpm typecheck:provider-pi` | `@t3tools/provider-pi` Effect / `effect-tsgo` 检查 |
| `pnpm test:contract` | 25 个契约测试文件（含微内核、Auto-Review 接缝与 `GuardedJjVcsDriver`） |
| `pnpm test:prototype` | 冻结 M1 Prototype Tests（210 项用例与对抗探针，非 Electron 证据） |
| `pnpm smoke:server` | 真实 `@pioneer/server` HTTP/WS/SQLite/Git/PTY 实时冒烟 |
| `pnpm test:e2e` | 构建 `@pioneer/web` 与 `@pioneer/desktop` 后执行真实 Electron Playwright E2E |
| `pnpm test:experiments` | 44 项冻结 M5-A 工具链测试（仅验证工具，不证明模型效果） |
| `pnpm exhibition:verify` | 工程构建与展览构建编译期标记隔离校验 |
| `pnpm package:smoke` | 最终 Electron 桌面打包冒烟检查 |
| `pnpm check` | 依次执行 `design:check` 至 `package:smoke` 的聚合门禁 |

## 附录 B M5-A 冻结协议与工具链文件索引

表: 表B-1 `m5a/v1` 冻结实验协议与导出分析工具文件映射
| 路径 | 职责说明 |
| :--- | :--- |
| `docs/experiments/m5a/v1/protocol.json` | 协议主体（变体定义、V0 64 KiB 截断规则、72 次登记尝试与冻结执行顺序） |
| `docs/experiments/m5a/v1/tasks.json` | 12 条冻结只读任务、材料范围、`corpus.files` 与确定性字面量 rubric |
| `docs/experiments/m5a/v1/analysis-plan.json` | 三层分母、任务级配对主统计量、探索性符号检验与复算命令口径 |
| `docs/experiments/m5a/v1/record-schema.json` | 数据集记录与 `notRunReason` / `usage.source` 交叉不变量 Schema |
| `docs/experiments/m5a/v1/freeze-manifest.json` | 覆盖 4 份协议 JSON 与 9 个 `.mjs` 脚本（共 13 个文件）的 SHA-256 冻结清单 |
| `docs/experiments/m5a/real-pilot-status.md` | `#132` 真实模型先导 `NOT_RUN` 状态、待补授权字段模板与禁止表述清单 |
| `docs/experiments/m5a/pilot-controlled/` | 受控先导流程验证产物（`evidenceKind=controlled`，不得作模型结论） |
| `tools/experiments/export-capture.mjs` | 离线采集包脱敏导出 CLI（`pnpm experiment:export`，读外部 NDJSON 文件） |
| `tools/experiments/build-dataset.mjs` | 校验语料清单、脱敏扫描与评分，生成 `dataset.jsonl`、`answers.ndjson` 与 `build-report.json` |
| `tools/experiments/analyze.mjs` | 校验冻结清单与 `answers.ndjson` 复算一致性，产出 `summary.json` 与 `summary.md` |
| `tools/experiments/freeze.mjs` | 生成与校验 `freeze-manifest.json` |
| `packages/provider-pi/src/pioneer/m5aCaptureExporter.ts` | 库级 `m5a/v1` 脱敏采集包导出模块（契约测试验证兼容，未接入在线主循环） |
