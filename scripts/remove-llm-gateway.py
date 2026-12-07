#!/usr/bin/env python
"""撤除 360 智脑（zhinao）网关接入，回到 DeepSeek 官方底座。

背景：360 智脑只是额度耗尽期间的临时替身。需要正式下线时执行本脚本，
它会把接入点从代码与配置样例里删干净（幂等，可重复执行）。

保留项：``LLM_DISABLE_THINKING`` 不删。它是 OpenAI 兼容网关通用开关，
官方底座下默认 False、不产生任何请求字段，删掉反而会让
``src/backend/utils/llm_client.py`` 的关思维链能力一起消失。

用法：
    python scripts/remove-llm-gateway.py           # 执行
    python scripts/remove-llm-gateway.py --check   # 只检查是否残留
"""

from __future__ import annotations

import io
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]

CONFIG = ROOT / "src/backend/config.py"
APP = ROOT / "src/backend/app.py"
ENV_EXAMPLE = ROOT / ".env.example"

# ── config.py：字段声明块（从分区注释到 ZHINAO_MODEL_PRO）──
CONFIG_FIELDS = """    # ── LLM 底座（OpenAI 兼容网关）────────────────────────────
    # "deepseek" = 官方 https://api.deepseek.com（默认）
    # "zhinao"   = 360 智脑网关 https://api.360.cn/v1
    # 选 zhinao 时下面的 ZHINAO_* 会在 model_post_init 覆盖 DEEPSEEK_*，
    # 各业务读取点（llm_client / agent_service / health）无需改动。
    LLM_PROVIDER: str = "deepseek"
    ZHINAO_API_KEY: str = ""
    ZHINAO_BASE_URL: str = "https://api.360.cn/v1"
    ZHINAO_MODEL: str = "deepseek/deepseek-v4.1-flash"
    ZHINAO_MODEL_FLASH: str = "deepseek/deepseek-v4.1-flash"
    ZHINAO_MODEL_PRO: str = "deepseek/deepseek-v4-pro"
    # 360 网关的 deepseek 系列默认开思维链：不关的话流式只吐 reasoning_content
    # （llm_client 不读该字段），且短 max_tokens 下 content 为空、finish_reason=length。
    LLM_DISABLE_THINKING: bool = False
"""

CONFIG_FIELDS_KEEP = """    # 部分 OpenAI 兼容网关（如 360 智脑）的 deepseek 系列默认开思维链：
    # 不关时流式只吐 reasoning_content，短 max_tokens 下 content 为空、
    # finish_reason=length。官方底座默认不发送该字段。
    LLM_DISABLE_THINKING: bool = False
"""

# ── config.py：model_post_init 里的覆盖块 ──
CONFIG_OVERRIDE = """        # LLM 底座切换：把所选网关的凭据与模型名覆盖到通用 DEEPSEEK_* 键上，
        # 这样 llm_client / agent_service / health / model_policy 等既有读取点全部生效。
        provider = (self.LLM_PROVIDER or "deepseek").strip().lower()
        # 没有密钥时不要半切换：否则 base_url 指向 360、密钥却是官方的，报错会更难懂。
        # 这也让「删掉 ZHINAO_* 即自动回到官方」成立。
        if provider in ("zhinao", "360", "zhinao360") and self.ZHINAO_API_KEY:
            self.DEEPSEEK_API_KEY = self.ZHINAO_API_KEY
            self.DEEPSEEK_BASE_URL = self.ZHINAO_BASE_URL
            self.DEEPSEEK_MODEL = self.ZHINAO_MODEL
            self.DEEPSEEK_MODEL_FLASH = self.ZHINAO_MODEL_FLASH
            self.DEEPSEEK_MODEL_PRO = self.ZHINAO_MODEL_PRO
            self.LLM_DISABLE_THINKING = True

"""

# ── app.py：health 里的 provider 字段 ──
APP_FIELDS = """            # LLM 底座可切换（deepseek 官方 / zhinao 360 网关），便于线上排障时确认打到了哪个网关
            "llm_provider": settings.LLM_PROVIDER,
"""

