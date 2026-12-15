# Agent 直接改展板 HTML/CSS 与通过 MCP 改 Figma：区别、能力边界与当前展板建议

> 日期：2026-12-06
> 范围：研究输入，不是实现证据。本文回答“Agent 直接编辑展板 HTML/CSS 源文件”与“Agent 通过 MCP 连接 Figma 后编辑 Figma 文件”有什么区别，并核对 2026-12 时点官方 Figma MCP 的真实读写能力。本文不认证任何转换/写入结果，也不替代打印稿验收。
> 方法：只读检查仓库源文件、S0 既有实测、上一轮展板→Figma 研究；核对 Figma 官方开发者文档、官方帮助、官方博客、MCP 规范，以及社区写入桥的 GitHub README/源码/元数据。未构建、未安装、未运行 Figma 插件、未上传任何内容、未修改任何源文件（只新增本文件）。
> 证据分级：**强** = 官方文档 + 本地可复核源码/实测；**中** = 官方文档/官方博客（未本地实测）；**弱** = 社区/第三方；**未验证** = 只有推断或只有单方说法。

## 一句话结论

**截至 2026-12-06，官方 Figma MCP 已经能写 Figma 画布**：remote server 的 `use_figma` 可以在 Figma Design / FigJam / Slides 中创建、修改、删除原生内容，`html_to_figma` 可以把自包含 HTML 转成设计层，`generate_figma_design` 可以捕获运行中的 Web UI。但它写的是 **Figma 文档中的节点**，不是仓库里的 `App.tsx` / `board.css`；Figma 文档与 HTML 是两份真源，默认不能双向同步。对当前 900×1800 mm 送审展板，**打印基线仍应留在 HTML/CSS + Chromium PDF**，Figma 只做派生副本；若必须在 Figma 里改，优先用官方 remote MCP 的 `use_figma`，社区写入桥只能作为非官方 fallback。

## 0. 先纠正一个过时前提：官方 MCP 已能写，但写的不是 HTML

### 0.1 时间线

