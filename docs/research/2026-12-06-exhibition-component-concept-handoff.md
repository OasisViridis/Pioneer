# 把展览 Demo 的未完成组件交给网页版 Claude / Gemini：交接方式调查

> 日期：2026-12-06
> 范围：研究输入，不是实现证据。本文回答“怎样把当前展览 Demo 的未完成组件，按现有设计规范与美术风格交给网页版 Claude 或 Gemini 制作概念 Demo”，并给出一套可直接发送的单组件交接包。
> 方法：只读检查仓库中的展览构建源码、设计系统、v5 实现矩阵、展板 V22 截图与近期研究；核对 Anthropic / Google 官方帮助与开发者文档（2026-12 时点）。未向任何外部服务上传仓库内容，未生成或认证任何概念 Demo。
> 证据分级：**强** = 官方文档 + 本地可复核源码；**中** = 官方文档（未本地实测）；**弱** = 第三方测试/社区；**未验证** = 只有推断。

## 一句话结论

**不要发“整个 Demo”或“整个仓库”。** 发一个**单组件概念包**：1 页 Brief + 1 页设计约束 + 1 个零构建 HTML 起稿 + 3–4 张 **V22** 截图 + 1 份验收清单。要求外部 Agent 只产出一个**单文件、离线可开、纯 mock 的概念 Demo**，并附状态表与未决问题。

**本次视觉基线是 V22，不是当前 T3-Code 外壳。** 以你提供的“评审编排 / 子代理调度”截图为视觉权威；当前 `apps/desktop` 的 T3-Code 外壳只是代码形态，不是这张图的逐像素实现。

- **Claude 网页版**更适合“视觉规范遵循 + 单文件 Artifact 预览 + 多轮收敛”，但它的 Artifact 默认不能加载外部图片，图片必须内联；它也不能像 Gemini 那样直接导入一个代码文件夹。
- **Gemini 网页版**更适合“读取真实源码 + Canvas 快速预览 + 控制台排错”，可以直接导入 GitHub 仓库或代码文件夹（上限 5,000 文件 / 100 MB），但 Canvas 主要是单文件 HTML / React 预览，不是完整 npm 构建环境。
- **两者都不能运行 Electron、真实 IPC、真实文件系统或仓库测试。** 输出只能算概念探索，不能写成已实现，也不能替代 `pnpm check`、Real E2E 或人工验收。

## 0. 基线判定（2026-12-06，先看这一节）

当前有三层“基线”，不能混成一句话：

| 层 | 当前值 | 证据 | 对本次交接意味着什么 |
| --- | --- | --- | --- |
| **产品设计基线** | **Pioneer V22**（2026-12-06 起） | [V22 基线](../design/pioneer-v22/README.md)、[V22 SCREEN-MAP](../design/pioneer-v22/SCREEN-MAP.md) | 行为、状态、信息架构以 V22 为准；v5 产品规格只作历史参考 |
| **视觉主参考** | **V22 评审编排 / 子代理调度**（2026-12-06） | [reference/v22-review-orchestration.png](../design/pioneer-v22/reference/v22-review-orchestration.png)；另见历史交接包 `docs/exhibition/agent-handoff/design-context.md`（未纳入当前仓库）；V22 素材包 `tmp/Pioneer-展板-FigmaMake-素材包/`（未提交） | 概念 Demo 的视觉参照用 V22 截图与 V22 色板/字体/书封语言 |
| **当前代码基线** | `main` HEAD `4f6c1a8`；展览 UI 来自 PR #139（`189582d`） | `git log`、[apps/desktop/src/renderer/exhibition](../../apps/desktop/src/renderer/exhibition/)、[展览构建说明](../testing/exhibition-build.md) | 代码里的展览外壳是 **较早的 V22 T3-Code 集成**，不是 Figma Make 原型的逐像素复制 |

**关键事实：你发来的“评审编排 / 子代理调度 / 密钥获取 / Diff”截图，是 V22 Figma Make 设计主参考，不是当前 `apps/desktop` 已实现的同一屏。**

