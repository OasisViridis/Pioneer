# Figma MCP 连接审计：405、OAuth 与 use_figma 实测

> 日期：2026-12-06
> 范围：只回答“这个环境里的 Figma MCP 为什么连不上、根因是什么、现在能不能读写”。不替代 Figma 计划/席位与打印验收。
> 方法：本地 `opencode` 1.19.6 实测；读取 OpenCode v1.19.6 源码；直接请求 Figma OAuth/DCR 端点；用 OAuth 后的 MCP token 直接调用 `create_session`、`get_metadata`、`use_figma`；读取 Figma 文件结构。未使用 Figma 桌面 Dev Mode MCP，未使用 T3 原生 agent。
> 证据分级：**强** = 本地可复现命令/源码/接口响应；**中** = Figma 官方开发者文档；**未验证** = 仅推断。

## 结论摘要

- **Figma 远端 MCP 现在已连接**：`opencode mcp list` 显示 `figma-remote connected (OAuth)`；`use_figma` 的读操作和写探针都成功。
- **之前的 405 不是“OpenCode 只支持 SSE”**。OpenCode 1.19.6 会先尝试 **StreamableHTTP**，失败后再回退 **SSE**，最终把 SSE 的 405 当作最后错误显示出来。真正的首因是 **Figma 动态客户端注册（DCR）拒绝了 OpenCode 默认回调路径** `/mcp/oauth/callback`，返回 `invalid_redirect_uri`。
- **修复方法**：给 `figma-remote` 配置 `oauth.redirectUri = http://127.0.0.1:19876/callback`（Figma 接受 loopback `/callback`，不接受 `/mcp/oauth/callback`），然后 `opencode mcp auth figma-remote`。授权成功后连接变为 `connected (OAuth)`。
- **文件已确认**：`exhibition` 文件键 `nzS0YOupc34C2u1HJfEpP4`，只有一页 `Page 1`；顶层有 `23:979` 900×1800 原版（含顶/底品牌条）、`23:499` 900×1520 学院版正文、`1:3` 1280×1080 的 Code 实例。
- **写入已实测**：`use_figma` 创建并立刻删除一个 10×10 Frame，返回 `{"ok":true}`；说明当前账号/文件至少对这个文件的 `use_figma` 写操作可用。

## 1. 现象与错误链

| 时间 | 命令/动作 | 结果 |
| --- | --- | --- |
| 初次 | `opencode mcp list` | `figma-remote failed: SSE error: Non-200 status code (405)` |
| 初次 | 直接 POST `https://mcp.figma.com/mcp`（无 token） | `401 Unauthorized`；`WWW-Authenticate` 指向 `/.well-known/oauth-protected-resource` |
| 初次 | 自定义 DCR `redirect_uri=http://127.0.0.1:8765/callback` | `403 Forbidden` |
| 初次 | `opencode mcp auth figma-remote` | “Authentication failed”，无授权 URL |
| 初次 | `opencode mcp debug figma-remote --print-logs --log-level DEBUG` | 401 → “Testing OAuth flow (without completing authorization)...” → `Connection error:`（空错误消息） |
| 修复前 | 子代理探测 | `NO_FIGMA_MCP`（T3 OpenCode 子代理没有 Figma MCP 工具；见第 5 节） |
| 修复后 | 配置 `redirectUri=http://127.0.0.1:19876/callback` | `opencode mcp list` → `figma-remote needs authentication` |
| 修复后 | `opencode mcp auth figma-remote` | 输出授权 URL；浏览器授权后 `Authentication successful!` |
| 修复后 | `opencode mcp list` | `figma-remote connected (OAuth)` |

## 2. 源码级解释

OpenCode v1.19.6 的 `packages/opencode/src/mcp/index.ts`：

- `connectRemote()` 按顺序构造两个传输：
  1. `StreamableHTTPClientTransport`
  2. `SSEClientTransport`
- 它先试 StreamableHTTP；失败后试 SSE；`lastStatus` 保存**最后一次**错误。因此最终显示的 `SSE error: Non-200 status code (405)` 是**回退失败**，不是首因。
- `startAuth()` 只使用 `StreamableHTTPClientTransport`，并创建 `McpOAuthPendingProvider`；只有当错误是 `UnauthorizedError` 且 `capturedUrl` 已生成时才返回授权 URL，否则直接失败。
- `packages/opencode/src/mcp/oauth-provider.ts` 的默认回调：
  - 端口 `19876`
  - 路径 `/mcp/oauth/callback`
  - `client_name: "OpenCode"`
  - `client_uri: "https://opencode.ai"`
  - `token_endpoint_auth_method: "none"`
- OpenCode 的 DCR 流程使用上述 `clientMetadata`。Figma 的 DCR 端点拒绝了这个默认回调路径，导致授权 URL 未生成，`startAuth` 走到 `Effect.die`，CLI 显示空错误/“Authentication failed”。

