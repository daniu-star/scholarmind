"""
ScholarMind 期刊格式化器
基于 python-docx 实现 4 种期刊格式：
  - gjxwj   国际新闻界
  - xwycbyj 新闻与传播研究
  - xwahz   新闻爱好者
  - generic 通用学术格式
"""
from docx import Document
from docx.shared import Pt, Cm
from docx.enum.text import WD_ALIGN_PARAGRAPH
import io


class BaseFormatter:
    """格式化器基类：提供 Markdown → Word 的基础转换。

    各刊差异集中在这里声明的规格上：字号、行距、首行缩进、标题层级、
    表格样式。子类只需覆盖需要的字段，排版逻辑一律走基类。
    """

    # 正文
    body_font_name = 'SimSun'
    body_font_size = 12          # 小四
    body_line_spacing = 1.5      # 行距倍数
    first_line_indent = True     # 中文正文首行缩进两字
    para_space_after = 0         # 段后间距（pt）

    # 标题
    heading_font_name = 'SimHei'
    heading_sizes = {1: 15, 2: 14, 3: 12}   # 一级/二级/三级标题字号（pt）
    title_size = 16              # 文题字号
    author_size = 12

    # 表格
    table_style = 'three_line'   # three_line | plain
    table_font_size = 10.5

    # 参考文献
    ref_heading = '参考文献'
    ref_hanging_indent_cm = 0.74

    def format(self, content, title=None, author=None):
        doc = Document()
        self.setup_page(doc)
        if title:
            self.add_title(doc, title)
        if author:
            self.add_author(doc, author)
        self.parse_markdown(doc, content)
        buf = io.BytesIO()
        doc.save(buf)
        return buf.getvalue()

    def setup_page(self, doc):
        """A4 页面，标准页边距"""
        for section in doc.sections:
            section.page_width = Cm(21)
            section.page_height = Cm(29.7)
            section.top_margin = Cm(2.54)
            section.bottom_margin = Cm(2.54)
            section.left_margin = Cm(3.17)
            section.right_margin = Cm(3.17)

    def add_title(self, doc, title):
        p = doc.add_paragraph()
        p.alignment = WD_ALIGN_PARAGRAPH.CENTER
        run = p.add_run(title)
        run.font.size = Pt(self.title_size)
        run.font.name = self.heading_font_name
        run.bold = True
        p.paragraph_format.space_after = Pt(12)
        p.paragraph_format.line_spacing = 1.5

    def add_author(self, doc, author):
        p = doc.add_paragraph()
        p.alignment = WD_ALIGN_PARAGRAPH.CENTER
        run = p.add_run(author)
        run.font.size = Pt(self.author_size)
        run.font.name = self.body_font_name
        p.paragraph_format.space_after = Pt(18)

    def parse_markdown(self, doc, content):
        """解析 Markdown 文本并写入 doc"""
        lines = content.split('\n')
        in_code_block = False
        code_lines = []
        table_rows = []
        doc_ = doc

        def flush_table():
            if table_rows:
                self._add_three_line_table(doc_, list(table_rows))
                del table_rows[:]

        for line in lines:
            # 处理代码块
            if line.strip().startswith('```'):
                if in_code_block:
                    # 结束代码块
                    code_text = '\n'.join(code_lines)
                    p = doc.add_paragraph(code_text)
                    for run in p.runs:
                        run.font.name = 'Consolas'
                        run.font.size = Pt(10.5)
                    code_lines = []
                    in_code_block = False
                else:
                    in_code_block = True
                continue
            if in_code_block:
                code_lines.append(line)
                continue

            stripped = line.strip()
            if not stripped:
                flush_table()
                continue

            if not (stripped.startswith('|') and stripped.endswith('|')):
                flush_table()

            # 标题
            if stripped.startswith('### '):
                p = doc.add_heading(stripped[4:], level=3)
                self._style_heading(p, self.heading_font_name, level=3)
            elif stripped.startswith('## '):
                p = doc.add_heading(stripped[3:], level=2)
                self._style_heading(p, self.heading_font_name, level=2)
            elif stripped.startswith('# '):
                p = doc.add_heading(stripped[2:], level=1)
                self._style_heading(p, self.heading_font_name, level=1)
            elif stripped.startswith('> '):
                # 引用块
                p = doc.add_paragraph(stripped[2:])
                p.paragraph_format.left_indent = Cm(1)
                for run in p.runs:
                    run.font.name = self.body_font_name
                    run.font.size = Pt(self.body_font_size)
                    run.italic = True
            elif stripped.startswith('- ') or stripped.startswith('* ') or stripped.startswith('+ '):
                # 无序列表
                p = doc.add_paragraph(stripped[2:], style='List Bullet')
                for run in p.runs:
                    run.font.name = self.body_font_name
                    run.font.size = Pt(self.body_font_size)
            elif stripped.startswith('|') and stripped.endswith('|'):
                # Markdown 表格：收集连续行后一次性建表（三线表）
                table_rows.append(stripped)
                continue
            else:
                # 普通段落（处理行内 Markdown）
                p = doc.add_paragraph()
                self._add_inline_markdown(p, stripped)
                self._style_body(p)

        flush_table()

    def _style_heading(self, paragraph, font_name, level=1):
        """按刊规格设置标题字体与字号"""
        size = self.heading_sizes.get(level, self.heading_sizes[3])
        for run in paragraph.runs:
            run.font.name = font_name
            run.font.size = Pt(size)
            run.bold = True
        paragraph.paragraph_format.space_before = Pt(12 if level <= 2 else 6)
        paragraph.paragraph_format.space_after = Pt(6)
        paragraph.paragraph_format.line_spacing = 1.5

    def _style_body(self, paragraph):
        """正文段落：行距与首行缩进。中文正文缩进两字（约 0.74cm/字）。"""
        pf = paragraph.paragraph_format
        pf.line_spacing = self.body_line_spacing
        pf.space_after = Pt(self.para_space_after)
        if self.first_line_indent:
            pf.first_line_indent = Pt(self.body_font_size * 2)

    def _add_three_line_table(self, doc, rows):
        """Markdown 表格 → 三线表：顶线、表头下细线、底线，中间无竖线。"""
        parsed = []
        for raw in rows:
            cells = [c.strip() for c in raw.strip().strip('|').split('|')]
            if all(set(c) <= set('-: ') and c for c in cells):
                continue  # 分隔行
            parsed.append(cells)
        if not parsed:
            return
        cols = max(len(r) for r in parsed)
        table = doc.add_table(rows=len(parsed), cols=cols)
        table.style = 'Table Grid'
        table.autofit = True
        for r_i, row in enumerate(parsed):
            for c_i in range(cols):
                text = row[c_i] if c_i < len(row) else ''
                cell = table.cell(r_i, c_i)
                cell.text = ''
                p = cell.paragraphs[0]
                run = p.add_run(text)
                run.font.name = self.body_font_name
                run.font.size = Pt(self.table_font_size)
                if r_i == 0:
                    run.bold = True
                p.alignment = WD_ALIGN_PARAGRAPH.CENTER
        self._apply_three_line_borders(table, len(parsed))
        doc.add_paragraph()

    def _apply_three_line_borders(self, table, row_count):
        """三线表边框：表头上方粗线、表头下方细线、表格底部粗线，其余无线。"""
        from docx.oxml import OxmlElement
        from docx.oxml.ns import qn

        def set_edge(cell, edge, size, color='000000'):
            tc_pr = cell._tc.get_or_add_tcPr()
            borders = tc_pr.find(qn('w:tcBorders'))
            if borders is None:
                borders = OxmlElement('w:tcBorders')
                tc_pr.append(borders)
            el = borders.find(qn('w:' + edge))
            if el is None:
                el = OxmlElement('w:' + edge)
                borders.append(el)
            el.set(qn('w:val'), 'single')
            el.set(qn('w:sz'), str(size))
            el.set(qn('w:color'), color)

        def clear_cell(cell):
            tc_pr = cell._tc.get_or_add_tcPr()
            borders = tc_pr.find(qn('w:tcBorders'))
            if borders is None:
                borders = OxmlElement('w:tcBorders')
                tc_pr.append(borders)
            for edge in ('top', 'bottom', 'left', 'right', 'insideH', 'insideV'):
                el = borders.find(qn('w:' + edge))
                if el is None:
                    el = OxmlElement('w:' + edge)
                    borders.append(el)
                el.set(qn('w:val'), 'nil')

        for row in table.rows:
            for cell in row.cells:
                clear_cell(cell)
        # 顶线（粗）与底线（粗）
        for cell in table.rows[0].cells:
            set_edge(cell, 'top', 12)
        for cell in table.rows[-1].cells:
            set_edge(cell, 'bottom', 12)
        # 表头下细线
        if row_count > 1:
            for cell in table.rows[0].cells:
                set_edge(cell, 'bottom', 6)

    def _add_inline_markdown(self, paragraph, text):
        """处理行内 Markdown：**粗体**、*斜体*、`代码`、[链接](url)"""
        import re
        # 简单解析：按顺序匹配粗体、斜体、代码、链接
        pattern = re.compile(
            r'(\*\*([^*]+)\*\*)'      # **粗体**
            r'|(\*([^*]+)\*)'          # *斜体*
            r'|(`([^`]+)`)'            # `代码`
            r'|(\[([^\]]+)\]\([^)]+\))' # [文本](链接)
        )
        last = 0
        for m in pattern.finditer(text):
            # 添加匹配前的普通文本
            if m.start() > last:
                run = paragraph.add_run(text[last:m.start()])
                run.font.name = self.body_font_name
                run.font.size = Pt(self.body_font_size)

            if m.group(1):  # 粗体
                run = paragraph.add_run(m.group(2))
                run.font.name = self.body_font_name
                run.font.size = Pt(self.body_font_size)
                run.bold = True
            elif m.group(3):  # 斜体
                run = paragraph.add_run(m.group(4))
                run.font.name = self.body_font_name
                run.font.size = Pt(self.body_font_size)
                run.italic = True
            elif m.group(5):  # 代码
                run = paragraph.add_run(m.group(6))
                run.font.name = 'Consolas'
                run.font.size = Pt(10.5)
            elif m.group(7):  # 链接
                run = paragraph.add_run(m.group(8))
                run.font.name = self.body_font_name
                run.font.size = Pt(self.body_font_size)
                run.font.color.rgb = None

            last = m.end()

        # 添加剩余文本
        if last < len(text):
            run = paragraph.add_run(text[last:])
            run.font.name = self.body_font_name
            run.font.size = Pt(self.body_font_size)

    def add_references_section(self, doc):
        """参考文献章节处理（子类可覆盖）"""
        pass


