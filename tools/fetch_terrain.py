"""Terrain test: download ground heights for the map area and report how much relief there is.

Source: AWS Terrain Tiles (Terrarium PNG, open data, credit in tilezen/joerd attribution.md).
Here they come from SRTM (about 30 m cells), so treat them as gentle slopes, not detail.

Writes (nothing in site/ yet, this is only a test):
  raw/terrain/            cached tiles
  raw/terrain/heights.npy heights in metres on a 10 m grid over the map bounds (meta.json "bounds")
  raw/terrain/relief.png  shaded relief with the campus outline, to look at
Run:  tools/.venv/Scripts/python tools/fetch_terrain.py
"""
import io, json, math, os, time, urllib.request
import numpy as np
from PIL import Image, ImageDraw

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CACHE = os.path.join(ROOT, "raw", "terrain")
URL = "https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png"
Z = 14
STEP = 10.0   # metres per cell of the output grid

meta = json.load(open(os.path.join(ROOT, "site", "data", "meta.json")))
LAT0, LON0 = meta["origin"]
MX, MY = meta["mx"], meta["my"]
X0, Y0, X1, Y1 = meta["bounds"]          # metres east / north of the origin
campus = np.array(meta["campus"]).reshape(-1, 2)


def to_lonlat(x, y):
    return LON0 + x / MX, LAT0 + y / MY


def tile_xy(lon, lat, z):
    n = 2 ** z
    s = np.sin(np.radians(lat))
    return (lon + 180) / 360 * n, (0.5 - np.log((1 + s) / (1 - s)) / (4 * math.pi)) * n


def tile(z, x, y):
    os.makedirs(CACHE, exist_ok=True)
    p = os.path.join(CACHE, f"{z}_{x}_{y}.png")
    if not os.path.exists(p):
        req = urllib.request.Request(URL.format(z=z, x=x, y=y), headers={"User-Agent": "campus-map-terrain-test"})
        with urllib.request.urlopen(req, timeout=30) as r, open(p, "wb") as f:
            f.write(r.read())
        time.sleep(0.2)
    a = np.asarray(Image.open(p).convert("RGB"), dtype=np.float64)
    return a[..., 0] * 256 + a[..., 1] + a[..., 2] / 256 - 32768


# --- stitch the tiles that cover the bounds
lon_w, lat_s = to_lonlat(X0, Y0)
lon_e, lat_n = to_lonlat(X1, Y1)
tx0, ty0 = tile_xy(lon_w, lat_n, Z)
tx1, ty1 = tile_xy(lon_e, lat_s, Z)
xs, ys = range(int(tx0), int(tx1) + 1), range(int(ty0), int(ty1) + 1)
mosaic = np.vstack([np.hstack([tile(Z, x, y) for x in xs]) for y in ys])
print(f"tiles: {len(xs)} x {len(ys)} at zoom {Z}")

# --- sample it on a regular metre grid (bilinear)
gx = np.arange(X0, X1 + STEP, STEP)
gy = np.arange(Y0, Y1 + STEP, STEP)
GX, GY = np.meshgrid(gx, gy)
lon, lat = to_lonlat(GX, GY)
fx, fy = tile_xy(lon, lat, Z)
px = (fx - xs[0]) * 256 - 0.5
py = (fy - ys[0]) * 256 - 0.5
i0, j0 = np.floor(py).astype(int), np.floor(px).astype(int)
di, dj = py - i0, px - j0
H, W = mosaic.shape
i0, j0 = np.clip(i0, 0, H - 2), np.clip(j0, 0, W - 2)
h = (mosaic[i0, j0] * (1 - di) * (1 - dj) + mosaic[i0, j0 + 1] * (1 - di) * dj
     + mosaic[i0 + 1, j0] * di * (1 - dj) + mosaic[i0 + 1, j0 + 1] * di * dj)
np.save(os.path.join(CACHE, "heights.npy"), h)


