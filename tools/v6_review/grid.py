# -*- coding: utf-8 -*-
"""Page-tone grid: median L* per cell (immune to text), plus radial fit."""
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

def grid(i, nx=12, ny=8):
    a = np.asarray(Image.open(f"{SHOTS}/v6-L{i}.png").convert("RGB"))
    L = labmap(a)
    w = (X1 - X0) // nx
    h = (Y1 - Y0) // ny
    print(f"===== L{i} page tone grid (median L*), cell {w//2}x{h//2} css =====")
    hdr = "      " + "".join(f"{int(40 + (c + 0.5) * w / 2):6d}" for c in range(nx))
    print(hdr)
    for r in range(ny):
        vals = []
        for c in range(nx):
            cell = L[Y0 + r * h:Y0 + (r + 1) * h, X0 + c * w:X0 + (c + 1) * w]
            vals.append(np.median(cell))
        print(f"{(24 + (r + 0.5) * h / 2):5.0f}|" + "".join(f"{v:6.1f}" for v in vals))
    sub = L[Y0:Y1, X0:X1]
    print(f"  page median={np.median(sub):.1f} p5={np.percentile(sub,5):.1f} p95={np.percentile(sub,95):.1f}")

if __name__ == "__main__":
    for i in [int(x) for x in sys.argv[1:]]:
        grid(i)
