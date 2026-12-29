"""Builds the Survivor, the player of death-grid: low-poly mesh, painted atlas, skeleton and actions.

Run inside Blender 5.x (Text Editor > Run, or --python). It rebuilds the scene
"Survivor" and leaves every other scene alone. Units are metres, the character
faces -Y in Blender (= +Z in glTF / three.js) with its origin between the feet.
Gun, machete and muzzle flash are separate objects on their own bones, so the game
can swap them.
"""
import bpy, math, os
import numpy as np
from bpy_extras import anim_utils
from mathutils import Matrix, Quaternion, Vector

HERE = globals().get("OUT_DIR") or os.path.dirname(os.path.abspath(__file__))
TEX = 256
SCENE = "Survivor"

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
        if d.name.startswith("Survivor"):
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


def cap(ids, part, density, inside, share=None):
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
    if share is None: isl = island(part, max(u for u, _ in uv), max(v for _, v in uv))
    else:
        isl = share; fit = [ISL[isl][k] / max(max(p[j] for p in uv), 1e-6) for j, k in enumerate("wh")]
        uv = [(u * fit[0], v * fit[1]) for u, v in uv]
    # fan from one corner: no extra vertex, Quake-cheap
    for i in range(1, len(ids) - 1):
        add_face([ids[0], ids[i], ids[i + 1]], [uv[0], uv[i], uv[i + 1]], isl, inside)


def loft(part, rings, weights, density=105, caps=(False, False), share=None):
    """Skin a list of equally sized point rings. The UV seam sits at point 0.
    share: islands (side, first cap, last cap) to reuse for repeated parts."""
    share = share or (None,) * 3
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
    isl = island(part, us[-1], vs[-1]) if share[0] is None else share[0]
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
        cap(ids[0], part, density, mid, share[1])
    if caps[1]:
        cap(ids[-1], part, density, mid, share[2])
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
    "hips": (0, .005, .95), "spine": (0, .010, 1.045), "chest": (0, .012, 1.175),
    "neck": (0, .015, 1.415), "head": (0, -.005, 1.500), "headtop": (0, -.005, 1.715),
    "clav": (.025, .010, 1.385), "shoulder": (.162, .008, 1.365), "elbow": (.312, .016, 1.150),
    "wrist": (.440, -.020, .958), "knuckle": (.486, -.032, .886), "fingertip": (.524, -.042, .80),
    "hip": (.094, .004, .92), "knee": (.112, -.012, .505), "ankle": (.120, .022, .095),
    "toe": (.142, -.125, .04),
}
J = {k: Vector(v) for k, v in J.items()}
DZ = -.035               # the head is authored at the enemies' height, then lowered

# --- torso: a fitted white tee; collar and webbing straps are painted
TOR = [(1.448, .054, -.054, .066), (1.418, .104, -.074, .094), (1.368, .158, -.102, .114), (1.292, .170, -.138, .120),
       (1.232, .156, -.130, .110), (1.155, .138, -.104, .096), (1.080, .136, -.100, .094), (.985, .160, -.114, .114)]
loft("torso", [body_ring(*r) for r in TOR],
     [{"chest": .7, "neck": .3}, {"chest": 1}, {"chest": 1}, {"chest": 1}, {"chest": .75, "spine": .25},
      {"spine": .8, "chest": .2}, {"spine": .75, "hips": .25}, {"hips": .85, "spine": .15}], density=104)


def surf_y(x, z, back=False):
    """Depth of the shirt at (x, z), to seat straps' hardware on it."""
    zs = [r[0] for r in TOR][::-1]
    w, d = np.interp(z, zs, [r[1] for r in TOR][::-1]), np.interp(z, zs, [r[3 if back else 2] for r in TOR][::-1])
    return d * (1 - min(abs(x) / w, 1) ** 2.5) ** .4


def box(part, c, hx, hy, hz, weights, density=105, share=None):
    c, hx, hy, hz = (Vector(v) for v in (c, hx, hy, hz))
    ring = lambda k: [c + hy + hx + hz * k, c + hy - hx + hz * k, c - hy - hx + hz * k, c - hy + hx + hz * k]
    loft(part, [ring(1), ring(-1)], [weights] * 2, density=density, caps=(True, True), share=share)


TW = [(1.292, 1, 0, 0), (1.232, .75, .25, 0), (1.155, .2, .8, 0), (1.080, 0, .75, .25), (.985, 0, .15, .85)]       # chest, spine, hips by height


def torso_w(z):
    q = [np.interp(z, [w[0] for w in TW][::-1], [w[k] for w in TW][::-1]) for k in (1, 2, 3)]
    return {n: float(v) for n, v in zip(("chest", "spine", "hips"), q) if v > 0}


# webbing braces: ribbons from the belt over the shoulders, closing up behind under the sheath
SB = [island("strap", 8, 78), None, None]
for s in (1, -1):
    path = [(.070 + .022 * min((z - 1.01) / .19, 1), z, False) for z in (1.010, 1.080, 1.155, 1.210, 1.260, 1.310, 1.360, 1.400)] + [(.086, 1.4385, None)] \
        + [(x, z, True) for x, z in ((.088, 1.400), (.078, 1.340), (.062, 1.260), (.046, 1.170), (.036, 1.080), (.030, 1.010))]
    P3 = [Vector((s * x, .012 if b is None else surf_y(x, z, b), z)) for x, z, b in path]
    rings = []
    for i, p in enumerate(P3):
        t = (P3[min(i + 1, len(P3) - 1)] - P3[max(i - 1, 0)]).normalized(); x, z, b = path[i]
        if b is None: n = Vector((s * .35, 0, 1))
        else:
            e = .006; n = Vector((-s * (surf_y(x + e, z, b) - surf_y(x - e, z, b)) / (2 * e), 1, 0)) * (1 if b else -1)      # out of the shirt
        n = (n - t * n.dot(t)).normalized(); w = t.cross(n) * .0155
        rings.append([p - n * .004 + w, p + n * .0065 + w, p + n * .0065 - w, p - n * .004 - w])
    loft("strap", rings, [torso_w(z) for _, z, _ in path], density=100, share=SB)
BK = [island("strapbuckle", 18, 5), island("strapbuckle", 5, 3), island("strapbuckle", 5, 3)]
for s in (1, -1):          # the plastic buckles on her straps, as in the portrait
    box("strapbuckle", (s * .092, surf_y(.092, 1.350) - .009, 1.350), Matrix.Rotation(.45 * s, 3, "Z") @ Vector((.019, 0, 0)), (0, .008, .003),
        (0, -.006, .021), {"chest": 1}, density=110, share=BK)

# --- belt, buckle, magazine pouches, seat of the trousers
loft("belt", [body_ring(z, .160 + o, -.114 - o, .114 + o) for z, o in ((1.020, -.006), (1.016, .008), (.976, .010), (.972, .004))], [{"hips": .9, "spine": .1}] * 4, density=88)
box("buckle", (0, -.128, .996), (.024, 0, 0), (0, .006, 0), (0, 0, .018), {"hips": 1}, density=110)
PO = [island("pouch", 20, 12), island("pouch", 7, 4), island("pouch", 7, 4)]
for x, y, a in ((.122, -.098, 38), (.166, -.040, 72)):
    q = Matrix.Rotation(math.radians(a), 3, "Z")
    box("pouch", (x, y, .955), q @ Vector((.028, 0, 0)), q @ Vector((0, .016, 0)), (0, 0, .054), {"hips": 1}, density=105, share=PO)
loft("pelvis", [body_ring(*r, segs=8) for r in
     [(1.010, .150, -.106, .104), (.945, .174, -.114, .130), (.865, .184, -.114, .140), (.800, .092, -.062, .088)]],
     [{"hips": 1}] * 4, caps=(False, True), density=96)

# --- neck
tube("neck", [(0, .018, 1.395), (0, .012, 1.450), (0, .002, 1.520)], [(.052, .058), (.044, .045), (.045, .044)],
     [{"chest": .8, "neck": .2}, {"neck": 1}, {"head": 1}], segs=8, density=108)

# --- head
ANG = [180, -140, -100, -60, -28, 0, 28, 60, 100, 140]


def head_ring(z, w, front, back, nose=0, socket=0, mid=-.005):
    pts = []
    for d in ANG:
        a = math.radians(d)
        r = (mid - front) if abs(d) < 90 else (back - mid)
        y = mid - r * (abs(math.cos(a)) ** .75) * math.copysign(1, math.cos(a))
        if d == 0: y -= nose
        if abs(d) == 28: y += socket
        pts.append(Vector((w * math.copysign(abs(math.sin(a)) ** .85, math.sin(a)), y, z + DZ)))
    return pts


jaw = lambda f: [{"jaw": f, "head": 1 - f} if abs(d) <= 60 else {"head": 1} for d in ANG]
hd = [head_ring(1.508, .032, -.076, .036), head_ring(1.518, .043, -.099, .050, nose=.003),
      head_ring(1.538, .057, -.101, .066, nose=.003), head_ring(1.553, .064, -.102, .076, nose=.003),
      head_ring(1.571, .070, -.103, .084, nose=.004), head_ring(1.588, .074, -.103, .090, nose=.018),
      head_ring(1.624, .076, -.103, .096, nose=.008, socket=.008), head_ring(1.645, .077, -.107, .100, nose=.002),
      head_ring(1.690, .075, -.097, .102), head_ring(1.727, .052, -.058, .080)]
loft("head", hd, [jaw(1), jaw(1), jaw(1), jaw(.45)] + [{"head": 1}] * 6, density=250, caps=(True, True))
for s in (1, -1):
    c = Vector((s * .074, .008, 1.612 + DZ))
    ids = add_ring([c + Vector(p) for p in [(0, -.012, .018), (s * .015, .012, .022), (s * .010, .008, -.020), (0, -.008, -.022), (0, .016, .0)]], {"head": 1})
    isl = island("ear", 7, 9)
    add_face([ids[0], ids[1], ids[2], ids[3]], [(0, 9), (6, 9), (5, 0), (1, 0)], isl, c + Vector((-s * .03, .02, 0)))
    add_face([ids[1], ids[2], ids[4]], [(6, 9), (5, 0), (7, 5)], isl, c + Vector((0, -.05, 0)))

