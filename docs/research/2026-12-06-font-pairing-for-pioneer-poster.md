# Pioneer 展览海报的中英双语字体配对系统

> 日期：2026-12-06
> 范围：为 900×1800 的 Pioneer 展览海报（瑞士/粗野主义编辑风、暖纸底、红/藏青墨、雷达图、01–05 编号、中英双语）选择一套可落地的字体系统；只做研究输入，不是实现证据，也不改变生产 token。
> 方法：只读核对 Google Fonts、Adobe Fonts、Commercial Type、Klim Type Foundry 与各官方 GitHub 仓库的字重、可变轴、字符集和许可全文；对照用户提供的 Figma 节点字体清单（Anton / Inter / Noto Sans SC / Space Mono）。未修改 Figma 文件或代码，未向外部上传仓库内容。
> 证据分级：**强** = 官方字体页、官方仓库或官方许可全文；**中** = 官方页面但条目名/版本可能随渠道变化；**设计判断** = 基于字形与版面的分析，不是事实断言。

## 一句话结论

**海报首选系统 B（Anton + 得意黑 Smiley Sans Oblique + Noto Sans SC，可选 IBM Plex Mono）**：它保留现有 Anton 字标，用一个窄而斜的中文展示字把中英大标题锁在同一视觉节奏里，气质最强，代价是新增一个必须本地安装的中文字体。**系统 A（现有 Anton + Inter + Noto Sans SC + Space Mono）是零迁移保底**；**系统 C（Archivo + 思源黑体 SC + IBM Plex Mono）最适合把海报语言沉淀为产品/图表系统**。三套都不需要商业字体；商业方案只作为有预算时的备选。

## 1. 结论摘要：三套完整系统

| 代号 | 核心组合（≤3 字族 + 可选等宽） | 定位 | 首选场景 | 迁移成本 |
| --- | --- | --- | --- | --- |
| **A · 基线延用** | Anton + Inter + Noto Sans SC（+ Space Mono） | 零迁移、最稳、纯 Google Fonts | 今天就要交付；多人协作；不想再装字体 | 0，仅微调图注字号/字重 |
| **B · 窄体双显示** | Anton + Smiley Sans Oblique + Noto Sans SC（+ IBM Plex Mono） | 海报气质最强、窄体双语锁合 | 展览海报主视觉；允许本地安装 1 个中文字体 | 中：新增得意黑；Inter 的英文并入 Noto 拉丁 |
| **C · 工程系统** | Archivo + Source Han Sans SC（+ IBM Plex Mono） | 最系统、最可延展、最适合图表/UI | 海报要与产品界面、雷达图、说明牌共用一套语言 | 高：全量重排，字宽和断行都会变 |

**首选判定：**

- **海报气质首选：B。** 理由不是“更花”，而是三套里唯一让中文大标题也具备“窄、重、有方向”的海报性格的系统；Anton 与得意黑共享窄字身，英文直立、中文斜置，形成可控的编辑张力。
- **零风险保底：A。** 现有文件已经用它；多人协作、只依赖 Figma 内置 Google Fonts 时，A 的交付阻力最低。A 的弱点是中文展示仍偏“通用黑体”，中英大标题只是并列，不是配对。
- **长期系统化：C。** 一个拉丁家族（Archivo）覆盖展示与正文，一个 CJK 家族（思源黑体）覆盖标题与正文，等宽只做图注；最适合把海报的编号、图注、雷达标签直接复用到产品界面。
- **不建议把 B 直接继承到桌面 UI。** B 为了控制字族数去掉了 Inter，英文正文改用 Noto Sans SC 的拉丁；Noto 的拉丁源自 Source Sans，适合印刷正文，但 Inter 在 9–12px 的屏幕 UI 上更稳。海报用 B，UI 仍用 A 的 Inter 或 C 的 Archivo。

### 1.1 角色覆盖矩阵（字族 + 字重）

| 角色 | A | B | C |
| --- | --- | --- | --- |
| 主字标 / 英文大标题 | Anton Regular 400 | Anton Regular 400 | Archivo Black 900（wdth 约 85） |
| 中文大标题 | Noto Sans SC Black 900 | Smiley Sans Oblique Regular | Source Han Sans SC Heavy |
| 英文小标题 | Inter SemiBold 600 / Bold 700 | Noto Sans SC SemiBold 600 / Bold 700 | Archivo SemiBold 600 / Bold 700 |
| 中文小标题 | Noto Sans SC Bold 700 | Smiley Sans Oblique Regular 或 Noto Sans SC Bold 700 | Source Han Sans SC Bold |
| 中文正文 | Noto Sans SC Regular 400 | Noto Sans SC Regular 400 | Source Han Sans SC Regular |
| 英文正文 | Inter Regular 400 | Noto Sans SC Regular 400（拉丁） | Archivo Regular 400 |
| 图注 / 微标签（英） | Space Mono Regular 400（建议改 Bold 700） | IBM Plex Mono Regular 400 / Medium 500 | IBM Plex Mono Regular 400 / Medium 500 |
| 图注 / 微标签（中） | Noto Sans SC Medium 500 | Noto Sans SC Medium 500 | Source Han Sans SC Medium |
| 小 UI 标签 | Inter Medium 500 + Noto Sans SC Medium 500 | Noto Sans SC Medium 500 | Archivo Medium 500 + Source Han Sans SC Medium |

## 2. 三套系统详解

### 2.1 系统 A · 基线延用（零迁移保底）

**组合：Anton Regular + Inter（SemiBold/Bold/Medium/Regular）+ Noto Sans SC（Black/Bold/Medium/Regular）+ 可选 Space Mono Regular。**

