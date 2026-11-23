"""Builds the city facade textures and the skyline panorama for the 3D twin.

Run headless (Blender bundles numpy):
  blender -b --factory-startup --python frontend/scripts/blender/city_assets.py -- \
    <Busan_Harbor_Bridge1.jpg> <Facade018A_1K-JPG_Color.jpg> <Facade002_1K-JPG_Color.jpg> <out_dir>
then encode the panorama:
  cwebp -q 82 -alpha_q 90 <out_dir>/skyline.png -o frontend/public/twin/city/skyline.webp

Sources and licences: docs/docs/architecture/twin-photoreal-assets.md (city section).
"""
import sys

import bpy
import numpy as np

photo_path, res_path, glass_path, out_dir = sys.argv[sys.argv.index("--") + 1 :]


def load(path):
    img = bpy.data.images.load(path)
    w, h = img.size
    px = np.empty(w * h * 4, np.float32)
    img.pixels.foreach_get(px)
    return px.reshape(h, w, 4)[::-1, :, :3].copy()  # top-down RGB, sRGB-encoded 0..1


def save(arr, path, fmt="PNG", quality=88):
    h, w = arr.shape[:2]
    rgba = np.ones((h, w, 4), np.float32)
    if arr.ndim == 2:
        rgba[..., :3] = arr[..., None]
    else:
        rgba[..., : arr.shape[2]] = arr
    img = bpy.data.images.new("out", w, h, alpha=True)
    img.pixels.foreach_set(rgba[::-1].ravel())
    img.filepath_raw = path
    img.file_format = fmt
    if fmt == "JPEG":
        bpy.context.scene.render.image_settings.quality = quality
    img.save(quality=quality) if fmt == "JPEG" else img.save()


def resize(arr, w, h):
    """Box-average downscale by an integer factor (inputs are 1024 px squares)."""
    fy, fx = arr.shape[0] // h, arr.shape[1] // w
    return arr[: h * fy, : w * fx].reshape(h, fy, w, fx, *arr.shape[2:]).mean(axis=(1, 3))


lum = lambda a: a[..., 0] * 0.299 + a[..., 1] * 0.587 + a[..., 2] * 0.114
smooth = lambda x, a, b: np.clip((x - a) / (b - a), 0, 1) ** 2 * (3 - 2 * np.clip((x - a) / (b - a), 0, 1))

# ── facades ──────────────────────────────────────────────────────────────
# Facade018A: red brick piers + window grid. Busan apartment blocks read light concrete,
# so the brick (R noticeably above B) is desaturated and lifted; glass keeps its colour.
res = load(res_path)
brick = smooth(res[..., 0] - res[..., 2], 0.03, 0.10)
grey = lum(res)[..., None]
concrete = 0.74 + (grey - grey.mean()) * 0.55  # keep the masonry texture as light variation
res_out = res * (1 - brick[..., None]) + np.repeat(concrete, 3, axis=2) * brick[..., None]
save(np.clip(res_out, 0, 1), f"{out_dir}/facade_res.jpg", "JPEG")
save(resize(1 - brick, 256, 256), f"{out_dir}/facade_res_mask.png")  # 1 = window

# Facade002: glass curtain wall; dark mullion lines are the only non-window pixels.
glass = load(glass_path)
save(glass, f"{out_dir}/facade_glass.jpg", "JPEG")
save(resize(smooth(lum(glass), 0.07, 0.14), 256, 256), f"{out_dir}/facade_glass_mask.png")

# ── skyline panorama ─────────────────────────────────────────────────────
# Two cable-free crops (rows 430–860) either side of the bridge pylons, cross-faded.
src = load(photo_path)
left, right = src[430:860, 0:1600], src[430:860, 2960:4000]
xf = 60
t = np.linspace(0, 1, xf)[None, :, None]
strip = np.concatenate(
    [left[:, : 1600 - xf], left[:, 1600 - xf :] * (1 - t) + right[:, :xf] * t, right[:, xf:]], axis=1
)
H, W = strip.shape[:2]
ys, xs = np.mgrid[0:H, 0:W].astype(np.float32)


def fit_sky(mask):
    """Per-channel sky model c = a + b·x + c·y + d·y² fitted on mask pixels."""
    A = np.stack([np.ones(mask.sum()), xs[mask] / W, ys[mask] / H, (ys[mask] / H) ** 2], 1)
    model = np.zeros_like(strip)
    basis = np.stack([np.ones_like(xs), xs / W, ys / H, (ys / H) ** 2], -1)
    for ch in range(3):
        coef, *_ = np.linalg.lstsq(A, strip[..., ch][mask], rcond=None)
        model[..., ch] = basis @ coef
    return model


sky_mask = ys < 40  # top rows are clear sky across the whole strip
for _ in range(3):
    sky = fit_sky(sky_mask)
    dark = np.linalg.norm(sky - strip, axis=2)
    hit = dark > 0.035
    run = hit[:-4] & hit[1:-3] & hit[2:-2] & hit[3:-1] & hit[4:]  # 5 rows: ignore JPEG noise in the sky
    first = np.where(run.any(0), run.argmax(0), H).astype(np.float32)
    first = np.array([np.median(first[max(0, i - 7) : i + 8]) for i in range(W)])  # drop 1-px spikes, keep towers
    seam_a, seam_b = 1600 - xf - 110, 1600 + 110  # ramp the silhouette across the crop join (no cliff)
    first[seam_a:seam_b] = np.linspace(first[seam_a], first[seam_b], seam_b - seam_a)
    sky_mask = ys < (first[None, :] - 2)

alpha = np.clip((ys - (first[None, :] - 0.5)) / 2.0, 0, 1)  # 2 px soft silhouette, starts below the sky-mixed edge row
edge = 140
alpha *= np.clip(np.minimum(xs, W - 1 - xs) / edge, 0, 1)  # fade both ends into the 3D hills
save(np.dstack([strip, alpha]), f"{out_dir}/skyline.png")

# Review aid: lum percentiles of mountains vs built-up area drive the night-lights threshold.
built = (ys > first[None, :] + 60) & (alpha > 0.99)
ridge = (ys > first[None, :] + 2) & (ys < first[None, :] + 25) & (alpha > 0.99)
print("skyline", W, H, "ridge lum p50/p90", np.percentile(lum(strip)[ridge], [50, 90]),
      "built lum p50/p90", np.percentile(lum(strip)[built], [50, 90]))
