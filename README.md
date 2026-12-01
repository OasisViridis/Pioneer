# Pioneer

> **基于TypeScript的模块化智能体交互系统设计与实现**  
> 毕业设计课题（2026-10-08 按导师意见确认）。Pioneer 是这个课题的工程实现：工作区首页（Library）负责找项目，会话标签承载任务，对话是默认主轴；上下文、改动、产物预览、验收与交付、执行日志、能力与授权、终端按需成为面板。

[v5 设计基线](docs/design/pioneer-v5/README.md) · [功能设计规格](docs/design/PIONEER-V5-PRODUCT-SPEC.md) · [apps/desktop 桌面工程源码](apps/desktop/) · [课题定位](选题收敛说明.md)

## 这个项目在做什么

Pioneer 的设计前提是：项目、会话与运行状态都应当是可操作的对象，而不是藏在侧边栏和聊天气泡里。它由此分成两条并行主线。

**交互系统**：工作区首页用海报墙陈列本地项目，同一项目可以开多个会话；会话用全局标签切换，对话是默认主轴，其他内容按需成为面板。v5 设计目标是 8 个模块、标签组与命名布局；当前 Electron 实现仍是 Library + 会话 Tabs + 单个 Dock 的五个运行面板，差距以[功能规格 §18](docs/design/PIONEER-V5-PRODUCT-SPEC.md) 为准。

**Harness 工程**：把上下文组装、工具白名单与模型接入拆成可替换的模块，复用 Pi Agent Harness 的运行底座。目标是让同一条任务在不同 Harness 下可比较，比较的指标是上下文用量、完成率与耗时，这也是论文实验的落点。

两者的取舍与不做的范围写在[选题收敛说明](选题收敛说明.md)，设计目标与视觉规范写在 [v5 设计基线](docs/design/pioneer-v5/README.md) 与[设计系统](docs/design/DESIGN-SYSTEM.md)。

## 当前状态

里程碑以 [ROADMAP](themasterplan/ROADMAP.md) 为唯一权威，下表只做导航。本节按 2026-11-29 的 `origin/main` `9849378` 核对；本地工作副本 HEAD 仍为 `b8fc61d`，落后 15 个提交，合并前不要把本地状态当作最新。

| 阶段或工作包                 | 状态                                 | 证据与边界                                                                                                                                                                                                 |
| ---------------------------- | ------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| M1 开题定音、M1.5 仓库规范化 | 完成                                 | ROADMAP 里程碑表；冻结原型保留为历史设计基线                                                                                                                                                               |
| M2 只读桌面切片              | 完成                                 | 受限 preload、海报墙、契约与真实 Electron 测试均通过；原生目录选择器的人工验收见[记录](docs/testing/m2-native-picker-smoke.md)                                                                             |
| M3 任务执行                  | 进行中                               | P2 真实只读 Harness、P3 运行面板与结果审阅、P4 单文件编辑、Diff 与会话分支等已阶段交付；当前前沿 #23→#24，#26/#27 可并行，#33 长期设计入口仍 Open；执行队列只以 GitHub #9 为准                              |
| 设计同步                     | #37 已关闭                           | 官方 Code Connect 尚未发布；v5 设计基线已落盘，生产 token 与组件映射仍未迁移                                                                                                                               |
| v5 设计落地（新）            | 文档已对齐，实现待开                 | 文档跟踪 #96；UI #97/#98/#99/#101；token/资产 #100。设计稿是目标，不是实现证明；模拟 Git/终端/验收/交付不进入真实能力                                                                                     |
| M5-A 实验工具链              | 已合并（PR #67，2026-11-29）         | 冻结与受控先导只验证记录/分析流程，不是模型结果；真实 Provider 先导仍为 `NOT_RUN`，#30 需要真实采集授权                                                                                                    |

已关闭的执行票包括 #17/#18/#19/#20/#21/#25/#41/#42/#91 等；最近一次完整门禁记录见 [TEST_INFRA](TEST_INFRA.md) 与 CI，测试数字随提交变化，引用时带上日期与提交，不在 README 固定。

### 现在能做的事

