# -*- coding: utf-8 -*-
"""Ink-band projection: locate text blocks, image blocks, whitespace ratio."""
import numpy as np
from PIL import Image
import sys

SHOTS = "docs/reports/ardot-v6-2026-12-10/shots"
X0, X1, Y0, Y1 = 80, 2800, 48, 2000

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

def bands(i):
    a, L = load(i)
    paper = L[Y0:Y1, X0:X1]
    base = np.median(paper)
    ink = np.abs(paper - base) > 6      # anything off-paper
    rowden = ink.mean(axis=1)
    # group rows into bands
    print(f"===== L{i} paper base L*={base:.1f}, off-paper area={ink.mean()*100:.2f}% =====")
    th = 0.008
    runs, cur = [], None
    for y, d in enumerate(rowden):
        if d > th:
            cur = [y, y] if cur is None else [cur[0], y]
        elif cur is not None:
            if cur[1] - cur[0] >= 2:
                runs.append((cur[0], cur[1]))
            cur = None
    if cur is not None:
        runs.append((cur[0], cur[1]))
    gaps = []
    for k, (y0, y1) in enumerate(runs):
        band = ink[y0:y1 + 1]
        cols = np.where(band.any(axis=0))[0]
        dens = band.mean()
        lbl = f"{'img' if dens > 0.25 else 'txt'}"
        print(f"  {lbl} y css[{ (y0+Y0)/2:6.1f},{(y1+Y0)/2:6.1f}]  h={(y1-y0+1)/2:5.1f}  x css[{(cols.min()+X0)/2:5.1f},{(cols.max()+X0)/2:5.1f}]  fills={dens*100:4.1f}%")
        if k:
            gap = (y0 - runs[k - 1][1]) / 2
            gaps.append((round(gap, 1), round((runs[k-1][1] + Y0) / 2, 0)))
    print(f"  vertical gaps between bands (css): {[g[0] for g in gaps]}")
    print(f"  flat paper (|L-Lmed|<1) share of paper: {(np.abs(paper-base)<1).mean()*100:.1f}%")

if __name__ == "__main__":
    for i in [int(x) for x in sys.argv[1:]] or range(1, 7):
        bands(i)
