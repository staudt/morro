"""Builds the Electrician from death-grid: low-poly mesh, painted atlas, skeleton and actions.

Run inside Blender 5.x (Text Editor > Run, or --python). It rebuilds the scene
"Electrician" and leaves every other scene alone. Units are metres, the character
faces -Y in Blender (= +Z in glTF / three.js) with its origin between the feet.
"""
import bpy, importlib, math, os, sys
import numpy as np
from bpy_extras import anim_utils
from mathutils import Matrix, Vector

HERE = globals().get("OUT_DIR") or os.path.dirname(os.path.abspath(__file__))
TEX = 256
SCENE = "Electrician"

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
        if d.name.startswith("Electrician"):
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
    "hips": (0, .005, .93), "spine": (0, .010, 1.03), "chest": (0, .012, 1.19),
    "neck": (0, .015, 1.450), "head": (0, -.005, 1.535), "headtop": (0, -.005, 1.755),
    "clav": (.030, .010, 1.415), "shoulder": (.200, .008, 1.395), "elbow": (.372, .016, 1.170),
    "wrist": (.520, -.022, .965), "knuckle": (.578, -.034, .880), "fingertip": (.630, -.046, .775),
    "hip": (.098, .004, .90), "knee": (.114, -.012, .500), "ankle": (.124, .022, .095),
    "toe": (.146, -.135, .04),
}
J = {k: Vector(v) for k, v in J.items()}

# --- torso: shirt and hi-vis vest share one loft, the vest's edges are painted
TOR = [(1.480, .068, -.068, .078), (1.450, .132, -.092, .110), (1.405, .204, -.120, .134), (1.315, .216, -.152, .144),
       (1.200, .198, -.152, .126), (1.090, .184, -.146, .114), (.990, .188, -.142, .122), (.958, .192, -.142, .126)]
loft("torso", [body_ring(*r) for r in TOR],
     [{"chest": .7, "neck": .3}, {"chest": 1}, {"chest": 1}, {"chest": 1}, {"chest": .6, "spine": .4},
      {"spine": .85, "hips": .15}, {"hips": .7, "spine": .3}, {"hips": 1}])


def front_y(x, z):
    """Depth of the vest's front at (x, z), to seat the pockets on it."""
    zs = [r[0] for r in TOR][::-1]
    w, f = np.interp(z, zs, [r[1] for r in TOR][::-1]), np.interp(z, zs, [r[2] for r in TOR][::-1])
    return f * (1 - min(abs(x) / w, 1) ** 2.5) ** .4


def box(part, c, hx, hy, hz, weights, density=105):
    c, hx, hy, hz = (Vector(v) for v in (c, hx, hy, hz))
    ring = lambda k: [c + hy + hx + hz * k, c + hy - hx + hz * k, c - hy - hx + hz * k, c - hy + hx + hz * k]
    loft(part, [ring(1), ring(-1)], [weights] * 2, density=density, caps=(True, True))


for s in (1, -1):      # bellows pockets, turned to follow the belly
    q = Matrix.Rotation(math.radians(20 * s), 3, "Z")
    box("pocket", (s * .100, front_y(.100, 1.065) - .004, 1.065), q @ Vector((.042, 0, 0)), q @ Vector((0, .017, 0)), (0, 0, .036),
        {"spine": .8, "hips": .2})
q = Matrix.Rotation(math.radians(16), 3, "Z")                                       # pen pocket on his left breast
pc = Vector((.108, front_y(.108, 1.285) - .001, 1.285))
box("pocket", pc, q @ Vector((.032, 0, 0)), q @ Vector((0, .013, 0)), (0, 0, .030), {"chest": 1})
for i, (o, h) in enumerate(((-.016, .030), (.002, .036), (.018, .024))):
    box("pen" if i < 2 else "driver", pc + q @ Vector((o, -.001, 0)) + Vector((0, 0, .030 + h / 2)), q @ Vector((.0065, 0, 0)), q @ Vector((0, .0065, 0)),
        (0, 0, h / 2 + .004), {"chest": 1}, density=150)

# --- belt, buckle and trousers' seat
loft("belt", [body_ring(z, .178 + o, -.128 - o, .114 + o) for z, o in ((.972, 0), (.968, .014), (.928, .014), (.922, 0))], [{"hips": 1}] * 4)
box("buckle", (0, -.146, .948), (.026, 0, 0), (0, .007, 0), (0, 0, .022), {"hips": 1}, density=120)
loft("pelvis", [body_ring(*r, segs=8) for r in
     [(.985, .176, -.126, .112), (.920, .186, -.128, .130), (.845, .190, -.120, .138), (.780, .094, -.064, .086)]],
     [{"hips": 1}] * 4, caps=(False, True))

# --- coil of yellow cable clipped to his right hip, on its own bone so it can swing
COIL = Vector((-.188, -.092, .935))
CN = Vector((-.80, -.60, 0)); CT = Vector((-.60, .80, 0))                            # facing, sideways
box("clip", COIL + Vector((0, 0, -.002)) + CN * .010, CT * .011, CN * .012, (0, 0, .030), {"hips": 1}, density=130)
for i, (rx, rz, off, tilt) in enumerate(((.066, .092, .014, .10), (.056, .080, .030, -.12), (.072, .100, .004, -.02))):
    rings = []
    for k in range(11):
        a = 2 * math.pi * k / 10
        rad_v = CT * math.sin(a) + Vector((0, 0, 1)) * math.cos(a)
        c = COIL + Vector((0, 0, -.018 - rz)) + CT * rx * math.sin(a) + Vector((0, 0, 1)) * rz * math.cos(a) + CN * (off + tilt * rx * math.sin(a))
        rings.append([c + rad_v * .0085, c + CN * .0085, c - rad_v * .0085, c - CN * .0085])
    loft("cable", rings, [{"coil": 1}] * 11, density=80)

# --- neck
tube("neck", [(0, .020, 1.42), (0, .012, 1.485), (0, .002, 1.560)], [(.066, .074), (.060, .064), (.056, .058)],
     [{"chest": .8, "neck": .2}, {"neck": 1}, {"head": 1}], segs=8, density=115)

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
        pts.append(Vector((w * math.copysign(abs(math.sin(a)) ** .85, math.sin(a)), y, z)))
    return pts


jaw = lambda f: [{"jaw": f, "head": 1 - f} if abs(d) <= 60 else {"head": 1} for d in ANG]
hd = [head_ring(1.496, .046, -.080, .040), head_ring(1.508, .058, -.110, .055, nose=.006),
      head_ring(1.536, .067, -.108, .072, nose=.003), head_ring(1.554, .070, -.092, .080, nose=-.006),
      head_ring(1.574, .073, -.108, .086, nose=.004), head_ring(1.590, .077, -.109, .090, nose=.028),
      head_ring(1.624, .080, -.106, .098, nose=.012, socket=.012), head_ring(1.646, .085, -.115, .104, nose=.004),
      head_ring(1.692, .085, -.107, .106), head_ring(1.733, .068, -.082, .088), head_ring(1.757, .036, -.044, .052)]
