# 毕业展板转可编辑 Figma 文件：一手来源与本地证据调查

> 日期：2026-12-06
> 范围：研究输入，不是实现证据。本文只回答“当前送审展板有没有途径转成可编辑 Figma 文件、各路线边界是什么”，不认证任何转换结果，也不替代打印稿验收。
> 方法：只读检查仓库源文件、PDF 原始结构、归档 ZIP 与旧插件；核对 Figma 官方帮助/开发者文档、pdf.to.design 与 html.to.design 官方文档、Anima/Builder/Locofy/Adobe/Inkscape 官方文档。未安装或运行 Figma 插件，未上传 PDF，未修改 Figma，未做端到端转换。
> 证据分级：**强** = 官方文档 + 本地可复核数据；**中** = 厂商官方文档/官方帮助（未本地实测）；**弱** = 第三方文章/社区/营销页；**未验证** = 只有推断，没有一手依据。

## 结论摘要

**首选路线是把当前 React 源码作为“网页”导入 Figma，而不是导入成品 PDF。** 具体做法是在本地启动展板，用 `?export=1` 让页面以 900×1800 px 原尺寸渲染，再用 html.to.design 的浏览器扩展/File 导入得到以 DOM 为骨架的可编辑图层；导入后把 900×1800 px 的顶层 Frame 等比放大 **2.8346 倍**到约 2551×5102 px（Figma 的 72 dpi 打印惯例），并关闭 Auto Layout。这样文本最可能是真文本，代价是 CSS 滤镜、混合模式、遮罩和 4096 px 图片上限会造成一定损失。

**PDF 路线最快，但不能假定文本可编辑。** 本仓库的 `pioneer-board-900x1800.pdf` 是 Chromium/Skia 单页 PDF；本地结构显示 168 个文本 span 中有 140 个使用匿名 Type3 字形，中文文本抽取已经出现乱码，且 PDF 内没有以 `Inter`/`Noto Sans SC` 命名的字体。pdf.to.design 的“Editable layers”在厂商文档中承诺文本可编辑，但对这种 Type3 密集的打印 PDF 的实际效果未验证；更稳妥的定位是“视觉底稿/对位层”，不要把它当作可直接改字的最终文件。

**自写 Figma 插件是唯一完全本地可控、可精确生成原生 Frame/Text/Image/Vector 的路线，但成本最高。** `figma-bridge/` 的 manifest/code/ui 可以作为骨架，但它面向 Wonderwall-Pi 旧设计，硬编码颜色、Inter 字体和 1440×900 画布，不能直接生成当前展板。若要做，需要重新表达版式、平铺 10630 px 的校模板页眉/页脚、并把 CSS/SVG 滤镜近似或栅格化。

**Figma Make / Code Layers 不是“把仓库变成 Figma Design 图层”的路线。** `.figma/make` 只是让 Make/Code Layers 安装依赖、启动预览、构建部署的配置；Git 导入得到的是 Make 文件或 Code Layer（运行中的代码），不是 Design 图层。Make 的“Copy designs”可以把预览快照粘贴成 Design 图层，但它不与 Make 文件联动，且需要付费计划、预览缩放也要另行处理。

**原生导入不支持 PDF/HTML。** Figma 文件浏览器支持 `.fig`、`.sketch`、`.jam`、`.deck`、`.buzz`、`.site`、`.make`、PNG/JPG、PPTX；PDF 和 HTML 都不在列表内。SVG 可以拖入画布并转为可编辑矢量层，但“SVG 里的文字是否保留为可编辑文本”没有官方保证。

**打印边界：** 12/7 送审的打印权威仍是现有 PDF，不要把未经打样比对的 Figma 导出直接替换最终打印稿。Figma 文件更适合作为可编辑副本/后续版本；最终打印若要含姓名、学号、导师、个人照片和真实二维码，建议仍在本地 `private/` 流程完成，避免把个人信息交给第三方转换 API 或 Figma 云端。

## 1. 当前展板事实

### 1.1 源文件与产物

| 项目 | 事实 | 证据 |
| --- | --- | --- |
| 送审版目录 | `docs/exhibition/boards/pioneer-2027-board/` | [展板 README](../exhibition/boards/pioneer-2027-board/README.md) |
| 画布 | 900×1800 mm 单页；CSS 仍以 900×1800 px 排版，约定 **1 px = 1 mm** | [board.css](../exhibition/boards/pioneer-2027-board/src/board.css) 第 1 行；[App.tsx](../exhibition/boards/pioneer-2027-board/src/App.tsx) 第 7–8 行 |
| 打印缩放 | `@media print` 把 `.export-root` 缩放 `3.7795275591`（96/25.4），`@page` 为 `900mm 1800mm` | [board.css](../exhibition/boards/pioneer-2027-board/src/board.css) 第 16–21 行 |
| 章节结构 | 页眉 180 mm；正文 1520 mm，其中 01=406、02=310、03=340、04/05=264；页脚 100 mm | [board.css](../exhibition/boards/pioneer-2027-board/src/board.css) 第 4–7 行；[App.tsx](../exhibition/boards/pioneer-2027-board/src/App.tsx) 第 305、347、388、438 行 |
| PDF | `pioneer-board-900x1800.pdf`，20,107,246 字节，单页 | 本地文件；PyMuPDF 结构检查 |
| 预览 | `pioneer-board-preview.jpg`，1800×3600（2×） | [展板 README](../exhibition/boards/pioneer-2027-board/README.md) |
| 构建 | Vite + React 19；Playwright/Chromium `page.pdf({ width: '900mm', height: '1800mm' })`；预览 `deviceScaleFactor: 2` | [package.json](../exhibition/boards/pioneer-2027-board/package.json)；[render-board.mjs](../exhibition/boards/pioneer-2027-board/render-board.mjs) 第 97–119 行 |
| PDF 生成器 | Producer 为 `Skia/PDF m151`，Creator 为 `Chromium`；证明是 Chromium print-to-PDF，不是 Illustrator/InDesign 导出 | PDF 元数据；`render-board.mjs` |
| 个人信息 | 默认不填入；`--name`、`--studentId`、`--advisor`、`--photo`、`--scoreQr`、`--workQr` 只在本地 `private/` 输出 | [render-board.mjs](../exhibition/boards/pioneer-2027-board/render-board.mjs) 第 27–56 行；[展板 README](../exhibition/boards/pioneer-2027-board/README.md) 第 45–64 行 |
| 二维码 | 仓库内 PDF/预览使用 SVG 占位，不是可扫码真实码 | [App.tsx](../exhibition/boards/pioneer-2027-board/src/App.tsx) 第 171–185 行；[展板 README](../exhibition/boards/pioneer-2027-board/README.md) 第 103–105 行 |

### 1.2 尺寸换算（必须区分 96 dpi 与 72 dpi）

| 单位/语境 | 宽 | 高 | 说明 |
| --- | --- | --- | --- |
| 名义尺寸 | 900 mm | 1800 mm | 90×180 cm |
| CSS px（96 dpi） | 3401.5748 px | 6803.1496 px | `mm ÷ 25.4 × 96`；Chromium 打印 CSS 使用这个比例 |
| PDF pt（72 pt/in） | 2551.1811 pt | 5102.3622 pt | `mm ÷ 25.4 × 72`；PDF 的实际页面单位 |
| 实际 PDF MediaBox | 2550.96 pt | 5101.9199 pt | 换算约 899.922×1799.844 mm；比名义尺寸短约 0.078/0.156 mm，属 Chromium 取整误差 |
| Figma 打印帧（按 72 px/in） | 2550.96–2551.18 px | 5101.92–5102.36 px | Figma 的 PDF 导出只支持 1x、图像默认 72 DPI；打印社区按 72 px/in 建帧。建议先以 2550.96×5101.92 对齐 PDF，再实测导出 |
| 展板源 CSS 画布 | 900 px | 1800 px | 源码约定 1 px = 1 mm；导入 Figma 后需放大 **2.834645669 倍**（72/25.4）才回到打印尺寸 |
| Figma 页面坐标范围 | 约 −130,000 至 +130,000 | 同左 | 官方说明；本展板 2551×5102 远未触发页面/画布上限。官方帮助未给出单独的 Frame 最大尺寸条目，页面坐标是当前可引用的边界；真正会触发的是 4096 px 图片上限 |

**关键纠正：** 不要把 96 dpi 的 3401.57×6803.15 px 直接当作 Figma 打印帧。按 Figma 的打印惯例（PDF 1x、72 DPI），这样的帧导出 PDF 会变成约 1200×2400 mm，而不是 900×1800 mm。Figma 官方帮助只明确写了“PDF 仅 1x、图像默认 72 DPI”；“1 px = 1 pt”是打印社区的通行换算，最终仍应以一次实际 PDF 导出量尺寸为准。

