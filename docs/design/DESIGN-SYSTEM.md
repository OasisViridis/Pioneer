# Pioneer · Design System v4.0（v5 历史基线）

> **状态：v5 时期视觉与组件规范（2026-11-29 – 2026-12-06），已被 V22 取代**
> 当前设计规范：[Pioneer V22 视觉与组件规范](pioneer-v22/DESIGN-SYSTEM.md) · [V22 基线总览](pioneer-v22/README.md) · [V22 SCREEN-MAP](pioneer-v22/SCREEN-MAP.md) · [V22 design-tokens.json](pioneer-v22/design-tokens.json)
> 来源：[Pioneer v5 历史基线](pioneer-v5/README.md)（Figma Make 源 ZIP SHA-256 `57408ba4bf51fafff3f7d2eb8bd764035d2502bdb1cf2e32b2f08839e3d63d9e`）
> 功能行为（v5 时期）：[PIONEER-V5-PRODUCT-SPEC.md](PIONEER-V5-PRODUCT-SPEC.md)
> 旧 v3.2 原文：[历史快照](DESIGN-SYSTEM-v3.2.md)
>
> **本文只作历史视觉参考，禁止再作为当前设计入口或交付依据。** 新界面、新组件与新截图一律以 V22 为准。

## 1. 权威与边界

1. **本文件是 v5 时期的前端视觉与组件规范，已被 V22 取代。** 当前目标外观以 [V22 基线](pioneer-v22/README.md) 与 [V22 design-tokens.json](pioneer-v22/design-tokens.json) 为准；本文只作历史参考。
2. **设计参考不等于生产 token。** 生产唯一输入仍是 [`design/tokens/pioneer.tokens.json`](../../design/tokens/pioneer.tokens.json)，运行时 [`tokens.css`](../../apps/desktop/src/renderer/styles/tokens.css) 由 `pnpm tokens:build` 生成。v5 的基础色板、离线字体栈与圆角尺度已按 D-07 / #100 迁入生产链路（见 §12）；12 主题资产策略与 6 个 SVG 哈希仍是未完成项。
3. **本文记录 v5 时期的视觉决定**；V22 延续 Hazel 的身份（暖纸面、银灰、藏蓝、薄荷、果冻标记）与装饰克制原则，并加入侧栏、检查器与终端层。v3.2 的布局、组件尺寸与“应用开发暂停”时态只作历史。
4. **不伪造真实能力。** 设计稿中的模拟执行器、模拟 Git、模拟终端、模拟验收/交付、模拟桌面与托盘不得写成已实现；实现必须使用真实数据或明确空态/禁用态。

## 2. 设计原则

- **任务是主角。** 对话、输入、结果入口是第一层；面板是展开的上下文。
- **安静。** 暖白纸面、细边界、少阴影；默认不打扰，结果不抢焦点。
- **身份靠 Hazel，秩序靠排版。** 20px 果冻标记常驻；角色插画只在允许的空态；银灰/藏蓝建立结构，薄荷只做少量成功识别。
- **状态说人话。** 现在发生什么、影响什么、下一步做什么；状态有文字，不只靠颜色。
- **装饰不表达状态。** 插画与桌宠不表示权限、运行、成功、失败或验收。
- **可恢复。** 保存、备份、失败提示、重置确认与关闭屏障必须可见。

> **原型默认的例外**：v5 原型 `newSession` 的 `permMode` 默认为 `auto`，用于让种子任务直接推进；这是模拟加速，不是生产安全默认。真实实现必须从无默认授权 / 写入前询问开始。

## 3. 色彩

v5 的 `@theme` 色板（设计参考值）：

| Token | 值 | 用途 |
| --- | --- | --- |
| canvas | `#F6F5F1` | 应用底色、面板头 |
| paper | `#FDFCFA` | 卡片、输入框、面板 |
| muted | `#EEEDEA` | 选中态、次级底色 |
| ink | `#2C3547` | 主文字 |
| ink-2 | `#64696F` | 次级文字 |
| navy | `#333C50` | 主按钮、运行态、当前标签 |
| navy-deep | `#252C3B` | 主按钮 hover、toast 背景 |
| silver | `#D9D7D2` | 边框、分割 |
| silver-2 | `#E7E5E0` | 浅边框 |
| control | `#858D92` | 图标/占位/控制边界 |
| mint | `#DCE9DF` | 成功浅底 |
| mint-2 | `#C6DCCB` | 成功 hover/选中 |
| mint-ink | `#2F5E45` | 成功文字 |
| gold | `#C6AF94` | 警告/授权点缀 |
| gold-soft | `#F1E9DE` | 警告浅底 |
| berry | `#944B59` | 危险/失败（v5 当前用法） |
| rose | `#EBDADA` | 危险浅底 |
| desk | `#C9CBC8` | 演示桌面背景 |

