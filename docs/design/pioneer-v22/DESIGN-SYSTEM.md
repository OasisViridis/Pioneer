# Pioneer V22 · 视觉与组件设计规范

> **状态：当前唯一视觉与组件设计规范（2026-12-15 正式采纳展览定稿 Demo 为全新视觉基线）**
> **基线 ID：** `pioneer-v22-2026-12-15`（定稿来源：2026-12-08 展览桌面构建 `apps/desktop/src/renderer/exhibition/`）
> **交互与行为规格：** [PRODUCT-SPEC.md](PRODUCT-SPEC.md)
> **屏幕地图与视觉截图：** [SCREEN-MAP.md](SCREEN-MAP.md) · [screenshots/](screenshots/)
> **参考 Token：** [design-tokens.json](design-tokens.json) · [design-tokens.css](design-tokens.css) · [manifest.json](manifest.json)
> **工程迁移矩阵：** [IMPLEMENTATION-MATRIX.md](IMPLEMENTATION-MATRIX.md)
> **历史视觉规范（已取代）：** [DESIGN-SYSTEM.md（v4.0 / v5 时期）](../DESIGN-SYSTEM.md)

---

## 1. 权威地位、来源与边界

1. **本规范正式采纳 2026-12-08 定稿的展览可交互 Demo 作为 Pioneer 全新视觉基线**，取代 v5 时期视觉规范（[DESIGN-SYSTEM.md](../DESIGN-SYSTEM.md)）。一切新页面、新组件、重构与视觉验收均以本规范及 [screenshots/](screenshots/) 为准。
2. **印章色定稿（2026-12-08 变更）**：品牌印章与强调点缀由旧朱砂 `#B8492F` 正式更新为**丁香灰紫 `#B4A6BF`**（书封印章配径向高光 `#CAC0D3`），前景文字改为**深墨 `#2C3547`**（5.36:1 AA）。旧展板（2026-12-05）截图中的朱砂印章仅作历史存档，**禁止再用于新界面或文档示例**。
3. **设计参考 ≠ 生产 Token。** `design-tokens.json` 与 `design-tokens.css` 是本规范的设计参考值；工程构建唯一生产输入仍是 [`design/tokens/pioneer.tokens.json`](../../../design/tokens/pioneer.tokens.json)（经 `pnpm tokens:build` 生成运行时 `tokens.css`）。向生产管线迁入 V22 新增 Token 须按 §11 走独立 PR 与对比度/视觉基线验收。
4. **视觉基线 ≠ 能力证明。** 本规范定义外观、组件结构与交互视觉，不扩大真实权限或后端能力边界。

---

## 2. 设计气质与原则

Pioneer V22 融合**暖纸墨工艺质感**与**克制高效的桌面工程工作台**：

- **暖纸为底，细边立骨**：用 `#F6F5F1` 暖纸画布、`#FDFCFA` 卡片纸面与 `#F1F0EB` 侧栏轨道建立温和层次；大量使用 `1px` 发丝边（`box-shadow: 0 0 0 1px`）替代生硬粗边框与厚重投影。
- **丁香灰紫点睛，藏蓝承重**：全界面保持低饱和秩序；仅用深藏蓝 `#333C50` 承载主操作与运行脉冲，用丁香灰紫 `#B4A6BF` 作书封印章、品牌 `Mark` 印点、主页眉标与收件箱徽标的克制点缀。
- **书封质感与可扫描性**：工作区海报采用 `3:4` 精装书封隐喻（装帧折痕 + 3px 纸纹 + 细线内框 + 几何线稿版画 + `-4deg` 倾斜印章），让本地工程拥有可识别、可记忆的空间身份。
- **安静克制，文字担责**：状态永远由「圆点/图标 + 中文文字」共同表达，不单靠颜色；装饰插画与版画永远不可点击、不承担任务状态。

---

## 3. 色彩系统与对比度审计

### 3.1 纸墨、主色与印章色板

