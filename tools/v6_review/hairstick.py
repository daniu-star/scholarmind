# -*- coding: utf-8 -*-
"""Mid-tone share inside page + long hairline rules (horizontal/vertical)."""
import numpy as np
from PIL import Image
import sys

SHOTS = "docs/reports/ardot-v6-2026-12-10/shots"
PX = (40, 1400, 24, 1000)

def lab(rgb):
    a = np.asarray(rgb, np.float64) / 255.0
    lin = np.where(a <= 0.04045, a / 12.92, ((a + 0.055) / 1.055) ** 2.4)
    M = np.array([[0.4124564, 0.3575761, 0.1804375],
                  [0.2126729, 0.7151522, 0.0721750],
                  [0.0193339, 0.1191920, 0.9503041]])
    XYZ = lin.reshape(-1, 3) @ M.T / np.array([0.95047, 1.0, 1.08883])
    f = np.where(XYZ > 0.008856451679, np.cbrt(XYZ), 7.787037 * XYZ + 16 / 116)
    return (116 * f[:, 1] - 16).reshape(rgb.shape[:2])

def run(i):
    a = np.asarray(Image.open(f"{SHOTS}/v6-L{i}.png").convert("RGB"))
    L = lab(a)[::2, ::2]
    pg = L[PX[2]:PX[3], PX[0]:PX[1]]
    med = np.median(pg)
    mid = ((pg > 12) & (pg < 78)).mean() * 100
    print(f"===== L{i} page median={med:.1f}  mid-tone(12..78 L*)={mid:.2f}% of page =====")
    # long uniform rules: baseline = per-pixel local paper; use row median of the row
    rows = np.median(pg, axis=1)
    sub = pg - rows[:, None]
    # a rule row: many pixels share a near-constant offset from that row's median
    for name, arr, off in (("H", pg, 0), ("V", pg.T, 0)):
        base = np.median(arr, axis=1)
        dev = arr - base[:, None]
        for y in range(arr.shape[0]):
            d = dev[y]
            # fraction of pixels within +-1.5 of the modal dev, dev magnitude > 3
            hist, edges = np.histogram(d, bins=np.arange(-30, 30, 1.0))
            k = hist.argmax()
            centre = (edges[k] + edges[k + 1]) / 2
            n = hist[k]
            if abs(centre) >= 3 and n > 0.30 * arr.shape[1]:
                real = base[y] + centre
                if name == "H":
                    print(f"   H-rule y={y + PX[2]:4d}css  L*={real:5.1f}  cov={n/arr.shape[1]*100:4.1f}%  base={base[y]:.1f}")
    # short vertical check via columns instead (more useful)
    print()

if __name__ == "__main__":
    for i in [int(x) for x in sys.argv[1:]]:
        run(i)
