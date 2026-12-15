# -*- coding: utf-8 -*-
"""V6 art review, pass 2: layer census, edge budget, translucency probes."""
import numpy as np
from PIL import Image

SHOTS = "docs/reports/ardot-v6-2026-12-10/shots"
PAPER = (80, 2800, 48, 2000)   # device px: x0,x1,y0,y1  == CSS 40..1400 / 24..1000

def lab(rgb):
    a = np.asarray(rgb, dtype=np.float64) / 255.0
    lin = np.where(a <= 0.04045, a / 12.92, ((a + 0.055) / 1.055) ** 2.4)
    M = np.array([[0.4124564, 0.3575761, 0.1804375],
                  [0.2126729, 0.7151522, 0.0721750],
                  [0.0193339, 0.1191920, 0.9503041]])
    XYZ = lin.reshape(-1, 3) @ M.T / np.array([0.95047, 1.0, 1.08883])
    f = np.where(XYZ > 0.008856451679, np.cbrt(XYZ), 7.787037 * XYZ + 16 / 116)
    return (116 * f[:, 1] - 16).reshape(rgb.shape[:2])

def load(i):
    im = Image.open(f"{SHOTS}/v6-L{i}.png").convert("RGB")
    a = np.asarray(im)
    return a, lab(a)

def modal(px, q=4):
    qq = (px // q) * q
    r = qq.reshape(-1, 3)
    u, c = np.unique(r, axis=0, return_counts=True)
    return u[c.argmax()] + q // 2, c.max() / len(r)

def hexs(v):
    return "#%02X%02X%02X" % tuple(int(x) for x in v)

def report(i):
    a, L = load(i)
    h, w = L.shape
    x0, x1, y0, y1 = PAPER
    desk_mask = np.ones((h, w), bool)
    desk_mask[y0:y1, x0:x1] = False
    paper_mask = np.zeros((h, w), bool)
    paper_mask[y0:y1, x0:x1] = True

    deskc, _ = modal(a[desk_mask], 4)
    paperc, pf = modal(a[paper_mask], 4)
    Ldesk = float(lab(deskc.reshape(1, 1, 3))[0, 0])
    Lpaper = float(lab(paperc.reshape(1, 1, 3))[0, 0])
    pin = L[paper_mask]
    ink = float(np.percentile(pin, 0.5))
    p99 = float(np.percentile(pin, 99.5))

    # ---- layer census over WHOLE canvas: contiguous L* bands > 1.5% area
    vals = L.ravel()
    lo, hi = 0.0, 100.0
    nb = int(hi - lo) + 1
    hist, edges = np.histogram(vals, bins=np.arange(lo, hi + 1.0001, 1.0))
    keep = hist >= vals.size * 0.015
    bands, cur = [], None
    for k, kp in enumerate(keep):
        if kp:
            cur = [edges[k], edges[k + 1], int(hist[k])] if cur is None else [cur[0], edges[k + 1], cur[2] + int(hist[k])]
        elif cur is not None:
            bands.append(cur); cur = None
    if cur is not None:
        bands.append(cur)

    # ---- shadow profile across left edge (row band y 900..1100)
    row = a[900:1100, :, :].mean(axis=0)
    profL = lab(row.reshape(1, -1, 3))[0]
    left = [(x, float(profL[x]), hexs(row[x])) for x in range(0, 100, 4)]

    # ---- top edge profile
    colv = a[:, 1400:1600, :].mean(axis=1)
    profV = lab(colv.reshape(1, -1, 3))[0]
    top = [(y, float(profV[y]), hexs(colv[y])) for y in range(0, 80, 4)]

    # ---- flatness inside paper content zone
    cz = (y0 + 40, y1 - 40, x0 + 40, x1 - 40)
    sub = L[cz[0]:cz[1], cz[2]:cz[3]]
    # long-run TV: 800px device (400 css) horizontal runs, mean |dL|
    tvs = []
    for y in range(0, sub.shape[0] - 3, 7):
        r = sub[y]
        for x in range(0, len(r) - 800, 800):
            tvs.append(np.abs(np.diff(r[x:x + 800])).mean())
    tvs = np.array(tvs)

    # edge density (|dL|>3 per 1000 px) inside paper
    gx = np.abs(np.diff(sub, axis=1))
    gy = np.abs(np.diff(sub, axis=0))
    ed = ((gx > 3).sum() + (gy > 3).sum()) / sub.size * 1e6 / 1000

    # bright / dark pixels inside paper (highlights / veils)
    bright = float((pin > Lpaper + 3).mean())
    darkish = float((pin < Lpaper - 3).mean())
    veil = float(((pin > Lpaper - 12) & (pin < Lpaper - 3)).mean())

    return dict(i=i, desk=hexs(deskc), Ldesk=round(Ldesk, 1), paper=hexs(paperc), Lpaper=round(Lpaper, 1),
                dL_dp=round(Ldesk - Lpaper, 1), ink=round(ink, 1), dL_pi=round(Lpaper - ink, 1),
                p995=round(p99, 1), bands=[(round(b[0]), round(b[1]), round(b[2] / vals.size * 100, 1)) for b in bands],
                nbands=len(bands), tv_mean=round(float(tvs.mean()), 3), tv_p95=round(float(np.percentile(tvs, 95)), 3),
                tv_max=round(float(tvs.max()), 2), edge_density=round(ed, 1),
                bright_frac=round(bright * 100, 2), veil_frac=round(veil * 100, 2),
                left=left, top=top)

if __name__ == "__main__":
    for i in range(1, 7):
        r = report(i)
        print(f"===== L{i} =====")
        print(f"  desk {r['desk']} L*={r['Ldesk']} | paper {r['paper']} L*={r['Lpaper']} | dL={r['dL_dp']}  | ink L*={r['ink']} dL(paper-ink)={r['dL_pi']}")
        print(f"  bands>1.5%: {r['nbands']} -> {r['bands']}")
        print(f"  TV/px mean={r['tv_mean']} p95={r['tv_p95']} max={r['tv_max']} | edges/1000px2={r['edge_density']} | pix>paper+3 = {r['bright_frac']}% | veil band {r['veil_frac']}%")
        print(f"  left-edge L*: " + " ".join(f"{x}:{l:.1f}" for x, l, c in r['left']))
        print(f"  top-edge  L*: " + " ".join(f"{y}:{l:.1f}" for y, l, c in r['top']))