| 用途 | 字族 | 字重 / 样式 | 字号建议（900×1800） | 行高 / 字距 |
| --- | --- | --- | --- | --- |
| 主字标 PIONEER | Anton | Regular 400 | 160–224px；900 宽建议 180px 左右 | LH 0.86–0.92；LS 0 到 -0.01em |
| 章节编号 01–05 | Anton | Regular 400 | 64–120px | LH 0.90；LS 0 |
| 英文小标题 | Inter | SemiBold 600 / Bold 700 | 19–28px | LH 1.15–1.25；LS -0.01em |
| 英文小标签 / UI | Inter | Medium 500 | 9–12px | LH 1.30；LS 0 到 0.01em |
| 中文大标题 | Noto Sans SC | Black 900 | 72–120px；10 字标题建议 72–80px 单行或 96px 拆两行 | LH 1.00–1.08；LS 0.02em |
| 中文小标题 | Noto Sans SC | Bold 700 | 24–40px | LH 1.25–1.35；LS 0.01em |
| 中文正文 | Noto Sans SC | Regular 400 | 13–15px | LH 1.70–1.80；LS 0.01–0.02em |
| 英文正文 | Inter | Regular 400 | 12–15px（比中文小 1px 更稳） | LH 1.55–1.65；LS 0 |
| 图注 / 微标签（英） | Space Mono | Regular 400；建议 Bold 700 | 7–10px；印刷建议 ≥8px | LH 1.40；LS 0.06–0.10em，大写 |
| 图注 / 微标签（中） | Noto Sans SC | Medium 500 | 8–10px | LH 1.40；LS 0.02em |

**搭配理由：**

- **对比**：Anton 是极窄、极重的广告展示黑体，Anton 的短升部/降部和大字面在 180–224px 时形成“块面”；Inter 是正常宽度的 neo-grotesque，二者形成“窄 vs 正常”的宽度对比，而不是同质叠加 [S23][S29]。
- **x-height**：Inter 的 x-height 偏高，9–15px 的英文仍清楚 [S29]；Noto Sans SC 的拉丁来自 Source Sans Pro，并在 CJK 字面中放大约 113–115%，所以同一字号下 Noto 的英文看起来比 Inter 大 [S03][S55]。混排时英文行用 Inter，或把英文降 1px。
- **宽度**：Anton 的窄字身适合 900 宽海报；Noto Sans SC Black 的汉字是正常方块宽度，不能强行压成 Anton 的宽度。正确做法是让中文标题单独成块，用字号和行高与 Anton 对齐，而不是把中文塞进 Anton 的宽度。
- **气质**：这是“中性的瑞士/技术”组合：Anton 负责喊，Inter 负责读，Noto 负责中文信息，Space Mono 负责工程感。它不会出错，但中文大标题缺乏独有的展示性格。
- **中英混排**：A 的最大问题不是字体本身，而是 Noto 的拉丁与 Inter 的拉丁纹理不同。Figma 一个文本层只有一个默认字族；中英混排要么手动选中字符改字族（run），要么拆成两个文本层，不要依赖自动按脚本回退。海报正文短，可以手动；长文不建议。

**风险与修正：**

- 当前图注如果用 Space Mono Regular 7px，印刷会偏细；优先改 **Space Mono Bold 700** 或换 **IBM Plex Mono Medium 500**，并把下限提到 8px。
- Noto Sans SC 的 Light/Thin 不要用在 14px 以下；中文小字用 Regular/Medium，Black 只用于 24px 以上。
- Anton 只有 Latin，中文大标题不要设成 Anton；Figma 里会缺字或回退，不能当作“自动中英混排”。

### 2.2 系统 B · 窄体双显示（海报首选）

**组合：Anton Regular + Smiley Sans Oblique（得意黑）+ Noto Sans SC（SemiBold/Bold/Medium/Regular）+ 可选 IBM Plex Mono（Medium/Regular）。**

| 用途 | 字族 | 字重 / 样式 | 字号建议（900×1800） | 行高 / 字距 |
| --- | --- | --- | --- | --- |
| 主字标 PIONEER | Anton | Regular 400 | 160–200px | LH 0.88–0.92；LS 0 到 -0.01em |
| 中文大标题 | Smiley Sans Oblique | Regular（唯一字形，字体本身即斜体设计） | 72–120px；10 字标题 72–80px 单行或 96px 拆两行 | LH 1.00–1.05；LS 0.01em |
| 英文小标题 | Noto Sans SC | SemiBold 600 / Bold 700 | 19–28px | LH 1.20–1.30；LS 0 |
| 中文小标题 | Smiley Sans Oblique 或 Noto Sans SC | Regular 或 Bold 700 | 28–40px | LH 1.15–1.30；LS 0.01em |
| 中文正文 | Noto Sans SC | Regular 400 | 13–15px | LH 1.70–1.80；LS 0.01–0.02em |
| 英文正文 | Noto Sans SC | Regular 400（拉丁） | 12–14px | LH 1.55–1.65；LS 0 |
| 图注 / 微标签（英） | IBM Plex Mono | Regular 400 / Medium 500 | 7–10px；印刷建议 ≥8px | LH 1.40；LS 0.04–0.08em |
| 图注 / 微标签（中） | Noto Sans SC | Medium 500 | 8–10px | LH 1.40；LS 0.02em |
| 小 UI 标签 | Noto Sans SC | Medium 500 | 9–12px | LH 1.30；LS 0.01em |

**搭配理由：**

- **对比**：Anton 直立、极窄、极重；得意黑同样窄，但整体带斜势，笔画有手绘美术字的弧线和切口。两者共享“窄 + 重”，却在“正 vs 斜”上形成对比；这比“Anton + 普通中文黑体”更像一套为海报设计的双人组 [S13][S23]。
- **x-height / 字面**：得意黑的汉字字面大、字身窄，72–120px 时能与 Anton 的块面并置；它的中文不需要压扁就能进入 Anton 的窄栏。Noto Sans SC 作为正文，拉丁来自 Source Sans，13–15px 的中英混排稳定 [S03][S55]。
- **宽度**：这是 B 最关键的优势。Anton 的 PIONEER 在 180px 时约占 630px；得意黑 10 字标题在 72–80px 时约占 720–800px，正好落在 900 宽海报的同一栏宽里。两套字都不需要额外压缩，锁合自然。
- **气质**：比 A 更“编辑/粗野”，但不是装饰化：中文大标题的斜势给模块化/智能体主题一点运动感，Anton 的直立块面把它压住。红/藏青墨下，得意黑的弧线会比 Noto Black 更有“印”的感觉。
- **中英混排**：中文标题用得意黑，英文标题用 Anton；正文中英统一走 Noto Sans SC（拉丁 + 汉字同族），减少一个字族。图注用 IBM Plex Mono，技术感比 Space Mono 更稳，且 400/500/600 三档在小字号更可控。