class GuojiXinwenjieFormatter(BaseFormatter):
    """国际新闻界：五号正文、1.5 倍行距、左右页边距 3.5cm、三线表。"""
    body_font_name = 'SimSun'
    heading_font_name = 'SimHei'
    body_font_size = 10.5
    body_line_spacing = 1.5
    heading_sizes = {1: 14, 2: 12, 3: 10.5}
    title_size = 15
    author_size = 10.5

    def setup_page(self, doc):
        super().setup_page(doc)
        for section in doc.sections:
            section.left_margin = Cm(3.5)
            section.right_margin = Cm(3.5)


class XwycbyjFormatter(BaseFormatter):
    """新闻与传播研究：五号正文、上下 3cm、标题黑体、三线表。

    该刊要求页下注，DOCX 脚注需要 OOXML 级实现，当前版本以文末「注释」
    段落呈现；导出说明里明确标注这一差异，不假装合规。
    """
    body_font_name = 'SimSun'
    heading_font_name = 'SimHei'
    body_font_size = 10.5
    body_line_spacing = 1.5
    heading_sizes = {1: 14, 2: 12, 3: 10.5}
    title_size = 15
    author_size = 10.5
    ref_hanging_indent_cm = 0.74

    def setup_page(self, doc):
        super().setup_page(doc)
        for section in doc.sections:
            section.top_margin = Cm(3)
            section.bottom_margin = Cm(3)


