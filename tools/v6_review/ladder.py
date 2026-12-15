# -*- coding: utf-8 -*-
"""Tone ladder, edge profiles across every surface boundary, hairline census."""
import numpy as np
from PIL import Image
import sys

SHOTS = "docs/reports/ardot-v6-2026-12-10/shots"

def labmap(rgb):
    a = np.asarray(rgb, dtype=np.float64) / 255.0
    lin = np.where(a <= 0.04045, a / 12.92, ((a + 0.055) / 1.055) ** 2.4)
    M = np.array([[0.4124564, 0.3575761, 0.1804375],
                  [0.2126729, 0.7151522, 0.0721750],
                  [0.0193339, 0.1191920, 0.9503041]])
    XYZ = lin.reshape(-1, 3) @ M.T / np.array([0.95047, 1.0, 1.08883])
    f = np.where(XYZ > 0.008856451679, np.cbrt(XYZ), 7.787037 * XYZ + 16 / 116)
    return (116 * f[:, 1] - 16).reshape(rgb.shape[:2])

def load(i):
    a = np.asarray(Image.open(f"{SHOTS}/v6-L{i}.png").convert("RGB"))
    return a, labmap(a)

def ladder(i):
    a, L = load(i)
    bins = [(0, 20), (20, 40), (40, 50), (50, 60), (60, 70), (70, 78), (78, 84), (84, 90), (90, 100)]
    tot = L.size
    print(f"===== L{i} tone ladder (% canvas) =====")
    s = "  "
    for lo, hi in bins:
        f = ((L >= lo) & (L < hi)).mean() * 100
        s += f"[{lo:3d}-{hi:3d}]={f:6.2f}  "
    print(s)
    desk = L.copy()
    desk[48:2000, 80:2800] = np.nan
    print(f"  desk L*: min={np.nanmin(desk):.1f} max={np.nanmax(desk):.1f} p5={np.nanpercentile(desk,5):.1f} p95={np.nanpercentile(desk,95):.1f} median={np.nanmedian(desk):.1f}")
    pg = L[48:2000, 80:2800]
    print(f"  page L*: min={pg.min():.1f} max={pg.max():.1f} median={np.median(pg):.1f}")

def ramp(i, kind, at, lo_css, hi_css, step=1):
    """print L* profile across a boundary, in CSS px units"""
    a, L = load(i)
    print(f"L{i} {kind}-scan @ {at}css, {lo_css}->{hi_css}css:")
    vals = []
    for v in np.arange(lo_css, hi_css, step):
        d = int(v * 2)
        if kind == "h":
            vals.append(float(L[d, at * 2]))
        else:
            vals.append(float(L[at * 2, d]))
    print("   " + " ".join(f"{x:.1f}" for x in vals))

def hairline(i):
    """count thin 1-2 css px rules: rows/cols whose |dL| is high but narrow"""
    a, L = load(i)
    sub = L[60:1988, 100:2780]
    gx = np.abs(np.diff(sub, axis=1))
    # a hairline: strong gradient, and the value 2px away returns to base
    strong = gx > 6
    print(f"L{i} hairline-ish strong gradients per 1000px2: {strong.mean()*1e6/1000:.1f}")

if __name__ == "__main__":
    cmd = sys.argv[1]
    if cmd == "ladder":
        for i in [int(x) for x in sys.argv[2:]]:
            ladder(i)
    elif cmd == "ramp":
        i = int(sys.argv[2])
        # paper left edge, paper top edge, sheet edges, bright fills
        for kind, at, lo, hi in [("h", 500, 30, 50), ("v", 700, 16, 34),
                                 ("h", 500, 230, 250), ("v", 700, 124, 142),
                                 ("v", 700, 884, 904), ("h", 700, 370, 390),
                                 ("h", 700, 1270, 1290)]:
            ramp(i, kind, at, lo, hi, 1)
    elif cmd == "hair":
        for i in [int(x) for x in sys.argv[2:]]:
            hairline(i)
