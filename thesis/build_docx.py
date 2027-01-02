# -*- coding: utf-8 -*-
"""Build a GB/T 7713.1-2025 compliant Chinese thesis .docx from modular Markdown files.

Features:
- Separate OOXML sections:
  - Cover page: no header/footer/page number
  - Front matter (Chinese abstract, English abstract, TOC): upper Roman numerals (I, II, ...)
  - Main body & back matter (Chapter 1 .. References, Ack, Appendix): Arabic numerals from 1
- Dual-font tokenization: Chinese -> 宋体/黑体, ASCII/Latin/digits -> Times New Roman
- Every Chapter (Heading 1) starts on a new page
- Academic three-line tables (三线表) with repeating header row across pages
- Figures with bottom captions (and graceful placeholder boxes when asset is missing)
- Fenced code blocks & numbered display equations
- Hanging-indent GB/T 7714 reference entries & inline [1] superscript citations
"""

from __future__ import annotations

import argparse
import json
import os
import re
import subprocess
import sys
from pathlib import Path
from typing import Any

from docx import Document
from docx.enum.table import WD_ALIGN_VERTICAL, WD_TABLE_ALIGNMENT
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.oxml import OxmlElement, parse_xml
from docx.oxml.ns import nsdecls, qn
from docx.shared import Cm, Pt, RGBColor

THESIS_DIR = Path(__file__).resolve().parent
CHAPTERS_DIR = THESIS_DIR / "chapters"
DEFAULT_CONFIG = THESIS_DIR / "thesis.config.json"
DEFAULT_OUT = THESIS_DIR / "dist" / "thesis.docx"

# Matches CJK / full-width punctuation vs ASCII/Latin runs
CJK_CHUNK_RE = re.compile(
    r"([\u4e00-\u9fff\u3000-\u303f\uff00-\uffef\u2000-\u206f\u2190-\u21ff]+)"
)
INLINE_TOKEN_RE = re.compile(
    r"(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`|\^\[[0-9,\s\-–]+\]|\[[0-9]+(?:\s*[-–,]\s*[0-9]+)*\])"
)
IMAGE_RE = re.compile(r"^!\[([^\]]*)\]\(([^)]+)\)\s*$")
CAP_PREFIX_RE = re.compile(r"^(?:表|Table)\s*[:：]\s*(.+)$", re.IGNORECASE)
CODE_CAP_PREFIX_RE = re.compile(r"^(?:代码清单|Listing)\s*[:：]\s*(.+)$", re.IGNORECASE)
REF_ENTRY_RE = re.compile(r"^\[(\d+)\]\s*(.+)$")


def load_config(config_path: Path, meta_override: Path | None) -> dict[str, Any]:
    with config_path.open("r", encoding="utf-8") as f:
        cfg = json.load(f)
    if meta_override and meta_override.exists():
        with meta_override.open("r", encoding="utf-8") as f:
            override = json.load(f)
        for k, v in override.items():
            if isinstance(v, dict) and isinstance(cfg.get(k), dict):
                cfg[k].update(v)
            else:
                cfg[k] = v
    return cfg


def clear_theme_fonts(rfonts: OxmlElement) -> None:
    for attr in ("w:asciiTheme", "w:hAnsiTheme", "w:eastAsiaTheme", "w:cstheme"):
        if rfonts.get(qn(attr)) is not None:
            del rfonts.attrib[qn(attr)]


def set_rfonts(rpr: OxmlElement, ascii_font: str, eastasia_font: str) -> None:
    rfonts = rpr.find(qn("w:rFonts"))
    if rfonts is None:
        rfonts = OxmlElement("w:rFonts")
        rpr.insert(0, rfonts)
    clear_theme_fonts(rfonts)
    rfonts.set(qn("w:ascii"), ascii_font)
    rfonts.set(qn("w:hAnsi"), ascii_font)
    rfonts.set(qn("w:eastAsia"), eastasia_font)
    rfonts.set(qn("w:cs"), ascii_font)


def style_run(
    run,
    size_pt: float,
    zh_font: str,
    en_font: str,
    bold: bool = False,
    italic: bool = False,
    superscript: bool = False,
    color: RGBColor = RGBColor(0, 0, 0),
    is_code: bool = False,
    code_font: str = "Consolas",
) -> None:
    run.font.size = Pt(size_pt)
    run.font.bold = bold
    run.font.italic = italic
    run.font.superscript = superscript
    run.font.color.rgb = color
    rpr = run._element.get_or_add_rPr()
    if is_code:
        run.font.name = code_font
        set_rfonts(rpr, code_font, zh_font)
    else:
        run.font.name = en_font
        set_rfonts(rpr, en_font, zh_font)


def add_mixed_text(
    p,
    text: str,
    size_pt: float,
    zh_font: str,
    en_font: str,
    code_font: str,
    base_bold: bool = False,
    base_italic: bool = False,
    cite_superscript: bool = True,
) -> None:
    """Emit runs with per-chunk CJK/ASCII fonts plus inline markdown (**bold**, *italic*, `code`, [1])."""
    parts = INLINE_TOKEN_RE.split(text)
    for part in parts:
        if not part:
            continue
        bold = base_bold
        italic = base_italic
        superscript = False
        is_code = False
        payload = part

        if part.startswith("**") and part.endswith("**") and len(part) > 4:
            bold = True
            payload = part[2:-2]
        elif part.startswith("*") and part.endswith("*") and len(part) > 2:
            italic = True
            payload = part[1:-1]
        elif part.startswith("`") and part.endswith("`") and len(part) > 2:
            is_code = True
            payload = part[1:-1]
        elif part.startswith("^[") and part.endswith("]"):
            superscript = True
            payload = part[1:]
        elif cite_superscript and re.fullmatch(r"\[[0-9]+(?:\s*[-–,]\s*[0-9]+)*\]", part):
            superscript = True
            payload = part

        if is_code:
            run = p.add_run(payload)
            style_run(
                run,
                max(size_pt - 1.0, 9.0),
                zh_font,
                en_font,
                bold=bold,
                italic=italic,
                is_code=True,
                code_font=code_font,
            )
            continue

        for sub in CJK_CHUNK_RE.split(payload):
            if not sub:
                continue
            run = p.add_run(sub)
            is_cjk = bool(CJK_CHUNK_RE.fullmatch(sub))
            style_run(
                run,
                size_pt,
                zh_font,
                en_font,
                bold=bold,
                italic=italic,
                superscript=superscript,
                is_code=False,
                code_font=code_font,
            )
            if is_cjk:
                run.font.name = zh_font


