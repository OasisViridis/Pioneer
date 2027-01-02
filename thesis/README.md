# Pioneer 毕业论文工程模板（GB/T 7713.1-2025）

本目录用于分章起草毕业论文正文（Markdown），并一键编译为符合中国国家标准（`GB/T 7713.1-2025`、`GB/T 7713.2-2022`、`GB/T 7714-2025`、`GB/T 15834-2011`、`GB/T 15835-2011`）的 `.docx` 文档。

## 目录结构

- `thesis.config.json`：题目、页面边距、字体字号与行距配置（个人姓名/学号/导师建议放入 `.private/thesis-meta.json`，通过 `--meta` 传入，不提交进 Git）。其中 `titleEn`（`Design and Implementation of a Modular Agent Interaction System in TypeScript`）目前为暂用工作译稿，仍待本人或指导教师最终确认。
- `requirements.txt`：构建脚本依赖声明（`python-docx>=1.2.0`）。
- `chapters/`：七章完整毕业论文正文（`00-abstract.md`、`01-introduction.md` ～ `07-conclusion.md`、`90-references.md`、`91-acknowledgements.md`、`92-appendix.md`）
- `course-ch1-3/`：前三章课程进度提交快照（历史归档，原样保留，不随 Option 2 架构迁移覆盖）
- `assets/`：插图目录（放入 `.png` 后在正文写 `![图4-1 说明](assets/fig4-1.png)`；图片未就位时会自动渲染虚线占位框）
- `render_figures.mjs`：第 4 章学术架构图可复现生成脚本（基于 Playwright Chromium 与仓库离线 `NotoSansSC-Variable.woff2` 字体，2× DPI 输出 `thesis/assets/fig4-*.png`）
- `build_docx.py`：`.docx` 构建脚本（输出至已加入 `.gitignore` 的 `thesis/dist/`）

## 环境准备与常用构建命令

```powershell
# 0. 安装构建依赖（建议在虚拟环境执行）
python -m pip install -r thesis/requirements.txt

# 1. 生成前三章课程提交版（含私有封面信息 + 自动更新目录 + PDF 预览）
python thesis/build_docx.py --chapters-dir thesis/course-ch1-3 --subtitle "本科毕业论文（设计）" --meta .private/thesis-meta.json --out "thesis/dist/基于TypeScript的模块化智能体交互系统设计与实现-前三章-<姓名>.docx" --pdf

# 2. 生成七章完整论文 .docx（chapters/ 目录）并导出 PDF 预览
python thesis/build_docx.py --meta .private/thesis-meta.json --pdf

# 3. 仅导出指定章节草稿（如第 4、5 章，自动生成对应节选副标题）
python thesis/build_docx.py --chapters 4 5 --out thesis/dist/thesis-ch4-5.docx

# 4. 重新渲染第 4 章 4 张高 DPI 学术插图（PowerShell 下先清除 ELECTRON_RUN_AS_NODE）
Remove-Item Env:ELECTRON_RUN_AS_NODE -ErrorAction SilentlyContinue
node thesis/render_figures.mjs
```

## Markdown 写作约定

1. **标题层级**：正文文件内 `# 第1章 ...` 对应一级标题（自动换新页），`## 1.1 ...` 对应二级，`### 1.1.1 ...` 对应三级，尽量不超过四级。
2. **插图**：独立成行写 `![图4-1 系统总体架构图](assets/fig4-1.png)`，图题自动排在图下方居中。
3. **三线表**：在 Markdown 表格前一行写 `表: 表3-1 角色与功能需求清单`，脚本自动渲染学术三线表并开启跨页重复表头。
4. **参考文献角标**：正文直接写 `[1]` 或 `[2-4]`，自动转为上标；文末在 `90-references.md` 按 `[1] 作者. 题名[J]...` 格式编写，自动悬挂缩进。
5. **代码清单**：代码块前一行写 `代码清单: 代码清单 5-1 受控 IPC 通道定义`，随后用 ```` ```ts ```` 包裹；正文仅放关键接口（建议 10～25 行以内），大段源码放附录。
6. **公式**：用 `$$ ... (3-1) $$` 单独成行，公式自动居中、编号 `(3-1)` 自动右对齐。
