# Pioneer V22 · 深色模式设计规范

> **状态：正式补齐的深色主题设计规范（Issue #164；2026-12-25 同步 Neutral Obsidian Palette C、冷启动首帧防闪屏与高对比度落地边界）**
> **基准来源：** 2026-12-25 经 PR #174 采纳的中性曜石黑 **Neutral Obsidian Palette C**（`#111113` canvas / `#18181B` surface / `#0B0B0C` rail / `#202024` tool-surface）；配套运行时覆盖层 [dark-theme.css](../../../apps/desktop/src/renderer/styles/dark-theme.css) 与 Windows 高对比度覆盖层 [forced-colors.css](../../../apps/desktop/src/renderer/styles/forced-colors.css)
> **默认值保证：** 默认主题保持浅色（`theme: 'light'` → `data-theme="light"`），浅色模式下所有 Token 与已审阅的 4 份浅色 Windows 视觉回归基线保持有效（PR #175 刷新）；**已审阅的深色视觉回归基线仍开放于 [#167](https://github.com/OasisViridis/Pioneer/issues/167)**。

---

## 1. 设计原则与作用域边界

1. **中性曜石黑 Palette C，延续终端暗色层家族。** 由 PR #174 采纳的 Palette C 以 `#111113` 作为主画布，`#0B0B0C` 收敛左侧轨道，向略亮的 `#18181B` 抬起卡片纸面，`#202024` 承载次级工具表面，维持与浅色暖纸墨相同的三层空间秩序，且不带冷蓝偏色。
2. **默认浅色，按需覆盖。** 深色色板仅在 `:root[data-theme='dark']` 下生效，集中放在独立样式表 `apps/desktop/src/renderer/styles/dark-theme.css`（紧随生成的 `tokens.css` 之后导入）；Windows 系统高对比度由独立 `forced-colors.css` 处理（PR #179）。**严禁手改 `tokens.css` 或 `apps/desktop/src/renderer/exhibition/`。**
3. **单向跟随系统偏好与冷启动首帧防浅色闪屏。** 当偏好为 `'system'` 时跟随 `prefers-color-scheme: dark`，运行期主题切换与偏好持久化已落地（#164/#165，PR #166）。**冷启动首帧防浅色闪屏已由 PR #174 落地**：主进程按解析后的主题同步原生 `backgroundColor`（深色 `#111113` / 浅色 `#F6F5F1`），通过 preload 参数 `--pioneer-initial-theme=` 在首帧前写入 `data-theme` 与 `color-scheme`，并配合 `index.html` 中零特异性 first-paint CSS 在渲染前确定主题；**已审阅的深色视觉回归基线仍开放于 [#167](https://github.com/OasisViridis/Pioneer/issues/167)，补齐前不得写成已通过。**

---

## 2. 权威深色色板（`:root[data-theme='dark']`）

### 2.1 中性表面、文字与印章

| CSS 变量 | Hex | 角色说明 |
| --- | --- | --- |
| `--hazel-canvas` | `#111113` | 应用主画布底色（纯中性曜石黑，零冷蓝偏色） |
| `--hazel-surface` | `#18181B` | 卡片、悬浮输入器、右侧检查器、设置面与弹窗底 |
| `--hazel-rail` | `#0B0B0C` | 左侧工作区与线程侧栏底色 |
| `--hazel-tool-surface` | `#202024` | 次级工具表面、标签底、代码块与进度轨道 |
| `--hazel-user-bubble` | `#242428` | 用户消息气泡底色 |
| `--hazel-ink` | `#ECECEF` | 主正文、标题与强对比前景 |
| `--hazel-secondary` | `#9A9AA2` | 次级正文、时间戳与说明信息 |
| `--hazel-line` | `#2A2A2F` | 标准 1px 结构细边与分隔线 |
| `--hazel-silver-2` | `#1D1D21` | 浅分隔与默认书封回退底 |
| `--hazel-control` | `#888891` | 控件图标与悬停边框（非文本对比度 `5.04:1`） |
| `--hazel-navy` | `#E4E4E8` | 深色模式主按钮/胶囊底色与焦点外环（配 `--hazel-surface` 文字） |
| `--hazel-navy-deep` | `#F4F4F6` | 主按钮悬停底色 |
| `--hazel-seal` | `#B4A6BF` | 丁香灰紫印章基色（与浅色模式保持品牌统一） |
| `--hazel-seal-highlight` | `#C8BCD2` | 印章径向高光 |
| `--pioneer-seal-ink` | `#111113` | 印章前景深墨文字（**硬性约束，见下**） |