def patch_doc_defaults(doc: Document, zh_font: str, en_font: str) -> None:
    styles_el = doc.styles.element
    doc_defaults = styles_el.find(qn("w:docDefaults"))
    if doc_defaults is None:
        return
    rpr_default = doc_defaults.find(qn("w:rPrDefault"))
    if rpr_default is None:
        return
    rpr = rpr_default.find(qn("w:rPr"))
    if rpr is None:
        return
    set_rfonts(rpr, en_font, zh_font)
    lang = rpr.find(qn("w:lang"))
    if lang is None:
        lang = OxmlElement("w:lang")
        rpr.append(lang)
    lang.set(qn("w:val"), "en-US")
    lang.set(qn("w:eastAsia"), "zh-CN")

    # Tell Word to auto-update TOC/page fields on open
    settings_el = doc.settings.element
    if settings_el.find(qn("w:updateFields")) is None:
        uf = OxmlElement("w:updateFields")
        uf.set(qn("w:val"), "true")
        settings_el.append(uf)


def configure_styles(doc: Document, cfg: dict[str, Any]) -> None:
    typo = cfg["typography"]
    zh_body = typo["zhBodyFont"]
    zh_head = typo["zhHeadingFont"]
    en_font = typo["enFont"]

    patch_doc_defaults(doc, zh_body, en_font)

    normal = doc.styles["Normal"]
    normal.font.name = en_font
    normal.font.size = Pt(typo["bodySizePt"])
    normal.font.color.rgb = RGBColor(0, 0, 0)
    set_rfonts(normal.element.get_or_add_rPr(), en_font, zh_body)
    normal.paragraph_format.space_before = Pt(0)
    normal.paragraph_format.space_after = Pt(0)
    normal.paragraph_format.line_spacing = typo["lineSpacing"]

    heading_specs = (
        ("Heading 1", typo["h1SizePt"], 12, 12, True),
        ("Heading 2", typo["h2SizePt"], 6, 6, False),
        ("Heading 3", typo["h3SizePt"], 4, 4, False),
        ("Heading 4", typo["h4SizePt"], 2, 2, False),
    )
    for style_name, size_pt, before_pt, after_pt, page_break in heading_specs:
        st = doc.styles[style_name]
        st.font.name = en_font
        st.font.size = Pt(size_pt)
        st.font.bold = True
        st.font.color.rgb = RGBColor(0, 0, 0)
        set_rfonts(st.element.get_or_add_rPr(), en_font, zh_head)
        st.paragraph_format.space_before = Pt(before_pt)
        st.paragraph_format.space_after = Pt(after_pt)
        st.paragraph_format.line_spacing = typo["lineSpacing"]
        st.paragraph_format.first_line_indent = Pt(0)
        st.paragraph_format.keep_with_next = True
        st.paragraph_format.page_break_before = page_break


def apply_section_geometry(sec, cfg: dict[str, Any]) -> None:
    p = cfg["page"]
    sec.page_width = Cm(p["widthCm"])
    sec.page_height = Cm(p["heightCm"])
    sec.top_margin = Cm(p["topMarginCm"])
    sec.bottom_margin = Cm(p["bottomMarginCm"])
    sec.left_margin = Cm(p["leftMarginCm"])
    sec.right_margin = Cm(p["rightMarginCm"])
    sec.header_distance = Cm(p["headerDistanceCm"])
    sec.footer_distance = Cm(p["footerDistanceCm"])


def set_section_page_numbering(sec, fmt: str, start: int | None = None) -> None:
    """Set w:pgNumType fmt ('upperRoman' | 'decimal') and optional start value."""
    sect_pr = sec._sectPr
    existing = sect_pr.find(qn("w:pgNumType"))
    if existing is not None:
        sect_pr.remove(existing)
    pg_num = OxmlElement("w:pgNumType")
    pg_num.set(qn("w:fmt"), fmt)
    if start is not None:
        pg_num.set(qn("w:start"), str(start))
    sect_pr.append(pg_num)


def append_field(p, field_instr: str, size_pt: float, zh_font: str, en_font: str) -> None:
    run_begin = p.add_run()
    style_run(run_begin, size_pt, zh_font, en_font)
    fld_begin = OxmlElement("w:fldChar")
    fld_begin.set(qn("w:fldCharType"), "begin")
    run_begin._element.append(fld_begin)

    run_instr = p.add_run()
    style_run(run_instr, size_pt, zh_font, en_font)
    instr = OxmlElement("w:instrText")
    instr.set(qn("xml:space"), "preserve")
    instr.text = f" {field_instr} "
    run_instr._element.append(instr)

    run_sep = p.add_run()
    style_run(run_sep, size_pt, zh_font, en_font)
    fld_sep = OxmlElement("w:fldChar")
    fld_sep.set(qn("w:fldCharType"), "separate")
    run_sep._element.append(fld_sep)

    run_val = p.add_run("1")
    style_run(run_val, size_pt, zh_font, en_font)

    run_end = p.add_run()
    style_run(run_end, size_pt, zh_font, en_font)
    fld_end = OxmlElement("w:fldChar")
    fld_end.set(qn("w:fldCharType"), "end")
    run_end._element.append(fld_end)


