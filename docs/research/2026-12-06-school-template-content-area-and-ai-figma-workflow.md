# 学校模板预留区与 Figma→AI 拼版流程评审

> 日期：2026-12-06
> 范围：操作逻辑评审与本地测量，不替代打印店验收。本文回答“模板中间预留区在哪里、当前 HTML 布局是否匹配、按什么顺序导出到 Figma 并拼回学校 `.ai` 模板”。
> 方法：只读解析 `tmp/2027届设计作品展 展板尺寸900_1800.zip` 内的 `.ai` 与整版 JPG；用 PyMuPDF/Pillow 测量；检查 `pioneer-2027-board` 源码；用 Chromium 生成正文 PDF，再用 PyMuPDF 合成验证。未在 Figma 内导出最终矢量，未安装 Illustrator。
> 证据分级：**强** = 本地文件/可复核测量；**中** = 厂商官方文档（未逐条抓取）；**未验证** = 仅推断。

## 结论摘要

- **模板中间预留区（名义）**：`x=0, y=180 mm, w=900 mm, h=1520 mm`。整版 JPG 的白色正文区实测为 `180.14–1699.10 mm`；`.ai` 矢量页眉内容到 `180.31 mm`，页脚内容从 `1700.00 mm` 开始。当前 HTML 正文高度正好是 `200 + 406 + 310 + 340 + 264 = 1520 mm`，与模板预留区匹配，不需要重排章节高度。
- **操作逻辑总体成立，但必须只导出正文**：最终 `.ai` 已自带矢量页眉/页脚，若把 HTML 的 900×1800 整版（含校页眉/页脚 JPG）导入 Figma 再拼回模板，会重复页眉/页脚并栅格化模板。正确做法是导出 `900×1520` 的正文，放在模板 `(0,180) mm`。
- **本机没有 Illustrator**：不能安全地本地另存 `.ai`。已生成 body-only 模式、正文 PDF 和“模板 + 正文”的合成 PDF 证明；最终 `.ai` 需在 Illustrator 中放置正文矢量并另存，或直接把合成 PDF 交打印店。
- **Chromium PDF 不是最终矢量源**：正文 PDF 的文本仍是 Type3（157 个文本块中大量匿名 Type3），适合做版式证明；最终正文矢量应从 Figma 导出 PDF/SVG，再拼入模板。

## 1. 模板事实

### 1.1 源文件

| 文件 | 事实 |
| --- | --- |
| `tmp/2027届设计作品展 展板尺寸900_1800.zip` | 72,205,076 字节；含整版 JPG 与 `.ai` |
| `tmp/school-template/school-template.jpg` | 17,559,676 字节；10,630×21,260 px；300 dpi（10,630 / 900 mm ≈ 11.811 px/mm） |
| `tmp/school-template/school-template.ai` | 57,989,877 字节；PDF 1.6；1 页；900×1800 mm；Adobe Illustrator 29.0 (Macintosh)；0 个文本 span；111 个矢量绘图；1 个页面图片对象 |

`.ai` 的页眉/页脚是矢量绘图加图片组合，正文区没有文字对象。因此最终拼版应保留模板页眉/页脚，正文以 PDF/SVG 叠在中间。

### 1.2 中间预留区

| 测量对象 | 结果 |
| --- | --- |
| 整版 JPG 页眉结束 | 第 266 px（1/8 采样）≈ **180.14 mm** |
| 整版 JPG 白色正文区 | **180.14–1699.10 mm**，高 ≈ **1518.96 mm**；横向全宽 900 mm 均为白色 |
| `.ai` 页眉绘图并集下边界 | **180.31 mm** |
| `.ai` 页脚绘图并集上边界 | **1700.00 mm** |
| 名义预留区 | `x=0, y=180 mm, w=900 mm, h=1520 mm` |
| 当前 HTML 正文 | `hero 200 + 01 406 + 02 310 + 03 340 + 04/05 264 = 1520 mm` |

结论：当前正文高度与模板名义预留区一致。JPG 的 1518.96 mm 与名义 1520 mm 的差异来自页眉/页脚边缘抗锯齿；`.ai` 的页脚矢量从 1700.00 mm 开始，正文放在 `y=180, h=1520` 正好结束在页脚上边缘。若要求绝对不压页眉，可把正文放在 `y=180.31, h=1519.69`，缩放差 0.02%，肉眼不可见。

### 1.3 坐标换算

| 语境 | 正文矩形 |
| --- | --- |
| mm（左上原点） | `(0, 180, 900, 1520)` |
| PDF pt（左下原点） | `x=0, y=100 mm=283.465 pt, w=2551.18 pt, h=4308.66 pt` |
| PyMuPDF（左上原点） | `Rect(0, 510.236, 2551.18, 4818.897)` |
| Figma 打印帧（72 dpi） | `2551.18 × 4308.66 px` |
| 从 HTML 900×1520 px 导入 Figma 后 | 等比放大 `2.834645669×` |

整版仍是 `900×1800 mm = 2551.18×5102.36 pt`；页脚在 PDF 左下坐标的 `y=100–283.465 pt` 区间。

