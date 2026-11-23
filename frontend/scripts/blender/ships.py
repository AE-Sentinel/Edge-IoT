"""Generate the 3D twin ship GLBs, one per ShipKind (container, bulk, tanker, generic).

Run (from frontend/):  blender -b --factory-startup --python scripts/blender/ships.py -- <out_dir> [<preview_dir>]
build-ships.sh runs this and the meshopt compression step.

Geometry is written in three.js space (x = bow, y = up, z = across the beam; the quay
side is -z) and rotated into Blender's Z-up frame just before export; the glTF exporter
rotates it back. Ships are built at a reference size (REF_L x REF_B x REF_D) and scaled at
runtime by ShipGlb.tsx to shipDims(); the hull plan at and above FULL is exactly
hullHalfBeamAt() in src/twin/layout.ts so the hull-side padeyes sit on the plating.
"""
import math
import random
import sys

import bmesh
import bpy
from mathutils import Matrix, Vector

REF_L, REF_B, REF_D = 200.0, 32.0, 11.0  # = shipDims() at 200 m LOA (beam 0.16 L, deck 0.055 L)
HL, HB, D = REF_L / 2, REF_B / 2, REF_D
STERN_R = 0.08 * HL  # stern round length, same rule as hullHalfBeamAt()
KEEL = -6.0  # keel depth below the waterline
FULL = 5.5  # from this height up the hull plan is the full deck plan (padeyes live here)
BOOT_TOP = 0.6  # antifouling up to this height
X_TRANSOM = -HL + 0.25 * STERN_R
STEM_RAKE = 10.0  # stem setback at the keel; makes the raked, flared bow


def clamp(v, lo, hi):
    return max(lo, min(hi, v))


def smooth(a, b, x):
    t = clamp((x - a) / (b - a), 0.0, 1.0)
    return t * t * (3 - 2 * t)


def half_beam(dx):
    """Port of layout.ts hullHalfBeamAt() at the reference size."""
    if dx >= HL * 0.3:
        lo, hi = 0.0, 1.0
        for _ in range(40):
            t = (lo + hi) / 2
            if HL * (0.3 + 0.96 * t - 0.26 * t * t) < dx:
                lo = t
            else:
                hi = t
        t = lo
        return (1 - t) * (1 - t) * HB + 2 * (1 - t) * t * 0.9 * HB
    if dx <= -HL + STERN_R:
        t = math.sqrt(clamp((dx + HL) / STERN_R, 0, 1))
        return 2 * (1 - t) * t * 0.9 * HB + t * t * HB
    return HB


def top(x):
    """Deck edge height: forecastle step forward, low poop step aft."""
    return D + 2.6 * smooth(0.74 * HL, 0.79 * HL, x) + 0.9 * smooth(-0.82 * HL, -0.86 * HL, x)


def stem_x(y):
    return HL - STEM_RAKE * clamp((FULL - y) / (FULL - KEEL), 0, 1)


def width(x, y):
    """Hull half-breadth at (x, y). Equals half_beam(x) for y >= FULL."""
    if x > 0.3 * HL:
        s = stem_x(y)
        if x >= s:
            return 0.0
        w = half_beam(0.3 * HL + (x - 0.3 * HL) * (0.7 * HL) / (s - 0.3 * HL))
    else:
        w = half_beam(x)
        if x < -0.6 * HL:  # stern run narrows toward the keel
            w *= 1 - 0.85 * smooth(-0.6 * HL, -0.96 * HL, x) * clamp((FULL - y) / (FULL - KEEL), 0, 1) ** 0.8
    r = 2.5  # bilge radius
    if y < KEEL + r:
        d = (KEEL + r - y) / r
        w -= r * (1 - math.sqrt(max(0.0, 1 - d * d)))
    return max(w, 0.0)