def set_paragraph_bottom_border(p, color_hex: str = "444444", sz: str = "6") -> None:
    ppr = p._p.get_or_add_pPr()
    pbdr = OxmlElement("w:pBdr")
    bottom = OxmlElement("w:bottom")
    bottom.set(qn("w:val"), "single")
    bottom.set(qn("w:sz"), sz)
    bottom.set(qn("w:space"), "4")
    bottom.set(qn("w:color"), color_hex)
    pbdr.append(bottom)
    ppr.append(pbdr)


def setup_header_footer(sec, cfg: dict[str, Any], header_text: str | None, show_page_num: bool) -> None:
    typo = cfg["typography"]
    zh_body = typo["zhBodyFont"]
    en_font = typo["enFont"]
    code_font = typo["codeFont"]

    sec.header.is_linked_to_previous = False
    sec.footer.is_linked_to_previous = False

    hp = sec.header.paragraphs[0]
    hp.text = ""
    hp.alignment = WD_ALIGN_PARAGRAPH.CENTER
    hp.paragraph_format.space_before = Pt(0)
    hp.paragraph_format.space_after = Pt(2)
    if header_text:
        add_mixed_text(
            hp,
            header_text,
            typo["headerSizePt"],
            zh_body,
            en_font,
            code_font,
            cite_superscript=False,
        )
        set_paragraph_bottom_border(hp, "555555", "6")

    fp = sec.footer.paragraphs[0]
    fp.text = ""
    fp.alignment = WD_ALIGN_PARAGRAPH.CENTER
    fp.paragraph_format.space_before = Pt(0)
    fp.paragraph_format.space_after = Pt(0)
    if show_page_num:
        append_field(fp, "PAGE", typo["footerSizePt"], zh_body, en_font)


def para_format(
    p,
    before_pt: float = 0,
    after_pt: float = 0,
    line: float = 1.5,
    indent_pt: float = 0,
    align: WD_ALIGN_PARAGRAPH | None = None,
    keep_next: bool = False,
    page_break_before: bool = False,
    left_indent_pt: float = 0,
) -> None:
    pf = p.paragraph_format
    pf.space_before = Pt(before_pt)
    pf.space_after = Pt(after_pt)
    pf.line_spacing = line
    pf.first_line_indent = Pt(indent_pt)
    pf.left_indent = Pt(left_indent_pt)
    pf.right_indent = Pt(0)
    if align is not None:
        p.alignment = align
    if keep_next:
        pf.keep_with_next = True
    if page_break_before:
        pf.page_break_before = True


def build_cover(
    doc: Document,
    cfg: dict[str, Any],
    is_demo: bool,
    args_subtitle: str | None = None,
    chapter_nums: list[int] | None = None,
) -> None:
    typo = cfg["typography"]
    zh_body = typo["zhBodyFont"]
    zh_head = typo["zhHeadingFont"]
    en_font = typo["enFont"]
    code_font = typo["codeFont"]

    school_line = cfg.get("school") or "【学校名称待填】"
    p = doc.add_paragraph()
    para_format(p, 18, 6, 1.5, 0, WD_ALIGN_PARAGRAPH.CENTER)
    add_mixed_text(p, school_line, 18, zh_head, en_font, code_font, base_bold=True, cite_superscript=False)

    subtitle = args_subtitle if args_subtitle is not None else cfg.get("subtitle", "本科毕业论文（设计）")
    if is_demo and args_subtitle is None:
        if chapter_nums == [1, 2, 3]:
            subtitle = f"{subtitle}（前三章进度稿）"
        elif chapter_nums:
            ch_label = "、".join(str(n) for n in chapter_nums)
            subtitle = f"{subtitle}（第 {ch_label} 章进度稿）"
        else:
            subtitle = f"{subtitle}（部分章节进度稿）"
    p = doc.add_paragraph()
    para_format(p, 0, 36, 1.5, 0, WD_ALIGN_PARAGRAPH.CENTER)
    add_mixed_text(p, subtitle, 22, zh_head, en_font, code_font, base_bold=True, cite_superscript=False)

    p = doc.add_paragraph()
    para_format(p, 12, 12, 1.4, 0, WD_ALIGN_PARAGRAPH.CENTER)
    add_mixed_text(p, f"题目：{cfg['titleZh']}", 18, zh_head, en_font, code_font, base_bold=True, cite_superscript=False)

    p = doc.add_paragraph()
    para_format(p, 0, 48, 1.3, 0, WD_ALIGN_PARAGRAPH.CENTER)
    add_mixed_text(p, cfg["titleEn"], 14, zh_body, en_font, code_font, base_bold=True, cite_superscript=False)

    meta_rows = [
        ("学　　院", cfg.get("college") or "【学院待填】"),
        ("专　　业", cfg.get("major") or "数字媒体技术"),
        ("年级班级", cfg.get("grade") or "【年级班级待填】"),
        ("学生姓名", cfg.get("author") or "【姓名待填】"),
        ("学　　号", cfg.get("studentId") or "【学号待填】"),
        ("指导教师", cfg.get("advisor") or "【指导教师待填】"),
        ("完成日期", cfg.get("date") or "2027 年 5 月"),
    ]
    tbl = doc.add_table(rows=len(meta_rows), cols=2)
    tbl.alignment = WD_TABLE_ALIGNMENT.CENTER
    tbl.autofit = False
    # Remove all borders except bottom underline on value column
    tbl_pr = tbl._tbl.tblPr
    tbl_borders = parse_xml(
        f'<w:tblBorders {nsdecls("w")}>'
        '<w:top w:val="none"/><w:left w:val="none"/>'
        '<w:bottom w:val="none"/><w:right w:val="none"/>'
        '<w:insideH w:val="none"/><w:insideV w:val="none"/>'
        "</w:tblBorders>"
    )
    tbl_pr.append(tbl_borders)

    for idx, (label, val) in enumerate(meta_rows):
        row = tbl.rows[idx]
        tr_pr = row._tr.get_or_add_trPr()
        tr_pr.append(parse_xml(f'<w:trHeight {nsdecls("w")} w:val="460" w:hRule="atLeast"/>'))
        c0, c1 = row.cells[0], row.cells[1]
        c0.width = Cm(3.6)
        c1.width = Cm(8.6)
        c0.vertical_alignment = WD_ALIGN_VERTICAL.CENTER
        c1.vertical_alignment = WD_ALIGN_VERTICAL.CENTER

        p0 = c0.paragraphs[0]
        para_format(p0, 0, 0, 1.3, 0, WD_ALIGN_PARAGRAPH.RIGHT)
        add_mixed_text(p0, f"{label}：", 14, zh_body, en_font, code_font, base_bold=True, cite_superscript=False)

        p1 = c1.paragraphs[0]
        para_format(p1, 0, 0, 1.3, 0, WD_ALIGN_PARAGRAPH.CENTER)
        add_mixed_text(p1, val, 14, zh_body, en_font, code_font, cite_superscript=False)
        tc_pr = c1._tc.get_or_add_tcPr()
        tc_pr.append(
            parse_xml(
                f'<w:tcBorders {nsdecls("w")}>'
                '<w:bottom w:val="single" w:sz="6" w:space="0" w:color="000000"/>'
                "</w:tcBorders>"
            )
        )