## 2. 当前 HTML 布局与改动

### 2.1 结构

`pioneer-2027-board/src/App.tsx` 的 `Board` 由三部分组成：

- `SchoolHeader`：180 mm，校模板页眉 JPG；
- `.board-body`：1520 mm，内含 hero 200、01 406、02 310、03 340、04/05 264；
- `SchoolFooter`：100 mm，校模板页脚 JPG。

整版 `?export=1` 为 900×1800 px（1 px = 1 mm），打印 CSS 再乘 3.7795（96 dpi）。

### 2.2 body-only 模式

新增 `?body=1`：

- `App.tsx`：解析 `body` 参数；`Board` 接收 `bodyOnly`，为真时不渲染 `SchoolHeader`/`SchoolFooter`；
- `board.css`：`.export-root.body-export{width:900px;height:1520px}`、`.board.body-only{height:1520px}`；
- `?export=1` 仍输出完整 900×1800，`?body=1` 输出 900×1520 正文。

### 2.3 本地验证

用 Playwright 在 900×1520 视口打开 `?body=1`：

- `.export-root`/`.board`/`.board-body` 均为 `900×1520`；
- 无 `.school-header`/`.school-footer`；
- 9 张正文图片全部加载，字体加载；
- 截图见 `tmp/figma-import/body-mode.png`。

用 Chromium 生成 `tmp/figma-import/body-900x1520.pdf`（900.26×1520.44 mm，Chromium 取整），再用 PyMuPDF 放到模板 `(0,180,900,1520)` mm，得到 `tmp/figma-import/pioneer-board-template-composed.pdf`：

- 1 页，900×1800 mm；
- 56 个文本块、255 个矢量绘图；
- 模板页眉/页脚完整，正文无重复页眉/页脚；
- 预览见 `tmp/figma-import/composed-preview.png`。

这份合成 PDF 是**版式证明**，不是最终可编辑矢量：正文文本来自 Chromium，Type3 占比较高。

## 3. 操作逻辑评审

### 3.1 成立的部分

1. 先量模板预留区，再改 HTML：正确。模板正文区就是 `(0,180,900,1520)` mm。
2. 用 HTML 作为可编辑源：正确。当前正文高度已匹配，不需要改章节高度。
3. 导出到 Figma 再取矢量：方向正确。Figma 适合改文字/图层，导出 PDF/SVG 后可拼回模板。
4. 最终保留学校模板页眉/页脚：正确。不要把校模板页眉/页脚再作为正文的一部分导入。

### 3.2 需要修正

| 原逻辑 | 问题 | 修正 |
| --- | --- | --- |
| 把 900×1800 整版导入 Figma，再拼回 `.ai` | 会重复页眉/页脚，并把模板矢量页眉/页脚变成图片 | 只导入/导出 `?body=1` 的 900×1520 正文 |
| 用 HTML 的校页眉/页脚图作为最终边框 | 模板 `.ai` 已有矢量页眉/页脚，分辨率更高 | 最终 `.ai` 保留模板页眉/页脚；HTML 页眉/页脚只用于独立预览 |
| 直接把 Chromium PDF 当最终矢量 | 文本是 Type3，中文映射不可靠 | 最终正文从 Figma 导出 PDF/SVG；Chromium PDF 只做版式证明 |
| 直接在 `.ai` 上叠加并保存 | 本机无 Illustrator；PDF 库保存会丢 `.ai` 私有数据 | 用 Illustrator 打开模板并置入正文另存；或用 PyMuPDF 生成打印 PDF，不覆盖原 `.ai` |
| 认为 ZIP 拖进 html.to.design 插件就能跑 React | 实测插件 File 导入只得到 1100×208 空壳，未执行 React | 用浏览器扩展抓渲染后的 `?body=1` 页面，或自写插件 |
| 正文背景透明/被模板白底覆盖 | 模板中间是白色；正文需要自带米色渐变背景 | 正文 Frame 必须有背景填充并 `overflow:hidden` |

### 3.3 推荐顺序

1. 打开 `http://127.0.0.1:5173/?body=1`（900×1520，正文，无校页眉/页脚）。
2. 用 html.to.design 浏览器扩展抓整页 → 粘贴到 Figma；顶层 Frame 应为 900×1520。
3. 选中 Frame，按 `K`，宽度改 `2551`（或缩放 283.46%），得到约 `2551×4309 px`。
4. 在 Figma 内改文字/图层；完成后选中正文 Frame，Export → **PDF 1x**（或 SVG）。
5. 拼回模板：
   - **Illustrator 路线（最终 `.ai`）**：打开 `school-template.ai`，置入正文 PDF/SVG，位置 `x=0, y=180 mm`（若以左下为原点则 `y=100 mm`），尺寸 `900×1520 mm`；正文置于页眉/页脚下方或精确 `y=180.31`；另存为新 `.ai`。
   - **本机 PDF 路线（打印稿）**：运行 `python tmp/figma-import/compose-body-into-ai.py --body <Figma导出的正文.pdf> --out <输出.pdf>`；脚本把正文放在 `(0,180,900,1520)` mm，保留模板矢量页眉/页脚。
