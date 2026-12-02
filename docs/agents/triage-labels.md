# GitHub Issue 标签表

只保留两类标签，够用即可，不再维护复杂的流程前缀。

## 状态标签（最多选 1 个）

| 标签 | 含义 |
| :--- | :--- |
| `ready-for-agent` | 边界明确，Agent 可直接认领实现 |
| `ready-for-human` | 需要本人操作（如 Figma Make 调优、找导师审核、实机扫码） |
| `blocked` | 被外部前置卡住，正文中需写明卡在哪里 |
| `superseded` | 已被新计划替代并关闭的历史工单 |

## 领域标签（按需选 1–2 个）

| 标签 | 适用范围 |
| :--- | :--- |
| `art` | Figma Make 视觉迭代、图标、插画、海报视觉 |
| `ui` | 前端页面、交互组件、样式与动画 |
| `demo` | 离线演示剧本、演示交互模式、一键重置与便携包 |
| `exhibition` | 展板、有声视频、作品集网页、彩排与布展材料 |
| `engineering` | 主进程能力、打包验收、视觉基线与仓库卫生 |
| `experiment` | 实验日志导出、真实 Provider 对比实验与图表分析 |
| `docs` | 计划文档、ADR、术语表与毕业论文 |

> 约定：关闭任何 Issue 时顺手移除 `ready-for-agent`、`ready-for-human` 与 `blocked`。
