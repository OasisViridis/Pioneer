# ADR-0002 · 扁平化开发计划与 Issue 治理

- Status: accepted
- Date: 2026-12-03

## Context

此前仓库同时存在 GitHub `#9` 总地图、`ROADMAP.md`、`docs/plans/` 多份长计划、`docs/specs/` 长规格与 `IMPLEMENTATION-MATRIX.md` 六处进度来源，且混用 `M1–M6`、旧 `P0–P5` 和 v5 `P0–P4` 三套阶段编号，外加多跳 `blocked_by` 依赖网，导致人和 Agent 都难以判断下一步做什么。

## Decision

1. **唯一计划入口**：根目录 [PLAN.md](../../PLAN.md) 是全仓唯一高屋建瓴的开发计划；`themasterplan/ROADMAP.md` 仅精简保留 M1–M6 官方状态表以满足仓库门禁；历史计划、旧规格与旧版展览草稿统一归档到 `docs/archive/`。
2. **单一阶段编号**：全仓只用 `M1–M6` 一套阶段编号，彻底废除 `P0–P5`。
3. **扁平化 Issue**：废除 `#9` 手工总地图、`wayfinder:*` 体系与复杂 `blocked_by` 依赖网。所有活跃 GitHub Issue 控制在 25 行以内，只写「目标 / 具体任务 / 怎么验收 / 不做」四段，仅通过 `M3–M6` Milestone 和极简标签分类。

## Consequences

- 新建或修改开发计划只需同步 `PLAN.md` 与对应 Issue，不再多处抄写版本号、Commit SHA 或测试数量。
- 旧的开放 Issue 统一标为 `superseded` 关闭，以一批干净的新 Issue 重新对齐当前目标。