### 1.3 实际使用的字体与字重

| 字体 | 来源 | 源码中的用法 | PDF 中的可识别情况 |
| --- | --- | --- | --- |
| Anton | Google Fonts，自托管 `public/fonts/anton-latin.woff2` | 章节数字 `n2` 62/64 px；`l2` 22/24 px；字重 400 | 以 `Anton-Regular` 命名嵌入，16 个 span |
| Inter | Google Fonts，自托管变量子集 `inter-latin.woff2`，`font-weight: 100 900` | 正文默认；实际使用 200（`sl`）、300、500、600、700、900（标题/卡片） | **没有以 `Inter` 命名的 BaseFont**；大量正文落在匿名 Type3 |
| Space Mono | Google Fonts，自托管 400/700 两个 woff2 | `.M` 技术标注、Fig.04 小字；400 与 700 | 以 `SpaceMono-Regular` 命名嵌入，4 个 span；未见到 700 的独立命名 |
| Noto Sans SC | Google Fonts，自托管变量子集 `noto-sans-sc-subset.woff2`，`font-weight: 100 900` | 中文正文/校模板字段的 fallback；实际使用 400、500、700、900 | **没有以 `Noto Sans SC` 命名的 BaseFont**；中文多为 Type3 |
| Microsoft YaHei | Windows 系统字体（不是 Google Fonts） | 源码未显式声明，作为中文 fallback 出现 | 以 `MicrosoftYaHei` / `MicrosoftYaHei-Bold` 命名嵌入，共 8 个 span |

源码声明见 [index.css](../exhibition/boards/pioneer-2027-board/src/index.css) 第 3–41 行；字重用法散见 [App.tsx](../exhibition/boards/pioneer-2027-board/src/App.tsx) 与 [board.css](../exhibition/boards/pioneer-2027-board/src/board.css)。PDF 字体表与 span 统计来自本地 PyMuPDF 只读检查（未安装新工具）。

### 1.4 图片资产与分辨率

| 资产 | 像素 | 在展板中的用途 | 备注 |
| --- | --- | --- | --- |
| `public/school/header.jpg` | 10630×2126 | 顶部 180 mm 校模板页眉 | 900 mm 宽时约 300 dpi；**超过 Figma 4096 px 上限** |
| `public/school/footer.jpg` | 10630×1182 | 底部 100 mm 校模板页脚 | 900 mm 宽时约 300 dpi；**超过 Figma 4096 px 上限** |
| `public/screens/v22-home.png` | 1920×1080 | 01 主窗口 552×310 mm | 约 88 dpi，源图上限 |
| `public/screens/v22-task.png` | 600×389 | 03 Sub-agent Dispatch | 约 94 dpi 级别 |
| `public/screens/v22-context.png` | 300×194 | 03 Context Management | 源图较小 |
| `public/screens/v22-custom.png` | 600×293 | 03 Custom Interface | 约 94 dpi 级别 |
| `public/screens/v22-session.png` | 600×293 | 03 Workflow Session | 约 94 dpi 级别 |
| `public/screens/v22-permission-detail.png` | 775×360 | 04 Fig.04 底层权限面板 | 约 55 dpi（README 已注明） |
| `public/assets/building.jpg` | 828×1308 | 03 右侧建筑装饰 | 约 99 dpi |
| `public/assets/moon.png` | 1024×1024 | 01 月亮遮罩 | 低于 4096，不会被缩小 |
| `public/assets/grain.png` | 512×512 | 全局颗粒叠加 | 以 256 px 平铺 |

展板 README 已说明截图来源与 dpi 边界：[展板 README](../exhibition/boards/pioneer-2027-board/README.md) 第 68–83 行。**Figma 的 4096×4096 px 资产上限会把 10630 px 的页眉/页脚各自缩到长边 4096 px；900 mm 宽时从约 300 dpi 降到约 116 dpi。** 这是所有“把整页导入 Figma”路线的共同风险，不是某一个插件独有。

### 1.5 PDF 结构证据（本地只读）

用本机已有的 PyMuPDF 读取 `pioneer-board-900x1800.pdf`：

| 指标 | 值 |
| --- | --- |
| 页数 | 1 |
| MediaBox | 2550.96 × 5101.9199 pt |
| 换算尺寸 | 899.922 × 1799.844 mm |
| 文本 span | 168 个 |
| Type3 span | 140 个（约 83%） |
| 命名字体 | `Anton-Regular`（16 span）、`MicrosoftYaHei`（7）、`MicrosoftYaHei-Bold`（1）、`SpaceMono-Regular`（4） |
| 图片对象 | 18 个 |
| 矢量绘图 | 141 个 |
| 可抽取文本 | 约 829 字符；中文样本出现 `ģ�黯` 一类乱码 |

**如何解读：** Type3 不等于“绝对不可编辑”。Type3 是 PDF 用内容流描述字形的机制，某些工具仍能把它转成矢量或文本；但它的文本映射（ToUnicode）不可靠，很多 PDF 导入器会把它当矢量。这里的结论是“**不能假定这份 PDF 能稳定转出正确中文文本**”，而不是“必然失败”。这也解释了为什么同一份 PDF 在视觉上很完整、文本抽取却很差。

PDF 实际内嵌的命名页眉/页脚图与 18 个图片对象也意味着：即使转成 Figma，页眉/页脚仍会是位图层，而不是可编辑的校模板文字。校模板本来就不应改字，这一点可以接受；但分辨率会被 Figma 的 4096 px 上限压低，需要另行处理。

### 1.6 归档 ZIP 与 Figma Make 的真实边界

| 事实 | 证据 |
| --- | --- |
| `docs/archive/exhibition-board-2026-12-05/pioneer-board-claude-2026-12-05.zip` 为 2,843,246 字节的 React + Vite 源码导出 | [归档 README](../archive/exhibition-board-2026-12-05/README.md) |
| ZIP 内含 `.figma/README.md`、`.figma/make/{install,dev,deploy,deploy-preview,dev.json,site.json,...}` | ZIP 内容清单与文件读取 |
| `.figma/README.md` 说明这些文件让 Figma Make/Code Layers 安装依赖、启动预览、构建发布；建议提交到仓库以便下次导入复用 | ZIP 内 `.figma/README.md` |
| `install` 执行 `pnpm install`；`dev` 执行 `pnpm run dev`；`deploy` 执行 `pnpm run build` + `figma make deploy --build-dir dist` | ZIP 内 `.figma/make/*` |
| 这是**源代码导出**，不是 Figma Design 文件，也不是 `.make` 文件 | 归档 README；Figma 官方导入格式列表 |
| 归档设计是校模板整合前的原稿，不含页眉/页脚、双二维码、V22 截图替换 | [归档 README](../archive/exhibition-board-2026-12-05/README.md) 第 12–16 行 |

因此，“原始设计来自 Figma Make”这句话要精确化为：**原稿是一个由 Figma Make 导出的 React/Vite 工程，带 `.figma/make` 集成配置；它不是 Figma Design 的图层文件。** 这些配置可以让 Make/Code Layers 重新运行这个 Web 工程，但不会把 React 布局变成 Figma Design 的原生 Frame/Text 图层。

### 1.7 `figma-bridge/` 的真实能力与弃用状态

| 事实 | 证据 |
| --- | --- |
| README 明确标注“历史/弃用（2026-11-29）”，不再代表当前设计同步 | [figma-bridge README](../../figma-bridge/README.md) 第 1–5 行 |
| 插件曾用于 Wonderwall-Pi：同步 9 种颜色 Paint Styles、生成意图卡/提示条/1440×900 桌面画布、整理 Pages | [figma-bridge README](../../figma-bridge/README.md) 第 21–37 行 |
| `manifest.json` 的 `editorType` 是 `figma`，网络只允许 localhost/127.0.0.1；`main` 为 `code.js` | [manifest.json](../../figma-bridge/manifest.json) |
| `code.js` 使用 `figma.createFrame`、`figma.createText`、`figma.loadFontAsync`，硬编码 Inter Regular/Medium/Semi Bold/Bold；有 1440×900 画布和 `PAGE_PLAN` 页面改名逻辑 | [code.js](../../figma-bridge/code.js) 第 26–28、75、225–227、269 行 |
| 没有针对展板的图片导入、字体子集、滤镜/遮罩或版式数据管线 | 只读代码概览；未运行插件 |