| Token (`exhibition-make.css`) | Hex | 角色与使用规则 |
| --- | --- | --- |
| `--color-canvas` | `#F6F5F1` | 应用主画布底色、权限卡明细表底、代码块轻底 |
| `--color-paper` | `#FDFCFA` | 悬浮卡片、输入框、右侧检查器、菜单与模态弹窗纸面 |
| `--color-rail` | `#F1F0EB` | 左侧 284px 工作区与线程侧栏底色 |
| `--color-muted` | `#EEEDEA` | 次级浅底、测试标签底、进度条轨道 |
| `user-bubble`（语义值） | `#EFE9DF` | 用户消息气泡底色（配 `inset 0 0 0 1px rgba(122,95,62,.08)`） |
| `--color-ink` | `#2C3547` | 主文字、标题、丁香灰紫印章前景文字 |
| `--color-ink-2` | `#64696F` | 次级正文、时间戳、说明与辅助元信息 |
| `--color-silver` | `#D9D7D2` | 标准结构细边、分割线、图表对照组柱体 |
| `silver-2`（参考值） | `#E7E5E0` | 极浅分隔边与默认书封回退底 |
| `--color-control` | `#858D92` | 控件图标、占位符文字、悬停边框（**3.29:1，仅用于图标/边界/占位，禁止作小号正文**） |
| `--color-navy` | `#333C50` | 主按钮底、运行中状态点、焦点外环、实验组柱体 |
| `--color-navy-deep` | `#252C3B` | 主按钮悬停底、深色阴影基色（`rgba(37,44,59,α)`） |
| `--color-seal` | `#B4A6BF` | **丁香灰紫印章**：书封印章基色、品牌 `Mark` 印点、主页眉标点、收件箱未读徽标底 |
| `seal-highlight`（渐变高光） | `#CAC0D3` | 书封印章径向高光 `radial-gradient(circle at 35% 30%, #cac0d3, var(--color-seal) 70%)` |

> **丁香灰紫印章硬性对比度约束**：`#FDFCFA` 白色文字在 `#B4A6BF` 上对比度仅 `2.24:1`（不通过 WCAG AA）；任何印章底（书封双字母、收件箱数字徽标）**必须**使用 `--color-ink` (`#2C3547`) 前景文字（`5.36:1` AA，高光区 `7.02:1` AAA）。

### 3.2 语义状态色板

| 语义 | 背景 / 浅底 | 强调 / 文字 | 适用场景 |
| --- | --- | --- | --- |
| **成功 / 通过 / 新增** | `--color-mint` `#DCE9DF` · `--color-mint-2` `#C6DCCB` | `--color-mint-ink` `#2F5E45` | 已验收/已交付状态点、通过校验、`mint` 按钮、Diff 新增行 (`bg-mint/55`) |
| **待授权 / 待验收 / 警示** | `--color-gold-soft` `#F1E9DE` | `--color-gold` `#C6AF94` · 文字 `#5F4A2F` / `#6D5436` / `#7A5F3E` · 图标 `#A07F55` · 待验收点 `#B08A5C` | 权限卡边框与盾牌徽标、此刻待处理/待授权文字、自动档位芯片、`warn` 提示卡 |
| **危险 / 拒绝 / 删除** | `--color-rose` `#EBDADA` | `--color-berry` `#944B59` | 拒绝状态点、重置危险操作、上下文占用 `≥80%`、Diff 删除行 (`bg-rose/55`)、`bad` 提示卡 |

### 3.3 工作区书封四色系（`WS_TINT`）

每张书封使用 `160deg` OKLab 混合渐变：`linear-gradient(160deg, color-mix(in oklab, bg 82%, white) 0%, bg 60%, color-mix(in oklab, bg 88%, #2c3547) 100%)`，并叠 `opacity-70` 的 3px 纸纹 `.pi-grain` 与左侧 20px 装帧阴影折痕。

| 预设槽位 / 类型 | 底色 `bg` | 墨色 `ink` | 对比度 | 对应线稿版画 |
| --- | --- | --- | --- | --- |
| `code`（代码工程） | `#DFE6EC` | `#2C3547` | `9.76:1` | 代码行与尖括号环 |
| `doc`（研究文档） | `#E6E1D4` | `#5B4A2F` | `6.52:1` | 双轨道星体图 |
| `map`（归档资料） | `#E3E5E1` | `#3F4A45` | `7.27:1` | 等高线波纹与灯塔 |
| `image`（视觉与 Token） | `#ECDFE0` | `#6E3B46` | `6.81:1` | 棱镜折射几何图 |

### 3.4 受限终端暗色层（`--color-term: #151A23`）