**风险与修正：**

- **得意黑只有一个字形（Regular）**，且字体本身就是斜体设计；不要合成 Bold/Italic，不要用它排正文、代码或手机界面。官方明确推荐平面海报、视频标题、书报标题，不推荐正文 [S13]。
- 得意黑的笔画与结构是美术字处理，并不严格遵循中国大陆规范汉字写法；学术海报如果评审对字形规范极敏感，中文大标题可保留它，但正文必须 Noto Sans SC [S13]。
- 得意黑不在 Google Fonts（因保留字体名 Smiley/得意黑，提交仍在 backlog），必须从 GitHub Releases 安装 OTF/TTF；协作者也要装，否则 Figma 会缺字 [S15]。
- 字族名在 v2.0.1 的 name table 中是 **Smiley Sans Oblique**，样式名为 **Regular**；中文名为 **得意黑 斜体**。Figma 搜索时用英文名或 PostScript 名 `SmileySans-Oblique`，不要找“Smiley Sans Bold” [S13]。
- B 去掉了 Inter，英文正文改用 Noto 的拉丁。若文件还要承担 UI 标注/小字号英文，B 不是好选择；回到 A 或 C。

### 2.3 系统 C · 工程系统（长期可延展）

**组合：Archivo（可变，wght 100–900 / wdth 62–125）+ Source Han Sans SC（思源黑体，7 字重）+ IBM Plex Mono（Regular/Medium/SemiBold）。**

| 用途 | 字族 | 字重 / 样式 | 字号建议（900×1800） | 行高 / 字距 |
| --- | --- | --- | --- | --- |
| 主字标 PIONEER | Archivo | Black 900，wdth 约 80–90 | 140–180px；不要硬上 224px | LH 0.90–0.95；LS -0.01em |
| 章节编号 01–05 | Archivo | Black 900，wdth 约 90–100 | 72–120px | LH 0.90；LS 0 |
| 英文小标题 | Archivo | SemiBold 600 / Bold 700 | 19–28px | LH 1.15–1.25；LS -0.01em |
| 中文大标题 | Source Han Sans SC | Heavy | 72–120px | LH 1.00–1.08；LS 0.01–0.03em |
| 中文小标题 | Source Han Sans SC | Bold | 24–40px | LH 1.25–1.35；LS 0.01em |
| 中文正文 | Source Han Sans SC | Regular | 13–15px | LH 1.70–1.80；LS 0.01–0.02em |
| 英文正文 | Archivo | Regular 400 | 12–15px | LH 1.55–1.65；LS 0 |
| 图注 / 微标签（英） | IBM Plex Mono | Regular 400 / Medium 500 | 7–10px；印刷建议 ≥8px | LH 1.40；LS 0.04–0.08em |
| 图注 / 微标签（中） | Source Han Sans SC | Medium | 8–10px | LH 1.40；LS 0.02em |
| 小 UI 标签 | Archivo + Source Han Sans SC | Medium 500 + Medium | 9–12px | LH 1.30；LS 0.01em |

**搭配理由：**

- **对比**：Archivo 是 19 世纪美国 grotesque 的当代化，方中带圆、横竖对比低，适合标题也适合正文；思源黑体是人文/技术之间的 Pan-CJK 黑体。两者都是“工程感”，但一个是拉丁方盒子，一个是 CJK 开放字怀，形成“同气质、不同骨架”的稳定对比 [S24][S05]。
- **x-height / 宽度**：Archivo 有 `wght` 与 `wdth` 两个轴，展示时把 wght 拉到 900、wdth 压到 80–90，就能在不换字族的情况下得到接近 Anton 的窄重字标；正文回到 wght 400、wdth 100。思源黑体的拉丁来自 Source Sans，并在 CJK 中放大，英文正文改用 Archivo 可以避免“Noto 拉丁偏大”的问题 [S24][S55]。
- **气质**：最像“技术手册/展览说明牌/产品设计系统”，不是最像“喊出来的海报”。如果 Pioneer 的长期身份是模块化智能体系统，C 的家族逻辑最干净：一个拉丁家族 + 一个 CJK 家族 + 一个等宽，角色边界清楚。
- **中英混排**：C 是最不需要手动拆 run 的系统：英文全部 Archivo，中文全部思源黑体，图注全部 IBM Plex Mono。代价是字标从 Anton 的极窄轮廓变成 Archivo 的宽肩 grotesque，海报的“吼”会收一点。
- **可延展性**：Archivo 的 18 个命名样式、思源黑体的 7 个字重、IBM Plex Mono 的 8 个字重，足以覆盖海报、说明牌、产品 UI、雷达图标签；不需要为每个媒介再找字体 [S24][S05][S31]。

**风险与修正：**

- PIONEER 在 Archivo Black 224px 时可能超过 900px 宽；把字标控制在 140–180px，或把 wdth 压到 80–85。**不要为了字号牺牲版心**。
- 思源黑体在 Figma 里通常来自 Adobe Fonts 或本地安装，不在 Figma 的 Google Fonts 列表；协作者需要同步安装。若协作优先，可用 **Noto Sans SC** 替代思源黑体（同设计、Google Fonts 可取），但字重命名从 7 档变成 9 档，行高要重调 [S01][S05][S57]。
- 思源黑体的可变字体是 CFF2/TTF 可变；Adobe 官方提示旧版 Windows 对 CFF2 可变字体有兼容问题，印刷/协作优先用静态字重，或选 TTF 可变版本 [S56]。

### 2.4 为什么不是其他组合

