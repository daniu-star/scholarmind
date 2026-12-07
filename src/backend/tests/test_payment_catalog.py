"""价格只有一份权威：后端 `PRODUCTS`。

P1-27 的守卫用例。前端 `src/frontend/src/config/catalog.js` 里有一份
`FALLBACK_PRICES`（后端不可达时的兜底展示），它必须是后端 `PRODUCTS`
的镜像——否则断网时页面会显示一个不存在的价格，而用户点下去下单看到
的又是另一个数。这个用例把两份数据绑在一起：改价漏改一边，测试就红。
"""

from __future__ import annotations

import re
from pathlib import Path

import pytest

from ..services.entitlement_service import PRODUCTS

_FRONTEND_CATALOG = (
    Path(__file__).resolve().parents[3] / "src" / "frontend" / "src" / "config" / "catalog.js"
)


def _fallback_prices() -> dict[str, float]:
    text = _FRONTEND_CATALOG.read_text(encoding="utf-8")
    block = re.search(r"FALLBACK_PRICES\s*=\s*\{(.*?)\}", text, re.S)
    assert block, "catalog.js 里找不到 FALLBACK_PRICES"
    pairs = re.findall(r"(\w+)\s*:\s*([0-9]+(?:\.[0-9]+)?)", block.group(1))
    return {key: float(value) for key, value in pairs}


def test_frontend_fallback_matches_backend_products() -> None:
    prices = _fallback_prices()
    expected = {pid: product["amount_cents"] / 100 for pid, product in PRODUCTS.items()}
    assert prices == pytest.approx(expected), (
        "前端兜底价与后端 PRODUCTS 不一致："
        f"前端={prices} 后端={expected}。改价时两处都要改。"
    )


def test_backend_products_have_unique_ids_and_positive_amounts() -> None:
    ids = [product["id"] for product in PRODUCTS.values()]
    assert len(ids) == len(set(ids)), "PRODUCTS 的 id 必须唯一"
    assert set(ids) == set(PRODUCTS.keys()), "PRODUCTS 的键必须等于内部 id"
    for product in PRODUCTS.values():
        assert isinstance(product["amount_cents"], int)
        assert product["amount_cents"] > 0
        assert product["name"].strip()


@pytest.mark.asyncio
async def test_packages_endpoint_serves_same_prices(async_client) -> None:
    """`GET /payment/packages` 是公开目录，价格必须与 PRODUCTS 一致。"""
    response = await async_client.get("/api/v1/payment/packages")
    assert response.status_code == 200, response.text
    body = response.json()
    served = {pkg["id"]: pkg["price"] for pkg in body["packages"]}
    for pid, product in PRODUCTS.items():
        assert served[pid] == f"{product['amount_cents'] / 100:.2f}"
