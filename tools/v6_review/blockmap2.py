# -*- coding: utf-8 -*-
"""Row-wise baseline block map (handles vertical gradient pages)."""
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

def blockmap(i, thr=8, blk=60):
    a = np.asarray(Image.open(f"{SHOTS}/v6-L{i}.png").convert("RGB"))
    L = labmap(a)
    sub = L[Y0:Y1, X0:X1]
    # row-wise background = median (paper dominates)
    bg = np.median(sub, axis=1, keepdims=True)
    m = np.abs(sub - bg) > thr
    h, w = m.shape
    rows, cols = h // blk, w // blk
    grid = np.array([[m[r * blk:(r + 1) * blk, c * blk:(c + 1) * blk].mean() for c in range(cols)] for r in range(rows)])
    print(f"===== L{i} blocks (|L-bg_row|>{thr}, {blk//2}css) =====")
    for r in range(rows):
        line = "".join(" .:-=+*#%@"[min(9, int(grid[r, c] * 14))] for c in range(cols))
        print(f"{24 + r*30:4d}|{line}")
    # band runs
    rden = grid.mean(axis=1)
    print("  band extents:")
    cur = None; runs = []
    for r, d in enumerate(rden):
        if d > 0.01:
            cur = [r, r] if cur is None else [cur[0], r]
        elif cur is not None:
            runs.append(cur); cur = None
    if cur is not None: runs.append(cur)
    for r0, r1 in runs:
        band = grid[r0:r1 + 1]
        cs = np.where(band.max(axis=0) > 0.03)[0]
        groups = []
        prev = None
        for c in cs:
            if prev is not None and c - prev <= 2:
                groups[-1][1] = c
            else:
                groups.append([c, c])
            prev = c
        print(f"   y[{24+r0*30},{24+(r1+1)*30}) x: {[(40+g[0]*30, 40+(g[1]+1)*30) for g in groups]}")

if __name__ == "__main__":
    for i in [int(x) for x in sys.argv[1:]]:
        blockmap(i)