# --- numbers
def inside(px_, py_, poly):
    c = np.zeros(px_.shape, bool)
    n = len(poly)
    for k in range(n):
        xa, ya = poly[k]; xb, yb = poly[(k + 1) % n]
        cross = ((ya > py_) != (yb > py_)) & (px_ < (xb - xa) * (py_ - ya) / (yb - ya + 1e-12) + xa)
        c ^= cross
    return c


on_campus = inside(GX, GY, campus)
hc = h[on_campus]
gyy, gxx = np.gradient(h, STEP)
slope = np.degrees(np.arctan(np.hypot(gxx, gyy)))
print(f"whole map ({(X1 - X0) / 1000:.1f} x {(Y1 - Y0) / 1000:.1f} km): {h.min():.0f} to {h.max():.0f} m, "
      f"range {h.max() - h.min():.0f} m, median slope {np.median(slope):.1f} deg, 95th pct {np.percentile(slope, 95):.1f} deg")
print(f"campus: {hc.min():.0f} to {hc.max():.0f} m, range {hc.max() - hc.min():.0f} m, "
      f"median slope {np.median(slope[on_campus]):.1f} deg, 95th pct {np.percentile(slope[on_campus], 95):.1f} deg")


def at(x, y):
    return float(h[int(round((y - Y0) / STEP)), int(round((x - X0) / STEP))])


for l in meta["labels"]:
    if l["n"] in ("Main Gate", "Admin Building", "Learning Center 1", "JLT", "Football Ground", "MDP Hostel", "Marine Drive Side Gate"):
        print(f"  {l['n']:<24} {at(l['x'], l['y']):6.1f} m")

# --- shaded relief picture (north up), campus outline in orange
az, alt = math.radians(315), math.radians(45)
shade = np.sin(alt) * np.cos(np.radians(slope)) + np.cos(alt) * np.sin(np.radians(slope)) * np.cos(az - np.arctan2(-gxx, gyy))
t = (h - h.min()) / max(1e-6, h.max() - h.min())
rgb = np.stack([0.25 + 0.6 * t, 0.45 + 0.35 * t, 0.3 + 0.2 * t], -1) * (0.55 + 0.45 * np.clip(shade, 0, 1))[..., None]
img = Image.fromarray(np.flipud((np.clip(rgb, 0, 1) * 255).astype(np.uint8)))
d = ImageDraw.Draw(img)
pts = [((x - X0) / STEP, (Y1 - y) / STEP) for x, y in campus]
d.line(pts + [pts[0]], fill=(255, 140, 60), width=3)
img.save(os.path.join(CACHE, "relief.png"))
print("saved raw/terrain/heights.npy and raw/terrain/relief.png")

# --- for the site: smoothed (SRTM is grainy: tree tops and noise), every 20 m, relative to the scene origin
# site/data/terrain.bin = Float32 header [x0, y0, step, nx, ny, h0] then Int16 heights in decimetres above h0,
# rows south to north, columns west to east
SIGMA = 3.0   # cells of 10 m, so about 30 m
k = np.exp(-0.5 * (np.arange(-9, 10) / SIGMA) ** 2); k /= k.sum()
pad = np.pad(h, 9, mode="edge")
sm = np.apply_along_axis(lambda r: np.convolve(r, k, "valid"), 1, pad)
sm = np.apply_along_axis(lambda c: np.convolve(c, k, "valid"), 0, sm)
sub = sm[::2, ::2]
h0 = float(sm[int(round(-Y0 / STEP)), int(round(-X0 / STEP))])
ny, nx = sub.shape
with open(os.path.join(ROOT, "site", "data", "terrain.bin"), "wb") as f:
    f.write(np.array([X0, Y0, STEP * 2, nx, ny, h0], np.float32).tobytes())
    f.write(np.round((sub - h0) * 10).astype(np.int16).tobytes())
print(f"saved site/data/terrain.bin: {nx} x {ny} cells of {STEP * 2:.0f} m, origin at {h0:.1f} m, "
      f"range {sub.min() - h0:+.0f} to {sub.max() - h0:+.0f} m")