6. 验证：页面 900×1800 mm；页眉/页脚未重复；正文四边无裁切；二维码实扫；打印小样。

## 4. 拼回 `.ai` 的具体方法

### 4.1 Illustrator 路线

1. 用 Illustrator 打开学校 `.ai`（900×1800 mm）。
2. `File → Place` 选择 Figma 导出的正文 PDF/SVG；不要嵌入整版 900×1800。
3. 在 Transform 面板设置：`X=0 mm`，`Y=180 mm`（左上原点）或 `Y=100 mm`（左下原点），`W=900 mm`，`H=1520 mm`。
4. 若正文与页眉有 0.3 mm 重叠，把正文放到 `Y=180.31 mm, H=1519.69 mm`，或把正文层置于页眉/页脚层下方。
5. `File → Save As` 新 `.ai`；保留原模板不动。

### 4.2 本机 PDF 合成路线

脚本：`tmp/figma-import/compose-body-into-ai.py`

```powershell
python tmp/figma-import/compose-body-into-ai.py `
  --template tmp/school-template/school-template.ai `
  --body <Figma导出的正文.pdf> `
  --out tmp/figma-import/pioneer-board-template-composed.pdf
```

默认参数：`x=0, y=180, width=900, height=1520` mm；`keep_proportion=True`。输出是 PDF，不是 `.ai`；可用 Illustrator 打开后另存 `.ai`。

### 4.3 坐标与层级

- 正文左上原点：`(0, 180)` mm。
- PDF 左下原点：`(0, 283.465)` pt，宽 `2551.18` pt，高 `4308.66` pt。
- PyMuPDF：`Rect(0, 510.236, 2551.18, 4818.897)`。
- 层级：正文在模板页眉/页脚之下最稳；若用 PyMuPDF 叠加，正文在页眉/页脚之上，建议用 `y=180.31, h=1519.69` 避免压住页眉底边。

## 5. 风险与边界

| 风险 | 表现 | 缓解 |
| --- | --- | --- |
| Figma 导出效果丢失 | CSS 混合模式、遮罩、SVG 滤镜可能被栅格化或丢弃 | 导出后逐层检查；装饰层可单独栅格化，文字/结构保持矢量 |
| 字体 | Figma 缺失字体替换；PDF 未嵌入 | 导入前确认 Anton/Inter/Space Mono/Noto Sans SC；导出 PDF 检查字体 |
| 文本 Type3 | Chromium PDF 中文抽取乱码 | 不用 Chromium PDF 做最终可编辑源；用 Figma 导出并检查文本 |
| 图片分辨率 | 截图 55–94 dpi；Figma 4096 上限 | 打印小样；必要时替换更高分辨率截图；校页眉/页脚用模板矢量 |
| `.ai` 私有数据 | 用 PDF 库保存会丢 Illustrator 图层/私有数据 | 不覆盖原 `.ai`；最终 `.ai` 在 Illustrator 中另存 |
| 打印权威 | 新合成未打样 | 现有 PDF 仍是送审权威；新文件需并排比对 + 打样 |
| 个人信息 | 姓名/学号/照片/真实二维码 | 只用去标识版本进 Figma；最终个人信息在本地 `private/` 流程填写 |

## 6. 本次已完成/未完成

已完成：

- 解析学校 `.ai` 与整版 JPG，得到预留区 `(0,180,900,1520)` mm；
- 新增 `?body=1` 正文模式，验证 900×1520、9 图、无页眉/页脚；
- 生成正文 PDF `tmp/figma-import/body-900x1520.pdf`；
- 生成“模板 + 正文”合成 PDF `tmp/figma-import/pioneer-board-template-composed.pdf`；
- 提供可复用合成脚本 `tmp/figma-import/compose-body-into-ai.py`。

未完成（需要 Figma/Illustrator 交互）：

- 在 Figma 内导出最终正文矢量 PDF/SVG；
- 在 Illustrator 中把正文置入模板并另存新 `.ai`（本机未安装 Illustrator）。

## 7. 一手来源

- 本地 `.ai`：`tmp/school-template/school-template.ai`（PyMuPDF 读取：PDF 1.6、1 页、900×1800 mm、111 drawings、0 text spans）。
- 本地整版 JPG：`tmp/school-template/school-template.jpg`（Pillow 读取：10,630×21,260 px，300 dpi）。
- 当前展板源码：`docs/exhibition/boards/pioneer-2027-board/src/App.tsx`、`src/board.css`。
- 当前展板 README：`docs/exhibition/boards/pioneer-2027-board/README.md`。
- 之前的研究：`docs/research/2026-12-06-exhibition-board-to-figma.md`。
- 合成验证：`tmp/figma-import/body-mode.png`、`tmp/figma-import/composed-preview.png`。
- 厂商文档（中，未逐条抓取）：Figma Export（PDF/SVG）、Adobe Illustrator 打开/置入 PDF/SVG、PyMuPDF `show_pdf_page`。