def build_toc_page(doc: Document, cfg: dict[str, Any]) -> None:
    typo = cfg["typography"]
    zh_body = typo["zhBodyFont"]
    zh_head = typo["zhHeadingFont"]
    en_font = typo["enFont"]
    code_font = typo["codeFont"]

    p = doc.add_paragraph()
    para_format(p, 6, 12, 1.5, 0, WD_ALIGN_PARAGRAPH.CENTER, keep_next=True, page_break_before=True)
    add_mixed_text(p, "目　　录", typo["h1SizePt"], zh_head, en_font, code_font, base_bold=True, cite_superscript=False)

    p_toc = doc.add_paragraph()
    para_format(p_toc, 0, 0, 1.5, 0)
    append_field(p_toc, 'TOC \\o "1-3" \\h \\z \\u', typo["bodySizePt"], zh_body, en_font)


def add_three_line_table(
    doc: Document,
    headers: list[str],
    rows: list[list[str]],
    caption: str | None,
    cfg: dict[str, Any],
) -> None:
    typo = cfg["typography"]
    zh_body = typo["zhBodyFont"]
    zh_head = typo["zhHeadingFont"]
    en_font = typo["enFont"]
    code_font = typo["codeFont"]

    if caption:
        cp = doc.add_paragraph()
        para_format(cp, 8, 4, 1.3, 0, WD_ALIGN_PARAGRAPH.CENTER, keep_next=True)
        add_mixed_text(cp, caption, typo["captionSizePt"], zh_head, en_font, code_font, base_bold=True, cite_superscript=False)

    cols = len(headers)
    tbl = doc.add_table(rows=1 + len(rows), cols=cols)
    tbl.alignment = WD_TABLE_ALIGNMENT.CENTER
    tbl.autofit = False

    def display_len(s: str) -> float:
        return sum(1.8 if ord(ch) > 127 else 1.0 for ch in s)

    usable_cm = cfg["page"]["widthCm"] - cfg["page"]["leftMarginCm"] - cfg["page"]["rightMarginCm"]
    col_weights = []
    for ci in range(cols):
        samples = [display_len(headers[ci])] + [display_len(r[ci]) if ci < len(r) else 0 for r in rows]
        w = max(samples) if samples else 6.0
        col_weights.append(max(4.0, min(w, 42.0)))
    total_w = sum(col_weights) or 1.0
    col_widths_cm = [usable_cm * (w / total_w) for w in col_weights]

    # Table-level outer top/bottom thick lines (1.5pt = sz 12), no vertical/inside lines
    tbl_pr = tbl._tbl.tblPr
    tbl_borders = parse_xml(
        f'<w:tblBorders {nsdecls("w")}>'
        '<w:top w:val="single" w:sz="12" w:space="0" w:color="000000"/>'
        '<w:bottom w:val="single" w:sz="12" w:space="0" w:color="000000"/>'
        '<w:left w:val="none"/><w:right w:val="none"/>'
        '<w:insideH w:val="none"/><w:insideV w:val="none"/>'
        "</w:tblBorders>"
    )
    tbl_pr.append(tbl_borders)

    # Header row: thin bottom line (0.75pt = sz 6) + repeat header on page split
    hdr_row = tbl.rows[0]
    hdr_tr_pr = hdr_row._tr.get_or_add_trPr()
    hdr_tr_pr.append(parse_xml(f'<w:tblHeader {nsdecls("w")}/>'))
    hdr_tr_pr.append(parse_xml(f'<w:cantSplit {nsdecls("w")}/>'))
    for ci, text in enumerate(headers):
        cell = hdr_row.cells[ci]
        cell.width = Cm(col_widths_cm[ci])
        cell.vertical_alignment = WD_ALIGN_VERTICAL.CENTER
        tc_pr = cell._tc.get_or_add_tcPr()
        tc_pr.append(
            parse_xml(
                f'<w:tcBorders {nsdecls("w")}>'
                '<w:bottom w:val="single" w:sz="6" w:space="0" w:color="000000"/>'
                "</w:tcBorders>"
            )
        )
        p = cell.paragraphs[0]
        para_format(p, 2, 2, 1.25, 0, WD_ALIGN_PARAGRAPH.CENTER)
        add_mixed_text(p, text, typo["tableSizePt"], zh_head, en_font, code_font, base_bold=True)

    for ri, row_data in enumerate(rows):
        row = tbl.rows[1 + ri]
        row._tr.get_or_add_trPr().append(parse_xml(f'<w:cantSplit {nsdecls("w")}/>'))
        for ci in range(cols):
            val = row_data[ci] if ci < len(row_data) else ""
            cell = row.cells[ci]
            cell.width = Cm(col_widths_cm[ci])
            cell.vertical_alignment = WD_ALIGN_VERTICAL.CENTER
            p = cell.paragraphs[0]
            para_format(p, 2, 2, 1.25, 0, WD_ALIGN_PARAGRAPH.LEFT)
            add_mixed_text(p, val, typo["tableSizePt"], zh_body, en_font, code_font)

    spacer = doc.add_paragraph()
    para_format(spacer, 0, 4, 1.0, 0)


