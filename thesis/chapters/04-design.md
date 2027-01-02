# 第4章 系统设计

> 本章初稿待后续展开。建议对照 [Pioneer V22 设计基线](../../docs/design/pioneer-v22/README.md)、[DESIGN-SYSTEM.md](../../docs/design/pioneer-v22/DESIGN-SYSTEM.md) 与 [PRODUCT-SPEC.md](../../docs/design/pioneer-v22/PRODUCT-SPEC.md) 撰写，重点配齐 4 张核心图：三层总体架构图、V22 交互布局与检查器切换图、会话/权限状态机图、Harness 能力与安全边界图。

## 4.1 总体架构设计

<!-- 待写：交互系统层 / Harness 工程层 / Electron 安全宿主层三层架构及单向依赖契约 -->

![图4-1 系统总体架构图（占位）](assets/fig4-1-architecture.png)

## 4.2 模块化交互系统设计

<!-- 待写：284px 左侧分拣栏 + 书封首页 + 760px 对话流 + 悬浮输入器 + 右侧单一检查器 + 全局覆盖层 -->

## 4.3 Harness 工程与能力装配设计

<!-- 待写：上下文组装边界、只读工具白名单、单文件 edit_file 契约、event stream 流转 -->

## 4.4 会话数据模型与持久化设计

<!-- 待写：会话状态 v9（含 Triage 三态）、原子写队列与版本迁移策略 -->

## 4.5 安全与权限闸门设计

<!-- 待写：Sender Origin 校验、工作区路径遏制、编译期构建隔离（ADR-0001） -->
