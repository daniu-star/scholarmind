# -*- coding: utf-8 -*-
"""Exact colour inventory inside the page rect only, with L* and bbox."""
import numpy as np
from PIL import Image
import sys
from collections import Counter

SHOTS = "docs/reports/ardot-v6-2026-12-10/shots"
PX = (40, 1400, 24, 1000)

def lab1(rgb):
    a = np.asarray(rgb, np.float64) / 255.0
    lin = np.where(a <= 0.04045, a / 12.92, ((a + 0.055) / 1.055) ** 2.4)
    M = np.array([[0.4124564, 0.3575761, 0.1804375],
                  [0.2126729, 0.7151522, 0.0721750],
                  [0.0193339, 0.1191920, 0.9503041]])
    XYZ = lin @ M.T / np.array([0.95047, 1.0, 1.08883])
    f = np.where(XYZ > 0.008856451679, np.cbrt(XYZ), 7.787037 * XYZ + 16 / 116)
    return float(116 * f[1] - 16)

def run(i, top=18):
    a = np.asarray(Image.open(f"{SHOTS}/v6-L{i}.png").convert("RGB"))
    A = a[PX[2]*2:PX[3]*2, PX[0]*2:PX[1]*2]
    h, w = A.shape[:2]
    flat = A.reshape(-1, 3)
    key = (flat[:, 0].astype(np.uint32) << 16) | (flat[:, 1].astype(np.uint32) << 8) | flat[:, 2].astype(np.uint32)
    uniq, counts = np.unique(key, return_counts=True)
    order = np.argsort(-counts)[:top]
    tot = key.size
    print(f"===== L{i} page interior {w//2}x{h//2} css : exact-colour top{top} =====")
    print(f"  [unique colours in page: {len(uniq)}]")
    for idx in order:
        cv = int(uniq[idx]); n = int(counts[idx])
        r, g, b = (cv >> 16) & 255, (cv >> 8) & 255, cv & 255
        m = key == cv
        ys, xs = np.nonzero(m.reshape(h, w))
        print(f"  #{r:02X}{g:02X}{b:02X}  L*={lab1((r,g,b)):5.2f}  {n/tot*100:6.3f}%  bbox css x[{xs.min()//2+PX[0]},{xs.max()//2+PX[0]}] y[{ys.min()//2+PX[2]},{ys.max()//2+PX[2]}]")
    print()

if __name__ == "__main__":
    for i in [int(x) for x in sys.argv[1:]]:
        run(i)
