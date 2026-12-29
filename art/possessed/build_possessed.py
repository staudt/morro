"""Builds the 'Possessed' enemy: low-poly mesh, painted atlas, skeleton and actions.

Run inside Blender 5.x (Text Editor > Run, or --python). It rebuilds the scene
"Possessed" and leaves every other scene alone. Units are metres, the character
faces -Y in Blender (= +Z in glTF / three.js) with its origin between the feet.
"""
import bpy, importlib, math, os, sys
import numpy as np
from bpy_extras import anim_utils
from mathutils import Matrix, Vector

HERE = globals().get("OUT_DIR") or os.path.dirname(os.path.abspath(__file__))
TEX = 256
SCENE = "Possessed"

# ------------------------------------------------------------------ clean up
old = bpy.data.scenes.get(SCENE)
if old:
    for o in list(old.collection.all_objects):
        bpy.data.objects.remove(o, do_unlink=True)
    for c in list(old.collection.children_recursive):
        bpy.data.collections.remove(c)
    if len(bpy.data.scenes) == 1:
        bpy.data.scenes.new("Scene")
    bpy.data.scenes.remove(old)
for coll in (bpy.data.meshes, bpy.data.armatures, bpy.data.materials, bpy.data.images,
             bpy.data.actions, bpy.data.lights, bpy.data.cameras, bpy.data.worlds):
    for d in list(coll):
        if d.name.startswith("Possessed"):
            coll.remove(d)

# ------------------------------------------------------------------ geometry
V, W = [], []            # vertex positions, bone weights
F = []                   # (vert ids, [(u, v) texel coords inside island], island id)
ISL = []                 # dict(part, w, h, x, y)


def add_ring(pts, weights):
    i0 = len(V)
    for k, p in enumerate(pts):
        V.append(Vector(p))
        W.append(dict(weights[k] if isinstance(weights, list) else weights))
    return list(range(i0, len(V)))


def island(part, w, h):
    ISL.append(dict(part=part, w=max(2, math.ceil(w)), h=max(2, math.ceil(h))))
    return len(ISL) - 1


def add_face(ids, uvs, isl, outward_from):
    a, b, c = (V[i] for i in ids[:3])
    n = (b - a).cross(c - a)
    if len(ids) == 4:
        n += (c - a).cross(V[ids[3]] - a)
    mid = sum((V[i] for i in ids), Vector()) / len(ids)
    if n.dot(mid - outward_from) < 0:
        ids, uvs = ids[::-1], uvs[::-1]
    F.append((ids, uvs, isl))


def cap(ids, part, density, inside):
    pts = [V[i] for i in ids]
    c = sum(pts, Vector()) / len(pts)
    n = Vector()
    for i in range(len(pts)):
        n += (pts[i] - c).cross(pts[(i + 1) % len(pts)] - c)
    n.normalize()
    ref = Vector((1, 0, 0)) if abs(n.x) < .8 else Vector((0, 1, 0))
    e1 = (ref - n * ref.dot(n)).normalized()
    e2 = n.cross(e1)
    uv = [((p - c).dot(e1) * density, (p - c).dot(e2) * density) for p in pts]
    mu, mv = min(u for u, _ in uv), min(v for _, v in uv)
    uv = [(u - mu, v - mv) for u, v in uv]
    isl = island(part, max(u for u, _ in uv), max(v for _, v in uv))
    # fan from one corner: no extra vertex, Quake-cheap
    for i in range(1, len(ids) - 1):
        add_face([ids[0], ids[i], ids[i + 1]], [uv[0], uv[i], uv[i + 1]], isl, inside)


def loft(part, rings, weights, density=105, caps=(False, False)):
    """Skin a list of equally sized point rings. The UV seam sits at point 0."""
    n = len(rings[0])
    ids = [add_ring(r, w) for r, w in zip(rings, weights)]
    ctr = [sum((Vector(p) for p in r), Vector()) / n for r in rings]
    us, vs = [0.0], [0.0]
    for k in range(n):
        us.append(us[-1] + density * sum((Vector(r[(k + 1) % n]) - Vector(r[k])).length
                                         for r in rings) / len(rings))
    for j in range(len(rings) - 1):
        vs.append(vs[-1] + density * sum((Vector(rings[j + 1][k]) - Vector(rings[j][k])).length
                                         for k in range(n)) / n)
    isl = island(part, us[-1], vs[-1])
    su, sv = ISL[isl]["w"] / us[-1], ISL[isl]["h"] / vs[-1]
    for j in range(len(rings) - 1):
        for k in range(n):
            k2 = (k + 1) % n
            add_face([ids[j][k], ids[j][k2], ids[j + 1][k2], ids[j + 1][k]],
                     [(us[k] * su, vs[j] * sv), (us[k + 1] * su, vs[j] * sv),
                      (us[k + 1] * su, vs[j + 1] * sv), (us[k] * su, vs[j + 1] * sv)],
                     isl, (ctr[j] + ctr[j + 1]) / 2)
    mid = sum(ctr, Vector()) / len(ctr)
    if caps[0]:
        cap(ids[0], part, density, mid)
    if caps[1]:
        cap(ids[-1], part, density, mid)
    return ids


def tube(part, centers, radii, weights, segs=6, ref=(0, -1, 0), power=1.0, **kw):
    """Loft along a path; radii are (towards ref, sideways)."""
    cs = [Vector(c) for c in centers]
    rings = []
    for i, c in enumerate(cs):
        t = (cs[min(i + 1, len(cs) - 1)] - cs[max(i - 1, 0)]).normalized()
        f = Vector(ref)
        f = (f - t * f.dot(t)).normalized()
        s = t.cross(f)
        ra, rb = radii[i]
        ring = []
        for k in range(segs):
            a = math.pi + 2 * math.pi * (k + (.5 if segs == 4 else 0)) / segs
            ca, sa = math.cos(a), math.sin(a)
            ca, sa = (math.copysign(abs(v) ** power, v) for v in (ca, sa))
            ring.append(c + f * ra * ca + s * rb * sa)
        rings.append(ring)
    return loft(part, rings, weights, **kw)


def body_ring(z, w, front, back, segs=10, power=.8):
    out = []
    for k in range(segs):
        a = math.pi + 2 * math.pi * k / segs
        ca, sa = math.cos(a), math.sin(a)
        ca, sa = (math.copysign(abs(v) ** power, v) for v in (ca, sa))
        out.append(Vector((w * sa, (front if ca > 0 else back) * abs(ca), z)))
    return out


J = {  # joint positions (left side = +X)
    "hips": (0, .005, .93), "spine": (0, .01, 1.03), "chest": (0, .012, 1.19),
    "neck": (0, .015, 1.45), "head": (0, -.005, 1.535), "headtop": (0, -.005, 1.75),
    "clav": (.03, .01, 1.415), "shoulder": (.185, .008, 1.395), "elbow": (.352, .016, 1.175),
    "wrist": (.497, -.022, .972), "knuckle": (.550, -.034, .895), "fingertip": (.595, -.045, .80),
    "hip": (.092, .004, .90), "knee": (.108, -.012, .495), "ankle": (.118, .022, .085),
    "toe": (.140, -.125, .03),
}
J = {k: Vector(v) for k, v in J.items()}