# --- shaggy, layered hair: flat tapering locks that follow the skull, then hang free
HC = Vector((0, .000, 1.628 + DZ))
HR_ = Vector((.082, .106, .108))
rng = np.random.default_rng(23)
LOCK = [island("lock", 10, 26) for _ in range(3)]
BANG = island("bang", 5, 14)


def lock_w(p):
    k = min(max((1.545 - p.z) / .16, 0), 1)
    return {"head": 1} if k == 0 else {"head": max(1 - 2 * k, 0), "hair1": 1 - abs(2 * k - 1), "hair2": max(2 * k - 1, 0)}


def lock(pts, ws, thick, isl, uw, uh):
    """Flat strand: diamond cross-section, wide across the skull. pts: list of (point, outward normal)."""
    rs, n = [], len(pts) - 1
    for i, (p, out_) in enumerate(pts[:-1]):
        tn = (pts[i + 1][0] - pts[max(i - 1, 0)][0]).normalized()
        o = (out_ - tn * out_.dot(tn)).normalized(); s = tn.cross(o)
        rs.append(add_ring([p + s * ws[i], p + o * thick, p - s * ws[i], p - o * thick * .6], lock_w(p)))
    tip = add_ring([pts[-1][0]], lock_w(pts[-1][0]))[0]
    f4, fv = uw / 4, uh / n
    for i in range(n):
        mid = (pts[i][0] + pts[i + 1][0]) / 2
        for k in range(4):
            k2 = (k + 1) % 4; u0, u1 = f4 * k, f4 * (k + 1)
            if i < n - 1: add_face([rs[i][k], rs[i][k2], rs[i + 1][k2], rs[i + 1][k]], [(u0, fv * i), (u1, fv * i), (u1, fv * (i + 1)), (u0, fv * (i + 1))], isl, mid)
            else: add_face([rs[i][k], rs[i][k2], tip], [(u0, fv * i), (u1, fv * i), ((u0 + u1) / 2, uh)], isl, pts[i][0])


def on_skull(az, th, lift):
    sa, ca, st, ct = math.sin(az), math.cos(az), math.sin(th), math.cos(th)
    n = Vector((st * sa, -st * ca, ct))
    return HC + Vector((HR_.x * n.x, HR_.y * n.y, HR_.z * n.z)) * lift, n


for layer, (azs, t0, end, vary, lift, w) in enumerate((
        ((76, 98, 120, 142, 164, 180), 62, 1.352, .022, 1.01, .029),              # under layer, down to her shoulders
        ((62, 84, 107, 131, 155, 178), 30, 1.405, .035, 1.07, .030),              # middle
        ((52, 73, 95, 119, 144, 168), 5, 1.475, .045, 1.13, .031))):              # top layer from the parting, feathered out
    for i, az in enumerate(azs):
        for s in ((1, -1) if az < 175 else (1,)):
            a = math.radians(az + rng.uniform(-7, 7)) * s; z1 = end + rng.uniform(-vary, vary)
            ths = [math.radians(t0 + (98 - t0) * k) for k in ((0, .5, 1) if layer < 2 else (0, .32, .66, 1))]
            pts = [on_skull(a, th, lift + .05 * layer * math.sin(k * 1.1)) for k, th in enumerate(ths)]
            p, n = pts[-1]; n = Vector((n.x, n.y, 0)).normalized(); side = Vector((-n.y, n.x, 0)) * rng.uniform(-.022, .022)
            kick_ = rng.uniform(.010, .030) + .016 * layer
            pts += [(Vector((p.x, p.y, p.z * .45 + z1 * .55)) + n * (.008 + .005 * layer) + side * .3, n), (Vector((p.x, p.y, z1)) + n * kick_ + side, n)]
            lock(pts, (w * .5, w * .95, w, w * .9, w * .62)[-len(pts) + 1:] if layer == 2 else (w * .62, w, w * .95, w * .66), .012, LOCK[int(rng.integers(3))], 10, 26)
for s, x0, x1, z1 in ((1, .016, .046, 1.632), (-1, .014, .036, 1.628), (1, .030, .066, 1.600), (-1, .028, .064, 1.590), (-1, .006, .017, 1.640)):      # loose fringe
    f_ = lambda x, z, o: Vector((s * x, -.110 * (1 - (x / .086) ** 2) ** .5 - o, z + DZ))
    n = Vector((s * .3, -1, .2)).normalized()
    lock([(f_(x0, 1.718, -.020), n), (f_(x0 * .5 + x1 * .5, 1.688, .008), n), (f_(x1, 1.655, .010), n), (f_(x1 + .003, z1, .003), n)], (.010, .0105, .007), .004, BANG, 5, 14)

def spike(part, isl, pts, radii, weights, uvw, uvh):
    """Three-sided tapering strand through pts, ending in a point. Islands are shared to save atlas space."""
    pts = [Vector(p) for p in pts]; n = len(pts) - 1
    rs, prev_ = [], None
    for i, p in enumerate(pts[:-1]):
        tn = (pts[i + 1] - p).normalized()
        u = tn.cross(Vector((.31, .22, .92))).normalized() if prev_ is None else (prev_ - tn * prev_.dot(tn)).normalized()
        prev_ = u; v = tn.cross(u)
        rs.append(add_ring([p + (u * math.cos(b) + v * math.sin(b)) * radii[i] for b in (0, 2.094, 4.189)], weights))
    tip = add_ring([pts[-1]], weights)[0]
    fu, fv = uvw / 3, uvh / n
    for i in range(n):
        mid = (pts[i] + pts[i + 1]) / 2
        for k in range(3):
            k2 = (k + 1) % 3
            if i < n - 1: add_face([rs[i][k], rs[i][k2], rs[i + 1][k2], rs[i + 1][k]],
                                   [(fu * k, fv * i), (fu * k + fu, fv * i), (fu * k + fu, fv * (i + 1)), (fu * k, fv * (i + 1))], isl, mid)
            else: add_face([rs[i][k], rs[i][k2], tip], [(fu * k, fv * i), (fu * k + fu, fv * i), (fu * k + fu / 2, uvh)], isl, pts[i])


# --- hands, closed round a grip: fingers wrap a bar this far along and out of the palm
BAR = {"R": (.0720, .0330), "L": (.0720, .0400)}       # the left hand cups a wider fore-end


def hand_axes(s):
    """Rest frame of a hand as columns: wrist to knuckles, thumb side, out of the palm."""
    m = 1 if s == "L" else -1
    d = (J["knuckle"] - J["wrist"]).normalized(); d = Vector((d.x * m, d.y, d.z))
    f = Vector((0, -1, 0)); f = (f - d * f.dot(d)).normalized()
    return Matrix((d, f, d.cross(f) * m)).transposed()


FI = [island("finger", 9, 17), None, island("finger", 2, 2)]
for sfx, m in ((".L", 1), (".R", -1)):
    S = lambda p: Vector((p[0] * m, p[1], p[2]))
    P_ = {k: S(v) for k, v in J.items()}
    up, fo, ha, fi, cl = ("upper_arm" + sfx, "forearm" + sfx, "hand" + sfx, "fingers" + sfx, "shoulder" + sfx)
    th, sh, ft = "thigh" + sfx, "shin" + sfx, "foot" + sfx
    A = lambda a, b, t: P_[a].lerp(P_[b], t)

    # short sleeve
    tube("sleeve" + sfx, [S((.092, .008, 1.362)), S((.150, .008, 1.364)), S((.184, .009, 1.342)), A("shoulder", "elbow", .30), A("shoulder", "elbow", .52), A("shoulder", "elbow", .53)],
         [(.066, .044), (.074, .056), (.074, .062), (.068, .062), (.065, .060), (.052, .048)],
         [{"chest": .6, cl: .4}, {cl: .5, up: .5}, {cl: .15, up: .85}, {up: 1}, {up: 1}, {up: 1}], segs=7, density=100)
    # lean, trained arm
    tube("arm" + sfx, [A("shoulder", "elbow", .32), A("shoulder", "elbow", .56), A("shoulder", "elbow", .86), P_["elbow"],
                       A("elbow", "wrist", .16), A("elbow", "wrist", .38), A("elbow", "wrist", .97)],
         [(.054, .050), (.052, .047), (.040, .039), (.038, .039), (.045, .042), (.045, .040), (.027, .023)],
         [{up: 1}, {up: 1}, {up: .85, fo: .15}, {up: .5, fo: .5}, {up: .15, fo: .85}, {fo: 1}, {fo: .5, ha: .5}], segs=7, density=96)
    HM = hand_axes(sfx[1])
    H_ = lambda d, f, p: P_["wrist"] + HM @ Vector((d, f, p))
    ring = lambda d, f0, f1, p0, p1: [H_(d, f0, p) if k else H_(d, f1, p) for k, p in ((1, p0), (0, p0), (0, p1), (1, p1))]
    # fingerless glove with a knitted cuff
    tube("cuff" + sfx, [A("elbow", "wrist", .84), A("elbow", "wrist", .86), A("elbow", "wrist", 1.04)], [(.029, .026), (.034, .030), (.034, .029)],
         [{fo: 1}, {fo: 1}, {fo: .4, ha: .6}], segs=6, density=95)
    loft("glove" + sfx, [ring(-.008, -.029, .029, -.022, .022), ring(.030, -.039, .038, -.025, .015), ring(.072, -.042, .040, -.024, .015), ring(.088, -.040, .036, -.013, .018)],
         [{fo: .4, ha: .6}, {ha: 1}, {ha: 1}, {ha: 1}], density=105, caps=(False, True))
    for i in range(4):
        o, L = (.030, .010, -.010, -.030)[i], (1, 1.03, 1, .94)[i]
        path = [(.077, -.012), (.101 * L, .012), (.097, .046), (.063, .058), (.051, .045)] if m < 0 else [(.077, -.012), (.106 * L, .012), (.108, .048), (.084, .072), (.066, .070)]
        rr = [(.0095, .0108)] * 4 + [(.0065, .0085)]
        rings = []
        for j, (d_, p_) in enumerate(path):
            a, b = path[max(j - 1, 0)], path[min(j + 1, 4)]
            t = Vector((b[0] - a[0], b[1] - a[1])).normalized(); n = Vector((t.y, -t.x))
            rings.append([H_(d_ + n.x * rr[j][0] * u, o + rr[j][1] * w, p_ + n.y * rr[j][0] * u) for u, w in ((1, 1), (1, -1), (-1, -1), (-1, 1))])
        loft("finger" + sfx, rings, [{ha: 1}] + [{fi: 1}] * 4, density=88, caps=(False, True), share=FI)
    tp = [(.014, .037, .007), (.043, .052, .024), (.076, .046, .050), (.088, .028, .064)] if m < 0 else [(.014, .037, .010), (.036, .056, .034), (.058, .058, .062), (.072, .050, .080)]
    tube("thumb" + sfx, [H_(*p) for p in tp], [(.0135, .0135), (.0125, .0125), (.011, .011), (.007, .008)], [{ha: 1}] * 4, segs=4,
         ref=HM.col[2], density=90, caps=(False, True))

    # cargo trousers, bloused over the boots
    tube("pants" + sfx, [S((.080, .008, .930)), S((.094, .006, .800)), S((.102, -.004, .660)), S((.109, -.012, .560)), S((.112, -.010, .495)),
                         S((.114, .004, .425)), S((.117, .020, .345)), S((.119, .023, .290)), S((.120, .023, .262))],
         [(.116, .090), (.112, .091), (.097, .088), (.083, .079), (.078, .075), (.075, .072), (.083, .075), (.076, .070), (.054, .051)],
         [{"hips": .6, th: .4}, {"hips": .12, th: .88}, {th: 1}, {th: .9, sh: .1}, {th: .5, sh: .5}, {th: .1, sh: .9}, {sh: 1}, {sh: 1}, {sh: 1}],
         segs=8, power=.92, density=92)
    box("cargo", S((.192, .004, .705)), S((.013, 0, .002)), (0, .047, 0), (0, 0, .058), {th: 1}, density=92)
    # combat boot
    tube("shaft" + sfx, [S((.119, .023, .300)), S((.119, .023, .285)), S((.120, .023, .175)), S((.120, .021, .082))], [(.055, .053), (.061, .058), (.057, .052), (.060, .050)],
         [{sh: 1}, {sh: 1}, {sh: .7, ft: .3}, {ft: 1}], segs=8, density=100)
    yaw = Matrix.Rotation(math.radians(8 * m), 3, "Z")
    R = lambda x, y, z: P_["ankle"] * 1 + yaw @ Vector((x * m, y, z)) - Vector((0, 0, P_["ankle"].z))
    tube("shoe" + sfx, [R(0, .070, .070), R(0, .040, .080), R(0, -.016, .080), R(.003, -.072, .070), R(.005, -.128, .064), R(.006, -.174, .048)],
         [(.036, .036), (.052, .046), (.050, .047), (.040, .051), (.036, .051), (.016, .037)], [{ft: 1}] * 6, segs=7, ref=(0, 0, 1),
         density=110, caps=(True, True))
    out = [(0, .087), (.038, .068), (.044, -.01), (.059, -.090), (.054, -.158), (.013, -.194), (-.036, -.173), (-.051, -.10), (-.044, -.01), (-.038, .068)]
    loft("sole", [[R(x * .96, y * .97, .038) for x, y in out], [R(x, y, 0) for x, y in out]], [{ft: 1}] * 2, density=90, caps=(True, True))