- **Bebas Neue 替代 Anton**：Bebas 只有 Regular 400，全大写气质更古典、字重更轻；它适合“更克制的海报”，但不如 Anton 粗野。若你想要的是“瑞士展览”而不是“粗野主义”，Bebas 可以进 A 的展示位 [S26][S23]。
- **Oswald 替代 Anton**：Oswald 有 200–700 可变，能兼顾小标题和展示，但最重只到 700，块面不如 Anton；它更适合报纸/技术海报，不适合当 224px 的字标 [S27]。
- **Space Grotesk 替代 Inter**：Space Grotesk 的 techno 细节更有个性，300–700 可变；但它是为显示/短文本优化，9–15px 正文不如 Inter 稳，雷达图标签可以局部用 [S28][S29]。
- **Syne / Unbounded 做展示**：Syne 400–800、Unbounded 200–900，都是强性格的展示字；Syne 更艺术中心，Unbounded 更几何/科技。它们比 Anton 宽，900 宽海报的英文长标题会更吃紧；适合做另一套品牌方向，不是当前版面的默认 [S36][S37]。
- **Geist / IBM Plex Sans / Source Sans 3 做正文**：Geist 是瑞士几何/UI 取向，100–900 可变；IBM Plex Sans 是技术/企业取向，100–700；Source Sans 3 与思源/Noto 的拉丁同源。三者都能替代 Inter 做正文，但都不适合当海报字标 [S35][S31][S33]。
- **Source Serif 4 / Instrument Serif 做编辑衬线**：适合引文、注释、年表，不适合这套粗野主义主视觉；如果海报需要“学术注脚”层，可以用 Source Serif 4 或 Instrument Serif 做一小块 [S41][S40]。
- **LXGW WenKai / 思源宋体做中文展示**：霞鹜文楷是楷体/仿宋气质，思源宋体是宋体；它们适合中文引文、书名、注释，不适合与 Anton 的粗黑块面硬碰。用作“引文层”可以，用作主标题会换掉海报的性格 [S21][S09]。

## 3. 授权与可用性

### 3.1 中文字体候选

| 字族 | 许可（官方） | 中文覆盖 | 可变轴 / 命名样式 | 获取渠道 | 备注 |
| --- | --- | --- | --- | --- | --- |
| **Noto Sans SC** | SIL OFL 1.1 [S01] | BMP 全部汉字 + 2,000+ 非 BMP；含拉丁、西里尔、希腊、假名、谚文 [S01][S57] | 可变 `wght 100–900`；Google Fonts 版 9 个命名样式（Thin–Black）[S01][S45] | Google Fonts；GitHub noto-cjk [S01][S02] | Figma 内置 Google Fonts 可直接用；当前文件已用 Regular/Medium/Bold/Black |
| **Source Han Sans / 思源黑体 SC** | SIL OFL 1.1 [S07] | Pan-CJK 五语种；65,535 glyphs/weight；拉丁/希腊/西里尔源自 Source Sans [S05][S06] | 可变；7 个命名样式：ExtraLight、Light、Normal、Regular、Medium、Bold、Heavy [S05][S06] | Adobe Fonts；GitHub adobe-fonts/source-han-sans [S08][S04] | 与 Noto Sans CJK 同设计；Figma 里通常显示为 Source Han Sans SC |
| **得意黑 Smiley Sans** | SIL OFL 1.1；保留字体名 Smiley / 得意黑 [S14] | GB/T 2312-1980 6763 + 通用规范汉字表 8105，共 8335 汉字；415 拉丁；200+ 标点；含 fwid/vert [S13] | 无可变轴；1 个字重（字体本身为斜体设计，name 表 family=Smiley Sans Oblique，style=Regular）[S13] | GitHub atelier-anchor/smiley-sans [S13] | 不在 Google Fonts（RFN 提交 backlog）[S15]；只适合展示，不适合正文 |
| **阿里巴巴普惠体 Alibaba PuHuiTi** | 阿里自有免费商用许可（非 OFL）；可商用，但禁止修改/转换/单独转售/再分发 [S16][S17] | 简体中文 9 字重；2.0 的 35 Thin/45 Light/55 Regular/65 Medium/75 SemiBold/85 Bold/95 ExtraBold/105 Heavy/115 Black；GB18030（7 字重）+ GB2312（105/115）[S17] | 未标可变；9 个静态字重 | 官方 fonts.alibabagroup.com；Adobe Fonts [S16][S18] | 许可不是 OFL；不能像 OFL 那样改字/嵌进开源项目再分发；海报使用没问题 |
| **MiSans** | 小米自有免费商用许可（非 OFL）；需在软件中注明使用 MiSans；禁止改编/再分发 [S19][S20] | 29,608 glyphs；10 字重 + 可变；11 种语言；MiSans L3 60,340 glyphs（GB18030-2022 Level 3，仅 1 字重）[S19] | 可变（官方称除 L3 外所有字体均可变）；10 个静态字重 [S19][S20] | 官方 hyperos.mi.com/font [S19] | 免费商用但带署名/不可修改限制；海报建议在版权页标注 |
| **霞鹜文楷 LXGW WenKai** | SIL OFL 1.1 [S22] | 简繁日韩 3 字重；全部 CJK 基本区汉字 + 少量扩展 A–G [S21] | 无可变轴；Light / Regular / Bold 3 个静态字重 [S21] | GitHub lxgw/LxgwWenKai [S21] | 楷体/仿宋气质，适合引文/注释；不适合粗野主义主标题 |
| **思源宋体 Source Han Serif SC** | SIL OFL 1.1 [S11] | Pan-CJK 五语种；65,535 glyphs/weight；拉丁/希腊/西里尔源自 Source Serif [S10] | 可变；7 个命名样式：ExtraLight、Light、Regular、Medium、SemiBold、Bold、Heavy [S10] | Adobe Fonts；GitHub adobe-fonts/source-han-serif [S12][S09] | 与 Noto Serif CJK 同设计；适合引文/年表，不适合主视觉 |

### 3.2 拉丁字体候选

