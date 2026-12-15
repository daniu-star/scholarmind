# -*- coding: utf-8 -*-
"""High-pass energy locator, exact boundaries, edge-ramp classification."""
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

def boxblur(L, r):
    k = 2 * r + 1
    c = np.cumsum(np.cumsum(np.pad(L, ((1, 0), (1, 0))), axis=0), axis=1)
    out = np.zeros_like(L)
    h, w = L.shape
    ys = np.arange(h); xs = np.arange(w)
    y0 = np.clip(ys - r, 0, h); y1 = np.clip(ys + r + 1, 0, h)
    x0 = np.clip(xs - r, 0, w); x1 = np.clip(xs + r + 1, 0, w)
    s = c[y1][:, x1] - c[y0][:, x1] - c[y1][:, x0] + c[y0][:, x0]
    cnt = (y1 - y0)[:, None] * (x1 - x0)[None, :]
    return s / cnt

def hipass_map(i, blk=48, r=40):
    a, L = load(i)
    hp = L - boxblur(L, r)
    h, w = L.shape
    print(f"===== L{i} high-pass energy (block {blk//2}css, blur r={r}) =====")
    rows, cols = h // blk, w // blk
    for row in range(rows):
        line = ""
        for c in range(cols):
            s = hp[row * blk:(row + 1) * blk, c * blk:(c + 1) * blk]
            line += " .:-=+*#%@"[min(9, int(s.std() * 1.6))]
        print(f"{row*blk//2:4d}|{line}")

def scan_line(i, kind, at_css, thr=3.0):
    a, L = load(i)
    if kind == "h":
        prof = L[at_css * 2 - 4:at_css * 2 + 4].mean(axis=0)
        lab = "x"
    else:
        prof = L[:, at_css * 2 - 4:at_css * 2 + 4].mean(axis=1)
        lab = "y"
    # report steps
    d = np.abs(np.diff(prof))
    idx = np.where(d > thr)[0]
    groups = []
    for k in idx:
        if groups and k - groups[-1][1] <= 3:
            groups[-1][1] = k
        else:
            groups.append([k, k])
    out = [(round(g[0] / 2), round(g[1] / 2), round(float(prof[g[0]]), 1), round(float(prof[g[1] + 1]), 1)) for g in groups]
    print(f"L{i} {kind} scan @{at_css}css  steps(>{thr}L): {out[:24]}")

if __name__ == "__main__":
    cmd = sys.argv[1]
    if cmd == "hp":
        for i in [int(x) for x in sys.argv[2:]]:
            hipass_map(i)
    elif cmd == "scan":
        i = int(sys.argv[2])
        for k, v in [("h", 300), ("h", 700), ("v", 200), ("v", 700), ("v", 1300)]:
            scan_line(i, k, v)