# --- shirt (torso), top to bottom so the ragged hem is the last ring
tor = [(1.478, .062, -.066, .072), (1.448, .118, -.088, .098), (1.40, .188, -.115, .118),
       (1.31, .203, -.142, .128), (1.20, .182, -.130, .112), (1.09, .165, -.116, .102),
       (.985, .180, -.128, .120), (.885, .196, -.140, .136)]
loft("shirt", [body_ring(*r) for r in tor],
     [{"chest": .7, "neck": .3}, {"chest": 1}, {"chest": 1}, {"chest": 1},
      {"chest": .6, "spine": .4}, {"spine": .85, "hips": .15}, {"hips": .7, "spine": .3}, {"hips": 1}])

# --- shorts: pelvis
loft("pelvis", [body_ring(*r, segs=8) for r in
     [(1.03, .148, -.102, .094), (.93, .172, -.118, .116), (.85, .165, -.108, .118), (.795, .085, -.06, .07)]],
     [{"hips": 1}] * 4, caps=(False, True))

# --- neck
tube("neck", [(0, .018, 1.43), (0, .012, 1.485), (0, .002, 1.555)],
     [(.056, .062), (.050, .053), (.052, .052)],
     [{"chest": .8, "neck": .2}, {"neck": 1}, {"head": 1}], segs=8, density=120)

# --- head: 10 hand-placed angles so the front has a nose ridge and eye sockets
ANG = [180, -140, -100, -60, -28, 0, 28, 60, 100, 140]


def head_ring(z, w, front, back, nose=0, socket=0, mid=-.005):
    pts = []
    for d in ANG:
        a = math.radians(d)
        r = (mid - front) if abs(d) < 90 else (back - mid)
        y = mid - r * (abs(math.cos(a)) ** .75) * math.copysign(1, math.cos(a))
        if d == 0: y -= nose
        if abs(d) == 28: y += socket
        pts.append(Vector((w * math.copysign(abs(math.sin(a)) ** .85, math.sin(a)), y, z)))
    return pts


jaw = lambda f: [{"jaw": f, "head": 1 - f} if abs(d) <= 60 else {"head": 1} for d in ANG]
hd = [head_ring(1.502, .046, -.078, .040), head_ring(1.514, .056, -.106, .055, nose=.004),
      head_ring(1.538, .066, -.106, .072, nose=.002), head_ring(1.554, .070, -.090, .080, nose=-.006),
      head_ring(1.573, .073, -.108, .086, nose=.004), head_ring(1.589, .076, -.108, .090, nose=.026),
      head_ring(1.624, .079, -.106, .096, nose=.010, socket=.011), head_ring(1.645, .083, -.113, .100, nose=.004),
      head_ring(1.690, .082, -.103, .101), head_ring(1.728, .060, -.070, .078)]
loft("head", hd, [jaw(1), jaw(1), jaw(1), jaw(.45)] + [{"head": 1}] * 6, density=215, caps=(True, True))

# ears
for s in (1, -1):
    c = Vector((s * .080, .008, 1.612))
    ids = add_ring([c + Vector(p) for p in [(0, -.012, .020), (s * .020, .014, .026), (s * .012, .010, -.022), (0, -.008, -.024), (0, .018, .0)]], {"head": 1})
    isl = island("ear", 7, 9)
    uv = [(0, 9), (6, 9), (5, 0), (1, 0), (7, 5)]
    inside = c + Vector((-s * .03, 0, 0))
    add_face([ids[0], ids[1], ids[2], ids[3]], [uv[0], uv[1], uv[2], uv[3]], isl, c + Vector((-s * .03, .02, 0)))
    add_face([ids[1], ids[2], ids[4]], [uv[1], uv[2], uv[4]], isl, c + Vector((0, -.05, 0)))

# messy hair spikes
rng = np.random.default_rng(7)
SPK = [(-.050, -.085, 1.700, -.35, -.75, .55), (-.018, -.098, 1.705, -.1, -.85, .65), (.020, -.096, 1.707, .35, -.8, .6),
       (.052, -.078, 1.703, .7, -.5, .5), (-.030, -.045, 1.728, -.35, -.35, 1), (.022, -.040, 1.730, .25, -.45, 1),
       (.0, .015, 1.733, -.1, .25, 1), (-.045, .025, 1.725, -.7, .2, .9), (.045, .025, 1.725, .7, .3, .9),
       (.0, .070, 1.722, .15, .8, .7), (-.076, -.02, 1.690, -1, .1, .35), (.076, -.015, 1.692, 1, .15, .4),
       (-.045, .088, 1.67, -.4, 1, -.1), (.045, .088, 1.665, .4, 1, -.15)]
for x, y, z, dx, dy, dz in SPK:
    d = Vector((dx, dy, dz)).normalized()
    n = (Vector((x, y, z)) - Vector((0, 0, 1.63))).normalized()
    c = Vector((x, y, z)) - n * .010
    s = d.cross(Vector((0, 0, 1)) if abs(d.z) < .9 else Vector((1, 0, 0))).normalized()
    u = s.cross(d).normalized()
    L, r = .046 + .018 * rng.random(), .027
    ids = add_ring([c + s * r - u * r * .5, c - s * r - u * r * .5, c + u * r, c + n * .006 + d * L], {"head": 1})
    isl = island("hair", 9, 9)
    for a, b in ((0, 1), (1, 2), (2, 0)):
        add_face([ids[a], ids[b], ids[3]], [(0, 0), (9, 0), (4.5, 9)], isl, c)