def add_figure(doc: Document, caption: str, img_rel_path: str, base_dir: Path, cfg: dict[str, Any]) -> None:
    typo = cfg["typography"]
    zh_body = typo["zhBodyFont"]
    en_font = typo["enFont"]
    code_font = typo["codeFont"]

    img_path = Path(img_rel_path)
    if not img_path.is_absolute():
        candidate = (base_dir / img_rel_path).resolve()
        if not candidate.exists():
            candidate = (THESIS_DIR / img_rel_path).resolve()
        img_path = candidate

    if img_path.exists() and img_path.is_file():
        p_img = doc.add_paragraph()
        para_format(p_img, 6, 4, 1.0, 0, WD_ALIGN_PARAGRAPH.CENTER, keep_next=True)
        run = p_img.add_run()
        max_width_cm = cfg["page"]["widthCm"] - cfg["page"]["leftMarginCm"] - cfg["page"]["rightMarginCm"] - 0.5
        run.add_picture(str(img_path), width=Cm(min(13.8, max_width_cm)))
    else:
        # Clean academic figure placeholder box so drafts without final PNGs build cleanly
        tbl = doc.add_table(rows=1, cols=1)
        tbl.alignment = WD_TABLE_ALIGNMENT.CENTER
        cell = tbl.rows[0].cells[0]
        cell.width = Cm(13.0)
        tbl.rows[0]._tr.get_or_add_trPr().append(
            parse_xml(f'<w:trHeight {nsdecls("w")} w:val="1800" w:hRule="atLeast"/>')
        )
        tc_pr = cell._tc.get_or_add_tcPr()
        tc_pr.append(
            parse_xml(
                f'<w:tcBorders {nsdecls("w")}>'
                '<w:top w:val="dashed" w:sz="6" w:color="888888"/>'
                '<w:bottom w:val="dashed" w:sz="6" w:color="888888"/>'
                '<w:left w:val="dashed" w:sz="6" w:color="888888"/>'
                '<w:right w:val="dashed" w:sz="6" w:color="888888"/>'
                "</w:tcBorders>"
            )
        )
        cell.vertical_alignment = WD_ALIGN_VERTICAL.CENTER
        cp = cell.paragraphs[0]
        para_format(cp, 0, 0, 1.3, 0, WD_ALIGN_PARAGRAPH.CENTER, keep_next=True)
        r = cp.add_run(f"【插图占位：{img_rel_path}（请将图片放入 thesis/assets/ 后重新生成）】")
        style_run(r, 10.0, zh_body, en_font, color=RGBColor(110, 110, 110))

    p_cap = doc.add_paragraph()
    para_format(p_cap, 2, 8, 1.3, 0, WD_ALIGN_PARAGRAPH.CENTER)
    add_mixed_text(p_cap, caption, typo["captionSizePt"], zh_body, en_font, code_font, cite_superscript=False)


def add_code_block(doc: Document, lines: list[str], caption: str | None, cfg: dict[str, Any]) -> None:
    typo = cfg["typography"]
    zh_body = typo["zhBodyFont"]
    zh_head = typo["zhHeadingFont"]
    en_font = typo["enFont"]
    code_font = typo["codeFont"]

    if caption:
        cp = doc.add_paragraph()
        para_format(cp, 6, 3, 1.3, 0, WD_ALIGN_PARAGRAPH.CENTER, keep_next=True)
        add_mixed_text(cp, caption, typo["captionSizePt"], zh_head, en_font, code_font, base_bold=True, cite_superscript=False)

    tbl = doc.add_table(rows=1, cols=1)
    tbl.alignment = WD_TABLE_ALIGNMENT.CENTER
    cell = tbl.rows[0].cells[0]
    cell.width = Cm(14.5)
    tc_pr = cell._tc.get_or_add_tcPr()
    tc_pr.append(parse_xml(f'<w:shd {nsdecls("w")} w:fill="F6F6F6"/>'))
    tc_pr.append(
        parse_xml(
            f'<w:tcBorders {nsdecls("w")}>'
            '<w:top w:val="single" w:sz="4" w:color="CCCCCC"/>'
            '<w:bottom w:val="single" w:sz="4" w:color="CCCCCC"/>'
            '<w:left w:val="single" w:sz="4" w:color="CCCCCC"/>'
            '<w:right w:val="single" w:sz="4" w:color="CCCCCC"/>'
            "</w:tcBorders>"
        )
    )
    p = cell.paragraphs[0]
    para_format(p, 2, 2, 1.2, 0, WD_ALIGN_PARAGRAPH.LEFT)
    code_text = "\n".join(lines)
    run = p.add_run(code_text)
    style_run(run, 9.5, zh_body, en_font, is_code=True, code_font=code_font)

    spacer = doc.add_paragraph()
    para_format(spacer, 0, 4, 1.0, 0)