> **丁香灰紫印章对比度约束**：浅色 `#ECECEF` 文字在 `#B4A6BF` 上不满足 WCAG AA；深色模式下任何印章底（书封双字母、收件箱徽标等）**必须**使用 `--pioneer-seal-ink: #111113` 深墨前景（主面 `8.22:1` AAA，高光区 `10.40:1` AAA）。

### 2.2 语义状态色

| 语义 | CSS 变量 | Hex | 用途 |
| --- | --- | --- | --- |
| 成功 / 通过 / 新增 | `--hazel-mint` / `--hazel-mint-2` / `--hazel-jade` | `#1C3027` / `#243D31` / `#1C3027` | 通过底、悬停态、Diff 新增底 |
| 成功文字 | `--hazel-success-ink` | `#9FD8B0` | 校验通过、新增行与提示符 |
| 警示 / 授权 / 暖底 | `--hazel-warm` / `--hazel-gold` / `--hazel-gold-soft` | `#2B241B` / `#B89D7A` / `#2E261C` | 权限卡边框、盾牌底与待授权条 |
| 警示文字梯度 | `--hazel-gold-ink` / `strong` / `chip` / `ui` | `#E3CCA8` / `#F0DCB9` / `#E6D0AC` / `#D9BC8E` | 暖金提示、徽标与图标文字 |
| 危险 / 拒绝 / 删除 | `--hazel-rose` | `#352026` | 拒绝与 Diff 删除浅底 |
| 危险文字与操作 | `--hazel-berry` / `--hazel-danger-ink` / `--hazel-danger` | `#F2A3AE` / `#F2A3A3` / `#E07A7A` | 拒绝强调、失败文字、危险操作边框 |
| 辅助中性高亮底 | `--hazel-slate` | `#1F1F24` | 中性高亮表面 |

### 2.3 四种暗色精装书封

深色模式下书封改为深色织物微光泽（`160deg` 顶部轻提 `rgb(255 255 255 / 7%)`、底部压深 `#09090B`），保留细线内框与左侧书脊折痕，使用 `rgb(255 255 255 / 8%)` 内框与 `rgb(0 0 0 / 28%)` 书脊阴影。

| 类型 | 底色变量 / Hex | 墨色变量 / Hex | 对比度 |
| --- | --- | --- | --- |
| `code`（代码工程） | `--hazel-cover-blue` `#202833` | `--hazel-cover-blue-ink` `#DCE5F0` | `11.69:1` AAA |
| `doc`（研究文档） | `--hazel-cover-gold` `#2D261D` | `--hazel-cover-gold-ink` `#E9DFCB` | `11.29:1` AAA |
| `map`（归档资料） | `--hazel-cover-mint` `#1D2A24` | `--hazel-cover-mint-ink` `#D5E5DC` | `11.41:1` AAA |
| `image`（视觉与 Token） | `--hazel-cover-rose` `#302026` | `--hazel-cover-rose-ink` `#EEDAE0` | `11.57:1` AAA |

---

## 3. WCAG 2.2 对比度验证表（25 组核心配对 + 控件）

所有数值均通过 Node 实测，并由 `tests/design-sync/tokens.test.mjs` 解析运行时 `dark-theme.css` 自动断言（文本 ≥ `4.5:1`，非文本控件 ≥ `3.0:1`）。

