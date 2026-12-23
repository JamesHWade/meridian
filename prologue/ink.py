"""Trace the Crownlands painting into an ink chart, and note the order it is drawn in.

    dwebp ../public/art/kingdom-wild.webp -o wild.png
    python ink.py wild.png OUTPUT_DIR
    cwebp -q 82 OUTPUT_DIR/ink.png -o ../public/art/chart.webp
    cwebp -lossless OUTPUT_DIR/order.png -o ../public/art/chart-order.webp

nib.json is the `nib` list in ../public/chart.json. Needs numpy, scipy and opencv.
"""
import json, sys
import cv2, numpy as np
from scipy import ndimage as nd
src, out = sys.argv[1], sys.argv[2]
im = cv2.cvtColor(cv2.imread(src), cv2.COLOR_BGR2RGB)
H, W = im.shape[:2]
hsv = cv2.cvtColor(im, cv2.COLOR_RGB2HSV).astype(float)
h, s, v = hsv[..., 0], hsv[..., 1], hsv[..., 2]
# Open water is the teal; the snow and cloud share its hue but not its strength.
sea = ((h > 78) & (h < 108) & (s > 105) & (v > 45)).astype(np.uint8)
sea[: int(H * .24)] = 0
sea = cv2.morphologyEx(sea, cv2.MORPH_CLOSE, np.ones((9, 9), np.uint8))
sea = cv2.morphologyEx(sea, cv2.MORPH_OPEN, np.ones((5, 5), np.uint8))
lab, n = nd.label(sea)
size = nd.sum(sea, lab, range(1, n + 1))
sea = np.isin(lab, 1 + np.flatnonzero(size > 2500)).astype(np.uint8)
hole, n = nd.label(1 - sea)
size = nd.sum(1 - sea, hole, range(1, n + 1))
sea[np.isin(hole, 1 + np.flatnonzero(size < 900))] = 1
cv2.imwrite(out + '/sea.png', sea * 255)
print('sea share', sea.mean())

rng = np.random.default_rng(7)
L = cv2.cvtColor(im, cv2.COLOR_RGB2LAB)[..., 0]
flat = L.copy()
for _ in range(3):
    flat = cv2.bilateralFilter(flat, 7, 26, 5)
f = flat.astype(np.float32) / 255
g = lambda a, k: cv2.GaussianBlur(a, (0, 0), k)
def xdog(a, k, p, eps, phi):
    d = (1 + p) * g(a, k) - p * g(a, k * 1.6)
    return np.where(d >= eps, 1, 1 + np.tanh(phi * (d - eps)))
# Even out the exposure first so meadow and snow both keep their drawing.
local = f / (g(f, 38) + .12)
lines = 1 - xdog(local * .72, .95, 17, .56, 7)
heavy = 1 - xdog(local * .72, 1.9, 15, .47, 6)
# Blossom and wheat turn to noise in line. Keep only what holds together.
def tidy(a, least):
    lab, n = nd.label(a > .35, np.ones((3, 3)))
    size = nd.sum(a > .35, lab, range(1, n + 1))
    keep = np.isin(lab, 1 + np.flatnonzero(size >= least))
    return a * g(keep.astype(np.float32), .6).clip(0, 1)
lines = tidy(lines, 26)
heavy = tidy(heavy, 60)
# Engraver's hatching in the deep shadows, crossed in the deepest.
yy, xx = np.mgrid[0:H, 0:W]
wob = g(rng.normal(size=(H, W)).astype(np.float32), 9) * 26
hatch = lambda a, gap: np.clip(1.15 - np.abs(((xx * np.cos(a) + yy * np.sin(a) + wob) % gap) - gap / 2) * 1.25, 0, 1)
shade = np.clip((.62 - g(local, 2.2) * .62) * 5, 0, 1)
deep = np.clip((.44 - g(local, 2.2) * .62) * 6, 0, 1)
tone = np.maximum(hatch(.72, 5.2) * shade * .62, hatch(-.6, 5.2) * deep * .6)
land = 1 - sea.astype(np.float32)
ink = np.maximum(np.maximum(lines * .9, heavy * .95), tone) * g(land, .8)
# The shore, then the ruled waterlines every old chart has.
soft = (g(sea.astype(np.float32), 2.0) > .5)
far = nd.distance_transform_edt(soft)
near = nd.distance_transform_edt(~soft)
shore = np.clip(1.9 - np.abs(np.where(soft, far - .5, -near + .5)), 0, 1)
wave = g(rng.normal(size=(H, W)).astype(np.float32), 14) * 40
for k, (d, w) in enumerate([(7, .72), (15, .56), (25, .42), (38, .3), (55, .2)]):
    ink = np.maximum(ink, w * np.clip(1.25 - np.abs(far + wave * (.5 + k * .55) - d) * 1.1, 0, 1) * soft)
