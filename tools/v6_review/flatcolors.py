# -*- coding: utf-8 -*-
"""Exact flat-color census: top colors by area + bbox, plus edge profiles."""
import numpy as np
from PIL import Image
import sys

SHOTS = "docs/reports/ardot-v6-2026-12-10/shots"

def lab(rgb):
    a = np.asarray(rgb, dtype=np.float64) / 255.0
    lin = np.where(a <= 0.04045, a / 12.92, ((a + 0.055) / 1.055) ** 2.4)
    M = np.array([[0.4124564, 0.3575761, 0.1804375],
                  [0.2126729, 0.7151522, 0.0721750],
                  [0.0193339, 0.1191920, 0.9503041]])
    XYZ = lin.reshape(-1, 3) @ M.T / np.array([0.95047, 1.0, 1.08883])
    f = np.where(XYZ > 0.008856451679, np.cbrt(XYZ), 7.787037 * XYZ + 16 / 116)
    return float(116 * f[0, 1] - 16)

def lstar(hexv):
    r = int(hexv[1:3], 16); g = int(hexv[3:5], 16); b = int(hexv[5:7], 16)
    return round(lab(np.array([[[r, g, b]]], dtype=np.uint8)), 1)

def census(i, topn=10, minshare=0.0015):
    im = Image.open(f"{SHOTS}/v6-L{i}.png").convert("RGB")
    a = np.asarray(im).astype(np.uint32)
    key = (a[:, :, 0] << 16) | (a[:, :, 1] << 8) | a[:, :, 2]
    u, c = np.unique(key, return_counts=True)
    order = np.argsort(-c)
    total = key.size
    rows = []
    for k in order[:topn]:
        if c[k] / total < minshare:
            break
        v = int(u[k])
        m = key == u[k]
        ys, xs = np.where(m)
        rows.append((("#%06X" % v), round(c[k] / total * 100, 2), lstar("#%06X" % v),
                     int(xs.min()), int(xs.max()), int(ys.min()), int(ys.max())))
    return rows, a

def profiles(i):
    im = Image.open(f"{SHOTS}/v6-L{i}.png").convert("RGB")
    a = np.asarray(im)
    return a

if __name__ == "__main__":
    for i in [int(x) for x in sys.argv[1:]] or range(1, 7):
        rows, a = census(i)
        print(f"===== L{i} top flat colors =====")
        for h, pct, L, x0, x1, y0, y1 in rows:
            print(f"  {h}  area={pct:6.2f}%  L*={L:5.1f}  bbox dev x[{x0},{x1}] y[{y0},{y1}]  css x[{x0/2:.0f},{x1/2:.0f}] y[{y0/2:.0f},{y1/2:.0f}]")