| 角色 | Hex | 相对 `#151A23` 对比度 | 用途 |
| --- | --- | --- | --- |
| 强主字 | `#FFFFFF` | `17.44:1` | 用户输入命令、焦点关闭图标 |
| 主字 | `#E6E8EB` | `14.21:1` | 终端基础前景 |
| 输出正文 | `#D5D9DE` / `#C9CED4` | `12.30:1` / `11.16:1` | 命令标准输出、白名单按钮文字、信息输出 |
| 次级元信息 | `#9AA3AD` | `6.82:1` | 时间戳、顶栏环境说明、空态引导 |
| 占位符 | `#8B94A0` | `5.68:1` | 命令输入框 placeholder |
| 代码预览正文 | `#E6E4DE` | `13.86:1` | 检查器「预览」面板代码摘要框正文 |
| 正常提示符 | `#9FD8B0` | `10.73:1` | `❯` 提示符与输入光标 |
| 拦截警示 | `#F2A3A3` / `#F5B5B5` / `#F5C2C2` | `9.05:1` / `10.10:1` / `11.11:1` | 危险命令提示符、「已拦截」徽标、拒绝说明 |

### 3.5 WCAG 2.2 关键对比度核验表

以下数值由代码精确核算，迁移生产 Token 时须纳入自动化对比度断言：

| 前景 / 背景组合 | 实测对比度 | 结论 |
| --- | --- | --- |
| `#2C3547` (`ink`) / `#FDFCFA` (`paper`) | `12.00:1` | AAA |
| `#2C3547` (`ink`) / `#F6F5F1` (`canvas`) | `11.27:1` | AAA |
| `#2C3547` (`ink`) / `#F1F0EB` (`rail`) | `10.78:1` | AAA |
| `#2C3547` (`ink`) / `#EFE9DF` (`user-bubble`) | `10.19:1` | AAA |
| `#FDFCFA` (`paper`) / `#333C50` (`navy`) | `10.76:1` | AAA |
| `#FDFCFA` (`paper`) / `#252C3B` (`navy-deep`) | `13.64:1` | AAA |
| `#64696F` (`ink-2`) / `#FDFCFA` (`paper`) | `5.40:1` | AA |
| `#64696F` (`ink-2`) / `#F6F5F1` (`canvas`) | `5.08:1` | AA |
| `#64696F` (`ink-2`) / `#F1F0EB` (`rail`) | `4.85:1` | AA |
| `#64696F` (`ink-2`) / `#EEEDEA` (`muted`) | `4.73:1` | AA |
| `#2C3547` (`ink`) / `#B4A6BF` (`seal`) | `5.36:1` | AA（印章必用深墨） |
| `#2C3547` (`ink`) / `#CAC0D3` (`seal-hi`) | `7.02:1` | AAA |
| `#2F5E45` (`mint-ink`) / `#DCE9DF` (`mint`) | `5.97:1` | AA |
| `#944B59` (`berry`) / `#EBDADA` (`rose`) | `4.57:1` | AA |
| `#7A5F3E` / `#F1E9DE` (`gold-soft`) | `4.94:1` | AA |
| `#5F4A2F` / `#F1E9DE` (`gold-soft`) | `6.96:1` | AA+ |
| `#858D92` (`control`) / `#FDFCFA` (`paper`) | `3.29:1` | 仅非文本图标/边框（≥3:1） |

---

## 4. 字体与排版层级

### 4.1 离线字体栈（严禁运行时远程拉取字体）

| 角色 | CSS 变量与回退栈 | 使用范围与禁忌 |
| --- | --- | --- |
| **UI Sans** | `Noto Sans SC`, `Microsoft YaHei UI`, `system-ui`, `sans-serif` | 全局导航、按钮、对话正文、卡片、表格、设置 |
| **Display Serif** | `Noto Serif SC`, `SimSun`, `serif` | **仅限四处**：首页主标题、空线程欢迎标题、书封标题/印章双字母、预览面板标题；**严禁**用于按钮、日志、权限卡、长对话 |
| **Mono** | `Consolas`, `ui-monospace`, `monospace` | 路径、代码 Diff、终端、运行日志、键帽 `Kbd`、项目双字母、分支名、表格数值 |

### 4.2 字阶表