for sfx, m in ((".L", 1), (".R", -1)):
    S = lambda p: Vector((p[0] * m, p[1], p[2]))
    P_ = {k: S(v) for k, v in J.items()}
    up, fo, ha, fi, cl = ("upper_arm" + sfx, "forearm" + sfx, "hand" + sfx, "fingers" + sfx, "shoulder" + sfx)
    th, sh, ft = "thigh" + sfx, "shin" + sfx, "foot" + sfx
    A = lambda a, b, t: P_[a].lerp(P_[b], t)

    # sleeve
    tube("sleeve" + sfx, [S((.120, .008, 1.392)), S((.200, .008, 1.382)), A("shoulder", "elbow", .36), A("shoulder", "elbow", .80)],
         [(.082, .060), (.080, .066), (.078, .074), (.088, .083)],
         [{"chest": .6, cl: .4}, {cl: .45, up: .55}, {up: 1}, {up: 1}], segs=8)
    # arm
    tube("arm" + sfx, [A("shoulder", "elbow", .25), A("shoulder", "elbow", .60), A("shoulder", "elbow", .88), P_["elbow"],
                       A("elbow", "wrist", .15), A("elbow", "wrist", .38), A("elbow", "wrist", .97)],
         [(.058, .056), (.060, .057), (.048, .048), (.047, .048), (.053, .050), (.056, .050), (.033, .027)],
         [{up: 1}, {up: 1}, {up: .85, fo: .15}, {up: .5, fo: .5}, {up: .15, fo: .85}, {fo: 1}, {fo: .5, ha: .5}],
         segs=6)
    # hand
    d = (P_["knuckle"] - P_["wrist"]).normalized()
    f = Vector((0, -1, 0)); f = (f - d * f.dot(d)).normalized()
    palm = d.cross(f) * m            # towards the thigh
    if palm.x * m > 0: palm = -palm
    tube("hand" + sfx, [A("wrist", "knuckle", -.12), A("wrist", "knuckle", .42), A("wrist", "knuckle", 1.02)],
         [(.032, .025), (.048, .024), (.050, .018)], [{fo: .5, ha: .5}, {ha: 1}, {ha: 1}], segs=6, caps=(False, True))
    for i, (o, spread, L) in enumerate([(.034, .34, .092), (.012, .10, .105), (-.012, -.14, .100), (-.033, -.40, .082), (.036, 1.0, .078)]):
        thumb = i == 4
        base = (A("wrist", "knuckle", .40) if thumb else P_["knuckle"]) + f * o
        dr = (d + f * spread + palm * (.35 if thumb else -.10)).normalized()
        mid = base + dr * L * .5
        tip = mid + (dr * .75 + palm * .62).normalized() * L * .58
        s = dr.cross(palm).normalized()
        b0 = {ha: 1}; b1 = {ha: 1} if thumb else {ha: .25, fi: .75}; b2 = {ha: 1} if thumb else {fi: 1}
        r = .0145
        tri = lambda c, r: [c - palm * r, c + s * r * .95 + palm * r * .7, c - s * r * .95 + palm * r * .7]
        back = base - dr * .010
        r0, r1 = add_ring(tri(back, r), b0), add_ring(tri(mid, r * .95), b1)
        t = add_ring([tip], b2)[0]
        isl = island("finger", 8, 11)
        for k in range(3):
            k2 = (k + 1) % 3
            add_face([r0[k], r0[k2], r1[k2], r1[k]], [(k * 8 / 3, 0), ((k + 1) * 8 / 3, 0), ((k + 1) * 8 / 3, 6), (k * 8 / 3, 6)], isl, (back + mid) / 2)
            add_face([r1[k], r1[k2], t], [(k * 8 / 3, 6), ((k + 1) * 8 / 3, 6), ((k + .5) * 8 / 3, 11)], isl, mid * .7 + tip * .3 + palm * .004)

    # shorts leg
    tube("shorts" + sfx, [S((.080, .004, .905)), S((.092, .002, .79)), S((.102, -.006, .66)), S((.110, -.010, .515))],
         [(.100, .082), (.100, .086), (.090, .086), (.096, .092)],
         [{"hips": .6, th: .4}, {"hips": .15, th: .85}, {th: 1}, {th: .8, sh: .2}], segs=8, power=.9)
    # leg
    tube("leg" + sfx, [S((.104, -.006, .62)), S((.107, -.014, .545)), S((.108, -.014, .495)), S((.109, -.006, .44)),
                       S((.112, .014, .345)), S((.115, .020, .20)), S((.118, .022, .075))],
         [(.062, .060), (.057, .054), (.053, .051), (.050, .049), (.058, .054), (.040, .038), (.037, .032)],
         [{th: 1}, {th: .85, sh: .15}, {th: .5, sh: .5}, {th: .1, sh: .9}, {sh: 1}, {sh: 1}, {ft: .8, sh: .2}], segs=6)
    # foot + flip-flop, toes pointing slightly outwards
    yaw = Matrix.Rotation(math.radians(9 * m), 3, "Z")
    R = lambda x, y, z: P_["ankle"] * 1 + yaw @ Vector((x * m, y, z)) - Vector((0, 0, P_["ankle"].z))
    tube("foot" + sfx, [R(0, .048, .046), R(0, .012, .058), R(.002, -.050, .050), R(.004, -.110, .038), R(.006, -.158, .033)],
         [(.022, .026), (.042, .034), (.030, .038), (.017, .044), (.009, .036)], [{ft: 1}] * 5, segs=6,
         ref=(0, 0, 1), density=130, caps=(True, True))
    out = [(0, .062), (.030, .045), (.032, -.02), (.052, -.095), (.046, -.155), (.012, -.182), (-.030, -.165), (-.042, -.10), (-.032, -.02), (-.030, .045)]
    loft("sole", [[R(x, y, .022) for x, y in out], [R(x, y, 0) for x, y in out]], [{ft: 1}] * 2, density=80, caps=(True, True))
    # flip-flop straps: two real strips from the toe gap to the arch
    for side in (1, -1):
        a, b, c = R(-.006, -.135, .058), R(side * .034 + .002, -.085, .050), R(side * .038, -.035, .024)
        wv = yaw @ Vector((side * .004 * m, .013, .003))
        lift = Vector((0, 0, .004))
        ids = add_ring([a + lift, a + wv + lift, b + lift, b + wv + lift, c, c + wv], {ft: 1})
        isl = island("strap", 9, 2)
        below = R(0, -.07, -.05)
        add_face([ids[0], ids[2], ids[3], ids[1]], [(0, 0), (5, 0), (5, 2), (0, 2)], isl, below)
        add_face([ids[2], ids[4], ids[5], ids[3]], [(5, 0), (9, 0), (9, 2), (5, 2)], isl, below)

# ------------------------------------------------------------------ atlas packing (shelves)
PAD = 1
x = y = shelf = 0
for isl in sorted(ISL, key=lambda i: (-i["h"], -i["w"])):
    w, h = isl["w"] + 2 * PAD, isl["h"] + 2 * PAD
    if x + w > TEX:
        x, y, shelf = 0, y + shelf, 0
    isl["x"], isl["y"] = x + PAD, y + PAD
    x += w; shelf = max(shelf, h)
ATLAS_USED = y + shelf
assert ATLAS_USED <= TEX, f"atlas overflow: {ATLAS_USED}"

# ------------------------------------------------------------------ rasterise UVs -> 3D position per texel
Va = np.array([v[:] for v in V])
N = np.zeros_like(Va)
tris = []
for ids, uvs, isl in F:
    I = ISL[isl]
    uv = [(u + I["x"], v + I["y"]) for u, v in uvs]
    for k in range(1, len(ids) - 1):
        t = (ids[0], ids[k], ids[k + 1])
        N[list(t)] += np.cross(Va[t[1]] - Va[t[0]], Va[t[2]] - Va[t[0]])
        tris.append((t, (uv[0], uv[k], uv[k + 1]), isl))
