# 第5章 系统实现

本章结合工作区真实源码路径与精简代码清单，说明 Pioneer 在 Option 2 架构重构（裁剪复用 T3 Code MIT 核心底座并挂载 V22 交互层与论文专属模块）下的关键工程实现，涵盖 Monorepo 构建链、Electron 瘦壳托管、独立 `@pioneer/server` 核心子系统、双端 V22 渲染层、在线 Auto-Review 接缝与库级微内核实现，并按“现象—原因—处理—验证”四段式复盘关键工程问题。

## 5.1 Monorepo 工程组织与构建链

本仓库通过 `pnpm` workspace（`pnpm@11.7.0`，声明 `apps/*` 与 `packages/*`）统一管理 18 个工作区包，核心技术栈与版本如表 5-1 所示（核对自根目录及子包 `package.json` 与 `pnpm-workspace.yaml`）。其中控制平面与共享核心包（`apps/server`、`packages/*` 及 `patches/` 下 14 项依赖补丁）裁剪适配自 T3 Code（`pingdotgg/t3code`，MIT 许可，上游提交 `ecbdded58f2653f4a8fb67b3cb418cabc9eca7b2`），V22 设计系统与双端渲染层、展览双构建隔离、`m5a/v1` 实验管线、在线 ADR-0005 Auto-Review 集成、可选 `GuardedJjVcsDriver` 以及 `@t3tools/provider-pi/pioneer` 库模块为 Pioneer 自研实现（详见 `THIRD-PARTY-NOTICES.md`）。

表: 表5-1 Pioneer 核心依赖与工具链版本清单
| 类别 | 组件 / 包名 | 仓库锁定版本 | 用途说明 |
| :--- | :--- | :--- | :--- |
| 运行与包管理 | Node.js / pnpm | `>=24`（实测 `v24.17.0`）/ `11.7.0` | 原生 `node:sqlite` 与 hoisted workspace |
| 桌面壳与打包 | Electron / Electron Forge | `44.2.0` / `7.11.2`（fuses `2.1.3`） | 桌面宿主窗口、安全熔丝与 Webpack 打包 |
| 前端与构建 | React / Webpack / ts-loader | `19.2.8` / `5.110.3` / `9.6.2` | 桌面渲染层与 `@pioneer/web` 同源构建 |
| 类型与校验 | TypeScript / `@effect/tsgo` / Zod | `6.0.3` / `0.76.2` / `4.5.4`（server `^4.6.5`，锁定解析 `4.6.7`） | 严格静态检查、Effect 依赖图检查与边界校验（`packages/contracts` 仅用 `effect/Schema`） |
| 服务端核心 | `effect` / `node-pty` | `4.2.2` / `1.2.0-beta.15` | 异步资源编排与 ConPTY/PTY 伪终端 |
| 驱动 SDK | `@earendil-works/pi-agent-core`、`pi-ai` / `pi-coding-agent` | `1.4.0` / `1.10.0` | Pi 微内核依赖与外部 `pi` CLI RPC 运行时 |
| 外部原生驱动 | `@anthropic-ai/claude-agent-sdk` | `0.3.326` | Claude Code 原生协议适配器 |
| 设计与测试 | Style Dictionary / Vitest / Playwright | `5.7.1` / `5.0.0` / `1.62.1` | 72 项 Token 编译、契约测试与真实 Electron E2E |

值得注意的工程配置有两项：第一，`pnpm-workspace.yaml` 显式启用 `nodeLinker: hoisted`，以满足 `electron-forge` 打包插件与单一 React 实例解析约束（同时通过 `allowBuilds` 仅放行 `esbuild` 与 `node-pty` 原生构建，其余保持禁用）；第二，对 `effect@4.2.2`、`@effect/platform-node-shared@4.2.2`、`node-pty@1.2.0-beta.15`、`ws@8.22.0` 等 14 个依赖保留 `patchedDependencies` 精确补丁，确保 Windows ConPTY 与 Markdown/Effect 运行行为稳定。

## 5.2 Electron 瘦外壳与受控进程托管

桌面壳主进程核心逻辑分布在 `apps/desktop/src/main/` 下的四个模块：

