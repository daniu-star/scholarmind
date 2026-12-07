"""按刊导出规格测试：四个期刊格式必须在字号/边距/表格样式上真的不同。

背景：改造前四个格式只差页边距（正文一律 12pt），用户选《新闻与传播研究》
与选「通用」导出的文档几乎一样，承诺没兑现。
"""
import io
import zipfile

import pytest

from src.backend.services.journal_formatter import (
    JOURNAL_SPECS,
    JournalFormatter,
    XwycbyjFormatter,
)

MD = """# 一、导论

本研究以 1200 份样本检验假设。

| 指标 | 均值 | 标准差 |
| --- | --- | --- |
| 信任 | 4.12 | 0.87 |

## 二级标题

正文第二段。
"""


def _docx_xml(raw: bytes) -> str:
    with zipfile.ZipFile(io.BytesIO(raw)) as zf:
        return zf.read('word/document.xml').decode('utf-8')


def test_four_styles_have_distinct_specs():
    specs = JournalFormatter.list_specs()
    assert set(specs) == {'gjxwj', 'xwycbyj', 'xwahz', 'generic'}
    assert specs['gjxwj']['body_pt'] == 10.5
    assert specs['xwycbyj']['body_pt'] == 10.5
    assert specs['generic']['body_pt'] == 12
    # 页边距必须是每刊自己的值，不能全用默认
    assert specs['gjxwj']['margins_cm']['left'] == 3.5
    assert specs['xwycbyj']['margins_cm']['top'] == 3


def test_gjxwj_and_generic_differ_in_body_size():
    a = _docx_xml(JournalFormatter.get_formatter('gjxwj').format(MD, title='题'))
    b = _docx_xml(JournalFormatter.get_formatter('generic').format(MD, title='题'))
    # 五号 = 21 half-points，小四 = 24 half-points
    assert 'w:sz w:val="21"' in a
    assert 'w:sz w:val="24"' in b
    assert a != b


def test_markdown_table_becomes_three_line_table():
    raw = JournalFormatter.get_formatter('xwycbyj').format(MD, title='题')
    xml = _docx_xml(raw)
    assert '<w:tbl>' in xml
    # 三线表：竖向边框应为 nil
    assert 'w:val="nil"' in xml
    # 顶线/底线的粗线 sz=12
    assert 'w:sz="12"' in xml
    assert 'w:sz="6"' in xml


def test_line_spacing_and_first_line_indent_applied():
    raw = JournalFormatter.get_formatter('generic').format(MD, title='题')
    xml = _docx_xml(raw)
    # 行距 1.5 倍 = 360 twips
    assert 'w:line="360"' in xml
    # 首行缩进两字 ≈ 24pt = 480 twips
    assert 'w:firstLine="480"' in xml


def test_xwycbyj_declares_page_footnote_gap():
    """该刊要求页下注，当前实现只能文末注释 —— 规格里必须显式写明，不假装合规。"""
    spec = JOURNAL_SPECS['xwycbyj']
    assert '页下注' in spec['note']
    assert XwycbyjFormatter.body_font_size == 10.5


def test_empty_content_still_exportable():
    """只有标题没有正文时不能崩。"""
    raw = JournalFormatter.get_formatter('generic').format('', title='空文')
    assert len(raw) > 5000
