"""检索素材的「证据等级」标注。

背景（issues.md P0-04）：`academic_resources` 入库存的是 `title. abstract`，摘要还在
爬虫侧被硬截 1000 字（`crawlers/crossref_crawler.py:73`、`crawlers/pubmed_crawler.py:116`），
而兜底表只有 `full_text_hash`，**没有 `full_text` 列**。也就是说：系统目前没有任何一条
真正意义上的「全文」。但对外文案（README、落地页、原型页脚）反复说「每一处论证都有
真实文献可溯」「100% 可回溯到原文段落」。

结论：在不伪造全文的前提下，唯一诚实的做法是**给每条检索结果标出它是哪一档素材**，
并禁止把「摘要级」证据当作可以直接支撑论断的依据。

三档：
- `full_text`：有全文与定位信息（页码/段落），可直接支撑论断。**当前系统不会产出这一档**，
  保留常量是为了 locator 落地后不用改调用方。
- `abstract`：只有标题 + 摘要，只能用来「知道有这篇」「判断相关性」，不能直接引用论证。
- `metadata`：连摘要都没有，只有标题/作者/年份/期刊。
"""
from __future__ import annotations

FULL_TEXT = "full_text"
ABSTRACT = "abstract"
METADATA = "metadata"

#: 标为「可直接支撑论断」的最低素材等级
MIN_FOR_CLAIM = FULL_TEXT

#: 给前端/提示词用的中文标签
LABELS = {
    FULL_TEXT: "全文",
    ABSTRACT: "摘要",
    METADATA: "仅元数据",
}

#: 注入 Agent 提示词时的口径说明（一行，避免长解释）
_EVIDENCE_RULE = (
    "以上为学术检索素材，已标注证据等级：「全文」可直接用于论证；"
    "「摘要」只表明存在该文献，引用具体结论前必须回到原文核对；"
    "「仅元数据」不可作为论证依据。"
)


def level_of(*, has_full_text: bool = False, has_abstract: bool = False) -> str:
    """按可用内容判定证据等级。"""
    if has_full_text:
        return FULL_TEXT
    if has_abstract:
        return ABSTRACT
    return METADATA


def label(level: str) -> str:
    return LABELS.get(level, LABELS[METADATA])


def can_support_claim(level: str) -> bool:
    """该等级是否足以直接支撑一条论断。"""
    return level == FULL_TEXT


def evidence_rule() -> str:
    """注入提示词的口径说明。"""
    return _EVIDENCE_RULE
