# 12/9 毕业设计布展与材料清单

> 全局排期见 [PLAN.md](../../PLAN.md)；构建形态决策见 [ADR-0001](../adr/0001-exhibition-offline-demo-mode.md)。
> 旧版 12/9 展览草稿（A1 尺寸与旧界面录屏）已作废并归档至 [exhibition-draft-1](../archive/exhibition-draft-1/)。

## 硬时间节点

- **12 月 7 日（硬死线）**：全部材料交指导老师审核（逾期需自费打印，且评阅教师评分只有一次机会）。
- **12 月 8 日**：教研室统一免费打印 90×180 cm 展板。
- **12 月 9 日**：现场布展（中午 12:00–14:00 或晚上 18:00–20:00）。
- **12 月 10–12 日**：正式展览与评阅教师交叉盲评（无现场网络保障）。

## 四项必交成果

1. **90×180 cm 学院模板展板**：严格使用下发的 `900×1800.ai` 版式结构（不擅自改版式），放入作品名、一句话简介、高亮截图与两张 A4 级二维码（教研室评分码 + 个人作品集/视频作品码）。
2. **演示视频（1080p，2–3 分钟）**：基于最终离线演示包录制流畅 1080p/30fps 实机操作画面，配清晰章节卡与大号中文字幕，确保嘈杂展厅看得清（不做口语讲解与人声配音）。
3. **离线全 DEMO 便携软件**：放入展台电脑现场体验，全部核心模块与多套演示剧本离线可点、不报错，配备一键重置数据脚本方便连续接待。
4. **作品集网页与双二维码实测**：更新阿里云作品集/视频链接，提交前必须用手机逐个扫码验证评分码与作品码均可正常打开。

## 演示视频与高清截图

- **1080p 演示视频**：[video/Pioneer-展览演示-1080p.mp4](video/Pioneer-展览演示-1080p.mp4)，1920×1080 / 30fps / 0 音轨，片头卡 + 六幕实机画面 + 章节卡 + 结尾卡；大号中文字幕只出现在六幕实机画面，片头卡与结尾卡保持自身大字排版。
- **字幕源文件**：[assets/captions.ass](assets/captions.ass)，字体 `Noto Sans SC` 42px 粗体暖白字，配深墨蓝高对比底框，贴合画面最底端状态栏高度，避开 Composer「发送」按钮与终端输入栏。
- **7 张展板高清截图**：
  - [01-library-home.png](assets/01-library-home.png)
  - [02-permission-card.png](assets/02-permission-card.png)
  - [03-diff-review.png](assets/03-diff-review.png)
  - [04-deliver-verified.png](assets/04-deliver-verified.png)
  - [05-report-and-log.png](assets/05-report-and-log.png)
  - [06-readonly-and-terminal.png](assets/06-readonly-and-terminal.png)
  - [07-command-palette-inbox-pet.png](assets/07-command-palette-inbox-pet.png)
- **现场彩排**：[rehearsal-checklist.md](rehearsal-checklist.md)，含便携包启动、三套高光动线、快捷键与换人复位步骤。
- **复现命令**：`node tools/exhibition/materials/record-demo.mjs` 采集真实 CDP 帧与 7 张截图；`node tools/exhibition/materials/compose-video.mjs` 渲染卡片、烧录字幕并输出成片。

## 隐私红线

- **作者姓名、学号、指导教师姓名**只在本地最终打印出图时填入 `.ai`/导出打印文件，严禁提交到 Git 仓库。
- 展板源文件与演示数据不得包含本机绝对路径或敏感配置。
- 演示视频与截图不含口语讲解、人声配音、本机路径或个人身份信息。