1. **窗口与安全基线（`window.ts`、`security.ts`）**：`buildMainWindowWebPreferences` 强制写入 `contextIsolation: true`、`nodeIntegration: false`、`sandbox: true`，并按已保存主题偏好注入首帧背景色（`#F6F5F1` 或 `#111113`）与初始主题启动参数；`secureMainWindow` 注册 `will-navigate`、`will-redirect`、`will-attach-webview` 与 `setWindowOpenHandler`（统一 `deny`），开发环境动态下发 CSP 响应头，打包环境则依赖 `PACKAGED_CONTENT_SECURITY_POLICY`（仅放行 `'self'` 与本地回环 HTTP/WS 源）。
2. **受源校验的 5 通道壳桥（`shell-ipc.ts`、`preload/index.ts`）**：全局接口命名为 `window.pioneerDesktop`（类型 `PioneerDesktopBridge`，定义在 `apps/desktop/src/shared/contracts/desktop-bridge.ts`），仅暴露 `getServerConnection`、`selectDirectory`、`revealPath`、`setThemePreference`、`getAppInfo` 与窗口控制子对象 `window`。所有历史业务 IPC（目录扫描、会话写盘、单文件编辑与实验导出）均已删除。如代码清单 5-1 所示，`isTrustedSender` 在处理每次调用前校验窗口 ID、主框架对象以及协议与源一致性。

代码清单: 代码清单 5-1 桌面壳 IPC 发送方来源校验实现（摘自 `apps/desktop/src/main/shell-ipc.ts`）
```ts
export function isTrustedSender(
  event: IpcInvokeEventLike,
  mainWindow: Pick<WindowLike, 'webContents'>,
  expectedRendererUrl: string,
): boolean {
  if (event.sender.id !== mainWindow.webContents.id) return false;
  const senderFrame = event.senderFrame;
  if (senderFrame === undefined || senderFrame === null) return false;
  if (
    event.sender.mainFrame !== undefined &&
    event.sender.mainFrame !== null &&
    senderFrame !== event.sender.mainFrame
  ) {
    return false;
  }
  let actual: URL;
  let expected: URL;
  try {
    actual = new URL(senderFrame.url);
    expected = new URL(expectedRendererUrl);
  } catch {
    return false;
  }
  if (expected.protocol === 'file:') {
    return (
      actual.protocol === 'file:' &&
      actual.pathname === expected.pathname &&
      actual.search === expected.search
    );
  }
  return actual.origin === expected.origin;
}
```

3. **受控服务端托管与打包态 `utilityProcess` 启动（`server-supervisor.ts`、`prepare-server-bundle.cjs`、`bootstrapParentPort.ts`）**：`ServerSupervisor.start()` 动态申请 `127.0.0.1` 空闲端口，生成 32 字节高熵引导令牌，删除继承环境变量中的 `ELECTRON_RUN_AS_NODE` 与 `T3CODE_DEV_AUTH_TOKEN`。开发态下以 `--bootstrap-fd 0` 启动 `@pioneer/server` 源码入口并通过标准输入管道单向写入引导 JSON；**打包态下（PR #191）**，构建脚本 `apps/desktop/scripts/prepare-server-bundle.cjs` 通过 Rolldown `1.2.7` 将 `@pioneer/server` 打包为单文件 ESM 资源 `resources/server/bin.mjs`（20.47 MiB），连同 `@pioneer/web` 静态产物 `client/`（25.28 MiB）及运行期原生外部依赖 `node_modules/`（含 `node-pty` 等，33.07 MiB；合计 78.82 MiB）经 Electron Forge `extraResource` 随包分发。打包运行期保持安全熔丝 `FuseV1Options.RunAsNode: false`（偏移字节 48）与 `EnableNodeCliInspectArguments: false` 不变，由 `utilityProcess.fork(serverEntry, ['serve', '--bootstrap-parent-port'])` 启动并在 `spawn` 后经 `child.postMessage(bootstrap)` 移交引导载荷（如代码清单 5-2 所示）。服务端就绪后轮询 `/.well-known/t3/environment` 并通过 `POST /oauth/token` 完成 RFC 8693 换票；退出阶段 `stop()` 在 Windows 下执行 `taskkill /pid <pid> /T /F` 并等待进程树退出，避免子进程残留导致的 SQLite 文件锁竞争。需诚实说明：在保持 `RunAsNode: false` 的前提下，部分可选辅助子进程（`__document-text`、`__shell-open`、工作树清理及设备垫片）若尝试依赖 `ELECTRON_RUN_AS_NODE=1`，将在打包态退化或输出告警，系统选择保留安全熔丝而不放宽该限制。