- 扫描指定目录的即时子目录，把本地项目陈列成海报墙；不做递归，不改动被扫描的目录
- 同一项目开多个会话，用全局会话标签切换；各自的草稿、消息与布局互不干扰，关闭后重开和重启可恢复
- 会话内是对话加五个运行面板：上下文、能力、运行日志、改动与产物；面板在单个 Dock 内可左右分栏、调整宽高、收起，布局可保存
- 真实只读工具三件套：`read_file`（单次 64 KiB）、`list_directory`（200 条目）、`search_in_files`（深度、文件数、总字节与命中数均有上限）
- 单文件 `edit_file` 支持一次运行内连续修改（单文件 64 KiB 上限）；写入前校验目标与内容哈希，逐步记入变更 journal
- 改动面板显示真实 Diff；结果审阅可把记录结果对照当前文件检查（#21）
- 会话分支：从历史用户消息派生子会话，保留来源与源消息位置（#25）
- 运行级授权可选择只读或工作区内修改；停止先等收敛，关闭前有保存屏障，会话状态 v8 重启恢复
- 运行日志里写任务并点「启动运行」；不启动就不调用模型。真实 Provider 运行与打包成品验收分别留有记录（后者使用受控适配器）

以下 v5 设计目标尚未实现：工作区首页「此刻」/置顶/快速任务、标签溢出与悬停预览、命令面板、收件箱、8 模块与标签组、命名布局、composer 流式/附件/补充说明、验收与交付、终端、设置六类、桌宠宿主、托盘与自定义窗口外观。

### 还没做的事