补充语义：

- 危险字 `#934342`、危险操作 `#B25352`、提示底 `#EDE4D6` 是设计系统既有语义；v5 原型用 `berry/rose` 表达错误。**生产迁移时必须决定 berry 是否取代既有 danger 语义**；在此之前不要直接替换生产 token。
- 焦点环：`0 0 0 2px #FDFCFA, 0 0 0 4px #333C50`（paper + navy 双层），覆盖按钮、标签、输入、菜单。
- 对比度（设计值）：ink/paper 12.0:1；ink-2/paper 5.4:1；paper/navy 10.76:1；mint-ink/mint 5.97:1；berry/rose 4.57:1；gold-ink/gold-soft 4.94:1；control/paper 3.29:1（只用于图标/边界，不作小字正文）；silver/canvas 1.32:1（只作装饰分隔）。

## 4. 字体与排版

| 角色 | v5 字体栈 | 说明 |
| --- | --- | --- |
| UI Sans | `Pioneer Sans`, `Noto Sans SC:Regular`, `Microsoft YaHei UI`, `system-ui`, sans-serif | 中文界面、正文、按钮、标签 |
| Display Serif | `Pioneer Serif`, `Noto Serif SC:Medium`, `SimSun`, serif | 欢迎/工作区/设置大标题；不用于按钮、权限、日志、长对话 |
| Mono | `Pioneer Mono`, `JetBrains Mono:Regular`, `Consolas`, monospace | 代码、命令、日志、路径 |

- v5 原型从 Figma 远程加载字体；**生产 Electron 必须离线打包**，不能依赖运行时下载。生产已按 D-07 将 `Noto Sans SC` / `Noto Serif SC` 放在栈首，等宽使用 Consolas/system mono 回退；未引入 JetBrains Mono，也不添加远程字体。
- 主要层级：10–10.5 徽标/键帽；11–12.5 元信息；12–13.5 面板/控件；13–14.5 正文；14.5–15 对话/composer；15–16 对话框标题；17 项目详情标题；24–28 空态标题（serif）。
- 阅读：agent 文本 15/26；composer 14.5/22；代码 11.5–12.5 mono；对话阅读列上限 720px，消息最大 62ch。
- 长路径换行，不挤走操作；不用 12px 辅助信息独自承载审批范围、风险或错误原因。

## 5. 几何、密度与控件

| 项 | v5 参考值 | 备注 |
| --- | --- | --- |
| 圆角 | Kbd 4；按钮 sm 6；按钮/卡片 8；面板组 9；卡片/窗口 12；海报/Modal/Composer 16；状态胶囊 full | 6/9 是 off-scale；生产迁移需决定是否收敛到 8/12/16 |
| 控件高 | Status 24；按钮 sm 28；Tab 32/36；按钮 md 36；Composer 48 | sm 28 低于 32px 命中区建议；实现需补命中区或说明 |
| 间距 | 0/4/8/12/16/24/32/48/64 | 组件中另有 2/6/14/20/28 的 off-scale 用法 |
| 阅读宽 | 对话 720px；正文 62ch | 长文本不铺满窗口 |
| 窗口样本 | wide 1320×820；narrow 720×800；short 1120×540；设计画布 1280×720 / 1440×720 | 设计样例，不是实现断点 |
| 响应式 | narrow < 900；short < 620；workbench compact < 860；sheet full < 520；行侧最小 200px；列侧最小 110px | 见产品规格 §16 |

## 6. 图标与基础组件

### 6.1 Icon

- 16×16 SVG，`stroke=currentColor`，`strokeWidth=1.4`，圆角端点，`aria-hidden`。
- 43 个 key：`plus/x/search/send/stop/grid/chat/panel/file/diff/box/bolt/layers/check/shield/wifi/alert/undo/keyboard/eye/eyeoff/chevron/down/pin/book/info/refresh/clock/sparkle/dots/edit/folder/trash/gear/lock/flask/bell/branch/copy/at/slash/clip/terminal`。
- 图标必须有可读文本或 aria-label；不得只用图标表达权限、失败或完成。