| 时间 | 事实 | 来源 |
| --- | --- | --- |
| 2025-06-04 | 官方 Figma MCP server 以 beta 发布，最初是 design-to-code 的读取工具（code / image / variables），不是写画布工具 | [Figma 官方博客 2025-06-04](https://www.figma.com/blog/introducing-figma-mcp-server/) |
| 2026-03-24 | 官方发布 write to canvas：`use_figma` 通过 Figma Plugin API 写画布；beta 期免费，未来会变成按使用量收费 | [Figma 官方博客 2026-03-24](https://www.figma.com/blog/the-figma-canvas-is-now-open-to-agents/) |
| 2026-10-25—26 | Pioneer S0 对官方 MCP 做只读核验：`get_metadata`、`get_design_context`、`get_variable_defs`、只读 `use_figma` 成功；MCP 修改/导入变量未验证，写设计未执行 | [S0 README](design-sync-s0/README.md) |
| 2026-12-06 | 当前官方文档：remote server 支持写 Figma Design / FigJam / Slides；desktop server 仍不支持写画布或发送 UI | [官方 MCP 工具文档](https://developers.figma.com/docs/figma-mcp-server/tools-and-prompts/)、[官方 desktop server 文档](https://developers.figma.com/docs/figma-mcp-server/local-server-installation/) |

### 0.2 S0 实测与当前官方文档的关系

| 能力 | S0 2026-10 实测 | 当前官方文档 2026-12 | 如何理解 |
| --- | --- | --- | --- |
| `get_metadata` / `get_design_context` / `get_variable_defs` | 成功读取指定节点、参考代码、变量 | 仍在 read tools 列表中 | 一致；S0 的读取证据仍有效 |
| `use_figma` | 以只读方式成功读取两页节点 | 被定义为“创建、编辑、删除或检查内容”的写工具，且 **remote only** | S0 只用了检查/读取路径，没有调用写入路径；“只读成功”不等于“只能读” |
| MCP 修改/导入变量 | 未验证；S0 明确没有创建、改名、重绑定、删除或回写 | `use_figma` 文档明确支持 variables、styles 等 | 不是能力冲突，是 S0 没有测试写路径 |
| 写设计内容 | 未执行 | remote server + `use_figma` 可写 Design / FigJam / Slides；beta、需计划和席位 | S0 的“未执行”不能推出“官方 MCP 不能写” |
| Code Connect 读取 | 当前连接被套餐限制拒绝 | Code Connect 另有计划/席位/映射条件，不等于 `use_figma` 写入 | 两者是不同能力；S0 的拒绝不能外推到写画布 |

**结论：** S0 是“只读路径已实测”，不是“官方写入不可用”。写入能力在 S0 之前已经发布（官方博客 2026-03-24），但 S0 明确只执行只读脚本，因此没有覆盖写入。**必须同时保留两句话：S0 的写入未验证仍然成立；当前官方文档的写能力也已经成立。**

### 0.3 账号条件不能直接外推

S0 记录的必要账号事实是 `tier=student`、`seat=Full`、角色 `admin`（不保存 handle、email、用户/团队 ID）。当前官方 write 文档要求 Professional / Education / Organization / Enterprise 计划、文件编辑权，以及 remote server；FAQ 进一步说明：**Full seat 才能在草稿之外写，Dev seat 只能在草稿中写、其他文件只读**。如果该 `student` tier 对应 Education 计划，计划/席位条件看起来满足；但 S0 没有测试写入，且 S0 自己提醒“账号所属套餐不证明目标文件所属团队或发布权”。因此：

- **不能**说“S0 账号一定能写这个 Figma 文件”；
- **也不能**说“官方 MCP 不能写”；
- 正确表述是：**官方写入能力存在；该账号/该文件的实际写入未验证。**

## 1. 概念澄清

### 1.1 MCP 只是 Agent 与工具服务器之间的协议

MCP（Model Context Protocol）是开放标准，规定 AI 应用如何连接外部数据源、工具和工作流；它本身不包含“Figma 写入”这种能力。能力来自 **MCP server 暴露了哪些 tool**，以及这些 tool 背后调用什么 API。见 [MCP 官方介绍](https://modelcontextprotocol.io/docs/getting-started/intro)。

因此，“Agent 通过 MCP 连接 Figma”至少可能指三种完全不同的东西：

1. **官方 Figma MCP server**（first-party，Figma 托管或 desktop 本地运行）；
2. **社区写入型 MCP**（third-party MCP server + 本地 WebSocket + Figma 插件）；
3. **自写 MCP server**（自己包装 Figma Plugin API 或 REST API）。

三者不能互相替代，读写能力、账号条件、安全边界都不同。

### 1.2 官方 Figma MCP：remote 与 desktop 是两种部署

| 项目 | Remote server（推荐） | Desktop server |
| --- | --- | --- |
| 端点 | `https://mcp.figma.com/mcp` | `http://127.0.0.1:3845/mcp` |
| 是否需要 Figma Desktop | **不需要** | **需要**，且在 Dev Mode 中启用 |
| 认证 | 首次连接用 Figma 账号 OAuth 登录 | 依赖本机 Figma Desktop / 客户端连接 |
| 计划/席位 | 读取覆盖 Starter / Professional / Education / Organization / Government / Enterprise；写入要求 Professional / Education / Organization / Enterprise + 文件编辑权；Full seat 才能在草稿外写 | 需要 Dev 或 Full seat，且在 Professional / Education / Organization / Government / Enterprise 计划 |
| 读设计 | 支持 | 支持 |
| 写设计内容 | **支持**：`use_figma` 可写 Design / FigJam / Slides；Specs 为 open beta | **不支持** |
| 捕获运行中的 UI | 支持：`generate_figma_design`（仅部分客户端） | **不支持** |
| HTML → 设计层 | 支持：`html_to_figma`（Design） | 不支持 |
| 文件类型 | 读：Design / FigJam / Slides / Make；写：Design / FigJam / Slides（Make 通过 `send_code_to_figma` 变成 Make 文件或 code layer，不是 Design 图层） | 读：Design / FigJam 等；不写 |
| 是否 beta/付费 | 写画布是 beta；beta 期免费，未来按使用量收费 | MCP 读取可用；无写入能力 |

来源：[官方 MCP 介绍](https://developers.figma.com/docs/figma-mcp-server/)、[remote server 安装](https://developers.figma.com/docs/figma-mcp-server/remote-server-installation/)、[desktop server 安装](https://developers.figma.com/docs/figma-mcp-server/local-server-installation/)、[write to canvas](https://developers.figma.com/docs/figma-mcp-server/write-to-canvas/)、[write to canvas 帮助页](https://help.figma.com/hc/en-us/articles/42495251338775)、[MCP FAQ](https://help.figma.com/hc/en-us/articles/39252411778583)、[rate limits & access](https://developers.figma.com/docs/figma-mcp-server/rate-limits-access/)。

**关键区分：** 官方 desktop server 是只读的；如果客户端同时配置了 desktop 和 remote，客户端可能命中 desktop server，导致 `use_figma` / `generate_figma_design` 这类 remote-only 工具消失。官方专门写了这个排障项，见 [Code to canvas 的 troubleshooting](https://developers.figma.com/docs/figma-mcp-server/code-to-canvas/)。

### 1.3 社区写入型 MCP：以 `grab/cursor-talk-to-figma-mcp` 为例

当前仓库是 [grab/cursor-talk-to-figma-mcp](https://github.com/grab/cursor-talk-to-figma-mcp)，MIT，创建于 2025-03-16，最后 push 2026-07-26，约 7,146 stars、803 forks、100 open issues，未归档（[GitHub API 元数据](https://api.github.com/repos/grab/cursor-talk-to-figma-mcp)，访问日期 2026-12-06）。

它的架构不是“MCP 直接连 Figma”，而是：

```text
Agent / MCP client
  ↕ stdio（MCP）
MCP server（src/talk_to_figma_mcp/server.ts，@modelcontextprotocol/sdk）
  ↕ WebSocket ws://localhost:3055
Figma 插件（src/cursor_mcp_plugin，运行在 Figma Desktop）
  ↕ Figma Plugin API
当前 Figma 文件
```

证据：

- README 明确列出三段结构：`src/talk_to_figma_mcp/`（MCP server）、`src/cursor_mcp_plugin/`（Figma 插件）、`src/socket.ts`（WebSocket server）。见 [README](https://github.com/grab/cursor-talk-to-figma-mcp/blob/main/README.md)。
- MCP server 使用 `@modelcontextprotocol/sdk` 的 `McpServer` + `StdioServerTransport`，并连接 `ws://localhost:3055`。见 [server.ts](https://github.com/grab/cursor-talk-to-figma-mcp/blob/main/src/talk_to_figma_mcp/server.ts)。
- WebSocket server 监听端口 `3055`，CORS 为 `*`，只靠 `join` 时的 `channel` 名称分流，没有 token/身份校验。见 [socket.ts](https://github.com/grab/cursor-talk-to-figma-mcp/blob/main/src/socket.ts)。
- 插件 manifest 的 `editorType` 是 `figma` / `figjam`，网络白名单是 `ws://localhost:3055` 和 `https://www.google-analytics.com`，`permissions` 为空，`documentAccess` 为 `dynamic-page`；manifest 的 reasoning 明确写“sends anonymous usage events to Google Analytics”。见 [manifest.json](https://github.com/grab/cursor-talk-to-figma-mcp/blob/main/src/cursor_mcp_plugin/manifest.json)。

它**能写**，但写能力是固定命令集合，不是任意 Plugin API 执行器。README 列出的工具包括 `create_frame`、`create_rectangle`、`create_section`、`create_text`、`set_text_content`、`set_multiple_text_contents`、`set_fill_color`、`set_stroke_color`、`set_corner_radius`、`move_node`、`resize_node`、`delete_node`、`clone_node`、`rename_node`、`set_parent`、`set_image_fill`、`create_component_instance`、`set_instance_overrides`、`export_node_as_image`、`join_channel` 等。插件源码是固定的 `switch (command)` 命令分发（[code.js](https://github.com/grab/cursor-talk-to-figma-mcp/blob/main/src/cursor_mcp_plugin/code.js)）；本次只读检索未发现通用 `eval` / `new Function` 入口。README 的工具列表也**没有**创建组件、创建变量集合、创建 effect 这类完整设计系统能力。

运行方式（README）：

```bash
bun setup          # 安装并写入 MCP 配置（README 以 Cursor 为例）
bun socket         # 启动本地 WebSocket server（端口 3055）
# MCP server：bunx cursor-talk-to-figma-mcp@latest
```

使用前必须在 Figma Desktop 里运行插件，并用 `join_channel` 加入同一个 channel。

**它是不是官方？** 不是。它是第三方开源项目（当前在 Grab 组织下），不是 Figma 产品；Figma 官方 MCP 工具列表里没有它。Figma 官方 Plugin API 文档还明确写：“Figma does not provide support for third-party applications.” 见 [Plugin API 介绍](https://developers.figma.com/docs/plugins/)。Figma Community 上架只说明它是社区发布的插件，不等于 Figma 官方支持。

**历史对照：`figma-bridge/` 不是 MCP。** 仓库里的 `figma-bridge/` 是 2026-11-29 弃用的 Wonderwall-Pi 本地桥：Python HTTP 服务 + Figma 插件；服务只绑定 `127.0.0.1`，CORS 白名单，POST 需要 `X-Bridge-Token`；它通过 Plugin API 改当前文件。它和社区 MCP 桥的区别是：前者是自定义 HTTP 协议、带 token；后者是 MCP + WebSocket、无 token、CORS `*`。两者都不是当前官方设计同步管线。见 [figma-bridge README](../../figma-bridge/README.md)。

### 1.4 Figma Plugin API

官方 Plugin API 对**当前打开的文件**提供读写能力：可以创建/修改 Frame、Text、Image、Vector、Component、Variable、Style 等；插件必须由用户触发，运行在 Figma 编辑器内，不能后台常驻。限制：

- 只能读写当前文件；不能像 REST 那样跨文件读取。
- 不能读取文件版本历史、评论、团队/权限等元数据；这些走 REST。
- 字体只能使用编辑器中可用的字体，并通过 `loadFontAsync()` 加载；不能从互联网加载 woff2。
- `figma.createImage()` 只接受 PNG/JPEG/GIF，且图片资产受 **4096×4096** 上限约束。

来源：[Plugin API 介绍](https://developers.figma.com/docs/plugins/)、[Compare the Figma APIs](https://developers.figma.com/compare-apis/)、[Add images and videos](https://help.figma.com/hc/en-us/articles/360040028034-Add-images-and-videos-to-designs)、[Add a font](https://help.figma.com/hc/en-us/articles/360039956894-Add-a-font-to-Figma-Design)。

**官方 `use_figma` 就是通过 Plugin API 写文件**：官方 write 文档明确说 “The tool lets your agent run code in your Figma file through the Figma Plugin API”。因此 `use_figma` 不是另一套魔法写入通道，它继承 Plugin API 的字体、图片、当前文件等限制。见 [write to canvas](https://developers.figma.com/docs/figma-mcp-server/write-to-canvas/)。

### 1.5 Figma REST API

官方 Compare APIs 明确：REST API 是 **largely read-only**，例外只有 Comments / Comment Reactions、Variables、Dev Resources。设计内容（文件、Frame、Text、Component、Style 等）不能通过 REST 创建或修改。Variables 的写权限还标注为 **Enterprise only**（`file_variables:write`）。见 [Compare the Figma APIs](https://developers.figma.com/compare-apis/)、[REST scopes](https://developers.figma.com/docs/rest-api/scopes/)。

因此 REST 不能作为“Agent 改 Figma 画布”的通用路线；它适合读取、导出、评论、变量同步（Enterprise）等。

## 2. 能力矩阵

### 2.1 官方 MCP 当前工具（节选）

官方 tools 文档把工具分为 read / write 两组；下列为与本文相关的工具。完整列表见 [Tools and prompts](https://developers.figma.com/docs/figma-mcp-server/tools-and-prompts/)。

| 工具 | 读/写 | 作用 | 支持文件类型 | 备注 |
| --- | --- | --- | --- | --- |
| `get_design_context` | 读 | 取图层/选区的设计上下文和参考代码 | Figma Design、Figma Make | 默认 React + Tailwind，可要求其他框架 |
| `get_metadata` | 读 | 轻量 XML 轮廓：ID、名称、类型、位置、尺寸 | Figma Design | 大文件先看结构 |
| `get_screenshot` | 读 | 选区截图 | Design、FigJam、Slides | 消耗 token |
| `get_variable_defs` | 读 | 选区使用的变量/样式 | Figma Design | S0 已实测 |
| `get_code_connect_map` | 读 | 选区实例的 Code Connect 映射 | Figma Design | 受计划/席位/映射条件限制 |
| `get_libraries` | 读 | 已订阅/可添加的库 | Figma Design | remote only |
| `search_design_system` | 读 | 搜索库中的组件/变量/样式 | Figma Design | remote only |
| `download_assets` | 读 | 导出渲染或原始图片 | Design、FigJam、Slides | 每次最多 20 节点；无导出设置时 1x 长边约 4096 px |
| `get_comments` | 读 | 读取评论线程 | Design、FigJam、Slides、Make | remote only |
| `get_figjam` | 读 | FigJam 转 XML | FigJam |  |
| `whoami` | 读 | 当前账号、计划、席位 | 无文件 | remote only；可确认连接的是哪个账号 |
| `use_figma` | 写 | 通用写工具：创建/编辑/删除/检查内容；可做 Frame、Component、Variant、Variable、Style、Text、Auto Layout 等 | Design、FigJam、Slides、Specs（open beta） | remote only；通过 Plugin API；不能自己加新图片；字体需上传；beta |
| `html_to_figma` | 写 | 把自包含 HTML 转成设计层 | Figma Design | 不运行应用；CSS/images 必须内嵌；最大 50 MB；每次最多 20 个 Frame；plain layers，不用组件/变量 |
| `generate_figma_design` | 写 | 捕获运行中的 Web UI 为设计层 | Figma Design | 仅部分 MCP 客户端；可新文件/现有文件/剪贴板；flat layers，不连接库 |
| `upload_assets` | 写 | 上传图片/SVG 到文件 | Design、FigJam、Slides | 单文件 ≤10 MB、每次 ≤60 个；图片作为 fill，SVG 成为可编辑矢量 |
| `create_new_file` | 写 | 新建空白 Design / FigJam / Slides | 无文件 | 建在 drafts |
| `create_branch` | 写 | 从 main 最新 checkpoint 建分支 | Figma Design | 仅 Organization / Enterprise |
| `generate_diagram` | 写 | 生成 FigJam 图 | FigJam | 支持 Mermaid 等 |
| `send_code_to_figma` | 写 | 把本地项目导入为 Make 文件或 Design 中的 code layer | Figma Make、Figma Design | **不创建设计层**；需要 edit access |
| `add_code_connect_map` | 写 | 建立 Figma 组件到代码组件的映射 | Figma Design | 不是设计内容写入 |

### 2.2 路线对比

| 路线 | 读设计 | 写设计内容 | 文件类型 | 官方支持 | 主要前置条件 | 主要限制 |
| --- | --- | --- | --- | --- | --- | --- |
| 官方 remote MCP | 是 | **是**（`use_figma` / `html_to_figma` / `generate_figma_design` 等） | Design、FigJam、Slides；Make 可读，可用 `send_code_to_figma` 导入 code layer | **是，first-party** | remote server、OAuth、受支持客户端、计划 + Full/Dev 席位、文件 edit access | beta；输出上限；图片/字体限制；部分工具 remote only；无代码 diff |
| 官方 desktop MCP | 是 | **否** | Design / FigJam 等读取 | 是，first-party | Figma Desktop、Dev/Full 席位、付费计划 | 明确不支持写画布/发送 UI |
| 社区 `cursor-talk-to-figma-mcp` | 是 | 是，但仅固定命令 | Design、FigJam | **否，third-party** | Figma Desktop、插件运行、Bun、WebSocket :3055、join channel | 无 token/CORS `*`；Google Analytics；固定命令集；无官方支持；维护风险 |
| 自写 Figma 插件 | 是 | 是 | 插件 editorType 决定；通常是 Design/FigJam | Plugin API 官方，插件本身第三方 | 开发/导入/运行插件 | 只能当前文件；字体/图片限制；开发成本 |
| Figma REST API | 是 | **基本否**：仅 Comments/Reactions、Variables（Enterprise）、Dev Resources | 多文件读取 | 是 | PAT/OAuth + scopes | 不能写设计内容；Variables 写仅 Enterprise |

### 2.3 写入能力的准确表述

- **官方 MCP 已能写 Figma 画布**，但写的是 Figma 原生节点，不是 HTML/CSS 文本。
- 官方写入是 **remote server only**；desktop server 仍是只读。
- 官方写入是 **beta**；官方博客说 beta 期免费，未来按使用量收费。
- 官方写入需要 **计划 + 席位 + 文件 edit access + 受支持客户端**；不是“连上 MCP 就能改任何文件”。
- `use_figma` 不能自己加新图片；要先用 `upload_assets` 或 `generate_image`。
- 字体必须 **上传到 Figma 账号**；只安装在电脑上的字体对 MCP 不可用。
- `use_figma` 可删除内容；必须在副本上操作并备份。
- 官方两处文档对单次输出上限不一致：开发者文档写 **48,000 UTF-8 bytes**，帮助中心写 **20 KB**；本文按较小值 20 KB 保守理解。见 [Tools and prompts](https://developers.figma.com/docs/figma-mcp-server/tools-and-prompts/)、[write to canvas 帮助页](https://help.figma.com/hc/en-us/articles/42495251338775)。
- 写入工具是否计入读取速率限制，官方只说“部分写工具豁免，例如 …”，没有明确列 `use_figma`；实际限额未验证。

## 3. 直接编辑 HTML/CSS vs MCP 编辑 Figma

### 3.1 对比表

| 维度 | 直接编辑展板 HTML/CSS | 通过 MCP 编辑 Figma |
| --- | --- | --- |
| **编辑对象与唯一真源** | `src/App.tsx`、`src/board.css`、`src/index.css`、`public/`；Git 是唯一真源；PDF 由源码生成 | Figma 云端 Design 文档中的节点树；`use_figma` 写节点；HTML 不会自动更新；Figma 与 Git 是两份真源 |
| **变更方式与可审计性** | 文本 diff、commit、PR、代码审阅；可构建、可重跑 PDF；可用 Git 回退 | Figma 版本历史 checkpoint / 命名版本 / 恢复；分支仅 Org/Enterprise；没有代码行级 diff；`use_figma` 的写入过程不是仓库文件 |
| **Agent 能力边界** | 文件读写、搜索、任意 TSX/CSS 编辑、运行构建；确定性高；风险是改错文件/破坏构建 | 只能调用 server 暴露的 tools；`use_figma` 在 Figma Plugin API 沙箱内执行；受连接、OAuth、计划/席位、文件权限、输出/速率限制约束；beta |
| **保真度** | 完整 CSS：print CSS、滤镜、混合、遮罩、clip-path、自托管 woff2；Chromium 渲染；尺寸 1 px = 1 mm | 原生文本/Frame/组件/变量；但 CSS filter/mask/blend 没有官方 1:1 保证；字体需上传；图片 4096 上限；Auto Layout 可能重排；PDF 导出 1x/72 dpi |
| **打印与验收** | `page.pdf({ width: '900mm', height: '1800mm' })`；可复现；现有 PDF 是送审基线；个人信息只在本地 `private/` | Figma PDF 仅 1x；图片默认 72 dpi；文本导出为 glyph；部分混合模式不支持；需先缩放到打印帧，再打样比对；不能直接替换现有 PDF |
| **协作** | GitHub PR / CI；工程审阅强；非工程人员需要看 PDF | Figma 多人实时协作、评论、分享链接；导师/打印店更直观；但不是代码审阅，也没有 CI |
| **安全与隐私** | 文件在本机；个人信息只写 `private/`，已被 `.gitignore`；不上传第三方 | 官方 remote 走 Figma OAuth / Figma 托管端点；文件在 Figma 云端；社区桥是本机 WS :3055，无 token、CORS `*`、插件还允许 Google Analytics |
| **依赖与成本** | Node/pnpm/Playwright/Chromium；不需要 Figma 席位 | 官方需要 Figma 计划 + Full/Dev 席位；写画布 beta 免费、未来付费；社区桥免费/MIT，但要 Bun、Figma Desktop、插件和 WS 服务 |
| **失败模式** | 构建错误、缺 `dist`、缺字体/图片、打印缩放、Chromium 版本、个人信息参数 | 连错 desktop/remote、OAuth 过期、计划/席位不足、无 edit access、工具缺失、速率/输出限制、图片/字体失败、节点 ID 变化、beta 质量 |
| **能否双向同步** | 不适用；HTML 是源，PDF/Figma 是派生 | **默认不能**。`html_to_figma` / `generate_figma_design` 是 HTML/UI → Figma 的单向快照；`get_design_context` 是 Figma → 代码上下文；没有自动回写 HTML 的通道 |

### 3.2 真源与变更模型：这是最根本的区别

HTML 路线中，Agent 改的是**可 diff 的文本源文件**。展板的版式、文字、颜色、字体、图片路径都在 Git 里；`pnpm build` + `node render-board.mjs` 重新生成 PDF。任何人可以在 PR 里看到“哪一行 CSS/TSX 改了什么”，也可以用 `git revert` 回退。

Figma 路线中，Agent 改的是**Figma 文档的节点树**。官方 `use_figma` 通过 Plugin API 创建/修改/删除节点；Figma 的版本历史能恢复快照，但它是文件级/checkpoint 级，不是代码行级 diff。Figma 分支（`create_branch`）只对 Organization / Enterprise 开放，Education 计划不能靠官方 MCP 建分支。见 [View a file's version history](https://help.figma.com/hc/en-us/articles/360038006754-View-a-file-s-version-history)、[Tools and prompts](https://developers.figma.com/docs/figma-mcp-server/tools-and-prompts/)。

因此：**如果 HTML 是唯一真源，Figma 只能是派生副本；如果在 Figma 里改，就要接受它与 HTML 脱钩。** 不要同时手改两边并期待自动合并。

### 3.3 Agent 能力边界：文件系统 vs 工具服务器

直接编辑 HTML 时，Agent 的能力来自文件系统和终端：可以读任意源文件、改任意样式、运行构建和测试；失败通常是编译错误、缺资源、字体 fallback，能在本地定位。

通过 MCP 编辑 Figma 时，Agent 的能力来自 server 暴露的 tool：

- 官方 remote MCP：`use_figma` 能执行 Plugin API 代码，但受 **remote server、OAuth、计划/席位、文件 edit access、受支持客户端** 约束；不能自己加新图片；字体必须上传；输出上限 20 KB/48 KB；beta。
- 官方 desktop MCP：只能读；如果客户端同时配置 desktop 和 remote，可能命中 desktop server，导致 `use_figma` 消失。
- 社区桥：只能调用固定命令；必须先启动 WebSocket、在 Figma Desktop 打开插件、join channel；没有 token；插件更新可能改变行为。
- 自写插件：能力最大，但开发和维护成本最高；仍然只能当前文件、受字体/图片限制。

这也是为什么“MCP 连接 Figma”不能简单类比为“像改 HTML 一样改 Figma”：**前者是受限的工具调用，后者是通用的文本编辑。**

### 3.4 保真度与打印：Figma 不是自动的打印替代品

当前展板的已知事实（来自本地源码与上一轮研究）：

- 画布 900×1800 mm；CSS 约定 1 px = 1 mm；`@media print` 把 `.export-root` 缩放 `3.7795275591`（96/25.4），`@page` 为 900mm × 1800mm。见 [board.css](../exhibition/boards/pioneer-2027-board/src/board.css) 与 [上一轮研究](2026-12-06-exhibition-board-to-figma.md)。
- `render-board.mjs` 用 Playwright/Chromium 打开 `?export=1`，等待 `document.fonts.ready` 和图片加载，再 `page.pdf({ width: '900mm', height: '1800mm', printBackground: true, preferCSSPageSize: true })`。见 [render-board.mjs](../exhibition/boards/pioneer-2027-board/render-board.mjs)。
- 页眉/页脚源图 10630×2126 / 10630×1182，超过 Figma **4096×4096** 图片上限；导入后会缩到长边 4096，900 mm 宽时约 116 dpi。见 [Add images and videos](https://help.figma.com/hc/en-us/articles/360040028034-Add-images-and-videos-to-designs) 与上一轮研究。
- 展板使用 CSS 混合、遮罩、`filter: url(#...)`、`clip-path`、渐变、噪点叠加；这些没有 Figma 官方 1:1 映射，导入/重建可能被栅格化或丢失。
- Figma PDF 导出只支持 **1x**，图片默认 **72 DPI**，文本导出为 glyph，且 **Plus darker / Plus lighter** 混合模式不支持。见 [Export formats and settings](https://help.figma.com/hc/en-us/articles/13402894554519-Export-formats-and-settings-for-static-designs)。
- 按 Figma 72 dpi 打印惯例，900×1800 mm 需要约 2550.96×5101.92 px 的 Frame；从 900×1800 px 导入后要放大约 2.8346 倍。官方只明确“PDF 1x、图片默认 72 DPI”；“1 px = 1 pt”是打印社区惯例，最终仍应实测导出尺寸。

**结论：** Figma 可以做可编辑副本、视觉评审、导师沟通，但不能仅凭“Figma 导出 PDF”就替换现有 Chromium PDF。必须打样、量尺寸、对字体/图片/二维码逐项比对。

### 3.5 协作、安全、成本、失败模式

- **协作：** Git PR 适合工程审阅、CI、逐行 diff；Figma 适合实时多人、评论、导师/打印店直接看。Figma 官方支持最多 500 人参与、200 人同时编辑（[Multiplayer 限制](https://help.figma.com/hc/en-us/articles/1500006775761-How-many-people-can-be-in-a-file-at-once)）。两者不是替代关系。
- **安全与隐私：** HTML 的个人信息只在本地 `private/`；Figma 是云端文件；官方 remote MCP 会把设计上下文交给 MCP 客户端/模型；社区桥虽然控制通道在本机，但 WebSocket 无 token、CORS `*`，插件还允许 Google Analytics。对含姓名、学号、导师、照片、真实二维码的最终稿，**不要进入 Figma 或第三方转换 API**。
- **成本：** HTML 路线不需要 Figma 席位；官方写入需要 Figma 计划 + Full/Dev 席位，写画布 beta 期免费、未来付费；社区桥免费/MIT，但要 Bun、Figma Desktop、插件和 WS 服务，且有维护/安全成本。
- **失败模式：** HTML 的错误多在构建/字体/资源/打印参数；官方 MCP 的错误多在连接/认证/计划/席位/工具/限额；社区桥的错误多在 WS/插件/channel/端口/Bun；Figma 还有版本历史恢复、分支合并、并发编辑等文件级问题。

### 3.6 双向同步：默认没有

官方路线是单向的：

- `html_to_figma`：自包含 HTML → Figma 设计层（plain layers）；
- `generate_figma_design`：运行中的 UI → Figma 设计层（flat layers）；
- `get_design_context`：Figma → 代码上下文；
- `use_figma`：Agent → Figma 节点；
- `send_code_to_figma`：本地项目 → Make 文件或 code layer，**不是 Design 图层**。

没有任何官方工具承诺“Figma 改动自动回写 HTML”或“HTML 改动自动更新 Figma 节点”。官方描述的是“code to canvas for review, then back to code”的**手动往返**，不是持续同步。见 [Code to canvas](https://developers.figma.com/docs/figma-mcp-server/code-to-canvas/)、[Tools and prompts](https://developers.figma.com/docs/figma-mcp-server/tools-and-prompts/)。

可选的做法是“单向派生”：

- 以 HTML 为源：HTML → 导出静态快照/运行页面 → Figma 副本；Figma 只用于评审，改动手工回写 HTML。
- 以 Figma 为源：Figma → `get_design_context` / 导出 → 人工改 HTML；HTML 只作为历史快照。

不要双写。

## 4. 对当前展板的影响与推荐工作流

### 4.1 当前展板事实

| 项目 | 事实 | 证据 |
| --- | --- | --- |
| 画布 | 900×1800 mm；CSS 1 px = 1 mm | [board.css](../exhibition/boards/pioneer-2027-board/src/board.css)、[App.tsx](../exhibition/boards/pioneer-2027-board/src/App.tsx) |
| 打印 | `@page` 900mm×1800mm；print scale 3.7795275591 | [board.css](../exhibition/boards/pioneer-2027-board/src/board.css) |
| PDF | `render-board.mjs` 用 Playwright/Chromium `page.pdf`；`?export=1` 原尺寸 | [render-board.mjs](../exhibition/boards/pioneer-2027-board/render-board.mjs) |
| 现有 PDF | `pioneer-board-900x1800.pdf`，约 20.1 MB，单页；168 个文本 span 中 140 个 Type3 | [上一轮研究](2026-12-06-exhibition-board-to-figma.md) |
| 页眉/页脚 | 10630 px 宽，超过 Figma 4096 上限 | 上一轮研究；[Add images](https://help.figma.com/hc/en-us/articles/360040028034-Add-images-and-videos-to-designs) |
| 字体 | Anton、Inter、Space Mono、Noto Sans SC；自托管 woff2；中文 fallback Microsoft YaHei | [index.css](../exhibition/boards/pioneer-2027-board/src/index.css)、上一轮研究 |
| 个人信息 | 默认空白；姓名/学号/导师/照片/二维码只在本地 `private/` | [展板 README](../exhibition/boards/pioneer-2027-board/README.md)、[render-board.mjs](../exhibition/boards/pioneer-2027-board/render-board.mjs) |
| 二维码 | 仓库 PDF/预览是占位 SVG，不可扫码 | [展板 README](../exhibition/boards/pioneer-2027-board/README.md) |

### 4.2 路线 A：继续产出可打印 PDF（默认推荐）

**适用：** 当前目标是 12/7 送审/打印，要求尺寸、字体、页眉页脚、二维码可控。

**做法：**

1. 只改 `src/App.tsx` / `src/board.css` / `src/index.css` / `public/`；不要改 Figma。
2. 在展板目录构建并导出：

   ```powershell
   cd docs\exhibition\boards\pioneer-2027-board
   pnpm install --ignore-workspace   # 仅在依赖缺失时需要
   pnpm build
   node render-board.mjs
   ```

3. 需要原尺寸预览时，本地启动 Vite 并打开 `?export=1`：

   ```powershell
   pnpm dev -- --host 127.0.0.1
   # 浏览器打开 http://127.0.0.1:5173/?export=1
   ```

4. 生成含个人信息的最终稿（只在本地）：

   ```powershell
   node render-board.mjs `
     --name "姓名" `
     --studentId "学号" `
     --advisor "指导教师" `
     --photo "C:\path\to\portrait.jpg" `
     --scoreQr "C:\path\to\score.png" `
     --workQr "C:\path\to\work.png"
   ```

   输出进入 `private/`，已被展板目录 `.gitignore` 忽略。

5. **验证命令/检查项：**

   - `pnpm build` 通过；
   - `node render-board.mjs` 生成 PDF + preview；
   - PDF 页面尺寸约 900×1800 mm（本地上一轮实测 MediaBox 约 2550.96×5101.92 pt，换算约 899.922×1799.844 mm，属 Chromium 取整误差）；
   - 检查页眉/页脚清晰度、中文换行、字体字重、图片裁切、二维码位置；
   - 用手机实扫评分码/作品码；
   - 在仓库根运行 `pnpm verify:repository`（文档改动时）与 `pnpm check`（仓库级门禁）；
   - 与 `pioneer-board-preview.jpg` 并排目检。

**为什么推荐：** 打印基线在 HTML/Chromium；Git 可审阅、可回退；不需要 Figma 席位；不受 Figma 4096 图片、字体上传、PDF 1x/72 dpi 的限制。

**代价：** Chromium PDF 的中文文本大量是 Type3，PDF 文本层不可靠；最终个人信息只在本地；打印前必须目检/打样。

### 4.3 路线 B：在 Figma 里手工挪版，再由 Agent 批量改

**适用：** 导师/打印店需要在 Figma 里直接看、直接挪版式；你接受 Figma 是派生副本，不是打印真源。

**B0. 先导入一次（三选一）**

1. **官方 `generate_figma_design`（最接近渲染结果）**：用受支持的 MCP 客户端（官方列出的 Claude Code、Codex、Cursor、VS Code 等）启动本地展板，捕获 `?export=1` 页面到新/现有 Figma Design 文件或剪贴板。得到 flat layers，不连接库；适合做视觉底稿。OpenCode 不在官方 code-to-canvas 支持客户端列表中，本会话未验证。
2. **官方 `html_to_figma`（自包含 HTML）**：把展板渲染成自包含 HTML（CSS/图片内嵌），再转成 Design plain layers；不运行 JS，最大 50 MB，每次最多 20 个 Frame；不用组件/变量。适合不想跑浏览器捕获的场景，但对 CSS 滤镜/遮罩的保真度未验证。
3. **上一轮的 html.to.design / pdf.to.design**：厂商路线，仍可用；注意 Editable layers 可能上传到厂商 API，含个人信息时不要用。

导入后：

- 确认顶层 Frame 是 900×1800（或按 72 dpi 直接建 2551×5102）；
- 关闭 Auto Layout，避免固定海报被重排；
- 页眉/页脚 10630 px 超过 Figma 4096，需切成多张 ≤4096 拼回；
- 字体先确认 Figma 可用（Google Fonts 或上传 TTF/OTF）；woff2 不能直接安装；
- 二维码最终仍以本地打印稿为准。

**B1. 由 Agent 批量改 Figma（优先官方 `use_figma`）**

- 使用 **官方 remote MCP**（`https://mcp.figma.com/mcp`），不要用 desktop server 写（它只读）。
- 需要：受支持客户端、OAuth、Professional/Education/Organization/Enterprise 计划、文件 edit access；草稿之外写需要 Full seat。
- 安装/加载 `figma-use` skill；它不增加能力，但能提高 `use_figma` 的可靠性。
- 在 **副本/草稿** 上操作，先备份；`use_figma` 可删除内容。
- 图片先用 `upload_assets`（单文件 ≤10 MB、每次 ≤60 个；仍受 4096 图片上限）；字体先上传到 Figma 账号。
- 输出上限 20 KB/48 KB（官方两处不一致，按 20 KB 保守）；大改分多次 tool call。
- 写画布是 beta；输出需要人工审阅/清理。

**B1 前置条件清单：**

| 条件 | 官方 remote `use_figma` | 社区桥 |
| --- | --- | --- |
| MCP 客户端 | Figma MCP catalog 中的受支持客户端 | 任意 MCP 客户端 + 手动 stdio 配置 |
| 服务端 | `https://mcp.figma.com/mcp`，OAuth 登录 | 本地 `bun socket`（:3055）+ MCP server |
| Figma 端 | 不需要 Desktop；remote 即可 | **必须 Figma Desktop + 插件运行 + join channel** |
| 计划/席位 | Professional / Education / Organization / Enterprise；草稿外写需 Full seat | 无官方 MCP 计划要求；仍需 Figma 账号与文件 edit access |
| 文件权限 | edit access | edit access |
| 字体 | 先上传到 Figma 账号 | 编辑器可用字体（仍需 loadFontAsync） |
| 图片 | `upload_assets`：≤10 MB/文件、≤60 个/次；仍受 4096 上限 | `set_image_fill` 可读本地/URL/base64；仍受 4096 上限 |
| 安全边界 | OAuth；Figma 托管；文件在 Figma 云端 | 本机 WS；无 token；CORS `*`；插件允许 Google Analytics |
| 备份 | 副本/草稿；`use_figma` 可删除 | 副本；用完关闭端口/插件 |
| 输出/限额 | 20 KB/48 KB；读工具受速率限制 | 固定命令集；无官方限额承诺 |
| 官方支持 | 是，beta | **否**，third-party |

**B2. 官方写入不可用时的 fallback：社区桥**

只有在以下情况才考虑 `grab/cursor-talk-to-figma-mcp`：

- 官方 remote MCP 因客户端/计划/网络不可用；
- 你需要它的固定命令（批量文本替换、实例覆盖传播等）；
- 你能接受它不是官方支持、无 token、CORS `*`、插件允许 Google Analytics。

使用边界：

- 只在 Figma Desktop + 本地插件 + `bun socket` 的受控机器上运行；
- 不要按 README 的 WSL 方案把 `hostname` 改成 `0.0.0.0`，除非你明确需要局域网访问并已加防火墙；
- 只对副本操作；用完关闭 WS 服务/插件；
- 固定 `cursor-talk-to-figma-mcp` 版本，不要无脑 `@latest`；
- 不要把它当打印真源；它只能改 Figma，不会回写 HTML。

**B3. 打印验收**

- Figma 导出 PDF 仅 1x；图片默认 72 dpi；文本是 glyph；部分混合模式不支持；
- 导出后量页面尺寸、对字体/图片/二维码/页眉页脚逐项比对；
- 必须打样；未经比对不要替换现有 Chromium PDF。

**B 的代价：** 与 HTML 源脱钩；无 Git diff；字体/图片/CSS 效果有损；Figma 版本历史不是代码审阅；Education 计划不能通过官方 MCP 建分支；beta 质量需要人工清理。

### 4.4 路线 C：Agent 读 Figma 设计来改代码

**适用：** Figma 是设计源，Agent 要把设计实现成代码；不需要 Agent 改 Figma。

**做法：**

- 用官方 MCP 的只读工具：`get_design_context`、`get_metadata`、`get_variable_defs`、`get_screenshot`、`download_assets`、`get_code_connect_map`（如可用）。
- S0 已实测 `get_metadata`、`get_design_context`、`get_variable_defs`、只读 `use_figma` 成功；Code Connect 读取被套餐拒绝是另一条能力，不是写入能力。
- 这条路线**不修改 Figma**；它把 Figma 作为上下文源，最终改的是代码。
- 对当前展板，只有当 Figma 是设计源、HTML 是派生产物时才适用；如果 HTML 是打印真源，C 不是主路线。

### 4.5 选择矩阵

| 目标 | 推荐 | 备选 | 不建议 |
| --- | --- | --- | --- |
| 12/7 送审打印，尺寸/字体/二维码可控 | **A：HTML/CSS + Chromium PDF** | 无 | 用 Figma 导出直接替换现有 PDF |
| 导师/打印店要在 Figma 里看、手工挪版 | **B：导入一次 + 官方 remote `use_figma`** | 社区桥（仅 fallback） | 把 Figma 当唯一真源、双写 |
| Agent 读 Figma 设计来改代码 | **C：官方只读 MCP** | 手动导出 JSON/截图 | 让 Agent 凭截图猜布局 |
| 一次性视觉底稿 | 官方 `generate_figma_design` / `html_to_figma` | 上一轮 html.to.design / pdf.to.design | 截图当可编辑层 |
| 完全本地、不经过第三方 MCP | A，或自写 Figma 插件 | 社区桥（仍写 Figma 云端） | 把社区桥当“本地不上云” |

### 4.6 明确不推荐/常见误解

- **“MCP 连接 Figma = Agent 可以像改 HTML 一样改 Figma”**：错。官方写入是 `use_figma` 工具调用/Plugin API 沙箱，受工具、权限、字体、图片、输出限制；不是文本 diff。
- **“官方 MCP 只能读”**：过时。2026-03 起官方 remote MCP 有 write to canvas；desktop server 仍只读。
- **“社区写桥是官方支持”**：错。第三方开源项目，Figma 明确不提供第三方应用支持。
- **“Figma 导出 PDF 可以直接替换打印稿”**：没有依据。Figma PDF 1x/72 dpi、文本 glyph、混合模式限制；必须打样比对。
- **“HTML 和 Figma 可以自动双向同步”**：默认不能。官方工具是单向快照/上下文，不是同步引擎。
- **“把个人信息放进 Figma 也没关系”**：不建议。Figma 是云端；社区桥还有 Google Analytics。个人信息只放本地 `private/`。

## 5. 风险与安全边界

| 风险 | 具体表现 | 缓解 |
| --- | --- | --- |
| 真源漂移 | HTML 与 Figma 各改各的，无法自动合并 | 选一个真源；Figma 只做派生副本；改动手工回写并记录 |
| 无代码 diff | Figma 只有版本历史/节点变化，不能像 Git 那样逐行审阅 | 关键改动先在 HTML/PR 里审；Figma 只做视觉评审 |
| 计划/席位不足 | 官方写需要计划 + Full/Dev 席位 + edit access；Education 计划不能建分支 | 先用 `whoami` 确认账号/计划/席位；在副本/草稿上试写 |
| 连错 server | 同时配置 desktop/remote，命中 desktop，`use_figma` 消失 | 只保留 remote `https://mcp.figma.com/mcp`；移除 `127.0.0.1:3845` |
| 图片上限 | 页眉/页脚 10630 px 被 Figma 缩到 4096，约 116 dpi | 切成多张 ≤4096 拼回；或接受低 dpi 并打样 |
| 字体不一致 | woff2 不能直接装；MCP 只认上传到账号的字体；变量字体字重可能不同 | 用 Google Fonts 或 TTF/OTF；上传字体；逐段检查换行/字重 |
| 效果丢失 | CSS filter/mask/blend/clip-path 无 1:1 映射 | 装饰层单独栅格化；文字/结构保持原生；以 Chromium PDF 为视觉基准 |
| 打印尺寸错误 | 900×1800 px 直接当 mm；Figma PDF 1x/72 dpi | 建 2551×5102 px 打印帧；导出后量尺寸；打样 |
| 个人隐私 | Figma 云端；社区桥 Google Analytics；第三方转换 API 上传 | 去标识副本；个人信息只留本地 `private/`；不用第三方转换含个人信息文件 |
| 社区桥无认证 | WebSocket :3055 无 token、CORS `*`；WSL 方案可能绑 0.0.0.0 | 只在本机；不要绑 0.0.0.0；用完关闭；防火墙；固定版本 |
| 插件供应链 | 第三方插件自动更新、不能回退到旧版；Figma 不提供第三方支持 | 审阅源码；固定版本；只在副本使用；关注 manifest 网络权限 |
| beta/收费变化 | 写画布 beta 免费，未来按使用量收费；输出/速率可能变 | 不把 beta 当稳定生产管线；保留 HTML/PDF 回退 |
| 输出/速率限制 | 单次 20 KB/48 KB；读工具 200/天（Education/Professional）；写工具豁免不明确 | 分小块改；先读后写；监控限额；必要时分批 |
| 删除风险 | `use_figma` 和社区桥都能删除节点 | 副本/草稿；备份；先读结构再写；保留版本历史 |

## 6. 未验证/不确定项

1. **S0 账号/目标文件的实际 `use_figma` 写入**：S0 只做只读；没有测试写 Design/变量。
2. **当前 OpenCode 会话是否暴露官方 `use_figma` / `html_to_figma`**：Figma 官方客户端表列出 OpenCode，但本会话未验证工具是否加载。
3. **`generate_figma_design` 是否可用于 OpenCode**：官方 code-to-canvas 支持客户端列表未列 OpenCode；未验证。
4. **`html_to_figma` 对当前展板的保真度**：CSS 滤镜/遮罩/混合、自托管 woff2、10630 px 图片、根路径资源均未实测；官方只说 plain layers、自包含 HTML、≤50 MB。
5. **`use_figma` 是否能精确重建当前展板的字体/字重/换行**：字体需上传；变量字体实例映射未验证。
6. **Figma 4096 图片上限是否对 `upload_assets` 同样生效**：官方图片文档说所有上传超过 4096 会自动缩放；未对本展板实测。
7. **官方输出上限到底是 20 KB 还是 48,000 bytes**：开发者文档与帮助中心不一致；未实测。
8. **`use_figma` 是否计入读取速率限制**：官方只说部分写工具豁免，未明确列 `use_figma`。
9. **Figma PDF 是否严格 1 px = 1 pt**：官方只写 PDF 1x、图片默认 72 DPI；“1 px = 1 pt”是社区惯例；需空白测试帧实测。
10. **Figma 是否能还原 CSS filter/mask/blend/clip-path**：官方没有 1:1 保证；未实测。
11. **社区桥与当前 Figma Desktop/Plugin API 的兼容性**：最后 push 2026-07-26；未在本机运行。
12. **社区桥能否创建组件/变量集合**：README 工具列表没有 create_component/create_variable；未实测。
13. **Education 计划是否满足该 Figma 文件的写权限**：文档说 Education 可写；S0 账号/文件归属未验证。
14. **`create_branch` 在 Education 计划不可用**：官方写“仅 Organization / Enterprise”；如果账号是 Education，则不能靠官方 MCP 建分支。
15. **社区桥 Google Analytics 是否实际发送、可否关闭**：manifest 允许并说明发送匿名事件；未运行验证。
16. **`send_code_to_figma` 是否可把展板导入为 code layer**：官方说导入项目为 Make/code layer，不创建设计层；未实测。
17. **当前展板的 10630 px 页眉/页脚能否在 10 MB/60 文件限制内分块上传**：理论可行；未实测。
18. **Figma 版本历史对 Education/Full 的保留范围**：官方说 Starter/Drafts 30 天、付费计划完整；未核验该账号。

## 7. 来源

访问日期均为 **2026-12-06**。官方 > 厂商官方 > 社区/第三方。营销/博客只用于时间线、beta/定价等补充；技术能力以开发者文档/源码为准。

### 7.1 Figma 官方文档与帮助

| 标题 | URL | 用途 |
| --- | --- | --- |
| Figma MCP server: Introduction | <https://developers.figma.com/docs/figma-mcp-server/> | remote/desktop 两种部署、write/code-to-canvas 总览 |
| Tools and prompts | <https://developers.figma.com/docs/figma-mcp-server/tools-and-prompts/> | 官方当前 tool 列表、读写属性、文件类型、限制 |
| Write to canvas | <https://developers.figma.com/docs/figma-mcp-server/write-to-canvas/> | `use_figma` 通过 Plugin API 写画布；计划/席位/限制 |
| Code to canvas | <https://developers.figma.com/docs/figma-mcp-server/code-to-canvas/> | `generate_figma_design`；支持客户端；desktop/remote 冲突排障 |
| Rate limits & access | <https://developers.figma.com/docs/figma-mcp-server/rate-limits-access/> | 计划/席位限额；写工具豁免说明 |
| Set up the remote server | <https://developers.figma.com/docs/figma-mcp-server/remote-server-installation/> | `https://mcp.figma.com/mcp`；OAuth；无需 Desktop |
| Set up the desktop server | <https://developers.figma.com/docs/figma-mcp-server/local-server-installation/> | `127.0.0.1:3845`；只读；不支持写/发送 UI |
| Get started with the Figma MCP server | <https://help.figma.com/hc/en-us/articles/32132100833559-Guide-to-the-Figma-MCP-server> | 计划/客户端/读写能力总览 |
| Write to canvas（帮助页） | <https://help.figma.com/hc/en-us/articles/42495251338775> | 写入条件；20 KB 输出上限；Full/Dev 席位差异 |
| Figma MCP server FAQs | <https://help.figma.com/hc/en-us/articles/39252411778583> | `use_figma` 定义；Full seat；beta 免费/未来付费；限制 |
| Compare the Figma APIs | <https://developers.figma.com/compare-apis/> | Plugin API 读写当前文件；REST 基本只读 |
| Plugin API: Introduction | <https://developers.figma.com/docs/plugins/> | 插件读写当前文件；字体/图片限制；第三方支持声明 |
| REST API: Introduction | <https://developers.figma.com/docs/rest-api/> | REST 端点与读取模型 |
| REST API scopes | <https://developers.figma.com/docs/rest-api/scopes/> | `file_variables:write` 仅 Enterprise；REST 写入例外 |
| Export formats and settings | <https://help.figma.com/hc/en-us/articles/13402894554519-Export-formats-and-settings-for-static-designs> | PDF 1x；图片默认 72 DPI；文本 glyph；混合模式限制 |
| Add images and videos to designs | <https://help.figma.com/hc/en-us/articles/360040028034-Add-images-and-videos-to-designs> | 4096×4096 图片上限；自动缩放 |
| Add a font to Figma | <https://help.figma.com/hc/en-us/articles/360039956894-Add-a-font-to-Figma-Design> | Google/Apple 默认字体；本地 TTF/OTF；上传字体供 MCP 使用 |
| View a file's version history | <https://help.figma.com/hc/en-us/articles/360038006754-View-a-file-s-version-history> | 30 分钟 checkpoint；命名/恢复；Starter 30 天限制 |
| How many people can be in a file at once? | <https://help.figma.com/hc/en-us/articles/1500006775761-How-many-people-can-be-in-a-file-at-once> | 500 参与者 / 200 编辑者；多人协作 |
| Guide to files and folders | <https://help.figma.com/hc/en-us/articles/1500005554982-Guide-to-files-and-projects> | Figma 文件在文件浏览器/云端；可另存 `.fig` 本地副本 |

### 7.2 Figma 官方博客（时间线/beta/定价补充）

| 标题 | URL | 用途 |
| --- | --- | --- |
| Introducing our MCP server（2025-06-04） | <https://www.figma.com/blog/introducing-figma-mcp-server/> | 最初 beta 只有 code/image/variables 读取工具 |
| Agents, meet the Figma canvas（2026-03-24） | <https://www.figma.com/blog/the-figma-canvas-is-now-open-to-agents/> | write to canvas 发布；`use_figma`；beta 免费、未来付费；AI 非确定性 |

### 7.3 MCP 规范

| 标题 | URL | 用途 |
| --- | --- | --- |
| What is the Model Context Protocol? | <https://modelcontextprotocol.io/docs/getting-started/intro> | MCP 是连接 AI 应用与外部系统的开放标准；本身不提供 Figma 写入 |

### 7.4 社区/第三方（仅补充，不作为官方能力证明）

| 标题 | URL | 用途 |
| --- | --- | --- |
| grab/cursor-talk-to-figma-mcp | <https://github.com/grab/cursor-talk-to-figma-mcp> | 社区写入桥仓库；MIT；非 Figma 官方 |
| README | <https://github.com/grab/cursor-talk-to-figma-mcp/blob/main/README.md> | 架构、工具列表、`bun setup` / `bun socket`、使用步骤 |
| server.ts | <https://github.com/grab/cursor-talk-to-figma-mcp/blob/main/src/talk_to_figma_mcp/server.ts> | MCP SDK + stdio + WebSocket :3055 |
| socket.ts | <https://github.com/grab/cursor-talk-to-figma-mcp/blob/main/src/socket.ts> | 端口 3055、CORS `*`、channel、无 token |
| manifest.json | <https://github.com/grab/cursor-talk-to-figma-mcp/blob/main/src/cursor_mcp_plugin/manifest.json> | editorType figma/figjam；networkAccess；Google Analytics |
| code.js | <https://github.com/grab/cursor-talk-to-figma-mcp/blob/main/src/cursor_mcp_plugin/code.js> | 固定 command switch；无通用 eval/new Function |
| GitHub API 元数据 | <https://api.github.com/repos/grab/cursor-talk-to-figma-mcp> | stars/forks/open issues/last push/license |
| Figma Community 插件页 | <https://www.figma.com/community/plugin/1485687494525374295/cursor-talk-to-figma-mcp-plugin> | 社区上架入口；不等于 Figma 官方支持 |

### 7.5 仓库内既有证据

| 文件 | 用途 |
| --- | --- |
| [S0 设计同步核验](design-sync-s0/README.md) | 2026-10 官方 MCP 只读实测；写设计未执行；Code Connect 被套餐拒绝；账号 tier/seat |
| [上一轮展板→Figma 研究](2026-12-06-exhibition-board-to-figma.md) | PDF Type3、4096 图片、html.to.design/pdf.to.design、自写插件、打印边界 |
| [展板 README](../exhibition/boards/pioneer-2027-board/README.md) | 900×1800 mm、页眉/页脚、字体、截图、个人信息、二维码边界 |
| [展板 App.tsx](../exhibition/boards/pioneer-2027-board/src/App.tsx) | 900×1800、`?export=1`、版式结构 |
| [展板 board.css](../exhibition/boards/pioneer-2027-board/src/board.css) | 1 px = 1 mm、print CSS、缩放 3.7795275591 |
| [展板 render-board.mjs](../exhibition/boards/pioneer-2027-board/render-board.mjs) | Chromium `page.pdf` 900mm×1800mm；预览 2× |
| [展板 package.json](../exhibition/boards/pioneer-2027-board/package.json) | `build` / `render` 脚本；无独立测试脚本 |
| [旧 figma-bridge README](../../figma-bridge/README.md) | 2026-11-29 弃用的本地 HTTP + 插件桥；`X-Bridge-Token`；非 MCP |
| [2026-10-01 Figma 工作流研究](tech-stack-and-figma-workflow-2026-10-01.md) | 历史 Figma/MCP/Code Connect/同步路线盘点 |
| [2026-10-01 Make 冻结稿验收](figma-make-final-acceptance-2026-10-01.md) | 历史 Figma Make 验收边界；不是当前 Design 写入能力 |
| [TEST_INFRA](../../TEST_INFRA.md) | 测试层级边界 |
| [ROADMAP](../../themasterplan/ROADMAP.md) | 里程碑状态权威源 |

### 7.6 厂商官方（上一轮已核验；本次未重新访问）

| 标题 | URL | 用途 |
| --- | --- | --- |
| pdf.to.design docs | <https://divriots.com/pdf.to.design/docs/> | 上一轮核验：Editable layers / Images、额度和隐私说明；本次未重访 |
| html.to.design File tab | <https://html.to.design/docs/file-tab/> | 上一轮核验：`.html` / `.zip`、ZIP <256 MB；本次未重访 |
| 上一轮展板→Figma 研究 | [2026-12-06-exhibition-board-to-figma.md](2026-12-06-exhibition-board-to-figma.md) | 对本展板的 Type3/4096/厂商路线详细证据 |

## 8. 仓库内相关文件

- [展板送审版 README](../exhibition/boards/pioneer-2027-board/README.md)
- [展板源 App.tsx](../exhibition/boards/pioneer-2027-board/src/App.tsx)
- [展板样式 board.css](../exhibition/boards/pioneer-2027-board/src/board.css)
- [字体声明 index.css](../exhibition/boards/pioneer-2027-board/src/index.css)
- [打印导出脚本 render-board.mjs](../exhibition/boards/pioneer-2027-board/render-board.mjs)
- [展板 package.json](../exhibition/boards/pioneer-2027-board/package.json)
- [送审 PDF](../exhibition/boards/pioneer-2027-board/pioneer-board-900x1800.pdf)
- [预览 JPG](../exhibition/boards/pioneer-2027-board/pioneer-board-preview.jpg)
- [S0 设计同步核验](design-sync-s0/README.md)
- [上一轮展板→Figma 研究](2026-12-06-exhibition-board-to-figma.md)
- [2026-10-01 Figma 工作流研究](tech-stack-and-figma-workflow-2026-10-01.md)
- [2026-10-01 Make 冻结稿验收](figma-make-final-acceptance-2026-10-01.md)
- [旧 Figma 桥接插件 README](../../figma-bridge/README.md)
- [旧插件 manifest](../../figma-bridge/manifest.json)
- [旧插件 code.js](../../figma-bridge/code.js)
- [测试层级边界](../../TEST_INFRA.md)
- [里程碑状态](../../themasterplan/ROADMAP.md)
- [仓库 Agent 规则](../../AGENTS.md)

---

**本次调查边界：** 未构建展板、未安装依赖、未运行 Figma 插件、未上传 PDF/HTML、未修改 Figma、未做端到端写入/导入实测。本文是研究输入；实现与验收仍以真实命令、真实 Figma 操作和打印打样为准。