| 层级 | 字号 / 行高 | 字重 / 字距 | 字体 | 典型落点 |
| --- | --- | --- | --- | --- |
| Home Display | `30px / 40px` | `500` / `+0.01em` | Serif | 首页「今天想推进哪一件事？」 |
| Empty Serif | `24px / 36px` | `500` | Serif | 空线程「在 X 里，想先做什么？」 |
| Book Cover Title | `21px / 26px` | `500` | Serif | 书封标题 |
| Preview Heading | `18px / 28px` | `500` | Serif | 产物预览主标题 |
| Agent Body | `15px / 27px` | `400` / `+0.005em` | Sans | 智能体正文（行宽上限 `66ch`） |
| Modal / Palette Input | `15px` | `600` / `400` | Sans | 设置弹窗标题、命令面板搜索框 |
| Composer / Launch | `14.5px / 23px` | `400` | Sans | 输入框、首页海报标题 (`600`) |
| User Bubble / Card Title | `14px / 23px` | `400` / `600` | Sans | 用户气泡（宽 ≤82%）、权限卡标题 |
| Thread Title / Brand | `13.5px` | `600` | Sans | 线程顶栏标题、侧栏 `Pioneer` 字标 |
| Primary UI | `13px / 20px` | `400–600` | Sans | 侧栏导航、活跃线程标题、步骤名、命令项 |
| Secondary UI / Controls | `12px–12.5px / 18–19px` | `400–500` | Sans/Mono | `sm` 按钮、菜单项、检查器标签、终端日志、Toast |
| Meta / Section Head | `11px–11.5px` | `500` / `+0.06em` | Sans/Mono | 侧栏分组头、状态文字、Diff 代码行 (`11.5/19`) |
| Micro / Kbd / Badge | `9.5px–10.5px` | `500–600` | Mono/Sans | 书封眉标 (`+0.18em` 大写)、`Kbd` (`10px`)、收件箱徽标 (`9px`) |

- **数字对齐**：所有计数、耗时、行号、上下文百分比、表格指标与时间戳一律启用 `tabular-nums`。
- **长路径保护**：文件绝对/相对路径在权限卡、上下文列表与预览脚注中必须 `break-all` 或带完整 `title` 截断，不得把操作按钮挤出可视区。

---

## 5. 空间、圆角、阴影、细边与 Z-Index 体系

### 5.1 间距基准

以 `4px`（`0.25rem`）为原子单位：紧贴 `2–4px`、组件内 `6–12px`、卡片内边距 `12–16px`、区块分隔 `20–28px`、页面留白 `24–40px`（首页 `px-10 pt-10 pb-8`，窄屏 `max-md:px-5`）。

### 5.2 圆角尺度

| 圆角值 | 用途 |
| --- | --- |
| `5px` | `Kbd` 键帽、书封印章 (`30×30`)、只读与执行环境微徽标 |
| `6px` | `xs` 按钮、`ProjectBadge`、文件/上下文芯片、菜单子项 (`rounded-md`) |
| `8px` | `sm` 按钮、`IconBtn`、主导航、检查器标签、书封内框 (`rounded-lg`) |
| `10px` | `md` 按钮、侧栏活跃线程卡、搜索框、盾牌徽标框、分段控件轨道 |
| `12px` | `Menu`、提示横幅、此刻待处理条、Toast、统计卡 (`rounded-xl`) |
| `14px` | 书封海报主容器 |
| `16px` | 快速发起浮卡、权限卡、命令面板、收件箱、设置弹窗 (`rounded-2xl`) |
| `18px` (`br 6px`) | 用户对话气泡 |
| `20px` | 底部悬浮 Composer 卡片 |
| `9999px` | 状态圆点、快捷场景胶囊、展台控制药丸、未读徽标、滚动回底按钮 |

### 5.3 发丝边与阴影层次

V22 以 `0 0 0 1px` 细边描摹纸面轮廓，配合深藏蓝低透明扩散影（基色 `rgba(37,44,59,α)`）：

| 层级 | 配方 | 使用场景 |
| --- | --- | --- |
| **静止卡片 / 活跃行** | `0 0 0 1px var(--color-silver), 0 1px 2px rgba(44,53,71,.05)` | 侧栏当前项、此刻待处理条、文件芯片 |
| **悬浮输入 / 快速发起** | `0 0 0 1px var(--color-silver), 0 18px 44px -24px rgba(37,44,59,.45)` | Composer、Quick Launch（聚焦加 `0 0 0 5px rgba(51,60,80,.05)`） |
| **就地权限卡** | `0 0 0 1px rgba(198,175,148,.75), 0 16px 36px -24px rgba(122,95,62,.55), 0 2px 4px -2px rgba(37,44,59,.08)` | 待决策的授权卡 |
| **书封海报** | `0 1px 0 rgba(255,255,255,.6) inset, 0 0 0 1px rgba(44,53,71,.08), 0 14px 30px -18px rgba(37,44,59,.45), 0 2px 4px -2px rgba(37,44,59,.12)` | 书封静态（悬停上移 `4px`，扩散影加深至 `24px 40px -20px`） |
| **浮层菜单 / 模态弹窗** | 菜单 `0 18px 40px -16px rgba(37,44,59,.35)`；弹窗 `0 30px 70px -24px rgba(37,44,59,.55)` | `Menu`、`InboxPopover`、`CommandPalette`、`SettingsModal` |