| 字族 | 许可（官方） | 角色 | 命名样式 / 可变轴 | 获取渠道 | 备注 |
| --- | --- | --- | --- | --- | --- |
| **Anton** | SIL OFL 1.1 [S23] | 展示/字标 | 1 个样式：Regular 400；无 CJK [S23] | Google Fonts | 极窄极重；当前字标；不要设中文 |
| **Archivo** | SIL OFL 1.1 [S24] | 展示 + 正文 | 18 个命名样式；可变 `wght 100–900`、`wdth 62–125` [S24][S45] | Google Fonts | C 的核心拉丁；宽度轴可替代 Anton 的窄 |
| **Archivo Black** | SIL OFL 1.1 [S25] | 展示（单字重） | 1 个样式：Regular（Black 900）[S25] | Google Fonts | 不想用可变轴时的 fallback |
| **Bebas Neue** | SIL OFL 1.1 [S26] | 展示 | 1 个样式：Regular 400 [S26] | Google Fonts | 更古典的全大写；比 Anton 轻 |
| **Oswald** | SIL OFL 1.1 [S27] | 展示/小标题 | 6 个命名样式；可变 `wght 200–700` [S27][S45] | Google Fonts | 报纸/技术海报；不如 Anton 重 |
| **Space Grotesk** | SIL OFL 1.1 [S28] | 小标题/图注 | 5 个命名样式；可变 `wght 300–700` [S28][S45] | Google Fonts | techno 细节；正文不如 Inter 稳 |
| **Inter** | SIL OFL 1.1 [S29] | 正文/UI | 18 个命名样式；可变 `wght 100–900`、`opsz 14–32` [S29][S30] | Google Fonts；GitHub [S29][S30] | A 的核心拉丁；小字号 UI 最稳 |
| **IBM Plex Sans** | SIL OFL 1.1 [S31] | 正文/UI | 8 个静态字重（Thin 100–Bold 700，含 Text 样式）+ 斜体；可变 `wght 100–700`、Google Fonts 版 `wdth 75–100` [S31][S45] | Google Fonts；GitHub [S31][S32] | 技术/企业气质；可做 C 的正文替代 |
| **Source Sans 3** | SIL OFL 1.1 [S33] | 正文 | 16 个命名样式；可变 `wght 200–900` [S33][S45] | Google Fonts；GitHub adobe-fonts/source-sans | 与思源/Noto 拉丁同源；最“顺”的正文替代 |
| **Geist** | SIL OFL 1.1 [S34][S35] | 正文/UI | 18 个命名样式；可变 `wght 100–900` [S35][S45] | Google Fonts；GitHub [S35][S34] | 瑞士几何/UI 取向；Geist Serif 尚未上 Google Fonts |
| **Syne** | SIL OFL 1.1 [S36] | 展示 | 5 个命名样式；可变 `wght 400–800` [S36][S45] | Google Fonts | 艺术中心气质；比 Anton 宽 |
| **Unbounded** | SIL OFL 1.1 [S37] | 展示 | 8 个命名样式；可变 `wght 200–900`；拉丁+西里尔 [S37] | Google Fonts | 几何/科技；适合另一套品牌方向 |
| **Instrument Sans** | SIL OFL 1.1 [S38][S39] | 正文/小标题 | 8 个命名样式；可变 `wght 400–700`、`wdth 75–100` [S38][S45] | Google Fonts；GitHub [S38][S39] | neo-grotesque；12 个 stylistic sets |
| **Instrument Serif** | SIL OFL 1.1 [S40] | 编辑衬线 | 2 个样式：Regular 400 + Italic [S40] | Google Fonts | 展示衬线；不适合主视觉 |
| **Source Serif 4** | SIL OFL 1.1 [S41] | 编辑衬线 | 16 个命名样式；可变 `opsz 8–60`、`wght 200–900` [S41][S45] | Google Fonts；GitHub adobe-fonts/source-serif | 引文/注释；学术感强 |
| **IBM Plex Mono** | SIL OFL 1.1 [S42][S31] | 图注/微标签 | 8 个静态字重（Thin 100–Bold 700）+ 斜体；可变 `wght 100–700` [S42][S31] | Google Fonts；GitHub [S42][S31] | 小字号比 Space Mono 稳；推荐 400/500 |
| **JetBrains Mono** | SIL OFL 1.1 [S43] | 图注/代码 | 16 个命名样式；可变 `wght 100–800` [S43][S45] | Google Fonts；GitHub JetBrains/JetBrainsMono | 代码感强；图注也可，但略宽 |
| **Space Mono** | SIL OFL 1.1 [S44] | 图注/微标签 | 4 个样式：Regular/Bold + Italic；无 CJK [S44] | Google Fonts | 当前图注；7px 偏细，建议 Bold 或换 Plex Mono |

### 3.3 商业候选（不计入三套默认系统）

| 字族 | 许可 / 价格（官方） | 角色 | 备注 |
| --- | --- | --- | --- |
| **Druk Condensed / Druk Wide** | Commercial Type，一次性买断、永久使用；Druk Condensed family 约 US$150，Druk Wide family 约 US$200，单款 from US$50；EULA 禁止把字体用于生成式 AI 训练 [S52][S53][S54] | 展示/字标 | 极端窄/宽/重的海报字；无中文；适合有印刷预算的展览主视觉 |
| **Söhne / Söhne Mono** | Klim Type Foundry，一次性买断、永久使用；16 个样式；桌面授权 5 用户起；单款基础价 US$60，后续款式有折扣；测试字体可下载 [S49][S50][S51] | 英文正文/小标题/图注 | Akzidenz-Gesetz/Helvetica 记忆的 neo-grotesque；无中文；与思源黑体搭配是经典“瑞士 + 思源”组合 |

**最低商业组合：** Druk Condensed Super（展示）+ Söhne Buch/Kräftig（正文/小标题）+ Source Han Sans SC（中文）。按官方标价，最低约 **US$210**（Druk Condensed family US$150 + Söhne 单款 US$60），不含税、不含完整 Söhne family；桌面 5 用户、永久。若选 Druk Wide family，则约 **US$260** 起。对没有预算的毕业设计，不建议把商业方案当默认；它的价值在于“如果展览有印刷/品牌预算，气质可以再上一个台阶”。