def add_equation(doc: Document, formula: str, eq_num: str | None, cfg: dict[str, Any]) -> None:
    typo = cfg["typography"]
    zh_body = typo["zhBodyFont"]
    en_font = typo["enFont"]

    tbl = doc.add_table(rows=1, cols=3)
    tbl.alignment = WD_TABLE_ALIGNMENT.CENTER
    tbl._tbl.tblPr.append(
        parse_xml(
            f'<w:tblBorders {nsdecls("w")}>'
            '<w:top w:val="none"/><w:left w:val="none"/>'
            '<w:bottom w:val="none"/><w:right w:val="none"/>'
            '<w:insideH w:val="none"/><w:insideV w:val="none"/>'
            "</w:tblBorders>"
        )
    )
    widths = (Cm(2.0), Cm(10.5), Cm(2.0))
    for i, w in enumerate(widths):
        tbl.rows[0].cells[i].width = w
        tbl.rows[0].cells[i].vertical_alignment = WD_ALIGN_VERTICAL.CENTER

    p_mid = tbl.rows[0].cells[1].paragraphs[0]
    para_format(p_mid, 4, 4, 1.2, 0, WD_ALIGN_PARAGRAPH.CENTER)
    r_eq = p_mid.add_run(formula.strip())
    style_run(r_eq, typo["bodySizePt"], zh_body, en_font, italic=True)

    if eq_num:
        p_num = tbl.rows[0].cells[2].paragraphs[0]
        para_format(p_num, 4, 4, 1.2, 0, WD_ALIGN_PARAGRAPH.RIGHT)
        r_num = p_num.add_run(eq_num)
        style_run(r_num, typo["bodySizePt"], zh_body, en_font)


def parse_table_row(line: str) -> list[str]:
    stripped = line.strip()
    if stripped.startswith("|"):
        stripped = stripped[1:]
    if stripped.endswith("|"):
        stripped = stripped[:-1]
    return [c.strip() for c in stripped.split("|")]


def is_table_sep(line: str) -> bool:
    cells = parse_table_row(line)
    return bool(cells) and all(re.fullmatch(r":?-{3,}:?", c.replace(" ", "")) for c in cells)