### 5.4 Z-Index 严格分层

| `z-index` | 占据元素 |
| --- | --- |
| `10` | 粘性 Diff 统计栏、对话回底胶囊、检查器/终端拖拽分隔条 |
| `20` | 底部悬浮 Composer 容器、窄窗检查器 Sheet 遮罩 |
| `30` | 窄窗检查器 Sheet 本体、Composer `/` `@` 菜单与下拉、侧栏折叠后的展开按钮 |
| `40` | 首页工作区菜单、线程顶栏下拉菜单、检查器 `+` 面板列表 |
| `50` | 通用 `Menu` 默认层、侧栏左下展台控制气泡 |
| `60` | 侧栏线程右键菜单与暂缓时长浮层 (`fixed`) |
| `70` | 收件箱浮层 (`InboxPopover`) |
| `80` | 命令面板 (`CommandPalette`)、设置弹窗 (`SettingsModal`) |
| `90` | 全局通知区域 (`Toasts`) |

### 5.5 滚动条规范

全局采用 `10px` 透明细轨道；静止隐藏滑块，悬停时亮面显现 `color-mix(in oklab, var(--color-control) 45%, transparent)`（回退 `#858D9273`），暗色终端 `.pi-term` 显现 `#FFFFFF2E`。

---

## 6. 图标、品牌印记与装饰预算

### 6.1 品牌 `Mark`

`16×16` SVG（圆角矩形书页 `rx=2.5` + `P` 字笔画，`strokeWidth=1.5`），右下角嵌一枚 `r=1.35` 实心圆点，填充 `var(--color-seal)`（**丁香灰紫 `#B4A6BF`**）。用于侧栏顶栏字标与 Agent 消息头。

### 6.2 线性图标库（60 枚）

- 统一 `viewBox="0 0 16 16"`、`fill="none"`、`stroke="currentColor"`、`strokeWidth={1.4}`、`strokeLinecap="round"`、`strokeLinejoin="round"`、`aria-hidden`、`focusable="false"`。
- 完整 Key 清单（定义于 `apps/desktop/src/renderer/exhibition/ui.tsx`）：
  `plus` / `x` / `search` / `send` / `stop` / `sidebar` / `left` / `right` / `back` / `forward` / `compose` / `external` / `window` / `clock` / `alarm` / `check` / `archive` / `bell` / `gear` / `command` / `branch` / `folder` / `terminal` / `panel` / `diff` / `file` / `layers` / `bolt` / `flask` / `logs` / `eye` / `chevron` / `down` / `up` / `dots` / `pin` / `copy` / `fork` / `undo` / `lock` / `shield` / `sparkle` / `alert` / `info` / `maximize` / `minimize` / `replay` / `home` / `list` / `group` / `expand` / `collapse` / `split` / `rows` / `cpu` / `globe` / `play` / `slash` / `at` / `edit`。
- 纯图标按钮必须通过 `IconBtn` 提供 `aria-label` 与 `title`。

### 6.3 书封线稿版画与 Hazel 装饰预算

- **书封版画 (`Plate`)**：`160×110` 细线矢量，`strokeWidth=0.8`、`vectorEffect="non-scaling-stroke"`、`opacity-55`、`aria-hidden`，按工作区 `kind` 静态选择。
- **Hazel 插画克制预算**：
  - 仅允许在**空白线程中央**出现一次（`84×84`，`opacity-90`，`select-none pointer-events-none`，`aria-hidden`），不遮挡输入器。
  - 活跃对话、权限卡、报错提示、验收交付、检查器与侧栏中 **0 张角色插画**；绝不用角色表情传达权限或任务结果。

---

## 7. 组件设计规范

### 7.1 基础原语（`ui.tsx`）