**结论：** 它可以作为“自写 Figma 插件”的骨架（manifest + code + ui + 本地桥接），但不能直接生成当前展板，也不应把旧 `PAGE_PLAN` 跑在 v5 文件上。详见 D 条核验。

## 2. 路线对比

证据等级：**强** = 官方文档 + 本地可复核数据；**中** = 厂商官方文档/官方帮助；**弱** = 第三方/社区/营销页；**未验证** = 只有推断。

| 路线 | 产出物 | 可编辑性 | 成本 | 隐私 | 主要限制 | 证据等级 |
| --- | --- | --- | --- | --- | --- | --- |
| Figma 原生导入 PDF/HTML | 无 | 无 | 无 | 无 | 官方文件浏览器不支持 PDF/HTML | 强 |
| pdf.to.design（PDF，Editable layers） | 每页一个 Frame + 文本/矢量/图片层 | 厂商承诺文本/矢量/图片可编辑；本 PDF 的 Type3 中文风险高 | 免费 5 次可编辑导入、前 3 页；单页 20.1 MB < 500 MB；安装即用 | Editable layers 会上传 divRIOTS API；社区页“100% 本地”与 docs 矛盾 | Type3/文本碎片/字体替换/图片 4096 缩限/打印 PDF 的图层结构混乱 | 中（官方 + 本地结构） |
| html.to.design（HTML/ZIP/扩展） | Frame + 文本/图片/矢量，可选 Auto Layout、HTML 图层名 | 文本通常为真文本；DOM 层名可选；Auto Layout “when possible” | 免费档可试；本地服务 + 扩展；ZIP 9.73 MB < 256 MB | URL/剪贴板转换在厂商服务器；本地文件/扩展的上传边界文档不完全明确；Figma 云端 | ZIP 的根绝对路径、900 px 比例、CSS 滤镜/混合/遮罩、自托管 woff2、4096 图片 | 中 |
| 自写 Figma 插件（fork figma-bridge） | 原生 Frame/Text/Image/Vector，完全可控 | 最高；文本/图层命名/尺寸/层级可精确 | 开发 1–2 天起步；调试与字体/图片处理更多 | 插件本地运行；文件仍在 Figma 云端；不经过第三方转换 API | CSS/SVG 滤镜、混合模式、mask 不能一一还原；图片需分块；字体必须 editor 可用 | 强（API 官方）但产出未实现 |
| Figma Make / Code Layers（Git/文件夹） | Make 文件或 Code Layer（运行中的 Web 应用） | 代码可编辑；Design 图层需再用 Copy designs 快照 | 中高；需要 Make 文件、付费计划、预览配置 | 仓库代码对文件协作者可见；Figma 云端 | 不是 Design 导入；Copy designs 不联动；预览缩放；Web only；当前板是子目录 | 中 |
| Anima Playground → Copy to Figma | 从代码预览复制到 Figma 的 Frame/文本/图片 | 厂商承诺文本可编辑、布局转 Frame/Auto Layout | Starter/Pro 计划 + chat credit；需要把页面跑在 Playground | Anima 云端 + Figma 云端 | 需要付费；打印尺寸/滤镜/字体未验证；Auto Layout 可能重排 | 中 |
| Builder.io → Export to Figma | 从 Builder 项目导出的 Figma 层 | 厂商承诺可编辑；可能需要调整 | Builder 计划/设置 | Builder + Figma 云端 | 主要是 Figma→code；从 HTML/Web 反向导入的官方说明不如 Anima 直接 | 弱 |
| Locofy | Figma → code（React/HTML 等） | 方向相反 | — | — | 官方页面全部是 Figma 到代码，没有 code→Figma 产出 | 强（用于排除） |
| PDF → Illustrator/Inkscape → SVG → Figma | SVG 矢量/可能文本 | 不确定；取决于文本是否被 outline、字体是否存在、Figma 是否保留 `<text>` | 中；需要桌面软件 | 本地软件；Figma 云端 | 本 PDF 的 Type3 使文本层更不可靠；Figma SVG 文本保留无官方保证 | 未验证/弱 |
| PDF/HTML 截图 → Figma 图片 | 单张位图 | 不可编辑 | 最低 | 取决于截图工具 | 不满足“直接编辑” | 强（但排除） |

## 3. 逐条核验 A–F

| 主张 | 判定 | 一句话 |
| --- | --- | --- |
| A. pdf.to.design 导入 PDF，Editable layers，免费 5 次/前 3 页 | **需修正** | 工具与额度基本属实，但“即可得到可编辑文本”对本 PDF 不成立/未验证；隐私表述矛盾。 |
| B. html.to.design 拖 `dist/` ZIP，DOM 图层、可编辑文本、flex/grid→Auto Layout、256 MB、约 8 MB | **需修正** | 工具与 256 MB 上限属实；当前 ZIP 是 9.73 MB 不是 8 MB；DOM 命名是可选、Auto Layout 是“when possible”，ZIP 还有根绝对路径与 900 px 比例问题。 |
| C. 原始设计来自 Figma Make，含 `.figma/make`，可重新接入 Make/Code Layers | **部分成立，需修正** | Make 关系真实；但产出是 Make/Code Layer，不是 Design 图层；当前板不是 Make-ready 仓库根；归档 ZIP 是旧设计。 |
| D. `figma-bridge/` 弃用，但可作自写插件骨架 | **成立，有保留** | 骨架成立；旧颜色/字体/画布/页面规则不能直接复用。 |
| E. 自定义插件是唯一能以编程方式创建原生图层的方式；REST 不能写文件内容 | **需修正** | REST 不能写设计内容基本成立；但“唯一”不成立，第三方转换 API/插件也能程序化产出图层；自写插件是唯一完全本地可控的路线。 |
| F. 四种字体都是 Google Fonts，Figma 可自动映射 | **需修正（分路线）** | HTML 路线大概率可用 Google Fonts；成品 PDF 实际嵌入的是 Anton/MS YaHei/Space Mono + 大量 Type3，不能假定自动映射。 |

### A. pdf.to.design

**成立的部分**

- 官方 docs 明确支持 `.pdf`，提供 Figma 插件、Web 工具和 API；插件在 Figma Design/FigJam/Slides/Buzz 内运行。
- “Editable layers”承诺：文本→可编辑 Figma 文本层；形状/图标/路径→可编辑矢量；图片→原生 Figma 图片；每页一个 Frame，可堆叠为 section。
- 免费档：Images 无限；Editable layers **5 次导入、仅前 3 页**。单页展板在额度内。
- 免费档 Editable layers 单文件上限 **500 MB**；本 PDF 20.1 MB，远低于上限。
- 字体：检测 PDF 内嵌字体，与 Figma 可用字体匹配；缺失字体替换为最接近的字体（没有更接近的就用 Inter）；导入报告可重新映射。

**需要修正/补充的部分**

1. **“即可得到可编辑文本”对本 PDF 是高风险假设。** 本地 PDF 结构：168 个 span 中 140 个是 Type3；中文抽取出现乱码；命名字体只有 Anton、Microsoft YaHei（regular/bold）、Space Mono。Type3 文本能否被 pdf.to.design 正确还原，官方文档没有专门说明，未实测。
2. **文本可能被拆成大量小框。** 第三方指南也提醒 PDF 的文本是定位 run，不是段落；导入后可能要合并/重排。官方把“Dense, print-heavy PDFs”列为“may need light cleanup”。
3. **图片有 4096 px 上限风险。** 页眉/页脚源图 10630 px 宽；Figma 图片资产上限是 4096×4096，导入后长边会被缩到 4096（约 116 dpi @900 mm）。pdf.to.design 是否分块、是否绕过，未在文档中说明。
4. **隐私表述自相矛盾。** Community/产品页写“All PDF files are kept 100% private on your local machine and never sent to any server. We never see your documents.”；官方 docs 的 Privacy 段写“The Figma plugin, the web app and the API convert your file on the ‹div›RIOTS API. The file is stored only for the processing, then deleted, and never used for training.”；FAQ 进一步写“For editable layers, yes: the PDF goes to the ‹div›RIOTS API... An 'Images' import renders in the plugin and uploads nothing.” **以 docs 为准：Editable layers 会上传；Images 模式才不上传。** 对含姓名/学号/照片/真实二维码的最终打印稿，这意味着不能把“100% 本地”当隐私保证。
5. **PDF 的页眉/页脚是位图，不会变成可编辑校模板文字。** 这与“可编辑文本”的宣传不矛盾，但用户需要知道哪些层能改、哪些不能。

