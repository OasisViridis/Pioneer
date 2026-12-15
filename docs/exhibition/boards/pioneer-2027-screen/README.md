# Pioneer 2027 展板（屏幕版 / 无学院边框）

900×1800 mm 原设计版（2026-12-05 展览归档）：**不含学院页眉、页脚与个人信息栏**，保留 Claude 原稿的品牌头尾和全部版式；01 主窗口、03 四张功能卡与 04 权限面板使用 12-05 送审前 V22 截图（早于 12-08 丁香灰紫印章 `#B4A6BF` 定稿，现行视觉基线见 [pioneer-v22/screenshots](../../../design/pioneer-v22/screenshots/)）。用于作品集、屏幕展示和版式对照，**不是学院提交稿**；学院模板版见 [pioneer-2027-board](../pioneer-2027-board/README.md)。

## 与学院版的区别

- 学院版：180 mm 页眉 + 1520 mm 正文 + 100 mm 页脚（个人信息栏），正文压缩到 1520 mm。
- 屏幕版：原稿 900×1800 全幅，顶部品牌条 66 mm、正文各章节原高度、底部 slogan 条 136 mm；不出现学院页眉/页脚、姓名/学号/导师栏。
- 两版都使用真实 V22 截图；二维码在屏幕版仍为原稿的占位图形，不是可扫真实码。

## V22 截图位置

| 位置 | 源 | 说明 |
| --- | --- | --- |
| 01 主窗口 | `04-v22-home-1920x1080.png` | 552×310 mm，16:9 完整，不裁切、不改色 |
| 03 Sub-agent Dispatch | `07-v22-acceptance-window.png` 裁切 | 真实任务执行对话，600×389 |
| 03 Context Management | `05-v22-permission-window.png` 左侧栏裁切 | 真实会话/项目上下文，300×194 |
| 03 Custom Interface | `13-v22-command-palette.png` 裁切 | 真实命令面板/自定义交互，600×293 |
| 03 Workflow Session | `14-v22-inbox.png` 收件箱裁切 | 真实会话/收件箱管理，600×293 |
| 04 Fig.04 技术板 | `06-v22-permission-detail.png` | 权限面板截图垫底；原 Fig.04 装饰图 40% 透明度叠层 |

**03 修正**：上一版把 03 右侧的建筑照片（装饰图形）换成了验收面板，属于替换错误。本版已恢复建筑照片与 `Spark`；03 的四张功能小卡才是占位符，已改为真实截图裁切并满边显示，修复漂浮/漂移。04 的 Fig.04 手绘技术图也是装饰图形，现降为 40% 透明度叠层，底层放权限面板截图。

## 五个强化关键词

- 子代理调度：01 简介、02 Harness 文案、03 左列与 `Sub-agent Dispatch`。
- 上下文管理：01 简介、02 Harness 文案、03 左列与 `Context Management`。
- 模块化 Harness 工程：01 简介、02 标题/正文、03 左列。
- 自定义交互界面：03 左列与 `Custom Interface`（命令面板）。
- Workflow Session 管理：01/02 文案、03 左列 `Session 管理` 与 `Workflow Session`（收件箱）。

## 文件

| 文件 | 说明 |
| --- | --- |
| [pioneer-board-900x1800.pdf](pioneer-board-900x1800.pdf) | 900×1800 mm 单页 PDF（屏幕版） |
| [pioneer-board-preview.jpg](pioneer-board-preview.jpg) | 1800×3600 预览 |
| [src/App.tsx](src/App.tsx)、[src/board.css](src/board.css) | 可编辑源文件 |
| [public/screens/](public/screens/) | V22 实际截图裁切 |
| [public/assets/](public/assets/) | 月亮、建筑、grain 等原稿素材 |
| [render-board.mjs](render-board.mjs) | Playwright 导出脚本 |

## 构建与导出

```powershell
pnpm install --ignore-workspace
pnpm build
node render-board.mjs
```

输出到本目录。`render-board.mjs` 使用仓库根目录的 Playwright；若根目录未安装，先在仓库根执行 `pnpm install`。

## 边界

- 屏幕版没有学院页眉/页脚，也没有个人信息填写栏，不能作为学院模板提交稿；学院提交请用 [pioneer-2027-board](../pioneer-2027-board/README.md)。
- 05 二维码仍是原稿占位图形；屏幕版不承担评分码/作品码功能。
- 03 四张卡中 Sub-agent Dispatch / Context Management / Custom Interface / Workflow Session 是真实 V22 界面裁切；03 右侧建筑保留原装饰图形；04 Fig.04 为 40% 透明度装饰叠层，底层为权限面板截图。
- 截图只做裁切，无滤镜、无调色、无 UI 重绘；源图细节约 94 dpi（卡片裁切），主图约 89 dpi。
- 原设计存档：[exhibition-board-2026-12-05](../../../archive/exhibition-board-2026-12-05/README.md)。