# --- sheath across her back, always there; the machete itself comes and goes
SH_D = Vector((.50, -.085, -.862)).normalized()            # where the sheathed blade points, leaning in towards her waist
SH_X = (Vector((0, 1, 0)) - SH_D * SH_D.y).normalized()
BACK = Matrix.Translation((-.128, .152, 1.462)) @ Matrix((SH_X, SH_D.cross(SH_X), SH_D)).transposed().to_4x4()
b_ = lambda x, y, z: BACK @ Vector((x, y, z))
loft("sheath", [[b_(t, e, z), b_(t, s, z), b_(-t, s, z), b_(-t, e, z)] for z, t, e, s in
     ((.085, .013, -.034, .030), (.30, .012, -.040, .034), (.47, .011, -.044, .034), (.56, .008, -.020, .030))],
     [{"chest": 1}, {"chest": 1}, {"chest": .75, "spine": .25}, {"chest": .5, "spine": .5}], density=88, caps=(True, True))

# ------------------------------------------------------------------ weapons
# Each is its own object, modelled in its own space with the origin in the middle of the grip, and hangs
# from its own bone. Replace the object under "gun" to change guns; the hands stay where they are.
NO = {}


def disc(part, ys_rs, segs=10, x=0, z=0, density=95, caps=(False, False), share=None):
    """Turned part around an axis parallel to Y: (y, radius) stations from the back forward."""
    loft(part, [[Vector((x + r * math.sin(2 * math.pi * k / segs), y, z - r * math.cos(2 * math.pi * k / segs))) for k in range(segs)] for y, r in ys_rs],
         [NO] * len(ys_rs), density=density, caps=caps, share=share)


def rod(part, pts, r, segs=6, density=90, caps=(True, True), flat=1):
    tube(part, pts, [(r, r * flat)] * len(pts), [NO] * len(pts), segs=segs, ref=(.13, -.41, .90), density=density, caps=caps)


def slab(part, rows, density=105, caps=(True, True)):
    """Chamfered bar along Y: rows of (y, bottom, top, half width)."""
    loft(part, [[Vector(p) for p in ((w * .5, y, a), (w, y, a + c), (w, y, b - c), (w * .5, y, b), (-w * .5, y, b), (-w, y, b - c), (-w, y, a + c), (-w * .5, y, a))]
                for y, a, b, w in rows for c in ((b - a) * .28,)], [NO] * len(rows), density=density, caps=caps)


# compact 9 mm submachine gun, 50 cm overall like the real ones without a shoulder stock; bore 80 mm above the grip
GUN_LEN, BORE, MUZ, SUPPORT = .500, .080, -.362, Vector((0, -.205, .062))
slab("gunbody", [(.138, .040, .100, .014), (.130, .030, .108, .019), (.106, .030, .108, .019), (.104, .044, .108, .017), (-.128, .044, .108, .017), (-.134, .050, .102, .014)])
slab("gunlower", [(.056, .024, .050, .013), (-.040, .024, .050, .013), (-.052, .020, .050, .014), (-.112, .014, .050, .014)])
slab("gunguard", [(-.130, .042, .092, .019), (-.140, .036, .094, .025), (-.262, .038, .094, .024), (-.272, .046, .090, .017)])
rod("gungrip", [(0, -.016, .040), (0, -.002, .000), (0, .022, -.078)], .0185, segs=6, flat=.80)
rod("gunmetal", [(0, -.018, .022), (0, -.030, -.004), (0, -.054, -.004), (0, -.062, .022)], .0035, segs=4)
loft("gunmag", [[Vector((x, y + o, z)) for x, y in ((.011, .019), (.011, -.019), (-.011, -.019), (-.011, .019))] for z, o in ((.030, -.090), (-.030, -.096), (-.090, -.110), (-.145, -.132))],
     [NO] * 4, density=100, caps=(False, True))
disc("gunmetal", [(-.262, .0085), (-.320, .0085), (-.322, .0125), (MUZ, .0125)], segs=7, z=BORE, caps=(False, True))
disc("gunmetal", [(-.120, .0095), (-.300, .0095)], segs=6, z=.106, caps=(True, True))
for a in range(8):          # hooded front sight
    p = [Vector((.013 * math.sin(math.pi * k / 4), -.302, .130 - .013 * math.cos(math.pi * k / 4))) for k in (a, a + 1)]
    if a == 0: RI = island("gunmetal", 8, 3)
    ids = add_ring([q_ + Vector((0, o, 0)) for q_ in p for o in (-.005, .005)], NO)
    add_face([ids[0], ids[1], ids[3], ids[2]], [(a, 0), (a, 3), (a + 1, 3), (a + 1, 0)], RI, Vector((0, -.302, .130)))
    cp = Vector((0, -.302, .130))
    ids = add_ring([cp + (q_ - cp) * .72 + Vector((0, o, 0)) for q_ in p for o in (-.005, .005)], NO)
    add_face([ids[0], ids[1], ids[3], ids[2]], [(a, 0), (a, 3), (a + 1, 3), (a + 1, 0)], RI, cp + (p[0] - cp) * 2 + (p[1] - cp) * 2)
box("gunmetal", (0, -.302, .114), (.004, 0, 0), (0, .005, 0), (0, 0, .006), NO, density=90)
loft("gunmetal", [[Vector((x, .060 + .013 * math.cos(math.pi * k / 4), .121 + .013 * math.sin(math.pi * k / 4))) for k in range(8)] for x in (.013, -.013)], [NO] * 2, density=80, caps=(True, True))

# machete: 46 cm of rusty blade, wooden handle. Blade along +Z, cutting edge to -Y
loft("mgrip", [[Vector((t, e, z)), Vector((t, s, z)), Vector((-t, s, z)), Vector((-t, e, z))] for z, t, e, s in
     ((-.072, .011, -.024, .016), (-.048, .010, -.017, .015), (.050, .011, -.017, .015), (.062, .013, -.021, .018))], [NO] * 4, density=100, caps=(True, True))
BLADE = [(.062, -.018, .017), (.20, -.023, .020), (.34, -.031, .024), (.43, -.036, .024), (.49, -.024, .022), (.522, .004, .016)]
loft("blade", [[Vector((0, s, z)), Vector((.0022, (e + s) / 2, z)), Vector((0, e, z)), Vector((-.0022, (e + s) / 2, z))] for z, e, s in BLADE], [NO] * 6, density=105, caps=(False, True))

# muzzle flash, modelled at its own origin and pointing down -Y
FL = [island("flame", 6, 14) for _ in range(2)]
for i in range(9):
    a = 2.4 * i; lean = (.25, .80, 1.35)[i % 3]; L = (.20, .14, .11)[i % 3] * rng.uniform(.85, 1.15); F0 = Vector((0, -1, 0))
    n = (F0 * math.cos(lean) + Vector((math.cos(a), 0, math.sin(a))) * math.sin(lean)).normalized()
    spike("flame", FL[i % 2], [n * .008, n * L * .38, n * L], (.018, .014), NO, 6, 14)
tube("flamecore", [(0, y, 0) for y in (0, -.020, -.055, -.090)], [(.018, .018), (.032, .032), (.026, .026), (.008, .008)], [NO] * 4, segs=6, ref=(0, 0, 1), density=80, caps=(True, True))