**判断：** 路线可用，但定位应是“快速得到视觉底稿/对位层”，不是“保证可改字的最终文件”。先拿仓库内**无个人信息、占位二维码**的 PDF 试一次，再决定是否值得为可编辑文本投入。

### B. html.to.design

**成立的部分**

- 官方 File tab 支持 `.html`/`.htm`、`.zip`（含 HTML/CSS/images/JS）、`.mhtml`/`.mht`、邮件文件、`.h2d`；ZIP 必须至少含一个 `.html`，且 **小于 256 MB**。官方页面更新于 2026-11-11。
- 官方承诺导入为可编辑设计：Frame、文本层、图片、矢量；可选 “Use Autolayout”、“Create styles & variables”、“HTML layer names”。“HTML layer names”会把 Figma 图层命名为页面 HTML 元素。
- 浏览器扩展可捕获本地/登录后页面；官方明确说插件只能导入其服务器能打开的公开 URL，扩展在你自己的浏览器里运行，能捕获 localhost/staging/登录后状态。
- 当前 `dist/` 未压缩 10,460,429 字节（约 9.98 MB）；用最优压缩测试得到的 ZIP 为 9,734,860 字节（约 9.73 MB），远低于 256 MB。

**需要修正/补充的部分**

1. **“当前约 8 MB”不准确。** `dist/` 约 9.98 MB，ZIP 约 9.73 MB；仍远低于上限，但不是 8 MB。
2. **ZIP 大小上限的冲突。** 官方 File tab 写 **<256 MB**；第三方文章（PositionIsEverything，2026-10）写“ZIP 小于 32 MB”。以官方为准，记录冲突。当前 9.73 MB 同时低于两者，所以上限不是本项目的阻碍。
3. **“按 DOM 命名的图层”不是默认。** 官方 import options 里是 “HTML layer names” 开关；不开就是普通命名。需要手动开启。
4. **“flex/grid 转 Auto Layout”是过度承诺。** 官方写 “Use Autolayout: creates frames with auto layout **when possible**”；复杂绝对定位/伪元素/滤镜不保证。展板是固定版式，建议**关闭 Auto Layout**，避免导入后被重排。
5. **ZIP 的根绝对路径可能让资源失效。** 当前 `dist/index.html` 引用 `/assets/index-*.js`、`/assets/index-*.css`；源码里还有 `/screens/...`、`/school/...`、`/assets/...`、`/fonts/...`。这些是根绝对路径，不是相对路径。ZIP 导入器如果按 zip 根提供服务，通常能解析；如果按子路径/临时 URL 服务，可能 404。官方没有承诺重写根路径。**更稳的做法是用浏览器扩展捕获本地 Vite 页面，而不是直接拖 ZIP。**
6. **900×1800 px 不是 900×1800 mm。** 导入后得到的是 900×1800 px 的 Frame；按 Figma 72 dpi 打印惯例需要放大 2.8346×。官方没有“按 mm 导入 HTML”的选项。
7. **超高页面/自定义 viewport 有限制。** 官方说 html.to.design 总是抓整页；某些站点因 body 高度/滚动方式只抓可视区时，官方 workaround 是用扩展 + Chrome DevTools 设备模式设一个很大的 viewport。自定义宽度可编辑（默认 1920/1440/1024/768/390，可双击改），高度由内容决定；本展板用 900 宽 + `?export=1` 正好得到 1800 高。
8. **CSS 滤镜/混合/遮罩不一定保留。** 展板用了 `mix-blend-mode`、`mask-image`、`filter: url(#riso/#pencil)`、`clip-path`、径向渐变、噪点叠加。html.to.design 能处理常规渐变/阴影/圆角，但没有官方保证能还原这些复杂效果；可能需要栅格化装饰层。
9. **字体映射不是自动成功。** 自托管的是 woff2 子集；Figma 本地字体安装只支持 TTF/OTF，woff2 不能直接装。html.to.design 有“下载缺失字体/映射”能力，但最终仍要在 Figma 字体选择器里确认 Anton/Inter/Space Mono/Noto Sans SC 的实际 family/style。
10. **隐私边界不完全明确。** 官方说公开 URL 由厂商服务器打开；扩展捕获在本地浏览器；但“Copy to clipboard/Send to plugin”会走转换服务。File tab 的本地 ZIP 是否上传，文档没有像 pdf.to.design 那样逐条写清。对含个人信息的最终稿，按“可能上传”处理。

**判断：** 这是最可能得到“真文本”的路线，但要按“本地页面捕获 + 关闭 Auto Layout + 导入后缩放”的方式做，不要假设 ZIP 拖进去就完美。

### C. Figma Make / Code Layers

**成立的部分**

- 归档 ZIP 确实含 `.figma/README.md` 和 `.figma/make/*`；README 明确说这些文件供 Figma Make 和 Code Layers 安装依赖、运行、构建预览、发布站点。
- Figma 官方当前帮助《Use Git with Figma Make and code layers》说明：可以把 GitHub 仓库克隆到 Code Layer 或 Make 文件；仓库必须是可安装/可运行的 Web 应用，含入口和 build 脚本，小于 3 GB；不支持需要 VPN/防火墙/私有 npm 的仓库；**不支持原生 iOS/Android/桌面应用**。也可以上传本地文件夹（≤1 GB），但没有 Git 联动。
- 首次克隆时 Figma 会在 `.figma/make` 写入配置；这些文件可以合并回原仓库。`.figma/make` 的 `install`/`dev`/`deploy`/`deploy-preview`/`dev.json`/`site.json` 与归档中的文件对得上。
- Code Layers 在 Figma Design 中是开放 beta；它显示的是运行中的代码预览，不是传统的 Design 图层。
- Git 集成的“反向”出口是**代码 push / Pull Request 回原仓库**，不是 Figma Design 图层导出；Design 图层的唯一出口仍是 Copy designs 快照，且不会把 Design 改动写回 Make/代码。

**需要修正的部分**

1. **产物不是 Figma Design 图层。** Git 导入得到的是 Make 文件（代码编辑 + 预览 + 发布）或 Code Layer（Figma Design 里的实时代码层）。它不是“把 React 布局转换成 Frame/Text”的导入器。
2. **唯一的“图层化”出口是 Copy designs。** Figma 官方《Copy a Figma Make preview as design layers》说明：在 Make 预览里 Edit → Copy designs → Whole page，然后粘贴到 Figma Design；得到可编辑图层，但**不与 Make 文件连接**、不自动绑定设计系统、不保留交互；需要 Professional/Education/Organization/Government/Enterprise 计划。
3. **当前展板不是 Make-ready 的仓库根。** `pioneer-2027-board` 是 `docs/exhibition/boards/` 下的子目录，不是独立仓库根；Make 的 Git 克隆/文件夹上传期望根目录有 `package.json`、入口和 build 脚本。要复用，需要把该子目录单独做成仓库/上传文件夹，或改造根配置。
4. **归档 ZIP 是旧设计。** 它是校模板整合前的原稿，不含校页眉/页脚、双二维码、V22 截图替换；即使跑起来，也不是当前送审版。
5. **归档 ZIP 不是 `.make` 文件。** Figma 文件浏览器可以导入 `.make` 文件，但这里的 ZIP 是 React 源码导出；不能用“导入 .make”的方式打开。
6. **预览缩放问题。** 归档 `App.tsx` 只有 `useFitScale()`，把 900×1800 画板缩放到窗口；当前送审版虽然增加了 `?export=1` 原尺寸模式，但 Make 预览默认打开根路径，不保证带 query。直接 Copy designs 可能得到被缩放的画板，而不是 900×1800/2551×5102。

**判断：** 适合做“在线预览/代码层参考”，不适合作为“把当前展板变成可编辑 Figma Design 文件”的主路线。若要用 Copy designs，需要额外做独立仓库、预览尺寸处理和付费计划评估。

### D. `figma-bridge/` 作为骨架

**成立的部分**

- 它有完整的 Figma 插件三件套：`manifest.json`、`code.js`、`ui.html`，以及可选的本地 `bridge-server.py`。
- `code.js` 展示了 `figma.createFrame()`、`figma.createText()`、`figma.loadFontAsync()`、Auto Layout、Paint Styles、`figma.ui` 消息等基本用法，足以作为“自写生成插件”的起点。
- 它不依赖外部服务即可运行（网络白名单只允许 localhost/127.0.0.1），适合本地、可控的生成流程。

**保留/不能直接复用的部分**

