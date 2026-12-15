# Pioneer V22 · 屏幕地图

> 基线：`pioneer-v22-2026-12-15`（采纳 2026-12-08 定稿展览 Demo，丁香灰紫印章 `#B4A6BF`）。
> 本表只列**可到达的界面、检查器面板与覆盖层**；模拟执行与展台控制属于展览演示范围，不作为工程构建能力承诺。
> 视觉与行为详情见 [DESIGN-SYSTEM.md](DESIGN-SYSTEM.md) 与 [PRODUCT-SPEC.md](PRODUCT-SPEC.md)。

## 1. 对象与窗口层级

```text
Window（单窗口桌面工作台；支持独立多窗口，上限 8 窗）
├─ Sidebar（284px 工作区与线程侧栏，Ctrl+B 可收起）
│  ├─ 顶栏：收起侧栏 / Brand Mark + Pioneer / 后退(Alt+←) / 前进(Alt+→) / 新建线程(Ctrl+N) / 新建独立窗口(Ctrl+Shift+N)
│  ├─ 主导航：主页（Alt+0 + 待处理计数）
│  ├─ 搜索 + 混排/按工作区分组切换 + 快速新建
│  ├─ 进行中线程（三行富卡片 + 悬停暂缓/收尾/新窗口 + 右键菜单 + 双击/F2 重命名）
│  ├─ 已暂缓线程（沉底折叠 + 提醒时间 + 一键唤醒）
│  ├─ 已收尾线程（沉底折叠 + 降噪置灰 + 分页展开 + 移回进行中）
│  ├─ 一步撤回条（分拣后出现）
│  └─ 底栏：设置(Alt+,) / 命令面板(Ctrl+K) / 收件箱(丁香灰紫徽标) / 新窗口 / [展览专属] 展台工作区控制
├─ Home（工作区首页）
│  ├─ 抬头：丁香灰紫眉标点 + Serif 30px 问候 + 统一搜索
│  ├─ 此刻待处理（有待决/待验收线程时显示）
│  ├─ 居中快速发起任务（工作区选择 + 输入框 + Enter + 发送钮 + 快捷入口）
│  └─ 工作区书封海报墙（3:4 书封 + 线稿版画 + 丁香灰紫印章 + 置顶/只读/新窗口）
├─ Thread（线程工作台）
│  ├─ 44px 顶栏：工作区面包屑 / 标题 / 分叉来源胶囊 / 分支与执行环境 / 状态 / 暂缓·收尾 / Diff 计数 / 终端 / 检查器 / 新窗口
│  ├─ 主对话列（760px）：6 类 Block + 空线程 Hazel 静默插画 + 贴底回底胶囊
│  ├─ 底部悬浮 Composer（运行排队条 / 上下文芯片 / /命令 / @引用 / 模型·权限·环境 / 环形上下文计 / 停止·发送）
│  ├─ TerminalDrawer（220px 暗色受限终端抽屉，160–360px，Ctrl+J）
│  └─ Inspector（440px 右侧检查器，340–680px，可最大化，窄窗 <460px 自动切 Sheet，Ctrl+I）
│     ├─ diff（改动 Diff）
│     ├─ preview（产物预览）
│     ├─ deliver（验收交付）
│     ├─ context（上下文）
│     ├─ logs（运行日志）
│     └─ capabilities（能力与授权）
└─ Overlays（显式覆盖层）
   ├─ CommandPalette（Ctrl+K）
   ├─ InboxPopover（底栏收件箱）
   ├─ SettingsModal（Alt+,）
   └─ Toasts（右下角堆叠通知）
```

## 2. 核心屏幕与权威视觉截图（1440×900 真实 Electron 渲染）

所有截图于 2026-12-15 采集自 2026-12-08 定稿展览桌面构建 `PioneerExhibition.exe`（丁香灰紫印章 `#B4A6BF`）：