**因此：405 是症状，DCR 的 `invalid_redirect_uri` 是首因。**

## 3. Figma OAuth/DCR 实测

### 3.1 元数据

`GET https://mcp.figma.com/.well-known/oauth-protected-resource`：

- `resource`: `https://mcp.figma.com/mcp`
- `authorization_servers`: `["https://api.figma.com"]`
- `scopes_supported`: `["mcp:connect"]`

`GET https://api.figma.com/.well-known/oauth-authorization-server`：

- `authorization_endpoint`: `https://www.figma.com/oauth/mcp`
- `token_endpoint`: `https://api.figma.com/v1/oauth/token`
- `registration_endpoint`: `https://api.figma.com/v1/oauth/mcp/register`
- PKCE `S256`，`require_state_parameter: true`

### 3.2 DCR redirect URI 实测（client_name=OpenCode）

| redirect_uri | 结果 |
| --- | --- |
| `http://127.0.0.1:19876/callback` | **201**，返回 client_id/client_secret |
| `http://127.0.0.1/callback` | **201** |
| `http://localhost:19876/callback` | **201** |
| `http://localhost/callback` | **201** |
| `http://127.0.0.1:19876/mcp/oauth/callback` | **400 `{"error":"invalid_redirect_uri"}`** |
| `https://opencode.ai/oauth/callback` | **400 `invalid_redirect_uri`** |

结论：Figma DCR 接受 loopback 的 `/callback`（端口可变），不接受 OpenCode 默认的 `/mcp/oauth/callback`。这不是 Figma 计划或账号问题，是回调路径不匹配。

### 3.3 修复配置

`~/.config/opencode/opencode.json` 中加入（V1 MCP 格式）：

```jsonc
"figma-remote": {
  "type": "remote",
  "url": "https://mcp.figma.com/mcp",
  "oauth": {
    "redirectUri": "http://127.0.0.1:19876/callback"
  }
}
```

然后：

```powershell
opencode mcp list
opencode mcp auth figma-remote
opencode mcp list
```

结果：`figma-remote connected (OAuth)`。

注意：`mcp oauth` 的凭据保存在 `C:\Users\Oasis\.local\share\opencode\mcp-auth.json`（本地用户目录，不在仓库）。不要提交该文件或 token。

## 4. 工具与文件状态

### 4.1 工具

OAuth 后 `tools/list` 返回 51 个工具，包含：

- `create_session`：先建任务会话，返回 `sessionId`。
- `get_metadata` / `get_screenshot` / `get_design_context`：读结构、截图、设计上下文。
- **`use_figma`**：核心写工具。参数为 `fileKey`、`code`（JavaScript，访问 `figma` 全局，最大 50000 字符）、`description`；可创建/修改 Frame、Text、Component、Variable、Style 等。
- `create_new_file`、`upload_assets`、`generate_figma_design`、`send_code_to_figma` 等。

### 4.2 文件结构（`use_figma` 实测）

文件键：`nzS0YOupc34C2u1HJfEpP4`；文件名在 Figma 根中显示为 `Document`，页面为 `Page 1`。顶层：

| 节点 | 名称 | 类型 | 位置/尺寸 |
| --- | --- | --- | --- |
| `1:3` | `exhibition` | `CODE_INSTANCE` | 1280×1080，(-653,-572) |
| `23:499` | `Html → Body` | `FRAME` | 900×1520，(-463,748) |
| `23:979` | `Html → Body` | `FRAME` | 900×1800，(852,-932) |
| `51:2` | `School .ai Content 900×1520` | `FRAME` | 900×1520，(1850,-932)，白色空画布 |
| `51:3` | 放置说明文本 | `TEXT` | 画布上方 |
| `52:2` | `School Full Board 900×1800` | `FRAME` | 900×1800，(2850,-932)，`generate_figma_design` 捕获 |

`52:2` 由 `generate_figma_design` 从 `http://127.0.0.1:5173/?export=1` 捕获，子层为 `SchoolHeader` 900×180、`Container` 900×1520、`SchoolFooter` 900×100；是可编辑图层，不是单张截图。

- `23:979` 是 **900×1800 原版**，含顶部品牌条和底部 `BUILD · MANAGE · EXECUTE · TOGETHER` 底栏；用户之前截图里的底栏就在这一帧。
- `23:499` 是 **900×1520 学院版正文**，不含原版顶/底品牌条，也不含校页眉/页脚；之前“原版底栏和顶栏不见了”的疑问来自这一帧。
- `1:3` 是 Code 实例，不是可编辑的 Design 图层。

### 4.3 写探针

`use_figma` 执行：

```js
const page = figma.currentPage
const probe = figma.createFrame()
probe.name = 'MCP write probe'
probe.resize(10, 10)
probe.x = 2000
probe.y = 2000
probe.remove()
return { ok: true, page: page.name }
```