代码清单: 代码清单 5-2 `ServerSupervisor` 开发态与打包态双模式启动引导（摘自 `apps/desktop/src/main/server-supervisor.ts`）
```ts
if (options.isPackaged) {
  const serverArgs = [
    'serve',
    '--bootstrap-parent-port',
    ...(options.allowedOrigin !== undefined
      ? ['--dev-url', options.allowedOrigin]
      : []),
  ];
  const child = utilityProcess.fork(serverEntry, serverArgs, {
    cwd: serverBaseDir,
    env: childEnv,
    stdio: 'pipe',
  });
  this.child = child;
  child.once('spawn', () => {
    child.postMessage(bootstrap);
  });
} else {
  const args = [
    serverEntry,
    'serve',
    '--bootstrap-fd',
    '0',
    ...(options.allowedOrigin !== undefined
      ? ['--dev-url', options.allowedOrigin]
      : []),
  ];
  const child = spawn(nodeBin, args, {
    cwd: path.resolve(path.dirname(serverEntry), '../../..'),
    env: childEnv,
    stdio: ['pipe', 'pipe', 'pipe'],
    windowsHide: true,
  });
  child.stdin.end(`${JSON.stringify(bootstrap)}\n`);
  this.child = child;
}
```

## 5.3 独立控制平面 `@pioneer/server` 核心实现

`@pioneer/server` 源码位于 `apps/server/src/`，主要核心子系统实现如下：

1. **事件溯源持久化（`apps/server/src/persistence/`）**：`apps/server/src/config.ts` 的 `deriveServerPaths` 将权威数据库固定派生至 `stateDir/statev2.sqlite`。`OrchestrationEventStore.ts` 通过 `@t3tools/shared/nodeSqliteClient` 封装原生 `node:sqlite` 连接，支持追加带单调序列号的项目与编排事件、维护 `event-log-pruned-through` 元数据以及通过 Effect `PubSub` 与 `LiveStreamBudget` 向多客户端实时推送投影增量；配套 `OrchestrationCommandReceipts.ts`、`ProviderSessionRuntime.ts`、`initializeV2Database.ts` 与 `Migrations/` 管理幂等回执与模式演化。
2. **鉴权与远程配对（`apps/server/src/auth/`）**：由 `EnvironmentAuth.ts`、`EnvironmentAuthPolicy.ts`、`PairingGrantStore.ts`、`RpcAuthorization.ts`、`ServerSecretStore.ts`、`SessionStore.ts`、`dpop.ts` 与 `replayMarkers.ts` 组成，覆盖 RFC 8693 令牌交换、单次性 WebSocket 票据签发与重放防护、设备配对授权撤销及 RPC 方法级鉴权校验。
3. **本机伪终端（`apps/server/src/terminal/`）**：`NodePtyAdapter.ts` 通过 `createRequire(import.meta.url)` 动态加载原生 `node-pty` 并处理 Windows ConPTY 启动取消与 POSIX `spawn-helper` 执行权限；`Manager.ts` 与 `OutputProtocol.ts` 负责终端会话复用、输出帧编码与生命周期回收。
4. **多驱动与版本检查点（`apps/server/src/provider/`、`apps/server/src/vcs/`）**：`builtInDrivers.ts` 注册 `CodexDriver`、`ClaudeDriver`、`PiDriver`、`AcpRegistryDriver`；`VcsDriverRegistry.ts` 注册 `git`（`GitVcsDriver.ts`）与 `jj`（`GuardedJjVcsDriver.ts`），默认缓存并优先探测 Git，仅当 `requestedKind === "auto"`、无 `.git` 且存在 `.jj` 时回退探测 `GuardedJjVcsDriver`。`GuardedJjVcsDriver.ts` 的 Fail-Closed 回滚校验与拒绝自动初始化实现如代码清单 5-3 所示。