### 6.2 基础组件

| 组件 | 规范 |
| --- | --- |
| Button | `primary` navy/paper；`quiet` 透明；`outline` 银边；`danger` berry 边/字；`mint` 薄荷；`sm` h-7/12px/rounded-md；`md` h-9/14px/rounded-lg；disabled opacity-40 + pointer-events-none；焦点环 |
| Status | 6 tone：neutral/run/ok/warn/bad/local；h-6、px-2、12px、rounded-full；圆点 + 文字；pulse 只表示进行中 |
| Seg | 分段选择；value 可为 undefined；选项可标 bad；h-7 |
| Modal | 440px 默认；标题 + 关闭；Escape/遮罩关闭；最大高度内滚动 |
| Kbd | 10.5px mono、银边、paper 底 |
| ProtoTag | “原型 · 模拟”虚线标签；所有模拟数据/界面必须可识别 |
| QuietSlot | 装饰槽；12 主题；companion 64/88、motif 48；按 seed 稳定；aria-hidden、不可点击 |
| Mark | 20px 果冻标记；空 alt |
| Toast | navy 底、paper 字；最多 3 条；6s；撤销/前往 |
| Modal/Drawer | 覆盖层不改变会话/布局；关闭返回触发点 |

### 6.3 业务组件

- **TitleBar**：窗口灯、工作区标签、会话标签、溢出、收件箱、命令、桌宠、设置、设计说明。
- **SessionTab**：工作区首字母/tint、标题、状态点、运行进度、关闭；双击重命名、拖动排序、中键关闭、悬停预览。
- **PanelTab/GroupView**：面板标签组；active 指示线；关闭；拖动；右键/Shift+F10 菜单；方向键循环。
- **Workbench/Splitter**：递归分栏；ratio 0.18–0.82；分割条 role=separator；键盘/双击等分。
- **Composer**：计划条、附件、上下文 chips、slash/@ 菜单、权限/环境/模型、发送/停止。
- **RunCard**：步骤时间线、失败日志、停止/断连/核对/继续；不伪造完成。
- **PermissionCard**：对象/步骤/范围；允许一次/本会话/始终/拒绝；Y/S/A/N；允许一次不写 allowed。
- **ChangesPane**：只读 Diff；版本、文件 tab、hunk；无接受/应用按钮。
- **DeliverPane**：阶段条、验收项、证据、人工确认、交付、产物；应用≠验收≠交付。
- **ContextPane/CapsPane/LogPane/PreviewPane/TerminalPane**：见产品规格 §11。
- **Library/Poster/AddWorkspaceModal**：见产品规格 §5。

## 7. 窗口、布局与响应式

- 窗口外层是内容容器；演示模式才模拟 Windows 桌面、阴影与任务栏。产品视图默认无测试浮层。
- 标题栏 h-11；状态栏 h-7；任务栏仅演示 h-11；面板组 m-[3px]、rounded-[9px]、1px 内阴影；窗口 rounded-[12px]。
- 窄窗不是“压缩成两列”：工作台进入 Compact sheet；对话保持完整；sheet 覆盖而非重排布局树。
- 关闭最后一个面板被禁止；关闭标签不删除会话；关闭窗口/退出是不同动作。
- Windows 真实窗口：v5 设计为 macOS 式三点外观；当前 Electron 使用原生标题栏，`WindowChrome` 未接线。真实行为（最大化/全屏/托盘/多屏/DPI）由 #27 验收，不能从设计稿推断。

## 8. 装饰与素材

### 8.1 预算

| 场景 | 允许 | 不允许 |
| --- | --- | --- |
| 全局导航 | 20px 单色果冻标记 + 可读功能名 | 角色头像替代功能名 |
| 进入/新会话空态 | 最多 1 张；88/64px 插画或 48px 配饰 | 叠图、立绘侧栏、水印、花纹输入框 |
| 活跃会话/权限/错误/验收/交付 | 0 张角色插画；清楚文字 | 表情包表示批准、运行或完成 |
| 窄面板（≤380px） | 隐藏装饰，文字优先 | 为图片挤窄标题 |
| 关于/素材索引 | 48px 配饰之一 | 同时堆进任务区域 |

