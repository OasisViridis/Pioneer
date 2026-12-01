# Triage 标签

Skills 使用五个 canonical triage roles。这个文件把这些 roles 映射到此 repo issue tracker 中实际使用的 label 字符串。

| Label in mattpocock/skills | Label in our tracker | Meaning                                  |
| -------------------------- | -------------------- | ---------------------------------------- |
| `needs-triage`             | `needs-triage`       | Maintainer needs to evaluate this issue  |
| `needs-info`               | `needs-info`         | Waiting on reporter for more information |
| `ready-for-agent`          | `ready-for-agent`    | Fully specified, ready for an AFK agent  |
| `ready-for-human`          | `ready-for-human`    | Requires human implementation            |
| `wontfix`                  | `wontfix`            | Will not be actioned                     |

当某个 skill 提到 role（例如 “apply the AFK-ready triage label”）时，使用此表中对应的 label 字符串。

补充约定：

- Issue 关闭时移除 `ready-for-agent` / `ready-for-human`，避免“已关闭但仍可领取”的查询噪声。
- `wayfinder:map`（#9）不是可领取执行票，不加 `ready-for-agent`。
- 设计/文档票不等于实现票；设计基线见 `docs/design/pioneer-v5/README.md`，实现差距见 `docs/design/pioneer-v5/IMPLEMENTATION-MATRIX.md`。
- 论文终稿、答辩、Windows 人工验收等包含人类签核的票，`ready-for-agent` 只表示自动化/整理部分可 AFK。

编辑右侧列，使其匹配你实际使用的 vocabulary。