### 3.4 许可结论（必须记住的边界）

- **OFL 不是“随便用”**：OFL 1.1 允许商用、嵌入、修改、再分发，但**不能单独售卖字体文件**；修改版不能使用保留字体名（Source、Plex、Smiley/得意黑、LXGW/霞鹜 等）；再分发时要附许可全文 [S07][S14][S22][S31]。
- **Alibaba PuHuiTi / MiSans 是“免费商用”，不是开源**：可以用于海报/商业项目，但不能修改字形、不能单独转售/再分发字体文件；MiSans 还要求在软件中注明使用 MiSans [S16][S17][S19][S20]。海报若只输出 PDF/印刷品，通常不涉及“再分发字体文件”，但仍建议在版权页标注字体名。
- **Adobe Fonts 的“可用”依赖订阅**：Source Han Sans/Serif、Alibaba PuHuiTi 在 Adobe Fonts 有条目；用 CC 同步到本机后 Figma 才能用。没有 CC 订阅时，走 GitHub/官方下载并本地安装 [S08][S12][S18]。
- **Figma 的字体来源**：Figma 会从共享字体、本机安装字体、内置 Google Fonts 三个来源取字；同名时优先级为共享字体 → 本机 → Google Fonts。协作者没装本地字体就会缺字。A 全部来自 Google Fonts，协作最稳；B/C 至少有一个本地/Adobe 字体，需要同步安装 [S46][S47][S48]。
- **可变字体不是“所有软件都一样”**：Figma 支持可变轴，但 CJK 可变字体多为 CFF2/TTF 大文件；Adobe 官方提示旧版 Windows 对 CFF2 可变字体有兼容问题。海报/印刷优先静态字重，网页/原型再用可变轴 [S46][S56]。

## 4. 与现有 Figma 文件的迁移建议

### 4.1 三套方案的改动量

| 方案 | 新增字体 | 删除/替换 | 需要重排的层 | 适用判断 |
| --- | --- | --- | --- | --- |
| **A** | 无 | 无；可选把 Space Mono Regular 改成 Bold 700 | 极少；只调图注字重/字号 | 今天交付、多人协作、只用 Google Fonts |
| **B** | Smiley Sans Oblique（本地） | Inter → Noto Sans SC（英文正文/小标题）；可选 Space Mono → IBM Plex Mono | 中；所有 Inter 文本层要改字族，中文大标题要重新断行 | 海报气质优先，能接受一个本地字体 |
| **C** | Source Han Sans SC（Adobe/本地）；IBM Plex Mono（Google） | Anton → Archivo；Inter → Archivo；Noto → Source Han Sans SC；Space Mono → IBM Plex Mono | 高；字宽、断行、字标宽度都会变 | 海报 + 产品 UI/图表系统长期统一 |

### 4.2 推荐迁移顺序

1. **先做 A 的微调，保证当前文件可交付。** 把 Space Mono Regular 的 7px 图注改成 Bold 700 或 IBM Plex Mono Medium 500，下限 8px；中文 8–10px 标签改 Noto Sans SC Medium 500；英文正文比中文小 1px。
2. **如果决定升级 B，先只改“中文大标题”一个角色。** 安装 Smiley Sans Oblique，复制一张海报页做 TYPE TEST；只把中文主标题换成得意黑 72–96px，观察与 Anton 字标的宽度/重心是否咬合。不要一次性替换所有中文标题。
3. **B 的第二阶段再处理 Inter。** 把英文正文/小标题从 Inter 切到 Noto Sans SC 的拉丁；如果发现小字号英文变“胖”，把英文降 1px 或保留 Inter（但那就回到 4 个字族，不建议）。若文件还要做 UI 标注，停在 A，不要做 B 的第二阶段。
4. **C 是重排版，不是换字体。** 先建立新的 text styles（display/archivo、display/cjk-sourcehan、text/en-archivo、text/cjk-sourcehan、mono/caption），再用“Select all with same font”逐类替换；每换一类就检查断行和字标宽度。
5. **最后做印刷/导出检查。** 检查字体嵌入、缺字、标点、行高；保留一份可编辑的 Figma 源文件，不要只留转曲 PDF。

### 4.3 Fallback 字体栈（CSS/网页/交付说明用）

**系统 A：**

```css
--font-display: "Anton", "Noto Sans SC", sans-serif;
--font-body: "Inter", "Noto Sans SC", "Microsoft YaHei UI", system-ui, sans-serif;
--font-mono: "Space Mono", "Consolas", ui-monospace, monospace;
```

**系统 B：**

```css
--font-display: "Anton", "Noto Sans SC", sans-serif;
--font-display-cjk: "Smiley Sans Oblique", "Noto Sans SC", sans-serif;
--font-body: "Noto Sans SC", "Source Han Sans SC", "Microsoft YaHei UI", sans-serif;
--font-mono: "IBM Plex Mono", "Consolas", ui-monospace, monospace;
```

**系统 C：**

```css
--font-display: "Archivo", "Noto Sans SC", sans-serif;
--font-body: "Archivo", "Source Han Sans SC", "Noto Sans SC", "Microsoft YaHei UI", sans-serif;
--font-mono: "IBM Plex Mono", "Consolas", ui-monospace, monospace;
```

**注意：** 上面是 CSS 的“按字符回退”顺序：拉丁字体在前、CJK 字体在后，浏览器会用第一个字体排拉丁、用后面的字体补汉字。**Figma 不是 CSS**：一个文本层只有一个默认字族，中英混排要手动选中字符改字族（run），或拆成两个文本层；不要把 CSS fallback 当成 Figma 的自动行为 [S46][S48]。

### 4.4 必须注意的排版细节