| 组件 | 变体 / 尺寸 | 精确规格 |
| --- | --- | --- |
| **`Button`** | 5 变体：`primary`（navy 底 paper 字）、`outline`（paper 底 silver 边）、`quiet`（透明悬停 `ink/5%`）、`danger`（berry 边字 + 悬停 `rose/50%`）、`mint`（mint 底 mint-ink 字）<br>3 尺寸：`xs`（h-24px / 11.5px / r-6px）、`sm`（h-28px / 12.5px / r-8px）、`md`（h-36px / 13.5px / r-10px） | `font-medium whitespace-nowrap`，禁用 `opacity-40 pointer-events-none`，统一 `.pi-focus` |
| **`IconBtn`** | 默认 `28×28`（图标 `15px`）；紧凑 `26 / 24 / 22` | `rounded-lg`，激活态 `bg-ink/[.07] text-ink`，悬停 `bg-ink/[.05]` |
| **`Kbd`** | 单规格 | `10px` mono，`px-[5px] py-[3px]`，`rounded-[5px]`，1px 底投影 `0 1px 0 var(--color-silver)` |
| **`StatusDot`** | 7 态：`permission`、`running` (脉动)、`verify`、`delivered`、`stopped`、`idle`、`denied` | `7×7` 圆点 + `3px` 柔光环；**禁止脱离状态文字单独使用** |
| **`ProjectBadge`** | 默认 `20×20`（行内 `18`，快速发起 `22`） | `rounded-[6px]`，等宽双字母（`fontSize = size * 0.46`），按工作区取 `WS_TINT`，带 `inset 0 0 0 1px rgba(44,53,71,.06)` |
| **`DiffStat`** | 单规格 | `11px` mono `tabular-nums`，`+N` 用 `mint-ink`，`−M` 用 `berry` |
| **`Menu / MenuItem`** | `role="menu"` + `menuitem / menuitemradio` | `min-w-[180px]`、`bg-paper/95 backdrop-blur-md`、`rounded-xl`、`p-1`；单项 `h-8 rounded-lg` |
| **分段选择 (`radiogroup`)** | 设置页、Diff 视图、输出节奏 | 轨道 `bg-ink/[.05] p-0.5 rounded-[10px]/rounded-lg`，选中项 `bg-paper text-ink` + 微影 |

### 7.2 核心工作台组件要点

- **Sidebar**：宽 `284px`，顶栏高 `48px`，底栏高 `44px`；活跃线程三行卡选态用 `bg-paper` 细边浮起，非选态透明；已收尾区默认 `opacity-60 grayscale-[.6]` 降低视觉噪音。
- **Home**：主容器 `max-w-[1180px]`；待处理条高 `44px`；居中快速发起 `max-w-[760px]` 高 `54px`；书封网格 `minmax(220px, 1fr)` `gap-6`；右下印章 `30×30` `-4deg` 丁香灰紫底配深墨 Serif 双字母。
- **ThreadHeader**：高 `44px`，半透明纸面磨砂 `bg-canvas/80 backdrop-blur` + 底细边；包含身份、环境、状态、分拣与面板开关，窄屏按 `max-xl` / `max-lg` 逐级隐藏次要文字保留图标。
- **PermissionCard**：`rounded-2xl` 纸面卡配暖金细边；顶部 `32×32` `gold-soft` 盾牌盒 + 标题/理由；中部 `canvas/80` 四行 `dl` 明细表；底部主/描边/静默三钮与 `Y S N Esc` 提示栏。
- **Composer**：`rounded-[20px]` 磨砂纸面卡；顶部条件显示运行排队条或上下文芯片；底栏左侧三枚选择芯片 + 右侧 `18×18` SVG 上下文环形进度计（`≥80%` 转 `berry`）+ 停止/发送钮。
- **Inspector**：`bg-paper` + 左细边，顶栏高 `44px` 与线程顶栏齐平；6 面板共享 `Section` 分区节奏（`px-4 py-3.5`，`11.5px` 宽字距眉标）与统一空态组件。
- **Terminal**：`bg-term` (`#151A23`)，顶栏高 `36px`，底输入栏高 `40px`，命令输出左缩进 `74px` 与时间戳列对齐。

---

## 8. 布局几何与响应式断点

| 尺寸常数 | 精确值 | 约束 / 备注 |
| --- | --- | --- |
| 左侧栏宽度 | `284px` | 可 `Ctrl+B` 整栏收起 |
| 侧栏顶栏 / 底栏高 | `48px` / `44px` | 固定不滚动 |
| 线程顶栏 / 检查器顶栏高 | `44px` | 水平对齐形成连续基准线 |
| 首页内容最大宽 | `1180px` | 左右边距 `40px`（`max-md` 降为 `20px`） |
| 对话列 / 快速发起 / 输入器最大宽 | `760px` | Agent 段落行宽进一步限 `66ch` |
| 右侧检查器宽度 | 默认 `440px` | 拖拽/键盘夹取 `340px – 680px`，支持最大化 |
| 检查器转 Sheet 临界值 | `bodyW - rightPanelWidth < 460px` | 自动变为 `z-30` 右侧浮层 Sheet + `z-20` 遮罩，不压扁对话 |
| 底部终端高度 | 默认 `220px` | 拖拽/键盘夹取 `160px – 360px` |
| 独立窗口上限与默认尺寸 | 最多 `8` 窗 / `1440×900` | 最小 `640×480`，子窗偏移 `(+36, +36)` |
| 响应式工具栏断点 | `max-xl` (<1280) / `max-lg` (<1024) / `max-md` (<768) | 逐级隐藏顶栏文字、工作区名/分支名、缩小页边距 |

