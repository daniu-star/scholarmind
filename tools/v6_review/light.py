# -*- coding: utf-8 -*-
"""Desk light model: plane fit + residual vs distance-to-paper, per side."""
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

def analyse(i, px=(40, 1400, 24, 1000)):
    a = np.asarray(Image.open(f"{SHOTS}/v6-L{i}.png").convert("RGB"))
    L = labmap(a)
    h, w = L.shape
    # work in css
    Lc = L[::2, ::2]
    hh, ww = Lc.shape
    m = np.ones((hh, ww), bool)
    m[px[2]:px[3], px[0]:px[1]] = False
    ys, xs = np.nonzero(m)
    v = Lc[ys, xs]
    A = np.c_[np.ones(len(xs)), xs, ys]
    coef, *_ = np.linalg.lstsq(A, v, rcond=None)
    res = v - A @ coef
    print(f"===== L{i} desk light =====")
    print(f"  plane: L* = {coef[0]:.2f} + {coef[1]:.4f}*x + {coef[2]:.4f}*y  (css px)")
    print(f"  desk mean={v.mean():.2f} resid sd={res.std():.2f} min={res.min():.2f} max={res.max():.2f}")
    print(f"  desk corners: TL={coef[0]:.1f} TR={coef[0]+coef[1]*ww:.1f} BL={coef[0]+coef[2]*hh:.1f} BR={coef[0]+coef[1]*ww+coef[2]*hh:.1f}")
    # distance to paper edge, per side, and mean residual binned
    sides = {
        "top":    (ys < px[2]),
        "bottom": (ys >= px[3]),
        "left":   (xs < px[0]),
        "right":  (xs >= px[1]),
    }
    for name, sel in sides.items():
        if sel.sum() == 0:
            continue
        if name in ("top", "bottom"):
            d = np.abs(ys[sel] - (px[2] if name == "top" else px[3]))
        else:
            d = np.abs(xs[sel] - (px[0] if name == "left" else px[1]))
        r = res[sel]
        out = []
        for lo in range(0, 40, 5):
            s = (d >= lo) & (d < lo + 5)
            if s.sum():
                out.append(f"{lo}-{lo+5}px:{(r[s].mean()):+.2f}")
        print(f"   {name:6s} resid by dist-to-paper: " + "  ".join(out))
    # page noise
    pg = Lc[px[2]:px[3], px[0]:px[1]]
    flat = pg[(np.abs(pg - np.median(pg)) < 3)]
    print(f"  page: median={np.median(pg):.1f} sd(flat)={flat.std():.3f}")

if __name__ == "__main__":
    for i in [int(x) for x in sys.argv[1:]]:
        analyse(i)
