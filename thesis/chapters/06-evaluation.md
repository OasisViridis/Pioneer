# 第6章 测试与评估

> 本章初稿待后续展开。注意严格区分四类验证证据层级，不把 M1 原型测试混作 Electron 运行证明，所有数字注明对应提交或执行日期。

## 6.1 分层测试策略与质量门禁

<!-- 待写：design:check / lint / typecheck / Contract Tests / Prototype Tests (210) / Real E2E / Visual Regression / Packaged Acceptance -->

表: 表6-1 分层验证体系与证明边界对比表
| 验证层级 | 执行入口 | 测试对象与环境 | 证明边界 |
| :--- | :--- | :--- | :--- |
| 契约测试 | `pnpm test:contract` | 共享契约、IPC、权限、状态投影 | 逻辑与接口契约正确性，不含真实窗口 |
| 原型测试 | `pnpm test:prototype` | M1 冻结模拟器与探针（210 项） | 历史原型状态机基线，非 Electron 证明 |
| 真实 E2E | `pnpm test:e2e` | Playwright 驱动真实 Electron 进程 | 主进程—预加载—渲染层真实闭环 |
| 视觉与打包验收 | `pnpm test:visual` / `pnpm acceptance:packaged` | 1440/900/640 截图基线与独立 `.exe` | 视觉回归与打包冷启动只读运行 |

## 6.2 工程功能与安全边界验证结果

<!-- 待写：实跑 pnpm check 与 packaged acceptance 的具体日期、环境与通过情况 -->

## 6.3 同模型对照实验设计与评估（M5）

<!-- 待写：基于 docs/experiments/m5a/v1/ 冻结方案与 pnpm experiment:export 的对比实验设置与量化结果（上下文用量、完成率、端到端耗时） -->

## 6.4 局限性与效度威胁

<!-- 待写：实验样本量、Provider 条件、物理 200% DPI 与真机中文 IME 手感人工核查等局限 -->