N /= np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-9)
pos, nor = np.zeros((TEX, TEX, 3)), np.zeros((TEX, TEX, 3))
own = np.full((TEX, TEX), -1)
best = np.full((TEX, TEX), -1e9)
gx, gy = np.meshgrid(np.arange(TEX) + .5, np.arange(TEX) + .5)
for t, uv, isl in tris:
    (x0, y0), (x1, y1), (x2, y2) = uv
    det = (y1 - y2) * (x0 - x2) + (x2 - x1) * (y0 - y2)
    if abs(det) < 1e-6: continue
    lo = [max(0, int(min(a)) - 2) for a in ((x0, x1, x2), (y0, y1, y2))]
    hi = [min(TEX, int(max(a)) + 3) for a in ((x0, x1, x2), (y0, y1, y2))]
    sl = (slice(lo[1], hi[1]), slice(lo[0], hi[0]))
    X, Y = gx[sl], gy[sl]
    l0 = ((y1 - y2) * (X - x2) + (x2 - x1) * (Y - y2)) / det
    l1 = ((y2 - y0) * (X - x2) + (x0 - x2) * (Y - y2)) / det
    l2 = 1 - l0 - l1
    q = np.minimum(np.minimum(l0, l1), l2)          # inside > 0; slight bleed fills the padding
    I = ISL[isl]
    rect = (X > I["x"] - PAD) & (X < I["x"] + I["w"] + PAD) & (Y > I["y"] - PAD) & (Y < I["y"] + I["h"] + PAD)
    hit = rect & (np.minimum(q, 0) > best[sl]) & (q > -.9)
    best[sl] = np.where(hit, np.minimum(q, 0), best[sl])
    own[sl] = np.where(hit, isl, own[sl])
    b = np.stack([l0, l1, l2], -1)
    pos[sl] = np.where(hit[..., None], b @ Va[list(t)], pos[sl])
    nor[sl] = np.where(hit[..., None], b @ N[list(t)], nor[sl])

# ------------------------------------------------------------------ painting
def h3(i, j, k, s):
    n = np.sin(i * 127.1 + j * 311.7 + k * 74.7 + s * 53.3) * 43758.5453
    return n - np.floor(n)


def noise(P, fr, s=0):
    q = P * np.array(fr); i = np.floor(q); f = q - i; f = f * f * (3 - 2 * f)
    r = 0
    for a in (0, 1):
        for b in (0, 1):
            for c in (0, 1):
                w = (f[..., 0] if a else 1 - f[..., 0]) * (f[..., 1] if b else 1 - f[..., 1]) * (f[..., 2] if c else 1 - f[..., 2])
                r = r + w * h3(i[..., 0] + a, i[..., 1] + b, i[..., 2] + c, s)
    return r


hexc = lambda s: [tuple(int(c[i:i + 2], 16) / 255 for i in (0, 2, 4)) for c in s.split()]
RAMP = {
    "skin": hexc("2a1512 4a2620 6e3b2c 8f523a ab6b4b c4875f d9a47a"),
    "shirt": hexc("2b2320 4d4038 6f5f52 91806e b09e88 c9b9a0 ded1b8"),
    "denim": hexc("12141b 20242f 313845 444d5c 5b6574 78828e 9aa2a8"),
    "hair": hexc("0d0706 1b0e0a 2d170f 442316 5e3220 7a4529 8f5633"),
    "blood": hexc("1a0405 2e0707 480b0a 64100d 801812 9a2418 ac3422"),
    "sole": hexc("17181c 2a2c33 43464f 666a72 8d9095 b4b5b4 d6d5cd"),
    "strap": hexc("05070d 0b1020 121b36 1a2a52 24396e 31508f 4668ad"),
    "nail": hexc("0b0706 140c0a 20130f 2e1c15 3e281d 4e3526 5e4230"),
}
RAMP = {k: np.array(v) for k, v in RAMP.items()}
MATS = list(RAMP)
part = np.array([i["part"] for i in ISL] + [""])[own]
base = np.char.partition(part, ".")[..., 0]
X, Y, Z = pos[..., 0], pos[..., 1], pos[..., 2]
nx, ny, nz = nor[..., 0], nor[..., 1], nor[..., 2]
front = ny < -.1
mat = np.full((TEX, TEX), MATS.index("skin"))
sh = .50 + .16 * nz - .08 * ny + .30 * (noise(pos, (38,) * 3, 1) - .5) + .16 * (noise(pos, (90,) * 3, 2) - .5)
alpha = np.ones((TEX, TEX)); glow = np.zeros((TEX, TEX, 3))
lv = np.zeros((TEX, TEX)); lu = np.zeros((TEX, TEX)); lh = np.ones((TEX, TEX))
for i, I in enumerate(ISL):
    m = own == i
    lu[m], lv[m], lh[m] = (gx - I["x"])[m], (gy - I["y"])[m], I["h"]
to_end = lh - lv                                            # texels to the hem


def put(mask, m, s=None, add=0.0):
    mat[mask] = MATS.index(m)
    if s is not None: sh[mask] = (s[mask] if isinstance(s, np.ndarray) else s)
    sh[mask] += add


def tear(cx, cz, rx, rz, slant, seed, where):
    dx, dz = X - cx, Z - cz
    dz2 = dz - slant * dx
    r = (dx / rx) ** 2 + (dz2 / rz) ** 2 + 1.1 * (noise(pos, (70,) * 3, seed) - .5)
    hole, rim = where & (r < .75), where & (r >= .75) & (r < 1.35)
    put(rim, "shirt" if where is SH else "denim", None, -.24)
    return hole

skin_sh = sh.copy()
is_ = lambda *n: np.isin(base, n)

# cloth: shirt
SH = is_("shirt", "sleeve")
folds = noise(pos, (16, 16, 5), 11) - .5
put(SH, "shirt", sh + .62 * folds + .12)
sh[SH & (np.abs(noise(pos, (13, 13, 7), 12) - .5) < .035)] -= .17      # crease lines
grime = noise(pos, (9, 9, 7), 13)
sh[SH] -= (np.clip(grime - .55, 0, 1) * .9)[SH]
TO = base == "shirt"
pec = TO & front                                                        # chest under the cloth
sh[pec] -= (.20 * np.exp(-((Z - 1.285 - .25 * np.abs(np.abs(X) - .09)) / .013) ** 2) * (np.abs(X) < .17))[pec]
sh[pec] += (.12 * np.exp(-((Z - 1.35) / .035) ** 2))[pec]
sh[TO] -= (.20 * np.clip((np.abs(X) - .13) / .06, 0, 1) * (Z < 1.34))[TO]
sh[TO] -= (np.clip((1.0 - Z) / .12, 0, 1) * .18)[TO]
vneck = TO & front & (np.abs(X + .004) < (Z - 1.315) * .46 + .010 * (noise(pos, (60,) * 3, 5) - .5))
edge = TO & front & ~vneck & (np.abs(X) < (Z - 1.29) * .50)
put(edge, "shirt", None, -.16)
holes = tear(-.070, 1.185, .040, .026, .7, 21, SH) & front
holes |= tear(.075, 1.090, .046, .020, -.6, 22, SH) & front
holes |= tear(.120, 1.300, .022, .036, .3, 23, SH) & front
holes |= tear(.030, 1.230, .080, .028, .5, 24, SH) & (ny > .1)
holes |= tear(-.10, 1.060, .040, .030, -.4, 25, SH) & (ny > .1)
put(holes | vneck, "skin", skin_sh - .10)
sh[vneck & (np.abs(X) < .006)] -= .14                                   # sternum
sh[vneck & (np.abs(Z - 1.425 - .3 * np.abs(X)) < .006)] += .10          # collar bones
sh[is_("sleeve") & (to_end < 5)] -= .10
stain = (noise(pos, (15, 15, 9), 31) > .84) | ((np.hypot(X * .9 + .01, Z - 1.33) < .050) & (noise(pos, (45, 45, 14), 32) > .62) & front)
put(SH & stain & ~vneck, "blood", None, -.08)
drip = TO & front & (noise(pos, (75, 1, 5), 33) > .88) & (Z < 1.36) & (Z > 1.08)
put(drip & ~holes, "blood", None, -.10)