- 它面向 Wonderwall-Pi 旧设计：硬编码 Apple 蓝等 9 种颜色、Inter 四种字重、1440×900 桌面画布。
- `PAGE_PLAN` 会改页面名和排序；README 明确说不要对 v5 文件运行旧 `PAGE_PLAN`。
- 没有展板需要的图片导入、字体子集、版式数据、滤镜/遮罩处理、10630 px 图片分块。
- `manifest.json` 的 `networkAccess` 允许 localhost，但生成插件如果只读本地 JSON/图片，最好收紧为 `none`；若要读本地图片，需要通过插件 UI 选择文件或内联 base64。

**判断：** 可以作骨架，但要把它当“新插件”的起点，而不是“改几个常量就能生成展板”的成品。

### E. 自定义插件 vs REST API

**成立的部分**

- Figma REST API 官方文档明确说它“largely read-only”；写能力仅限于 comments/reactions、variables、dev resources。设计内容（文件、组件、样式、Frame/Text 等）只能读，不能通过 REST 创建。
- Variables 的写权限还受计划限制：`file_variables:write` 在官方 scopes 表里标注 Enterprise only。
- Plugin API 官方介绍明确说支持对当前文件的读写，可以创建/修改图层；`figma.createFrame()`、`figma.createText()`、`figma.createImage()` 都是官方 API。

**需要修正的部分**

- **“唯一能以编程方式创建原生图层”不成立。** 第三方转换 API/插件也能程序化产出 Figma 图层：
  - `code.to.design` API 提供 HTML→Figma 的 Clipboard/Plugin 模式；
  - html.to.design 提供 MCP/扩展/File 导入；
  - pdf.to.design 提供 API 的 `figma-clipboard`/`figma-rest` 输出；
  - Anima 提供 Copy to Figma。
- 这些第三方产出的“原生图层”仍然受 Figma 的字体/图片/效果限制，而且经过第三方服务。
- 更准确的说法：**自写插件是唯一不依赖第三方转换服务、完全本地可控、可以精确决定每个图层属性的编程路线。** REST API 不能替代它写设计内容。

**判断：** 如果目标是“可重复、可版本化、完全可控地生成原生层”，自写插件是正确路线；如果只是“一次性导入”，第三方插件更省成本。

### F. 字体

**成立的部分**

- Anton、Inter、Space Mono、Noto Sans SC 都是 Google Fonts 家族；Figma 官方说默认包含 Google fonts（以及 Apple fonts），并可在字体选择器的 “Google fonts” 过滤器中找到。
- 对 HTML 路线，页面加载的就是这些 family；html.to.design 的字体映射/下载能力有机会把它们落成 Figma 文本层。
- Figma 的缺失字体弹窗允许把缺失字体替换为已安装字体或 Google 字体；替换会影响所有协作者。

**需要修正的部分**

1. **成品 PDF 的字体事实不是“四种 Google Fonts”。** 本地 PDF 的命名字体是 Anton、Microsoft YaHei（regular/bold）、Space Mono；Inter/Noto Sans SC 没有以字体名出现，正文大量是匿名 Type3。中文抽取已经乱码。因此“Figma 可自动映射”对**这份 PDF** 没有依据。
2. **Microsoft YaHei 不是 Google Fonts。** 它是 Windows 系统字体；Figma 桌面端能读取本机安装的字体，但协作者没有安装时会出现 missing font。用 PDF 路线时，字体替换很可能落到 Microsoft YaHei 或 Inter，而不是 Noto Sans SC。
3. **`loadFontAsync` 不能从互联网加载字体。** 官方文档明确说它只加载 Figma 编辑器里可用的字体，不会从网络下载；`figma.com/plugin-docs` 还说明插件只能访问编辑器可用的字体（默认字体、组织共享字体、本机字体）。自写插件必须先用 `listAvailableFontsAsync()` 或明确 family/style，并在失败时 fallback。
4. **Figma 本地安装只支持 TTF/OTF。** 官方“Add a font”说明 Figma 只支持 `.TTF` 和 `.OTF`；自托管的 `.woff2` 不能直接装进 Figma。若需要精确使用自托管子集，需要找对应 Google Fonts 的 TTF/OTF 版本安装，或使用 Figma 的 Google Fonts 版本。
5. **变量字体/字重细节可能不同。** 源码用 `font-weight: 100 900` 的变量字体和 200/300/500/600/700/900 等权重；Figma 的 Google Fonts 版本可能提供相同 family 但不同 named instances。导入后要逐段检查换行、字距和字重。

**判断：** F 对“HTML 源路线”大体成立，对“成品 PDF 路线”不成立。不要把“都是 Google Fonts”当成“PDF 导入后字体自动正确”。

## 4. 推荐操作步骤

### 4.1 首选：用当前 React 源码导入 html.to.design

**适用：** 你想要“能直接改字”的 Figma 文件，且能接受一次手工整理。  
**产出：** 900×1800 px 的可编辑图层，再缩放到打印尺寸；文本大概率是真文本。  
**需要 Figma 桌面端手动完成：** 运行插件、粘贴、字体映射、缩放、替换二维码、导出测试 PDF。

1. **确认用的是去标识版本。** 不要传 `--name`、`--studentId`、`--advisor`、`--photo`、`--scoreQr`、`--workQr`；使用当前源码默认的空白身份和占位二维码。个人信息的最终稿只在本地 `private/` 生成，不要进 Figma 云端。
2. **启动本地展板。** 在仓库根执行：
   ```powershell
   cd docs\exhibition\boards\pioneer-2027-board
   pnpm install --ignore-workspace
   pnpm dev -- --host 127.0.0.1
   ```
   如果 `node_modules` 已存在，可跳过 install。Vite 默认端口通常是 5173；以终端输出为准。
3. **打开原尺寸页面。** 在 Chrome/Edge 打开：
   ```text
   http://127.0.0.1:5173/?export=1
   ```
   `?export=1` 会走 `App.tsx` 的 `export-root` 分支，输出 900×1800 的未缩放画板；不带 query 时页面会把画板缩放到窗口，导入尺寸会不对。
4. **用 html.to.design 扩展捕获。** 安装官方浏览器扩展，选择 “Capture Full Page”；宽度设为 900，高度按内容（应为 1800）。官方扩展支持 localhost/私有页面；插件 Web tab 只支持公开 URL，不能直接抓 localhost。
5. **在 Figma 桌面端粘贴。** 打开一个新 Figma Design 文件，粘贴（Ctrl+V）。导入选项建议：
   - **关闭 Use Autolayout**（固定海报，避免重排）；
   - **开启 HTML layer names**（方便找层）；
   - Create styles & variables 可按需关闭；
   - 不要勾选 hover effects（静态展板不需要）。
6. **核对尺寸并缩放。** 选中顶层 Frame，确认 W=900、H=1800；按 `K`（Scale 工具）输入约 **283.46%**，或把 W/H 改为 **2550.96×5101.92**，确保内容等比缩放。缩放后文本字号应从 14.5 px 变成约 41.1 px（对应 14.5 mm @72 dpi）。如果 Figma 只能输入整数，用 2551×5102。若 `K` 工具不能直接输入百分比，用支持 `rescale(2.834645669)` 的 Figma 插件/开发控制台；**不要只改 W/H**，否则内容不会跟着缩放。
7. **映射字体。** 如果出现 Missing fonts：
   - Anton → Anton Regular；
   - Inter → 对应字重（200/300/500/600/700/900）；
   - Space Mono → Regular/Bold；
   - Noto Sans SC → 对应字重；若列表里没有，安装 Google Fonts 的 TTF/OTF 后重启 Figma Desktop。
   逐个检查中文段落是否换行、标点是否错位；变量字体导入后尤其要检查。
8. **处理页眉/页脚 4096 px 上限。** 如果页眉/页脚被 Figma 缩到约 116 dpi，而打印店要求 300 dpi：
   - 把 `public/school/header.jpg` 和 `footer.jpg` 各切成 3 张，每张宽约 3543 px（<4096），在 Figma 中按 0–300 mm、300–600 mm、600–900 mm 拼回；
   - 或者接受 116 dpi，先打小样确认远处看是否可接受；
   - 校模板文字/校徽不要重绘，保持原图。
9. **替换二维码。** 当前是占位 SVG；在 Figma 中替换成真实评分码/作品码图片，或把真实二维码只放在本地打印稿。替换后导出 PDF，用手机实扫。
10. **导出测试 PDF。** 选中 Frame → Export → PDF（1x），量页面尺寸应为约 900×1800 mm；与现有 `pioneer-board-900x1800.pdf` 并排比对文字、颜色、页眉页脚、二维码位置。**不要跳过这一步直接送印。**