MATERIALS = {
    # name: (hex, metallic, roughness). Hull/Bulwark are re-tinted per ship at runtime; Window glows at night.
    "Hull": ("#22324a", 0.2, 0.55),
    "Bulwark": ("#22324a", 0.2, 0.55),
    "BootTop": ("#7c2b22", 0.1, 0.7),
    "Deck": ("#4b5a4f", 0.1, 0.85),
    "Superstructure": ("#e6e8e6", 0.05, 0.6),
    "Window": ("#26313b", 0.3, 0.25),
    "Funnel": ("#30363d", 0.2, 0.6),
    "FunnelBand": ("#b3362c", 0.1, 0.6),
    "Steel": ("#a9b0b6", 0.4, 0.55),
    "Machinery": ("#3b4249", 0.3, 0.6),
    "Lifeboat": ("#e0661f", 0.0, 0.55),
    "Crane": ("#d2ae32", 0.2, 0.55),
    "HatchCover": ("#5d6b62", 0.2, 0.7),
    "Pipe": ("#c9cdc9", 0.3, 0.5),
    "Container0": ("#2f5d8c", 0.2, 0.7),
    "Container1": ("#1f3f66", 0.2, 0.7),
    "Container2": ("#9b3a2f", 0.2, 0.7),
    "Container3": ("#8a8f94", 0.2, 0.7),
    "Container4": ("#3f6e4a", 0.2, 0.7),
    "Container5": ("#d6d6cf", 0.2, 0.7),
    "Container6": ("#c8692b", 0.2, 0.7),
    "Container7": ("#2f7f86", 0.2, 0.7),
}
CONTAINER_WEIGHTS = [0.25, 0.15, 0.12, 0.12, 0.1, 0.1, 0.08, 0.08]
DECK_COLOR = {"container": "#4b5a4f", "bulk": "#4b5a4f", "tanker": "#7a3328", "generic": "#55605a"}


def srgb(hexstr):
    def lin(c):
        return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4

    return tuple(lin(int(hexstr[i : i + 2], 16) / 255) for i in (1, 3, 5))


def material(name):
    m = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    hexstr, metal, rough = MATERIALS[name]
    m.use_nodes = True
    bsdf = m.node_tree.nodes["Principled BSDF"]
    rgb = srgb(hexstr)
    bsdf.inputs["Base Color"].default_value = (*rgb, 1)
    bsdf.inputs["Metallic"].default_value = metal
    bsdf.inputs["Roughness"].default_value = rough
    m.diffuse_color = (*rgb, 1)  # workbench preview colour
    return m


class Builder:
    """One bmesh per ship; faces carry a material index."""

    def __init__(self):
        self.bm = bmesh.new()
        self.names = list(MATERIALS)
        self.idx = {n: i for i, n in enumerate(self.names)}

    def _tag(self, verts, mat, smooth_faces=False):
        for f in {f for v in verts for f in v.link_faces}:
            f.material_index = self.idx[mat]
            f.smooth = smooth_faces

    @staticmethod
    def _along(p0, p1):
        p0, p1 = Vector(p0), Vector(p1)
        d = p1 - p0
        up = "Y" if abs(d.normalized().y) < 0.99 else "X"
        return (p0 + p1) / 2, d.to_track_quat("Z", up).to_matrix().to_4x4(), d.length

    def box(self, mat, c, s, rot=None):
        m = Matrix.Translation(c) @ (rot or Matrix.Identity(4)) @ Matrix.Diagonal((*s, 1))
        self._tag(bmesh.ops.create_cube(self.bm, size=1.0, matrix=m)["verts"], mat)

    def beam(self, mat, p0, p1, w, h=None):
        c, q, n = self._along(p0, p1)
        m = Matrix.Translation(c) @ q @ Matrix.Diagonal((w, h or w, n, 1))
        self._tag(bmesh.ops.create_cube(self.bm, size=1.0, matrix=m)["verts"], mat)

    def cyl(self, mat, p0, p1, r0, r1=None, seg=12, scale=(1, 1)):
        c, q, n = self._along(p0, p1)
        m = Matrix.Translation(c) @ q @ Matrix.Diagonal((scale[0], scale[1], 1, 1))
        res = bmesh.ops.create_cone(
            self.bm, cap_ends=True, cap_tris=False, segments=seg,
            radius1=r0, radius2=r0 if r1 is None else r1, depth=n, matrix=m,
        )
        self._tag(res["verts"], mat, True)

    def blob(self, mat, c, radii, rot=None, u=16, v=10):
        m = Matrix.Translation(c) @ (rot or Matrix.Identity(4)) @ Matrix.Diagonal((*radii, 1))
        res = bmesh.ops.create_uvsphere(self.bm, u_segments=u, v_segments=v, radius=1.0, matrix=m)
        self._tag(res["verts"], mat, True)