# cloth: denim
DN = is_("pelvis", "shorts")
put(DN, "denim", sh + .45 * (noise(pos, (18, 18, 9), 41) - .5) + .03)
sh[DN] += (.022 * np.where((gx.astype(int) + gy.astype(int)) % 2, 1, -1))[DN]      # weave
LG = base == "shorts"
sh[LG & front] += (.20 * np.exp(-((Z - .66) / .07) ** 2))[LG & front]             # worn thighs
sh[LG & (np.abs(np.abs(X) - .185) < .008)] -= .20                                  # side seam
sh[DN & front & (np.abs(X) < .007) & (Z > .82)] -= .25                            # fly
sh[DN & front & (np.abs(Z - (.80 + .9 * (np.abs(X) - .08))) < .006) & (np.abs(X) > .06)] -= .22   # pockets
dh = tear(.120, .630, .034, .028, .3, 42, DN) & front
dh |= tear(-.085, .575, .030, .030, -.4, 43, DN) & front
dh |= tear(-.130, .710, .020, .032, .2, 44, DN) & front
put(dh, "skin", skin_sh - .08)
put(DN & (noise(pos, (14, 14, 10), 45) > .88), "blood", None, -.14)
sh[LG & (to_end < 4)] += .22                                                       # frayed edge

# ragged alpha-cut hems (whole texels, so they read as pixel art)
def rag(seed, lo, hi):
    a = h3(np.floor(lu / 2), own, 0, seed); b = h3(np.floor(lu / 5), own, 1, seed)
    return lo + (hi - lo) * (a * .45 + b * .55)
for n, lo, hi, s in (("shirt", 0, 11, 51), ("sleeve", 0, 11, 52), ("shorts", 0, 9, 53)):
    m = base == n
    r = rag(s, lo, hi)
    alpha[m & (to_end < r)] = 0
    sh[m & (to_end >= r) & (to_end < r + 1.5)] -= .20

# bare skin
SK = is_("arm", "leg", "hand", "foot", "neck", "finger")
sh[SK] += .02
vein = np.abs(noise(pos, (24, 24, 11), 61) - .5) < .024
sh[SK & vein] -= .22
sh[is_("arm") & (noise(pos, (30, 30, 8), 62) > .66)] -= .12
sh[is_("neck")] -= .20
put(is_("arm", "leg") & (noise(pos, (22, 22, 15), 63) > .87), "blood", None, -.06)
put(is_("hand") & (noise(pos, (40,) * 3, 64) > .72), "blood", None, -.08)
kn = is_("leg") & front
sh[kn & (np.hypot(np.abs(X) - .108, Z - .497) < .026)] += .10
sh[kn & (np.abs(np.hypot(np.abs(X) - .108, Z - .497) - .034) < .006)] -= .16
sh[is_("leg", "foot") & (Z < .22)] -= .08
sh[is_("foot") & (Y < -.115) & (np.sin((np.abs(X) - .11) * 340) > .72)] -= .28     # toe gaps
put(is_("finger") & (lv > 8), "nail", .55)
sh[is_("finger") & (lv < 2)] -= .12

# footwear
put(is_("sole"), "sole", sh + .16)
sh[is_("sole") & (Z < .018)] -= .22
put(is_("strap"), "strap", .62)

# ---- head
HD = base == "head"
fr = HD & (Y < -.02)
ax = np.abs(X)
sh[HD] = (.60 + .10 * nz - .10 * ny + .20 * (noise(pos, (50,) * 3, 71) - .5))[HD]
sh[fr & (np.abs(ax - .050) < .014) & (np.abs(Z - 1.578 - .3 * (ax - .05)) < .014)] -= .17   # hollow cheeks
sh[fr & (np.abs(ax - .048) < .016) & (np.abs(Z - 1.602) < .006)] += .12                     # cheek bones
sh[fr & (ax < .006) & (Z > 1.590) & (Z < 1.635)] += .14                                     # nose ridge
sh[fr & (ax > .008) & (ax < .017) & (Z > 1.585) & (Z < 1.618)] -= .18                       # nose sides
sh[fr & (np.abs(ax - .007) < .0045) & (np.abs(Z - 1.584) < .003)] = .08                     # nostrils
sh[fr & (np.abs(Z - 1.668 - .1 * ax) < .0026) & (ax < .045)] -= .18                         # forehead creases
sh[HD & (np.abs(noise(pos, (34, 34, 26), 72) - .5) < .022)] -= .14                          # veins
stub = HD & (Y < .02) & (Z < 1.578 + .25 * np.clip(ax - .02, 0, 1)) & (ax < .075)
put(stub & (noise(pos, (120,) * 3, 73) > .56), "hair", .60)                                 # stubble
put(fr & (np.abs(Z - 1.5775 + .12 * ax) < .0045) & (ax < .034) & (ax > .003), "hair", .40)  # moustache
sock = fr & (((ax - .033) / .025) ** 2 + ((Z - 1.624) / .017) ** 2 < 1)
put(sock, "skin", .12)
put(fr & (np.abs(Z - (1.6385 + .42 * (ax - .014))) < .0050) & (ax > .010) & (ax < .056), "hair", .22)  # angry brows
mouth = fr & ((X / .031) ** 2 + ((Z - 1.553) / .0135) ** 2 < 1)
put(mouth, "blood", .20)
rowU = mouth & (Z > 1.5585); rowL = mouth & (Z < 1.5455)
gap = np.sin(X * 1000) > .72
put((rowU | rowL) & ~gap, "sole", .72)
put(fr & ~mouth & (Z < 1.553) & (noise(pos, (95, 1, 9), 74) > .66) & (ax < .028), "blood", .55)   # bloody chin
hairline = np.where(Y < -.02, 1.684 - .35 * np.clip(ax - .045, 0, 1), np.where(Y < .03, 1.612, 1.555)) \
    + .018 * (noise(pos, (75, 75, 1), 75) - .5)
HR = (HD & (Z > hairline)) | (base == "hair")
put(HR, "hair", .46 + .75 * (noise(pos, (95, 95, 18), 76) - .5) + .12 * nz)
sh[base == "hair"] += (np.clip(lv / 9, 0, 1) * .22)[base == "hair"]
sh[base == "ear"] -= .10

# eyes: emissive, slanted, with a faint burn on the socket around them
ez = Z - 1.6225 - .22 * (ax - .033)
er = ((ax - .033) / .0150) ** 2 + (ez / .0070) ** 2
eye, core = fr & (er < 1), fr & (er < .34)
halo = fr & (er >= 1) & (er < 3.4)