一屏最多一张；文字安全距至少 24px；装饰不可点击、不进焦点、空 alt + aria-hidden；主题按不可变会话/页面 ID 稳定，不随状态/草稿/重启切换。

### 8.2 v5 的 12 主题

`greendou-organizing`（整理）、`greendou-listening`（陪伴）、`greendou-reading`（阅读）、`jelly-companion`（原版）、`paper-butterfly`（纸蝶）、`cherry-bookmark`（樱桃书签）、`jelly-ribbon-charm`（果冻挂饰）、`uniform-ribbon`（制服蝴蝶结）、`ribbon-outline`（蝴蝶结线稿）、`cherry-pair`（樱桃小枝）、`silver-paper-fold`（银灰折页）、`jelly-outline`（果冻线描）。

- v5 把 12 项放在同一池，按字符串哈希选主题；`first-use` 实际命中 `charm`，`welcome-organizing` 命中 `jelly`，**不是** `organizing`。这与 v5 命名暗示的 onboarding 不一致。
- 当前生产资产策略（[`design/sync/asset-policy.json`](../../design/sync/asset-policy.json)）是 11 个会话主题 + `organizing` dormant；与 v5 的 12 平铺池冲突。迁移需显式决策并更新 schema/测试。
- 6 个 SVG 与 Hazel v3.2 的哈希不同：`cherry-pair`、`compass-seal`、`jelly-mark`、`jelly-outline`、`ribbon-outline`、`silver-paper-fold`。不要直接覆盖生产资产；先审阅、登记哈希。
- `jelly-mark.svg` 与 `compass-seal.svg` 在 v5 中用于 Mark/关于页；生产策略目前把它们列为设计专用。若要运行时使用，需更新策略与测试。
- 桌宠参考图 `hazel-jelly.png` 的来源/分发状态沿用 [Hazel 来源记录](hazel-v3/provenance.json)；不得因 v5 可见就推导新的分发许可。

## 9. 动效

| 类 | 时长/曲线 | 用途 |
| --- | --- | --- |
| pulse | 1.6s ease-in-out infinite | 运行点、状态胶囊、流式光标 |
| rise | 0.28s cubic-bezier(.2,.7,.2,1) | Toast、菜单、覆盖层、授权卡、命令面板 |
| squish | 0.5s ease | 桌宠回弹 |
| bob | 3.2s ease-in-out infinite | 桌宠待机 |
| reveal | 1s ease | 用户请求显示面板时闪烁一次 |
| sheet | 0.18s ease-out | 窄窗 sheet |
| shimmer | 1.4s ease-out 1 | 新生成标题微光 |

- `prefers-reduced-motion` 与设置“减少”都禁用装饰动画；不自动庆祝；不用动画暗示成功。
- 窗口尺寸过渡 300ms；标签进度 700ms；不做无限背景动画。

## 10. 无障碍

- 目标 WCAG 2.2 AA，但不是符合性声明。
- Tabs、Dialog、Splitter 按 WAI-ARIA 模式；焦点可见；关闭后焦点回到触发点；无键盘陷阱。
- 正文字色 ≥4.5:1；大字 ≥3:1；关键非文本边界/焦点 ≥3:1；状态不只靠颜色。
- `role=alert` 用于错误；`aria-live=polite` 用于 toast/计划/工具流；不逐 token 播报。
- 命中区：默认 ≥32×32；sm 28px 控件需补命中区或说明。
- Windows 200% DPI、高对比、读屏、输入法、多屏与原生选择器需人工验收。

## 11. 文案

- 中文界面；技术标识（Session/Run/Grant/Diff/Provider）保留英文并遵循 [GLOSSARY](../../GLOSSARY.md)。
- 状态结构：状态 → 影响 → 下一步。例：“连接中断。第 3 步结果未知——可能已完成，也可能没有。重新连接后先核对。”
- 按钮用动词 + 对象：“允许一次”“本会话允许”“重新连接并核对”“交付 v2”。
- 不卖萌、不夸张、不写“出错了”；不把模拟写成真实，不把预览写成验收。

## 12. 与生产 token 的差异（迁移清单）

