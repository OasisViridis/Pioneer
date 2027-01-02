# 第5章 系统实现

> 本章初稿待后续展开。结合 `apps/desktop/src/` 真实代码、`tools/design-tokens.mjs`（72 项生产 Token）及 `tools/experiments/export-capture.mjs` 撰写。

## 5.1 工程组织与跨层构建链

<!-- 待写：pnpm workspace + Electron 44 + Electron Forge + Webpack + React 19 + TypeScript 6 严格模式 + Style Dictionary Token 构建 -->

代码清单: 代码清单 5-1 受限预加载门面类型定义示意（待替换为项目真实接口摘录）
```ts
export interface PioneerBridge {
  getCatalog(): Promise<CatalogSnapshot>;
  rescan(): Promise<CatalogSnapshot>;
  runThreadTurn(input: RunTurnInput): Promise<RunTurnAck>;
}
```

## 5.2 主进程与受控 IPC 通信实现

<!-- 待写：目录扫描、元数据清洗、原子会话存储（保存队列与关闭前保存屏障）、Sender 校验 -->

## 5.3 V22 渲染层与模块化检查器实现

<!-- 待写：72 项设计 Token、分拣侧栏、书封首页、760px 对话流、就地权限卡、单一检查器面板切换、中文 UI 与覆盖层 -->

## 5.4 智能体运行底座接入与受控工具执行

<!-- 待写：pi-agent-core / pi-ai 1.4.0 适配器、只读工具、单文件 edit_file 64 KiB 限制与真实 Diff 生成 -->

## 5.5 关键工程问题与解决

<!-- 待写：按“现象—原因—处理—验证”四段式写跨进程状态一致性、关闭前保存屏障、编译期演示隔离 -->