**ZIP 路线（备选）：如果扩展不可用，** 用 File tab 拖 ZIP。先生成：
```powershell
New-Item -ItemType Directory -Force tmp | Out-Null
Compress-Archive -Path docs\exhibition\boards\pioneer-2027-board\dist\* -DestinationPath tmp\pioneer-board-dist.zip -Force
```
ZIP 约 9.73 MB，低于 256 MB。但当前 `dist/index.html` 使用 `/assets/...` 根绝对路径，ZIP 导入可能白屏/缺图；如果出现，回到扩展捕获，或在一个临时副本里把 Vite `base` 和源码中的 `/screens`、`/school`、`/assets`、`/fonts` 改为相对路径后重新构建（这属于临时实验，不要提交到仓库）。

### 4.2 快速底稿：用 PDF 导入 pdf.to.design

**适用：** 你时间很紧，先要一个视觉准确的 Figma 底稿，文本能不能改可以后补。  
**产出：** 1 个 Frame + 文本/矢量/图片层；可能是可编辑文本，也可能是碎片/矢量。  
**需要 Figma 桌面端手动完成：** 运行插件、选择页面、字体映射、检查文本、替换图片/二维码。

1. **用去标识 PDF。** 直接用 `docs/exhibition/boards/pioneer-2027-board/pioneer-board-900x1800.pdf`（空白个人信息 + 占位二维码）。不要用 `private/` 里含姓名/学号/照片/真实二维码的最终稿。
2. **在 Figma Desktop 新建 Design 文件**，运行 pdf.to.design，选择 **Editable layers**，页面范围只选第 1 页，布局随意（单页）。
3. **导入后先量尺寸。** 预期 Frame 约 2550.96×5101.92 px（如果插件按 PDF pt→px 1:1）。官方文档没有写明这个映射；如果尺寸不同，用 Scale 工具缩放到约 2550.96×5101.92。
4. **检查中文文本。** 点一段中文正文：
   - 如果是可编辑文本但字符乱码：说明 Type3 的 ToUnicode 映射失败，需要重打或换 HTML 路线；
   - 如果是矢量/图片：说明该段被扁平化，不能直接改字；
   - 如果文本被拆成很多小框：保留作为对位，另建文本框重排。
5. **检查字体报告。** 按 pdf.to.design 的 import report 把 Anton、Space Mono、Microsoft YaHei 映射到可用字体；中文优先 Noto Sans SC。Microsoft YaHei 在本机 Windows 可能可用，但协作者可能没有。
6. **检查页眉/页脚和截图。** 页眉/页脚可能被缩到 4096 px；必要时按 4.1 第 8 步切图重放。截图本身低于 4096，不会被进一步缩小，但源图 dpi 仍低。
7. **把 PDF 导入层当底稿。** 如果文本质量差，锁定该层作为视觉参考，在上面用 Figma 文本/形状重建可编辑内容；不要假装它是干净的源文件。

**隐私提醒：** Editable layers 按官方 docs 会上传 divRIOTS API；社区页的“100% 本地”与 docs 矛盾。含个人信息的最终打印稿不要走 Editable layers。若只想要不上传，使用 pdf.to.design 的 **Images** 模式（官方 FAQ 说 Images 在插件内渲染、不上传），但产出是位图，不可编辑。

### 4.3 精确 fallback：自写 Figma 生成插件

**适用：** 你愿意投入开发，想要完全可控、可维护、可重复生成的原生 Figma 文件。  
**产出：** 原生 Frame/Text/Image/Vector；尺寸、命名、层级、字体可精确控制。  
**成本：** 1–2 天起步；复杂滤镜/图片分块/字体调试另计。  
**需要 Figma 桌面端手动完成：** 导入开发插件、运行、选择本地图片、检查字体、导出测试 PDF。

1. **以 `figma-bridge/` 为骨架新建插件**（不要直接改旧插件用于 v5）。保留 `manifest.json` + `code.js` + `ui.html` 的结构；把 `networkAccess` 收紧为 `none`（如果不需要网络），颜色/字体/画布常量全部替换。
2. **准备版式数据。** 从 `App.tsx` 提取文本、坐标、尺寸、字体、字重、颜色；以 mm 为单位记录，再乘 **2.834645669** 转成 Figma px。建议生成一个 JSON manifest，插件读取后逐层创建。
3. **创建顶层 Frame。** `figma.createFrame()`，`resize(2550.96, 5101.92)`，关闭 Auto Layout，设置背景/裁剪；页眉 180 mm=510.24 px，正文 1520 mm=4308.66 px，页脚 100 mm=283.46 px。
4. **加载字体。** 用 `figma.loadFontAsync({ family, style })`；对 Anton/Inter/Space Mono/Noto Sans SC 分别加载实际用到的 style。失败时 catch 并 fallback 到 Inter/Noto Sans SC，记录到 UI。不要依赖插件从网络加载 woff2；Figma 插件只能使用编辑器可用字体。
5. **创建文本。** `figma.createText()`，设置 `fontName`、`fontSize`、`characters`、`fills`、`textAutoResize`、`textAlignHorizontal`；文本位置按 mm×2.8346。需要固定换行的地方用显式换行，避免 Figma 自动重排。
6. **创建图片。** `figma.createImage(Uint8Array)` 只接受 PNG/JPEG/GIF，且 **最大 4096×4096**。页眉/页脚 10630 px 必须切成 3 张 ≤4096 的图，按 300 mm 间隔拼回；截图/建筑/月亮/噪点可直接导入。
7. **处理矢量/滤镜。** 简单线条、方框、圆形、SVG 图标可用 `figma.createVector()` 或 `figma.createNodeFromSvg()`；CSS `mix-blend-mode`、`mask-image`、`feTurbulence`、`feDisplacementMap` 等无法一一对应，建议把装饰纹理/整块效果栅格化成 PNG（≤4096，必要时分块），文字和结构保持原生。
8. **命名与分组。** 按 `01-hero`、`02-system`、`03-features`、`04-tech`、`05-qr` 等命名 Frame/Group；把校页眉/页脚单独命名，避免误改。
9. **在 Figma Desktop 导入开发插件**：Plugins → Development → Import plugin from manifest → 选择新 `manifest.json`；运行后生成到当前文件。
10. **导出 PDF 并与原 PDF 比对。** 量页面尺寸、检查字体、图片、二维码；用手机扫码。若版式有偏差，回到 JSON/坐标修正，不要在手改层上反复补。

**字体约束：** Figma 本地字体安装只支持 TTF/OTF；自托管 woff2 不能直接装。若 Google Fonts 的 family/style 已在 Figma 中可用，优先用 Google Fonts；否则安装对应 TTF/OTF 并让协作者也安装，或上传组织共享字体（若计划支持）。

### 4.4 仅参考：Figma Make / Code Layers

**适用：** 你想在 Figma 里看“真实运行的代码预览”，或想用 Copy designs 得到一张快照；不要求与源码联动。  
**不适用：** 想把当前仓库直接变成可编辑 Design 文件。

1. 把 `pioneer-2027-board` 单独做成仓库/上传文件夹（排除 `node_modules`、`dist`、`private`），确保 `package.json` 有 `dev`/`build`，根目录有入口。
2. 在 Figma Make 里 Clone repository（公开仓库）或上传本地文件夹；Make 会写 `.figma/make` 配置并运行 `pnpm install`/`pnpm dev`。
3. 在预览里进入你要的快照状态；如果页面仍是被 `useFitScale()` 缩放的，需要先让页面以 `?export=1` 或固定 900×1800 渲染，否则 Copy designs 得到的是缩放画板。
4. Edit → Copy designs → Whole page → 粘贴到 Figma Design。官方说明：图层可编辑，但不与 Make 文件连接、不自动绑定设计系统、不保留交互；需要 Professional 及以上计划。
5. 把结果当“快照参考”，不要把它当可回写的源文件。Make/Code Layer 里的代码改动不会自动同步到 Design 图层，反之亦然。

### 4.5 不推荐/排除