- 当前 `apps/desktop/src/renderer/exhibition` 中没有“评审编排 / 子代理调度 / 密钥获取 / 派出子代理”这些界面文案；代码里只有 `scenarios.ts` 的“越界拦截”等 M5-A 报表数据。
- 展板 README 把 `v22-task.png` 标为 Sub-agent Dispatch，但该图实际是 M5-A 对比实验的对话裁切，不是这张“评审编排”卡。
- 因此，**以你发来的 V22 截图作为视觉权威**，以 V22 基线/设计约束作为行为与视觉约束；不要用当前 T3-Code 外壳的“修复权限卡”线程替代它，也不要回退到 v5。
- 提交 `189582d` 删除过一批 V22 组件（`ThreadWorkspace`、`InspectorDrawer`、`WorkflowSidebar`、`CoverArt` 等），换成 T3-Code 单窗口外壳；这进一步说明“当前代码的 V22”与“Figma Make 的 V22 评审编排屏”不是同一张图。

**结论：本次交接包的基线应写成“Pioneer V22 基线 + V22 评审编排截图 + V22 设计约束”，而不是“v5 产品规格”或“当前 T3-Code 外壳”。** 下面第 2 节的候选组件和参考图已按这个口径修正。

## 1. 先分清两种“交给外部 Agent”

| 任务 | 适合交给网页版 Agent | 产出 | 不能宣称 |
| --- | --- | --- | --- |
| **概念 Demo**（本文推荐） | 是 | 单文件 HTML / React 预览，覆盖状态与交互，纯 mock | 已实现、已接真实能力、已通过测试 |
| **生产补丁**（drop-in TSX） | 谨慎 | 针对现有 reducer / 类型 / 样式的代码草稿 | 可直接合并、已通过类型检查、已通过 E2E |
| **真实能力实现** | 否 | — | 模型、文件系统、Git、终端、托盘等真实能力 |
| **美术资产**（图标、封面、插画） | 可以 | SVG / 分层图 / 概念板 | 可直接作为最终 UI 截图或打印稿 |

本文的“组件概念 Demo”指第一种：**回答一个设计问题**，不是补生产代码。典型问题包括“这个面板在窄窗下怎样不挤走对话”“桌宠怎样存在但不表达状态”“断连后怎样让人看懂结果未知”。

## 2. 当前展览 Demo 的事实边界

### 2.1 当前实现是什么

| 项目 | 事实 | 证据 |
| --- | --- | --- |
| 展览构建 | Electron 44 + React 19 + TypeScript，编译期与工程构建分离 | [PROJECT.md](../../PROJECT.md)、[展览构建说明](../testing/exhibition-build.md) |
| 展览 UI | `apps/desktop/src/renderer/exhibition/`，T3 Code 风格单窗口外壳（V22 集成后的代码形态） | [ExhibitionApp.tsx](../../apps/desktop/src/renderer/exhibition/ExhibitionApp.tsx) |
| 主界面 | 侧栏、工作区首页、线程、右侧 Inspector、终端抽屉、命令面板、收件箱、设置 | `Sidebar.tsx`、`Home.tsx`、`Thread.tsx`、`Inspector.tsx`、`Overlays.tsx`、`Terminal.tsx` |
| 右侧面板 | `diff / preview / deliver / context / logs / capabilities` 六个 surface | [Inspector.tsx](../../apps/desktop/src/renderer/exhibition/Inspector.tsx) |
| 设计 token 实现 | Tailwind v4 编译 CSS + `@theme` 变量 | [exhibition-make.css](../../apps/desktop/src/renderer/exhibition/styles/exhibition-make.css) |
| 基础组件 | `Button / IconBtn / Kbd / Mark / StatusDot / ProjectBadge / DiffStat / Menu` | [ui.tsx](../../apps/desktop/src/renderer/exhibition/ui.tsx) |
| 当前截图 | V22 离线展览构建审计截图，已脱敏，含“离线演示模式”标识 | [展板 screens](../exhibition/boards/pioneer-2027-board/public/screens/) |
| V22 评审编排截图 | 你提供的 V22 Figma Make“评审编排 / 子代理调度 / 密钥获取 / Diff”界面；**当前代码没有同一屏** | [reference/v22-review-orchestration.png](../design/pioneer-v22/reference/v22-review-orchestration.png) |
| 设计基线 | V22 是当前设计目标；当前展览界面即 V22 的 T3 Code 语义实现 | [V22 基线](../design/pioneer-v22/README.md)、[V22 SCREEN-MAP](../design/pioneer-v22/SCREEN-MAP.md) |
| 实现状态 | 设计已含 ≠ 已实现；v5 实现矩阵只作历史审计 | [V22 基线](../design/pioneer-v22/README.md)、[v5 历史矩阵](../design/pioneer-v5/IMPLEMENTATION-MATRIX.md) |

