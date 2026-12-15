# -*- coding: utf-8 -*-
"""Edge profiles with unambiguous orientation + boundary finder."""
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

def along_x(i, y_css, x0, x1):
    a, L = load(i)
    vals = L[int(y_css * 2), int(x0 * 2):int(x1 * 2)]
    print(f"L{i} along x @y={y_css} css, x {x0}->{x1} (1 dev px step):")
    print("   " + " ".join(f"{v:.0f}" for v in vals))

def along_y(i, x_css, y0, y1):
    a, L = load(i)
    vals = L[int(y0 * 2):int(y1 * 2), int(x_css * 2)]
    print(f"L{i} along y @x={x_css} css, y {y0}->{y1} (1 dev px step):")
    print("   " + " ".join(f"{v:.0f}" for v in vals))

def boundaries(i, axis, at_css):
    a, L = load(i)
    if axis == "x":
        prof = L[int(at_css * 2), :]
    else:
        prof = L[:, int(at_css * 2)]
    d = np.abs(np.diff(prof))
    idx = np.where(d > 4)[0]
    ents = []
    prev = -9
    for k in idx:
        if k > prev + 6:
            ents.append((round(k / 2), round(prof[k], 1), round(prof[k + 1], 1), round(d[k], 1)))
        prev = k
    print(f"L{i} boundaries along {'x' if axis=='x' else 'y'} @{at_css}css: {ents[:20]}")

if __name__ == "__main__":
    cmd = sys.argv[1]
    if cmd == "x":
        i, y, a, b = int(sys.argv[2]), float(sys.argv[3]), float(sys.argv[4]), float(sys.argv[5])
        along_x(i, y, a, b)
    elif cmd == "y":
        i, x, a, b = int(sys.argv[2]), float(sys.argv[3]), float(sys.argv[4]), float(sys.argv[5])
        along_y(i, x, a, b)
    elif cmd == "b":
        i = int(sys.argv[2])
        for ax, at in [("x", 500), ("y", 700), ("x", 200), ("y", 1200), ("x", 900)]:
            boundaries(i, ax, at)