# shade -> indexed ramp with ordered dither, like a hand-indexed skin
bayer = np.array([[0, 2], [3, 1]]) / 4 - .375
d2 = bayer[gy.astype(int) % 2, gx.astype(int) % 2]
idx = np.clip(np.floor(np.clip(sh, 0, .999) * 7 + d2 * .55), 0, 6).astype(int)
rgb = np.stack([RAMP[m] for m in MATS])[mat, idx]
rgb[eye] = (1.0, .62, .10); rgb[core] = (1.0, .93, .55)
glow[halo] = (.20, .045, .0); glow[eye] = (1.0, .50, .05); glow[core] = (1.0, .86, .38)
rgb[own < 0] = (.17, .08, .07)


def image(name, a):
    im = bpy.data.images.new(name, TEX, TEX, alpha=True)
    im.pixels.foreach_set(a.astype(np.float32).ravel())
    im.filepath_raw = os.path.join(HERE, name.lower() + ".png"); im.file_format = "PNG"
    im.save(); im.pack()
    return im

img = image("Possessed_Color", np.dstack([rgb, alpha]))
img_e = image("Possessed_Glow", np.dstack([glow, np.ones((TEX, TEX))]))

# ------------------------------------------------------------------ Blender objects
scn = bpy.data.scenes.new(SCENE)
if bpy.context.window: bpy.context.window.scene = scn
cchar = bpy.data.collections.new("Possessed_Character"); scn.collection.children.link(cchar)
cprev = bpy.data.collections.new("Possessed_Preview"); scn.collection.children.link(cprev)

me = bpy.data.meshes.new("Possessed_Mesh")
me.from_pydata([v[:] for v in V], [], [f[0] for f in F])
uvl = me.uv_layers.new(name="UVMap")
li = 0
for ids, uvs, isl in F:
    for u, v in uvs:
        uvl.data[li].uv = ((u + ISL[isl]["x"]) / TEX, (v + ISL[isl]["y"]) / TEX); li += 1
me.update()
body = bpy.data.objects.new("Possessed", me); cchar.objects.link(body)

mt = bpy.data.materials.new("Possessed_Mat")
mt.use_nodes = True
nt = mt.node_tree; bsdf = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
def texnode(im, y):
    n = nt.nodes.new("ShaderNodeTexImage"); n.image = im; n.interpolation = "Closest"; n.location = (-620, y); return n
tc, te = texnode(img, 300), texnode(img_e, -60)
rnd = nt.nodes.new("ShaderNodeMath"); rnd.operation = "ROUND"; rnd.location = (-300, 80)   # exported as glTF alpha MASK
nt.links.new(tc.outputs["Color"], bsdf.inputs["Base Color"])
nt.links.new(tc.outputs["Alpha"], rnd.inputs[0]); nt.links.new(rnd.outputs[0], bsdf.inputs["Alpha"])
nt.links.new(te.outputs["Color"], bsdf.inputs["Emission Color"])
bsdf.inputs["Emission Strength"].default_value = 6
bsdf.inputs["Roughness"].default_value = 1
bsdf.inputs["Specular IOR Level"].default_value = 0
me.materials.append(mt)

# ------------------------------------------------------------------ skeleton
ad = bpy.data.armatures.new("Possessed_Skeleton")
rig = bpy.data.objects.new("Possessed_Rig", ad); cchar.objects.link(rig)
vl = scn.view_layers[0]
for o in vl.objects: o.select_set(False)
vl.objects.active = rig; rig.select_set(True)
bpy.ops.object.mode_set(mode="EDIT")


def bone(name, a, b, parent, connect=False, deform=True):
    e = ad.edit_bones.new(name); e.head, e.tail = a, b
    e.parent = ad.edit_bones.get(parent) if parent else None
    e.use_connect = connect; e.use_deform = deform
    e.align_roll(Vector((0, -1, 0)) if abs((e.tail - e.head).normalized().y) < .8 else Vector((0, 0, 1)))

bone("root", (0, 0, 0), (0, -.20, 0), None, deform=False)
bone("hips", J["hips"], J["spine"], "root")
bone("spine", J["spine"], J["chest"], "hips", True)
bone("chest", J["chest"], J["neck"], "spine", True)
bone("neck", J["neck"], J["head"], "chest", True)
bone("head", J["head"], J["headtop"], "neck", True)
bone("jaw", (0, -.010, 1.560), (0, -.105, 1.515), "head")
for sfx, m in ((".L", 1), (".R", -1)):
    q = {k: Vector((v.x * m, v.y, v.z)) for k, v in J.items()}
    bone("shoulder" + sfx, q["clav"], q["shoulder"], "chest")
    bone("upper_arm" + sfx, q["shoulder"], q["elbow"], "shoulder" + sfx, True)
    bone("forearm" + sfx, q["elbow"], q["wrist"], "upper_arm" + sfx, True)
    bone("hand" + sfx, q["wrist"], q["knuckle"], "forearm" + sfx, True)
    bone("fingers" + sfx, q["knuckle"], q["fingertip"], "hand" + sfx, True)
    bone("thigh" + sfx, q["hip"], q["knee"], "hips")
    bone("shin" + sfx, q["knee"], q["ankle"], "thigh" + sfx, True)
    bone("foot" + sfx, q["ankle"], q["toe"], "shin" + sfx, True)
bpy.ops.object.mode_set(mode="OBJECT")
ad.display_type = "STICK"; rig.show_in_front = True

groups = {b.name: body.vertex_groups.new(name=b.name) for b in ad.bones if b.use_deform}
for i, w in enumerate(W):
    t = sum(w.values())
    for k, a in w.items():
        if a > 0: groups[k].add([i], a / t, "REPLACE")
body.parent = rig
md = body.modifiers.new("Armature", "ARMATURE"); md.object = rig

# ------------------------------------------------------------------ animation
FPS = 30
scn.render.fps = FPS
rest = {b.name: b.matrix_local.copy() for b in ad.bones}
PB = rig.pose.bones
for p in PB: p.rotation_mode = "QUATERNION"
rad = math.radians


def rot(name, x=0, y=0, z=0, axis=None, ang=0):
    """Rotate a bone about armature axes. +x: lean/bend forward for the spine, back for limbs."""
    q = (Matrix.Rotation(rad(z), 3, "Z") @ Matrix.Rotation(rad(y), 3, "Y") @ Matrix.Rotation(rad(x), 3, "X"))
    if axis: q = q @ Matrix.Rotation(rad(ang), 3, axis)
    R = rest[name].to_3x3()
    PB[name].rotation_quaternion = (R.inverted() @ q @ R).to_quaternion()