# where the weapons sit in the hands, in the hand's own frame (columns: along the hand, thumb side, out of the palm)
TILT = math.radians(16)                                   # pistol grips lean
GUN_HAND = Matrix(((0, 0, 1), (-math.cos(TILT), -math.sin(TILT), 0), (-math.sin(TILT), math.cos(TILT), 0)))      # right hand axes in gun space
_a, _r = math.radians(50), math.radians(-14)              # left palm under the fore-end, turned a little towards it
SUP_HAND = Matrix.Rotation(_r, 3, "Y") @ Matrix(((-math.cos(_a), math.sin(_a), 0), (-math.sin(_a), -math.cos(_a), 0), (0, 0, 1)))
_b = Vector((.37, .93, 0)).normalized()                   # the blade leaves the fist slightly forward of the thumb
MAC_HAND = Matrix((Vector((0, 0, 1)), Vector((-_b.y, _b.x, 0)), _b)).transposed()      # machete axes in the right hand's frame
if MAC_HAND.determinant() > 0:      # the right hand's frame is mirrored, so this one has to be too
    MAC_HAND.col[0] = -MAC_HAND.col[0]
GRIP_R = Vector((-J["wrist"].x, J["wrist"].y, J["wrist"].z)) + hand_axes("R") @ Vector((BAR["R"][0], 0, BAR["R"][1]))
GUN0 = Matrix.Translation(GRIP_R) @ (hand_axes("R") @ GUN_HAND.transposed()).to_4x4()
MAC0 = Matrix.Translation(GRIP_R) @ (hand_axes("R") @ MAC_HAND).to_4x4()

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
    "skin": hexc("2e140c 5a2b1a 8a4a2c b46a40 d28a58 e8a878 f9cda2"),
    "lip": hexc("2c0d0b 501a15 742c23 964136 b05748 c97a66 e2a794"),
    "white": hexc("3c3a40 636168 8d8b90 b2b0b2 d0cecb e7e5df fbfaf4"),
    "green": hexc("0d1009 1a1f12 2a321c 3e4829 56623a 748153 9ea77c"),
    "web": hexc("0a0a0b 161617 232324 333233 474544 615d5a 86807a"),
    "boot": hexc("0a0706 18100c 281b14 3c2a1f 54402f 755b45 a08466"),
    "rubber": hexc("0b0808 17110f 241b18 342823 463730 5a4940 716052"),
    "gun": hexc("0b0b0e 17181d 25272e 383b45 535762 797d88 b3b5bb"),
    "steel": hexc("25262b 41444b 62666e 858a91 a9adb1 cccfd0 eef0ee"),
    "rust": hexc("1c0c06 3a190b 5f2a10 8a4117 ad5a22 c87a3a dda468"),
    "wood": hexc("1a0c06 361a0c 562c15 784121 995a32 b97a4c d6a072"),
    "hair": hexc("0b0605 180d0a 2a1711 40241a 5c3422 8a4b26 c8742f"),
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


is_ = lambda *n: np.isin(base, n)
ax = np.abs(X)

# ---- skin
SK = is_("arm", "finger", "thumb", "neck")
sh[SK] = (.60 + .16 * nz - .08 * ny + .12 * (noise(pos, (26,) * 3, 1) - .5) + .05 * (noise(pos, (90,) * 3, 2) - .5))[SK]
ARM = is_("arm")
def along(a, b):
    a, b = np.array(J[a][:]), np.array(J[b][:])
    q = np.stack([ax, Y, Z], -1) - a; d = b - a
    return (q @ d) / (d @ d)
tu, tf = along("shoulder", "elbow"), along("elbow", "wrist")
sh[ARM & (tf < 0) & front & (np.abs(tu - .66) < .12)] += .10
sh[ARM & (np.abs(tf - .26) < .13) & (np.abs(Y + .002) < .025)] += .08
sh[ARM & (tu < .60)] -= .16                                                       # shade under the sleeve
sh[ARM & (noise(pos, (20, 20, 14), 63) > .84)] -= .14                             # grime
sh[is_("neck")] -= .16
sh[is_("neck") & (np.abs(ax - .022 - .3 * (Z - 1.42)) < .005) & front] += .12
sh[is_("finger") & ((np.abs(lv - lh * .28) < .7) | (np.abs(lv - lh * .62) < .7))] -= .14
put(is_("finger") & (lv < lh * .36), "web", .46)                                  # the gloves stop at the first knuckle
put(is_("thumb") & (lv < lh * .45), "web", .46)
GL = is_("glove", "cuff")
put(GL, "web", .48 + .18 * nz - .08 * ny + .30 * (noise(pos, (34,) * 3, 65) - .5))
put(is_("cuff"), "web", .52 + .16 * (np.floor(lu) % 2))
sh[is_("cuff") & (to_end < 1.5)] -= .20

# ---- white tee: clean light folds, a little dirt
TO = base == "torso"
SH = is_("torso", "sleeve")
folds = noise(pos, (16, 16, 6), 11) - .5
put(SH, "white", .76 + .13 * nz - .07 * ny + .30 * folds + .06 * (noise(pos, (80,) * 3, 12) - .5))
sh[SH & (np.abs(noise(pos, (12, 12, 20), 14) - .5) < .040) & (Z < 1.20)] -= .16
chest_ = TO & front
sh[chest_] -= (.22 * np.exp(-((Z - 1.210 - .10 * np.abs(ax - .075)) / .012) ** 2) * (ax < .135))[chest_]
sh[chest_ & (ax < .008) & (Z > 1.22) & (Z < 1.33)] -= .08
sh[TO] -= (.18 * np.clip((ax - .108) / .05, 0, 1))[TO]
sh[TO & (Z < 1.045)] -= .12                                                       # tucked in
SLV = base == "sleeve"
sh[SLV & (np.abs(to_end - 5) < .7)] -= .22
sh[SH & (noise(pos, (15, 15, 12), 31) > .86)] -= .20
neckl = np.where(ny < .05, 1.392 + .30 * ax, 1.430)
put(TO & (Z > neckl), "skin", .56)
sh[TO & (Z > neckl) & front & (np.abs(Z - 1.405 - .16 * ax) < .005)] += .14
sh[TO & (np.abs(Z - neckl + .006) < .005)] -= .24                                 # ribbed collar
sh[TO & (np.abs(Z - neckl + .014) < .003)] += .10
fr_t = ny < .05
sc = np.where(fr_t, .070 + .022 * np.clip((Z - 1.01) / .19, 0, 1), np.interp(Z, (1.01, 1.08, 1.17, 1.26, 1.34, 1.40), (.030, .036, .046, .062, .078, .088)))
sh[TO & (np.abs(np.abs(ax - sc) - .018) < .005) & (Z < 1.40)] -= .16                              # shadow along the braces
STR = base == "strap"
put(STR, "web", .50 + .12 * nz + .12 * (np.floor(lv / 1.5) % 2))
sh[STR & (np.abs(lu % 4 - 2) > 1.3)] -= .12
put(is_("strapbuckle"), "web", .70 + .16 * nz)
put(is_("strapbuckle") & front & (np.abs(Z - 1.350) < .008) & (np.abs(ax - .092) < .010), "web", .22)

# ---- belt and pouches
put(is_("belt"), "web", .50 + .14 * (np.floor(lu / 2) % 2) + .10 * nz)
put(is_("buckle"), "steel", .56); put(is_("buckle") & front & (ax < .013) & (np.abs(Z - .996) < .008), "web", .30)
PC = is_("pouch")
put(PC, "green", .44 + .16 * nz + .24 * (noise(pos, (40,) * 3, 35) - .5))
sh[PC & (np.abs(Z - .975) < .005)] -= .26
put(PC & (np.abs(Z - .966) < .006) & (np.abs(lu - 2.6) < 1.2), "steel", .50)

# ---- army green cargos
LG = base == "pants"; PV = base == "pelvis"; CG = base == "cargo"
DN = LG | PV | CG
put(DN, "green", .54 + .16 * nz - .08 * ny + .40 * (noise(pos, (16, 16, 9), 41) - .5) + .12 * (noise(pos, (85,) * 3, 42) - .5))
sh[LG & front] += (.12 * np.exp(-((Z - .70) / .08) ** 2) + .16 * np.exp(-((Z - .505) / .035) ** 2) - .10 * np.exp(-((Z - .445) / .012) ** 2))[LG & front]
sh[LG & front & (np.abs(np.maximum(np.abs(ax - .112) / .052, np.abs(Z - .515) / .072) - .95) < .06)] -= .18            # knee patches
sh[LG & (np.abs(noise(pos, (12, 12, 24), 43) - .5) < .040) & (Z < .44)] -= .16
sh[LG & (np.abs(np.abs(nx) - .98) < .02) & (np.abs(Y - .004) < .006)] -= .16
sh[LG & (Z < .290)] -= .16
sh[PV & front & (ax < .007)] -= .20
sh[PV & front & (np.abs(Z - (.90 + .7 * (ax - .10))) < .006) & (ax > .080)] -= .20
sh[PV & (ny > .2) & (ax < .008)] -= .20
sh[PV & (ny > .2) & (np.abs(np.maximum(np.abs(ax - .082) / .044, np.abs(Z - .895) / .038) - .95) < .10)] -= .16
sh[CG & (np.abs(Z - .737) < .006)] -= .28
put(CG & (np.abs(Z - .722) < .006) & (np.abs(np.abs(Y - .004) - .028) < .007), "web", .40)
put(DN & (noise(pos, (17, 17, 13), 46) > .88), "boot", .44)                       # mud
put(LG & (Z < .42) & (noise(pos, (20, 20, 14), 47) > .78), "boot", .52)

# ---- boots: black-brown leather with army green canvas sides
BT = is_("shaft", "shoe")
yo = Y - J["ankle"].y
put(BT, "boot", .50 + .20 * nz - .06 * ny + .22 * (noise(pos, (34,) * 3, 81) - .5))
put((base == "shaft") & (np.abs(nx) > .35) & (Z > .135) & (Z < .280), "green", .46 + .16 * (noise(pos, (30,) * 3, 82) - .5))
top_ = (base == "shoe") & (nz > .35)
tongue = (top_ & (yo < .0) & (yo > -.100) & (np.abs(ax - .124 + .15 * yo) < .022)) | ((base == "shaft") & (ny < -.80))
sh[tongue] -= .18
lace = np.where(base == "shoe", np.floor((yo + .3) / .0125) % 2 < 1, np.floor(Z / .0135) % 2 < 1)
put(tongue & lace, "web", .74)
sh[(base == "shoe") & (np.abs(yo + .112) < .006)] -= .24
sh[(base == "shoe") & top_ & (yo < -.122)] += .18
sh[(base == "shoe") & (yo > .036) & (np.abs(Z - .080) < .006)] -= .20
sh[(base == "shaft") & (Z > .284)] -= .12
SL = is_("sole")
put(SL, "rubber", .52)
sh[SL & (Z > .028)] += .20
sh[SL & (Z < .018) & (np.floor((yo + ax) / .017) % 2 < 1)] = .10
tread = SL & (nz < -.8)
put(tread, "rubber", np.where((np.floor(yo / .021) + np.floor(ax / .025)) % 2 < 1, .16, .50))

