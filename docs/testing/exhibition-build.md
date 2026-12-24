# 展览构建：隔离、离线运行与数据重置

- 状态：Implemented（Issue [#103](https://github.com/OasisViridis/Pioneer/issues/103)）
- 决策依据：[v5 决策基线 D-06 / D-09](../adr/2026-12-02-v5-decision-baseline.md)
- 适用构建：`apps/desktop/forge.exhibition.config.ts`

本文记录 2026-12-09 展览构建的隔离方案、启动方式与验证证据。它不把展览预览写成产品能力，也不改变默认产品构建、Real E2E 或 Packaged Acceptance 的行为。

## 1. 选定方案与理由

**方案**：同一个 Electron 应用，独立的 Forge 配置、独立的 webpack 主进程入口与编译时常量 `PIONEER_EXHIBITION_BUILD`。

- 产品入口：`apps/desktop/src/main/index.ts`，`PIONEER_EXHIBITION_BUILD=false`。
- 展览入口：`apps/desktop/src/main/exhibition-index.ts`，先加载 `exhibition/activate` 注入启动配置，再加载共享的 `index`，`PIONEER_EXHIBITION_BUILD=true`。
- `index.ts` 在启动时强制校验「编译常量」与「注入配置」一致：产品构建没有注入配置，展览构建必须有；不一致直接拒绝启动。
- 展览种子、演示脚本、窗口标题与演示适配器只存在于展览入口的依赖图中。产品构建不导入它们，因而不存在可被环境变量打开的运行时产品后门。
- 打包展览构建不复用 `PIONEER_E2E` 或 `PIONEER_ACCEPTANCE` 开关；开发启动仍共享非打包的透明 E2E 窗口行为，打包展览不受影响。

**理由**：

1. 比「同一个 bundle 里按运行时变量分支」更容易证明隔离：产品包根本不包含展览模块。
2. 比单独复制一份应用更轻：渲染器、安全边界、运行契约与持久化仍共用一套实现。
3. 不污染默认产品行为：产品构建的窗口尺寸、数据目录、适配器选择与验收/测试 seam 均未改变。

## 2. 构建、启动与验证命令

```powershell
# 开发启动展览构建（会编译展览入口并打开 1920×1080 窗口）
pnpm exhibition:start

# 打包便携目录（Windows x64 示例）
pnpm exhibition:package
# 产物：apps/desktop/out-exhibition/Pioneer Exhibition-win32-x64/PioneerExhibition.exe

# 构建时与打包后的隔离扫描
pnpm exhibition:verify
```

`pnpm exhibition:verify` 会：

1. 用产品与展览两个 webpack 主进程配置分别构建到 `tmp/exhibition-isolation/`；
2. 扫描两个 bundle 中的展览 marker、种子名称与种子会话标题；
3. 若 `apps/desktop/out` 或 `apps/desktop/out-exhibition` 已打包，再扫描两个 `app.asar`；打包扫描是补充证据，未绑定 commit/哈希，fresh bundle 扫描才是主证明；
4. 把结果写到 `tmp/exhibition-isolation/report.json`，产品命中或展览缺失都会以非零退出。

本机结果（2026-12-02，Windows x64）：

- `pnpm exhibition:package` 成功，生成 `PioneerExhibition.exe` 与 `app.asar`。
- `pnpm exhibition:verify`：产品 bundle 与产品 `app.asar` 展览 marker 为 0；展览 bundle 与展览 `app.asar` 全部 marker 存在；`"passed": true`。
- 启动打包后的 `PioneerExhibition.exe` 后，`%APPDATA%\Pioneer Exhibition` 被创建，`seed-workspace` 三个工作区、`pioneer-settings.json` 与 v8 `pioneer-session-state.json` 均生成；应用保持运行，手动结束进程后数据目录由重置脚本清理。

> **2026-12-24 注（不改写上方历史记录）**：上文第 2 节是 2026-12-02 的历史验证记录，当时会话状态文件为 v8。当前工程与展览共用的会话状态已升级为 **v9**（`SESSION_STATE_VERSION = 9`，PR #147），并新增 triage 三态与单窗口导航历史。

## 3. 数据目录与每次启动重置

- 用户数据目录：`%APPDATA%\Pioneer Exhibition`（macOS 为 `~/Library/Application Support/Pioneer Exhibition`，Linux 为 `$XDG_CONFIG_HOME/Pioneer Exhibition` 或 `~/.config/Pioneer Exhibition`）。
- 种子工作区：`<userData>\seed-workspace`。
- 种子库：Pioneer 自身工作区 `Pioneer-Exhibition` + 两个虚构工作区 `Orbital-Atlas`、`Lantern-Notes`。
- 每次展览启动，在取得单实例锁之后、Electron ready 之前删除旧的应用状态与种子目录，再写入确定性的设置、种子项目与 3 个种子会话。因此每次启动都回到干净种子状态。
- 种子在运行时生成，仓库内只保存生成逻辑；仓库种子定义不包含开发机的用户目录、项目路径或 `file://` 链接。种子里的绝对路径只会指向本次展览的 userData。

重置与备份：

```powershell
# 关闭展览应用后，把当前数据目录重命名为带时间戳的备份，下次启动重新播种
pnpm exhibition:reset

# 不需要保留备份时直接删除
node tools/exhibition/reset-data.mjs --purge
```

崩溃或损坏恢复：

1. 结束仍在运行的展览进程；
2. 需要现场证据时先运行 `pnpm exhibition:reset` 保留备份，再启动；
3. 直接重启也可以，因为每次启动都会重建干净种子；
4. 若 userData 被外部占用或无法写入，应用会显示「Pioneer 展览数据初始化失败」并退出，不会带着半套数据启动。

## 4. 受控运行与离线边界

- 运行路径复用现有 harness 与 `createControlledAdapterFactory`，由展览入口注入内存中的演示脚本；渲染器请求、环境变量或产品启动都不能选择它。
- 展览窗口标题固定为「Pioneer · 离线受控演示」，页面标题更新不会覆盖；受控适配器回复以「【离线受控演示】」开头，并明确说明没有联网、没有调用真实模型。
- 展览构建不依赖 API key、登录或网络；Pi 适配器不会被选择。
- 默认窗口 1920×1080；便携目录启动，不需要管理员权限，也不需要安装器。

## 5. 隔离证明与已知缺口

证明：

- `tests/contract/exhibition-build.test.ts` 检查产品入口不引用展览模块、展览入口顺序、构建常量与「不使用 E2E/验收开关」。
- `tests/contract/run-host-adapter-selection.test.ts` 检查注入式适配器覆盖与产品默认 Pi 选择互不混淆。
- `pnpm exhibition:verify` 对构建输出与已打包 `app.asar` 做实际 marker 扫描。

已知缺口：

- 展览 V22 预览 UI 与展览素材已由后续工作项接入（T3 Code / Make V22 演示外壳）；本切片只负责构建隔离与入口，UI 效果不在本切片的证据范围内。
- 产品包仍包含既有的 Packaged Acceptance 受控适配器 seam（本任务未改动）；它不包含展览种子、展览脚本、展览入口或展览预览 marker。
- 打包验证目前只覆盖 Windows x64 便携目录，不包含安装器、签名或 macOS/Linux 实机验证。
- `exhibition:reset` 处理整个展览 userData；如果只需要清应用状态而不清 Chromium 缓存，直接重启即可由启动重置完成。