代码清单: 代码清单 5-3 `GuardedJjVcsDriver` 拒绝回滚未记录操作与自动初始化（摘自 `apps/server/src/vcs/GuardedJjVcsDriver.ts`）
```ts
restoreCheckpoint: Effect.fn("GuardedJjVcsDriver.checkpoints.restoreCheckpoint")(
  function* (input) {
    const target = recordedCheckpoints.get(
      checkpointKey(input.cwd, input.checkpointRef),
    );
    // Guardrail: never restore an unrecorded or arbitrary operation id.
    if (target === undefined || target.opId.length === 0) {
      return false;
    }
    yield* execute({
      operation: "GuardedJjVcsDriver.checkpoints.restoreCheckpoint",
      cwd: input.cwd,
      args: ["op", "restore", target.opId],
    });
    return true;
  },
),

// ...（中间省略 saveIndex / diffCheckpoints / listAuthoredPaths 等方法）

const initRepository: VcsDriver.VcsDriver["Service"]["initRepository"] = () =>
  Effect.fail(
    new VcsUnsupportedOperationError({
      operation: "GuardedJjVcsDriver.initRepository",
      kind: "jj",
      detail:
        "GuardedJjVcsDriver never auto-initializes or converts repositories to Jujutsu.",
    }),
  );
```

## 5.4 V22 桌面端与同源 Web SPA 实现

前端渲染层位于 `apps/desktop/src/renderer/`，核心状态与网络适配层包括 `pioneer-store.ts`（管理项目、线程投影、标签 MRU、Dock 布局与 `provider.switch`）、`client/pioneer-server-client.ts`（封装 HTTP 换票与鉴权 WS RPC 订阅）、`state/composer-commands.ts`（定义 `/改动`、`/预览`、`/文件`、`/日志`、`/上下文`、`/能力`、`/终端`、`/完全访问`、`/自动审查`、`/逐次询问`、`/分叉` 共 11 条斜杠命令）与 `state/command-palette.ts`。`components/` 目录下共包含 22 个源文件（21 个 `.tsx` 组件模块与 `library-model.ts`），其中 `SessionWorkbench.tsx` 编排主轴、检查器与 `Ctrl+J` 终端抽屉，`ProjectLibrary.tsx` 与 `ProjectPoster.tsx` 呈现书封首页，`Conversation.tsx` 与 `PermissionCard.tsx` 实现流式对话、模型菜单、四档权限菜单与就地权限卡（`Y`/`N`/`Esc` 快捷键响应，按钮为“允许本次”/“拒绝”），`DockSurface.tsx` 实现双列检查器调节与窄视口 Modal 降级，`AgentChanges.tsx` 渲染统一检查点 Diff，`RunDetailPanels.tsx` 提供上下文、运行日志、驱动能力与工作区文件预览，`TerminalDrawer.tsx` 实现真实本机 PTY 交互（默认高 240 px，拖拽范围 140–520 px），`SettingsView.tsx` 与 `V22Overlays.tsx` 承担设置、配对码生成、命令面板与收件箱；PR #188 移除了仅存在于渲染层的 `readOnlyProjectIds` 只读工作区开关与锁定样式，PR #190 将旧版静态四态权限卡设计预览从常规设置页移出（仅在测试专用哈希 `#design-preview=permission-card` 下挂载）。

同源 Web 客户端位于 `apps/web/`，构建脚本为 `node build.mjs`（基于 Webpack 5 + `ts-loader`，并非 Vite）。`apps/web/src/WebConnectShell.tsx` 直接导入并复用桌面端的 `<App />`、`authenticateWithBootstrapToken` 与 `V22Mark`，支持通过 `#token=` 或手动填入服务端地址与配对令牌建立连接，连接状态持久化于 `sessionStorage`；编译产物由 `@pioneer/server` 在同源 HTTP 服务下静态托管。设计 Token 则由 `tools/design-tokens.mjs` 调用 Style Dictionary 从 `design/tokens/pioneer.tokens.json` 生成 CSS 变量与强类型定义，并由 `pnpm design:check` 校验 72 项 Token、资源引用与映射一致性。

## 5.5 在线 ADR-0005 Auto-Review 接缝与 `@t3tools/provider-pi/pioneer` 库实现

本节严格区分“已接入在线运行时”与“仅库级契约验证”的两类产物：

