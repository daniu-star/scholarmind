# -*- coding: utf-8 -*-
"""Texture map (local L* std), accent/veil detection, connected components."""
import numpy as np
from PIL import Image
from collections import deque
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

def texture_map(i, blk=60):
    a, L = load(i)
    h, w = L.shape
    rows, cols = h // blk, w // blk
    print(f"===== L{i} texture (std of L* per {blk*2//2}css block) =====")
    print("     " + "".join(str((c * blk // 2 // 100) % 10) for c in range(cols)))
    for r in range(rows):
        line = ""
        for c in range(cols):
            s = L[r * blk:(r + 1) * blk, c * blk:(c + 1) * blk].std()
            line += " .:-=+*#%@"[min(9, int(s / 3))]
        print(f"{r*blk//2:4d}|{line}")

def surface_map(i, blk=48):
    """label each block by dominant surface: D=desk P=paper K=ink A=accent B=bright"""
    a, L = load(i)
    h, w = L.shape
    rows, cols = h // blk, w // blk
    print(f"===== L{i} surface map =====")
    for r in range(rows):
        line = ""
        for c in range(cols):
            sub = L[r * blk:(r + 1) * blk, c * blk:(c + 1) * blk]
            med = np.median(sub)
            if med < 45:
                ch = "D"
            elif med < 74:
                ch = "d"
            elif med < 88:
                ch = "P"
            else:
                ch = "B"
            line += ch
        print(f"{r*blk//2:4d}|{line}")

def components(mask, minarea=2000):
    h, w = mask.shape
    seen = np.zeros((h, w), bool)
    out = []
    idx = np.argwhere(mask)
    ys = np.unique(idx[:, 0]) if len(idx) else []
    # coarse connected comp on downsampled mask for speed
    ds = 4
    m = mask[::ds, ::ds]
    mh, mw = m.shape
    seen = np.zeros_like(m, bool)
    for y in range(mh):
        for x in range(mw):
            if m[y, x] and not seen[y, x]:
                q = deque([(y, x)]); seen[y, x] = True
                pts = []
                while q:
                    cy, cx = q.popleft(); pts.append((cy, cx))
                    for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                        ny, nx = cy + dy, cx + dx
                        if 0 <= ny < mh and 0 <= nx < mw and m[ny, nx] and not seen[ny, nx]:
                            seen[ny, nx] = True; q.append((ny, nx))
                if len(pts) * ds * ds >= minarea:
                    ys_ = [p[0] for p in pts]; xs_ = [p[1] for p in pts]
                    out.append((len(pts) * ds * ds, min(xs_) * ds, max(xs_) * ds, min(ys_) * ds, max(ys_) * ds))
    out.sort(reverse=True)
    return out

def probe(i):
    a, L = load(i)
    print(f"===== L{i} probes =====")
    for name, hexv in [("desk-spec", "#85784F"), ("paper-spec", "#DCCB98"),
                       ("stroke", "#A6966C"), ("accent", "#9E3B2E"), ("ink", "#1A1610")]:
        r = int(hexv[1:3], 16); g = int(hexv[3:5], 16); b = int(hexv[5:7], 16)
        d = np.abs(a.astype(int) - np.array([r, g, b])).sum(axis=2)
        m = d <= 6
        print(f"  {name:10s} {hexv}: {m.sum()/(a.shape[0]*a.shape[1])*100:6.3f}% of canvas")
    # bright plateaus inside paper
    ys, xs = np.where(L > 90)
    print(f"  pixels L*>90: {len(ys)/(L.size)*100:.2f}%")
    for tag, lo, hi in [("paper+8..+14 (veil)", 89.9, 96.0)]:
        m = (L > 89.9) & (L < 96.1)
        comps = components(m, 4000)
        print(f"  {tag}: {len(comps)} regions >=4000 dev px2")
        for area, x0, x1, y0, y1 in comps[:6]:
            print(f"     area={area:8d} css x[{x0/2:.0f},{x1/2:.0f}] y[{y0/2:.0f},{y1/2:.0f}] size {(x1-x0)/2:.0f}x{(y1-y0)/2:.0f}")

if __name__ == "__main__":
    cmd = sys.argv[1]
    arg = [int(x) for x in sys.argv[2:]]
    if cmd == "tex":
        for i in arg: texture_map(i)
    elif cmd == "surf":
        for i in arg: surface_map(i)
    elif cmd == "probe":
        for i in arg: probe(i)
