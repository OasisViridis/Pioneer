# Pioneer V22 · 深色模式设计规范

> **状态：正式补齐的深色主题设计规范（Issue #164；2026-12-24 同步实际落地边界）**
> **基准来源：** 延续 [DESIGN-SYSTEM.md §3.4](DESIGN-SYSTEM.md) 的受限终端暗色层 `#151A23`，配套运行时覆盖层 [dark-theme.css](../../../apps/desktop/src/renderer/styles/dark-theme.css)
> **默认值保证：** 默认主题保持浅色（`theme: 'light'` → `data-theme="light"`），浅色模式下所有 Token 与既有 4 份浅色 Windows 视觉回归基线保持零改动；**深色视觉基线仍待 #167 补齐**。

---

## 1. 设计原则与作用域边界

1. **继承终端暗色层，不另造一套世界观。** 以既有受限终端底色 `#151A23` 作为主画布，向更暗的 `#11161E` 收敛左侧轨道，向略亮的 `#1C222E` / `#232A38` 抬起卡片纸面与次级工具表面，维持与浅色暖纸墨相同的三层空间秩序。
2. **默认浅色，按需覆盖。** 深色色板仅在 `:root[data-theme='dark']` 下生效，集中放在独立样式表 `apps/desktop/src/renderer/styles/dark-theme.css`（紧随生成的 `tokens.css` 之后导入）。**严禁手改 `tokens.css` 或 `apps/desktop/src/renderer/exhibition/`。**
3. **单向跟随系统偏好。** 当偏好为 `'system'` 时跟随 `prefers-color-scheme: dark`；应用启动时由主进程（`#165`）同步原生窗口底色 `#151A23`，运行期主题切换与偏好持久化已落地（#164/#165，PR #166）。**冷启动首帧防浅色闪屏与深色视觉回归基线仍开放于 [#167](https://github.com/OasisViridis/Pioneer/issues/167)，未完成前不得写成已解决或已通过。**

---

## 2. 权威深色色板（`:root[data-theme='dark']`）

### 2.1 中性表面、文字与印章

| CSS 变量 | Hex | 角色说明 |
| --- | --- | --- |
| `--hazel-canvas` | `#151A23` | 应用主画布底色（承接 §3.4 终端暗色层） |
| `--hazel-surface` | `#1C222E` | 卡片、悬浮输入器、右侧检查器、设置面与弹窗底 |
| `--hazel-rail` | `#11161E` | 左侧工作区与线程侧栏底色 |
| `--hazel-tool-surface` | `#232A38` | 次级工具表面、标签底、代码块与进度轨道 |
| `--hazel-user-bubble` | `#272930` | 用户消息气泡底色 |
| `--hazel-ink` | `#E6E8EB` | 主正文、标题与强对比前景 |
| `--hazel-secondary` | `#9AA3AD` | 次级正文、时间戳与说明信息 |
| `--hazel-line` | `#2E3748` | 标准 1px 结构细边与分隔线 |
| `--hazel-silver-2` | `#252D3C` | 浅分隔与默认书封回退底 |
| `--hazel-control` | `#8B94A0` | 控件图标与悬停边框（非文本对比度 `5.19:1`） |
| `--hazel-navy` | `#DCE2EC` | 深色模式主按钮/胶囊底色与焦点外环（配 `--hazel-surface` 文字） |
| `--hazel-navy-deep` | `#EDF1F7` | 主按钮悬停底色 |
| `--hazel-seal` | `#B4A6BF` | 丁香灰紫印章基色（与浅色模式保持品牌统一） |
| `--hazel-seal-highlight` | `#C8BCD2` | 印章径向高光 |
| `--pioneer-seal-ink` | `#151A23` | 印章前景深墨文字（**硬性约束，见下**） |

> **丁香灰紫印章对比度约束**：浅色 `#E6E8EB` 文字在 `#B4A6BF` 上不满足 WCAG AA；深色模式下任何印章底（书封双字母、收件箱徽标等）**必须**使用 `--pioneer-seal-ink: #151A23` 深墨前景（主面 `7.60:1` AAA，高光区 `9.62:1` AAA）。

### 2.2 语义状态色

| 语义 | CSS 变量 | Hex | 用途 |
| --- | --- | --- | --- |
| 成功 / 通过 / 新增 | `--hazel-mint` / `--hazel-mint-2` / `--hazel-jade` | `#1C3027` / `#243D31` / `#1C3027` | 通过底、悬停态、Diff 新增底 |
| 成功文字 | `--hazel-success-ink` | `#9FD8B0` | 校验通过、新增行与提示符 |
| 警示 / 授权 / 暖底 | `--hazel-warm` / `--hazel-gold` / `--hazel-gold-soft` | `#2B241B` / `#B89D7A` / `#2E261C` | 权限卡边框、盾牌底与待授权条 |
| 警示文字梯度 | `--hazel-gold-ink` / `strong` / `chip` / `ui` | `#E3CCA8` / `#F0DCB9` / `#E6D0AC` / `#D9BC8E` | 暖金提示、徽标与图标文字 |
| 危险 / 拒绝 / 删除 | `--hazel-rose` | `#352026` | 拒绝与 Diff 删除浅底 |
| 危险文字与操作 | `--hazel-berry` / `--hazel-danger-ink` / `--hazel-danger` | `#F2A3AE` / `#F2A3A3` / `#E07A7A` | 拒绝强调、失败文字、危险操作边框 |
| 辅助灰蓝底 | `--hazel-slate` | `#212A39` | 中性高亮表面 |