# ---- sheath
ST = base == "sheath"
put(ST, "web", .44 + .12 * ny + .26 * (noise(pos, (26,) * 3, 36) - .5))
sh[ST & ((lv < 1.5) | (np.abs(lv - 14) < 1))] += .20
put(ST & (to_end < 6), "boot", .46)

# ---- weapons, painted in their own space
wearg = .22 * (noise(pos, (42,) * 3, 21) - .5) + .12 * (noise(pos, (110,) * 3, 22) - .5)
GN = is_("gunbody", "gunlower", "gunguard", "gungrip", "gunmetal", "gunmag")
put(GN, "gun", .44 + .22 * nz + wearg)
GB = base == "gunbody"
sh[GB & ((np.abs(Z - .092) < .003) | (np.abs(Y - .105) < .004))] -= .22
sh[GB & (np.abs(np.abs(nz) - .7) < .25)] += .10
put(GB & (nx < -.5) & (np.abs(Z - .080) < .008) & (Y < -.040) & (Y > -.095), "gun", .10)       # ejection port on her right
put(GB & (np.abs(nx) > .5) & (np.abs(Z - .062) < .005) & ((np.abs(Y - .036) < .005) | (np.abs(Y - .088) < .005)), "steel", .60)
put(GN & (noise(pos, (50,) * 3, 23) > .90), "rust", .50)                          # worn bronze edges, as on the sprite
sh[is_("gunguard") & (np.floor(Y / .012) % 2 < 1) & (np.abs(nx) > .4)] -= .18
put(is_("gungrip"), "web", .40 + .16 * nz + .14 * (np.floor(Z / .008) % 2))
sh[is_("gunmag") & (np.abs(np.abs(lu / 8 % 2 - 1) - .5) < .2)] -= .10
sh[is_("gunmag") & (to_end < 2)] += .16
put(is_("mgrip"), "wood", .52 + .14 * (noise(pos, (60, 60, 12), 91) - .5) - .10 * (np.abs(Z) > .066))
put(is_("mgrip") & (np.abs(nx) > .6) & (np.abs(Y + .001) < .005) & ((np.abs(Z - .032) < .006) | (np.abs(Z + .034) < .006)), "steel", .66)
BLD = base == "blade"
zs_ = [p[0] for p in BLADE]; eH, sH = np.interp(Z, zs_, [p[1] for p in BLADE]), np.interp(Z, zs_, [p[2] for p in BLADE])
v_ = (Y - sH) / np.minimum(eH - sH, -1e-3)
put(BLD, "steel", .54 + .20 * (noise(pos, (30, 30, 22), 92) - .5))
put(BLD & (noise(pos, (40, 40, 26), 93) + .10 * (noise(pos, (120,) * 3, 94) - .5) > .60) & (v_ < .80), "rust", .52 + .5 * (noise(pos, (60,) * 3, 95) - .5))
put(BLD & (v_ > .80), "steel", .88)
sh[BLD & (v_ < .14)] -= .18

# ---- head (ZH: height before the head was lowered)
ZH = Z - DZ
HD = base == "head"
fr = HD & (Y < -.02)
sh[HD] = (.64 + .10 * nz - .08 * ny + .06 * (noise(pos, (24,) * 3, 71) - .5))[HD]
sh[fr & (ax > .050)] -= .12                                                       # the face turns away
sh[fr & (np.abs(ax - .048) < .012) & (np.abs(ZH - 1.572 - .7 * (ax - .048)) < .007)] -= .11      # cheekbones
sh[fr & (np.abs(ax - .044) < .013) & (np.abs(ZH - 1.599) < .005)] += .10
sh[fr & (ax < .0045) & (ZH > 1.588) & (ZH < 1.638)] += .12
sh[fr & (ax > .007) & (ax < .0125) & (ZH > 1.586) & (ZH < 1.625)] -= .10
sh[fr & (np.abs(ax - .0065) < .0040) & (np.abs(ZH - 1.5825) < .0025)] = .22
low_ = HD & (Y < .02) & (ZH < 1.585) & (ZH > 1.512); sh[low_] = np.clip(sh[low_] + .06, .56, .76)      # clean lower face
sh[fr & (ZH < 1.522)] -= .12
sh[fr & (ZH > 1.556) & (ZH < 1.588) & (ax < .055)] += .07        # this strip faces down, so lift it
sh[fr & (((ax - .031) / .021) ** 2 + ((ZH - 1.6235) / .0115) ** 2 < 1)] -= .20                    # soft sockets
brow = fr & (np.abs(ZH - (1.6375 + .34 * (ax - .012) - 5 * np.clip(ax - .040, 0, 1) ** 1.6)) < .0034) & (ax > .010) & (ax < .054)
put(brow, "hair", .10)
sh[fr & (np.abs(ax - .0055) < .0025) & (np.abs(ZH - 1.642) < .006)] -= .12
lz = ZH - 1.5525
lips = fr & ((X / .0245) ** 2 + (lz / .0098) ** 2 < 1) & ~((ax < .003) & (lz > .0068))
put(lips, "lip", np.where(lz > 0, .48, .66)); put(lips & (np.abs(lz - .0008) < .0019), "lip", .12)
put(fr & (np.abs(ax - .0255) < .0022) & (np.abs(lz) < .0022), "skin", .34)
sh[fr & (np.abs(lz + .0135) < .0022) & (ax < .012)] -= .14
put(fr & (np.hypot((X - .050) / 1.6, ZH - 1.588 - .5 * (X - .050)) < .0036), "lip", .22)          # scratch on her left cheek
hairline = np.where(Y < -.02, 1.684 - .75 * np.clip(ax - .034, 0, 1), np.where(Y < .022, 1.622, 1.560))
HRR = HD & (ZH > hairline)
put(HRR, "hair", .26 + .20 * (noise(pos, (90, 90, 20), 77) - .5))
LK = is_("lock", "bang")
sheen = np.exp(-((lv / np.maximum(lh, 1) - .34) / .13) ** 2)
tone = np.array([i for i in range(len(ISL))] + [0])[own] % 3                 # each of the shared strands gets its own tone
put(LK, "hair", .30 + .07 * tone + .26 * sheen + .30 * (noise(np.dstack([lu, lv, tone]), (.75, .05, 1), 78) - .5))
sh[LK & (lv > .84 * lh)] += .14
sh[base == "bang"] -= .16
sh[base == "ear"] -= .10

# human eyes: dark lash line, white, brown iris, catch-light
ez = ZH - 1.6215 - .20 * (ax - .031)
er = ((ax - .031) / .0150) ** 2 + (ez / .0062) ** 2
eye = fr & (er < 1)
lash = fr & (er >= 1) & (((ax - .0315) / .0190) ** 2 + ((ez - .0018) / .0092) ** 2 < 1) & (ez > .0005)
iris = eye & (np.hypot(ax - .0305, (ez + .0002) * 1.0) < .0056)

# shade -> indexed ramp with ordered dither, like a hand-indexed skin
bayer = np.array([[0, 2], [3, 1]]) / 4 - .375
d2 = bayer[gy.astype(int) % 2, gx.astype(int) % 2]
idx = np.clip(np.floor(np.clip(sh, 0, .999) * 7 + d2 * .55), 0, 6).astype(int)
rgb = np.stack([RAMP[m] for m in MATS])[mat, idx]
rgb[lash] = (.055, .025, .02); rgb[eye] = (.90, .86, .80); rgb[iris] = (.26, .115, .045)
rgb[iris & (ez > .0012) & (np.abs(X - np.sign(X) * .0305 - .0022) < .0018)] = (1, .95, .85)
# muzzle flash: white-hot at the root, yellow, then orange tips. Nothing else on her glows.
FM, FC = base == "flame", base == "flamecore"
for m, a, b in ((FM & (lv < 5), (1, .96, .75), (1.0, .82, .36)), (FM & (lv >= 5) & (lv < 10), (1, .76, .16), (1.0, .40, .03)),
                (FM & (lv >= 10), (1, .42, .06), (.80, .13, .01)), (FC, (1, 1, .9), (1.0, .92, .60))):
    rgb[m], glow[m] = a, b
rgb[own < 0] = (.17, .08, .07)


def image(name, a):
    im = bpy.data.images.new(name, TEX, TEX, alpha=True)
    im.pixels.foreach_set(a.astype(np.float32).ravel())
    im.filepath_raw = os.path.join(HERE, name.lower() + ".png"); im.file_format = "PNG"
    im.save(); im.pack()
    return im

img = image("Survivor_Color", np.dstack([rgb, alpha]))
img_e = image("Survivor_Glow", np.dstack([glow, np.ones((TEX, TEX))]))

# ------------------------------------------------------------------ Blender objects
scn = bpy.data.scenes.new(SCENE)
if bpy.context.window: bpy.context.window.scene = scn
cchar = bpy.data.collections.new("Survivor_Character"); scn.collection.children.link(cchar)
cprev = bpy.data.collections.new("Survivor_Preview"); scn.collection.children.link(cprev)


def mesh_from(name, prefixes=None, skip=()):
    """Mesh from the faces whose part name starts with one of the prefixes (or with none of skip)."""
    fs = [f for f in F if (ISL[f[2]]["part"].startswith(prefixes) if prefixes else not ISL[f[2]]["part"].startswith(skip))]
    used = sorted({i for f in fs for i in f[0]}); new = {i: k for k, i in enumerate(used)}
    me = bpy.data.meshes.new(name)
    me.from_pydata([V[i][:] for i in used], [], [[new[i] for i in f[0]] for f in fs])
    uvl = me.uv_layers.new(name="UVMap"); li = 0
    for ids, uvs, isl in fs:
        for u, v in uvs:
            uvl.data[li].uv = ((u + ISL[isl]["x"]) / TEX, (v + ISL[isl]["y"]) / TEX); li += 1
    me.update()
    return me, used