def arm(s, down=0, fwd=0, elbow=20, wrist=0, curl=0, twist=0, shrug=0):
    """down: lower from the A-pose; fwd: swing to the front; elbow: flex."""
    m = 1 if s == "L" else -1; x = "." + s
    rot("shoulder" + x, y=-shrug * m)
    q = Matrix.Rotation(rad(-fwd), 3, "X") @ Matrix.Rotation(rad(down * m), 3, "Y")
    d = Vector((.61 * m, 0, -.79)).normalized()
    q = q @ Matrix.Rotation(rad(twist * m), 3, d)
    R = rest["upper_arm" + x].to_3x3()
    PB["upper_arm" + x].rotation_quaternion = (R.inverted() @ q @ R).to_quaternion()
    ax = d.cross(Vector((0, -1, 0))).normalized()
    rot("forearm" + x, axis=ax, ang=elbow)
    palm = Vector((-.79 * m, 0, -.61))
    pax = d.cross(palm).normalized()
    rot("hand" + x, axis=pax, ang=wrist)
    rot("fingers" + x, axis=pax, ang=curl)


def frame(d, side):
    z = d.normalized(); x = (side - z * side.dot(z)).normalized(); y = z.cross(x)
    return Matrix((x, y, z)).transposed()


def leg(s, ankle, pitch=0, yaw=0):
    """Two-bone IK solved once and stored as plain FK keys, so nothing needs baking for export."""
    x = "." + s
    vl.update()
    H = PB["thigh" + x].head.copy(); T = Vector(ankle)
    sp, cp = math.sin(rad(pitch)), math.cos(rad(pitch))
    T.z = max(T.z, .182 * sp + .085 * cp, -.062 * sp + .085 * cp)     # toe and heel stay above the floor
    l1 = (rest["shin" + x].translation - rest["thigh" + x].translation).length
    l2 = (rest["foot" + x].translation - rest["shin" + x].translation).length
    D = T - H; L = min(D.length, (l1 + l2) * .9985); D.normalize(); T = H + D * L
    side = Matrix.Rotation(rad(yaw), 3, "Z") @ Vector((1, 0, 0))
    fwd = D.cross(side); fwd = -fwd if fwd.y > 0 else fwd; fwd.normalize()
    a = (l1 * l1 - l2 * l2 + L * L) / (2 * L)
    K = H + D * a + fwd * math.sqrt(max(l1 * l1 - a * a, 0))
    X_ = Vector((1, 0, 0))
    for n, p, q, r0, r1 in (("thigh" + x, H, K, "thigh" + x, "shin" + x), ("shin" + x, K, T, "shin" + x, "foot" + x)):
        Q = frame(q - p, side) @ frame(rest[r1].translation - rest[r0].translation, X_).transposed()
        PB[n].matrix = Matrix.Translation(p) @ (Q @ rest[n].to_3x3()).to_4x4()
        PB[n].location = (0, 0, 0); vl.update()
    Q = Matrix.Rotation(rad(yaw), 3, "Z") @ Matrix.Rotation(rad(pitch), 3, "X")
    PB["foot" + x].matrix = Matrix.Translation(T) @ (Q @ rest["foot" + x].to_3x3()).to_4x4()
    PB["foot" + x].location = (0, 0, 0)


def hips(x=0, y=0, z=0, rx=0, ry=0, rz=0):
    rot("hips", rx, ry, rz)
    PB["hips"].location = rest["hips"].to_3x3().inverted() @ Vector((x, y, z))


AN = J["ankle"]
sin = lambda t, p=0, k=1: math.sin(2 * math.pi * (t * k + p))
mix = lambda a, b, t: a + (b - a) * t
smooth = lambda t: (lambda c: c * c * (3 - 2 * c))(max(0, min(1, t)))


def keys(t, pts):
    for (a, va), (b, vb) in zip(pts, pts[1:]):
        if t <= b: return mix(va, vb, smooth((t - a) / (b - a)))
    return pts[-1][1]


def idle(t):
    br = sin(t, 0, 2)
    tw = math.exp(-((t - .62) / .022) ** 2) - .7 * math.exp(-((t - .69) / .022) ** 2)   # neck twitch
    hips(.018 * sin(t), .015, -.040 + .005 * br, 6, 1.5 * sin(t), 2 * sin(t, .2))
    rot("spine", 9 + 1.5 * br, 2 * sin(t, .1)); rot("chest", 11 + 2.5 * br, 0, -3 * sin(t, .15))
    rot("neck", 4); rot("head", -13 - 2 * br, 9 + 14 * tw + 3 * sin(t, .3), 6 * sin(t, .5) + 12 * tw)
    rot("jaw", 9 + 5 * br)
    arm("L", 16, 16 + 3 * br, 32 + 4 * sin(t, .2), 8, 14 + 10 * sin(t, .1, 2), shrug=3 * br)
    arm("R", 13, 21 + 3 * br, 40 + 5 * sin(t, .6), 6, 18 + 10 * sin(t, .4, 2), shrug=3 * br + 3)
    leg("L", (AN.x + .035, AN.y - .05, AN.z), 0, 8); leg("R", (-AN.x - .035, AN.y + .06, AN.z), 0, -14)


STANCE = .60
STRIDE = .44          # metres a planted foot travels during its stance


def step(p, lift, drag):
    """Ankle offset (y, z, pitch) for cycle phase p; the planted part is linear, so feet never slide."""
    p %= 1
    if p < STANCE:
        k = p / STANCE
        heel = smooth((k - .72) / .28)
        return mix(-STRIDE / 2, STRIDE / 2, k), .045 * heel, 26 * heel
    k = (p - STANCE) / (1 - STANCE)
    return (mix(STRIDE / 2, -STRIDE / 2, smooth(k)), .045 * (1 - k) ** 2 + lift * math.sin(math.pi * k),
            mix(26, 0, smooth(k * 1.4)) - drag * math.sin(math.pi * k))


def walk(t):
    yl, zl, pl = step(t, .085, 12); yr, zr, pr = step(t + .5, .030, -10)      # right foot drags
    sw = sin(t, .10)
    hips(.030 * sw, -.01, -.052 + .016 * sin(t, -.05, 2), 8, -4 * sw, -7 * math.cos(2 * math.pi * t))
    rot("spine", 9 + 2 * sin(t, .1, 2), 3 * sw, 5 * math.cos(2 * math.pi * t))
    rot("chest", 12, 4 * sw + 3, 8 * math.cos(2 * math.pi * t))
    rot("neck", 5); rot("head", -17 + 4 * sin(t, .2, 2), 10 - 5 * sw, -6 * math.cos(2 * math.pi * t))
    rot("jaw", 11 + 6 * sin(t, .3, 2))
    c = math.cos(2 * math.pi * t)
    arm("L", 14, 34 + 13 * c, 44 + 8 * sin(t, .1), 10, 16 + 12 * sin(t, .2), shrug=2)
    arm("R", 17, 26 - 15 * c, 36 - 8 * sin(t, .1), 8, 20 - 12 * sin(t, .2), shrug=5)
    leg("L", (AN.x + .012, AN.y + yl, AN.z + zl), pl, 6)
    leg("R", (-AN.x - .020, AN.y + yr, AN.z + zr), pr, -16)


