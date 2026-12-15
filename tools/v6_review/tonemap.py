# -*- coding: utf-8 -*-
"""Coarse tone map so composition is readable without looking at pixels."""
import numpy as np
from PIL import Image

SHOTS = "docs/reports/ardot-v6-2026-12-10/shots"

def lab(rgb):
    a = np.asarray(rgb, dtype=np.float64) / 255.0
    lin = np.where(a <= 0.04045, a / 12.92, ((a + 0.055) / 1.055) ** 2.4)
    M = np.array([[0.4124564, 0.3575761, 0.1804375],
                  [0.2126729, 0.7151522, 0.0721750],
                  [0.0193339, 0.1191920, 0.9503041]])
    XYZ = lin.reshape(-1, 3) @ M.T / np.array([0.95047, 1.0, 1.08883])
    f = np.where(XYZ > 0.008856451679, np.cbrt(XYZ), 7.787037 * XYZ + 16 / 116)
    return (116 * f[:, 1] - 16).reshape(rgb.shape[:2])

RAMP = " .:-=+*#%@"   # light -> dark

def tone_map(i, cols=96):
    im = Image.open(f"{SHOTS}/v6-L{i}.png").convert("RGB")
    w, h = im.size
    rows = int(cols * h / w * 0.5)
    sm = im.resize((cols, rows), Image.LANCZOS)
    L = lab(np.asarray(sm))
    # bucket: L*>=95 -> ' ', 88-95 '.', 80-88 ':', 70-80 '-', 60-70 '=', 50-60 '+', 40-50 '*', 25-40 '#', <25 '%'
    edges = [95, 88, 80, 70, 60, 50, 40, 25, -1]
    ch = [" ", ".", ":", "-", "=", "+", "*", "#", "%"]
    out = []
    for r in range(L.shape[0]):
        line = ""
        for c in range(L.shape[1]):
            v = L[r, c]
            k = 0
            while k < len(edges) and v < edges[k]:
                k += 1
            line += ch[min(k, len(ch) - 1)]
        out.append(line)
    return out, rows, cols

if __name__ == "__main__":
    import sys
    which = [int(x) for x in sys.argv[1:]] or [1, 2, 3, 4, 5, 6]
    for i in which:
        o, rows, cols = tone_map(i)
        print(f"===== L{i}  ({cols} cols, each {(2880/cols):.0f}dev px = {(2880/cols/2):.0f}css px) =====")
        print("  cols 0..%d -> css x 0..1440 ; rows 0..%d -> css y 0..1024" % (cols, rows))
        for n, line in enumerate(o):
            print("%3d|%s" % (n, line))