返回 `{"ok":true,"page":"Page 1"}`。结论：当前账号/文件对该文件的 `use_figma` 写操作可用。Figma 官方文档说“写非草稿需要 Full seat”；本次未验证账号席位细节，只验证了这个文件可写。

## 5. 为什么子代理返回 `NO_FIGMA_MCP`

- T3 Code 的 `figma` / `figma-desktop` MCP 服务器是 T3 层配置；T3 的 OpenCode 子代理没有拿到这些工具（实际探测返回 `NO_FIGMA_MCP`）。
- 但 **OpenCode CLI 的全局配置** `~/.config/opencode/opencode.json` 可以独立连接 `https://mcp.figma.com/mcp`；修复 redirect URI 后，CLI 的 `figma-remote` 已连接。
- 所以“T3 子代理没有”与“OpenCode CLI 不能连”是两件事。当前会话要直接使用 Figma MCP，仍需要走 CLI/直连 token 或新开一个加载了 `figma-remote` 的 OpenCode 会话；不能把 T3 子代理的 `NO_FIGMA_MCP` 当作 Figma MCP 不可用。

## 6. 纠正之前的结论

| 之前说法 | 实际情况 |
| --- | --- |
| “OpenCode 只走 SSE，所以 405” | 错。OpenCode 1.19.6 先走 StreamableHTTP，失败后走 SSE；405 是 SSE 回退错误 |
| “OpenCode 1.19.6 不支持 Figma 远端 MCP” | 错。修复 redirect URI 后可连接并读写 |
| “必须用 T3 原生 agent 才行” | 不准确。T3 子代理确实没拿到工具，但 OpenCode CLI/全局配置可以；T3 原生 agent 只是另一条路径 |
| “需要 Figma PAT” | 不需要。OAuth 已成功；PAT 未验证 |
| “Figma DCR 完全禁止 OpenCode” | 错。DCR 接受 OpenCode 的 `client_name`，但只接受 `/callback` 路径；默认 `/mcp/oauth/callback` 被拒 |

## 7. 可复现步骤

1. 在 `~/.config/opencode/opencode.json` 添加第 3.3 节的 `figma-remote` 配置。
2. `opencode mcp list` 应显示 `needs authentication`（而不是 405）。
3. `opencode mcp auth figma-remote`，在浏览器点 Allow access。
4. `opencode mcp list` 应显示 `connected (OAuth)`。
5. 用 `create_session` 建会话，再用 `use_figma` 读写文件。
6. 直连调试脚本（临时、不提交）：`tmp/figma-mcp/client.mjs`，从 `mcp-auth.json` 读取 token；支持 `list`、`schema <tool>`、`call <tool> <json|@file>`。

## 8. 风险与边界

- **Token 安全**：`mcp-auth.json` 和直连脚本含访问凭据；只在本地用户目录/`tmp/` 使用，不提交、不打印 token。
- **计划/席位**：Figma 官方文档要求写非草稿需要 Full seat；本次只验证了当前文件可写。换文件或换团队前应重新确认。
- **写操作影响**：`use_figma` 直接改云端文件；批量修改前应先用 `get_metadata`/`get_screenshot` 确认节点 ID，必要时先备份或在新页面操作。
- **Code 实例**：`1:3` 是 Code 实例，不能用普通 Design 图层的方式改；需要改对应的代码/来源。
- **字体与图片**：`use_figma` 写文本/图片仍受 Figma 字体可用性与 4096 px 图片上限约束。

## 9. 一手来源

- OpenCode v1.19.6 源码：
  - `packages/opencode/src/mcp/index.ts`
  - `packages/opencode/src/mcp/oauth-provider.ts`
  - `packages/opencode/src/mcp/auth.ts`
  - `packages/core/src/v1/config/mcp.ts`
  - 仓库：`https://github.com/anomalyco/opencode/tree/v1.19.6`
- Figma 官方文档：
  - `https://developers.figma.com/docs/figma-mcp-server/`
  - `https://developers.figma.com/docs/figma-mcp-server/remote-server-installation/`
  - `https://developers.figma.com/docs/figma-mcp-server/write-to-canvas/`（Full seat 要求）
- 本地实测：
  - `opencode mcp list` / `opencode mcp debug` / `opencode mcp auth` 输出
  - `https://mcp.figma.com/.well-known/oauth-protected-resource`
  - `https://api.figma.com/.well-known/oauth-authorization-server`
  - DCR 端点 `https://api.figma.com/v1/oauth/mcp/register` 的 redirect URI 测试
  - `use_figma` 的 `create_session`、`get_metadata`、读写探针结果
  - 本地文件：`C:\Users\Oasis\.local\share\opencode\mcp-auth.json`（token 不记录）