- **Anton 只有 Latin，没有中文。** 中文大标题不要设 Anton；Figma 会缺字/回退。中英字标用两个层：Anton 排 PIONEER，Noto/Smiley 排中文；对齐“拉丁大写顶线”与“汉字字面顶线”，不要只对基线。
- **Noto Sans SC 的小字号清晰度。** 13–15px 正文用 Regular 400；8–10px 标签用 Medium 500；不要用 Light/Thin 排小字，也不要用 Black 排 14px 以下（笔画会糊）。中文正文行高 1.7–1.8，比英文的 1.55–1.65 更松；中英混排的段落按中文行高走 [S01]。
- **Space Mono 只有 Latin，且 7px 偏细。** 中文图注不要设 Space Mono；英文图注 7px 建议改 Bold 700 或 IBM Plex Mono Medium 500，并把下限提到 8px。若最终印刷，图注按 6–7pt（约 8–9px @96dpi）控制，不要直接照搬 7px。
- **得意黑只做展示。** 不要用 Smiley Sans 排正文、注释、按钮、代码；不要合成 Bold/Italic；它的中文写法是美术字处理，不保证规范字形。中文正文始终 Noto Sans SC 或 Source Han Sans SC [S13]。
- **标点分 run。** 中文用全角标点（，。：；！？），英文用半角标点（, . : ; ! ?）；中英混排的“FIG.04 / 图 04”建议英文部分 IBM Plex Mono 500、中文部分 Noto Sans SC Medium，中间用细空格或斜杠，不要用一个字族硬排。
- **数字。** 01–05 用 Anton/Archivo 的展示数字；正文中的表格数字用 Inter/Archivo 的 tabular figures，或在等宽图注里用 IBM Plex Mono；不要让 Anton 排小号正文数字。
- **变量字体。** 如果 Figma 里用的是可变字体，确认协作者装的是同一版本；CJK 可变字体优先用静态字重，避免 CFF2 兼容问题和巨大文件 [S46][S56]。
- **字体版本。** 同名不同版本会导致行高/断行变化；交付时在文件说明里写清 family、style、版本、来源（Google Fonts / GitHub / Adobe Fonts）和许可。A 的 Google Fonts 版本最统一；B/C 的本地字体要发安装包或安装说明（注意 Alibaba/MiSans 不允许再分发字体文件，不能把字体文件塞进共享包）。

### 4.5 印刷/导出检查

- 导出前用“Select all with same font”检查是否还有 Inter/Anton/Noto 的残留层，尤其是被隐藏的图层和组件变体。
- 检查 7–10px 的图注在最终尺寸下是否仍可读；如果海报按 900×1800 mm 印刷，7px 的坐标要按比例换算，不能按屏幕像素直接理解。
- 检查中文标点是否被西文字体接管（句号变成小圆点、引号变成直引号）；把标点放回 CJK run。
- 检查 PDF 的字体嵌入；如果某个字体许可不允许嵌入（商业字体常见），印刷前转曲，但保留可编辑源文件。
- 检查雷达图的轴标签：英文 IBM Plex Mono 500 7–8px，中文 Noto/Source Han Medium 8px；不要让 Anton 进图注。

## 5. 参考来源

> 以下均为官方字体页、官方仓库、官方许可或官方厂商页面；设计判断（如“更粗野”“更适合海报”）是本文分析，不是这些来源的事实陈述。

### 5.1 中文字体

- [S01] Noto Sans SC — Google Fonts：https://fonts.google.com/specimen/Noto+Sans+SC
- [S02] Noto CJK — GitHub：https://github.com/notofonts/noto-cjk
- [S03] Noto 官方文档 Use Noto（Noto Sans CJK 与 Source Han 同设计；拉丁源自 Source Sans Pro）：https://notofonts.github.io/noto-docs/website/use
- [S04] Source Han Sans — GitHub：https://github.com/adobe-fonts/source-han-sans
- [S05] Source Han Sans 发布 README（7 字重、可变、部署格式）：https://github.com/adobe-fonts/source-han-sans/blob/release/README.md
- [S06] Source Han Sans 2.005 ReadMe PDF（7 字重、拉丁/希腊/西里尔来源）：https://github.com/adobe-fonts/source-han-sans/raw/release/SourceHanSansReadMe.pdf
- [S07] Source Han Sans LICENSE（OFL 1.1，保留名 Source）：https://github.com/adobe-fonts/source-han-sans/blob/master/LICENSE.txt
- [S08] Source Han Sans — Adobe Fonts（Pan-CJK Simplified Chinese）：https://fonts.adobe.com/fonts/source-han-sans-cjk-simplified-chinese
- [S09] Source Han Serif — GitHub：https://github.com/adobe-fonts/source-han-serif
- [S10] Source Han Serif 2.003 ReadMe PDF（7 字重、可变、拉丁源自 Source Serif）：https://github.com/adobe-fonts/source-han-serif/raw/release/SourceHanSerifReadMe.pdf
- [S11] Source Han Serif LICENSE（OFL 1.1，保留名 Source）：https://github.com/adobe-fonts/source-han-serif/blob/master/LICENSE.txt
- [S12] Source Han Serif — Adobe Fonts（Pan-CJK Simplified Chinese）：https://fonts.adobe.com/fonts/source-han-serif-simplified-chinese
- [S13] Smiley Sans 得意黑 — GitHub（字重、字符集、使用建议、name 表）：https://github.com/atelier-anchor/smiley-sans
- [S14] Smiley Sans LICENSE（OFL 1.1，保留名 Smiley / 得意黑）：https://github.com/atelier-anchor/smiley-sans/blob/main/LICENSE
- [S15] google/fonts issue #5550（Smiley Sans 因 RFN 未进 Google Fonts 的公开记录）：https://github.com/google/fonts/issues/5550
- [S16] Alibaba Fonts 官方站（免费商用、178 语种）：https://fonts.alibabagroup.com/
- [S17] 阿里巴巴普惠体 2.0 官方 iconfont 详情（9 字重、GB18030/GB2312、法律声明）：https://www.iconfont.cn/fonts/detail?cnid=adI1E7HF7yme
- [S18] Alibaba PuHuiTi — Adobe Fonts：https://fonts.adobe.com/fonts/alibaba-puhuiti
- [S19] MiSans 官方下载与许可（10 字重 + 可变、29,608 glyphs、许可条款）：https://hyperos.mi.com/font/en/download/
- [S20] MiSans 官方 FAQ（免费商用、嵌入署名、可变字体）：https://hyperos.mi.com/font/en/faq
- [S21] LXGW WenKai 霞鹜文楷 — GitHub（3 字重、字符覆盖、授权说明）：https://github.com/lxgw/LxgwWenKai
- [S22] LXGW WenKai OFL（OFL 1.1，保留名 LXGW/霞鹜）：https://github.com/lxgw/LxgwWenKai/blob/main/OFL.txt