| ID | 界面 / 面板 | 到达路径 | 核心视觉与对象 | 权威参考截图 |
| --- | --- | --- | --- | --- |
| V22-H01 | 工作区首页 | 启动默认、侧栏「主页」、`Alt+0` | 眉标印章点、Serif 问候、此刻待处理、居中快速发起、4 张书封海报墙（丁香灰紫印章） | [01-home.png](screenshots/01-home.png) |
| V22-T01 / V22-P01 | 线程流与就地权限卡 | 点击海报/侧栏线程/快速发起；运行触发写入授权 | 44px 顶栏、760px 对话列、暖色用户气泡、运行步骤条、就地授权四行卡（`Y/S/N/Esc`）、悬浮输入器 | [02-thread-permission.png](screenshots/02-thread-permission.png) |
| V22-I01 | 检查器 · 改动 Diff | 顶栏 Diff 计数、`Ctrl+I`、`/改动`、点击文件芯片 | 粘性统计栏、隐藏测试、行内/并排切换、可折叠文件卡片、薄荷/玫瑰增删高亮 | [03-inspector-diff.png](screenshots/03-inspector-diff.png) |
| V22-I02 | 检查器 · 预览 | 检查器 `+` 列表、`/预览`、`/产物` | Serif 预览标题、指标对比表、双柱状对比图与口径脚注（或代码摘要统计卡） | [04-inspector-preview.png](screenshots/04-inspector-preview.png) |
| V22-I03 | 检查器 · 验收交付 | 检查器 `+` 列表、`/验收` | 已应用→验收→交付三段进度条、自动验收列表、人工复核勾选、门禁解锁「生成交付 vN」 | [05-inspector-deliver.png](screenshots/05-inspector-deliver.png) |
| V22-I04 | 检查器 · 上下文 | 点击输入器环形占用计、检查器 `+`、`/上下文` | 顶部占用进度条、已加入/建议加入/已移出三组文件与一键切换 | [06-inspector-context.png](screenshots/06-inspector-context.png) |
| V22-I05 | 检查器 · 运行日志 | 检查器 `+` 列表、`/日志` | 等宽三列结构化日志（时间戳 / 级别 / 工具调用与结果）；结构见 `Inspector.tsx` | 同检查器统一容器框架 |
| V22-I06 | 检查器 · 能力与授权 | 检查器 `+` 列表、`/能力` | 5 项系统能力边界（带状态胶囊）+ 已签发授权列表与撤销按钮 | [07-inspector-caps.png](screenshots/07-inspector-caps.png) |
| V22-T02 | 受限终端抽屉 | 线程顶栏「终端」、`Ctrl+J`、`/终端` | `#151A23` 暗底抽屉、白名单快速命令药丸、指令输出、危险命令「已拦截」徽标、只读工作区拦截提示 | [08-terminal-drawer.png](screenshots/08-terminal-drawer.png) |
| V22-O01 | 命令面板 | `Ctrl+K`、底栏命令图标 | 居中浮层、多分组命令/线程实时过滤、`↑↓/Enter/⇧Enter` 导航提示 | [09-command-palette.png](screenshots/09-command-palette.png) |
| V22-O02 | 收件箱浮层 | 底栏铃铛图标 | 左下锚定浮层、等你处理项（悬停「1 小时后提醒」）、已暂缓项一键唤醒 | [10-inbox-popover.png](screenshots/10-inbox-popover.png) |
| V22-S01 | 设置弹窗 | `Alt+,`、底栏齿轮、命令面板 | 分段偏好控制（输出节奏/动效偏好/发送快捷键）、两列快捷键速览、二次确认重置 | [11-settings-modal.png](screenshots/11-settings-modal.png) |
| V22-W01 | 独立多窗口 | `Ctrl+Shift+N`、`Shift+点击` 海报/线程、命令面板 `⇧Enter` | 复用同一工作台外壳，`#home` 或 `#session=<id>` 直达，上限 8 窗 | 见 `tests/e2e/exhibition-demo.e2e.spec.ts` |

## 3. 局部未合入概念参考（非主外壳基线）

| ID | 概念 | 说明 | 附图 |
| --- | --- | --- | --- |
| V22-R01 | 评审编排 / 子代理调度 | Figma Make 时期独立单组件概念草图（顶栏 tabs、演示横幅、子代理状态卡），未并入 V22 主外壳，仅作未来多子代理协作交互参考 | [v22-review-orchestration.png](reference/v22-review-orchestration.png) |

## 4. 状态与边界提醒

- **布局不变量**：结果到达或待授权事件只更新状态点、待处理条与收件箱数字，绝不自动展开检查器或切换面板标签。
- **三段交付门禁**：改动应用、自动/人工验收、版本交付分别表达；预览不等于验收，应用不等于交付。
- **历史展板截图说明**：`docs/exhibition/boards/pioneer-2027-board/public/screens/` 为 2026-12-05 送审展板时截取的旧版画面（早于 12-08 丁香灰紫印章定稿），仅作展板历史归档，**不再作为 V22 视觉参考**。