1. **在线运行时接缝（`packages/provider-pi/src/server/mcpInjection.ts` + `mcpExtension.ts`）**：`PiDriver` 适配器在拉起外部 `pi` CLI `--mode rpc` 时调用 `buildPiRpcLaunch`（`mcpInjection.ts`），将当前会话 `runtimeMode` 原样写入环境变量 `"T3_PI_RUNTIME_MODE"`（TS 常量 `T3_PI_RUNTIME_MODE_ENV`，不把 `auto` 静默降级为 `approval-required`），同时剥离继承的 `T3_MCP_*` 凭据并注入当前会话 MCP 扩展路径。`mcpExtension.ts` 注册 `pi.on("tool_call", ...)` 钩子：先跨所有模式运行 Tier 1 确定性检查（`autoReviewFlagReason`），再按 `full-access`、内置只读工具、`auto-accept-edits` 放行，`auto` 模式则调用 `evaluateAutoReviewJudge` 向 `PIONEER_AUTO_REVIEW_JUDGE_URL` 发送带 3 s 超时的 HTTP POST 请求，任何异常均 Fail-Closed 转交 `ctx.ui.confirm`。核心钩子实现如代码清单 5-4 所示。

代码清单: 代码清单 5-4 在线 Pi `tool_call` 事件两级 Auto-Review 拦截逻辑（摘自 `packages/provider-pi/src/server/mcpExtension.ts`）
```ts
  pi.on("tool_call", async (event, ctx) => {
    const mode = runtimeMode();
    const { toolName, input } = event;
    if (toolName === "tool_search" && hasBuiltinToolSearch()) return;

    // ADR-0005 Tier 1 deterministic guard runs across every runtime mode before any auto-allow.
    let reviewNote = await autoReviewFlagReason(toolName, input, ctx.cwd);

    if (reviewNote === null) {
      if (mode === "full-access") return;
      if (READ_ONLY_TOOLS.has(toolName) && isBuiltinTool(toolName)) return;
      if (isReadOnlyMcpTool(toolName)) return;
      if (
        mode === "auto-accept-edits" &&
        FILE_CHANGE_TOOLS.has(toolName) &&
        isBuiltinTool(toolName) &&
        (await isWorkspaceEdit(toolName, input, ctx.cwd))
      )
        return;

      if (mode === "auto") {
        const verdict = await evaluateAutoReviewJudge(toolName, input, ctx.cwd, ctx.signal);
        if (verdict.allow) return;
        reviewNote = verdict.reason;
      }
    }

    const summary =
      reviewNote !== null
        ? `[Auto-Review] ${reviewNote}\n\n${toolInputSummary(event.input)}`
        : toolInputSummary(event.input);
    const approved = await ctx.ui.confirm(
      `Allow ${event.toolName}?`,
      summary,
      ctx.signal === undefined ? {} : { signal: ctx.signal },
    );
    if (!approved) {
      return { block: true, reason: `${event.toolName} was declined in Pioneer.` };
    }
  });
```

2. **库级微内核与 `m5a/v1` 导出模块（`packages/provider-pi/src/pioneer/`）**：导出 `PioneerPiMicrokernel`、`OnDemandContextAssembler`、`FixedPrefixContextAssembler`、`DefaultToolSkillRegistry`（`microkernel.ts`），`createAutoReviewHook` 与策略常量（`autoReview.ts`），以及 `buildM5aCaptureBundle`、`writeM5aCaptureBundle`（`m5aCaptureExporter.ts`）。**实现边界声明**：全仓库引用核对显示微内核类、拦截钩子工厂与 `m5a/v1` 导出器目前仅在 `tests/contract/pioneer-microkernel-and-autoreview.test.ts` 中被契约测试验证，尚未接入桌面或服务端的在线对话主循环（`autoReview.ts` 中的 `AUTO_REVIEW_POLICY_RULES` 常量例外，已被在线 `mcpExtensionSource.ts` 直接导入并内嵌至 Tier 1 规则）；同时 `tools/experiments/export-capture.mjs`（`pnpm experiment:export`）现为接收旧格式 NDJSON 文件的离线 CLI 脚本，原主进程实验导出 IPC 已随架构迁移移除。

## 5.6 实验导出管线与关键工程问题复盘