ARMS = (("Gun", ("gun",)), ("Machete", ("mgrip", "blade")), ("Flash", ("flame",)))
me, used = mesh_from("Survivor_Mesh", skip=tuple(p for _, ps in ARMS for p in ps))
W = [W[i] for i in used]
body = bpy.data.objects.new("Survivor", me); cchar.objects.link(body)
wmesh = {n: mesh_from("Survivor_" + n + "_Mesh", ps)[0] for n, ps in ARMS}

mt = bpy.data.materials.new("Survivor_Mat")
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
for m_ in (me, *wmesh.values()): m_.materials.append(mt)

# ------------------------------------------------------------------ skeleton
ad = bpy.data.armatures.new("Survivor_Skeleton")
rig = bpy.data.objects.new("Survivor_Rig", ad); cchar.objects.link(rig)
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
bone("jaw", (0, -.010, 1.560 + DZ), (0, -.100, 1.515 + DZ), "head")
bone("hair1", (0, .070, 1.560), (0, .092, 1.465), "head")
bone("hair2", (0, .092, 1.465), (0, .100, 1.360), "hair1", True)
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
# weapon sockets. Clips scale them to nothing when that weapon is not out.
g_ = lambda x, y, z: GUN0 @ Vector((x, y, z))
bone("gun", g_(0, 0, 0), g_(0, -.15, 0), "hand.R")
bone("muzzle", g_(0, MUZ, BORE), g_(0, MUZ - .10, BORE), "gun")
bone("support", g_(*SUPPORT), g_(*(SUPPORT + Vector((0, -.05, 0)))), "gun")          # where the left palm goes on a two-handed gun
bone("machete", MAC0 @ Vector(), MAC0 @ Vector((0, 0, .15)), "hand.R")
bone("machete_back", BACK @ Vector(), BACK @ Vector((0, 0, .15)), "chest")
bpy.ops.object.mode_set(mode="OBJECT")
ad.display_type = "STICK"; rig.show_in_front = True

groups = {b.name: body.vertex_groups.new(name=b.name) for b in ad.bones if b.use_deform}
for i, w in enumerate(W):
    t = sum(w.values())
    for k, a in w.items():
        if a > 0: groups[k].add([i], a / t, "REPLACE")
body.parent = rig
md = body.modifiers.new("Armature", "ARMATURE"); md.object = rig


# weapons hang from their bones; each keeps its own origin and axes (grip in the middle, muzzle to -Y)
weapons = []
for name, mesh, bn, M in (("Survivor_Gun", "Gun", "gun", GUN0), ("Survivor_Machete", "Machete", "machete", MAC0),
                          ("Survivor_MacheteBack", "Machete", "machete_back", BACK), ("Survivor_Flash", "Flash", "muzzle", GUN0 @ Matrix.Translation((0, MUZ, BORE)))):
    o = bpy.data.objects.new(name, wmesh[mesh]); cchar.objects.link(o); weapons.append(o)
    o.parent, o.parent_type, o.parent_bone = rig, "BONE", bn
    vl.update(); o.matrix_world = M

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

def frame(d, side):
    z = d.normalized(); x = (side - z * side.dot(z)).normalized(); y = z.cross(x)
    return Matrix((x, y, z)).transposed()


def place(name, head, Q):
    """Pose a bone from an armature-space rotation relative to its rest orientation."""
    PB[name].matrix = Matrix.Translation(head) @ (Q @ rest[name].to_3x3()).to_4x4()
    PB[name].location = (0, 0, 0); vl.update()


STATS = dict(over=0.0, wrist=0.0, twist=0.0)          # worst stretch and wrist angles, reported by the build


def reach(s, wrist, hand, pole):
    """Two-bone IK that puts a hand exactly on its grip. pole: direction the elbow points."""
    x = "." + s; r = lambda n: rest[n + x].translation
    vl.update()
    S0, E0, W0 = r("upper_arm"), r("forearm"), r("hand")
    S = PB["upper_arm" + x].head.copy(); D = Vector(wrist) - S
    l1, l2 = (E0 - S0).length, (W0 - E0).length
    STATS["over"] = max(STATS["over"], D.length - (l1 + l2) * .9985)
    L = min(D.length, (l1 + l2) * .9985); D.normalize(); T = S + D * L
    pv = Vector(pole); pv = (pv - D * pv.dot(D)).normalized()
    a = (l1 * l1 - l2 * l2 + L * L) / (2 * L)
    K = S + D * a + pv * math.sqrt(max(l1 * l1 - a * a, 0))
    h0, h = (E0 - S0).cross(W0 - E0), (K - S).cross(T - K)
    Q1 = frame(K - S, h) @ frame(E0 - S0, h0).transposed()
    Q2 = frame(T - K, h) @ frame(W0 - E0, h0).transposed()
    Qh = hand @ hand_axes(s).transposed()
    ax0 = (W0 - E0).normalized(); rel = (Q2.transposed() @ Qh).to_quaternion()
    tw = 2 * math.atan2(Vector((rel.x, rel.y, rel.z)).dot(ax0), rel.w)
    tw = (tw + math.pi) % (2 * math.pi) - math.pi
    STATS["twist"] = max(STATS["twist"], abs(math.degrees(tw)))
    STATS["wrist"] = max(STATS["wrist"], math.degrees((T - K).angle(hand.col[0])))
    place("upper_arm" + x, S, Q1)
    place("forearm" + x, K, Q2 @ Matrix.Rotation(tw * .6, 3, ax0))       # the forearm carries most of the roll
    place("hand" + x, T, Qh)


def hold(pos_, pitch=0, yaw=0, roll=0, shrug=(0, 0), poles=((.55, .10, -.80), (-.75, .35, -.60))):
    """Put the gun somewhere (pos_: middle of its grip, pitch: muzzle up, yaw: muzzle to her left) and place both hands on it."""
    rot("shoulder.L", y=-shrug[0]); rot("shoulder.R", y=shrug[1])
    G = Matrix.Rotation(rad(yaw), 3, "Z") @ Matrix.Rotation(rad(-pitch), 3, "X") @ Matrix.Rotation(rad(roll), 3, "Y")
    H = G @ GUN_HAND
    reach("R", Vector(pos_) - H @ Vector((BAR["R"][0], 0, BAR["R"][1])), H, poles[1])
    vl.update()
    g = PB["gun"].matrix @ rest["gun"].inverted() @ GUN0          # where the gun really ended up
    H = G @ SUP_HAND
    reach("L", g @ SUPPORT - H @ Vector((BAR["L"][0], 0, BAR["L"][1])), H, poles[0])


def ortho(a, b):
    a = Vector(a).normalized(); b = Vector(b); return a, (b - a * b.dot(a)).normalized()


def wield(pos_, blade, edge, pole=(-.75, .45, -.50)):
    """Right hand on the machete: grip position, where the blade points, where its edge faces."""
    z, y = ortho(blade, -Vector(edge))
    H = Matrix((y.cross(z), y, z)).transposed() @ MAC_HAND.transposed()
    reach("R", Vector(pos_) - H @ Vector((BAR["R"][0], 0, BAR["R"][1])), H, pole)


def free_hand(wrist, along_, palm, pole=(.75, .45, -.55)):
    """Left fist on its own: wrist position, direction of the hand, direction of the palm."""
    d, p = ortho(along_, palm)
    reach("L", Vector(wrist), Matrix((d, p.cross(d), p)).transposed(), pole)


SOCKETS = ("gun", "machete", "machete_back", "muzzle")


def out(gun=False, flash=0, roll=0):
    """Which weapon is out. The machete is either in her hand or in the sheath."""
    for n, on in (("gun", gun), ("machete", not gun), ("machete_back", gun)): PB[n].scale = (1 if on else .001,) * 3
    PB["muzzle"].scale = (max(flash, .001),) * 3
    PB["muzzle"].rotation_quaternion = Quaternion((0, 1, 0), rad(roll))


def leg(s, ankle, pitch=0, yaw=0):
    """Two-bone IK solved once and stored as plain FK keys, so nothing needs baking for export."""
    x = "." + s
    vl.update()
    H = PB["thigh" + x].head.copy(); T = Vector(ankle)
    sp, cp = math.sin(rad(pitch)), math.cos(rad(pitch))
    T.z = max(T.z, .200 * sp + .095 * cp, -.092 * sp + .095 * cp)     # toe and heel stay above the floor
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
TAU = 2 * math.pi
sin = lambda t, p=0, k=1: math.sin(TAU * (t * k + p))
cos = lambda t, p=0, k=1: math.cos(TAU * (t * k + p))
mix = lambda a, b, t: a + (b - a) * t
smooth = lambda t: (lambda c: c * c * (3 - 2 * c))(max(0, min(1, t)))


def keys(t, pts):
    """Blend between key poses. Values can be numbers or tuples."""
    for (a, va), (b, vb) in zip(pts, pts[1:]):
        if t <= b:
            k = smooth((t - a) / (b - a))
            return tuple(mix(p, q, k) for p, q in zip(va, vb)) if isinstance(va, tuple) else mix(va, vb, k)
    return pts[-1][1]


def spline(k, P):
    """Catmull-Rom through P for k in 0..1, for smooth foot arcs."""
    n = len(P) - 1; i = min(int(k * n), n - 1); u = k * n - i
    a, b, c, d = P[max(i - 1, 0)], P[i], P[i + 1], P[min(i + 2, n)]
    return tuple(.5 * (2 * q + (r - p) * u + (2 * p - 5 * q + 4 * r - s) * u * u + (3 * q - p - 3 * r + s) * u ** 3)
                 for p, q, r, s in zip(a, b, c, d))


def upper(sp, ch, nk, hd_, jw=0):
    rot("spine", *sp); rot("chest", *ch); rot("neck", *nk); rot("head", *hd_); rot("jaw", jw)


def hair(x, z=0, y=0):
    for i, g in ((1, .5), (2, 1)): rot(f"hair{i}", x * g, y * g, z * g)


def flick(i, seed=0):
    """Repeatable 0..1 noise for the muzzle flash."""
    return math.modf(abs(math.sin(i * 12.9898 + seed * 78.233) * 43758.5453))[0]