def render_markdown_file(
    doc: Document,
    md_path: Path,
    cfg: dict[str, Any],
    mode: str = "body",
) -> None:
    """Render one Markdown file into the Word document.

    mode:
      - 'abstract': headings don't trigger Heading 1 TOC/page-break unless '---PAGEBREAK---'
      - 'body': '# ...' maps to Heading 1 (new page), '## ...' to Heading 2, etc.
      - 'references': '# ...' maps to Heading 1, '[1] ...' lines get hanging indent
    """
    typo = cfg["typography"]
    zh_body = typo["zhBodyFont"]
    zh_head = typo["zhHeadingFont"]
    en_font = typo["enFont"]
    code_font = typo["codeFont"]

    lines = md_path.read_text(encoding="utf-8").splitlines()
    i = 0
    pending_table_caption: str | None = None
    pending_code_caption: str | None = None

    while i < len(lines):
        raw = lines[i]
        stripped = raw.strip()

        if not stripped:
            i += 1
            continue

        if stripped.startswith("<!--") and stripped.endswith("-->"):
            i += 1
            continue

        if stripped == "---PAGEBREAK---":
            pending_table_caption = None
            pending_code_caption = None
            p = doc.add_paragraph()
            p.paragraph_format.page_break_before = True
            i += 1
            continue

        # Table / Code caption directive
        cap_m = CAP_PREFIX_RE.match(stripped)
        if cap_m:
            pending_table_caption = cap_m.group(1).strip()
            pending_code_caption = None
            i += 1
            continue

        code_cap_m = CODE_CAP_PREFIX_RE.match(stripped)
        if code_cap_m:
            pending_code_caption = code_cap_m.group(1).strip()
            pending_table_caption = None
            i += 1
            continue

        # Fenced code block
        if stripped.startswith("```"):
            pending_table_caption = None
            code_lines: list[str] = []
            i += 1
            while i < len(lines) and not lines[i].strip().startswith("```"):
                code_lines.append(lines[i])
                i += 1
            add_code_block(doc, code_lines, pending_code_caption, cfg)
            pending_code_caption = None
            i += 1
            continue

        # Display equation $$ ... $$ (optional trailing (3-1))
        if stripped.startswith("$$"):
            pending_table_caption = None
            pending_code_caption = None
            if stripped.endswith("$$") and len(stripped) > 4:
                eq_body = stripped[2:-2].strip()
                i += 1
            else:
                eq_parts: list[str] = []
                i += 1
                while i < len(lines) and not lines[i].strip().startswith("$$"):
                    eq_parts.append(lines[i].strip())
                    i += 1
                eq_body = " ".join(eq_parts)
                i += 1
            eq_num = None
            num_m = re.search(r"(\([0-9]+[-–.][0-9]+\)|（[0-9]+[-–.][0-9]+）|\([0-9]+\))\s*$", eq_body)
            if num_m:
                eq_num = num_m.group(1)
                eq_body = eq_body[: num_m.start()].strip()
            add_equation(doc, eq_body, eq_num, cfg)
            continue

        # Image ![caption](path)
        img_m = IMAGE_RE.match(stripped)
        if img_m:
            pending_table_caption = None
            pending_code_caption = None
            add_figure(doc, img_m.group(1).strip(), img_m.group(2).strip(), md_path.parent.parent, cfg)
            i += 1
            continue

        # Markdown Table
        if "|" in stripped and i + 1 < len(lines) and is_table_sep(lines[i + 1]):
            pending_code_caption = None
            headers = parse_table_row(lines[i])
            i += 2
            rows: list[list[str]] = []
            while i < len(lines) and "|" in lines[i].strip() and lines[i].strip():
                rows.append(parse_table_row(lines[i]))
                i += 1
            add_three_line_table(doc, headers, rows, pending_table_caption, cfg)
            pending_table_caption = None
            continue

        # Headings
        if stripped.startswith("#"):
            m = re.match(r"^(#{1,4})\s+(.+)$", stripped)
            if m:
                pending_table_caption = None
                pending_code_caption = None
                level = len(m.group(1))
                title_text = m.group(2).strip()
                if mode == "abstract":
                    p = doc.add_paragraph()
                    if level == 1:
                        # Title of thesis or Abstract header
                        is_title = not title_text.startswith(("摘", "Abstract"))
                        para_format(
                            p,
                            before_pt=6 if is_title else 12,
                            after_pt=10 if is_title else 8,
                            line=1.4,
                            indent_pt=0,
                            align=WD_ALIGN_PARAGRAPH.CENTER,
                            keep_next=True,
                        )
                        size = 16.0 if is_title else typo["h1SizePt"]
                        add_mixed_text(p, title_text, size, zh_head, en_font, code_font, base_bold=True, cite_superscript=False)
                    else:
                        para_format(p, 6, 4, 1.5, 0, WD_ALIGN_PARAGRAPH.LEFT, keep_next=True)
                        add_mixed_text(p, title_text, typo["h2SizePt"], zh_head, en_font, code_font, base_bold=True, cite_superscript=False)
                else:
                    p = doc.add_paragraph(style=f"Heading {level}")
                    if level == 1:
                        align = WD_ALIGN_PARAGRAPH.CENTER
                        para_format(p, 12, 12, typo["lineSpacing"], 0, align, keep_next=True, page_break_before=True)
                        size = typo["h1SizePt"]
                    elif level == 2:
                        para_format(p, 8, 6, typo["lineSpacing"], 0, WD_ALIGN_PARAGRAPH.LEFT, keep_next=True)
                        size = typo["h2SizePt"]
                    elif level == 3:
                        para_format(p, 4, 4, typo["lineSpacing"], 0, WD_ALIGN_PARAGRAPH.LEFT, keep_next=True)
                        size = typo["h3SizePt"]
                    else:
                        para_format(p, 2, 2, typo["lineSpacing"], 0, WD_ALIGN_PARAGRAPH.LEFT, keep_next=True)
                        size = typo["h4SizePt"]
                    add_mixed_text(p, title_text, size, zh_head, en_font, code_font, base_bold=True, cite_superscript=False)
                i += 1
                continue

        # Blockquote -> styled note or draft placeholder callout
        if stripped.startswith(">"):
            pending_table_caption = None
            pending_code_caption = None
            quote_lines: list[str] = []
            while i < len(lines) and lines[i].strip().startswith(">"):
                quote_lines.append(lines[i].strip().lstrip(">").strip())
                i += 1
            p = doc.add_paragraph()
            para_format(p, 3, 3, 1.4, 0, WD_ALIGN_PARAGRAPH.LEFT, left_indent_pt=18)
            add_mixed_text(p, " ".join(quote_lines), typo["bodySizePt"] - 1.0, zh_body, en_font, code_font)
            continue

        # Bullet / numbered list items
        list_m = re.match(r"^(?:[-*]|\d+\.)\s+(.+)$", stripped)
        if list_m:
            pending_table_caption = None
            pending_code_caption = None
            bullet_prefix = "• " if stripped[0] in "-*" else stripped.split()[0] + " "
            p = doc.add_paragraph()
            para_format(p, 0, 0, typo["lineSpacing"], -14, WD_ALIGN_PARAGRAPH.JUSTIFY, left_indent_pt=38)
            add_mixed_text(p, bullet_prefix + list_m.group(1).strip(), typo["bodySizePt"], zh_body, en_font, code_font)
            i += 1
            continue

        # References entry [1] ...
        if mode == "references":
            ref_m = REF_ENTRY_RE.match(stripped)
            if ref_m:
                pending_table_caption = None
                pending_code_caption = None
                p = doc.add_paragraph()
                para_format(p, 0, 2, 1.35, -21, WD_ALIGN_PARAGRAPH.JUSTIFY, left_indent_pt=21)
                add_mixed_text(
                    p,
                    stripped,
                    typo["refSizePt"],
                    zh_body,
                    en_font,
                    code_font,
                    cite_superscript=False,
                )
                i += 1
                continue

        # Normal paragraph (join soft-wrapped lines until blank line or block starter)
        pending_table_caption = None
        pending_code_caption = None
        para_lines = [stripped]
        i += 1
        while i < len(lines):
            nxt = lines[i].strip()
            if (
                not nxt
                or nxt.startswith(("#", ">", "```", "$$", "---", "!["))
                or re.match(r"^(?:[-*]|\d+\.)\s+", nxt)
                or CAP_PREFIX_RE.match(nxt)
                or CODE_CAP_PREFIX_RE.match(nxt)
                or (mode == "references" and REF_ENTRY_RE.match(nxt))
                or ("|" in nxt and i + 1 < len(lines) and is_table_sep(lines[i + 1]))
            ):
                break
            para_lines.append(nxt)
            i += 1

        text = "".join(para_lines) if any(CJK_CHUNK_RE.search(x) for x in para_lines) else " ".join(para_lines)
        p = doc.add_paragraph()
        # Keywords / Abstract metadata lines don't get 2-char indent if bold label starts at line start
        no_indent = mode == "abstract" and (
            text.startswith("**关键词") or text.startswith("**Keywords")
        )
        indent_pt = 0 if no_indent else typo["firstLineIndentPt"]
        para_format(p, 0, 0, typo["lineSpacing"], indent_pt, WD_ALIGN_PARAGRAPH.JUSTIFY)
        add_mixed_text(p, text, typo["bodySizePt"], zh_body, en_font, code_font)