- **Figma 原生导入 PDF/HTML：** 不支持。文件浏览器列表没有 PDF/HTML；SVG 只能拖到画布，且文本保留无官方保证。
- **PDF → Illustrator/Inkscape → SVG → Figma：** 理论上可行，但本 PDF 的 Type3 文本层不可靠；Illustrator 能否编辑取决于文本是否 outline、字体是否安装；Inkscape 默认内部导入保留文本、Poppler 导入转路径；Figma 对 SVG `<text>` 的保留没有官方保证。只适合作为最后尝试，不作为主路线。
- **Anima / Builder / Locofy：**
  - **Anima** 现在官方有 Copy to Figma（Starter/Pro，1 chat credit），能把 Playground 代码预览转成可编辑 Figma 层；如果你已经在用 Anima，可作为付费替代。但它需要把页面跑在 Anima Playground，打印尺寸/滤镜/字体未验证。
  - **Builder.io** 官方有 Builder 项目 → Export to Figma；但它主要是 Figma→code，反向 Web→Figma 的官方说明不如 Anima 直接，未验证。
  - **Locofy** 官方页面全部是 Figma→code（React/HTML/React Native 等），没有 code→Figma 产出；对本问题方向相反，排除。
- **截图/图片导入：** 只能得到位图，不满足“直接编辑”。

## 5. 风险与边界

| 风险 | 具体表现 | 缓解 |
| --- | --- | --- |
| 字体替换 | PDF 实际嵌入 MS YaHei/Type3，Figma 没有 MS YaHei 时替换；Inter/Noto 变量字体字重可能不同；替换影响所有协作者 | 导入前安装 Google Fonts TTF/OTF；用 Missing fonts 弹窗逐项映射；检查中文换行/标点；锁定字体后再排版 |
| 图层扁平化 | CSS `mix-blend-mode`、`mask-image`、`filter: url(...)`、`clip-path`、噪点叠加可能被栅格化或丢弃 | 把装饰层单独栅格化；文字/结构保持原生；以原 PDF 为视觉基准；不要期待 100% 还原 |
| 页眉/页脚位图 | 10630×2126 / 10630×1182 超过 Figma 4096 px 上限，导入后约 116 dpi | 切成 3 张 ≤4096 px 的图，按 300 mm 拼回；或接受 116 dpi 并打小样 |
| 二维码占位 | 仓库 PDF/ZIP 是占位 SVG，不能扫码；真实码可能含个人信息 | 在 Figma 中替换真实码；导出后手机实扫；真实码只放本地打印稿 |
| 真实个人信息上传 | pdf.to.design Editable layers 上传 divRIOTS API；Figma 本身是云端；html.to.design 转换也可能在厂商服务器 | Figma 文件保持去标识；个人信息只在本地 `private/` 最终 PDF 填写；不要上传含姓名/学号/照片/真实码的 PDF |
| mm/px 比例 | 900×1800 px ≠ 900×1800 mm；Figma 打印按 72 dpi，需 2.8346×；96 dpi 的 3.7795× 是 Chromium CSS 比例，不是 Figma 打印比例 | 导入后先量 W/H；缩放到 2550.96×5101.92；导出 PDF 量尺寸；不要用 3401.57×6803.15 直接导出 |
| PDF 尺寸取整 | 实际 MediaBox 899.922×1799.844 mm，比名义短 0.078/0.156 mm | 与打印店确认容差；必要时在 PDF/Acrobat 中校正页面框；不要为此重排 |
| 图片源分辨率 | 01 主图约 88 dpi、03 卡约 94 dpi、04 约 55 dpi；Figma 不能凭空提高 | 打印前看小样；若有更高分辨率 V22 截图，替换后重跑 `render-board.mjs`；不要用 AI 放大冒充真实截图 |
| Auto Layout | 固定海报被 Auto Layout 重排，文字/卡片位置漂移 | html.to.design 导入时关闭 Use Autolayout；自定义插件关闭 Auto Layout |
| 图层命名 | HTML 图层名可能是 `div`/`span`，不是语义名；PDF 图层可能是 `Group 12` | 开启 HTML layer names；导入后按 01–05 重命名顶层组；建立命名约定 |
| 打印权威 | Figma 导出未打样就替换现有 PDF，可能颜色/字体/页眉页脚偏差 | 现有 PDF 仍是 12/7 送审权威；Figma 只做可编辑副本；导出后并排比对 + 打样 |
| 计划与权限 | pdf.to.design 免费额度、html.to.design 免费额度、Make Copy designs、Anima 计划都可能变化 | 使用前在 Figma/厂商页面确认当前计划与额度；不要把本文档当价格承诺 |

## 6. 未验证/不确定项

1. **pdf.to.design 对 Type3/中文的实际处理。** 本文只做了 PDF 结构分析，没有上传转换；无法确认它会把 Type3 还原成正确中文、矢量，还是乱码文本。
2. **pdf.to.design 的 pt→px 映射。** 官方文档没有写明导入后 Frame 的像素尺寸；2550.96×5101.92 是按 PDF pt 与 Figma 72 dpi 惯例推算，需导入后实测。
3. **pdf.to.design 是否对 >4096 px 图片分块/绕过。** 官方只说图片是 native Figma images，没有说如何处理 10630 px 的页眉/页脚。
4. **html.to.design 对 ZIP 根绝对路径的处理。** 当前 `dist` 使用 `/assets`、`/screens`、`/school`、`/fonts` 根路径；ZIP 导入是否重写，官方未承诺。
5. **html.to.design 对 CSS 滤镜/混合/遮罩/自托管 woff2 的还原程度。** 官方没有逐项保证；需要实测。
6. **Figma SVG 导入是否保留 `<text>` 为可编辑文本。** 官方只说 SVG 转为可编辑矢量层；第三方文章说法不一，未验证。
7. **Figma PDF 导出是否严格 1 px = 1 pt。** 官方只写 PDF 1x、图像默认 72 DPI；打印社区按 72 px/in 换算。建议用一次空白测试帧导出量尺寸。
8. **Figma Make Copy designs 的尺寸/图层保真度。** 官方承诺可编辑图层，但没有承诺 900×1800 打印尺寸、CSS 滤镜、字体完全一致；预览缩放也会影响结果。
9. **Anima/Builder 的打印尺寸与图层保真度。** 官方承诺可编辑/可导出，但没有针对 900×1800 mm 打印的说明；未实测。
10. **当前 Figma 账号的计划/权限。** 未核对是否能用 pdf.to.design 免费额度、html.to.design 免费额度、Make Copy designs、Anima Copy to Figma；使用前需在账号内确认。
11. **打印店对页面尺寸/色彩/字体的要求。** 未核对 900×1800 mm 的容差、是否需要 CMYK/PDF-X、页眉页脚 300 dpi 是否硬性；以打印店要求为准。
12. **归档 ZIP 的 `vite.config.ts` 含 22 KB 内容。** 归档里的 Vite 配置比当前板复杂（含 Make 相关配置）；本轮只读了 `.figma/make` 与 App 结构，未逐行审计归档的构建配置。

## 7. 来源

访问日期均为 **2026-12-06**。官方 > 厂商官方 > 社区/第三方。

### 7.1 Figma 官方