FOOT_L, FOOT_R = (AN.x + .020, AN.y - .150, AN.z), (-AN.x - .045, AN.y + .140, AN.z)


def stand(l=0, r=0):
    leg("L", FOOT_L, l, 6); leg("R", FOOT_R, r, -30)


# Flat poses so clips can blend them:
#       hips x, y, z,  rx, ry, rz | spine x,z | chest x,z | head x,z | gun x, y, z, pitch, yaw
READY = (0, .005, -.040, 4, 0, -12, 4, -5, 5, -7, -8, 21, -.080, -.285, 1.125, -20, 20)
AIM = (0, -.010, -.060, 6, 0, -14, 6, -7, 8, -9, -14, 28, -.070, -.330, 1.290, 0, 0)
CARRY = (0, 0, -.070, 13, 0, 0, 7, 0, 8, 0, -22, 0, -.110, -.285, 1.140, -8, 46)


def gun_pose(P, dg=(0, 0, 0), dp=0, dy=0, br=0, headd=(0, 0, 0), shrug=(3, 3)):
    hips(P[0], P[1], P[2], *P[3:6])
    upper((P[6] + br, 0, P[7]), (P[8] + 1.4 * br, 0, P[9]), (2, 0, P[11] * .3), (P[10] - 1.6 * br + headd[0], headd[1], P[11] * .7 + headd[2]))
    hold((P[12] + dg[0], P[13] + dg[1], P[14] + dg[2]), P[15] + dp, P[16] + dy, 0, shrug)


def idle(t):
    """Low ready: weight on both feet, eyes moving, muzzle down and to her left."""
    br, sw = sin(t, 0, 2), sin(t)
    P = list(READY); P[0] += .012 * sw; P[2] += .004 * br; P[4] += 1.0 * sw
    gun_pose(P, dg=(.006 * sw, 0, .006 * br), dp=1.2 * sin(t, .1), br=.9 * br, headd=(0, 1.5 * sin(t, .3), 9 * sin(t, .5) * (.6 + .4 * cos(t))), shrug=(3 + 1.5 * br, 3 + 1.5 * br))
    hair(2 * sin(t, .15, 2), 2 * sin(t, .3)); stand(); out(True)


WALK_FRAMES, STANCE, STRIDE = 28, .60, .66      # share of the cycle on the floor, metres the foot travels there


def step(p):
    """Ankle offset (y, z, pitch). The planted part is linear, so the feet grip the floor."""
    p %= 1
    if p < STANCE:
        k = p / STANCE; heel = smooth((k - .68) / .32)
        return mix(-STRIDE / 2, STRIDE / 2, k), 0, 30 * heel - 14 * (1 - smooth(k / .14))
    k = (p - STANCE) / (1 - STANCE)
    return mix(STRIDE / 2, -STRIDE / 2, smooth(k)), .085 * math.sin(math.pi * k) ** .9, mix(30, -14, smooth(k * 1.25))


def walk(t):
    """Advancing with the gun up, head level."""
    yl, zl, pl = step(t); yr, zr, pr = step(t + .5)
    c, sw = cos(t), sin(t, .06); bob = sin(t, -.05, 2)
    P = [mix(a, b, .62) for a, b in zip(READY, AIM)]
    P[0] += .018 * sw; P[1] = 0; P[2] = -.066 + .012 * bob; P[4] = -2.5 * sw; P[5] = -8 - 6 * c; P[7] += 3 * c; P[9] += 3 * c
    gun_pose(P, dg=(.008 * sw, .004 * c, .007 * sin(t, -.12, 2)), dp=1.2 * sin(t, -.18, 2), dy=1.2 * c, headd=(-.8 * bob, 1.5 * sw, 0))
    hair(4 * sin(t, .1, 2), 4 * sin(t, .15))
    leg("L", (AN.x - .030, AN.y + yl, AN.z + zl), pl, 5); leg("R", (-AN.x + .030, AN.y + yr, AN.z + zr), pr, -8); out(True)


RUN_FRAMES, RSTANCE, FRONT, BACKY = 18, .30, -.33, .40
SWING = [(.40, .215, 54), (.52, .38, 82), (.33, .48, 78), (-.05, .43, 38), (-.34, .32, 2), (-.45, .19, -14), (FRONT, .095, -4)]


def stride(p):
    p %= 1
    if p < RSTANCE:
        k = p / RSTANCE
        return mix(FRONT, BACKY, k), .095, mix(-4, 54, smooth((k - .35) / .65)) if k > 0 else -4
    return spline((p - RSTANCE) / (1 - RSTANCE), SWING)


def run_legs(t):
    yl, zl, pl = stride(t); yr, zr, pr = stride(t + .5)
    leg("L", (AN.x - .045, yl, zl), pl, 2); leg("R", (-AN.x + .045, yr, zr), pr, -2)


def run(t):
    """Sprint with the gun held across her body."""
    c, bob = cos(t, -.07), cos(t, -.14, 2)
    P = list(CARRY)
    P[0] = .010 * c; P[2] = -.075 - .034 * bob; P[4] = -3 * c; P[5] = -10 * c; P[7] = 7 * c; P[9] = 9 * c; P[11] = -6 * c
    gun_pose(P, dg=(-.022 * c, 0, -.012 - .016 * bob), dp=3 * bob, dy=6 * c, headd=(-2 * bob, 0, 0), shrug=(5, 5))
    hair(26 + 13 * sin(t, .05, 2), 9 * sin(t, .1)); run_legs(t); out(True)


FIRE_FRAMES, SHOTS = 18, 8            # 8 rounds in .6 s: fireInterval .075 in weapons.ts


def fire(t):
    """Shouldered burst. Loops for as long as the trigger is held; one round every .075 s."""
    i = round(t * FIRE_FRAMES) % FIRE_FRAMES
    shot = i * SHOTS / FIRE_FRAMES; on = shot - math.floor(shot + 1e-6) < SHOTS / FIRE_FRAMES - 1e-6
    j = 1 if on else -.7
    gun_pose(AIM, dg=(.002 * (flick(i, 1) - .5), .009 * j, .002 * j + .003 * sin(t)), dp=.9 * j + .6 * sin(t, 0, 2), dy=.8 * sin(t), br=-.5 * j, headd=(.5 * j, 0, 0), shrug=(4, 4 + 1.5 * j))
    hair(2 * j, 2 * sin(t)); stand(); out(True, (.80 + .45 * flick(i, 2)) if on else 0, 360 * flick(i, 3))


# machete poses:   grip x, y, z | blade | edge
M_IDLE = (-.250, -.250, 1.030, .16, -.78, .60, .05, -.60, -.80)
F_IDLE = (.195, -.270, 1.130, -.40, -.40, .82, -.80, .15, -.35)     # left wrist | hand | palm


def ma(v, **kw): wield(v[:3], v[3:6], v[6:9], **kw)
def fa(v, **kw): free_hand(v[:3], v[3:6], v[6:9], **kw)


def m_idle(t):
    """Machete out in front, left fist guarding."""
    br, sw = sin(t, 0, 2), sin(t)
    hips(.012 * sw, .010, -.055 + .005 * br, 6, 1.0 * sw, 6 + 1.5 * sin(t, .2))
    upper((6 + br, 0, 2), (7 + 1.4 * br, 0, 3), (2, 0, -3), (-14 - 1.6 * br, 1.5 * sin(t, .3), -8 + 4 * sin(t, .5)))
    rot("shoulder.L", y=-3 - 2 * br); rot("shoulder.R", y=3 + 2 * br)
    v = list(M_IDLE); v[2] += .008 * br; v[0] += .010 * sin(t, .1); v[3] += .05 * sin(t, .35); v[5] += .05 * sin(t, .2, 2); ma(v)
    v = list(F_IDLE); v[2] += .008 * br; v[1] += .008 * sin(t, .6); fa(v)
    hair(2 * sin(t, .15, 2), 2 * sin(t, .3)); stand(); out()


def m_run(t):
    """Sprint, arms pumping, the blade carried clear of her legs."""
    c, bob = cos(t, -.07), cos(t, -.14, 2)
    hips(.010 * c, 0, -.075 - .034 * bob, 15, -3 * c, -12 * c)
    upper((9, 2 * c, 8 * c), (10 + 2 * bob, 2 * c, 13 * c), (2, 0, -4 * c), (-28 - 2 * bob, 0, -6 * c), 4)
    rot("shoulder.L", y=-4); rot("shoulder.R", y=4)
    ma((-.265 + .030 * c, -.150 - .150 * c, 1.080 + .060 * c, -.14, -.80 + .12 * c, .34 + .30 * c, 0, -.60, -.80), pole=(-.30, 1, -.35))
    fa((.225 + .040 * c, -.130 + .170 * c, 1.120 - .050 * c, -.20 + .15 * c, -.80, .35 - .45 * c, -.95, .10, -.10), pole=(.30, 1, -.35))
    hair(26 + 13 * sin(t, .05, 2), 9 * sin(t, .1)); run_legs(t); out()


SLASH_FRAMES, SLASH_HIT, CHOP_FRAMES, CHOP_HIT = 14, 7, 22, 10


def swing(f_, T, arm_, fist, H, S, C, Hd, Hr):
    a = lambda V_: keys(f_, list(zip(T, V_)))
    h = a(H); hips(*h); upper(a(S), a(C), (2, 0, 0), a(Hd), a((0, 6, 14, 10, 0)))
    rot("shoulder.L", y=-3); rot("shoulder.R", y=a((3, 10, 8, 4, 3)))
    ma(a(arm_)); fa(a(fist)); hair(*a(Hr)); out()