# Little boats and surf still belong on the water.
boats = tidy(1 - xdog(local * .72, 1.3, 19, .44, 7), 90)
ink = np.maximum(ink, boats * soft * .8 * (far > 22))
ink = np.maximum(ink, shore)

# The pen follows the long north shore, rounds each island, then runs up both rivers.
lab, n = nd.label(soft)
main = lab == 1 + np.argmax(nd.sum(soft, lab, range(1, n + 1)))
contours, _ = cv2.findContours(main.astype(np.uint8), cv2.RETR_CCOMP, cv2.CHAIN_APPROX_NONE)
contours = sorted((c[:, 0] for c in contours), key=len, reverse=True)
outer = contours[0]
edge = (outer[:, 0] <= 2) | (outer[:, 0] >= W - 3) | (outer[:, 1] >= H - 3)
runs, cur = [], []
for p, e in zip(np.vstack([outer, outer]), np.r_[edge, edge]):
    if e:
        if len(cur) > 200: runs.append(np.array(cur))
        cur = []
    else: cur.append(p)
north = max(runs, key=len)
if north[0, 0] > north[-1, 0]: north = north[::-1]
strokes = [north] + [c for c in contours[1:] if len(c) > 120]
rivers = [np.argwhere(lab == k)[:, ::-1] for k in range(1, n + 1) if k != lab[main][0] and (lab == k).sum() > 900]
for r in rivers:
    r = r[np.argsort(-r[:, 1])]
    ys = range(r[:, 1].max(), r[:, 1].min(), -2)
    strokes.append(np.array([r[r[:, 1] == y].mean(0) for y in ys if (r[:, 1] == y).any()]))
strokes = [strokes[0]] + sorted(strokes[1:], key=lambda s: s[:, 0].mean())
path, times, t = [], [], 0
for s in strokes:
    s = nd.uniform_filter1d(s.astype(float), 9, axis=0, mode='nearest')
    step = np.r_[0, np.hypot(*np.diff(s, axis=0).T)]
    d = np.cumsum(step)
    path.append(s); times.append(t + d); t += d[-1] + 34
print('strokes', [len(s) for s in strokes], 'length', t)
SHARE = .6
pts, when = np.vstack(path), np.concatenate(times) / t
seed = np.full((H, W), -1.0)
for (x, y), w in zip(pts, when):
    x, y = int(np.clip(x, 0, W - 1)), int(np.clip(y, 0, H - 1))
    if seed[y, x] < 0 or w < seed[y, x]: seed[y, x] = w
dist, (iy, ix) = nd.distance_transform_edt(seed < 0, return_indices=True)
spread = np.clip(dist / 640, 0, 1) ** .85
order = SHARE * g(seed[iy, ix].astype(np.float32), 3) + (1 - SHARE) * spread
order += g(rng.normal(size=(H, W)).astype(np.float32), 16) * .5 * np.clip(dist / 60, 0, 1)
soft_order = g(order.astype(np.float32), 26)
order = order + (soft_order - order) * np.clip((dist - 8) / 60, 0, 1)
order = np.where(dist < 5, SHARE * seed[iy, ix], order)
order = np.clip(order, 0, None); order /= order.max()
ink = np.clip(ink, 0, 1)
cv2.imwrite(out + '/ink.png', (255 * ink).astype(np.uint8))
cv2.imwrite(out + '/order.png', cv2.resize((255 * order).astype(np.uint8), (W // 3, H // 3), interpolation=cv2.INTER_AREA))
# One nib position every few pixels. A null lifts the pen.
nib = []
for s, d in zip(path, times):
    keep = np.r_[np.arange(0, len(s), 14), len(s) - 1]
    nib += [[round(float(s[k, 0]) / W * 100, 2), round(float(s[k, 1]) / H * 100, 2), round(float(d[k] / t * SHARE / 1), 4)] for k in keep]
json.dump(nib, open(out + '/nib.json', 'w'), separators=(',', ':'))
print(len(nib), 'nib points')
paper = np.array([232, 211, 168.]); dark = np.array([58, 38, 24.])
cv2.imwrite(out + '/preview.png', cv2.cvtColor((paper * (1 - ink[..., None]) + dark * ink[..., None]).astype(np.uint8), cv2.COLOR_RGB2BGR))