---

## 9. 动效、焦点与无障碍规范

### 9.1 动效清单（`exhibition-make.css`）

| 类名 | 关键帧 / 参数 | 用途 |
| --- | --- | --- |
| 默认过渡 | `0.15s cubic-bezier(0.4, 0, 0.2, 1)` | 颜色、边框、阴影微过渡 |
| `.pi-rise` | `0.18s cubic-bezier(0.2, 0.7, 0.2, 1)` (`translateY(4px) scale(.995) → none`) | 菜单、权限卡、命令面板、收件箱、设置弹窗、步骤展开 |
| `.pi-fade` | `0.18s` (`opacity .55 → 1`) | 模态遮罩、Diff 折叠展开 |
| `.pi-slide-r` | `0.22s cubic-bezier(0.2, 0.7, 0.2, 1)` (`translateX(14px) → none`) | 右侧检查器入场 |
| `.pi-slide-u` | `0.22s cubic-bezier(0.2, 0.7, 0.2, 1)` (`translateY(10px) → none`) | 终端抽屉、撤回条、Toast 入场 |
| `.pi-pulse` | `1.5s ease-in-out infinite` (`opacity 1 ↔ .35`) | 运行中状态点、生成中指示点 |
| `.pi-caret` | `1s step-end infinite` (`opacity 1 ↔ 0`) | 流式输出尾部光标 |
| `.pi-shine` | `1.6s ease-out` | 新标题微光扫过（单次） |
| 环形进度 | `stroke-dashoffset 0.4s ease` | Composer 上下文占用环 |

- **双重减动效**：同时响应 `:root[data-motion='reduce']` 与 `@media (prefers-reduced-motion: reduce)`，将全部过渡与动画压至 `0.001ms !important` 且 `animation-iteration-count: 1 !important`。

### 9.2 双层焦点环与无障碍合同

- **双层焦点环（`.pi-focus:focus-visible`）**：`box-shadow: 0 0 0 2px var(--color-paper), 0 0 0 3.5px color-mix(in oklab, var(--color-navy) 70%, transparent)`（回退 `#333C50B3`），确保在纸面、画布与彩色底上均清晰可见。
- **WAI-ARIA 语义**：对话框用 `role="dialog" aria-modal`；检查器用 `role="tablist" / role="tab" aria-selected`；命令面板与 `/` `@` 用 `role="listbox" / role="option" aria-selected`；分隔条用 `role="separator" aria-orientation tabIndex={0}` 并支持键盘方向键；对话与终端日志用 `role="log"`；撤回条与 Toast 用 `role="status"`；严重报错用 `role="alert"`。
- **焦点礼仪与输入法保护**：关闭覆盖层归还焦点至触发元素；所有快捷键与 Enter 提交均检查 `isComposing`，防止中文输入法选词误发。
- **M5 待办（人工验收 #172）**：展览 Demo 中部分紧凑浮钮为 `22–26px`（如侧栏悬停三钮、标签关闭钮）；PR #179 已落地 `forced-colors.css` 高对比度层、200% DPI 下收件箱/检查器吸顶工具栏的 CSS 修正，并在 [issue172-windows-manual-qa.md](../../testing/issue172-windows-manual-qa.md) 提供空白人工 QA 模板；物理 200% DPI、高对比度模式、真实中文输入法与深色模式人工验收仍开放于 [#172](https://github.com/OasisViridis/Pioneer/issues/172)，未完成前不得写成已通过。

---

## 10. 文案与信息表达规范

- **简明中文 + 稳定英文术语**：界面一律使用自然简洁的简体中文，专有技术词（`Diff`、`Worktree`、`Grant`、`Markdown`、`Token`）保持英文并与 [GLOSSARY.md](../../../GLOSSARY.md) 一致。
- **直说事实，不堆防御性套话**：说明当前操作对象、范围和结果即可，避免「不会丢失」「不会弹窗」「请放心」等冗余安抚文案。
- **操作动词前置**：按钮使用「允许本次」「本会话允许」「执行自动验收」「生成交付 v1」「现在唤醒」「移回进行中」。
- **诚实边界**：未接通或模拟能力在工程构建中不得伪装为可用功能；只读、断连、拦截、停止必须直白写明原因与下一步动作。