| 标题 | URL | 用途 |
| --- | --- | --- |
| Import files to the file browser | <https://help.figma.com/hc/en-us/articles/360041003114-Import-files-to-the-file-browser> | 原生导入格式：无 PDF/HTML；含 `.make`、PPTX、PNG/JPG 等 |
| Guide to imports in Figma Design | <https://help.figma.com/hc/en-us/articles/360040027794-Guide-to-imports-in-Figma-Design> | 导入分类；大文件建议拆分 |
| Import PowerPoint files to Figma Slides | <https://help.figma.com/hc/en-us/articles/30601628883607-Import-PowerPoint-files-to-Figma-Slides> | PPTX 只进 Slides；文本统一 Inter（补充边界） |
| Use Git with Figma Make and code layers | <https://help.figma.com/hc/en-us/articles/44220165255063-Use-Git-with-Figma-Make-and-code-layers> | Git 克隆/文件夹上传、`.figma/make`、Web only、3 GB/1 GB 限制、Code Layers beta |
| Copy a Figma Make preview as design layers | <https://help.figma.com/hc/en-us/articles/35060759685015-Copy-a-Figma-Make-preview-as-design-layers> | Make 预览 → Design 图层；不联动、不保留交互；付费计划 |
| Frames in Figma Design | <https://help.figma.com/hc/en-us/articles/360041539473-Frames-in-Figma-Design> | Frame 基础；自定义尺寸 |
| Create and manage pages | <https://help.figma.com/hc/en-us/articles/360038511293-Create-and-manage-pages> | 页面坐标约 ±130,000 |
| Add images and videos to designs | <https://help.figma.com/hc/en-us/articles/360040028034-Add-images-and-videos-to-designs> | 图片 4096×4096 上限、自动缩小 |
| Add a font to Figma | <https://help.figma.com/hc/en-us/articles/360039956894-Add-a-font-to-Figma-Design> | Google fonts 默认可用；本地字体仅 TTF/OTF；Font Helper |
| Missing font alert in Figma Design | <https://help.figma.com/hc/en-us/articles/360039956994-Missing-font-alert-in-Figma-Design> | 缺失字体替换会影响所有协作者 |
| Manage conflicting fonts | <https://help.figma.com/hc/en-us/articles/4403175325719-Manage-conflicting-fonts> | 字体来源优先级：组织共享 > 本机 > Figma 默认 |
| Export formats and settings for static designs | <https://help.figma.com/hc/en-us/articles/13402894554519-Export-formats-and-settings-for-static-designs> | PDF 仅 1x；图像默认 72 DPI；SVG 文本默认 outline |
| Copy assets between design tools | <https://help.figma.com/hc/en-us/articles/360040030374-Copy-assets-between-design-tools> | 推荐 SVG；marker/pattern 不导入 |
| Figma Plugin API: loadFontAsync | <https://developers.figma.com/docs/plugins/api/properties/figma-loadfontasync> | 只加载编辑器可用字体；不从互联网加载 |
| Working with Text | <https://developers.figma.com/docs/plugins/working-with-text/> | 修改文本前必须 load；缺失字体 vs 未加载字体 |
| createText | <https://developers.figma.com/docs/plugins/api/properties/figma-createtext> | 创建原生文本节点 |
| createFrame | <https://developers.figma.com/docs/plugins/api/properties/figma-createframe/> | 创建原生 Frame |
| createImage | <https://developers.figma.com/docs/plugins/api/properties/figma-createimage/> | 图片仅 PNG/JPEG/GIF；最大 4096×4096 |
| Working with Images | <https://developers.figma.com/docs/plugins/working-with-images/> | 图片作为 fill；插件图片限制 |
| Plugin API introduction | <https://developers.figma.com/docs/plugins> | 插件可读写当前文件；字体/图片限制 |
| REST API introduction | <https://developers.figma.com/docs/rest-api/> | REST 主要读；评论/变量/dev resources 例外 |
| Compare the Figma APIs | <https://developers.figma.com/compare-apis/> | REST 主要只读；Plugin API 可改当前文件 |
| REST API scopes | <https://developers.figma.com/docs/rest-api/scopes/> | `file_variables:write` 仅 Enterprise |

### 7.2 厂商官方（转换工具）

| 标题 | URL | 用途 |
| --- | --- | --- |
| pdf.to.design docs | <https://divriots.com/pdf.to.design/docs/> | Editable layers/Images、限额、字体、隐私、定价 |
| pdf.to.design 产品页 | <https://pdf.to.design/> | “100% private/never sent”营销表述（与 docs 冲突） |
| pdf.to.design Figma Community | <https://www.figma.com/community/plugin/1280917768965269588> | 免费 5 次/前 3 页、功能说明 |
| html.to.design File tab | <https://html.to.design/docs/file-tab/> | `.html`/`.zip`/`.mhtml`；ZIP <256 MB；`.make` 走文件浏览器 |
| html.to.design free features | <https://html.to.design/docs/free-features> | 可编辑文本/图层、Auto Layout、HTML layer names、字体映射 |
| html.to.design import options | <https://html.to.design/docs/import-options/> | Viewports、Auto Layout “when possible”、HTML layer names 开关 |
| html.to.design browser extension | <https://html.to.design/docs/what-is-the-browser-extension/> | 本地/私有/登录后页面捕获；插件只能公开 URL |
| html.to.design copy/paste | <https://html.to.design/docs/extension-copy-to-figma> | 扩展复制到剪贴板、Auto Layout 开关 |
| html.to.design PRO plan | <https://html.to.design/docs/pro-plan> | 免费/付费额度；单次导入足够 |
| html.to.design full-page capture | <https://html.to.design/docs/capturing-full-page-length> | 默认全页；超高页面用大 viewport |
| code.to.design API | <https://docs-code.to.design/> | HTML→Figma 的 Clipboard/Plugin 模式；第三方编程路线 |
| code.to.design API endpoints | <https://docs-code.to.design/api/~endpoints> | `/html`、`clip`、width/height 等 |
| Anima Copy to Figma | <https://docs.animaapp.com/docs/copy-to-figma> | Playground 代码预览→Figma 可编辑层；Starter/Pro；1 chat credit |
| Anima Playground | <https://support.animaapp.com/en/articles/11721746-anima-playground-vibe-coding-for-designers> | 从 Figma/URL/提示生成代码；克隆公开网站 |
| Builder.io Figma plugin/export | <https://www.builder.io/c/docs/builder-figma-plugin> | Builder 项目→Export to Figma；主要是 Figma→code |
| Locofy Figma to React | <https://www.locofy.ai/convert/figma-to-react> | 官方方向是 Figma→React；用于排除 code→Figma |
| Locofy Figma to HTML/CSS | <https://www.locofy.ai/convert/figma-to-html-css> | 官方方向是 Figma→HTML/CSS；用于排除 code→Figma |
| Adobe Illustrator: Import PDF files | <https://helpx.adobe.com/illustrator/desktop/add-and-import-files/import-other-file-types/import-adobe-pdf-files.html> | PDF 可作为 Illustrator 文档打开；未保证文本可编辑 |
| Adobe Illustrator supported formats | <https://helpx.adobe.com/illustrator/desktop/get-started/learn-the-basics/supported-file-formats-in-illustrator.html> | PDF/SVG 打开/保存；保留编辑能力说明 |
| Inkscape man page | <https://inkscape.org/doc/inkscape-man.html> | 默认内部 PDF 导入“Text is stored as text”；Poppler 导入转路径 |
| Inkscape FAQ | <https://inkscape.org/learn/faq> | 原生支持 PDF/SVG 导入导出 |

### 7.3 第三方/社区（仅补充，不作为能力证明）

| 标题 | URL | 用途 |
| --- | --- | --- |
| How to Import a PDF into Figma | <https://figmaplugins.co/guides/import-pdf-into-figma> | 第三方步骤说明；PDF 非原生导入；文本可能碎片化 |
| html.to.design ZIP 32 MB 说法 | <https://www.positioniseverything.net/html-to-design-for-ux-research-how-to-save-website-layouts-as-figma-files> | 与官方 <256 MB 冲突；记录为过时/错误 |
| Importing Adobe Illustrator files into Figma | <https://blog.logrocket.com/ux-design/importing-adobe-illustrator-files-figma/> | 第三方称 Figma SVG 导入可保留文本；非官方 |
| 7 Essential Tips for Figma Print Design | <https://www.printability.app/blog/7-essential-tips-for-using-figma-for-print-design> | 72 px/in 打印换算的厂商说明（非 Figma 官方） |
| Figma for Print FAQ | <https://johannesippen.com/2025/figma-print-faq/> | 社区打印换算经验；1 in = 72 px |
| Figma Forum: measuring unit | <https://forum.figma.com/ask-the-community-7/what-s-figma-s-measuring-unit-26188> | Figma 默认单位是 px（社区支持答复） |

## 8. 仓库内相关文件

- [展板送审版 README](../exhibition/boards/pioneer-2027-board/README.md)
- [展板源 App.tsx](../exhibition/boards/pioneer-2027-board/src/App.tsx)
- [展板样式 board.css](../exhibition/boards/pioneer-2027-board/src/board.css)
- [字体声明 index.css](../exhibition/boards/pioneer-2027-board/src/index.css)
- [打印导出脚本 render-board.mjs](../exhibition/boards/pioneer-2027-board/render-board.mjs)
- [展板 package.json](../exhibition/boards/pioneer-2027-board/package.json)
- [送审 PDF](../exhibition/boards/pioneer-2027-board/pioneer-board-900x1800.pdf)
- [预览 JPG](../exhibition/boards/pioneer-2027-board/pioneer-board-preview.jpg)
- [原始设计归档 README](../archive/exhibition-board-2026-12-05/README.md)
- [原始设计 ZIP](../archive/exhibition-board-2026-12-05/pioneer-board-claude-2026-12-05.zip)
- [旧 Figma 桥接插件 README](../../figma-bridge/README.md)
- [旧插件 manifest](../../figma-bridge/manifest.json)
- [旧插件 code.js](../../figma-bridge/code.js)
- [既有技术栈/Figma 调研](tech-stack-and-figma-workflow-2026-10-01.md)
- [既有 Make 冻结稿验收](figma-make-final-acceptance-2026-10-01.md)
- [展览与材料清单](../exhibition/README.md)
- [测试层级边界](../../TEST_INFRA.md)
- [里程碑状态](../../themasterplan/ROADMAP.md)