def stations():
    xs, x = {X_TRANSOM, -HL + STERN_R, 0.3 * HL, HL}, X_TRANSOM
    while x < HL:
        xs.add(x)
        x += 1.5 if (x < -0.6 * HL or x > 0.28 * HL) else 5.0
    return sorted(v for v in xs if v <= HL)


LEVELS = [KEEL, KEEL + 0.7, KEEL + 1.6, KEEL + 2.6, -2.5, -1.2, 0.0, BOOT_TOP, 2.0, 3.8, FULL, 7.8, D - 0.6]


def build_hull(b):
    bm, xs = b.bm, stations()
    side, port = [], []
    for x in xs:
        ys = LEVELS + [top(x)]
        side.append([bm.verts.new((x, y, width(x, y))) for y in ys])
        port.append([bm.verts.new((x, y, -width(x, y))) for y in ys])
    faces = []

    def face(vs, mat, smooth_face):
        f = bm.faces.new(vs)
        f.material_index = b.idx[mat]
        f.smooth = smooth_face
        faces.append(f)

    n = len(LEVELS) + 1
    for i in range(len(xs) - 1):
        for j in range(n - 1):
            mat = "BootTop" if side[i][j + 1].co.y <= BOOT_TOP + 1e-6 else "Hull"
            face((side[i][j], side[i + 1][j], side[i + 1][j + 1], side[i][j + 1]), mat, True)
            face((port[i][j + 1], port[i + 1][j + 1], port[i + 1][j], port[i][j]), mat, True)
        face((side[i][0], port[i][0], port[i + 1][0], side[i + 1][0]), "BootTop", False)
        face((side[i][-1], side[i + 1][-1], port[i + 1][-1], port[i][-1]), "Deck", False)
    transom = list(reversed([side[0][j] for j in reversed(range(n))] + [port[0][j] for j in range(n)]))
    face(transom, "Hull", False)
    verts = [v for ring in side + port for v in ring]
    bmesh.ops.remove_doubles(bm, verts=verts, dist=1e-4)
    bmesh.ops.dissolve_degenerate(bm, dist=1e-4, edges=list({e for f in bm.faces for e in f.edges}))
    # bulb below the stem
    b.blob("BootTop", (HL - 6.5, -3.4, 0), (5.5, 2.4, 2.3), u=20, v=12)


def build_edges(b, x_from, x_to):
    """Deck-edge rails (two courses + stanchions) and the forecastle bulwark."""
    xs = [x for x in stations() if x_from <= x <= x_to]
    for s in (1, -1):
        last = -1e9
        for x0, x1 in zip(xs, xs[1:]):
            for h in (1.1, 0.55):
                b.beam("Steel", (x0, top(x0) + h, s * (half_beam(x0) - 0.15)), (x1, top(x1) + h, s * (half_beam(x1) - 0.15)), 0.07)
            if x0 - last >= 2.8:
                b.beam("Steel", (x0, top(x0), s * (half_beam(x0) - 0.15)), (x0, top(x0) + 1.1, s * (half_beam(x0) - 0.15)), 0.06)
                last = x0
        bw = [x for x in stations() if x >= 0.79 * HL]  # forecastle bulwark starts past the sheer step
        for x0, x1 in zip(bw, bw[1:]):
            w0, w1 = half_beam(x0) - 0.13, half_beam(x1) - 0.13
            if w0 < 0.2:
                continue
            c = Vector(((x0 + x1) / 2, (top(x0) + top(x1)) / 2 + 0.7, s * (w0 + w1) / 2))
            d = Vector((x1 - x0, 0, s * (w1 - w0)))
            rot = Matrix.Rotation(math.atan2(-d.z, d.x), 4, "Y")
            b.box("Bulwark", c, (d.length + 0.05, 1.4, 0.25), rot)