### 5.2 拉丁字体

- [S23] Anton — Google Fonts（Regular 400、OFL、Latin/Vietnamese）：https://fonts.google.com/specimen/Anton
- [S24] Archivo — Google Fonts（18 样式、wght/wdth 轴、OFL）：https://fonts.google.com/specimen/Archivo
- [S25] Archivo Black — Google Fonts（单 900、OFL）：https://fonts.google.com/specimen/Archivo+Black
- [S26] Bebas Neue — Google Fonts（单 Regular 400、OFL）：https://fonts.google.com/specimen/Bebas+Neue
- [S27] Oswald — Google Fonts（6 样式、wght 200–700、OFL）：https://fonts.google.com/specimen/Oswald
- [S28] Space Grotesk — Google Fonts（5 样式、wght 300–700、OFL）：https://fonts.google.com/specimen/Space+Grotesk
- [S29] Inter — Google Fonts（18 样式、wght 100–900、opsz 14–32、OFL）：https://fonts.google.com/specimen/Inter
- [S30] Inter — google/fonts METADATA.pb（可变轴、样式、许可）：https://github.com/google/fonts/blob/main/ofl/inter/METADATA.pb
- [S31] IBM Plex — GitHub（Sans/Mono/Serif、字重、OFL）：https://github.com/IBM/plex
- [S32] IBM Plex Sans Variable — GitHub（wght/wdth 轴、实例）：https://github.com/IBM/plex/tree/master/packages/plex-sans-variable
- [S33] Source Sans 3 — Google Fonts（16 样式、wght 200–900、OFL）：https://fonts.google.com/specimen/Source+Sans+3
- [S34] Geist — GitHub（Sans/Mono/Serif、可变字重、OFL）：https://github.com/vercel/geist-font
- [S35] Geist — Google Fonts（18 样式、wght 100–900、OFL）：https://fonts.google.com/specimen/Geist
- [S36] Syne — Google Fonts（5 样式、wght 400–800、OFL）：https://fonts.google.com/specimen/Syne
- [S37] Unbounded — Google Fonts（8 样式、wght 200–900、OFL）：https://fonts.google.com/specimen/Unbounded
- [S38] Instrument Sans — Google Fonts（8 样式、wght 400–700、wdth 75–100、OFL）：https://fonts.google.com/specimen/Instrument+Sans
- [S39] Instrument Sans — GitHub（可变轴、OFL）：https://github.com/Instrument/instrument-sans
- [S40] Instrument Serif — Google Fonts（Regular + Italic、OFL）：https://fonts.google.com/specimen/Instrument+Serif
- [S41] Source Serif 4 — Google Fonts（16 样式、opsz 8–60、wght 200–900、OFL）：https://fonts.google.com/specimen/Source+Serif+4
- [S42] IBM Plex Mono — Google Fonts（8 字重 + 斜体、OFL）：https://fonts.google.com/specimen/IBM+Plex+Mono
- [S43] JetBrains Mono — Google Fonts（16 样式、wght 100–800、OFL）：https://fonts.google.com/specimen/JetBrains+Mono
- [S44] Space Mono — Google Fonts（Regular/Bold + Italic、OFL）：https://fonts.google.com/specimen/Space+Mono
- [S45] Google Fonts Variable Fonts（所有可变轴的官方清单：Archivo、Inter、Oswald、Space Grotesk、Source Sans 3、Source Serif 4、Syne、Unbounded、IBM Plex Sans/Mono、JetBrains Mono 等）：https://fonts.google.com/variablefonts

### 5.3 Figma 与平台行为

- [S46] Figma — Use variable fonts（变量轴、字体来源优先级）：https://help.figma.com/hc/en-us/articles/5579502031511-Use-variable-fonts
- [S47] Figma — Add a font（本地 TTF/OTF、字体安装器、版本一致性）：https://help.figma.com/hc/en-us/articles/360039956894-Add-a-font-to-Figma-Design
- [S48] Figma — Browse and apply fonts（Google Fonts / Installed by you / Variable fonts 过滤器）：https://help.figma.com/hc/en-us/articles/360041308034-Browse-and-apply-fonts
- [S57] Google Fonts — Use Noto（Noto Sans CJK 七字重、可变、语言变体、BMP+非 BMP 汉字）：https://fonts.google.com/noto/use

### 5.4 商业字体

- [S49] Klim Type Foundry — Söhne（16 样式、语言支持、可变轴）：https://klim.co.nz/fonts/soehne
- [S50] Klim Type Foundry — Buy Söhne（桌面 5 用户起、一次性买断、测试字体）：https://klim.co.nz/buy/soehne
- [S51] Klim Type Foundry — 价格调整说明（单款基础价 US$60）：https://klim.co.nz/blog/changes-to-eulas-new-pricing
- [S52] Commercial Type — Druk Collection（US$600，单款 from US$50，永久）：https://commercialtype.com/catalog/druk
- [S53] Commercial Type — Druk Wide（US$200，单款 from US$50，永久）：https://commercialtype.com/catalog/druk_wide
- [S54] Commercial Type — Druk Condensed（US$150，单款 from US$50，永久）：https://commercialtype.com/catalog/druk_condensed

### 5.5 字形与许可技术说明

- [S55] Adobe CJK Type Blog — Source Han Sans vs Source Sans Pro & Source Code Pro（拉丁来源、放大比例 113%/115%）：https://ccjktype.fonts.adobe.com/2015/01/shs-vs-ssp-and-scp.html
- [S56] Source Han Serif 2.003 Release Note（Windows 旧版 CFF2 可变字体兼容警告）：https://github.com/adobe-fonts/source-han-serif/releases/tag/2.003R




