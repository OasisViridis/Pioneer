# 2026-12 毕业设计展收尾与材料归档

> **状态：已结束并完成收尾归档（2026-12-15）**
> 全局排期见 [PLAN.md](../../PLAN.md)；里程碑状态见 [ROADMAP](../../themasterplan/ROADMAP.md)；构建形态决策见 [ADR-0001](../adr/0001-exhibition-offline-demo-mode.md)。
> **全新视觉基线**：2026-12-08 定稿的展览可交互 Demo 已正式采纳为 Pioneer 唯一视觉与交互基线，完整规范与 1440×900 权威截图见 [Pioneer V22](../design/pioneer-v22/README.md)。
> 早期 A1 展览草稿归档于 [exhibition-draft-1](../archive/exhibition-draft-1/)。

## 展览时间线（已完结）

- **2026-12-03 – 12-07**：离线可交互 Demo 开发、Figma Make V22 视觉重构、90×180 cm 展板合图与导师送审。
- **2026-12-08**：教研室打印展板；展览 Demo 完成最终视觉打磨（印章色更新为丁香灰紫 `#B4A6BF` + 深墨 `#2C3547` 文字，收紧三套主线任务与展台文案）并产出便携体验包。
- **2026-12-09 – 12-12**：现场布展、正式展览与评阅教师交叉盲评。
- **2026-12-15**：撤展收尾，正式采纳定稿展览 Demo 为 V22 全新视觉基线，补齐设计规范并转入 **M4 撤展转实装**。

## 四项展览交付归档

1. **离线可交互桌面 Demo（已升级为全新视觉基线）**：源码保留于 [apps/desktop/src/renderer/exhibition](../../apps/desktop/src/renderer/exhibition/)（由 `pnpm exhibition:verify` 保证与工程构建严格隔离）；其完整视觉规范、交互规格、迁移矩阵与最新截图见 [docs/design/pioneer-v22/](../design/pioneer-v22/README.md)。
2. **90×180 cm 学院模板展板（历史归档）**：
   - 送审版：[pioneer-2027-board](boards/pioneer-2027-board/README.md)（校模板页眉/页脚、正文 1520 mm、双二维码占位；不含个人信息）。
   - 无学院边框屏幕版：[pioneer-2027-screen](boards/pioneer-2027-screen/README.md)。
   - 原始设计存档：[exhibition-board-2026-12-05](../archive/exhibition-board-2026-12-05/README.md)。
   - *说明*：展板内置 `public/screens/` 截图采集于 2026-12-05 送审前（早于 12-08 丁香灰紫印章定稿），仅作印刷历史证据保留，**不再作为现行界面视觉参考**；现行权威截图见 [docs/design/pioneer-v22/screenshots/](../design/pioneer-v22/screenshots/)。
3. **1080p 无声演示视频**：已按无口语讲解、大号中文字幕口径交付并部署于展台与作品集链接（录屏脚本见 `tools/exhibition/materials/`）。
4. **作品集网页与双二维码**：已完成手机扫码实测与现场展示；个人隐私信息与真实评分码不入 Git 仓库。

## 隐私与隔离红线（持续有效）

- **作者姓名、学号、指导教师姓名、个人照片与真实评分码**严禁提交到 Git 仓库。
- 展览构建中的模拟执行器、预置剧本与展台控制按钮不得混入工程构建（Engineering Build）；M4 迁移仅采纳其视觉体系、组件结构与交互模式，并对接真实 Pi Harness。