---

## 11. 与生产 Token 管线的差异与迁移状态（2026-12-25，M5）

生产管线 [`design/tokens/pioneer.tokens.json`](../../../design/tokens/pioneer.tokens.json) 已在 M4 按独立 PR 迁入 **72 个 V22 DTCG token**（#129 / PR #146），并补齐对比度断言与暗色覆盖层（#164/#165，PR #166）。下表记录当前状态与仍开放的残余：

| 类别 | V22 基线值 | 当前生产 `pioneer.tokens.json` 状态 | 残余 / 后续 |
| --- | --- | --- | --- |
| 侧栏底色 `rail` | `#F1F0EB` | 已迁入 `--hazel-rail` | — |
| 印章点缀 `seal` | `#B4A6BF` + 高光 `#CAC0D3`（配 `#2C3547` 文字） | 已迁入 `--hazel-seal` / `--hazel-seal-highlight`，补 `ink/seal` 对比度断言 | — |
| 用户气泡底 | `#EFE9DF` | 已迁入 `user-bubble` 语义 token | — |
| 暖棕警示字阶 | `#5F4A2F` / `#6D5436` / `#7A5F3E` / `#8A6A42` / `#A07F55` / `#B08A5C` | 已迁入 `gold-ink` / `gold-ink-strong` / `gold-ink-chip` / `gold-ink-ui` 等语义 token 并校验对比度 | — |
| 工作区书封四色 | `#DFE6EC/#2C3547`、`#E6E1D4/#5B4A2F`、`#E3E5E1/#3F4A45`、`#ECDFE0/#6E3B46` | 已迁入 `cover-blue/gold/mint/rose` 与对应 `*-ink` | 海报墙已使用真实书封 |
| 暗色终端色板 | `#151A23` 及高对比前景系 | 已迁入 `term` / `term-text` / `term-muted` | 终端抽屉本身未实现（默认不启用） |
| 圆角扩展 | `5px / 10px / 14px / 18px / 20px` | 已迁入完整圆角尺度（含 `4/6/8/9/12/16`） | 旧徽标、冗余工具行与重复首页入口已随 PR #175 清理（#168 已关闭） |
| 焦点环外圈 | 双层 `2px paper + 3.5px navy 70%` | PR #175 为圆角 `.composer.v22-composer` 增加焦点环；其余控件仍使用 `outline: 2px solid var(--pioneer-focus)` | 未完全改为双层焦点环，后续按视觉跟进 |
| 深色模式 | `DARK-MODE.md` 中性曜石黑 Palette C 色板 | PR #174 采纳 Palette C、冷启动首帧防浅色闪屏与 `--pioneer-initial-theme=` 首帧同步；PR #166 主题偏好持久化与原生窗口底色同步；PR #179 增加 `forced-colors.css` 高对比度层 | 已审阅深色视觉回归基线仍开放 #167；物理真机人工验收 #172 |
| 品牌 `Mark` 与图标 | 16px 装订页 `P` + 丁香灰紫点；线性图标库 | `V22Primitives.tsx` 已提供 V22 图标 / Mark / 书封版画 | `design/sync/component-mappings.json` 仍是 S0 轻量索引，12 主题资产池与 6 个 SVG 哈希未迁移 |

物理 200% DPI、高对比度与真实中文输入法的人工点验由开放中的 [#172](https://github.com/OasisViridis/Pioneer/issues/172) 承接（[#145](https://github.com/OasisViridis/Pioneer/issues/145) 已显式转交）。PR #179 已落地 `forced-colors.css`、200% DPI CSS 修正与空白模板 [issue172-windows-manual-qa.md](../../testing/issue172-windows-manual-qa.md)；真机人工点验仍未完成，#172 未完成前不得写成已通过。

**生产管线红线**：后续所有变更必须改 `design/tokens/pioneer.tokens.json` → 运行 `pnpm tokens:build` → 补齐 `tests/design-sync/tokens.test.mjs` 对比度断言 → 同批刷新 `pnpm test:visual` Windows 视觉基线（深色基线随 #167 补齐）；禁止手改 `apps/desktop/src/renderer/styles/tokens.css`。
