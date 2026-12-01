from pathlib import Path

from pptx import Presentation
from pptx.dml.color import RGBColor
from pptx.enum.text import PP_ALIGN, MSO_ANCHOR
from pptx.util import Inches, Pt
from pptx.oxml.ns import qn

ROOT = Path(__file__).resolve().parents[3]
ASSETS = ROOT / "docs" / "exhibition" / "assets"
OUT = ROOT / "docs" / "exhibition" / "Pioneer-展览-4页.pptx"

INK = RGBColor(0x2C, 0x35, 0x47)
MUTED = RGBColor(0x64, 0x69, 0x6F)
NAVY = RGBColor(0x33, 0x3C, 0x50)
PAPER = RGBColor(0xFD, 0xFC, 0xFA)
MINT = RGBColor(0xDC, 0xE9, 0xDF)
GOLD = RGBColor(0xC6, 0xAF, 0x94)

prs = Presentation()
prs.slide_width = Inches(13.333)
prs.slide_height = Inches(7.5)
blank = prs.slide_layouts[6]


def set_run_font(run, size, bold=False, color=INK, font="Microsoft YaHei"):
    run.font.name = font
    run.font.size = Pt(size)
    run.font.bold = bold
    run.font.color.rgb = color
    rPr = run._r.get_or_add_rPr()
    rFonts = rPr.find(qn("a:latin"))
    if rFonts is None:
        rFonts = rPr.makeelement(qn("a:latin"), {})
        rPr.append(rFonts)
    rFonts.set("typeface", font)
    ea = rPr.find(qn("a:ea"))
    if ea is None:
        ea = rPr.makeelement(qn("a:ea"), {})
        rPr.append(ea)
    ea.set("typeface", font)


def text_box(slide, left, top, width, height, text, size, bold=False, color=INK, align=PP_ALIGN.LEFT):
    box = slide.shapes.add_textbox(Inches(left), Inches(top), Inches(width), Inches(height))
    box.text_frame.word_wrap = True
    box.text_frame.margin_left = 0
    box.text_frame.margin_right = 0
    p = box.text_frame.paragraphs[0]
    p.alignment = align
    run = p.add_run()
    run.text = text
    set_run_font(run, size, bold, color)
    return box


def bullet_list(slide, left, top, width, height, items, size=17, color=INK):
    box = slide.shapes.add_textbox(Inches(left), Inches(top), Inches(width), Inches(height))
    tf = box.text_frame
    tf.word_wrap = True
    for index, item in enumerate(items):
        p = tf.paragraphs[0] if index == 0 else tf.add_paragraph()
        p.space_after = Pt(8)
        run = p.add_run()
        run.text = f"· {item}"
        set_run_font(run, size, False, color)
    return box


def background(slide):
    fill = slide.background.fill
    fill.solid()
    fill.fore_color.rgb = PAPER


def footer(slide, page):
    text_box(slide, 0.8, 7.05, 8, 0.3, "Pioneer · 2026-12-09 毕业设计展览", 10, False, MUTED)
    text_box(slide, 12.0, 7.05, 0.6, 0.3, str(page), 10, False, MUTED, PP_ALIGN.RIGHT)


def add_image(slide, path, left, top, width, height):
    slide.shapes.add_picture(str(path), Inches(left), Inches(top), Inches(width), Inches(height))


# 1. Problem & goal
slide = prs.slides.add_slide(blank)
background(slide)
text_box(slide, 0.8, 0.55, 7.2, 0.5, "PIONEER · 模块化智能体交互系统", 12, True, GOLD)
text_box(slide, 0.8, 1.1, 7.4, 1.4, "从哪个项目继续？", 40, True, INK)
text_box(slide, 0.8, 2.55, 6.7, 1.0, "工作是任务，不是窗口。Pioneer 把工作区首页、会话标签与按需面板收在一张安静的工作台里。", 18, False, MUTED)
bullet_list(slide, 0.8, 3.75, 6.6, 2.6, [
    "任务散落在聊天、文件与终端里，找回上下文成本高。",
    "目标：可恢复的工作区 + 会话主轴 + 真实权限边界。",
    "设计基线：Pioneer v5；真实能力与设计目标分开记录。",
], 17)
add_image(slide, ASSETS / "01-library.png", 7.55, 1.05, 5.2, 5.4)
footer(slide, 1)