# ── .env.example：示例段 ──
ENV_BLOCK = """
# ── LLM 底座切换（可选）──
# deepseek = 官方 https://api.deepseek.com（默认）
# zhinao   = 360 智脑网关 https://api.360.cn/v1（选它时下面的 ZHINAO_* 会覆盖 DEEPSEEK_*）
LLM_PROVIDER=deepseek
ZHINAO_API_KEY=
ZHINAO_BASE_URL=https://api.360.cn/v1
ZHINAO_MODEL=deepseek/deepseek-v4.1-flash
ZHINAO_MODEL_FLASH=deepseek/deepseek-v4.1-flash
ZHINAO_MODEL_PRO=deepseek/deepseek-v4-pro
"""

RESIDUE = re.compile(r"ZHINAO|zhinao|360\.cn|LLM_PROVIDER")


def _read(p: Path) -> str:
    return io.open(p, encoding="utf-8").read()


def _write(p: Path, s: str) -> None:
    io.open(p, "w", encoding="utf-8", newline="\n").write(s)


def _drop(text: str, block: str) -> tuple[str, bool]:
    if block and block in text:
        return text.replace(block, "", 1), True
    return text, False


def main() -> int:
    check_only = "--check" in sys.argv
    changed: list[str] = []
    missing: list[str] = []

    cfg = _read(CONFIG)
    app = _read(APP)
    env = _read(ENV_EXAMPLE)

    # 允许部分块已被手工删过，逐块记录状态
    cfg2, ok_fields = _drop(cfg, CONFIG_FIELDS)
    if ok_fields:
        cfg2, _ = _drop(cfg2, CONFIG_FIELDS_KEEP)  # 防止重复保留
        cfg2 = cfg2.replace(
            "    LLM_DISABLE_THINKING: bool = False\n",
            CONFIG_FIELDS_KEEP,
            1,
        ) if "LLM_DISABLE_THINKING: bool = False" in cfg2 else cfg2
        if CONFIG_FIELDS_KEEP.strip() not in cfg2:
            # 字段块被一并删掉时，仍补回通用开关
            anchor = '    DEEPSEEK_MODEL_PRO: str = "deepseek-v4-pro"\n'
            if anchor in cfg2:
                cfg2 = cfg2.replace(anchor, anchor + "\n" + CONFIG_FIELDS_KEEP, 1)
    cfg2, ok_override = _drop(cfg2, CONFIG_OVERRIDE)
    if ok_fields and not ok_override:
        missing.append("config.py override 块（可能已手工删过）")
    if cfg2 != cfg:
        changed.append("src/backend/config.py")
        if not check_only:
            _write(CONFIG, cfg2)

    app2, ok_app = _drop(app, APP_FIELDS)
    if app2 != app:
        changed.append("src/backend/app.py")
        if not check_only:
            _write(APP, app2)

    env2, ok_env = _drop(env, ENV_BLOCK)
    if ok_env:
        env2 = env2.replace("\n\n\n", "\n\n")
    if env2 != env:
        changed.append(".env.example")
        if not check_only:
            _write(ENV_EXAMPLE, env2)

    leftover = []
    for p in (CONFIG, APP, ENV_EXAMPLE):
        text = _read(p)
        for i, line in enumerate(text.splitlines(), 1):
            if RESIDUE.search(line):
                leftover.append(f"{p.relative_to(ROOT).as_posix()}:{i}: {line.strip()}")

    if check_only:
        print("[check] 待清理位置:")
    else:
        print("[removed]", ", ".join(changed) if changed else "无改动（已清理过）")
    if missing:
        print("[warn]", "; ".join(missing))
    if leftover:
        print("[residue] 仍残留 %d 行:" % len(leftover))
        for line in leftover:
            print("  ", line)
        return 1
    print("[ok] 无 ZHINAO / 360.cn / LLM_PROVIDER 残留")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
