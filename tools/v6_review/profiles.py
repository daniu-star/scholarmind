# -*- coding: utf-8 -*-
"""Profiles: vertical/horizontal L* traces, desk symmetry, surface maps."""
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
    L = 116 * f[:, 1] - 16
    return L.reshape(rgb.shape[:2])

def load(i):
    a = np.asarray(Image.open(f"{SHOTS}/v6-L{i}.png").convert("RGB"))
    return a, labmap(a)

def vprofile(i, x_css, band=8, step=32):
    a, L = load(i)
    x = x_css * 2
    col = L[::step, max(0, x - band):x + band].mean(axis=1)
    ys = list(range(0, L.shape[0], step))
    out = " ".join(f"{y//2}:{v:.0f}" for y, v in zip(ys, col))
    print(f"L{i} vertical @x={x_css}css: {out}")

def hprofile(i, y_css, band=8, step=32):
    a, L = load(i)
    y = y_css * 2
    row = L[max(0, y - band):y + band, ::step].mean(axis=0)
    xs = list(range(0, L.shape[1], step))
    out = " ".join(f"{x//2}:{v:.0f}" for x, v in zip(xs, row))
    print(f"L{i} horizontal @y={y_css}css: {out}")

def desk_symmetry(i):
    a, L = load(i)
    h, w = L.shape
    # desk band thickness 40 css = 80 dev. sample mid-side points
    def m(x0, x1, y0, y1):
        return L[y0:y1, x0:x1].mean()
    print(f"L{i} desk L*: top-mid {m(1400,1480,4,20):.1f} | bottom-mid {m(1400,1480,2030,2046):.1f} "
          f"| left-mid {m(4,20,1000,1048):.1f} | right-mid {m(2860,2876,1000,1048):.1f}")
    # gradient into paper from each side, 60 css band
    prof = {}
    for name, sl in [("top", L[0:70, 1400:1480].mean(axis=1)),
                     ("bottom", L[h-70:h, 1400:1480].mean(axis=1)[::-1]),
                     ("left", L[1000:1048, 0:70].mean(axis=0)),
                     ("right", L[1000:1048, w-70:w].mean(axis=0)[::-1])]:
        print(f"   {name:6s} 0..69dev: " + " ".join(f"{v:.1f}" for v in sl[::6]))

if __name__ == "__main__":
    cmd = sys.argv[1]
    if cmd == "v":
        for i in [int(x) for x in sys.argv[2:]]:
            for xc in (130, 700, 1300):
                vprofile(i, xc)
    elif cmd == "h":
        for i in [int(x) for x in sys.argv[2:]]:
            for yc in (120, 500, 900):
                hprofile(i, yc)
    elif cmd == "sym":
        for i in [int(x) for x in sys.argv[2:]]:
            desk_symmetry(i)
