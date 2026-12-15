# -*- coding: utf-8 -*-
"""V6 art review: geometry, L*, layer count, flatness, translucency probes."""
import numpy as np
from PIL import Image
import json, sys

SHOTS = "docs/reports/ardot-v6-2026-12-10/shots"

def srgb_to_lab(rgb):
    """rgb float 0..255 -> CIE L*a*b* D65"""
    a = rgb.astype(np.float64) / 255.0
    m = a <= 0.04045
    lin = np.where(m, a / 12.92, ((a + 0.055) / 1.055) ** 2.4)
    M = np.array([[0.4124564, 0.3575761, 0.1804375],
                  [0.2126729, 0.7151522, 0.0721750],
                  [0.0193339, 0.1191920, 0.9503041]])
    XYZ = lin.reshape(-1, 3) @ M.T
    XYZ = XYZ / np.array([0.95047, 1.0, 1.08883])
    f = np.where(XYZ > 0.008856451679, np.cbrt(XYZ), 7.787037 * XYZ + 16.0 / 116.0)
    L = 116 * f[:, 1] - 16
    aa = 500 * (f[:, 0] - f[:, 1])
    bb = 200 * (f[:, 1] - f[:, 2])
    return L.reshape(rgb.shape[:2]), aa.reshape(rgb.shape[:2]), bb.reshape(rgb.shape[:2])

def hexs(rgb):
    return "#%02X%02X%02X" % tuple(int(round(v)) for v in rgb)

def load(i):
    im = Image.open(f"{SHOTS}/v6-L{i}.png")
    if im.mode != "RGB":
        im = im.convert("RGB")
    arr = np.asarray(im).astype(np.uint8)
    L, A, B = srgb_to_lab(arr)
    return arr, L, A, B

def detect_paper(arr):
    """scan mid row / mid col for the big flat paper rectangle."""
    h, w, _ = arr.shape
    mid = arr[h // 2].astype(int)
    # column of dominant color = paper color guess from center
    c = arr[h // 2, w // 2].astype(int)
    # find left edge: first x where color is within 6 of center color for 20 px
    def near(px, ref, tol=8):
        return np.all(np.abs(px - ref) <= tol, axis=-1)
    rowmask = near(mid, c, 10)
    xs = np.where(rowmask)[0]
    col = arr[:, w // 2].astype(int)
    colmask = near(col, c, 10)
    ys = np.where(colmask)[0]
    return int(xs.min()), int(xs.max()), int(ys.min()), int(ys.max()), c

def plateau_count(L, mask, min_frac=0.01, binw=1.0):
    """count distinct L* plateaus covering >min_frac of mask area"""
    vals = L[mask]
    lo, hi = np.floor(vals.min()), np.ceil(vals.max())
    bins = np.arange(lo, hi + binw, binw)
    hist, edges = np.histogram(vals, bins=bins)
    total = len(vals)
    keep = hist >= total * min_frac
    # merge contiguous kept bins
    groups = []
    cur = None
    for k, keepit in enumerate(keep):
        if keepit:
            if cur is None:
                cur = [edges[k], edges[k + 1], int(hist[k])]
            else:
                cur[1] = edges[k + 1]; cur[2] += int(hist[k])
        else:
            if cur is not None:
                groups.append(cur); cur = None
    if cur is not None:
        groups.append(cur)
    return groups

def tv_runs(L, mask_row_start, y0, y1, run=800):
    """mean |dL| per pixel along horizontal runs of length `run` inside band"""
    ds = []
    for y in range(y0, y1, 3):
        row = L[y]
        x = 0
        h = len(row)
        while x + run <= h:
            seg = row[x:x + run]
            ds.append(np.abs(np.diff(seg)).mean())
            x += run
    return np.array(ds)

def edge_density(L, region, thr=2.0):
    y0, y1, x0, x1 = region
    sub = L[y0:y1, x0:x1]
    gx = np.abs(np.diff(sub, axis=1))
    gy = np.abs(np.diff(sub, axis=0))
    area = sub.size
    ex = (gx > thr).sum()
    ey = (gy > thr).sum()
    return (ex + ey) / area * 1e6 / 1000.0  # edges per 1000 px

if __name__ == "__main__":
    out = {}
    for i in range(1, 7):
        arr, L, A, B = load(i)
        h, w, _ = arr.shape
        x0, x1, y0, y1, c = detect_paper(arr)
        out[i] = dict(size=[w, h], paper=[x0, x1, y0, y1], paperc=hexs(c))
        print(f"L{i}: size={w}x{h} paper=({x0},{x1},{y0},{y1}) css=({x0/2:.0f},{x1/2:.0f},{y0/2:.0f},{y1/2:.0f}) color={hexs(c)}")
    print(json.dumps(out))