| # | 前景 / 背景 | 色值 | 实测对比度 | 等级 |
| --- | --- | --- | --- | --- |
| 1 | `ink` / `surface` | `#ECECEF` / `#18181B` | `15.03:1` | AAA |
| 2 | `ink` / `canvas` | `#ECECEF` / `#111113` | `16.00:1` | AAA |
| 3 | `ink` / `rail` | `#ECECEF` / `#0B0B0C` | `16.69:1` | AAA |
| 4 | `ink` / `tool-surface` | `#ECECEF` / `#202024` | `13.77:1` | AAA |
| 5 | `ink` / `user-bubble` | `#ECECEF` / `#242428` | `13.12:1` | AAA |
| 6 | `secondary` / `surface` | `#9A9AA2` / `#18181B` | `6.34:1` | AA |
| 7 | `secondary` / `canvas` | `#9A9AA2` / `#111113` | `6.75:1` | AA |
| 8 | `secondary` / `rail` | `#9A9AA2` / `#0B0B0C` | `7.04:1` | AAA |
| 9 | `secondary` / `tool-surface` | `#9A9AA2` / `#202024` | `5.81:1` | AA |
| 10 | `surface` / `navy` | `#18181B` / `#E4E4E8` | `13.97:1` | AAA |
| 11 | `surface` / `navy-deep` | `#18181B` / `#F4F4F6` | `16.13:1` | AAA |
| 12 | `pioneer-seal-ink` / `seal` | `#111113` / `#B4A6BF` | `8.22:1` | AAA |
| 13 | `pioneer-seal-ink` / `seal-highlight` | `#111113` / `#C8BCD2` | `10.40:1` | AAA |
| 14 | `success-ink` / `mint` | `#9FD8B0` / `#1C3027` | `8.61:1` | AAA |
| 15 | `success-ink` / `mint-2` | `#9FD8B0` / `#243D31` | `7.23:1` | AAA |
| 16 | `berry` / `rose` | `#F2A3AE` / `#352026` | `7.67:1` | AAA |
| 17 | `danger-ink` / `rose` | `#F2A3A3` / `#352026` | `7.61:1` | AAA |
| 18 | `gold-ink` / `gold-soft` | `#E3CCA8` / `#2E261C` | `9.55:1` | AAA |
| 19 | `gold-ink-strong` / `gold-soft` | `#F0DCB9` / `#2E261C` | `11.09:1` | AAA |
| 20 | `gold-ink-chip` / `gold-soft` | `#E6D0AC` / `#2E261C` | `9.92:1` | AAA |
| 21 | `gold-ink-ui` / `gold-soft` | `#D9BC8E` / `#2E261C` | `8.18:1` | AAA |
| 22 | `cover-blue-ink` / `cover-blue` | `#DCE5F0` / `#202833` | `11.69:1` | AAA |
| 23 | `cover-gold-ink` / `cover-gold` | `#E9DFCB` / `#2D261D` | `11.29:1` | AAA |
| 24 | `cover-mint-ink` / `cover-mint` | `#D5E5DC` / `#1D2A24` | `11.41:1` | AAA |
| 25 | `cover-rose-ink` / `cover-rose` | `#EEDAE0` / `#302026` | `11.57:1` | AAA |
| 控件 | `control` / `surface` | `#888891` / `#18181B` | `5.04:1` | AA（≥3:1 图标/边） |

---

## 4. 切换入口与持久化

- **设置页（外观与动效）**：`外观主题` 分段控件提供 `浅色` / `深色` / `跟随系统` 三档（`role="radiogroup"` 语义，持久化为 `preferences.theme`）。
- **命令面板（`Ctrl+K`）**：提供 `切换为深色模式`、`切换为浅色模式`、`主题跟随系统` 快捷命令，切换后弹出简短 Toast 提示。
- **重置偏好**：恢复默认 `theme: 'light'` 并立即切回浅色模式（`data-theme="light"`）。
