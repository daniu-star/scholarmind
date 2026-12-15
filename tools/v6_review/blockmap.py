# -*- coding: utf-8 -*-
"""Local-baseline block map: text/image blocks with x extents (gradient-proof)."""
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

def boxblur(L, r):
    c = np.cumsum(np.cumsum(np.pad(L, ((1, 0), (1, 0))), axis=0), axis=1)
    h, w = L.shape
    ys = np.arange(h); xs = np.arange(w)
    y0 = np.clip(ys - r, 0, h); y1 = np.clip(ys + r + 1, 0, h)
    x0 = np.clip(xs - r, 0, w); x1 = np.clip(xs + r + 1, 0, w)
    s = c[y1][:, x1] - c[y0][:, x1] - c[y1][:, x0] + c[y0][:, x0]
    cnt = (y1 - y0)[:, None] * (x1 - x0)[None, :]
    return s / cnt

def blockmap(i):
    a = np.asarray(Image.open(f"{SHOTS}/v6-L{i}.png").convert("RGB"))
    L = labmap(a)
    hp = np.abs(L - boxblur(L, 60))
    m = hp > 5
    print(f"===== L{i} content blocks (high-pass >5L, 30css blocks) =====")
    blk = 60
    h, w = L.shape
    rows, cols = (Y1 - Y0) // blk, (X1 - X0) // blk
    grid = np.zeros((rows, cols))
    for r in range(rows):
        for c in range(cols):
            grid[r, c] = m[Y0 + r * blk:Y0 + (r + 1) * blk, X0 + c * blk:X0 + (c + 1) * blk].mean()
    # row bands
    rden = grid.mean(axis=1)
    runs, cur = [], None
    for r, d in enumerate(rden):
        if d > 0.02:
            cur = [r, r] if cur is None else [cur[0], r]
        elif cur is not None:
            runs.append(cur); cur = None
    if cur is not None:
        runs.append(cur)
    for r0, r1 in runs:
        band = grid[r0:r1 + 1]
        colany = np.where(band.mean(axis=0) > 0.02)[0]
        ytop = 24 + r0 * 30; ybot = 24 + (r1 + 1) * 30
        # column runs
        cruns, cc = [], None
        for c in colany:
            cc = [c, c] if cc is None else [cc[0], c]
            if c not in colany or c == colany[-1]:
                cruns.append(cc); cc = None
        print(f"  y[{ytop:4d},{ybot:4d}] h={ybot-ytop:4d}  cols x: {[ (40 + x[0]*30, 40 + (x[1]+1)*30) for x in cruns ]}")

if __name__ == "__main__":
    for i in [int(x) for x in sys.argv[1:]]:
        blockmap(i)