### 2.3 四种暗色精装书封

深色模式下书封改为深色织物微光泽（`160deg` 顶部轻提 `rgb(255 255 255 / 7%)`、底部压深 `#0C1018`），保留细线内框与左侧书脊折痕，使用 `rgb(255 255 255 / 8%)` 内框与 `rgb(0 0 0 / 28%)` 书脊阴影。

| 类型 | 底色变量 / Hex | 墨色变量 / Hex | 对比度 |
| --- | --- | --- | --- |
| `code`（代码工程） | `--hazel-cover-blue` `#222D3C` | `--hazel-cover-blue-ink` `#DCE5F0` | `10.94:1` AAA |
| `doc`（研究文档） | `--hazel-cover-gold` `#312A20` | `--hazel-cover-gold-ink` `#E9DFCB` | `10.71:1` AAA |
| `map`（归档资料） | `--hazel-cover-mint` `#212F2A` | `--hazel-cover-mint-ink` `#D5E5DC` | `10.68:1` AAA |
| `image`（视觉与 Token） | `--hazel-cover-rose` `#352329` | `--hazel-cover-rose-ink` `#EEDAE0` | `11.06:1` AAA |

---

## 3. WCAG 2.2 对比度验证表（25 组核心配对 + 控件）

所有数值均通过 Node 实测，并由 `tests/design-sync/tokens.test.mjs` 解析运行时 `dark-theme.css` 自动断言（文本 ≥ `4.5:1`，非文本控件 ≥ `3.0:1`）。

| # | 前景 / 背景 | 色值 | 实测对比度 | 等级 |
| --- | --- | --- | --- | --- |
| 1 | `ink` / `surface` | `#E6E8EB` / `#1C222E` | `12.98:1` | AAA |
| 2 | `ink` / `canvas` | `#E6E8EB` / `#151A23` | `14.21:1` | AAA |
| 3 | `ink` / `rail` | `#E6E8EB` / `#11161E` | `14.78:1` | AAA |
| 4 | `ink` / `tool-surface` | `#E6E8EB` / `#232A38` | `11.72:1` | AAA |
| 5 | `ink` / `user-bubble` | `#E6E8EB` / `#272930` | `11.83:1` | AAA |
| 6 | `secondary` / `surface` | `#9AA3AD` / `#1C222E` | `6.24:1` | AA |
| 7 | `secondary` / `canvas` | `#9AA3AD` / `#151A23` | `6.82:1` | AA |
| 8 | `secondary` / `rail` | `#9AA3AD` / `#11161E` | `7.10:1` | AAA |
| 9 | `secondary` / `tool-surface` | `#9AA3AD` / `#232A38` | `5.63:1` | AA |
| 10 | `surface` / `navy` | `#1C222E` / `#DCE2EC` | `12.24:1` | AAA |
| 11 | `surface` / `navy-deep` | `#1C222E` / `#EDF1F7` | `14.06:1` | AAA |
| 12 | `pioneer-seal-ink` / `seal` | `#151A23` / `#B4A6BF` | `7.60:1` | AAA |
| 13 | `pioneer-seal-ink` / `seal-highlight` | `#151A23` / `#C8BCD2` | `9.62:1` | AAA |
| 14 | `success-ink` / `mint` | `#9FD8B0` / `#1C3027` | `8.61:1` | AAA |
| 15 | `success-ink` / `mint-2` | `#9FD8B0` / `#243D31` | `7.23:1` | AAA |
| 16 | `berry` / `rose` | `#F2A3AE` / `#352026` | `7.67:1` | AAA |
| 17 | `danger-ink` / `rose` | `#F2A3A3` / `#352026` | `7.61:1` | AAA |
| 18 | `gold-ink` / `gold-soft` | `#E3CCA8` / `#2E261C` | `9.55:1` | AAA |
| 19 | `gold-ink-strong` / `gold-soft` | `#F0DCB9` / `#2E261C` | `11.09:1` | AAA |
| 20 | `gold-ink-chip` / `gold-soft` | `#E6D0AC` / `#2E261C` | `9.92:1` | AAA |
| 21 | `gold-ink-ui` / `gold-soft` | `#D9BC8E` / `#2E261C` | `8.18:1` | AAA |
| 22 | `cover-blue-ink` / `cover-blue` | `#DCE5F0` / `#222D3C` | `10.94:1` | AAA |
| 23 | `cover-gold-ink` / `cover-gold` | `#E9DFCB` / `#312A20` | `10.71:1` | AAA |
| 24 | `cover-mint-ink` / `cover-mint` | `#D5E5DC` / `#212F2A` | `10.68:1` | AAA |
| 25 | `cover-rose-ink` / `cover-rose` | `#EEDAE0` / `#352329` | `11.06:1` | AAA |
| 控件 | `control` / `surface` | `#8B94A0` / `#1C222E` | `5.19:1` | AA（≥3:1 图标/边） |

---

## 4. 切换入口与持久化

- **设置页（外观与动效）**：`外观主题` 分段控件提供 `浅色` / `深色` / `跟随系统` 三档（`role="radiogroup"` 语义，持久化为 `preferences.theme`）。
- **命令面板（`Ctrl+K`）**：提供 `切换为深色模式`、`切换为浅色模式`、`主题跟随系统` 快捷命令，切换后弹出简短 Toast 提示。
- **重置偏好**：恢复默认 `theme: 'light'` 并立即切回浅色模式（`data-theme="light"`）。
