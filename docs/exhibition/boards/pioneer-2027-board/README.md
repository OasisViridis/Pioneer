# Pioneer 2027 毕业设计展板（校模板整合版）

90×180 cm 院系模板展板的送审版本。原设计由 Claude 完成并已存档；本目录只做校方模板合规整合，**不修改原稿的章节标题、正文、标签与美术元素**。唯一的既有文字删减是原稿自带的头尾品牌条（`OasisViridis · 2026`、`MODULAR AGENT INTERACTION SYSTEM`、`BUILD · MANAGE · EXECUTE · TOGETHER`），由校模板页眉/页脚替代；新增文字仅限校方要求的「评分码 / 作品码」与本地个人信息栏。

- 原始设计存档：[exhibition-board-2026-12-05](../../../archive/exhibition-board-2026-12-05/README.md)
- 设计基线：[Pioneer V22](../../../design/pioneer-v22/README.md)（本目录 `public/screens/` 为 2026-12-05 送审前历史截图，早于 12-08 丁香灰紫印章 `#B4A6BF` 定稿；现行权威视觉截图见 [pioneer-v22/screenshots](../../../design/pioneer-v22/screenshots/)）
- 屏幕版（无学院边框）：[pioneer-2027-screen](../pioneer-2027-screen/README.md)

## 合规对照

| 校方要求 | 本版实现 |
| --- | --- |
| 90×180 cm，严格使用学院模板，不得改版式结构 | 画布固定 900×1800 mm；顶部 180 mm 页眉、底部 100 mm 页脚取自教研室下发的 `900×1800.ai` / 预览图，原样保留；正文区 1520 mm |
| 作品名称醒目 | 保留原稿 `PIONEER` 字标与「模块化智能体交互系统」标题 |
| 作者姓名、学号、指导教师 | 使用模板页脚两套「个人照片 / 姓名 / 指导老师」栏；学号写在姓名行尾部（模板无独立学号栏）。默认留空，个人信息只在本地打印文件中填写 |
| 作品简介、设计思路、核心功能与亮点 | 保留原稿 01–05 全部文案；01 主窗口与 03 四张功能卡替换为 V22 实际界面截图；03 右侧建筑与 04 Fig.04 是原稿装饰图形，保留 |
| 作品截图或效果图 | V22 工作区首页 + 03 四卡裁切（子代理调度 / 上下文管理 / 自定义界面 / Workflow Session）+ 04 权限面板垫底；均为实际界面截图，未重绘、未改色 |
| 两张 A4 量级二维码（评分码 + 作品码） | 05 区由单枚 84 mm 占位改为两枚 48 mm 槽位（与教师 A4 样张二维码同量级，不放大），新增两枚必需标签；打印前替换为真实二维码 |
| 清晰可扫、先实测 | 渲染脚本支持本地注入真实二维码图片；提交前请手机实扫验证 |

## 文件

| 文件 | 说明 |
| --- | --- |
| [pioneer-board-900x1800.pdf](pioneer-board-900x1800.pdf) | 900×1800 mm 单页打印 PDF（默认空白个人信息与二维码占位；不得直接作为最终稿打印） |
| [pioneer-board-preview.jpg](pioneer-board-preview.jpg) | 1800×3600 预览图 |
| [src/App.tsx](src/App.tsx)、[src/board.css](src/board.css) | 可编辑版式源文件 |
| [public/school/](public/school/) | 校模板页眉/页脚 300 dpi 裁剪（来源：教研室模板） |
| [public/screens/](public/screens/) | V22 实际界面截图（工作区首页 + 03 四卡裁切 + 04 权限面板） |
| [public/fonts/](public/fonts/) | 本地自托管字体子集（Google Fonts，OFL） |
| [render-board.mjs](render-board.mjs) | Playwright 打印导出脚本 |

## 构建与导出

在本目录执行：

```powershell
pnpm install --ignore-workspace
pnpm build
node render-board.mjs
```

`render-board.mjs` 使用仓库根目录已安装的 Playwright；若根目录未安装，先在仓库根执行 `pnpm install`。默认输出到本目录（空白个人信息 + 二维码占位）。

### 生成含个人信息的最终打印稿

把评分码、作品码、个人照片放到本机任意位置，执行：

```powershell
node render-board.mjs `
  --name "姓名" `
  --studentId "学号" `
  --advisor "指导教师" `
  --photo "C:\path\to\portrait.jpg" `
  --scoreQr "C:\path\to\score.png" `
  --workQr "C:\path\to\work.png"
```

输出进入 `private/`（已由本目录 `.gitignore` 忽略），不会进入 Git。二维码按 48 mm 见方输出；不要放大。提交前请用手机逐个扫码确认：

