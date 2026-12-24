# Issue 书写与管理规范（GitHub）

所有可执行任务放在 GitHub Issues，用 `gh` CLI 操作。废除过去的 `#9` 总地图、`wayfinder:*` 标签与复杂的 `blocked_by` 依赖网；全局排期只看根目录 [PLAN.md](../../PLAN.md)。

## 标题与正文模板

- **标题格式**：`[M5] 一句话说清做什么`（只使用 `M3` / `M4` / `M5` / `M6` 阶段前缀）。
- **正文限制**：控制在 **25 行以内**，说具体动作，禁用“收口、收敛、闭环、对齐事实源”等八股措辞。固定 4 小节：

```markdown
## 目标
一句话说明做完后用户或评委能看到什么变化。

## 具体任务
- [ ] 具体可执行的动作 1
- [ ] 具体可执行的动作 2
- [ ] 具体可执行的动作 3

## 怎么验收
- 可运行的命令或实测结果

## 不做
- 明确写一条防发散边界（如：不接联网模型）
```

## 分组规则（Milestone + 极简标签）

- **4 个 Milestone**：
  - `M3 · 展览冲刺 (12.7)`（已完成归档）
  - `M4 · 实装与实验准备`（已完成归档，2026-12-15）
  - `M5 · 对比实验与论文`（当前活跃）
  - `M6 · 封版与答辩`（待开始）
- **标签**：见 [triage-labels.md](triage-labels.md)（领域标签 + 状态标签各选 1–2 个即可）。

## 常用 `gh` 命令

```powershell
# 查看当前开放工单
gh issue list --state open

# 创建工单（多行正文先写 UTF-8 文件再用 --body-file）
gh issue create --title "[M5] 示例标题" --body-file tmp/issue.md --milestone "M5 · 对比实验与论文" --label "ui,ready-for-agent"

# 关闭工单（关闭时去掉 ready-for-agent / ready-for-human）
gh issue close <number> --comment "已完成：<PR 或验证摘要>"
```