### 2.2 哪些组件还值得做概念 Demo

不要从“设计稿里没见过的组件”倒推；先看当前展览 Demo 的真实缺口，再选对展览有收益、又不需要真实能力的概念。

> 来源列中的 v5 产品规格、实现矩阵与 DESIGN-SYSTEM 只作历史对照；当前 V22 结构以 [V22 SCREEN-MAP](../design/pioneer-v22/SCREEN-MAP.md) 为准。

| 候选组件 | 当前状态 | 概念问题 | 来源 |
| --- | --- | --- | --- |
| **评审编排 / 子代理调度** | 你提供的 V22 截图；当前 `apps/desktop` 没有同一屏 | 三个并行子任务、1 个待授权时，怎样让“已完成 / 运行中 / 待授权”一眼分清，且结果到达不自动切页？ | V22 截图；v5 产品规格 §10、§11 |
| 密钥获取 / Diff（同一评审编排的相邻 tab） | 截图中有 tab；当前代码没有同一屏 | 在同一编排里切换“子代理调度 / 密钥获取 / Diff”时，怎样不丢上下文、不重复授权？ | V22 截图 |
| 面板标签组 / 多组布局 | 当前只有一个右侧 Inspector，可切换 surface；没有多组、拖拽合并、四边拆分 | 三组布局怎样让对话仍是主角，且结果到达不自动抢焦点？ | [SCREEN-MAP](../design/pioneer-v5/SCREEN-MAP.md) W06；矩阵 §3.5 |
| 桌宠宿主 | 空会话有静态 Hazel；没有标题栏开关、拖动、点击气泡、位置记忆 | 桌宠怎样安静存在，却不被读成运行/成功/权限状态？ | 矩阵 §3.2；[DESIGN-SYSTEM](../design/DESIGN-SYSTEM.md) §8 |
| 添加工作区 / 只读工作区 | 展览使用固定演示工作区；没有“选文件夹 → 确认前不读取 → 只读”流程 | 怎样让“一个文件夹就是一个工作区”在 5 秒内被看懂？ | 矩阵 §3.1 |
| 断连 / 重新核对 | 当前断连走停止路径；没有 `checking / reconciled` 选择 | 怎样表达“第 3 步结果未知，可能完成也可能没有”，且不自动重放？ | 矩阵 §3.7；产品规格 §10 |
| 退出确认 / 运行任务清单 | 当前只有保存屏障；没有“关闭窗口 / 停止并退出”确认屏 | 关闭窗口、退出应用、停止运行三者怎样不混为一谈？ | 矩阵 §3.3；SCREEN-MAP O05 |
| 品牌 App Icon | `apps/desktop/build-exhibition/icon.ico` 存在，但视觉是否定稿未在仓库证明 | 纸页 + 朱砂印的标记在 16/32/256 px 是否仍可识别？ | [#123](https://github.com/OasisViridis/Pioneer/issues/123) |
| 工作区封面变体 | 当前 4 个工作区已有书装帧封面；没有 12 主题/更多封面的系统验证 | 书脊、细线版画、朱砂印怎样在 220 px 卡片上保持差异而不花？ | [#123](https://github.com/OasisViridis/Pioneer/issues/123)；[Home.tsx](../../apps/desktop/src/renderer/exhibition/Home.tsx) |
| Hazel 12 主题资产 | 资产存在；12 平铺主题与生产 11+dormant 策略仍有冲突 | 12 个主题怎样共享同一美术语言，而不是 12 张不同插画？ | [DESIGN-SYSTEM](../design/DESIGN-SYSTEM.md) §8.2 |

**不建议现在外包的：** 关闭到托盘、真实终端执行、真实 Git、任意 `PNode` 递归分栏树。它们要么被 12/07 红线排除，要么需要真实能力与安全边界，概念 Demo 会制造“已经能做”的错觉。

## 3. 网页版 Claude / Gemini 的真实能力（2026-12）

### 3.1 对照表

| 能力 | Claude 网页版（claude.ai） | Gemini 网页版（gemini.google.com） |
| --- | --- | --- |
| 单次聊天附件 | 最多 20 个文件；单文件 500 MB；图片支持 JPEG/PNG/GIF/WebP | 最多 10 个文件；普通文件 100 MB；视频 2 GB |
| 代码/文件夹导入 | 不能直接导入文件夹；聊天可上传 ZIP（需开启 Code execution，官方上传类型列表未列 ZIP），ZIP 建议 ≤30 MB | 可导入一个代码文件夹或一个 GitHub 仓库；上限 5,000 文件 / 100 MB；ZIP 最多 10 个文件 / 100 MB |
| 项目级知识 | Projects 文件单文件 30 MB、数量不限；主要是文本提取（多模态 PDF 除外） | Gems / 项目知识可用；聊天内附件更直接 |
| 生成预览 | Artifacts：单页 HTML/React，支持 Tailwind CDN、部分 CDN 库；渲染上限 16 MiB | Canvas：单文件 HTML/React 预览，带代码视图、控制台、最近修改 |
| 外部图片 | **默认阻止**；Artifact 内必须用 data URI 或内联 SVG | Canvas 预览通常可显示上传图片；最终单文件仍建议内联，避免离线失效 |
| 外部网络 | Artifact 的 `fetch` / XHR / WebSocket 基本被 CSP 限制；无后端 | Canvas 是静态预览；没有后端构建承诺 |
| 代码运行/构建 | 有沙箱代码执行，可解 ZIP、跑 Python/JS；不能跑 Electron | 可读代码，不做完整 npm 构建；Canvas 不是 Electron |
| 分享 | Artifact 可分享链接 | Canvas 可生成 `g.co/gemini/share` 链接 |
| 导出 | Artifact 可复制/下载 HTML；多文件模板可能导出 ZIP | 官方文档记录“复制代码”；不同界面可能有下载，但不要依赖 |
| 最适合 | 视觉规范遵循、单文件概念 Demo、多轮收敛 | 读取真实源码、快速 Canvas 迭代、控制台排错 |

来源：
- Claude 上传限制：[Upload files to Claude](https://support.claude.com/en/articles/8241126-upload-files-to-claude)
- Claude 代码执行与文件创建：[Create and edit files with Claude](https://support.claude.com/en/articles/12111783-create-and-edit-files-with-claude)
- Claude Artifacts 页面约束：[Share session output as artifacts](https://code.claude.com/docs/en/artifacts)
- Claude Projects 知识库：[How can I create and manage projects?](https://support.claude.com/en/articles/9519177-how-can-i-create-and-manage-projects)
- Gemini 附件与代码导入：[Attach & analyze files in Gemini Apps](https://support.google.com/gemini/answer/14903178)、[Import a GitHub repository](https://support.google.com/gemini/answer/16176929)
- Gemini Canvas：[Create docs, apps & more with Canvas](https://support.google.com/gemini/answer/16047321)

### 3.2 为什么不能把整个仓库直接丢过去

1. **上下文浪费**：展览 UI 只有 18 个左右源文件，但仓库还有测试、文档、设计历史、`node_modules`、构建产物。整包会让模型把注意力花在无关文件上。
2. **风格漂移**：模型看到旧 F9/Hazel v3.2/v5 Make 原型，会误以为那些也是当前权威。当前展览 Demo 已演化成 T3 Code 外壳，不能从旧稿倒推。
3. **安全与隐私**：仓库里有 `.private/`、个人材料、本地路径风险；外部上传必须最小化。
4. **平台限制**：Claude 不能直接导入文件夹；Projects 只做文本提取；Gemini 代码文件夹有 5,000 文件/100 MB 上限。
5. **任务发散**：整包会让模型想“重做整个应用”，而不是回答一个组件问题。

### 3.3 三种上传方式，按任务选

| 方式 | 适合 | 做法 | 风险 |
| --- | --- | --- | --- |
| **单文件包**（推荐） | 单组件概念 Demo | 只发 `concept-kit.html` + `design-context.md` + `brief.md` + 3–4 张截图 | 模型可能看不到现有源码细节 |
| **ZIP** | 需要现有组件源码，但不想发整仓 | 只打包 `exhibition/` 子集 + 设计文件 + 截图；Claude 聊天里用代码执行解压；Gemini 注意 ZIP ≤10 文件或改用代码文件夹 | ZIP 内容过多会稀释上下文；Claude Projects 不支持 ZIP |
| **代码文件夹 / GitHub** | 需要模型理解 reducer、类型、现有组件 | Gemini 的 Import code；或把公开仓库 URL 给它 | 不会同步后续改动；不能运行构建；公开仓库才方便 |

## 4. 推荐交接方式：单组件概念包

### 4.1 包结构

```text
pioneer-v22-concept-<component>/
├─ 00-brief.md                 # 本次组件、问题、状态、交互、文案、验收
├─ 01-design-context.md        # V22 一页设计约束：token、字体、几何、美术、禁止项
├─ 02-concept-kit.html         # V22 零构建起稿：评审编排顶栏 + 子代理卡 + 状态切换
├─ reference/                  # 3–4 张 V22 截图（脱敏）
│  ├─ v22-review-orchestration.png   # 主参考
│  ├─ v22-home.png
│  ├─ v22-permission.png
│  └─ v22-acceptance.png
└─ 03-prompt.md                # 直接粘贴给 Claude / Gemini 的提示词
```

### 4.2 每个文件的作用

| 文件 | 作用 | 不要写什么 |
| --- | --- | --- |
| `00-brief.md` | 让 Agent 知道“只做这一个组件、只回答这一个问题” | 不要写整份产品规格 |
| `01-design-context.md` | 锁死颜色、字体、圆角、间距、图标、文案、禁止项 | 不要写“参考 Figma”而没有可执行值 |
| `02-concept-kit.html` | 提供可运行的起稿，避免从空白页开始 | 不要放真实 IPC、真实文件、真实网络 |
| `reference/*.png` | 让 Agent 看到当前界面的密度、层级、语气 | 不要放姓名、学号、导师、真实二维码、本地路径 |
| `03-prompt.md` | 固定角色、范围、状态、交付、自检 | 不要一次要求“顺便把整个应用都改了” |

### 4.3 为什么是零构建 HTML

- **Claude Artifacts 和 Gemini Canvas 都能直接预览**，不需要 `pnpm install`、Vite、Webpack。
- **离线可开**：双击即可审查，不依赖 CDN、网络、字体服务。
- **可回传**：一个文件就能放进 `docs/exhibition/concepts/`，也可以直接改成 React 组件。
- **可控**：token 和基础组件已经在文件里，模型不需要猜颜色和字号。
- **可验收**：状态切换、规格模式、窄窗预览都能在同一个文件里完成。

### 4.4 概念包的“最小充分”原则

- **一个组件，一个概念问题。** 不要同时做“面板 + 桌宠 + 图标”。
- **3–6 个关键状态。** 覆盖空、加载/运行、成功、失败/禁用、窄窗；不要做 20 个装饰变体。
- **一个主视口 + 两个窄视口。** 1440×900 主视口，1920×1080 展台视口，900/640 窄窗。
- **一套 mock 数据。** 固定、可复现、无网络；不要接真实模型。
- **一份状态表。** 每个状态写“触发、画面必须表达、不能表达什么”。

## 5. 可直接粘贴的 Prompt

完整模板见历史交接包中的 `03-prompt.md`（`docs/exhibition/agent-handoff/prompts.md`，未纳入当前仓库）。下面是核心结构：

```text
你是 Pioneer 的高级产品设计师 + 前端工程师。
请为一个“组件概念 Demo”制作单文件 HTML，不要做生产实现。

【背景】
Pioneer 是一个安静、可恢复的模块化智能体工作台。
当前视觉基线是 V22：暖纸面、银灰、藏蓝、薄荷、朱砂的书装帧视觉；
任务是主角，装饰不表达状态；应用 ≠ 验收 ≠ 交付。
视觉权威顺序：reference/v22-review-orchestration.png > design-context.md > v5 设计稿。
当前 T3-Code 外壳不是这张 V22 图的逐像素实现，不要拿它替代。

【本次组件】
名称：<component>
一句话问题：<question>
出现位置：<where>
用户故事：<story>

【必须覆盖的状态】
| 状态 | 触发 | 画面必须表达 | 不能表达 |
...

【硬约束】
- 单文件 HTML，无构建、无网络、无外部图片/字体；图片用内联 SVG 或 data URI。
- 只使用 02-concept-kit.html 里的 token 和基础组件；不新增颜色、字体、圆角。
- 中文 UI；状态结构：状态 → 影响 → 下一步。
- 不使用 emoji、玻璃拟态、霓虹渐变、通用 SaaS 仪表盘。
- 不伪造真实模型、文件系统、Git、终端、权限或验收。
- 不出现姓名、学号、导师、真实二维码、本地绝对路径。

【交付】
1. 一个完整可运行的 index.html；
2. 文件顶部注释：组件名、状态列表、设计决策；
3. 页面内“规格模式”开关：显示 token 名称、状态说明、交互热点；
4. 一份 1 页 Markdown：状态表、交互说明、未决问题。

【自检】
逐条对照 01-design-context.md 检查颜色、字体、圆角、间距、对比度、焦点、窄窗和离线可运行。
```

### 5.1 第二轮只做收敛

```text
请只做一轮收敛，不要重写整个概念：
1. 对照 01-design-context.md，列出所有颜色/字体/圆角/间距偏差并修正；
2. 检查每个状态是否可达、是否有“状态只靠颜色”；
3. 删除任何未要求的装饰、动画、文案和假能力；
4. 输出修改清单，不要新增组件。
```

### 5.2 Claude 追加要求

```text
请把结果放在一个名为 pioneer-<component>-concept 的 Artifact 中。
不要引用外部图片；所有图标用内联 SVG，所有图片用 data URI 或 CSS 绘制。
保持单文件、无后端、无网络。
```

### 5.3 Gemini 追加要求

```text
请在 Canvas 中只保留一个 index.html，不要拆成多个文件。
使用 Show console 检查预览报错；如有报错，先修复再继续。
不要引入 npm 包或需要构建的依赖。
```

## 6. 设计约束（必须随包发送）

完整版见历史交接包中的 `01-design-context.md`（`docs/exhibition/agent-handoff/design-context.md`，未纳入当前仓库）。最少要包含：

| 类别 | 必须给出 |
| --- | --- |
| 色彩 | canvas `#F6F5F1`、paper `#FDFCFA`、ink `#2C3547`、ink-2 `#64696F`、navy `#333C50`、silver `#D9D7D2`、control `#858D92`、mint `#DCE9DF`、mint-ink `#2F5E45`、gold `#C6AF94`、berry `#944B59`、rose `#EBDADA`、seal `#B8492F`、term `#151A23` |
| 字体 | UI：Noto Sans SC / Microsoft YaHei UI；标题：Noto Serif SC / SimSun；代码：Consolas / ui-monospace |
| 字号 | 10.5 / 11 / 12 / 12.5 / 13 / 13.5 / 14.5 / 15 / 17 / 24–30；正文 13–15，阅读 15/26 |
| 圆角 | 4 / 6 / 8 / 9 / 12 / 16 / full；按钮 8，面板组 9，卡片/窗口 12，海报/Modal 16 |
| 控件高 | status 24；button sm 28；tab 32/36；button md 36；composer 48 |
| 间距 | 4 / 8 / 12 / 16 / 24 / 32 / 48 / 64；阅读列上限 720 px |
| 图标 | 16×16，`stroke=currentColor`，1.4 stroke，圆头，`aria-hidden` |
| 焦点 | `0 0 0 2px #FDFCFA, 0 0 0 4px #333C50` |
| 动效 | 180–280 ms；pulse 只表示进行中；`prefers-reduced-motion` 必须生效 |
| 装饰 | 一屏最多 1 张；空态 88/64 px；活跃会话/权限/错误/验收 0 张；装饰不表达状态 |
| 文案 | 中文；状态 → 影响 → 下一步；按钮用动词 + 对象；不卖萌、不夸张 |

### 6.1 明确禁止

- 新增品牌色、渐变主色、紫色/霓虹/玻璃拟态、通用 SaaS 仪表盘。
- 使用 emoji、外部图标库、外部图片、外部字体、外部 API。
- 让插画/桌宠表示运行、成功、权限、失败或验收。
- 写“AI 已自动完成”“真实模型正在运行”等无法证明的状态。
- 把概念 Demo 写成生产实现，或声称通过测试。
- 上传 `.private/`、姓名/学号/导师、真实二维码、本地绝对路径、API Key。

## 7. 验收与回流

### 7.1 外部输出验收清单

- [ ] 单文件双击可开，离线无报错；控制台无红色错误。
- [ ] 1440×900、1920×1080、900×640 三档无截断/溢出。
- [ ] 每个状态都能通过可见控件到达；状态有文字，不只靠颜色。
- [ ] 颜色、字体、圆角、间距来自 `01-design-context.md`，没有新增 token。
- [ ] 焦点环可见；Tab 顺序合理；Escape 能关闭覆盖层。
- [ ] 正文对比度 ≥ 4.5:1；关键边界/焦点 ≥ 3:1。
- [ ] 没有外部网络请求、外部图片、外部字体。
- [ ] 没有假能力、假成功、假数据来源。
- [ ] 没有个人信息、真实二维码、本地路径。
- [ ] 文件顶部有组件名、状态列表、设计决策；有 1 页状态/交互说明。

### 7.2 回流路径

1. 把外部输出存到 `docs/exhibition/concepts/<date>-<component>/`，保留 `brief.md`、`prompt.md`、`concept.html`、`screens/`、`notes.md`。
2. 在 `notes.md` 记录平台、模型、日期、输入包哈希、输出哈希、未决问题。
3. 概念不等于实现。只有进入 `apps/desktop/src/renderer/exhibition`、接真实 state/reducer、通过 `pnpm check` 后，才能更新实现矩阵。
4. 如果概念被否决，保留为历史参考，不删除；不要把它写成“已实现”。

## 8. 风险与边界

| 风险 | 表现 | 缓解 |
| --- | --- | --- |
| AI 审美漂移 | 紫色渐变、玻璃卡片、通用仪表盘、过多圆角 | 发送 token + 禁止清单；要求使用 kit 的基础组件 |
| 规范漂移 | 用 Tailwind 默认色、随手加字号/圆角 | 交付前 grep 十六进制色值；对照 design-context |
| 假能力 | 写“真实模型运行中”“已写入文件”“已提交 Git” | 明确“纯 mock”；每条状态写“不能表达什么” |
| 上下文过载 | 模型把旧 F9/Hazel 当成当前权威 | 只发当前展览截图 + 一页约束；不发整仓 |
| 隐私外泄 | 姓名、学号、导师、真实二维码、本地路径 | 只发脱敏截图；上传前检查 ZIP 清单 |
| 平台限制 | Claude Artifact 外部图片被拦；Gemini 多文件 React 预览失败 | 图片内联；单文件 HTML；Canvas 只用单文件 |
| 证据混用 | 把概念 Demo 写成 Real E2E/已实现 | 在 notes 标注“概念探索”；不改实现矩阵 |

## 9. 立即可执行的最小流程

1. 从第 2.2 节选一个组件，写一句概念问题。
2. 复制历史交接目录 `docs/exhibition/agent-handoff/`（未纳入当前仓库，仅作历史路径记录），重命名为 `pioneer-v22-concept-<component>`。
3. 填 `00-brief.md`；主参考固定用 `reference/v22-review-orchestration.png`，再配 V22 home / permission / acceptance。
4. 打开 `02-concept-kit.html` 确认 token 与基础组件正常；把它一起上传。
5. Claude：开启 Code execution，新聊天上传 ZIP/文件，粘贴 `03-prompt.md` 的 Claude 版；Gemini：Canvas，上传文件或 Import code，粘贴 Gemini 版。
6. 只做两轮：第一轮结构 + 状态，第二轮收敛 + 自检。
7. 按 7.1 验收，存到 `docs/exhibition/concepts/`，记录平台/模型/哈希。
8. 只有真正接入 `apps/desktop` 并通过门禁后，才更新实现矩阵。

## 10. 配套文件

以下为 2026-12-06 历史交接包中的未提交文件路径（当前仓库不存在，保留为历史记录）：

- `docs/exhibition/agent-handoff/README.md`
- `docs/exhibition/agent-handoff/brief-template.md`
- `docs/exhibition/agent-handoff/design-context.md`
- `docs/exhibition/agent-handoff/concept-kit.html`
- `docs/exhibition/agent-handoff/reference/v22-review-orchestration.png`（当前有效参考见 [V22 reference](../design/pioneer-v22/reference/v22-review-orchestration.png)）
- `docs/exhibition/agent-handoff/prompts.md`

## 11. 来源与本地证据

| 主题 | 来源 |
| --- | --- |
| 展览构建与当前 UI | [apps/desktop/src/renderer/exhibition](../../apps/desktop/src/renderer/exhibition/)、[exhibition-build.md](../testing/exhibition-build.md) |
| 当前设计基线 | [V22 基线](../design/pioneer-v22/README.md)、[V22 SCREEN-MAP](../design/pioneer-v22/SCREEN-MAP.md)、[V22 tokens](../design/pioneer-v22/design-tokens.json) |
| 设计 token 与组件 | 历史交接包 `docs/exhibition/agent-handoff/design-context.md`（未纳入仓库）、[exhibition-make.css](../../apps/desktop/src/renderer/exhibition/styles/exhibition-make.css)、[ui.tsx](../../apps/desktop/src/renderer/exhibition/ui.tsx) |
| v5 历史屏幕与实现状态 | [SCREEN-MAP](../design/pioneer-v5/SCREEN-MAP.md)、[IMPLEMENTATION-MATRIX](../design/pioneer-v5/IMPLEMENTATION-MATRIX.md) |
| 当前截图 | [展板 screens](../exhibition/boards/pioneer-2027-board/public/screens/) |
| V22 主参考截图 | [reference/v22-review-orchestration.png](../design/pioneer-v22/reference/v22-review-orchestration.png)（用户提供） |
| V22 视觉系统 | 本地 `tmp/Pioneer-展板-FigmaMake-素材包/02-VISUAL-SYSTEM.md`、`04-v22-tokens.json`（未提交） |
| 展板→Figma 研究 | [2026-12-06-exhibition-board-to-figma.md](2026-12-06-exhibition-board-to-figma.md) |
| HTML vs Figma MCP 研究 | [2026-12-06-html-direct-vs-figma-mcp-editing.md](2026-12-06-html-direct-vs-figma-mcp-editing.md) |
| Claude 上传限制 | https://support.claude.com/en/articles/8241126-upload-files-to-claude |
| Claude 代码执行 | https://support.claude.com/en/articles/12111783-create-and-edit-files-with-claude |
| Claude Artifacts 约束 | https://code.claude.com/docs/en/artifacts |
| Claude Projects | https://support.claude.com/en/articles/9519177-how-can-i-create-and-manage-projects |
| Gemini 附件 | https://support.google.com/gemini/answer/14903178 |
| Gemini 代码导入 | https://support.google.com/gemini/answer/16176929 |
| Gemini Canvas | https://support.google.com/gemini/answer/16047321 |