def select_chapter_files(chapters_dir: Path, chapter_nums: list[int] | None) -> tuple[Path | None, list[Path], list[Path]]:
    all_md = sorted(chapters_dir.glob("*.md"))
    abstract_file = chapters_dir / "00-abstract.md"
    body_files: list[Path] = []
    back_files: list[Path] = []

    for f in all_md:
        if f.name == "00-abstract.md":
            continue
        m = re.match(r"^(\d+)-", f.name)
        if not m:
            continue
        num = int(m.group(1))
        if num >= 90:
            back_files.append(f)
        else:
            if chapter_nums is None or num in chapter_nums:
                body_files.append(f)

    return (abstract_file if abstract_file.exists() else None), body_files, back_files


def export_pdf_and_update_fields(docx_path: Path, pdf_path: Path) -> None:
    """Use local Word COM to update TOC/page fields, save docx, and export PDF."""
    ps_script = f"""
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$ErrorActionPreference = 'Stop'
$docxFull = (Resolve-Path -LiteralPath '{str(docx_path).replace("'", "''")}').Path
$pdfFull = [System.IO.Path]::GetFullPath('{str(pdf_path).replace("'", "''")}')
$word = New-Object -ComObject Word.Application
$word.Visible = $false
$word.DisplayAlerts = 0
$doc = $null
try {{
    $doc = $word.Documents.Open($docxFull)
    foreach ($toc in $doc.TablesOfContents) {{ $toc.Update() }}
    $doc.Fields.Update() | Out-Null
    $doc.Repaginate()
    $pages = $doc.ComputeStatistics(2)
    $doc.Save()
    $doc.ExportAsFixedFormat($pdfFull, 17)
    Write-Output "PDF_PAGES=$pages"
}} finally {{
    if ($doc -ne $null) {{ $doc.Close([ref]0) }}
    $word.Quit()
    [System.Runtime.InteropServices.Marshal]::ReleaseComObject($word) | Out-Null
    [GC]::Collect(); [GC]::WaitForPendingFinalizers()
}}
"""
    res = subprocess.run(
        ["powershell", "-NoProfile", "-Command", ps_script],
        capture_output=True,
        text=True,
        encoding="utf-8",
        errors="replace",
    )
    if res.returncode != 0:
        print("Word COM export warning:", res.stderr.strip(), file=sys.stderr)
    else:
        print(res.stdout.strip())


def build(args: argparse.Namespace) -> None:
    cfg_path = Path(args.config)
    meta_path = Path(args.meta) if args.meta else None
    cfg = load_config(cfg_path, meta_path)

    doc = Document()
    configure_styles(doc, cfg)

    # Section 0: Cover (no header/footer/page number)
    sec0 = doc.sections[0]
    apply_section_geometry(sec0, cfg)
    setup_header_footer(sec0, cfg, header_text=None, show_page_num=False)
    is_demo = args.chapters is not None
    if not args.no_cover:
        build_cover(doc, cfg, is_demo=is_demo, args_subtitle=args.subtitle, chapter_nums=args.chapters)

    chapters_dir = Path(args.chapters_dir)
    abstract_file, body_files, back_files = select_chapter_files(chapters_dir, args.chapters)

    # Section 1: Front Matter (Abstracts + TOC) -> upperRoman page numbers starting at I
    sec1 = doc.add_section()
    apply_section_geometry(sec1, cfg)
    set_section_page_numbering(sec1, fmt="upperRoman", start=1)
    setup_header_footer(sec1, cfg, header_text=cfg["headerText"], show_page_num=True)

    if abstract_file:
        render_markdown_file(doc, abstract_file, cfg, mode="abstract")
    if not args.no_toc:
        build_toc_page(doc, cfg)

    # Section 2: Main Body + Back Matter -> Arabic numerals starting at 1
    sec2 = doc.add_section()
    apply_section_geometry(sec2, cfg)
    set_section_page_numbering(sec2, fmt="decimal", start=1)
    setup_header_footer(sec2, cfg, header_text=cfg["headerText"], show_page_num=True)

    for bf in body_files:
        render_markdown_file(doc, bf, cfg, mode="body")

    for backf in back_files:
        if args.chapters is not None and backf.name.startswith(("91-", "92-")):
            # Partial demo omits Acknowledgements & Appendix unless full build
            continue
        mode = "references" if backf.name.startswith("90-") else "body"
        render_markdown_file(doc, backf, cfg, mode=mode)

    cp = doc.core_properties
    cp.title = cfg["titleZh"]
    cp.subject = cfg.get("subtitle", "本科毕业论文（设计）")
    if cfg.get("author"):
        cp.author = cfg["author"]

    out_path = Path(args.out)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    doc.save(str(out_path))
    print(f"Saved DOCX: {out_path} ({out_path.stat().st_size} bytes)")

    if args.pdf:
        pdf_path = out_path.with_suffix(".pdf")
        export_pdf_and_update_fields(out_path, pdf_path)
        print(f"Saved PDF:  {pdf_path}")


def main() -> None:
    parser = argparse.ArgumentParser(description="Build GB/T 7713.1-2025 thesis DOCX from Markdown chapters.")
    parser.add_argument("--config", default=str(DEFAULT_CONFIG), help="Path to thesis.config.json")
    parser.add_argument("--chapters-dir", default=str(CHAPTERS_DIR), help="Directory containing chapter Markdown files")
    parser.add_argument("--subtitle", default=None, help="Optional cover subtitle override")
    parser.add_argument("--meta", default="", help="Optional private JSON override with author/studentId/school")
    parser.add_argument("--chapters", nargs="+", type=int, default=None, help="Optional chapter numbers, e.g. --chapters 1 2 3")
    parser.add_argument("--out", default=str(DEFAULT_OUT), help="Output .docx path")
    parser.add_argument("--no-cover", action="store_true", help="Skip cover page")
    parser.add_argument("--no-toc", action="store_true", help="Skip TOC page")
    parser.add_argument("--pdf", action="store_true", help="Update TOC fields via Word COM and export PDF")
    args = parser.parse_args()
    build(args)


if __name__ == "__main__":
    main()
