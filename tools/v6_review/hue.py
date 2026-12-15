# -*- coding: utf-8 -*-
"""Hue of key colours, mid-tone share, and photo blocks on L4."""
import numpy as np
from PIL import Image
import colorsys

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

COLS = {"desk #85784F": (0x85, 0x78, 0x4F), "paper #DCCB98": (0xDC, 0xCB, 0x98),
        "edge #A6966C": (0xA6, 0x96, 0x6C), "hair #CAB98A": (0xCA, 0xB9, 0x8A),
        "hair2 #BFAE80": (0xBF, 0xAE, 0x80), "ink #1A1610": (0x1A, 0x16, 0x10),
        "ink2 #14100B": (0x14, 0x10, 0x0B), "red #9E3B2E": (0x9E, 0x3B, 0x2E),
        "L5 desk #716643": (0x71, 0x66, 0x43), "L5 sheet #F8F2E5": (0xF8, 0xF2, 0xE5),
        "L1 page #B1A176": (0xB1, 0xA1, 0x76), "sky #67C6EC": (0x67, 0xC6, 0xEC)}
print("=== hue / chroma of every value on the boards ===")
for name, c in COLS.items():
    h, l, s = colorsys.rgb_to_hls(*(v / 255 for v in c))
    L = float(lab(np.array([[c]], np.uint8))[0, 0])
    print(f"  {name:18s} H={h*360:5.1f}deg  chroma(c*)approx S={s*100:3.1f}%  L*={L:5.2f}")

eps = np.array([COLS["desk #85784F"], COLS["paper #DCCB98"], COLS["edge #A6966C"],
                COLS["hair #CAB98A"], COLS["hair2 #BFAE80"], COLS["ink2 #14100B"],
                COLS["red #9E3B2E"]], np.int16)

for i in [1, 2, 3, 4, 5, 6]:
    a = np.asarray(Image.open(f"{SHOTS}/v6-L{i}.png").convert("RGB")).astype(np.int16)
    L = lab(a.astype(np.uint8))[::2, ::2]
    pg = L[PX[2]:PX[3], PX[0]:PX[1]]
    mid = ((pg > 12) & (pg < 78)).mean() * 100
    # distance of every page pixel to the 7-colour V6 palette
    A = a[PX[2]*2:PX[3]*2, PX[0]*2:PX[1]*2][::2, ::2]
    d = np.min(np.abs(A[:, :, None, :] - eps[None, None, :, :]).sum(3), axis=2)
    print(f"L{i}: mid-tone 12<L*<78 = {mid:6.2f}% of page ; page px within 6 of a V6 token = "
          f"{(d < 7).mean()*100:6.2f}% ; unique colours in page = {len(np.unique(A.reshape(-1,3), axis=0))}")

# L4 photo blocks
a = np.asarray(Image.open(f"{SHOTS}/v6-L4.png").convert("RGB")).astype(np.int16)
L = lab(a.astype(np.uint8))[::2, ::2]
mx = (L[PX[2]:PX[3], PX[0]:PX[1]] < 76).astype(float)
col = mx.mean(0); row = mx.mean(1)
def runs(v, t):
    out = []; s = None
    for k, x in enumerate(v):
        if x > t and s is None: s = k
        elif x <= t and s is not None: out.append((s, k - 1)); s = None
    if s is not None: out.append((s, len(v) - 1))
    return [r for r in out if r[1] - r[0] > 6]
print("L4 photo/dark column runs (css x, offset +40):", [(s + PX[0], e + PX[0]) for s, e in runs(col, 0.03)])
print("L4 photo/dark row runs (css y, offset +24):", [(s + PX[2], e + PX[2]) for s, e in runs(row, 0.03)])
