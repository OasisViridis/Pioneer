# 12/9 展览素材包

> 关联地图：[#102](https://github.com/OasisViridis/Pioneer/issues/102)。构建与隔离：[exhibition-build.md](../../testing/exhibition-build.md)。现场手册：[runbook](2026-12-09-runbook.md)。

## 交付物

| 文件 | 内容 |
| --- | --- |
| [Pioneer-展览-4页.pptx](Pioneer-展览-4页.pptx) | 4 页 PPT：问题与目标、系统与模块、演示路径、真实/预览边界。 |
| [Pioneer-展览循环-1080p.mp4](video/Pioneer-展览循环-1080p.mp4) | 3 分钟 1920×1080 循环视频，中文字幕，无配音。 |
| [Pioneer-个人展板-A1.pdf](Pioneer-个人展板-A1.pdf) / [PNG](Pioneer-个人展板-A1.png) | A1 纵向个人展板，可直接打印。 |
| [Pioneer-展台屏幕-1920x1080.png](Pioneer-展台屏幕-1920x1080.png) | 16:9 屏幕展示版。 |
| [board.html](board.html) / [board-screen.html](board-screen.html) | 展板与屏幕版可编辑 HTML 源文件。 |
| [assets/](assets/) | 6 张展览构建截图+ 字幕文件。 |

## 关键边界

- 真实：Electron 外壳、Library、会话标签、受控只读 Run、停止、结果审阅、Diff、设置持久化。
- 离线受控：展览适配器由构建注入，不联网、不调用真实模型；受控 Run 与运行日志截图带「离线受控演示」角标，其他截图为真实应用界面。
- 设计预览：命令面板、收件箱、8 模块 PNode、终端/验收/交付尚未实现；本轮不拍摄、不宣称。
- 未展示本机用户目录、个人姓名或未授权素材；路径已省略。

## 重新生成

1. `pnpm exhibition:package` 打包展览构建。
2. 启动便携包并打开 `--remote-debugging-port=9333`，用 Playwright/CDP 采集 `assets/*.png`。
3. `python tools/exhibition/materials/make_ppt.py`（生成 PPTX）与 `node tools/exhibition/materials/render-board.mjs`（生成 PDF/PNG）。
4. `node tools/exhibition/materials/make-video.mjs`（ffmpeg；需本机 ffmpeg 与 Microsoft YaHei）。

生成脚本依赖本机运行中的展览构建，不在 CI 中执行；本目录只保存最终素材与可编辑源文件。