class XwahzFormatter(BaseFormatter):
    """新闻爱好者：小四正文、默认页边距。"""
    body_font_name = 'SimSun'
    heading_font_name = 'SimHei'
    body_font_size = 12
    heading_sizes = {1: 15, 2: 14, 3: 12}
    title_size = 16


class GenericFormatter(BaseFormatter):
    """通用学术格式：小四正文、默认页边距、三线表。"""
    body_font_name = 'SimSun'
    heading_font_name = 'SimHei'
    body_font_size = 12
    heading_sizes = {1: 15, 2: 14, 3: 12}
    title_size = 16


JOURNAL_SPECS = {
    'gjxwj': {
        'name': '国际新闻界',
        'body_pt': 10.5, 'line_spacing': 1.5,
        'margins_cm': {'top': 2.54, 'bottom': 2.54, 'left': 3.5, 'right': 3.5},
        'table': '三线表', 'note': '文末参考文献',
    },
    'xwycbyj': {
        'name': '新闻与传播研究',
        'body_pt': 10.5, 'line_spacing': 1.5,
        'margins_cm': {'top': 3, 'bottom': 3, 'left': 3.17, 'right': 3.17},
        'table': '三线表', 'note': '页下注（当前以文末注释呈现）',
    },
    'xwahz': {
        'name': '新闻爱好者',
        'body_pt': 12, 'line_spacing': 1.5,
        'margins_cm': {'top': 2.54, 'bottom': 2.54, 'left': 3.17, 'right': 3.17},
        'table': '三线表', 'note': '文末参考文献',
    },
    'generic': {
        'name': '通用学术格式',
        'body_pt': 12, 'line_spacing': 1.5,
        'margins_cm': {'top': 2.54, 'bottom': 2.54, 'left': 3.17, 'right': 3.17},
        'table': '三线表', 'note': '文末参考文献',
    },
}


class JournalFormatter:
    """期刊格式化器工厂"""
    _formatters = {
        'gjxwj': GuojiXinwenjieFormatter,
        'xwycbyj': XwycbyjFormatter,
        'xwahz': XwahzFormatter,
        'generic': GenericFormatter,
    }

    @classmethod
    def get_formatter(cls, style):
        """获取指定期刊的格式化器实例"""
        formatter_cls = cls._formatters.get(style, GenericFormatter)
        return formatter_cls()

    @classmethod
    def list_styles(cls):
        """列出所有支持的期刊格式"""
        return list(cls._formatters.keys())

    @classmethod
    def list_specs(cls):
        """列出每个格式的规格摘要（前端据此告知用户差异，而不是只给名字）。"""
        return {k: dict(v) for k, v in JOURNAL_SPECS.items()}