# 2. System & modules
slide = prs.slides.add_slide(blank)
background(slide)
text_box(slide, 0.8, 0.55, 7.0, 0.5, "系统与模块", 12, True, GOLD)
text_box(slide, 0.8, 1.05, 7.2, 0.9, "一条主轴，按需展开", 32, True, INK)
bullet_list(slide, 0.8, 2.1, 6.6, 4.4, [
    "Library：工作区首页，搜索、置顶、快速任务与最近会话。",
    "Session Tabs：会话标签承载任务；关闭只隐藏，不删除、不停止。",
    "Conversation + Panels：对话默认主轴，上下文/改动/日志/产物按需停靠。",
    "Harness：真实只读工具、单次 Grant、63 KiB 编辑、Diff 与运行日志。",
    "设置：偏好真实持久化，坏档先备份；能力与授权分开。",
], 16)
add_image(slide, ASSETS / "02-workbench.png", 7.55, 1.05, 5.2, 5.4)
footer(slide, 2)

# 3. Demo path
slide = prs.slides.add_slide(blank)
background(slide)
text_box(slide, 0.8, 0.55, 7.0, 0.5, "展览演示路径", 12, True, GOLD)
text_box(slide, 0.8, 1.05, 7.2, 0.9, "五步走完一次受控任务", 32, True, INK)
bullet_list(slide, 0.8, 2.15, 6.6, 4.3, [
    "1. 在 Library 选择 Pioneer-Exhibition 工作区。",
    "2. 输入一个具体任务，新建会话。",
    "3. 只读运行：勾选外发材料，启动受控读文件。",
    "4. 查看运行日志与结果；停止只在真实终态后显示已停止。",
    "5. 打开改动/结果审阅；预览不是验收，应用不是交付。",
], 17)
add_image(slide, ASSETS / "03-controlled-run.png", 7.55, 1.05, 5.2, 5.4)
bar = slide.shapes.add_shape(1, Inches(7.55), Inches(6.55), Inches(5.2), Inches(0.45))
bar.fill.solid()
bar.fill.fore_color.rgb = NAVY
bar.line.fill.background()
text_box(slide, 7.75, 6.6, 4.8, 0.3, "离线受控演示 · 不调用真实模型", 12, True, PAPER)
footer(slide, 3)

# 4. Real / preview boundary
slide = prs.slides.add_slide(blank)
background(slide)
text_box(slide, 0.8, 0.55, 7.0, 0.5, "真实与预览边界", 12, True, GOLD)
text_box(slide, 0.8, 1.05, 7.2, 0.9, "真实能力，不靠设计稿证明", 30, True, INK)
bullet_list(slide, 0.8, 2.05, 6.5, 4.4, [
    "真实：Electron 外壳、Library、会话标签、受控只读 Run、停止、结果审阅、Diff、设置持久化。",
    "离线受控：展览适配器由构建注入，不联网、不调用真实模型。",
    "设计预览：命令面板、收件箱、8 模块 PNode、终端/验收/交付仍为后续，不冒充已实现。",
    "下一步：#98 对话/Composer、#99 面板 v2、#23 命令许可、#27 Windows 人工矩阵。",
], 15)
add_image(slide, ASSETS / "05-settings.png", 7.55, 1.05, 5.2, 5.4)
footer(slide, 4)

OUT.parent.mkdir(parents=True, exist_ok=True)
prs.save(OUT)
print(OUT)