| 项 | v5 设计 | 当前生产 | 迁移状态 |
| --- | --- | --- | --- |
| canvas | `#F6F5F1` | `#F6F5F1` | 已迁移；替换原 `#F1F2EE` |
| surface/paper | `#FDFCFA` | `#FDFCFA` | 已迁移；替换原 `#F9FAF7` |
| line/silver | `#D9D7D2` | `#D9D7D2` | 已迁移；替换原 `#D3D3D3` |
| mint | `#DCE9DF` | `#DCE9DF` | 已迁移；替换原 `#D7E3DA` |
| mint-ink | `#2F5E45` | `#2F5E45`（`success-ink`） | 已迁移；替换原 `#35644B` |
| focus | navy `#333C50` | navy `#333C50` | 已迁移；原 Apple blue `#0071E3` 已替换，`--pioneer-focus` 指向 `--hazel-navy` |
| navy-deep | `#252C3B` | `--hazel-navy-deep` | 已迁移为 primitive |
| silver-2/mint-2/gold-soft/desk | v5 值 | 同名 primitives | 已迁移为 primitive |
| 字体 | Noto 优先 + JetBrains Mono | Noto Sans/Serif 离线优先 + Consolas mono | 部分迁移：Inter 已移除；JetBrains Mono 按 D-07 不引入 |
| 圆角 | 4/6/8/9/12/16 | `--pioneer-radius` 保持 0.75rem；新增 4/6/8/9/12/16 尺度 | 部分迁移：token 尺度已加入，组件尚未采用新尺度 |

补充：v5 的 `berry #944B59`、`rose #EBDADA`、`danger #B25352`、`control #858D92`、`gold-soft #F1E9DE`、`navy-deep #252C3B`、`silver-2 #E7E5E0`、`mint-2 #C6DCCB` 与 `desk #C9CBC8` 已进入生产 primitive 集；`danger` 语义仍保留既有 `danger-ink`，未用 `berry` 直接替换。

对比度断言（`tests/design-sync/tokens.test.mjs`）：ink/paper 11.996:1、ink2/paper 5.401:1、paper/navy 10.763:1、mintInk/mint 5.970:1、berry/rose 4.567:1、control/paper 3.292:1（control 只用于图标/边界）。

**资产后续（不属于本次 token 迁移）**：生产仍是 11 个会话主题 + `organizing` dormant，未改成 v5 的 12 平铺池；`cherry-pair`、`compass-seal`、`jelly-mark`、`jelly-outline`、`ribbon-outline`、`silver-paper-fold` 与 Hazel v3.2 的 SVG 哈希差异只登记，不覆盖生产资产。

**规则：**

- `design/tokens/pioneer.tokens.json` 仍是唯一生产输入；不得手改 `tokens.css`。
- token 输入、生成 CSS、对比度断言与消费者检查必须同批更新；视觉基线由集成负责人用同一候选更新，未更新前视觉回归可能失败。
- 本文件的 v5 色值是设计参考；只有 `tokens.css` 与本表“已迁移”状态才是生产事实。

## 13. 交付与证据

| 层级 | 交付 | 边界 |
| --- | --- | --- |
| 设计基线 | v5 历史 ZIP、manifest、屏幕地图、功能规格、组件/ token 参考 | 不是运行证据 |
| 生产 token | `design/tokens/pioneer.tokens.json` + 生成 `tokens.css` | 已迁移 v5 时期基础色板、字体栈与圆角尺度；资产策略仍为 11 + dormant，6 个 SVG 哈希待登记 |
| 组件映射 | `design/sync/component-mappings.json`（F9 三组件 + PermissionCard） | 不代表 v5 或 V22 组件已映射 |
| 视觉回归 | 真实 Electron 1440/900/640 基线 | 不代表 V22 全屏状态已覆盖 |
| 真实门禁 | `pnpm check` / `pnpm test:visual` / `pnpm acceptance:packaged` | 各层证据不可混用 |

## 14. 历史与维护

- v3.2 原文：[DESIGN-SYSTEM-v3.2.md](DESIGN-SYSTEM-v3.2.md)。
- F9 设计回填：[figma-make-f9-writeback-2026-10-02.md](figma-make-f9-writeback-2026-10-02.md)（历史参考，不再是当前入口）。
- Hazel v3 资产/来源：[hazel-v3/README.md](hazel-v3/README.md)。
- 维护：本文件只保留 v5 时期历史；当前设计基线更新见 [pioneer-v22/README.md](pioneer-v22/README.md)。单个实现 PR 不宣称设计已全量落地。