def build_house(b, levels, x_front=-60.0, length=16.0):
    """Accommodation block, bridge with wings, mast/radar, funnel, lifeboats, mooring gear."""
    width = 0.8 * REF_B
    xc = x_front - length / 2
    y = D
    for j in range(levels):
        ln, wd = length - 0.35 * j, width - 0.5 * j
        b.box("Superstructure", (xc + 0.175 * j, y + 1.4, 0), (ln, 2.8, wd))
        b.box("Window", (xc + 0.175 * j, y + 1.75, 0), (ln + 0.08, 0.85, wd + 0.08))
        y += 2.8
    bx = x_front - 5.0
    b.box("Superstructure", (bx, y + 1.4, 0), (10.0, 2.8, width - 0.5 * levels))
    b.box("Window", (bx + 0.1, y + 1.65, 0), (10.12, 1.25, width - 0.5 * levels + 0.12))
    b.box("Superstructure", (x_front - 2.0, y + 0.15, 0), (4.0, 0.3, REF_B + 0.4))  # bridge wings
    for s in (1, -1):
        b.beam("Steel", (x_front - 4, y + 1.1, s * (REF_B / 2 + 0.1)), (x_front, y + 1.1, s * (REF_B / 2 + 0.1)), 0.07)
        b.beam("Steel", (x_front, y + 0.3, s * (width / 2)), (x_front, y + 1.1, s * (width / 2)), 0.06)
    y += 2.8
    b.box("Superstructure", (bx, y + 0.15, 0), (10.6, 0.3, width - 0.5 * levels + 0.6))  # bridge roof
    mx = bx - 1.0
    b.cyl("Steel", (mx, y, 0), (mx, y + 7.5, 0), 0.22, 0.14, seg=8)
    b.beam("Steel", (mx, y + 4.6, -3.2), (mx, y + 4.6, 3.2), 0.18)
    b.beam("Machinery", (mx + 1.2, y + 5.6, -2.6), (mx + 1.2, y + 5.6, 2.6), 0.25, 0.12)  # radar scanner
    b.blob("Superstructure", (mx - 1.0, y + 2.0, 1.8), (0.7, 0.7, 0.7), u=10, v=6)  # satcom dome
    # funnel aft of the house
    fx, fbase, ftop = x_front - length - 5.5, top(x_front - length - 5.5), y + 2.5
    b.cyl("Funnel", (fx, fbase, 0), (fx, ftop, 0), 1.0, seg=20, scale=(4.2, 3.0))
    b.cyl("FunnelBand", (fx, ftop - 2.4, 0), (fx, ftop - 0.9, 0), 1.03, seg=20, scale=(4.2, 3.0))
    for dz in (-1.0, 1.0):
        b.cyl("Machinery", (fx - 1.2, ftop, dz), (fx - 1.2, ftop + 1.4, dz), 0.45, seg=8)
    # free-fall lifeboat on the stern ramp, rescue boat on a davit
    lx = -HL * 0.925
    ty = top(lx)
    b.beam("Steel", (lx + 4.5, ty + 4.2, 0), (lx - 4.5, ty + 1.2, 0), 3.4, 0.3)
    for s in (1, -1):
        b.beam("Steel", (lx + 3.5, ty, s * 1.6), (lx + 3.5, ty + 4.0, s * 1.6), 0.25)
    b.blob("Lifeboat", (lx, ty + 3.9, 0), (4.4, 1.35, 1.5), Matrix.Rotation(math.atan2(3.0, 9.0), 4, "Z"))
    rz = width / 2 + 1.5
    b.blob("Lifeboat", (xc, D + 2 * 2.8 + 0.6, rz), (3.0, 0.9, 1.1))
    b.beam("Steel", (xc, D + 2 * 2.8 + 2.2, rz - 1.6), (xc, D + 2 * 2.8 + 2.2, rz + 0.3), 0.2)
    # mooring gear: forecastle windlasses, aft winches, bitts at the deck edge
    for s in (1, -1):
        b.cyl("Machinery", (HL * 0.88, top(HL * 0.88) + 0.9, s * 1.5), (HL * 0.88, top(HL * 0.88) + 0.9, s * 5.0), 0.85, seg=12)
        b.cyl("Machinery", (-HL * 0.88, top(-HL * 0.88) + 0.8, s * 3.0), (-HL * 0.88, top(-HL * 0.88) + 0.8, s * 6.5), 0.75, seg=12)
        for x in (HL * 0.8, HL * 0.9, -HL * 0.86, -HL * 0.94, -HL * 0.3, HL * 0.2):
            z = s * (half_beam(x) - 1.3)
            for dx in (-0.5, 0.5):
                b.cyl("Machinery", (x + dx, top(x), z), (x + dx, top(x) + 0.9, z), 0.32, seg=8)
    # foremast + crossarm (the scene adds the steaming light glow at its top)
    fmx = HL * 0.86
    b.cyl("Steel", (fmx, top(fmx), 0), (fmx, 20.0, 0), 0.4, 0.22, seg=8)
    b.beam("Steel", (fmx, 17.2, -2.6), (fmx, 17.2, 2.6), 0.18)