- 评分码：教研室统一提供，从教师下发的 A4 样张中截取本人二维码。
- 作品码：个人作品集网页或演示视频链接。
- 个人照片：可选；模板照片框为 50×64.5 mm 竖版。
- 学号会排在姓名行尾部；模板第二套姓名/导师栏供两人共用一板时使用，单人版面留空。

## V22 实际界面截图

01 主窗口与 03 四张功能卡使用 2026-12-05 V22 离线展览构建审计的实际界面截图（本地素材包，未提交）：

| 位置 | 源图 | 融入方式 |
| --- | --- | --- |
| 01 主窗口 | `04-v22-home-1920x1080.png` | 16:9 完整放入 552×310 mm 窗框；保留侧栏与底部状态条，未裁切、未改色 |
| 03 Sub-agent Dispatch | `07-v22-acceptance-window.png` 裁切 | 600×389；真实任务执行对话，满边填入卡片 |
| 03 Context Management | `05-v22-permission-window.png` 左侧栏裁切 | 300×194；真实会话/项目上下文，满边填入卡片 |
| 03 Custom Interface | `13-v22-command-palette.png` 裁切 | 600×293；真实命令面板/自定义交互 |
| 03 Workflow Session | `14-v22-inbox.png` 收件箱裁切 | 600×293；真实会话/收件箱管理 |
| 03 右侧竖图 | — | 原建筑照片 + `Spark` 已恢复，装饰图形不动 |
| 04 Fig.04 技术板 | `06-v22-permission-detail.png` | 权限面板截图垫底；原 Fig.04 装饰图以 **40% 透明度**叠在上方，网格/标注保留 |

- 截图只做裁切/窗框，不做滤镜、调色、模糊或 UI 重绘。
- **03 修正**：03 右侧建筑照片与 04 Fig.04 是装饰图形，不是占位符；03 四张功能小卡才是占位符，已改为真实截图裁切。03 卡截图改为满边，修复上一版截图的漂浮/漂移。
- **04 叠层**：装饰图不删除，降为 40% 透明度；权限面板截图放在底层，既保留技术板语言，又给出真实界面。
- 01 主图 1920 px（约 89 dpi）；03 卡裁切约 94 dpi；04 权限面板约 55 dpi。若打印店要求更高 dpi，请用同名更高分辨率图替换 `public/screens/` 后重新运行 `render-board.mjs`。

## 五个强化关键词

- **子代理调度**：01 简介、02 Harness 文案、03 左列与 `Sub-agent Dispatch`。
- **上下文管理**：01 简介、02 Harness 文案、03 左列与 `Context Management`。
- **模块化 Harness 工程**：01 简介、02 标题/正文、03 左列。
- **自定义交互界面**：03 左列与 `Custom Interface`（命令面板截图）。
- **Workflow Session 管理**：01/02 文案、03 左列 `Session 管理` 与 `Workflow Session`（收件箱截图）。

## 版式改动说明（正文与美术未改）

- 移除原稿自带的顶部品牌条（66 mm）与底部 slogan 条（136 mm），由校模板页眉/页脚替代；这是为满足「不得改版式结构」的唯一文字删减。
- 正文按 1520 mm 重新分配章节高度（406 / 310 / 340 / 264 mm），并局部收紧 02、03 区间距、节点高度与配图高度，保证全部文案与图形完整可见。
- 01 假界面与 03 四张功能小卡原本是占位图像，本版以 V22 实际截图替换；03 建筑照片已恢复；04 Fig.04 作为 40% 透明度装饰叠层保留，底层为权限面板截图；`Textures` / `Fig04` 保留，`appCard` 与 01 假界面代码移除。
- 05 区二维码只改数量、尺寸与位置；`github.com/OasisViridis/Pioneer` 文案保留。
- 页眉/页脚为学院模板原图，未调色、未重排、未改字。

## 边界

- 仓库内 PDF/预览使用**占位二维码**，不是可扫码的真实码；打印前必须替换。
- 本目录不提交真实姓名、学号、指导教师、个人照片或评分码；这些只存在于本地 `private/` 输出。
- V22 截图来自离线展览构建审计，界面中的「离线演示模式」状态保留；不代表联网调用真实模型。03 四张功能卡是实际截图裁切；03 右侧建筑与 04 Fig.04 装饰叠层保留；05 二维码仍是占位。
- 真实/预览边界以 [TEST_INFRA](../../../../TEST_INFRA.md) 与 [ROADMAP](../../../../themasterplan/ROADMAP.md) 为准。