def attack(t):
    """Wind-up, two-handed lunge and claw rake. Hits at t ~ .45."""
    w = keys(t, [(0, 0), (.30, 1), (.45, -1), (.60, -.85), (1, 0)])
    up, hit = max(w, 0), max(-w, 0)
    b = 1 - max(up, hit)
    hips(0, .015 + .05 * up - .13 * hit, -.040 - .015 * up - .055 * hit, 6 - 9 * up + 12 * hit, 0, 9 * up - 10 * hit)
    rot("spine", 9 - 14 * up + 9 * hit, 0, 8 * up - 9 * hit); rot("chest", 11 - 18 * up + 12 * hit, 0, 12 * up - 14 * hit)
    rot("neck", 4 - 4 * up); rot("head", -13 + 6 * up - 21 * hit, 9 * b, -14 * up + 18 * hit)
    rot("jaw", 9 + 8 * up + 21 * hit)
    # arms go straight from raised to raking, never through the idle pose
    #            down fwd elbow wrist curl
    for side, rest_, high, rake in (("L", (16, 16, 32, 8, 14), (4, 92, 78, -18, -6), (22, 100, 22, 30, 48)),
                                    ("R", (13, 21, 40, 6, 18), (2, 112, 84, -20, -6), (30, 92, 18, 32, 50))):
        arm(side, *(keys(t, [(0, a), (.28, b), (.34, b), (.45, c), (.60, c * .97), (1, a)])
                    for a, b, c in zip(rest_, high, rake)))
    k = keys(t, [(0, 0), (.24, 0), (.44, 1), (.66, 1), (.96, 0), (1, 0)])
    lift = .07 * math.sin(math.pi * k) if 0 < k < 1 else 0
    leg("L", (AN.x + .035, AN.y - .05 - .20 * k, AN.z + lift), -8 * math.sin(math.pi * k), 8)
    leg("R", (-AN.x - .035, AN.y + .06, AN.z + .030 * hit), 16 * hit, -14)


rig.animation_data_create()
for name, fn, frames, stepf in (("Idle", idle, 90, 2), ("Attack", attack, 32, 1), ("Walk", walk, 40, 2)):
    act = bpy.data.actions.new("Possessed_" + name); act.use_fake_user = True
    rig.animation_data.action = act
    prev = {}
    for fr_ in range(0, frames + 1, stepf):
        fn((fr_ / frames) % 1 if name != "Attack" else fr_ / frames)
        for p in PB:
            if p.name == "root": continue
            q = p.rotation_quaternion
            if p.name in prev and prev[p.name].dot(q) < 0: p.rotation_quaternion = -q
            prev[p.name] = p.rotation_quaternion.copy()
            p.keyframe_insert("rotation_quaternion", frame=fr_, group=p.name)
        PB["hips"].keyframe_insert("location", frame=fr_, group="hips")
    act.use_frame_range = True; act.frame_start, act.frame_end = 0, frames
    act.use_cyclic = name != "Attack"
    # Repeat every clip in Blender. It also makes the automatic handles look across the seam,
    # so loops keep their speed there instead of easing to a stop.
    for fc in anim_utils.action_get_channelbag_for_slot(act, act.slots[0]).fcurves:
        if name == "Attack":                       # the attack still eases in and settles
            for kp in (fc.keyframe_points[0], fc.keyframe_points[-1]):
                kp.handle_left_type = kp.handle_right_type = "FREE"
        fc.modifiers.new("CYCLES"); fc.update()
rig["walk_speed_mps"] = round(STRIDE / (STANCE * 40 / FPS), 3)
rig["attack_hit_time_s"] = round(.45 * 32 / FPS, 3)
scn.frame_start, scn.frame_end = 0, 1439       # a whole number of repeats of every clip (90, 40, 32)
scn.frame_set(8)

# reactions, falls, deaths and the run are shared by the enemies (art/enemy_clips.py)
sys.path.insert(0, os.path.dirname(HERE))
sys.dont_write_bytecode = True
import enemy_clips
importlib.reload(enemy_clips)              # pick up edits when rerun inside an open Blender
kit = enemy_clips.Kit(rig, body, vl, rot=rot, arm=arm, leg=leg, hips=hips, idle=idle, ankle=AN, fps=FPS, nimble=True)
enemy_clips.build(kit, "Possessed", existing={"Idle": dict(frames=90, loop=True), "Walk": dict(frames=40, loop=True),
                                             "Attack": dict(frames=32, loop=False, hit_s=rig["attack_hit_time_s"])})

# ------------------------------------------------------------------ preview stage
wd = bpy.data.worlds.new("Possessed_World"); wd.use_nodes = True
bg = next(n for n in wd.node_tree.nodes if n.type == "BACKGROUND")
bg.inputs[0].default_value = (.006, .008, .018, 1); bg.inputs[1].default_value = 1.0
scn.world = wd
gm = bpy.data.meshes.new("Possessed_Ground"); gm.from_pydata([(-6, -6, 0), (6, -6, 0), (6, 6, 0), (-6, 6, 0)], [], [(0, 1, 2, 3)])
gmat = bpy.data.materials.new("Possessed_GroundMat"); gmat.use_nodes = True
gb = next(n for n in gmat.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
gb.inputs["Base Color"].default_value = (.035, .045, .07, 1); gb.inputs["Roughness"].default_value = .55
gm.materials.append(gmat); cprev.objects.link(bpy.data.objects.new("Possessed_Ground", gm))


def light(name, loc, col, e, size):
    l = bpy.data.lights.new("Possessed_" + name, "AREA"); l.color, l.energy, l.size = col, e, size
    o = bpy.data.objects.new("Possessed_" + name, l); o.location = loc
    o.rotation_euler = (Vector((0, 0, 1.05)) - Vector(loc)).to_track_quat("-Z", "Y").to_euler(); cprev.objects.link(o)

light("Key", (-1.2, -3.2, 2.9), (1, .90, .78), 95, 1.2)
light("RimWarm", (-2.0, 1.5, 1.7), (1, .45, .14), 120, .7)
light("RimCool", (2.0, 1.4, 1.9), (.18, .55, 1), 150, .7)
cam = bpy.data.objects.new("Possessed_Camera", bpy.data.cameras.new("Possessed_Camera")); cprev.objects.link(cam)
cam.data.lens = 60; cam.location = (-1.0, -4.3, 1.25)
cam.rotation_euler = (Vector((0, 0, .90)) - cam.location).to_track_quat("-Z", "Y").to_euler()
scn.camera = cam
scn.render.engine = "BLENDER_EEVEE"
scn.render.resolution_x, scn.render.resolution_y = 700, 1000
scn.view_settings.view_transform = "Standard"
vl.update()

# ------------------------------------------------------------------ export
for o in vl.objects: o.select_set(o in (rig, body))
vl.objects.active = rig
bpy.ops.export_scene.gltf(filepath=os.path.join(HERE, "possessed.glb"), export_format="GLB", use_selection=True, use_active_scene=True,
                          export_animations=True, export_animation_mode="ACTIONS", export_yup=True,
                          export_extras=True, export_def_bones=False)
rig.animation_data.action = bpy.data.actions["Possessed_Walk"]
scn.frame_set(8)
me.calc_loop_triangles()
result = dict(verts=len(me.vertices), tris=len(me.loop_triangles), bones=len(ad.bones), atlas_rows=ATLAS_USED,
              unweighted=sum(1 for v in me.vertices if not v.groups), walk=rig["walk_speed_mps"])