def hatch(b, xc, length, wd, coaming=1.6):
    b.box("HatchCover", (xc, D + coaming / 2, 0), (length, coaming, wd))
    b.box("HatchCover", (xc, D + coaming + 0.25, 0), (length + 0.3, 0.5, wd + 0.3))
    for k in (-0.33, 0.0, 0.33):
        b.box("Steel", (xc + k * length, D + coaming + 0.6, 0), (0.35, 0.25, wd + 0.3))


def container_cargo(b, rng):
    cw, ch, cl40, cl20 = 2.44, 2.59, 12.19, 6.06
    mats = [f"Container{i}" for i in range(8)]
    for k in range(10):
        xc = -52.0 + 13.0 * k
        half = min(half_beam(xc - 6.5), half_beam(xc + 6.5)) - 1.0
        rows = int((2 * half) // 2.5)
        if rows < 2:
            continue
        b.box("HatchCover", (xc, D + 0.45, 0), (12.6, 0.9, rows * 2.5 + 0.4))
        base_tiers = 4 if xc > 45 else 5
        for r in range(rows):
            z = (r - (rows - 1) / 2) * 2.5
            tiers = base_tiers - (1 if r in (0, rows - 1) else 0) - (1 if rng.random() < 0.25 else 0) + (1 if rng.random() < 0.15 else 0)
            for t in range(max(0, tiers)):
                if rng.random() < 0.04:
                    break
                y = D + 0.9 + ch / 2 + t * ch
                if rng.random() < 0.2:
                    for dx in (-3.05, 3.05):
                        b.box(rng.choices(mats, CONTAINER_WEIGHTS)[0], (xc + dx, y, z), (cl20, ch - 0.02, cw))
                else:
                    b.box(rng.choices(mats, CONTAINER_WEIGHTS)[0], (xc, y, z), (cl40, ch - 0.02, cw))
        if k > 0:  # lashing bridge in the gap aft of this bay
            lx = xc - 6.5
            span = rows * 2.5
            for h in (2.6, 5.2):
                b.box("Steel", (lx, D + 0.9 + h, 0), (0.7, 0.12, span))
            for r in range(rows + 1):
                b.beam("Steel", (lx, D + 0.9, -span / 2 + r * 2.5), (lx, D + 0.9 + 5.3, -span / 2 + r * 2.5), 0.14)


def deck_crane(b, x, z, heading):
    """Bulk-carrier pedestal crane with its jib resting fore/aft."""
    b.cyl("Crane", (x, D, z), (x, D + 5.5, z), 1.6, seg=16)
    b.box("Crane", (x, D + 7.3, z), (4.4, 3.6, 4.0))
    b.box("Window", (x + 1.6 * heading, D + 7.9, z), (1.3, 1.2, 3.0))
    tip = (x + heading * 23.0, D + 7.6 + 23.0 * math.tan(math.radians(13)), z)
    b.beam("Crane", (x + heading * 1.5, D + 7.6, z - 0.9), tip, 0.5, 1.0)
    b.beam("Crane", (x + heading * 1.5, D + 7.6, z + 0.9), tip, 0.5, 1.0)
    b.beam("Steel", (x - heading * 0.5, D + 9.5, z), tip, 0.08)  # luffing wire
    b.beam("Steel", tip, (tip[0], tip[1] - 5.0, z), 0.06)
    b.box("Machinery", (tip[0], tip[1] - 5.6, z), (0.9, 1.0, 0.9))


def bulk_cargo(b):
    for xc in (-48.0, -22.0, 4.0, 30.0, 56.0):
        hatch(b, xc, 17.0, 0.62 * REF_B)
    for x in (-35.0, -9.0, 17.0, 43.0):
        deck_crane(b, x, 0.0, 1)  # all jibs rest forward so neighbours never overlap


def tanker_cargo(b):
    x0, x1 = -56.0, 70.0
    for z in (-6.0, -3.6, 3.6, 6.0):
        b.cyl("Pipe", (x0, D + 1.0, z), (x1, D + 1.0, z), 0.32, seg=8)
    for x in range(int(x0), int(x1) + 1, 10):
        b.box("Steel", (x, D + 0.45, 0), (0.4, 0.9, 13.0))
    # raised catwalk on the centre line with handrails
    b.box("Steel", ((x0 + 76) / 2, D + 2.6, 0), (76 - x0, 0.12, 1.2))
    for x in range(int(x0), 77, 8):
        b.beam("Steel", (x, D, 0), (x, D + 2.6, 0), 0.2)
    for s in (1, -1):
        b.beam("Steel", (x0, D + 3.6, s * 0.6), (76, D + 3.6, s * 0.6), 0.06)
    # midship cargo manifold, valves and hose crane
    for x in (-3.0, -1.0, 1.0, 3.0):
        b.cyl("Pipe", (x, D + 1.5, -13.5), (x, D + 1.5, 13.5), 0.38, seg=10)
        for s in (1, -1):
            b.cyl("Machinery", (x, D + 1.5, s * 13.6), (x, D + 1.5, s * 14.0), 0.6, seg=10)
            b.cyl("Machinery", (x, D + 1.9, s * 9.0), (x, D + 2.6, s * 9.0), 0.3, seg=8)
    b.box("Steel", (0, D + 0.6, 0), (9.0, 0.15, 28.0))
    b.cyl("Crane", (6.0, D, 9.0), (6.0, D + 4.0, 9.0), 0.8, seg=12)
    b.beam("Crane", (6.0, D + 4.0, 9.0), (-2.0, D + 7.0, 11.0), 0.45)
    for x in range(-50, 70, 12):  # P/V vent posts
        for s in (1, -1):
            b.cyl("Pipe", (x, D, s * 9.5), (x, D + 2.4, s * 9.5), 0.18, seg=8)


def generic_cargo(b):
    for xc in (-40.0, -2.0, 36.0):
        hatch(b, xc, 22.0, 0.6 * REF_B, coaming=1.4)
    for i, x in enumerate((-21.0, 17.0, 54.0)):
        for s in (1, -1):
            b.cyl("Crane", (x, D, s * 3.2), (x, D + 13.0, s * 3.2), 0.45, 0.3, seg=10)
            heading = -1 if i == 2 else 1
            b.beam("Crane", (x, D + 2.0, s * 3.2), (x + heading * 13.0, D + 9.5, s * 2.0), 0.3)
        b.beam("Crane", (x, D + 12.5, -3.4), (x, D + 12.5, 3.4), 0.35)


def build_ship(kind):
    rng = random.Random(f"ae-sentinel-{kind}")
    b = Builder()
    build_hull(b)
    build_edges(b, -0.96 * HL, 0.8 * HL)
    build_house(b, levels=6 if kind == "container" else 4)
    {"container": lambda: container_cargo(b, rng), "bulk": lambda: bulk_cargo(b),
     "tanker": lambda: tanker_cargo(b), "generic": lambda: generic_cargo(b)}[kind]()
    # three.js (x, y, z) -> Blender (x, -z, y); the exporter's +Y-up conversion undoes it
    bmesh.ops.rotate(b.bm, verts=b.bm.verts, cent=(0, 0, 0), matrix=Matrix.Rotation(math.radians(90), 3, "X"))
    me = bpy.data.meshes.new(f"{kind}_ship")
    b.bm.to_mesh(me)
    b.bm.free()
    for name in b.names:
        me.materials.append(material(name))
    me.set_sharp_from_angle(angle=math.radians(35))
    obj = bpy.data.objects.new(f"ship_{kind}", me)
    bpy.context.scene.collection.objects.link(obj)
    return obj


def render_previews(obj, kind, out_dir):
    scene = bpy.context.scene
    scene.render.engine = "BLENDER_WORKBENCH"
    scene.display.shading.light = "STUDIO"
    scene.display.shading.color_type = "MATERIAL"
    scene.render.resolution_x, scene.render.resolution_y = 1280, 560
    target = bpy.data.objects.get("target") or bpy.data.objects.new("target", None)
    if target.name not in scene.collection.objects:
        scene.collection.objects.link(target)
    target.location = (0, 0, 9)
    cam = bpy.data.objects.get("cam")
    if cam is None:
        cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
        scene.collection.objects.link(cam)
        cam.constraints.new("TRACK_TO").target = target
    cam.data.lens = 50
    scene.camera = cam
    # Blender coords: quay side (three -z) is +y
    for tag, loc in (("quay", (-150, 230, 62)), ("bow", (175, -150, 38))):
        cam.location = loc
        scene.render.filepath = f"{out_dir}/ship-{kind}-{tag}.png"
        bpy.ops.render.render(write_still=True)


def main():
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    out_dir = argv[0]
    preview_dir = argv[1] if len(argv) > 1 else None
    for o in list(bpy.data.objects):
        bpy.data.objects.remove(o, do_unlink=True)
    for kind in ("container", "bulk", "tanker", "generic"):
        MATERIALS["Deck"] = (DECK_COLOR[kind], 0.1, 0.85)
        obj = build_ship(kind)
        tris = sum(len(p.vertices) - 2 for p in obj.data.polygons)
        print(f"[ships] {kind}: {tris} triangles")
        bpy.ops.object.select_all(action="DESELECT")
        obj.select_set(True)
        bpy.context.view_layer.objects.active = obj
        bpy.ops.export_scene.gltf(
            filepath=f"{out_dir}/{kind}.glb", export_format="GLB", use_selection=True,
            export_apply=True, export_yup=True, export_cameras=False, export_lights=False,
            export_texcoords=False, export_extras=False,
        )
        if preview_dir:
            render_previews(obj, kind, preview_dir)
        bpy.data.objects.remove(obj, do_unlink=True)


main()