`tools/experiments/` 下包含 4 个顶层 `.mjs` 脚本（其中 3 个纳入冻结清单，另含后增 `export-capture.mjs`）与 `lib/` 下 7 个 `.mjs` 模块（其中 6 个纳入冻结清单，另含后增 `lib/export-capture.mjs`；另有类型声明 `record.d.mts`），共配合 4 份协议 JSON 覆盖 13 个受哈希冻结清单监控的协议与工具文件：`export-capture.mjs`（脱敏导出 `capture.json` / `journal.ndjson` / `events.ndjson`）、`build-dataset.mjs`（校验语料 SHA-256 清单、脱敏正则扫描与确定性评分，写出 `dataset.jsonl`、`answers.ndjson` 与 `build-report.json`）、`analyze.mjs`（校验冻结哈希与 `answers.ndjson` 复算一致性，产出三层分母统计）以及 `freeze.mjs`（生成与校验 `freeze-manifest.json`）。

重构与联调期间遇到的四类代表性工程问题及“现象—原因—处理—验证”复盘如表 5-2 所示。

表: 表5-2 Option 2 架构迁移期关键工程问题复盘
| 编号 | 现象 | 根因分析 | 处理措施 | 验证证据 |
| :--- | :--- | :--- | :--- | :--- |
| P1 | 切换 pnpm 隔离链接后 `electron-forge package` 打包失败且 Vitest 报双 React 实例 | Electron 打包工具与测试解析链假定扁平依赖布局，新工作树下部分模块解析路径不一致 | 在 `pnpm-workspace.yaml` 恢复 `nodeLinker: hoisted`，并在 `vitest.config.ts` 与 `tests/contract/hash-tree.test.ts` 显式解析 hoisted React 及使用 Windows junction 链接 | 提交 `3ed118d` 修复测试解析；`build:desktop` 与契约测试通过 |
| P2 | 桌面端重启 E2E 偶发 `server-owner.sqlite` 锁冲突，且令牌不宜经环境变量传递 | 旧启动方式依赖 `T3CODE_DEV_AUTH_TOKEN` 与非同步终止，Windows 子进程树退出滞后持锁 | 切换为 `--bootstrap-fd 0` `DesktopBackendBootstrap` 管道传票，并在 `ServerSupervisor.stop()` 显式等待 `taskkill /T /F` | 跨重启与静态 Web 托管 Real E2E 通过（见 `2026-12-29-replatform-decision-log.tsv`） |
| P3 | 在底部终端 `Ctrl+J` 打开后立即键入命令偶发 `TerminalNotRunningError` | 前端在服务端 PTY attach 状态尚未返回 `running` 前即直接下发写入 RPC | 在 `TerminalDrawer.tsx` 内引入启动期命令缓冲队列，待终端就绪后按序冲刷 | `pioneer-v22-server.e2e.spec.ts` 真实 ConPTY `echo` 校验通过 |
| P4 | 代码审阅发现 `mcpInjection.ts` 曾将 `auto` 模式降级且 `mcpExtension.ts` 缺少全档位 Tier 1 拦截 | 初次接入接缝时保守将未知模式映射到 `approval-required`，策略规则仅存在于库模块未内嵌到扩展源码 | 停止强转 `auto`，将规范化 Tier 1 敏感路径/越界/高危命令规则嵌入 `mcpExtension.ts` 并补齐 `auto-review-seam.smoke.ts` 实时裁判测试 | 提交 `6fad98f` 修复后契约测试增至 194/194（含实时 Auto-Review 接缝） |
| P5 | 打包态 Electron `.exe` 在无系统 `node.exe` 环境下无法启动源码态 `bin.ts`，且安全熔丝禁用 `RunAsNode` | `ServerSupervisor` 原仅依赖外部 `node` 执行 TypeScript 源码；若放宽 `FuseV1Options.RunAsNode` 会削弱打包安全性 | 新增 `prepare-server-bundle.cjs`（Rolldown `1.2.7` 单文件 ESM + `extraResource` 分发 78.82 MiB）与 `bootstrapParentPort.ts`，打包态改用 `utilityProcess.fork` 配合 `--bootstrap-parent-port` 启动并保持 `RunAsNode: false` | PR #191（`31e45e1`）合入；新增 `server-bootstrap-parent-port.test.ts` 与 `pnpm smoke:packaged`（剥离 `PATH` 为 `C:\Windows\System32;C:\Windows` 经 CDP 验证 `utilityProcess` + ConPTY + SQLite） |
