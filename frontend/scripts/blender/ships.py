"""Generate the 3D twin ship GLBs, one per ShipKind (container, bulk, tanker, generic).

Run (from frontend/):  blender -b --factory-startup --python scripts/blender/ships.py -- <out_dir> [<preview_dir>]
build-ships.sh runs this, the meshopt compression step and the WebP conversion of the bake atlases.

Per kind it writes <kind>.glb (two UV sets: TEXCOORD_0 = bake atlas, TEXCOORD_1 = container
detail) and <kind>_bake.png, an atlas ShipGlb.tsx applies at runtime:
  R = Cycles AO x grime (multiplies the material colour, so the per-ship hull tint still applies)
  G = rust mask, B = paint-wear mask (mixed towards rust / bare steel at runtime).
container_detail_nrm.png is the shared corrugation + door-end normal map on TEXCOORD_1.
Radars (rotated at runtime) and navigation lights (night glow) are separate nodes.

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
import numpy as np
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
    "Raft": ("#efefea", 0.0, 0.6),
}
# Materials only used by the separate radar / nav-light nodes (no bake UVs, never share a material
# with the baked hull mesh so the runtime atlas patch can skip them).
EXTRA_MATERIALS = {
    "Radar": ("#dcdfe0", 0.1, 0.5),
    "RadarBase": ("#3b4249", 0.3, 0.6),
    "NavRed": ("#ff2a1f", 0.0, 0.4),
    "NavGreen": ("#1fd65a", 0.0, 0.4),
    "NavWhite": ("#fff4d6", 0.0, 0.4),
}
MATERIALS.update(EXTRA_MATERIALS)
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


def frames(b, x_face, y, h, z_half, step, along_x=None):
    """Window mullions: thin superstructure posts across a window band.
    Front/aft faces: x_face is the face, posts run across z. Sides: along_x = (x0, x1) at z = +-z_half."""
    if along_x is None:
        n = max(2, int(2 * z_half / step))
        for i in range(n + 1):
            b.box("Superstructure", (x_face, y, -z_half + 2 * z_half * i / n), (0.14, h + 0.12, 0.12))
    else:
        x0, x1 = along_x
        n = max(2, int((x1 - x0) / step))
        for s in (1, -1):
            for i in range(n + 1):
                b.box("Superstructure", (x0 + (x1 - x0) * i / n, y, s * z_half), (0.12, h + 0.12, 0.14))


def winch(b, x, y, z0, z1, r_drum, flange=True):
    """Mooring winch / windlass along z: base frame, drum, flanges, warping head at the outer end."""
    zc, span = (z0 + z1) / 2, abs(z1 - z0)
    b.box("Machinery", (x, y - r_drum - 0.25, zc), (2.0 * r_drum + 0.6, 0.5, span + 0.8))
    b.cyl("Machinery", (x, y, z0), (x, y, z1), r_drum, seg=14)
    if flange:
        for z in (z0, z1):
            b.cyl("Steel", (x, y, z - 0.06), (x, y, z + 0.06), r_drum + 0.45, seg=16)
    out = z1 + math.copysign(0.7, z1 - z0)
    b.cyl("Machinery", (x, y, z1), (x, y, out), r_drum * 0.55, r_drum * 0.75, seg=12)  # warping head
    b.box("Machinery", (x - r_drum - 0.4, y - 0.2, zc), (0.6, 1.0, 1.2))  # gearbox / motor


def build_house(b, levels, x_front=-60.0, length=16.0):
    """Accommodation block with window frames, bridge with wings, mast, funnel, lifeboats,
    life rafts, mooring gear. Returns the nodes built as separate objects (radars, nav lights)."""
    width = 0.8 * REF_B
    xc = x_front - length / 2
    y = D
    for j in range(levels):
        ln, wd = length - 0.35 * j, width - 0.5 * j
        x0 = xc + 0.175 * j
        b.box("Superstructure", (x0, y + 1.4, 0), (ln, 2.8, wd))
        b.box("Window", (x0, y + 1.75, 0), (ln + 0.08, 0.85, wd + 0.08))
        frames(b, x0 + ln / 2 + 0.06, y + 1.75, 0.85, wd / 2, 1.8)
        frames(b, None, y + 1.75, 0.85, wd / 2 + 0.06, 2.2, along_x=(x0 - ln / 2, x0 + ln / 2))
        y += 2.8
    bx = x_front - 5.0
    bw = width - 0.5 * levels
    b.box("Superstructure", (bx, y + 1.4, 0), (10.0, 2.8, bw))
    b.box("Window", (bx + 0.1, y + 1.65, 0), (10.12, 1.25, bw + 0.12))
    frames(b, bx + 5.17, y + 1.65, 1.25, bw / 2, 1.25)
    frames(b, None, y + 1.65, 1.25, bw / 2 + 0.07, 1.4, along_x=(bx - 4.9, bx + 5.0))
    b.box("Superstructure", (x_front - 2.0, y + 0.15, 0), (4.0, 0.3, REF_B + 0.4))  # bridge wings
    for s in (1, -1):
        b.beam("Steel", (x_front - 4, y + 1.1, s * (REF_B / 2 + 0.1)), (x_front, y + 1.1, s * (REF_B / 2 + 0.1)), 0.07)
        b.beam("Steel", (x_front, y + 0.3, s * (width / 2)), (x_front, y + 1.1, s * (width / 2)), 0.06)
        b.box("Superstructure", (x_front - 1.0, y + 1.0, s * (REF_B / 2 - 0.75)), (1.2, 1.6, 0.3))  # side-light screen (inboard)
    wing_y = y
    y += 2.8
    b.box("Superstructure", (bx, y + 0.15, 0), (10.6, 0.3, bw + 0.6))  # bridge roof
    mx = bx - 1.0
    b.cyl("Steel", (mx, y, 0), (mx, y + 7.5, 0), 0.22, 0.14, seg=8)
    b.beam("Steel", (mx, y + 4.6, -3.2), (mx, y + 4.6, 3.2), 0.18)
    b.blob("Superstructure", (mx - 1.0, y + 2.0, 1.8), (0.7, 0.7, 0.7), u=10, v=6)  # satcom dome
    b.box("Steel", (bx + 2.5, y + 0.9, 0), (1.2, 1.5, 1.2))  # S-band radar pedestal on the roof
    for z in (-2.2, 2.2):  # whip antennas
        b.cyl("Steel", (bx - 3.5, y + 0.3, z), (bx - 3.5, y + 4.3, z), 0.05, 0.03, seg=6)
    # funnel aft of the house
    fx, fbase, ftop = x_front - length - 5.5, top(x_front - length - 5.5), y + 2.5
    b.cyl("Funnel", (fx, fbase, 0), (fx, ftop, 0), 1.0, seg=20, scale=(4.2, 3.0))
    b.cyl("FunnelBand", (fx, ftop - 2.4, 0), (fx, ftop - 0.9, 0), 1.03, seg=20, scale=(4.2, 3.0))
    for dz in (-1.0, 1.0):
        b.cyl("Machinery", (fx - 1.2, ftop, dz), (fx - 1.2, ftop + 1.4, dz), 0.45, seg=8)
    b.cyl("Machinery", (fx + 1.5, ftop, 0), (fx + 1.5, ftop + 0.8, 0), 0.3, seg=8)  # aux exhaust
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
    # life-raft canisters in cradles beside the house, both sides
    for s in (1, -1):
        for i in range(3):
            x = xc - 4.5 + 3.0 * i
            z = s * (width / 2 + 1.4)
            b.box("Steel", (x, D + 0.25, z), (1.5, 0.5, 0.9))
            b.cyl("Raft", (x - 0.75, D + 0.95, z), (x + 0.75, D + 0.95, z), 0.42, seg=10)
            b.cyl("Raft", (x - 0.8, D + 0.95, z), (x - 0.72, D + 0.95, z), 0.46, seg=10)  # end band
    # mooring gear: forecastle windlasses, aft winches, bitts at the deck edge
    for s in (1, -1):
        winch(b, HL * 0.88, top(HL * 0.88) + 0.9, s * 1.5, s * 5.0, 0.6)
        b.cyl("Machinery", (HL * 0.88, top(HL * 0.88) + 0.9, s * 5.0), (HL * 0.88, top(HL * 0.88) + 0.9, s * 5.4), 0.95, seg=14)  # gypsy
        winch(b, -HL * 0.88, top(-HL * 0.88) + 0.8, s * 3.0, s * 6.5, 0.55)
        winch(b, -HL * 0.76, top(-HL * 0.76) + 0.8, s * 3.0, s * 6.0, 0.5)
        for x in (HL * 0.8, HL * 0.9, -HL * 0.86, -HL * 0.94, -HL * 0.3, HL * 0.2):
            z = s * (half_beam(x) - 1.3)
            for dx in (-0.5, 0.5):
                b.cyl("Machinery", (x + dx, top(x), z), (x + dx, top(x) + 0.9, z), 0.32, seg=8)
                b.cyl("Machinery", (x + dx, top(x) + 0.9, z), (x + dx, top(x) + 1.0, z), 0.42, seg=8)  # bitt cap
        for x in (HL * 0.84, -HL * 0.9):  # fairlead roller frames at the deck edge
            z = s * (half_beam(x) - 0.4)
            b.box("Machinery", (x, top(x) + 0.5, z), (1.6, 1.0, 0.5))
    # foremast + crossarm (the scene adds the steaming light glow at its top)
    fmx = HL * 0.86
    b.cyl("Steel", (fmx, top(fmx), 0), (fmx, 20.0, 0), 0.4, 0.22, seg=8)
    b.beam("Steel", (fmx, 17.2, -2.6), (fmx, 17.2, 2.6), 0.18)

    def radar(name, length, pivot):
        r = Builder()
        r.box("RadarBase", (0, -0.25, 0), (0.8, 0.5, 0.8))
        r.box("Radar", (0, 0.2, 0), (0.5, 0.4, length))
        r.box("RadarBase", (0, 0.0, 0), (0.4, 0.2, 0.4))
        return (name, r, pivot)

    def light(name, mat, pos):
        r = Builder()
        r.box(mat, (0, 0, 0), (0.45, 0.55, 0.45))
        return (name, r, pos)

    return [
        radar("Radar_S", 5.4, (bx + 2.5, y + 1.95, 0)),
        radar("Radar_X", 3.6, (mx, y + 7.75, 0)),
        light("NavLight_port", "NavRed", (x_front - 1.0, wing_y + 1.3, -(REF_B / 2 - 0.25))),
        light("NavLight_stbd", "NavGreen", (x_front - 1.0, wing_y + 1.3, REF_B / 2 - 0.25)),
        light("NavLight_mast", "NavWhite", (mx, y + 8.4, 0)),
        light("NavLight_stern", "NavWhite", (X_TRANSOM + 0.4, top(X_TRANSOM) + 1.6, 0)),
    ]


def anchors(b):
    """Stockless anchors housed in hawse pockets on both bows, hawse pipes to the windlass gypsies."""
    x = 0.905 * HL
    slope = (half_beam(x + 0.5) - half_beam(x - 0.5))  # dz/dx of the hull plan
    yaw = math.atan(slope)
    for s in (1, -1):
        z = s * half_beam(x)
        rot = Matrix.Rotation(-s * yaw, 4, "Y")
        out = lambda d: s * (half_beam(x) + d)  # noqa: E731
        b.box("Bulwark", (x, D - 0.3, out(0.05)), (3.0, 3.4, 0.1), rot)  # pocket rim
        b.box("Window", (x, D + 0.6, out(0.11)), (1.0, 0.9, 0.04), rot)  # hawse opening (dark)
        b.beam("Machinery", (x, D + 0.9, out(0.22)), (x, D - 1.6, out(0.32)), 0.32, 0.26)  # shank
        b.box("Machinery", (x, D - 1.75, out(0.36)), (1.3, 0.45, 0.5), rot)  # crown
        for dx in (-0.55, 0.55):
            b.beam("Machinery", (x + dx * 0.4, D - 1.75, out(0.38)), (x + dx * 1.3, D - 0.75, out(0.42)), 0.42, 0.18)  # flukes
        b.cyl("Machinery", (x, top(x), z - s * 0.8), (HL * 0.88, top(HL * 0.88) + 0.9, s * 5.2), 0.35, seg=8)  # hawse pipe


def gangway(b):
    """Accommodation ladder stowed along the quay side (-z) under the deck edge, with brackets."""
    z = -(HB + 0.35)
    x0, x1 = -46.0, -28.0
    for y in (D - 0.55, D - 1.45):
        b.beam("Steel", (x0, y, z), (x1, y, z), 0.12, 0.45)
    n = int((x1 - x0) / 0.6)
    for i in range(n + 1):
        x = x0 + (x1 - x0) * i / n
        b.box("Steel", (x, D - 1.0, z), (0.08, 0.9, 0.4))
    b.box("Steel", (x1 + 1.0, D - 0.9, z), (2.0, 0.15, 1.2))  # upper platform
    for x in (x0 + 2.0, (x0 + x1) / 2, x1 - 2.0):
        b.box("Steel", (x, D - 0.25, -(HB + 0.2)), (0.25, 0.5, 0.5))  # hanging brackets
    b.cyl("Steel", (x1 + 2.0, D, -(HB - 0.6)), (x1 + 2.0, D + 4.0, -(HB - 0.6)), 0.18, seg=8)  # davit post
    b.beam("Steel", (x1 + 2.0, D + 4.0, -(HB - 0.6)), (x1 - 2.0, D + 3.0, -(HB + 0.3)), 0.14)


def vents(b, kind):
    """Gooseneck air pipes along the deck edges and mushroom vents on the forecastle."""
    for x in range(-56, 72, 16):
        for s in (1, -1):
            z = s * (half_beam(x) - 0.9)
            y0 = top(x)
            b.cyl("Pipe", (x, y0, z), (x, y0 + 0.9, z), 0.16, seg=8)
            b.cyl("Pipe", (x, y0 + 0.9, z), (x + 0.45, y0 + 0.75, z), 0.15, seg=8)
    for x, z in ((HL * 0.8, 3.0), (HL * 0.8, -3.0), (HL * 0.83, 0.0), (-HL * 0.8, 4.0), (-HL * 0.8, -4.0)):
        y0 = top(x)
        b.cyl("Pipe", (x, y0, z), (x, y0 + 1.1, z), 0.3, seg=10)
        b.cyl("Pipe", (x, y0 + 1.1, z), (x, y0 + 1.35, z), 0.55, 0.3, seg=10)


def hatch(b, xc, length, wd, coaming=1.6):
    b.box("HatchCover", (xc, D + coaming / 2, 0), (length, coaming, wd))
    b.box("HatchCover", (xc, D + coaming + 0.25, 0), (length + 0.3, 0.5, wd + 0.3))
    for k in (-0.33, 0.0, 0.33):
        b.box("Steel", (xc + k * length, D + coaming + 0.6, 0), (0.35, 0.25, wd + 0.3))
    # cover cleats every ~2.2 m round the coaming top, and coaming stays down to the deck
    y = D + coaming + 0.05
    nx, nz = int(length / 2.2), int(wd / 2.2)
    for i in range(nx + 1):
        x = xc - length / 2 + length * i / nx
        for s in (1, -1):
            b.box("Steel", (x, y, s * (wd / 2 + 0.18)), (0.25, 0.4, 0.22))
            b.box("HatchCover", (x, D + coaming / 2, s * (wd / 2 + 0.35)), (0.18, coaming, 0.7))
    for i in range(nz + 1):
        z = -wd / 2 + wd * i / nz
        for s in (1, -1):
            b.box("Steel", (xc + s * (length / 2 + 0.18), y, z), (0.22, 0.4, 0.25))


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
            b.cyl("Machinery", (x, D + 1.5, s * 13.6), (x, D + 1.5, s * 14.0), 0.6, seg=10)  # blank flange
            b.cyl("Pipe", (x, D + 1.5, s * 12.6), (x, D + 1.5, s * 13.6), 0.3, 0.38, seg=10)  # reducer
            for zv in (9.0, 11.6):  # gate valves: body, bonnet, stem, handwheel
                b.box("Machinery", (x, D + 1.5, s * zv), (0.95, 0.95, 0.7))
                b.cyl("Machinery", (x, D + 1.95, s * zv), (x, D + 2.5, s * zv), 0.22, seg=8)
                b.cyl("Steel", (x, D + 2.5, s * zv), (x, D + 2.9, s * zv), 0.05, seg=6)
                b.cyl("Crane", (x, D + 2.9, s * zv), (x, D + 2.97, s * zv), 0.45, seg=14)
            for zf in (8.2, 10.3, 12.4):  # pipe flanges
                b.cyl("Pipe", (x, D + 1.5, s * zf), (x, D + 1.5, s * (zf + 0.12)), 0.5, seg=10)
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


DETAIL_TILE = 12.19  # TEXCOORD_1 u = 1 spans a 40 ft side (44 corrugations in the normal map)
BAKE = 1024  # atlas size; ~4-5 texels per metre of surface at the 200 m reference size
RUST, WEAR = (0.33, 0.14, 0.05), (0.36, 0.35, 0.33)  # preview only; ShipGlb.tsx uses the same values


def container_detail_uvs(b):
    """TEXCOORD_1 for container faces: corrugation band v in [0.02, 0.48], door band v in [0.52, 0.98].
    Stays inside [0, 1] so mesh quantization never needs a texture transform."""
    bm = b.bm
    bm.normal_update()
    det = bm.loops.layers.uv["detail"]
    cont = {b.idx[f"Container{i}"] for i in range(8)}
    for f in bm.faces:
        if f.material_index not in cont:
            continue
        n = f.normal
        cs = [lp.vert.co for lp in f.loops]
        x0, y0, z0 = (min(c[i] for c in cs) for i in range(3))
        x1, y1, z1 = (max(c[i] for c in cs) for i in range(3))
        for lp in f.loops:
            c = lp.vert.co
            hy = (c.y - y0) / max(y1 - y0, 1e-6)
            if abs(n.z) > 0.9:  # long side
                uv = ((c.x - x0) / DETAIL_TILE, 0.02 + 0.46 * hy)
            elif n.x < -0.9:  # aft end: doors
                uv = ((c.z - z0) / max(z1 - z0, 1e-6), 0.52 + 0.46 * hy)
            elif n.x > 0.9:  # front end wall
                uv = ((c.z - z0) / DETAIL_TILE, 0.02 + 0.46 * hy)
            else:  # roof / floor: ribs across the width
                uv = ((c.x - x0) / DETAIL_TILE, 0.02 + 0.46 * (c.z - z0) / max(z1 - z0, 1e-6))
            lp[det].uv = uv


def to_object(name, b, location=None):
    # three.js (x, y, z) -> Blender (x, -z, y); the exporter's +Y-up conversion undoes it
    bmesh.ops.rotate(b.bm, verts=b.bm.verts, cent=(0, 0, 0), matrix=Matrix.Rotation(math.radians(90), 3, "X"))
    me = bpy.data.meshes.new(name)
    b.bm.to_mesh(me)
    b.bm.free()
    for n in b.names:
        me.materials.append(material(n))
    me.set_sharp_from_angle(angle=math.radians(35))
    obj = bpy.data.objects.new(name, me)
    if location:
        x, y, z = location
        obj.location = (x, -z, y)
    bpy.context.scene.collection.objects.link(obj)
    return obj


def build_ship(kind):
    rng = random.Random(f"ae-sentinel-{kind}")
    b = Builder()
    build_hull(b)
    build_edges(b, -0.96 * HL, 0.8 * HL)
    extras = build_house(b, levels=6 if kind == "container" else 4)
    anchors(b)
    gangway(b)
    vents(b, kind)
    {"container": lambda: container_cargo(b, rng), "bulk": lambda: bulk_cargo(b),
     "tanker": lambda: tanker_cargo(b), "generic": lambda: generic_cargo(b)}[kind]()
    b.bm.loops.layers.uv.new("bake")  # TEXCOORD_0, filled by smart_project
    b.bm.loops.layers.uv.new("detail")  # TEXCOORD_1
    container_detail_uvs(b)
    ship = to_object(f"ship_{kind}", b)
    return ship, [to_object(name, eb, pos) for name, eb, pos in extras]


def select_only(*objs):
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]


def unwrap(obj):
    select_only(obj)
    obj.data.uv_layers.active_index = 0
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(angle_limit=math.radians(66), island_margin=0.004, area_weight=0.0,
                             correct_aspect=True, scale_to_bounds=False)
    # The hull is what the camera sees most: give it ~3x the texel density, the (normal-mapped)
    # containers less, then repack. Islands never mix these groups (split by angle / separate boxes).
    bm = bmesh.from_edit_mesh(obj.data)
    uvl = bm.loops.layers.uv["bake"]
    names = [m.name for m in obj.data.materials]
    for f in bm.faces:
        n = names[f.material_index]
        k = 3.0 if n in ("Hull", "Bulwark", "BootTop") else 0.45 if n.startswith("Container") else 1.0
        if k != 1.0:
            for lp in f.loops:
                lp[uvl].uv *= k
    bmesh.update_edit_mesh(obj.data)
    bpy.ops.uv.select_all(action="SELECT")
    bpy.ops.uv.pack_islands(rotate=True, margin=0.003)
    bpy.ops.object.mode_set(mode="OBJECT")


def cycles_setup():
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    try:
        prefs = bpy.context.preferences.addons["cycles"].preferences
        prefs.compute_device_type = "METAL"
        prefs.get_devices()
        if any(d.type == "METAL" for d in prefs.devices):
            for d in prefs.devices:
                d.use = d.type == "METAL"
            scene.cycles.device = "GPU"
    except Exception as exc:  # noqa: BLE001 - any failure just means CPU baking
        print("[ships] Metal unavailable, baking on CPU:", exc)
    if scene.world is None:
        scene.world = bpy.data.worlds.new("World")
    scene.world.light_settings.distance = 6.0  # AO ray length (m)


def bake(obj, bake_type, samples, emit=None):
    """Bake one pass of `obj` into a float BAKE x BAKE image; returns (BAKE, BAKE, 4) pixels, row 0 = v 0."""
    img = bpy.data.images.new(f"bake_{bake_type}", BAKE, BAKE, float_buffer=True, alpha=False)
    img.colorspace_settings.name = "Non-Color"
    originals = list(obj.data.materials)
    temps = []
    for i, m in enumerate(originals):
        t = m.copy()
        nt = t.node_tree
        if emit:
            nt.nodes.clear()
            out = nt.nodes.new("ShaderNodeOutputMaterial")
            em = nt.nodes.new("ShaderNodeEmission")
            nt.links.new(em.outputs[0], out.inputs[0])
            emit(nt, em, i)
        tex = nt.nodes.new("ShaderNodeTexImage")
        tex.image = img
        nt.nodes.active = tex
        obj.data.materials[i] = t
        temps.append(t)
    bpy.context.scene.cycles.samples = samples
    select_only(obj)
    bpy.ops.object.bake(type=bake_type, margin=6, margin_type="EXTEND", use_clear=True, target="IMAGE_TEXTURES")
    for i, m in enumerate(originals):
        obj.data.materials[i] = m
    for t in temps:
        bpy.data.materials.remove(t)
    px = np.empty(BAKE * BAKE * 4, np.float32)
    img.pixels.foreach_get(px)
    bpy.data.images.remove(img)
    return px.reshape(BAKE, BAKE, 4)


def emit_position(nt, em, i):
    tc = nt.nodes.new("ShaderNodeTexCoord")
    vm = nt.nodes.new("ShaderNodeVectorMath")
    vm.operation = "MULTIPLY_ADD"
    vm.inputs[1].default_value = (1 / 256, 1 / 256, 1 / 256)
    vm.inputs[2].default_value = (0.5, 0.5, 0.5)
    nt.links.new(tc.outputs["Object"], vm.inputs[0])
    nt.links.new(vm.outputs[0], em.inputs["Color"])


def emit_material_id(nt, em, i):
    em.inputs["Color"].default_value = ((i + 0.5) / 64, 0, 0, 1)


def hash2(ix, iy, seed):
    h = (np.asarray(ix).astype(np.int64) * 374761393 + np.asarray(iy).astype(np.int64) * 668265263 + seed * 2654435761) & 0xFFFFFFFF
    h = ((h ^ (h >> 13)) * 1274126177) & 0xFFFFFFFF
    return ((h ^ (h >> 16)) & 0xFFFF) / 65535.0


def vnoise(x, y, seed):
    ix, iy = np.floor(x), np.floor(y)
    fx, fy = x - ix, y - iy
    u, v = fx * fx * (3 - 2 * fx), fy * fy * (3 - 2 * fy)
    ix, iy = ix.astype(np.int64), iy.astype(np.int64)
    a, b_, c, d = hash2(ix, iy, seed), hash2(ix + 1, iy, seed), hash2(ix, iy + 1, seed), hash2(ix + 1, iy + 1, seed)
    return a + (b_ - a) * u + (c - a) * v + (a - b_ - c + d) * u * v


def fbm(x, y, seed, octaves=3):
    total, amp, norm = 0.0, 0.5, 0.0
    for o in range(octaves):
        total = total + amp * vnoise(x * 2 ** o, y * 2 ** o, seed + o)
        norm += amp
        amp *= 0.5
    return total / norm


def sstep(a, b_, x):
    t = np.clip((x - a) / (b_ - a), 0, 1)
    return t * t * (3 - 2 * t)


def top_np(x):
    return D + 2.6 * sstep(0.74 * HL, 0.79 * HL, x) + 0.9 * sstep(-0.82 * HL, -0.86 * HL, x)


def weathering(names, pos, mid, ao):
    """Per-texel atlas from the baked position / material-id / AO passes (three.js coordinates)."""
    x, zt, y = pos[..., 0], -pos[..., 1], pos[..., 2]
    idx = {n: i for i, n in enumerate(names)}

    def m(*ns):
        return np.isin(mid, [idx[n] for n in ns])

    g = np.ones_like(x)
    rust = np.zeros_like(x)
    wear = np.zeros_like(x)
    hull, side = m("Hull", "Bulwark", "BootTop"), m("Hull", "Bulwark")
    # plate panels (~12 m x 2.4 m): tone variation and faint seams
    row = np.floor(y / 2.4)
    fx = x / 12.0 + 0.5 * (row % 2)
    tone = 0.95 + 0.1 * hash2(np.floor(fx), row.astype(np.int64), 7)
    seam = np.minimum(np.abs(y / 2.4 - np.round(y / 2.4)) * 2.4, np.abs(fx - np.round(fx)) * 12.0) < 0.08
    g = np.where(hull, g * tone * np.where(seam, 0.9, 1.0), g)
    # waterline grime
    wl = (1 - sstep(0.6, 3.2, y)) * (0.6 + 0.4 * fbm(x * 0.15, y * 0.8, 3))
    g = np.where(hull, g * (1 - 0.24 * wl), g)
    # rust streaks below the deck-edge scuppers (every 9 m) and the hawse pipes
    t_edge = top_np(x)
    k = np.round(x / 9.0)
    depth = np.clip(t_edge - y, 0, None)
    streak = np.exp(-((np.abs(x - 9.0 * k) / (0.12 + 0.03 * depth)) ** 2)) * np.exp(-depth / 4.0)
    streak *= (0.5 + 0.5 * fbm(x * 4, y * 0.15, 5)) * (hash2(k, 0, 11) > 0.55) * (0.45 + 0.4 * hash2(k, 1, 12))
    dh = np.abs(x - 0.905 * HL)
    depth_h = np.clip(D - 1.4 - y, 0, None)
    hawse = np.exp(-((dh / (0.3 + 0.06 * depth_h)) ** 2)) * np.exp(-depth_h / 7.0) * (y < D + 0.5)
    hawse *= 0.6 + 0.4 * fbm(x * 3, y * 0.2, 9)
    rust = np.where(side & (y > BOOT_TOP), np.clip(np.maximum(0.7 * streak, 0.65 * hawse), 0, 1), rust)
    wear = np.where(side & (y > t_edge - 0.25), 0.25 * sstep(0.6, 0.85, fbm(x * 0.8, y * 3, 13)), wear)
    deck = m("Deck")
    g = np.where(deck, g * (0.84 + 0.16 * fbm(x * 0.08, zt * 0.08, 17)), g)
    rust = np.where(deck, 0.4 * sstep(0.68, 0.85, fbm(x * 0.5, zt * 0.5, 19)), rust)
    lut_x = np.linspace(-HL, HL, 2001)
    edge = np.abs(zt) > np.interp(x, lut_x, [half_beam(v) for v in lut_x]) - 0.9
    wear = np.where(deck & edge, 0.5 * sstep(0.5, 0.8, fbm(x * 1.2, zt * 1.2, 23)), wear)
    sup = m("Superstructure")
    g = np.where(sup, g * (1 - 0.1 * sstep(0.45, 0.9, fbm((x + zt) * 1.5, y * 0.12, 29))), g)
    fun = m("Funnel", "FunnelBand")
    if fun.any():
        ftop = y[fun].max()
        g = np.where(fun, g * (1 - 0.55 * sstep(ftop - 4, ftop, y)), g)
    metal = m("Steel", "Machinery", "Crane", "HatchCover", "Pipe")
    g = np.where(metal, g * (0.88 + 0.12 * fbm((x + zt) * 0.4, y * 0.4, 31)), g)
    rust = np.where(metal, 0.35 * sstep(0.66, 0.86, fbm(x * 0.9 + zt * 0.7, y * 0.9, 37)), rust)
    cont = m(*[f"Container{i}" for i in range(8)])
    g = np.where(cont, g * (0.86 + 0.14 * fbm(x * 0.35 + zt * 0.2, y * 0.5, 41)), g)
    rust = np.where(cont, 0.2 * sstep(0.72, 0.9, fbm(x * 0.8 + zt * 0.5, y * 0.8, 43)), rust)
    occl = 1 - 0.85 * (1 - np.clip(ao, 0, 1))
    return np.stack([np.clip(occl * g, 0, 1), np.clip(rust, 0, 1), np.clip(wear, 0, 1)], -1)


def save_png(rgb, path):
    h, w = rgb.shape[:2]
    img = bpy.data.images.new("save_png", w, h, alpha=False)
    img.colorspace_settings.name = "Non-Color"
    rgba = np.concatenate([rgb, np.ones((h, w, 1))], -1).astype(np.float32)
    img.pixels.foreach_set(rgba.ravel())
    img.filepath_raw = path
    img.file_format = "PNG"
    img.save()
    bpy.data.images.remove(img)


def detail_normal_map(path):
    """Shared container normal map (1024 x 256): corrugated walls (v < 0.5), door end (v >= 0.5)."""
    w, h = 1024, 256
    u, v = np.meshgrid((np.arange(w) + 0.5) / w, (np.arange(h) + 0.5) / h)
    wall = v < 0.5
    vb = np.where(wall, v / 0.5, (v - 0.5) / 0.5)
    rail = (vb < 0.06) | (vb > 0.94)
    corr = np.clip(1.8 * np.sin(2 * np.pi * u * 44), -1, 1) * 0.5 + 0.5  # 44 ribs per 40 ft side
    door = np.clip(1.6 * np.sin(2 * np.pi * u * 10), -1, 1) * 0.25 + 0.5
    for bu in (0.14, 0.36, 0.64, 0.86):  # locking bars
        door = np.maximum(door, 1.3 * np.clip(1 - np.abs(u - bu) / 0.008, 0, 1))
    door = np.where(np.abs(u - 0.5) < 0.004, 0.0, door)  # gap between the leaves
    height = np.where(rail, 0.85, np.where(wall, corr, door))
    gy, gx = np.gradient(height)
    n = np.stack([-2.5 * gx, -2.5 * gy, np.ones_like(height)], -1)
    n /= np.linalg.norm(n, axis=-1, keepdims=True)
    save_png(n * 0.5 + 0.5, path)


def bake_atlas(ship, kind, out_dir):
    water = bpy.data.objects.new("water", bpy.data.meshes.new("water"))
    bm = bmesh.new()
    bmesh.ops.create_grid(bm, x_segments=1, y_segments=1, size=400)
    bm.to_mesh(water.data)
    bm.free()
    bpy.context.scene.collection.objects.link(water)  # occludes the hull at the waterline
    ao = bake(ship, "AO", 96)[..., 0]
    pos = (bake(ship, "EMIT", 1, emit_position)[..., :3] - 0.5) * 256
    mid = np.round(bake(ship, "EMIT", 1, emit_material_id)[..., 0] * 64 - 0.5).astype(np.int64)
    bpy.data.objects.remove(water, do_unlink=True)
    names = [m.name for m in ship.data.materials]
    save_png(weathering(names, pos, mid, ao), f"{out_dir}/{kind}_bake.png")


def preview_materials(ship, kind, out_dir):
    """Show the atlas the way ShipGlb.tsx combines it (EEVEE previews only; runs after export)."""
    bake_img = bpy.data.images.load(f"{out_dir}/{kind}_bake.png")
    bake_img.colorspace_settings.name = "Non-Color"
    det_img = bpy.data.images.load(f"{out_dir}/container_detail_nrm.png")
    det_img.colorspace_settings.name = "Non-Color"
    for mat in ship.data.materials:
        nt = mat.node_tree
        bsdf = nt.nodes["Principled BSDF"]
        base = tuple(bsdf.inputs["Base Color"].default_value)
        uv = nt.nodes.new("ShaderNodeUVMap")
        uv.uv_map = "bake"
        tex = nt.nodes.new("ShaderNodeTexImage")
        tex.image = bake_img
        nt.links.new(uv.outputs[0], tex.inputs[0])
        sep = nt.nodes.new("ShaderNodeSeparateColor")
        nt.links.new(tex.outputs["Color"], sep.inputs[0])
        col = nt.nodes.new("ShaderNodeRGB")
        col.outputs[0].default_value = base

        def mix(blend, fac, a, b_):
            n = nt.nodes.new("ShaderNodeMix")
            n.data_type, n.blend_type = "RGBA", blend
            if isinstance(fac, float):
                n.inputs[0].default_value = fac
            else:
                nt.links.new(fac, n.inputs[0])
            for k, src in ((6, a), (7, b_)):
                if isinstance(src, tuple):
                    n.inputs[k].default_value = (*src, 1) if len(src) == 3 else src
                else:
                    nt.links.new(src, n.inputs[k])
            return n.outputs[2]

        grey = nt.nodes.new("ShaderNodeCombineColor")
        for k in range(3):
            nt.links.new(sep.outputs[0], grey.inputs[k])
        c = mix("MULTIPLY", 1.0, col.outputs[0], grey.outputs[0])
        c = mix("MIX", sep.outputs[1], c, mix("MULTIPLY", 1.0, RUST, grey.outputs[0]))
        c = mix("MIX", sep.outputs[2], c, mix("MULTIPLY", 1.0, WEAR, grey.outputs[0]))
        nt.links.new(c, bsdf.inputs["Base Color"])
        if mat.name.startswith("Container"):
            uv1 = nt.nodes.new("ShaderNodeUVMap")
            uv1.uv_map = "detail"
            dt = nt.nodes.new("ShaderNodeTexImage")
            dt.image = det_img
            nt.links.new(uv1.outputs[0], dt.inputs[0])
            nm = nt.nodes.new("ShaderNodeNormalMap")
            nm.uv_map = "detail"
            nt.links.new(dt.outputs["Color"], nm.inputs["Color"])
            nt.links.new(nm.outputs[0], bsdf.inputs["Normal"])


def render_previews(objs, kind, out_dir):
    scene = bpy.context.scene
    for eng in ("BLENDER_EEVEE", "BLENDER_EEVEE_NEXT"):
        try:
            scene.render.engine = eng
            break
        except TypeError:
            continue
    scene.view_settings.view_transform = "Standard"
    scene.render.resolution_x, scene.render.resolution_y = 1280, 560
    scene.world.use_nodes = True
    bg = scene.world.node_tree.nodes["Background"]
    bg.inputs[0].default_value = (0.55, 0.65, 0.8, 1)
    bg.inputs[1].default_value = 0.9
    sun = bpy.data.objects.get("sun") or bpy.data.objects.new("sun", bpy.data.lights.new("sun", "SUN"))
    if sun.name not in scene.collection.objects:
        scene.collection.objects.link(sun)
    sun.data.energy = 3.5
    sun.rotation_euler = (math.radians(50), math.radians(10), math.radians(140))
    target = bpy.data.objects.get("target") or bpy.data.objects.new("target", None)
    if target.name not in scene.collection.objects:
        scene.collection.objects.link(target)
    cam = bpy.data.objects.get("cam")
    if cam is None:
        cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
        scene.collection.objects.link(cam)
        cam.constraints.new("TRACK_TO").target = target
    scene.camera = cam
    # Blender coords: quay side (three -z) is +y. Wide shots plus one close-up of the bow.
    for tag, loc, aim, lens in (("quay", (-150, 230, 62), (0, 0, 9), 50), ("bow", (175, -150, 38), (0, 0, 9), 50),
                                ("bow-close", (128, 42, 16), (86, 12, 8), 50)):
        target.location = aim
        cam.location = loc
        cam.data.lens = lens
        scene.render.filepath = f"{out_dir}/ship-{kind}-{tag}.png"
        bpy.ops.render.render(write_still=True)


def main():
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    out_dir = argv[0]
    preview_dir = argv[1] if len(argv) > 1 else None
    kinds = argv[2].split(",") if len(argv) > 2 else ["container", "bulk", "tanker", "generic"]
    for o in list(bpy.data.objects):
        bpy.data.objects.remove(o, do_unlink=True)
    cycles_setup()
    detail_normal_map(f"{out_dir}/container_detail_nrm.png")
    for kind in kinds:
        for mat in list(bpy.data.materials):  # previews rewire node trees; start each kind clean
            bpy.data.materials.remove(mat)
        MATERIALS["Deck"] = (DECK_COLOR[kind], 0.1, 0.85)
        ship, extras = build_ship(kind)
        tris = sum(len(p.vertices) - 2 for o in (ship, *extras) for p in o.data.polygons)
        print(f"[ships] {kind}: {tris} triangles")
        unwrap(ship)
        bpy.context.scene.render.engine = "CYCLES"
        bake_atlas(ship, kind, out_dir)
        select_only(ship, *extras)
        bpy.ops.export_scene.gltf(
            filepath=f"{out_dir}/{kind}.glb", export_format="GLB", use_selection=True,
            export_apply=True, export_yup=True, export_cameras=False, export_lights=False,
            export_texcoords=True, export_extras=False,
        )
        if preview_dir:
            preview_materials(ship, kind, out_dir)
            render_previews([ship, *extras], kind, preview_dir)
        for o in (ship, *extras):
            bpy.data.objects.remove(o, do_unlink=True)


main()