def slash(t):
    """Flat cut from her right across to her left."""
    f_ = t * SLASH_FRAMES
    swing(f_, (0, 4, SLASH_HIT, 9.5, SLASH_FRAMES),
          (M_IDLE, (-.350, -.120, 1.390, -.30, .87, .39, .01, -.45, .91), (-.020, -.530, 1.230, -.30, -.95, .06, .95, -.30, -.05),
           (.190, -.390, 1.110, .56, -.82, -.10, .80, .56, -.12), M_IDLE),
          (F_IDLE, (.170, -.330, 1.180, -.45, -.45, .78, -.80, .15, -.35), (.270, -.110, 1.110, -.10, -.65, .70, -.90, .10, -.10),
           (.280, -.060, 1.080, -.05, -.70, .65, -.90, .10, -.10), F_IDLE),
          ((0, .010, -.055, 6, 0, 6), (0, .040, -.060, 2, 0, -14), (0, -.060, -.095, 10, 0, 14), (0, -.065, -.100, 11, 0, 20), (0, .010, -.055, 6, 0, 6)),
          ((6, 0, 2), (2, 0, -10), (9, 0, 12), (10, 0, 16), (6, 0, 2)), ((7, 0, 3), (2, 0, -16), (10, 0, 18), (12, 0, 24), (7, 0, 3)),
          ((-14, 0, -8), (-6, 0, 36), (-22, 0, -36), (-26, 0, -46), (-14, 0, -8)), ((0, 0), (4, 12), (-8, -20), (4, 12), (0, 0)))
    k = keys(f_, [(0, 0), (3, 0), (SLASH_HIT, 1), (10, 1), (13.5, 0), (14, 0)])
    leg("L", (FOOT_L[0], FOOT_L[1] - .10 * k, AN.z + (.05 * math.sin(math.pi * k) if 0 < k < 1 else 0)), -6 * math.sin(math.pi * k), 6)
    leg("R", FOOT_R, 20 * k, -30)


def chop(t):
    """Overhead wind-up and a two-foot drop into the target."""
    f_ = t * CHOP_FRAMES
    swing(f_, (0, 6, CHOP_HIT, 13, CHOP_FRAMES),
          (M_IDLE, (-.170, -.060, 1.700, .08, .72, .69, 0, -.69, .72), (-.070, -.520, 1.230, .05, -.90, .44, .03, -.44, -.90),
           (.000, -.430, .930, .20, -.93, -.30, .05, .30, -.95), M_IDLE),
          (F_IDLE, (.150, -.360, 1.300, -.35, -.55, .75, -.80, .15, -.35), (.260, -.110, 1.080, -.10, -.70, .60, -.90, .10, -.10),
           (.270, -.060, 1.030, -.05, -.75, .55, -.90, .10, -.10), F_IDLE),
          ((0, .010, -.055, 6, 0, 6), (0, .045, -.035, -4, 0, -10), (0, -.050, -.115, 10, 0, 8), (0, -.055, -.150, 14, 0, 10), (0, .010, -.055, 6, 0, 6)),
          ((6, 0, 2), (-6, 0, -6), (8, 0, 6), (11, 0, 8), (6, 0, 2)), ((7, 0, 3), (-10, 0, -8), (10, 0, 8), (13, 0, 10), (7, 0, 3)),
          ((-14, 0, -8), (6, 0, 20), (-20, 0, -18), (-24, 0, -22), (-14, 0, -8)), ((0, 0), (14, 4), (-22, -4), (12, 4), (0, 0)))
    k = keys(f_, [(0, 0), (5, 0), (CHOP_HIT, 1), (14, 1), (20, 0), (22, 0)])
    leg("L", (FOOT_L[0], FOOT_L[1] - .14 * k, AN.z + (.07 * math.sin(math.pi * k) if 0 < k < 1 else 0)), -6 * math.sin(math.pi * k), 6)
    leg("R", FOOT_R, 26 * k, -30)


# Hands and feet have to stay on their marks, so the whole body is keyed on the same frames.
CLIPS = (("Idle", idle, 90, 5), ("Walk", walk, WALK_FRAMES, 1), ("Run", run, RUN_FRAMES, 1), ("Fire", fire, FIRE_FRAMES, 1),
         ("MacheteIdle", m_idle, 72, 4), ("MacheteRun", m_run, RUN_FRAMES, 1), ("MacheteSlash", slash, SLASH_FRAMES, 1), ("MacheteChop", chop, CHOP_FRAMES, 1))
LOOPS = ("Idle", "Walk", "Run", "Fire", "MacheteIdle", "MacheteRun")
rig.animation_data_create()
for name, fn, frames, step_ in CLIPS:
    act = bpy.data.actions.new("Survivor_" + name); act.use_fake_user = True
    rig.animation_data.action = act
    loop = name in LOOPS
    prev = {}
    for fr_ in range(0, frames + 1):
        flashing = name == "Fire"
        if fr_ % step_: continue
        fn((fr_ / frames) % 1 if loop else fr_ / frames)
        for p in PB:
            if p.name in ("root", "support"): continue
            if p.name in SOCKETS:
                if fr_ in (0, frames) or (flashing and p.name == "muzzle"): p.keyframe_insert("scale", frame=fr_, group=p.name)
                if not (flashing and p.name == "muzzle"): continue
            q = p.rotation_quaternion
            if p.name in prev and prev[p.name].dot(q) < 0: p.rotation_quaternion = -q
            prev[p.name] = p.rotation_quaternion.copy()
            p.keyframe_insert("rotation_quaternion", frame=fr_, group=p.name)
        PB["hips"].keyframe_insert("location", frame=fr_, group="hips")
    PB["muzzle"].rotation_quaternion = (1, 0, 0, 0)
    if globals().get("VERBOSE"): print("RESULT", name, {k: round(v, 3) for k, v in STATS.items()}); STATS.update({k: 0 for k in STATS})
    act.use_frame_range = True; act.frame_start, act.frame_end = 0, frames
    act.use_cyclic = loop
    # Repeat every clip in Blender. It also makes the automatic handles look across the seam,
    # so loops keep their speed there instead of easing to a stop.
    for fc in anim_utils.action_get_channelbag_for_slot(act, act.slots[0]).fcurves:
        if any(f'"{n}"' in fc.data_path for n in SOCKETS):
            for kp in fc.keyframe_points: kp.interpolation = "LINEAR"        # no overshoot below zero scale
        elif not loop:                             # attacks still ease in and settle
            for kp in (fc.keyframe_points[0], fc.keyframe_points[-1]):
                kp.handle_left_type = kp.handle_right_type = "FREE"
        fc.modifiers.new("CYCLES"); fc.update()
rig["walk_speed_mps"] = round(STRIDE / (STANCE * WALK_FRAMES / FPS), 3)
rig["run_speed_mps"] = round((BACKY - FRONT) / (RSTANCE * RUN_FRAMES / FPS), 3)
rig["fire_interval_s"] = round(FIRE_FRAMES / FPS / SHOTS, 4)
rig["slash_contact_s"] = round(SLASH_HIT / FPS, 3)
rig["chop_contact_s"] = round(CHOP_HIT / FPS, 3)
scn.frame_start, scn.frame_end = 0, 359
scn.frame_set(4)

# ------------------------------------------------------------------ preview stage
wd = bpy.data.worlds.new("Survivor_World"); wd.use_nodes = True
bg = next(n for n in wd.node_tree.nodes if n.type == "BACKGROUND")
bg.inputs[0].default_value = (.006, .008, .018, 1); bg.inputs[1].default_value = 1.0
scn.world = wd
gm = bpy.data.meshes.new("Survivor_Ground"); gm.from_pydata([(-6, -6, 0), (6, -6, 0), (6, 6, 0), (-6, 6, 0)], [], [(0, 1, 2, 3)])
gmat = bpy.data.materials.new("Survivor_GroundMat"); gmat.use_nodes = True
gb = next(n for n in gmat.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
gb.inputs["Base Color"].default_value = (.035, .045, .07, 1); gb.inputs["Roughness"].default_value = .55
gm.materials.append(gmat); cprev.objects.link(bpy.data.objects.new("Survivor_Ground", gm))


def light(name, loc, col, e, size):
    l = bpy.data.lights.new("Survivor_" + name, "AREA"); l.color, l.energy, l.size = col, e, size
    o = bpy.data.objects.new("Survivor_" + name, l); o.location = loc
    o.rotation_euler = (Vector((0, 0, 1.05)) - Vector(loc)).to_track_quat("-Z", "Y").to_euler(); cprev.objects.link(o)

light("Key", (-1.2, -3.2, 2.9), (1, .90, .78), 95, 1.2)
light("RimWarm", (-2.0, 1.5, 1.7), (1, .45, .14), 120, .7)
light("RimCool", (2.0, 1.4, 1.9), (.18, .55, 1), 150, .7)
cam = bpy.data.objects.new("Survivor_Camera", bpy.data.cameras.new("Survivor_Camera")); cprev.objects.link(cam)
cam.data.lens = 60; cam.location = (-1.1, -4.2, 1.25)
cam.rotation_euler = (Vector((0, -.10, .88)) - cam.location).to_track_quat("-Z", "Y").to_euler()
scn.camera = cam
scn.render.engine = "BLENDER_EEVEE"
scn.render.resolution_x, scn.render.resolution_y = 700, 1000
scn.view_settings.view_transform = "Standard"
vl.update()

# ------------------------------------------------------------------ export
for o in vl.objects: o.select_set(o in (rig, body, *weapons), view_layer=vl)
vl.objects.active = rig
# Export from the rest pose: a weapon measured against a socket that is scaled to nothing comes out misplaced.
rig.animation_data.action = None
for p in PB: p.matrix_basis = Matrix()
vl.update()
# Name the scene explicitly: without a window (background mode) Blender keeps the old one active.
with bpy.context.temp_override(scene=scn, view_layer=vl):
    bpy.ops.export_scene.gltf(filepath=os.path.join(HERE, "survivor.glb"), export_format="GLB", use_selection=True, use_active_scene=True,
                              export_animations=True, export_animation_mode="ACTIONS", export_yup=True,
                              export_extras=True, export_def_bones=False)
import json, struct
with open(os.path.join(HERE, "survivor.glb"), "rb") as fh:
    head_ = fh.read(20); gltf = json.loads(fh.read(struct.unpack("<I", head_[12:16])[0]))
assert {m_["name"] for m_ in gltf.get("meshes", [])} == {"Survivor_Mesh", *(m_.name for m_ in wmesh.values())} and gltf.get("skins"), "GLB is missing a mesh"
rig.animation_data.action = bpy.data.actions["Survivor_Walk"]
scn.frame_set(4)
me.calc_loop_triangles()
result = dict(verts=len(me.vertices), tris=len(me.loop_triangles), weapon_tris={n: sum(len(p.vertices) - 2 for p in m_.polygons) for n, m_ in wmesh.items()}, bones=len(ad.bones), atlas_rows=ATLAS_USED,
              unweighted=sum(1 for v in me.vertices if not v.groups), walk=rig["walk_speed_mps"],
              **{k: round(v, 4) for k, v in STATS.items()})