- 受限命令执行与真实终端（当前前沿 #23→#24）；通用文件系统 IPC 与 Runtime 子进程仍关闭
- v5 设计差距：工作区首页、标签体系、面板系统与结果链路的完整迁移，见[功能规格](docs/design/PIONEER-V5-PRODUCT-SPEC.md) 与[实现矩阵](docs/design/pioneer-v5/IMPLEMENTATION-MATRIX.md)
- Git 提交/推送/PR、工作树、模型切换与上下文压缩、验收/交付/产物库：设计稿为模拟，需真实能力与新决策
- 可逆快照、自动回滚与跨重启文件恢复：2026-11-08 接受 #20 范围调整，暂缓，不算完成
- 打包成品内的真实 Provider 运行尚未纳入自动门禁（2026-10-27 的成品留证见 [Issue #13 打包成品运行记录](docs/testing/issue13-packaged-run.md)），仍需人工授权执行
- M5-A 真实 Provider 先导与样本量/成本验证仍未完成，需要 #30 类真实采集授权

## Harness 目前接到哪一步

Harness 的边界都放在主进程里：

| 环节     | 现状                                                                                                                                                                                     |
| -------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 模型接入 | `pi-ai` 与 `pi-agent-core` 1.4.0，经主进程适配器调用；运行未启动时不发请求                                                                                                               |
| 只读工具 | `read_file`（单次 64 KiB）、`list_directory`（200 条目）、`search_in_files`（深度 16、1000 文件、每文件 64 KiB、合计 4 MiB、100 命中）；路径先过预检                                             |
| 文件写入 | 单文件 `edit_file`，单次 64 KiB 上限；一次运行内可连续修改；写入前校验目标与哈希，变更逐条记入 journal；写入按运行级授权放行                                                                 |
| 结果审阅 | 改动面板读取真实 Diff；结果审阅把记录结果与当前文件对照，区分“记录结果”和“当前文件已变化”（#21）                                                                                         |
| 外发材料 | 运行前勾选可外发文件；主进程绑定相对路径、字节数与 SHA-256。未列入清单返回 `MATERIAL_NOT_ALLOWED`，清单文件内容变化返回 `CONTENT_NOT_ALLOWED` 并停止                                     |
| 运行时   | 主进程管理 Run 生命周期，append-only 事件日志；停止先等收敛，宽限期（默认 5 秒）到期由主进程强制结束并记固定失败码（含 `ADAPTER_DISCONNECTED`）                                          |
| 会话历史 | 会话状态 v8；每次终态把任务与有界结果摘要写入，每会话最多 20 条，重启后恢复；会话分支记录来源与源消息位置                                                                                 |
| 授权     | 每次运行签发一次性 Grant，绑定任务内容、会话、revision、发起窗口与材料清单，超时或内容变更后重新授权；写入另按运行级只读/工作区内修改放行                                                |
| 凭证     | 只在主进程内从环境变量读取后交给适配器；不进仓库，不写日志，事件与错误码里也不出现                                                                                                       |
| 未接通   | 命令执行与终端、通用文件系统 IPC、Runtime 子进程；可逆快照与自动回滚按 #20 范围调整暂缓                                                                                                  |

[A09 记录](docs/testing/issue13-real-provider.md)里，模型在一次运行中发起四次工具调用：其中一次因路径重复被预检拒绝且未泄露绝对路径，模型自行纠正后读到目标文件；另一次运行在执行中被用户停止，落在 `stopped`。

## 技术架构

代码分层固定为四层，源码在 [apps/desktop/src](apps/desktop/src/)：

| 层       | 职责                                                                          | 位置           |
| -------- | ----------------------------------------------------------------------------- | -------------- |
| 主进程   | 窗口生命周期、只读扫描、设置与会话存储、Harness 运行宿主                      | `src/main`     |
| 预加载   | 经 `contextBridge` 暴露窄接口 `window.pioneer`，不提供通用 IPC 或文件系统方法 | `src/preload`  |
| 渲染进程 | React 界面：海报墙、会话 Tabs、Dock 运行面板、对话                            | `src/renderer` |
| 共享契约 | Zod schema、IPC 通道常量、路径与状态模型，跨进程共用                          | `src/shared`   |

应用依赖取自 `apps/desktop/package.json`，Node 与 pnpm 取自根 `package.json` 的 `engines` 与 `packageManager`：

| 依赖                                  | 版本             |
| ------------------------------------- | ---------------- |
| Electron                              | 44.2.0           |
| React / React DOM                     | 19.2.8           |
| TypeScript                            | 6.0.3            |
| Zod                                   | 4.5.4            |
| Pi Agent（`pi-ai` / `pi-agent-core`） | 1.4.0            |
| Electron Forge / Webpack              | 7.11.2 / 5.110.3 |

界面令牌有三层来源：设计基线是 [v5](docs/design/pioneer-v5/README.md) 的参考色板与字体；生产唯一输入是 `design/tokens/pioneer.tokens.json`，运行时 `tokens.css` 由 `pnpm tokens:build` 生成；Hazel v3.2 与 F9 是历史。v5 的基础色板、离线 Noto 字体与 4/6/8/9/12/16 圆角尺度已迁移到生产 token（canvas `#F6F5F1`、surface `#FDFCFA`、focus navy）；12 主题资产池、6 个 SVG 哈希与组件 adoption 仍待后续。

## 快速开始

环境要求：Node 不低于 24（`engines.node` 写的是 `>=24`），pnpm 11.7.0（`packageManager` 已固定，用 Corepack 启用最省事）。自动化门禁与人工验收目前都在 Windows 上完成（CI 用 `windows-latest`），其它平台未经验证。

```bash
# 安装依赖
pnpm install

# 启动桌面端开发模式
pnpm dev
```

首次启动后先在媒体库选择项目根目录，它只扫描该目录的即时子目录，不递归、不写入。

质量门禁按证据层级分开跑，不要用一层的结果代替另一层：

| 命令                       | 检查什么                                                                                                              |
| -------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| `pnpm verify:repository`   | 仓库规范化：公开身份与旧路径、绝对 `file://` 链接、210 声明必须限定为 Prototype Tests、README 必须链到 `apps/desktop` |
| `pnpm test:contract`       | 共享契约、路径遏制、IPC 与 sender 校验、设置存储与 Tabs                                                               |
| `pnpm test:prototype`      | 冻结的 M1 模拟器 210 项用例，属 Prototype Tests 证据，不是 Electron 证据                                              |
| `pnpm test:e2e`            | Playwright 启动真实 Electron，跨 main → preload → renderer，并校验 fixture 未被改动                                   |
| `pnpm acceptance:packaged` | 重新打包并启动 `@pioneer-desktop.exe`，经 `PIONEER_ACCEPTANCE=1` 跑通一次只读运行；不进 `pnpm check`                  |
| `pnpm check`               | 依次跑 design:check、格式、lint、类型、Contract / Prototype / Real E2E 三层测试与 package smoke                       |

最近一次完整门禁记录见 [TEST_INFRA](TEST_INFRA.md) 与 CI；测试数字随提交变化，引用时带上日期与提交。

`test:e2e` 的 `testMatch` 只列稳定套件；`hazel-design`、`session-persistence`、`window-chrome` 与打包验收用的 `packaged-acceptance` 不在白名单内，因此不进 `pnpm check`；其中 `design-visual` 由独立的视觉基线 job 运行。

## 目录结构

```text
apps/desktop/src/
├── main/        Electron 主进程：窗口、扫描、设置与会话存储、Harness 运行宿主
├── preload/     contextBridge 暴露的窄接口 window.pioneer
├── renderer/    React 界面：海报墙、会话 Tabs、Dock 运行面板、对话
└── shared/      跨进程契约：Zod schema、IPC 通道、路径与状态模型
tests/
├── contract/    确定性契约测试
├── e2e/         Playwright 与真实 Electron
├── prototype/   冻结的 M1 模拟器与探针
├── fixtures/    只读测试工作区
└── repository/  仓库规范化门禁
```

## 文档入口

| 想了解                                 | 去哪看                                                                                                                         |
| -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| 里程碑与阶段状态                       | [ROADMAP](themasterplan/ROADMAP.md)                                                                                            |
| 当前施工前沿与后续票                   | GitHub #9 主地图；[Wayfinder 开发计划](docs/plans/2026-10-10-pioneer-wayfinder-development-plan.md)（当前前沿 #23→#24）         |
| 设计基线（v5）                         | [v5 设计基线](docs/design/pioneer-v5/README.md)、[功能设计规格](docs/design/PIONEER-V5-PRODUCT-SPEC.md)、[屏幕地图](docs/design/pioneer-v5/SCREEN-MAP.md) |
| 视觉与组件规范                         | [设计系统](docs/design/DESIGN-SYSTEM.md)                                                                                       |
| 设计项 → 当前实现 → Issue              | [实现矩阵](docs/design/pioneer-v5/IMPLEMENTATION-MATRIX.md)；摘要见[功能规格 §18](docs/design/PIONEER-V5-PRODUCT-SPEC.md)          |
| 长期设计入口                           | GitHub #33                                                                                                                     |
| 长期交付范围与验收条件                 | [长期开发规格](docs/specs/2026-10-24-pioneer-long-term-development-spec.md)                                                     |
| 四层测试的证据边界                     | [TEST_INFRA](TEST_INFRA.md)                                                                                                    |
| 术语：Session、Run、Grant、收敛        | [GLOSSARY](GLOSSARY.md)                                                                                                        |
| 课题定位（题目、双主线、时间线）       | [选题收敛说明](选题收敛说明.md)                                                                                                 |
| 产品定位与美学（v2.2）                 | [产品定义与美学纲领](产品定义与美学纲领.md)（定位与哲学仍现行；UI 细节以 v5 与设计系统为准）                                     |
| 历史设计（F9/`925:3`、Hazel v3.2）     | [设计文档总入口](docs/design/README.md)                                                                                         |
| 文档总导航                             | [docs/README](docs/README.md)                                                                                                  |

## 参与与边界

- 本地代码与用户数据默认不外发；真实模型只使用明确获准的 Provider、模型与材料清单。
- 数据外发、磁盘写入、破坏性操作与远程推送都需要人类明确许可，Agent 不自行扩大权限。
- 桌宠与插画只做装饰，不承担运行状态或授权提示；v5 中的桌宠宿主与托盘仍是设计目标，当前未实现。
- 交付走 [AGENTS.md](AGENTS.md) 的单一交付责任人流程，`pnpm check` 是合并前的门禁；合并、推送与清理未经许可不执行。

## 协议

工程源码遵循 [MIT License](LICENSE) 开源。外部字体、设计素材与参考图集保留原作者版权。