loft("head", hd, [jaw(1), jaw(1), jaw(1), jaw(.45)] + [{"head": 1}] * 7, density=205, caps=(True, True))
for s in (1, -1):
    c = Vector((s * .082, .008, 1.612))
    ids = add_ring([c + Vector(p) for p in [(0, -.012, .022), (s * .024, .014, .028), (s * .015, .010, -.024), (0, -.008, -.026), (0, .018, .0)]], {"head": 1})
    isl = island("ear", 7, 9)
    add_face([ids[0], ids[1], ids[2], ids[3]], [(0, 9), (6, 9), (5, 0), (1, 0)], isl, c + Vector((-s * .03, .02, 0)))
    add_face([ids[1], ids[2], ids[4]], [(6, 9), (5, 0), (7, 5)], isl, c + Vector((0, -.05, 0)))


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


# frizzy horseshoe of hair, standing on end from the charge
rng = np.random.default_rng(5)
TUFT = [island("hair", 6, 10) for _ in range(2)]
for i in range(22):
    s = 1 if i % 2 else -1
    a = math.radians(74 + 100 * (i // 2) / 10)                     # from the temple round to the nape
    z = 1.625 + .036 * ((i // 2) % 3 - 1) + .008 * rng.random()
    n = Vector((s * math.sin(a), -math.cos(a), 0))
    b = Vector((s * .083 * abs(math.sin(a)) ** .85, -.005 - math.cos(a) * .100, z)) - n * .008
    d = (n + Vector((0, 0, rng.uniform(-.1, .9)))).normalized(); L = .036 + .026 * rng.random()
    k1 = Vector((rng.uniform(-1, 1), rng.uniform(-1, 1), rng.uniform(-.3, 1))) * .012
    spike("hair", TUFT[i // 2 % 2], [b, b + d * L * .5 + k1, b + d * L - k1 * .4 + Vector((0, 0, .008))], (.016, .009), {"head": 1}, 6, 10)

FX = {}                    # effect bones: name -> (head, tail)
BOLT = [island("bolt", 6, 16) for _ in range(2)]
rng = np.random.default_rng(19)


def bolt(o, d, L, r, weights, i, fork=True):
    """Jagged lightning strand with one side branch."""
    d = Vector(d).normalized(); u = d.cross(Vector((.2, .3, .9))).normalized(); v = d.cross(u)
    pts = [Vector(o)]
    for k in (1, 2, 3):
        a = rng.uniform(0, 6.283); j = L * .115
        pts.append(Vector(o) + d * L * k / 4 + (u * math.cos(a) + v * math.sin(a)) * j)
    pts.append(Vector(o) + d * L)
    spike("bolt", BOLT[i % 2], pts, (r, r * .85, r * .7, r * .5), weights, 6, 16)
    if fork:
        a = rng.uniform(0, 6.283); f = (d + (u * math.cos(a) + v * math.sin(a)) * .9).normalized()
        spike("bolt", BOLT[i % 2], [pts[2], pts[2] + f * L * .16 + v * L * .04, pts[2] + f * L * .34], (r * .6, r * .4), weights, 6, 16)


for sfx, m in ((".L", 1), (".R", -1)):
    S = lambda p: Vector((p[0] * m, p[1], p[2]))
    P_ = {k: S(v) for k, v in J.items()}
    up, fo, ha, fi, cl = ("upper_arm" + sfx, "forearm" + sfx, "hand" + sfx, "fingers" + sfx, "shoulder" + sfx)
    th, sh, ft = "thigh" + sfx, "shin" + sfx, "foot" + sfx
    A = lambda a, b, t: P_[a].lerp(P_[b], t)

    # short sleeve with a rolled hem
    tube("sleeve" + sfx, [S((.120, .008, 1.392)), S((.210, .008, 1.384)), A("shoulder", "elbow", .36), A("shoulder", "elbow", .70), A("shoulder", "elbow", .72)],
         [(.088, .064), (.090, .074), (.086, .080), (.086, .081), (.066, .062)],
         [{"chest": .6, cl: .4}, {cl: .45, up: .55}, {up: 1}, {up: 1}, {up: 1}], segs=8, density=100)
    # thick working arm
    tube("arm" + sfx, [A("shoulder", "elbow", .30), A("shoulder", "elbow", .62), A("shoulder", "elbow", .88), P_["elbow"],
                       A("elbow", "wrist", .16), A("elbow", "wrist", .38), A("elbow", "wrist", .70), A("elbow", "wrist", .97)],
         [(.062, .060), (.064, .060), (.052, .051), (.051, .052), (.062, .058), (.066, .058), (.050, .043), (.038, .031)],
         [{up: 1}, {up: 1}, {up: .85, fo: .15}, {up: .5, fo: .5}, {up: .15, fo: .85}, {fo: 1}, {fo: 1}, {fo: .5, ha: .5}], segs=7, density=100)
    # big hand, fingers spread
    d = (P_["knuckle"] - P_["wrist"]).normalized()
    f = Vector((0, -1, 0)); f = (f - d * f.dot(d)).normalized()
    palm = d.cross(f) * m
    if palm.x * m > 0: palm = -palm
    tube("hand" + sfx, [A("wrist", "knuckle", -.12), A("wrist", "knuckle", .42), A("wrist", "knuckle", 1.02)],
         [(.037, .029), (.056, .028), (.058, .021)], [{fo: .5, ha: .5}, {ha: 1}, {ha: 1}], segs=6, caps=(False, True))
    for i, (o, spread, L) in enumerate([(.041, .42, .112), (.014, .13, .126), (-.014, -.16, .120), (-.040, -.48, .100), (.043, 1.05, .096)]):
        thumb = i == 4
        base = (A("wrist", "knuckle", .40) if thumb else P_["knuckle"]) + f * o
        dr = (d + f * spread + palm * (.35 if thumb else -.10)).normalized()
        mid = base + dr * L * .5
        tip = mid + (dr * .75 + palm * .62).normalized() * L * .58
        s = dr.cross(palm).normalized()
        b0 = {ha: 1}; b1 = {ha: 1} if thumb else {ha: .25, fi: .75}; b2 = {ha: 1} if thumb else {fi: 1}
        r = .0175
        tri = lambda c, r: [c - palm * r, c + s * r * .95 + palm * r * .7, c - s * r * .95 + palm * r * .7]
        back = base - dr * .010
        r0, r1 = add_ring(tri(back, r), b0), add_ring(tri(mid, r * .95), b1)
        t = add_ring([tip], b2)[0]
        isl = island("finger", 8, 13)
        for k in range(3):
            k2 = (k + 1) % 3
            add_face([r0[k], r0[k2], r1[k2], r1[k]], [(k * 8 / 3, 0), ((k + 1) * 8 / 3, 0), ((k + 1) * 8 / 3, 7), (k * 8 / 3, 7)], isl, (back + mid) / 2)
            add_face([r1[k], r1[k2], t], [(k * 8 / 3, 7), ((k + 1) * 8 / 3, 7), ((k + .5) * 8 / 3, 13)], isl, mid * .7 + tip * .3 + palm * .004)

    # lightning from the fingers: every clip scales and aims it through its own bone
    arc = "arc" + sfx; o = P_["knuckle"] + d * .035 + palm * .035
    FX[arc] = (o, o + d * .20)
    for i in range(6):
        a = 6.283 * i / 6; e = Vector((math.cos(a), math.sin(a), 0)); w_ = f * e.x + palm * e.y
        bolt(o + w_ * .030, d + w_ * (.16 if i % 2 else .46), .62 if i % 2 else .40, .0105, {arc: 1}, i)
    if m < 0:              # the ball he throws, held off the right palm
        ORB = P_["knuckle"] - d * .010 + palm * .125
        FX["orb.R"] = (ORB, ORB + d * .12)
        tube("orb", [ORB + d * .078 * math.cos(math.pi * k / 6) * -1 for k in (.55, 1.5, 2.5, 3.5, 4.5, 5.45)],
             [(.078 * math.sin(math.pi * k / 6),) * 2 for k in (.55, 1.5, 2.5, 3.5, 4.5, 5.45)], [{"orb.R": 1}] * 6, segs=8, density=100, caps=(True, True))
        for i in range(9):
            zc = 1 - 2 * (i + .5) / 9; a = 2.4 * i; rr = math.sqrt(1 - zc * zc)
            n = Vector((rr * math.cos(a), rr * math.sin(a), zc))
            bolt(ORB + n * .060, n, .150 + .05 * (i % 2), .0095, {"orb.R": 1}, i, fork=i % 3 == 0)

    # baggy work trousers, bunched over the boots
    tube("pants" + sfx, [S((.084, .008, .905)), S((.098, .006, .790)), S((.108, -.004, .655)), S((.114, -.012, .555)), S((.116, -.010, .490)),
                         S((.119, .004, .415)), S((.122, .020, .330)), S((.124, .022, .245)), S((.124, .020, .205)), S((.124, .022, .185))],
         [(.122, .094), (.122, .099), (.108, .097), (.092, .087), (.086, .083), (.084, .080), (.096, .086), (.094, .086), (.080, .073), (.058, .054)],
         [{"hips": .6, th: .4}, {"hips": .12, th: .88}, {th: 1}, {th: .9, sh: .1}, {th: .5, sh: .5}, {th: .1, sh: .9}, {sh: 1}, {sh: 1}, {sh: 1}, {sh: 1}],
         segs=8, power=.92, density=92)
    box("cargo", S((.206, .004, .690)), S((.015, 0, .001)), (0, .052, 0), (0, 0, .062), {th: 1}, density=100)
    # boot shaft, foot and lugged sole
    tube("shaft" + sfx, [S((.122, .023, .250)), S((.124, .023, .165)), S((.124, .020, .080))], [(.054, .049), (.053, .048), (.062, .052)],
         [{sh: 1}, {sh: .7, ft: .3}, {ft: 1}], segs=7, density=100)
    yaw = Matrix.Rotation(math.radians(9 * m), 3, "Z")
    R = lambda x, y, z: P_["ankle"] * 1 + yaw @ Vector((x * m, y, z)) - Vector((0, 0, P_["ankle"].z))
    tube("shoe" + sfx, [R(0, .076, .074), R(0, .042, .084), R(0, -.020, .084), R(.003, -.080, .076), R(.005, -.140, .070), R(.006, -.188, .052)],
         [(.036, .038), (.052, .050), (.052, .052), (.044, .057), (.040, .057), (.018, .040)], [{ft: 1}] * 6, segs=7, ref=(0, 0, 1),
         density=115, caps=(True, True))
    out = [(0, .094), (.042, .074), (.048, -.01), (.066, -.095), (.060, -.168), (.016, -.208), (-.040, -.188), (-.058, -.11), (-.048, -.01), (-.042, .074)]
    loft("sole", [[R(x * .97, y * .98, .040) for x, y in out], [R(x, y, 0) for x, y in out]], [{ft: 1}] * 2, density=90, caps=(True, True))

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
    "skin": hexc("2c1412 50251f 7a4032 a45d47 c47c60 dd9f80 f2c8a8"),
    "shirt": hexc("2b2320 4d4038 6f5f52 91806e b09e88 c9b9a0 ded1b8"),
    "vest": hexc("2a0d06 561c08 8c310a c04c0d e66c14 f88f30 ffbd70"),
    "grey": hexc("25242b 43424c 64636f 858591 a5a6b0 c4c5cb e4e4e4"),
    "pants": hexc("130c12 251a22 382a33 4c3b45 614e58 7a676e 968387"),
    "boot": hexc("140906 2a150d 442416 603621 7e4c2e a06a42 c49060"),
    "rubber": hexc("0b0808 17110f 241b18 342823 463730 5a4940 716052"),
    "cable": hexc("2e1a04 5e3a06 946008 c98d0e ecb81c fcd94a fff2a0"),
    "steel": hexc("25262b 41444b 62666e 858a91 a9adb1 cccfd0 eef0ee"),
    "hair": hexc("120806 260f09 42190d 632713 86391c a8522c c97445"),
    "blood": hexc("1a0405 2e0707 480b0a 64100d 801812 9a2418 ac3422"),
    "blue": hexc("05102a 0b1f52 143684 2254b8 3b78dc 6aa0f0 a8caff"),
    "nail": hexc("160b08 2a1610 45281c 644030 856048 a68468 c8ab8c"),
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

# ---- skin: veined forearms, singed fingertips
SK = is_("arm", "hand", "finger", "neck")
sh[SK] = (.54 + .17 * nz - .08 * ny + .20 * (noise(pos, (22,) * 3, 1) - .5) + .05 * (noise(pos, (90,) * 3, 2) - .5))[SK]
ARM = is_("arm")
def along(a, b):
    a, b = np.array(J[a][:]), np.array(J[b][:])
    q = np.stack([ax, Y, Z], -1) - a; d = b - a
    return (q @ d) / (d @ d)
tf = along("elbow", "wrist"); lower = ARM & (tf > 0)
sh[lower & (np.abs(tf - .28) < .15) & (np.abs(Y + .002) < .03)] += .10
sh[(lower | is_("hand")) & (np.abs(noise(pos, (24, 24, 10), 61) - .5) < .028)] -= .18
sh[ARM & (noise(pos, (55,) * 3, 62) > .93)] -= .14                                # freckles
sh[is_("neck")] -= .18
sh[is_("neck") & (np.abs(ax - .026 - .3 * (Z - 1.45)) < .006) & front] += .14
sh[is_("hand") & (np.abs(np.sin((Y + .034) * 112)) < .22) & (along("wrist", "knuckle") > .55)] -= .12   # tendons
sh[is_("finger") & (lv < 2)] -= .12
sh[is_("finger") & (np.abs(lv - 7) < .8)] -= .10
put(is_("finger") & (lv > 11), "nail", .66)
put(is_("hand", "arm") & (noise(pos, (30, 30, 20), 64) > .93), "blood", None, -.10)

# ---- shirt
SH = is_("torso", "sleeve")
folds = noise(pos, (16, 16, 6), 11) - .5
put(SH, "shirt", .56 + .16 * nz - .08 * ny + .46 * folds + .10 * (noise(pos, (85,) * 3, 12) - .5))
sh[SH & (np.abs(noise(pos, (13, 13, 8), 13) - .5) < .035)] -= .15
SLV = base == "sleeve"
sh[SLV & (Z < 1.31) & (to_end < 6)] += .10
sh[SLV & (np.abs(to_end - 6) < .7)] -= .24
put(SLV & (noise(pos, (16, 16, 12), 31) > .88), "blood", None, -.08)

# ---- hi-vis vest
TO = base == "torso"
fr_t = ny < .05
neckF = np.where(Z > 1.285, .010 + .34 * (Z - 1.285), 0)
neckB = np.where(Z > 1.425, .055, 0)
armh = np.where(Z > 1.235, .208 - .046 * np.clip((Z - 1.235) / .12, 0, 1) ** .7, 9)
inner = np.where(fr_t, neckF, neckB)
vest = TO & (ax > inner) & (ax < armh)
put(vest, "vest", .56 + .16 * nz - .07 * ny + .30 * folds + .10 * (noise(pos, (80,) * 3, 14) - .5))
sh[vest & (np.abs(noise(pos, (12, 12, 24), 15) - .5) < .040) & (Z < 1.24)] -= .15
sh[vest & (noise(pos, (10, 10, 8), 16) > .66)] -= .13                             # grime
tapeV = vest & (np.abs(ax - .098 - .10 * np.clip(Z - 1.30, 0, 1)) < .0125)
tapeH = vest & ((np.abs(Z - 1.175) < .014) | (np.abs(Z - 1.008) < .012))
tape = tapeV | tapeH
put(tape, "grey", .66 + .14 * nz + .28 * folds + .14 * (noise(pos, (60,) * 3, 17) - .5))
rim = vest & ~tape & (((ax - inner < .011) & (inner > 0)) | (armh - ax < .011))
sh[rim] -= .22
zipm = vest & front & (ax < .0065) & (Z < 1.29)
put(zipm, "steel", .30 + .34 * (np.floor(gy) % 2))
sh[TO & ~vest & front & (ax < .006)] -= .18                                       # shirt placket
put(TO & ~vest & front & (ax < .050) & (Z > 1.425 - .1 * ax), "skin", .44)
put(TO & (noise(pos, (17, 17, 13), 32) > .90), "blood", None, -.12)
PK = is_("pocket")
put(PK, "vest", .60 + .16 * nz - .08 * ny + .22 * (noise(pos, (30,) * 3, 18) - .5))
pz = np.where(Z > 1.2, Z - 1.285, Z - 1.065)
sh[PK & (np.abs(pz - .010) < .005)] -= .30                                        # flap
put(PK & (Z > 1.2) & (np.abs(pz + .012) < .007), "grey", .72)
put(PK & (Z < 1.2) & (np.abs(pz - .002) < .006) & (np.abs(ax - .100) < .007), "steel", .85)
put(is_("pen"), "blue", .58 + .3 * (lv < 2)); put(is_("driver"), "cable", .62)

# ---- belt and coil
put(is_("belt"), "rubber", .50 + .2 * (noise(pos, (30,) * 3, 34) - .5) + .10 * (np.abs(Z - .948) < .008))
put(is_("buckle"), "steel", .74)
put(is_("buckle") & front & (ax < .015) & (np.abs(Z - .948) < .011), "rubber", .30)
put(is_("clip"), "grey", .86)
put(is_("cable"), "cable", .58 + .26 * nz + .16 * (np.floor(lv / 3) % 2) - .08)

# ---- trousers
LG = base == "pants"; PV = base == "pelvis"; CG = base == "cargo"
DN = LG | PV | CG
put(DN, "pants", .48 + .16 * nz - .08 * ny + .46 * (noise(pos, (15, 15, 9), 41) - .5) + .12 * (noise(pos, (85,) * 3, 42) - .5))
sh[LG & front] += (.14 * np.exp(-((Z - .69) / .08) ** 2) + .16 * np.exp(-((Z - .50) / .035) ** 2) - .10 * np.exp(-((Z - .440) / .012) ** 2))[LG & front]
sh[LG & (np.abs(noise(pos, (12, 12, 24), 43) - .5) < .040) & (Z < .43)] -= .18
sh[LG & (np.abs(np.abs(nx) - .98) < .02) & (np.abs(Y - .004) < .006)] -= .16      # side seam
sh[LG & (Z < .215)] -= .14
sh[PV & front & (ax < .007)] -= .20
sh[PV & front & (np.abs(Z - (.87 + .7 * (ax - .10))) < .006) & (ax > .085)] -= .20
sh[PV & (ny > .2) & (ax < .008)] -= .20
sh[PV & (ny > .2) & (np.abs(np.maximum(np.abs(ax - .085) / .048, np.abs(Z - .875) / .040) - .95) < .10)] -= .15   # back pockets
sh[CG] += .06
sh[CG & (np.abs(Z - .722) < .006)] -= .28
put(CG & (np.abs(Z - .706) < .007) & (np.abs(Y - .004) < .008), "steel", .55)
put(DN & (noise(pos, (55, 55, 40), 46) > .90), "vest", .42)                       # rust-orange flecks, as on the sprite
put(DN & (noise(pos, (15, 15, 12), 45) > .91), "blood", None, -.14)

# ---- boots
BT = is_("shaft", "shoe")
yo = Y - J["ankle"].y
put(BT, "boot", .52 + .20 * nz - .06 * ny + .24 * (noise(pos, (32,) * 3, 81) - .5))
top = (base == "shoe") & (nz > .35)
tongue = (top & (yo < .0) & (yo > -.105) & (np.abs(ax - .130 + .16 * yo) < .024)) | ((base == "shaft") & (ny < -.55))
sh[tongue] -= .16
lace = np.where(base == "shoe", np.floor((yo + .3) / .013) % 2 < 1, np.floor(Z / .016) % 2 < 1)
put(tongue & lace, "cable", .46)
sh[(base == "shoe") & (np.abs(yo + .118) < .007)] -= .26                          # toe cap
sh[(base == "shoe") & top & (yo < -.128)] += .14                                  # scuffed shine
sh[(base == "shoe") & (yo > .040) & (np.abs(Z - .085) < .007)] -= .20
SL = is_("sole")
put(SL, "rubber", .56)
sh[SL & (Z > .030)] += .22
sh[SL & (Z < .020) & (np.floor((yo + ax) / .018) % 2 < 1)] = .10
tread = SL & (nz < -.8)
put(tread, "rubber", np.where((np.floor(yo / .022) + np.floor(ax / .026)) % 2 < 1, .16, .52))

# ---- head
HD = base == "head"
fr = HD & (Y < -.02)
sh[HD] = (.60 + .12 * nz - .10 * ny + .10 * (noise(pos, (22,) * 3, 71) - .5))[HD]
sh[fr & (np.abs(ax - .050) < .014) & (np.abs(Z - 1.576 - .4 * (ax - .05)) < .013)] -= .20       # hollow cheeks
sh[fr & (np.abs(ax - .048) < .017) & (np.abs(Z - 1.602) < .006)] += .14
sh[fr & (ax < .007) & (Z > 1.590) & (Z < 1.638)] += .15
sh[fr & (ax > .009) & (ax < .019) & (Z > 1.584) & (Z < 1.616)] -= .20
sh[fr & (np.abs(ax - .008) < .005) & (np.abs(Z - 1.584) < .003)] = .08
sh[fr & (np.abs(ax - .036 - .6 * (1.590 - Z)) < .0032) & (Z < 1.592) & (Z > 1.545)] -= .22      # snarl folds
for zc, k in ((1.668, .24), (1.682, .18), (1.696, .12)):                                        # furrowed brow
    sh[fr & (np.abs(Z - zc - .10 * ax - .003 * np.sin(X * 150)) < .0028) & (ax < .050)] -= k
sh[fr & (np.abs(ax - .007) < .0032) & (np.abs(Z - 1.650) < .010)] -= .24
sh[HD & (np.abs(noise(pos, (30, 30, 24), 72) - .5) < .018) & (Z > 1.66)] -= .13                 # veins on the scalp
sh[HD & (noise(pos, (48,) * 3, 73) > .87) & (Z > 1.66)] -= .20                                  # liver spots
sh[HD & (np.hypot(X - .022, Y + .060) < .016) & (Z > 1.70)] = .86                               # shine
sh[HD & (np.hypot(X + .030, Y + .030) < .009) & (Z > 1.70)] = .86
sh[fr & (Z > 1.556) & (Z < 1.588) & (ax < .055)] += .12        # this strip faces down, so lift it
stub = HD & (Y < .02) & (Z < 1.545 + .25 * np.clip(ax - .02, 0, 1)) & (ax < .075)
sh[stub & (noise(pos, (120,) * 3, 74) > .60)] -= .18
put(fr & (((ax - .033) / .026) ** 2 + ((Z - 1.624) / .017) ** 2 < 1), "skin", .12)
put(fr & (np.abs(Z - (1.6385 + .46 * (ax - .014))) < .0048) & (ax > .009) & (ax < .056), "hair", .16)
mouth = fr & ((X / .034) ** 2 + ((Z - 1.551) / .0175) ** 2 < 1)
lips = fr & ((X / .039) ** 2 + ((Z - 1.551) / .0215) ** 2 < 1)
put(lips, "skin", .34); put(mouth, "blood", .06)
rowU = mouth & (Z > 1.5575); rowL = mouth & (Z < 1.5410)
put((rowU | rowL) & ~(np.sin(X * 900) > .70), "shirt", .95)
put(mouth & (np.abs(Z - 1.5455) < .0032) & (ax < .015), "blood", .55)
put(fr & ~lips & (Z < 1.545) & (noise(pos, (95, 1, 9), 75) > .72) & (ax < .026), "blood", .50)
# horseshoe of hair round the back
top_h = 1.668 + .010 * (noise(pos, (70, 70, 1), 76) - .5) - .010 * np.clip((-Y) / .03, 0, 1)
HR = HD & (Y > -.030) & (Z < top_h) & (Z > np.where(Y < .022, 1.612, 1.560)) & ((ax > .055) | (Y > .02))
put(HR, "hair", .42 + .70 * (noise(pos, (90, 90, 26), 77) - .5) + .12 * nz)
put(is_("hair"), "hair", .34 + .045 * lv)
sh[base == "ear"] -= .08

# eyes
er = ((ax - .033) / .0155) ** 2 + ((Z - 1.6225 - .24 * (ax - .033)) / .0072) ** 2
eye, core = fr & (er < 1), fr & (er < .34)
halo = fr & (er >= 1) & (er < 3.0)

# shade -> indexed ramp with ordered dither, like a hand-indexed skin
bayer = np.array([[0, 2], [3, 1]]) / 4 - .375
d2 = bayer[gy.astype(int) % 2, gx.astype(int) % 2]
idx = np.clip(np.floor(np.clip(sh, 0, .999) * 7 + d2 * .55), 0, 6).astype(int)
rgb = np.stack([RAMP[m] for m in MATS])[mat, idx]
rgb[eye] = (1.0, .62, .10); rgb[core] = (1.0, .93, .55)
glow[halo] = (.20, .045, .0); glow[eye] = (1.0, .50, .05); glow[core] = (1.0, .86, .38)
# lightning: white-hot at the root, sodium yellow, then the orb's cyan corona at the tips
BO, OR = base == "bolt", base == "orb"
for m, a, b in ((BO & (lv < 5), (1, .95, .65), (1.0, .75, .24)), (BO & (lv >= 5) & (lv < 12), (1, .80, .20), (1.0, .42, .03)),
                (BO & (lv >= 12), (.45, .95, 1), (.05, .20, .26))):
    rgb[m], glow[m] = a, b
hot = noise(pos, (38,) * 3, 95)
for m, a, b in ((OR, (1, .70, .12), (1.0, .34, .02)), (OR & (hot > .42), (1, .90, .45), (1.0, .60, .10)), (OR & (hot > .60), (1, 1, .9), (1.0, .95, .70)),
                (OR & (hot < .24), (.45, .90, 1), (.06, .22, .28))):
    rgb[m], glow[m] = a, b
rgb[own < 0] = (.17, .08, .07)


def image(name, a):
    im = bpy.data.images.new(name, TEX, TEX, alpha=True)
    im.pixels.foreach_set(a.astype(np.float32).ravel())
    im.filepath_raw = os.path.join(HERE, name.lower() + ".png"); im.file_format = "PNG"
    im.save(); im.pack()
    return im

img = image("Electrician_Color", np.dstack([rgb, alpha]))
img_e = image("Electrician_Glow", np.dstack([glow, np.ones((TEX, TEX))]))

# ------------------------------------------------------------------ Blender objects
scn = bpy.data.scenes.new(SCENE)
if bpy.context.window: bpy.context.window.scene = scn
cchar = bpy.data.collections.new("Electrician_Character"); scn.collection.children.link(cchar)
cprev = bpy.data.collections.new("Electrician_Preview"); scn.collection.children.link(cprev)

me = bpy.data.meshes.new("Electrician_Mesh")
me.from_pydata([v[:] for v in V], [], [f[0] for f in F])
uvl = me.uv_layers.new(name="UVMap")
li = 0
for ids, uvs, isl in F:
    for u, v in uvs:
        uvl.data[li].uv = ((u + ISL[isl]["x"]) / TEX, (v + ISL[isl]["y"]) / TEX); li += 1
me.update()
body = bpy.data.objects.new("Electrician", me); cchar.objects.link(body)

mt = bpy.data.materials.new("Electrician_Mat")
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
ad = bpy.data.armatures.new("Electrician_Skeleton")
rig = bpy.data.objects.new("Electrician_Rig", ad); cchar.objects.link(rig)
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
bone("coil", COIL, COIL + Vector((0, 0, -.12)), "hips")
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
for n, (a, b) in FX.items(): bone(n, a, b, "hand" + n[-2:])      # lightning, so the game can hide or detach it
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

def arm(s, down=0, fwd=0, elbow=20, wrist=0, pron=0, curl=0, yaw=0, twist=0, shrug=0):
    """down: lower from the A-pose; fwd: swing to the front; elbow: flex; pron: turn the palm down/forward; yaw: across the body."""
    m = 1 if s == "L" else -1; x = "." + s
    rot("shoulder" + x, y=-shrug * m)
    q = Matrix.Rotation(rad(-fwd), 3, "X") @ Matrix.Rotation(rad(down * m), 3, "Y")
    q = Matrix.Rotation(rad(-yaw * m), 3, "Z") @ q
    d = (J["elbow"] - J["shoulder"]).normalized(); d = Vector((d.x * m, d.y, d.z))
    q = q @ Matrix.Rotation(rad(twist * m), 3, d)
    R = rest["upper_arm" + x].to_3x3()
    PB["upper_arm" + x].rotation_quaternion = (R.inverted() @ q @ R).to_quaternion()
    f = (J["wrist"] - J["elbow"]).normalized(); f = Vector((f.x * m, f.y, f.z))
    q = Matrix.Rotation(rad(elbow), 3, d.cross(Vector((0, -1, 0))).normalized()) @ Matrix.Rotation(rad(pron * m), 3, f)
    R = rest["forearm" + x].to_3x3()
    PB["forearm" + x].rotation_quaternion = (R.inverted() @ q @ R).to_quaternion()
    pax = f.cross(Vector((-.81 * m, 0, -.59))).normalized()
    rot("hand" + x, axis=pax, ang=wrist)
    rot("fingers" + x, axis=pax, ang=curl)


def fx(name, size, aim=None, roll=0):
    """Scale an effect bone (0 hides it) and optionally point it along an armature-space direction."""
    p = PB[name]
    if aim is None: rot(name, axis=(FX[name][1] - FX[name][0]).normalized(), ang=roll)
    else:
        vl.update()
        d, X_ = Vector(aim).normalized(), Vector((1, 0, 0))
        Q = Matrix.Rotation(rad(roll), 3, d) @ frame(d, X_) @ frame(FX[name][1] - FX[name][0], X_).transposed()
        p.matrix = Matrix.Translation(p.head) @ (Q @ rest[name].to_3x3()).to_4x4()
        p.location = (0, 0, 0)
    p.scale = (max(size, .001),) * 3


def frame(d, side):
    z = d.normalized(); x = (side - z * side.dot(z)).normalized(); y = z.cross(x)
    return Matrix((x, y, z)).transposed()


def leg(s, ankle, pitch=0, yaw=0):
    """Two-bone IK solved once and stored as plain FK keys, so nothing needs baking for export."""
    x = "." + s
    vl.update()
    H = PB["thigh" + x].head.copy(); T = Vector(ankle)
    sp, cp = math.sin(rad(pitch)), math.cos(rad(pitch))
    T.z = max(T.z, .208 * sp + .095 * cp, -.094 * sp + .095 * cp)     # toe and heel stay above the floor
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


def upper(sp, ch, nk, hd_, jw):
    rot("spine", *sp); rot("chest", *ch); rot("neck", *nk); rot("head", *hd_); rot("jaw", jw)


def flick(i, seed=0):
    """Repeatable 0..1 noise for the lightning."""
    return math.modf(abs(math.sin(i * 12.9898 + seed * 78.233) * 43758.5453))[0]


def sparks(t, n, size=.22, seed=0):
    """Stray discharges between his fingers. n: frames in the clip; loops cleanly."""
    i = round(t * n) % n
    for k, s in enumerate("LR"):
        v = flick(i // 2, seed + k)
        fx("arc." + s, size * (.55 + .7 * v) if v > .38 else 0, roll=360 * flick(i // 2, seed + k + 7))


#         down fwd elbow wrist pron curl yaw twist
REST_L, REST_R = (0, 40, 34, 8, 34, 26, 0, 0), (0, 36, 38, 8, 34, 28, 0, 0)
FOOT_L, FOOT_R = (AN.x + .095, AN.y - .11, AN.z), (-AN.x - .095, AN.y + .11, AN.z)


def coil(x, y=0):
    """Swing the cable about the pose where it rests on his bent thigh."""
    rot("coil", x - 34, y + 16, 0)


def idle(t):
    """Hunched ape stance, hands hanging open and spitting sparks."""
    br = sin(t, 0, 2)
    tw = math.exp(-((t - .60) / .022) ** 2) - .7 * math.exp(-((t - .67) / .022) ** 2)      # a jolt runs through him
    hips(.018 * sin(t), .045, -.105 + .006 * br, 14, 1.5 * sin(t), 2 * sin(t, .2))
    upper((14 + 1.5 * br, 2 * sin(t, .1), 0), (16 + 2.5 * br, 0, -3 * sin(t, .15)), (4, 0, 0),
          (-36 - 3 * br, 8 * tw + 3 * sin(t, .3), 6 * sin(t, .5) + 9 * tw), 11 + 6 * br)
    a = [3 * br, 4 * sin(t, .2), 12 * sin(t, .1, 2)]
    d, f, e, w, p, c, y, _ = REST_L; arm("L", d, f + a[0], e + a[1] + 7 * tw, w, p, c + a[2], y, shrug=5 + 3 * br + 5 * tw)
    d, f, e, w, p, c, y, _ = REST_R; arm("R", d, f + a[0], e - a[1] + 9 * tw, w, p, c - a[2], y, shrug=5 + 3 * br + 5 * tw)
    coil(3 * sin(t, .1, 2))
    leg("L", FOOT_L, 0, 16); leg("R", FOOT_R, 0, -24)
    fx("orb.R", 0); sparks(t, 72)


STANCE, STRIDE = .60, .56          # share of the cycle on the floor, metres the foot travels there


def step(p):
    """Ankle offset (y, z, pitch). The planted part is linear, so the feet grip the floor."""
    p %= 1
    if p < STANCE:
        k = p / STANCE; heel = smooth((k - .70) / .30)
        return mix(-STRIDE / 2, STRIDE / 2, k), 0, 30 * heel - 14 * (1 - smooth(k / .14))
    k = (p - STANCE) / (1 - STANCE)
    return mix(STRIDE / 2, -STRIDE / 2, smooth(k)), .105 * math.sin(math.pi * k) ** .9, mix(30, -14, smooth(k * 1.25))


def walk(t):
    """Low, heavy stalk with the arms held wide."""
    yl, zl, pl = step(t); yr, zr, pr = step(t + .5)
    c, sw = cos(t), sin(t, .06)
    hips(.030 * sw, .01, -.120 + .018 * sin(t, -.05, 2), 15, -4 * sw, -8 * c)
    upper((15 + 2 * sin(t, .1, 2), 3 * sw, 5 * c), (17, 3 * sw, 9 * c), (4, 0, 0), (-40 + 3 * sin(t, .2, 2), -4 * sw, -6 * c), 14 + 6 * sin(t, .3, 2))
    d, f, e, w, p, cu, y, _ = REST_L; arm("L", d - 4, f + 14 + 16 * c, e + 6 + 6 * c, w, p + 10, cu + 8 * sin(t, .2), y, shrug=7)
    d, f, e, w, p, cu, y, _ = REST_R; arm("R", d - 4, f + 14 - 16 * c, e + 6 - 6 * c, w, p + 10, cu - 8 * sin(t, .2), y, shrug=7)
    coil(9 * sin(t, .15, 2), 5 * sin(t, .3))
    leg("L", (AN.x + .050, AN.y + yl, AN.z + zl), pl, 10); leg("R", (-AN.x - .050, AN.y + yr, AN.z + zr), pr, -10)
    fx("orb.R", 0); sparks(t, 36, .26, 3)


def throw(t):
    """Gathers a ball between his hands, cocks it overhead and hurls it. Release at t = .5."""
    T = (0, .19, .35, .42, .50, .64, 1)
    a = lambda *v: keys(t, list(zip(T, v)))
    arm("R", *a(REST_R, (4, 74, 78, 0, 0, 18, 12, 0), (-58, 6, 92, -30, 0, 16, 0, -84), (-60, 2, 98, -34, 0, 16, 0, -88),
                (16, 138, 8, -58, 78, -10, -14, 0), (22, 90, 14, -10, 70, 10, 34, 0), REST_R), shrug=a(5, 4, 14, 14, 6, 2, 5))
    arm("L", *a(REST_L, (10, 72, 84, -6, 0, 20, 34, 0), (0, 84, 22, -34, 74, -4, 0, 0), (0, 86, 20, -34, 74, -4, 0, 0),
                (-14, 14, 58, 10, 30, 34, 0, 0), (-14, 8, 56, 10, 30, 34, 0, 0), REST_L), shrug=5)
    hips(0, *a((.045, -.105), (.060, -.170), (.095, -.070), (.100, -.070), (-.060, -.135), (-.080, -.150), (.045, -.105)),
         *a((14, 0, 0), (18, 0, -14), (4, 0, -22), (3, 0, -24), (18, 0, 14), (22, 0, 20), (14, 0, 0)))
    upper(a((14, 0, 0), (18, 0, -8), (2, 0, -12), (0, 0, -13), (15, 0, 11), (18, 0, 15), (14, 0, 0)),
          a((16, 0, 0), (20, 0, -8), (-2, 0, -14), (-5, 0, -15), (17, 0, 14), (22, 0, 20), (16, 0, 0)), (4, 0, 0),
          a((-36, 0, 0), (-40, 0, 24), (-6, 0, 42), (-2, 0, 44), (-42, 0, -30), (-50, 0, -42), (-36, 0, 0)), a(11, 8, 20, 22, 30, 22, 11))
    coil(a(0, -10, 10, 10, 0, -10, 0), a(0, 4, 4, 4, -4, 4, 0))
    k = keys(t, [(0, 0), (.36, 0), (.50, 1), (.68, 1), (.96, 0), (1, 0)])
    air = math.sin(math.pi * k)
    leg("L", (FOOT_L[0], FOOT_L[1] - .20 * k, AN.z + .08 * air), -8 * air, 16)
    leg("R", FOOT_R, 26 * k, -24)
    i = round(t * 32)
    grow = keys(t, [(0, 0), (.08, 0), (.20, .55), (.36, 1), (.50, 1.08)]) if t <= .5 else 0      # gone once the game spawns the shot
    fx("orb.R", grow * (.93 + .14 * flick(i, 2)), aim=(flick(i, 3) - .5, flick(i, 4) - .5, flick(i, 5) - .5), roll=360 * flick(i, 6))
    burst = keys(t, [(0, 0), (.47, 0), (.52, .85), (.60, .45), (.68, 0), (1, 0)])
    fx("arc.R", burst, aim=(.10, -1, -.05), roll=360 * flick(i, 8))
    fx("arc.L", .30 * flick(i, 9) * (t < .34 and t > .06), roll=360 * flick(i, 10))


SH_FRAMES, SH_PULSE = 24, 4        # one jolt per damage tick


def shock(t):
    """Held discharge at arm's length: both palms out, whole body juddering. Loops for as long as he has contact."""
    i = round(t * SH_FRAMES) % SH_FRAMES
    j = cos(t, 0, SH_FRAMES // SH_PULSE)                       # +1 on the beat
    sw = sin(t)
    hips(.008 * sw, -.045 - .010 * j, -.150 - .006 * j, 16, 0, 2 * sw)
    upper((14 + j, 0, 0), (13 + 2 * j, 0, 2 * sw), (4, 0, 0), (-38 - 3 * j, 4 * sin(t, .2, 3), 3 * sin(t, .1, 2)), 27 + 3 * j)
    for s, o in (("L", 0), ("R", .5)):
        arm(s, 14, 111 + 2.5 * j + 2 * sin(t, o), 16 - 5 * j, -52 + 4 * j, 82, -12 + 10 * sin(t, o, 3), 2, shrug=8 + 3 * j)
    coil(4 * j, 3 * sw)
    leg("L", (FOOT_L[0], FOOT_L[1] - .15, AN.z), 0, 16); leg("R", (FOOT_R[0], FOOT_R[1] + .07, AN.z), 14, -24)
    fx("orb.R", 0)
    for k, (s, m) in enumerate((("L", 1), ("R", -1))):
        v = flick(i, 20 + k)
        fx("arc." + s, .92 + .20 * j + .20 * (v - .5), aim=(-.20 * m + .16 * (flick(i, 22 + k) - .5), -1, .14 * (flick(i, 24 + k) - .5)), roll=360 * flick(i, 26 + k))


# Legs and hips get a key every other frame so the feet stay put; the upper body only
# gets its real poses, which keeps it easy to edit by hand. Lightning re-strikes every frame.
DENSE = ("hips", "thigh.L", "shin.L", "foot.L", "thigh.R", "shin.R", "foot.R")
CLIPS = (("Idle", idle, 72, 6, 3), ("Throw", throw, 32, 1, 2), ("Shock", shock, SH_FRAMES, 2, 2), ("Walk", walk, 36, 2, 3))
LOOPS = ("Idle", "Shock", "Walk")
rig.animation_data_create()
for name, fn, frames, legstep, topstep in CLIPS:
    act = bpy.data.actions.new("Electrician_" + name); act.use_fake_user = True
    rig.animation_data.action = act
    loop = name in LOOPS
    prev = {}
    for fr_ in range(0, frames + 1):
        L_, T_ = fr_ % legstep == 0, fr_ % topstep == 0
        fn((fr_ / frames) % 1 if loop else fr_ / frames)
        for p in PB:
            if p.name == "root" or not (p.name in FX or (L_ if p.name in DENSE else T_)): continue
            q = p.rotation_quaternion
            if p.name in prev and prev[p.name].dot(q) < 0: p.rotation_quaternion = -q
            prev[p.name] = p.rotation_quaternion.copy()
            p.keyframe_insert("rotation_quaternion", frame=fr_, group=p.name)
            if p.name in FX: p.keyframe_insert("scale", frame=fr_, group=p.name)
        if L_: PB["hips"].keyframe_insert("location", frame=fr_, group="hips")
    act.use_frame_range = True; act.frame_start, act.frame_end = 0, frames
    act.use_cyclic = loop
    # Repeat every clip in Blender. It also makes the automatic handles look across the seam,
    # so loops keep their speed there instead of easing to a stop.
    for fc in anim_utils.action_get_channelbag_for_slot(act, act.slots[0]).fcurves:
        if any(f'"{n}"' in fc.data_path for n in FX):
            for kp in fc.keyframe_points: kp.interpolation = "LINEAR"        # no overshoot below zero scale
        elif not loop:                             # attacks still ease in and settle
            for kp in (fc.keyframe_points[0], fc.keyframe_points[-1]):
                kp.handle_left_type = kp.handle_right_type = "FREE"
        fc.modifiers.new("CYCLES"); fc.update()
rig["walk_speed_mps"] = round(STRIDE / (STANCE * 36 / FPS), 3)
rig["throw_release_time_s"] = round(16 / FPS, 3)              # CAST_WINDUP in zombie.ts
rig["shock_blend_in_s"] = .15                                 # SHOCK_WINDUP: crossfade into the loop over this
rig["shock_tick_s"] = round(SH_PULSE / FPS, 3)                # SHOCK_INTERVAL

# alert, run, reactions, falls and deaths are shared by the enemies (art/enemy_clips.py)
sys.path.insert(0, os.path.dirname(HERE))
sys.dont_write_bytecode = True
import enemy_clips
importlib.reload(enemy_clips)              # pick up edits when rerun inside an open Blender
kit = enemy_clips.Kit(rig, body, vl, rot=rot, arm=arm, leg=leg, hips=hips, idle=idle, ankle=AN, fps=FPS,
                      stance={"L": (.095, -.11, 0, 0, 16), "R": (-.095, .11, 0, 0, -24)},      # the feet in idle()
                      hang=("coil",), hidden=tuple(FX), nimble=True)
enemy_clips.build(kit, "Electrician", existing={"Idle": dict(frames=72, loop=True), "Walk": dict(frames=36, loop=True),
                                               "Shock": dict(frames=SH_FRAMES, loop=True),
                                               "Throw": dict(frames=32, loop=False, hit_s=rig["throw_release_time_s"])})
scn.frame_start, scn.frame_end = 0, 1439       # a whole number of repeats of every clip (72, 32, 24, 36)
scn.frame_set(4)

# ------------------------------------------------------------------ preview stage
wd = bpy.data.worlds.new("Electrician_World"); wd.use_nodes = True
bg = next(n for n in wd.node_tree.nodes if n.type == "BACKGROUND")
bg.inputs[0].default_value = (.006, .008, .018, 1); bg.inputs[1].default_value = 1.0
scn.world = wd
gm = bpy.data.meshes.new("Electrician_Ground"); gm.from_pydata([(-6, -6, 0), (6, -6, 0), (6, 6, 0), (-6, 6, 0)], [], [(0, 1, 2, 3)])
gmat = bpy.data.materials.new("Electrician_GroundMat"); gmat.use_nodes = True
gb = next(n for n in gmat.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
gb.inputs["Base Color"].default_value = (.035, .045, .07, 1); gb.inputs["Roughness"].default_value = .55
gm.materials.append(gmat); cprev.objects.link(bpy.data.objects.new("Electrician_Ground", gm))


def light(name, loc, col, e, size):
    l = bpy.data.lights.new("Electrician_" + name, "AREA"); l.color, l.energy, l.size = col, e, size
    o = bpy.data.objects.new("Electrician_" + name, l); o.location = loc
    o.rotation_euler = (Vector((0, 0, 1.05)) - Vector(loc)).to_track_quat("-Z", "Y").to_euler(); cprev.objects.link(o)

light("Key", (-1.2, -3.2, 2.9), (1, .90, .78), 95, 1.2)
light("RimWarm", (-2.0, 1.5, 1.7), (1, .45, .14), 120, .7)
light("RimCool", (2.0, 1.4, 1.9), (.18, .55, 1), 150, .7)
cam = bpy.data.objects.new("Electrician_Camera", bpy.data.cameras.new("Electrician_Camera")); cprev.objects.link(cam)
cam.data.lens = 60; cam.location = (-1.0, -4.3, 1.25)
cam.rotation_euler = (Vector((0, 0, .90)) - cam.location).to_track_quat("-Z", "Y").to_euler()
scn.camera = cam
scn.render.engine = "BLENDER_EEVEE"
scn.render.resolution_x, scn.render.resolution_y = 700, 1000
scn.view_settings.view_transform = "Standard"
vl.update()

# ------------------------------------------------------------------ export
for o in vl.objects: o.select_set(o in (rig, body), view_layer=vl)
vl.objects.active = rig
# Name the scene explicitly: without a window (background mode) Blender keeps the old one active.
with bpy.context.temp_override(scene=scn, view_layer=vl):
    bpy.ops.export_scene.gltf(filepath=os.path.join(HERE, "electrician.glb"), export_format="GLB", use_selection=True, use_active_scene=True,
                              export_animations=True, export_animation_mode="ACTIONS", export_yup=True,
                              export_extras=True, export_def_bones=False)
import json, struct
with open(os.path.join(HERE, "electrician.glb"), "rb") as fh:
    head_ = fh.read(20); gltf = json.loads(fh.read(struct.unpack("<I", head_[12:16])[0]))
assert [m_["name"] for m_ in gltf.get("meshes", [])] == ["Electrician_Mesh"] and gltf.get("skins"), "GLB is missing the skinned mesh"
rig.animation_data.action = bpy.data.actions["Electrician_Walk"]
scn.frame_set(4)
me.calc_loop_triangles()
result = dict(verts=len(me.vertices), tris=len(me.loop_triangles), bones=len(ad.bones), atlas_rows=ATLAS_USED,
              unweighted=sum(1 for v in me.vertices if not v.groups), walk=rig["walk_speed_mps"])

