"""Builds the Sprinter from death-grid: low-poly mesh, painted atlas, skeleton and actions.

Run inside Blender 5.x (Text Editor > Run, or --python). It rebuilds the scene
"Sprinter" and leaves every other scene alone. Units are metres, the character
faces -Y in Blender (= +Z in glTF / three.js) with its origin between the feet.
"""
import bpy, importlib, math, os, sys
import numpy as np
from bpy_extras import anim_utils
from mathutils import Matrix, Vector

HERE = globals().get("OUT_DIR") or os.path.dirname(os.path.abspath(__file__))
TEX = 256
SCENE = "Sprinter"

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
        if d.name.startswith("Sprinter"):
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
    "hips": (0, .005, .95), "spine": (0, .010, 1.045), "chest": (0, .012, 1.175),
    "neck": (0, .015, 1.415), "head": (0, -.005, 1.500), "headtop": (0, -.005, 1.715),
    "clav": (.025, .010, 1.385), "shoulder": (.168, .008, 1.365), "elbow": (.318, .016, 1.150),
    "wrist": (.446, -.020, .958), "knuckle": (.492, -.032, .886), "fingertip": (.530, -.042, .80),
    "hip": (.094, .004, .92), "knee": (.112, -.012, .505), "ankle": (.120, .022, .095),
    "toe": (.142, -.125, .04),
}
J = {k: Vector(v) for k, v in J.items()}
DZ = -.035               # head is authored at the Possessed's height, then lowered

# --- torso: tank top and bare shoulders share one loft, the neckline is painted
loft("torso", [body_ring(*r) for r in
     [(1.445, .052, -.056, .064), (1.415, .106, -.074, .092), (1.365, .164, -.100, .110), (1.292, .172, -.134, .118),
      (1.235, .156, -.128, .108), (1.155, .137, -.102, .094), (1.075, .134, -.098, .090), (.985, .160, -.112, .112)]],
     [{"chest": .7, "neck": .3}, {"chest": 1}, {"chest": 1}, {"chest": 1}, {"chest": .75, "spine": .25},
      {"spine": .8, "chest": .2}, {"spine": .75, "hips": .25}, {"hips": .85, "spine": .15}], density=112)

# --- joggers: pelvis
loft("pelvis", [body_ring(*r, segs=8) for r in
     [(1.03, .140, -.096, .092), (.945, .172, -.112, .128), (.865, .180, -.112, .138), (.800, .090, -.06, .085)]],
     [{"hips": .8, "spine": .2}, {"hips": 1}, {"hips": 1}, {"hips": 1}], caps=(False, True))

# --- neck
tube("neck", [(0, .018, 1.395), (0, .012, 1.450), (0, .002, 1.520)], [(.054, .060), (.046, .047), (.047, .046)],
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
        pts.append(Vector((w * math.copysign(abs(math.sin(a)) ** .85, math.sin(a)), y, z + DZ)))
    return pts


jaw = lambda f: [{"jaw": f, "head": 1 - f} if abs(d) <= 60 else {"head": 1} for d in ANG]
hd = [head_ring(1.504, .036, -.074, .036), head_ring(1.515, .046, -.100, .050, nose=.004),
      head_ring(1.537, .058, -.103, .066, nose=.004), head_ring(1.553, .064, -.101, .076, nose=-.001),
      head_ring(1.571, .069, -.103, .084, nose=.003), head_ring(1.588, .073, -.103, .090, nose=.020),
      head_ring(1.624, .076, -.102, .096, nose=.008, socket=.009), head_ring(1.645, .077, -.108, .100, nose=.003),
      head_ring(1.690, .075, -.096, .102), head_ring(1.727, .052, -.058, .080)]
loft("head", hd, [jaw(1), jaw(1), jaw(1), jaw(.45)] + [{"head": 1}] * 6, density=215, caps=(True, True))

for s in (1, -1):
    # ear
    c = Vector((s * .074, .008, 1.612 + DZ))
    ids = add_ring([c + Vector(p) for p in [(0, -.012, .018), (s * .015, .012, .022), (s * .010, .008, -.020), (0, -.008, -.022), (0, .016, .0)]], {"head": 1})
    isl = island("ear", 7, 9)
    add_face([ids[0], ids[1], ids[2], ids[3]], [(0, 9), (6, 9), (5, 0), (1, 0)], isl, c + Vector((-s * .03, .02, 0)))
    add_face([ids[1], ids[2], ids[4]], [(6, 9), (5, 0), (7, 5)], isl, c + Vector((0, -.05, 0)))
    # gold hoop: a flat six-sided band, turned to read from the front and the side
    c = Vector((s * .083, .004, 1.565 + DZ)); isl = island("gold", 12, 2)
    e1 = Vector((s * .55, -.83, 0)); e2 = Vector((0, 0, 1)); wd_ = e1.cross(e2) * .0045
    rg = [c + (e1 * math.cos(a) + e2 * math.sin(a)) * .021 for a in [math.pi / 3 * k for k in range(6)]]
    ia, ib = add_ring([p - wd_ for p in rg], {"head": 1}), add_ring([p + wd_ for p in rg], {"head": 1})
    for k in range(6):
        k2 = (k + 1) % 6
        add_face([ia[k], ia[k2], ib[k2], ib[k]], [(2 * k, 0), (2 * k + 2, 0), (2 * k + 2, 2), (2 * k, 2)], isl, c)

# --- ponytail: bun, pale tie, then tapered locs that fan up and curl over
TIE0, TAILD = Vector((0, .052, 1.722 + DZ)), Vector((0, .62, .78)).normalized()
TIE1 = TIE0 + TAILD * .058
tube("tie", [TIE0 - TAILD * .012, TIE0 + TAILD * .020, TIE1], [(.040, .040), (.027, .027), (.034, .034)], [{"head": 1}] * 3,
     segs=6, ref=(1, 0, 0), density=130, caps=(False, True))
rng = np.random.default_rng(11)
STRAND = [island("loc", 6, 24) for _ in range(3)]      # shared by all locs, saves atlas space
HAIRJ = [TIE1 + TAILD * -.01, TIE1 + Vector((0, .085, .065)), TIE1 + Vector((0, .165, .065)), TIE1 + Vector((0, .225, .005))]
side_ = Vector((1, 0, 0)); upv = TAILD.cross(side_) * -1
NLOC = 15
for i in range(NLOC):
    inner = i >= 10
    a = 2 * math.pi * (i / 10 if not inner else (i - 10) / 5 + .1)
    fan = (.35 if inner else .85) + .35 * rng.random()
    d = (TAILD + (side_ * math.cos(a) + upv * math.sin(a)) * fan).normalized()
    L = (.29 if inner else .25) * (.85 + .35 * rng.random())
    o = TIE1 - TAILD * .012 + (side_ * math.cos(a) + upv * math.sin(a)) * (.010 if inner else .021)
    curl = Vector((rng.uniform(-1, 1), rng.uniform(-.4, 1), rng.uniform(-.6, .6))) * .055
    pt = lambda t: o + d * L * t + Vector((0, .060, -.150)) * t * t + curl * math.sin(t * 5.2) * t
    rs, prev_ = [], None
    for t, r in ((0, .017), (.36, .0205), (.72, .0150)):
        p = pt(t); tn = (pt(t + .02) - p).normalized()
        u = tn.cross(Vector((.3, .2, 1))).normalized() if prev_ is None else (prev_ - tn * prev_.dot(tn)).normalized()
        prev_ = u; v = tn.cross(u)
        w = {"hair1": 1} if t == 0 else ({"hair1": .4, "hair2": .6} if t < .5 else {"hair2": .35, "hair3": .65})
        rs.append((p, add_ring([p + (u * math.cos(b) + v * math.sin(b)) * r for b in (0, 2.094, 4.189)], w)))
    tip = add_ring([pt(1)], {"hair3": 1})[0]
    isl = STRAND[i % 3]
    for (p0, r0), (p1, r1), v0 in ((rs[0], rs[1], 0), (rs[1], rs[2], 9)):
        for k in range(3):
            k2 = (k + 1) % 3
            add_face([r0[k], r0[k2], r1[k2], r1[k]], [(2 * k, v0), (2 * k + 2, v0), (2 * k + 2, v0 + 9), (2 * k, v0 + 9)], isl, (p0 + p1) / 2)
    for k in range(3):
        add_face([rs[2][1][k], rs[2][1][(k + 1) % 3], tip], [(2 * k, 18), (2 * k + 2, 18), (2 * k + 1, 24)], isl, rs[2][0])

for sfx, m in ((".L", 1), (".R", -1)):
    S = lambda p: Vector((p[0] * m, p[1], p[2]))
    P_ = {k: S(v) for k, v in J.items()}
    up, fo, ha, fi, cl = ("upper_arm" + sfx, "forearm" + sfx, "hand" + sfx, "fingers" + sfx, "shoulder" + sfx)
    th, sh, ft = "thigh" + sfx, "shin" + sfx, "foot" + sfx
    A = lambda a, b, t: P_[a].lerp(P_[b], t)

    # muscular bare arm, starting inside the shoulder
    tube("arm" + sfx, [S((.108, .008, 1.362)), S((.165, .008, 1.366)), A("shoulder", "elbow", .22), A("shoulder", "elbow", .52),
                       A("shoulder", "elbow", .86), P_["elbow"], A("elbow", "wrist", .16), A("elbow", "wrist", .38), A("elbow", "wrist", .97)],
         [(.060, .042), (.071, .053), (.069, .060), (.058, .053), (.044, .043), (.042, .044), (.050, .047), (.052, .046), (.029, .025)],
         [{"chest": .6, cl: .4}, {cl: .5, up: .5}, {up: 1}, {up: 1}, {up: .85, fo: .15}, {up: .5, fo: .5}, {up: .15, fo: .85}, {fo: 1}, {fo: .5, ha: .5}],
         segs=7, density=100)
    # hand
    d = (P_["knuckle"] - P_["wrist"]).normalized()
    f = Vector((0, -1, 0)); f = (f - d * f.dot(d)).normalized()
    palm = d.cross(f) * m
    if palm.x * m > 0: palm = -palm
    tube("hand" + sfx, [A("wrist", "knuckle", -.12), A("wrist", "knuckle", .42), A("wrist", "knuckle", 1.02)],
         [(.029, .023), (.041, .022), (.043, .017)], [{fo: .5, ha: .5}, {ha: 1}, {ha: 1}], segs=6, caps=(False, True))
    fist = m < 0                      # her right hand is modelled closed around the grip
    GRIP = P_["knuckle"] - d * .012 + palm * .030
    for i, (o, spread, L) in enumerate([(.031, .30, .084), (.011, .10, .094), (-.011, -.12, .090), (-.030, -.34, .074), (.034, 1.0, .070)]):
        thumb = i == 4
        base = (A("wrist", "knuckle", .40) if thumb else P_["knuckle"]) + f * o
        if fist and thumb:
            mid = base + palm * .034 + d * .012; tip = mid + d * .030 - f * .012
        elif fist:
            mid = base + d * .024 + palm * .022; tip = mid + palm * .030 - d * .034
        else:
            dr = (d + f * spread + palm * (.35 if thumb else -.10)).normalized()
            mid = base + dr * L * .5
            tip = mid + (dr * .75 + palm * .62).normalized() * L * .58
        dr = (mid - base).normalized()
        s = dr.cross(palm if abs(dr.dot(palm)) < .9 else d).normalized(); pn = s.cross(dr).normalized()
        if pn.dot(palm) < 0: pn = -pn
        rigid = thumb or fist
        b0 = {ha: 1}; b1 = {ha: 1} if rigid else {ha: .25, fi: .75}; b2 = {ha: 1} if rigid else {fi: 1}
        r = .0135
        tri = lambda c, r: [c - pn * r, c + s * r * .95 + pn * r * .7, c - s * r * .95 + pn * r * .7]
        back = base - dr * .010
        r0, r1 = add_ring(tri(back, r), b0), add_ring(tri(mid, r * .95), b1)
        t = add_ring([tip], b2)[0]
        isl = island("finger", 8, 11)
        for k in range(3):
            k2 = (k + 1) % 3
            add_face([r0[k], r0[k2], r1[k2], r1[k]], [(k * 8 / 3, 0), ((k + 1) * 8 / 3, 0), ((k + 1) * 8 / 3, 6), (k * 8 / 3, 6)], isl, (back + mid) / 2)
            add_face([r1[k], r1[k2], t], [(k * 8 / 3, 6), ((k + 1) * 8 / 3, 6), ((k + .5) * 8 / 3, 11)], isl, mid * .7 + tip * .3 + pn * .003)

    if fist:
        # facao on its own bone, so the game can detach it or drop it
        BL = (f * .50 + d * .87).normalized()            # blade direction
        BW = (d - BL * d.dot(BL)).normalized()           # towards the cutting edge
        BT = BL.cross(BW).normalized()
        WPN = (GRIP.copy(), GRIP + BL * .30)
        wp = {"weapon.R": 1}
        q = lambda l, e, t: GRIP + BL * l + BW * e + BT * t
        loft("grip", [[q(l, w, h), q(l, w, -h), q(l, -w, -h), q(l, -w, h)] for l, w, h in
                      ((-.075, .019, .012), (-.045, .013, .010), (.058, .014, .011), (.064, .024, .015), (.078, .024, .015))],
             [wp] * 5, density=100, caps=(True, True))
        # (distance, edge, spine): narrow neck, belly near the tip, swept-back point
        prof = [(.078, .018, -.018), (.20, .021, -.022), (.33, .030, -.026), (.44, .030, -.036), (.52, .008, -.052), (.575, -.052, -.062)]
        loft("blade", [[q(l, sp, 0), q(l, (e + sp) / 2, .0045 if j < 5 else .001), q(l, e, 0), q(l, (e + sp) / 2, -.0045 if j < 5 else -.001)]
                       for j, (l, e, sp) in enumerate(prof)], [wp] * 6, density=100)

    # joggers leg, gathered above the ankle
    tube("jog" + sfx, [S((.080, .008, .930)), S((.094, .006, .800)), S((.102, -.004, .660)), S((.109, -.012, .560)), S((.112, -.010, .495)),
                       S((.114, .004, .425)), S((.117, .022, .345)), S((.119, .024, .255)), S((.120, .023, .215))],
         [(.112, .088), (.110, .088), (.094, .084), (.077, .073), (.071, .069), (.069, .066), (.077, .068), (.063, .058), (.046, .044)],
         [{"hips": .6, th: .4}, {"hips": .12, th: .88}, {th: 1}, {th: .9, sh: .1}, {th: .5, sh: .5}, {th: .1, sh: .9}, {sh: 1}, {sh: 1}, {sh: 1}],
         segs=8, power=.92, density=98)
    # ankle + sock
    tube("ankle" + sfx, [S((.119, .023, .245)), S((.120, .023, .165)), S((.120, .022, .085))], [(.036, .033), (.033, .031), (.042, .038)],
         [{sh: 1}, {sh: .8, ft: .2}, {ft: 1}], segs=6, density=100)
    # chunky sneaker
    yaw = Matrix.Rotation(math.radians(8 * m), 3, "Z")
    R = lambda x, y, z: P_["ankle"] * 1 + yaw @ Vector((x * m, y, z)) - Vector((0, 0, P_["ankle"].z))
    tube("shoe" + sfx, [R(0, .066, .072), R(0, .038, .080), R(0, -.015, .078), R(.003, -.070, .064), R(.005, -.125, .053), R(.006, -.168, .045)],
         [(.034, .032), (.050, .042), (.047, .043), (.035, .048), (.026, .048), (.013, .034)], [{ft: 1}] * 6, segs=7, ref=(0, 0, 1),
         density=125, caps=(True, True))
    out = [(0, .084), (.036, .066), (.042, -.01), (.058, -.090), (.052, -.155), (.012, -.190), (-.034, -.168), (-.049, -.10), (-.042, -.01), (-.036, .066)]
    loft("sole", [[R(x * .96, y * .97, .044) for x, y in out], [R(x, y, 0) for x, y in out]], [{ft: 1}] * 2, density=100, caps=(True, True))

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
    "skin": hexc("2a120d 4c2417 733a22 965030 b46a40 cd8857 e3a878"),
    "teal": hexc("06191c 0b2a2e 114046 19595f 24747a 3a9094 62aeac"),
    "jog": hexc("141118 211c27 2f2937 3f3747 51485a 686070 857d8b"),
    "white": hexc("2f2a2e 575053 837a79 aba19c cbc2ba e4ddd3 f6f1e8"),
    "gold": hexc("2a1507 542a0c 8a4b13 b9751f dd9f35 f4c75c ffe89a"),
    "steel": hexc("25262b 41444b 62666e 858a91 a9adb1 cccfd0 eef0ee"),
    "hair": hexc("0d0706 1b0e0a 2d170f 442316 5e3220 7a4529 8f5633"),
    "blood": hexc("1a0405 2e0707 480b0a 64100d 801812 9a2418 ac3422"),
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


skin_sh = sh.copy()
is_ = lambda *n: np.isin(base, n)
ax = np.abs(X)
LOWER = np.arange(TEX)

# ---- skin with defined muscle
SK = is_("arm", "hand", "finger", "neck", "ankle", "torso")
sh[SK] = (.52 + .17 * nz - .08 * ny + .16 * (noise(pos, (30,) * 3, 1) - .5) + .08 * (noise(pos, (90,) * 3, 2) - .5))[SK]
ARM = is_("arm")
def along(a, b):
    a, b = np.array(J[a][:]), np.array(J[b][:])
    q = np.stack([ax, Y, Z], -1) - a; d = b - a
    return (q @ d) / (d @ d)
tu, tf = along("shoulder", "elbow"), along("elbow", "wrist")
upper = ARM & (Z > 1.15); lower = ARM & ~upper
sh[upper & (np.abs(tu - .40 - .9 * np.abs(Y - .01)) < .035)] -= .10          # deltoid cut
sh[upper & front & (np.abs(tu - .60) < .13)] += .13                          # biceps
sh[lower & (np.abs(tf - .26) < .13) & (np.abs(Y + .002) < .03)] += .10       # forearm
sh[lower & (np.abs(noise(pos, (26, 26, 9), 61) - .5) < .025)] -= .13         # veins and tendons
sh[is_("neck")] -= .16
sh[is_("neck") & (np.abs(ax - .022 - .3 * (Z - 1.42)) < .005) & front] += .12
sh[is_("finger") & (lv < 2)] -= .12
put(is_("finger") & (lv > 9), "nail", .60)
put(is_("hand", "arm") & (noise(pos, (34, 34, 22), 64) > .90), "blood", None, -.10)

# ---- tank top
TO = base == "torso"
fz = np.clip((Z - 1.335) / .10, 0, 1)                         # front scoop, racer back
neckF = np.where(Z > 1.338, .034 + .036 * np.sqrt(fz), 0)
neckB = np.where(Z > 1.375, .030 + .8 * (Z - 1.375), 0)
armF = np.where(Z > 1.262, .166 - .046 * np.clip((Z - 1.262) / .09, 0, 1) ** .7, 9)
armB = np.where(Z > 1.215, .150 - .078 * np.clip((Z - 1.215) / .12, 0, 1) ** .7, 9)
fr_t = ny < .05
inner, outer = np.where(fr_t, neckF, neckB), np.where(fr_t, armF, armB)
cloth = TO & (ax > inner) & (ax < outer)
trim = cloth & (((ax - inner < .0095) & (inner > 0)) | (outer - ax < .0095) | (fr_t & (np.abs(Z - 1.334) < .005) & (ax < .040)))
bare = TO & ~cloth
sh[bare & front & (np.abs(Z - 1.392 - .22 * ax) < .006)] += .14               # collar bones
sh[bare & front & (ax < .006)] -= .12
sh[bare & (ny > .1) & (np.abs(ax - .085 + .4 * (Z - 1.33)) < .007)] -= .16    # shoulder blades
folds = noise(pos, (17, 17, 7), 11) - .5
put(cloth, "teal", .50 + .15 * nz - .07 * ny + .34 * folds + .08 * (noise(pos, (80,) * 3, 12) - .5))
bust = cloth & front
sh[bust] -= (.24 * np.exp(-((Z - 1.213 - .10 * np.abs(ax - .075)) / .011) ** 2) * (ax < .135))[bust]
sh[bust] += (.13 * np.exp(-((Z - 1.275) / .028) ** 2))[bust]
sh[bust & (ax < .008) & (Z > 1.21)] -= .10
sh[cloth & (Z < 1.19) & (np.abs(noise(pos, (12, 12, 26), 14) - .5) < .05)] -= .15   # creases at the waist
sh[cloth] -= (.20 * np.clip((ax - .105) / .05, 0, 1))[cloth]
sh[cloth & (Z < 1.0)] -= .12
tr = cloth & front & (noise(pos, (34, 34, 26), 21) > .93)
put(tr, "skin", .40)
put(cloth & (noise(pos, (24, 24, 20), 22) > .92), "blood", None, -.06)
put(trim, "white", sh + .28)
def glyph(rows, cx, cz, cw, ch, where, flip=1):
    c = np.floor((X * flip - cx) / cw + len(rows[0]) / 2).astype(int); r = np.floor((cz - Z) / ch + len(rows) / 2).astype(int)
    ok = where & (c >= 0) & (c < len(rows[0])) & (r >= 0) & (r < len(rows))
    g = np.array([[ch_ == "#" for ch_ in row] for row in rows])
    return ok & g[np.clip(r, 0, len(rows) - 1), np.clip(c, 0, len(rows[0]) - 1)]
put(glyph(["###", "#.#", "###", "..#", "###"], 0, 1.248, .0150, .0125, bust), "white", .80)
put(glyph(["####", "#..#", "####"], 0, 1.325, .0110, .0110, cloth & (ny > .2)), "white", .66)

# ---- joggers
LG = base == "jog"
DN = LG | (base == "pelvis")
put(DN, "jog", .47 + .16 * nz - .08 * ny + .42 * (noise(pos, (17, 17, 9), 41) - .5) + .12 * (noise(pos, (85,) * 3, 42) - .5))
sh[LG & front] += (.13 * np.exp(-((Z - .70) / .09) ** 2) - .07 * np.exp(-((Z - .545) / .012) ** 2) + .10 * np.exp(-((Z - .505) / .022) ** 2))[LG & front]
sh[LG & (ny > .1) & (np.abs(Z - .50) < .012)] -= .18                                   # back of the knee
sh[LG & (np.abs(noise(pos, (14, 14, 22), 43) - .5) < .035) & (Z < .42)] -= .17         # gathered cloth
sh[(base == "pelvis") & front & (ax < .006)] -= .18
sh[(base == "pelvis") & (ny > .2) & (ax < .008)] -= .20
sh[(base == "pelvis") & (Z > .995)] -= .10
wI = np.array([i["w"] for i in ISL] + [1])[own]
u0 = np.where(np.char.endswith(part, ".R"), .75, .25) * wI                             # outer seam
du = np.abs(lu - u0)
stripe = (LG & (du > .7) & (du < 2.9)) | ((base == "pelvis") & (np.abs(nx) > .5) & (np.abs(Y - .006) > .006) & (np.abs(Y - .006) < .029) & (Z > .83))
put(stripe, "white", .70 + .25 * (noise(pos, (30,) * 3, 44) - .5))
cuff = LG & (Z < .240)
sh[cuff] -= .16
sh[LG & (Z < .262) & (Z >= .240)] += .06
put(DN & ~stripe & (noise(pos, (16, 16, 12), 45) > .86), "blood", None, -.16)

# ---- sock and sneakers
put(is_("ankle") & (Z < .142), "white", .66)
sh[is_("ankle") & (Z < .142) & (np.floor(Z / .010) % 2 < 1)] -= .10
SHOE = base == "shoe"
yo = Y - J["ankle"].y
put(SHOE, "white", .66 + .16 * nz + .16 * (noise(pos, (45,) * 3, 81) - .5))
top = SHOE & (nz > .45)
sh[top & (yo < -.02) & (yo > -.105) & (np.floor((yo + .2) / .0145) % 2 < 1)] -= .30   # laces
sh[SHOE & ~top & (np.abs(Z - .058 + .25 * (yo + .05)) < .006) & (yo < .05)] -= .26     # side panels
sh[SHOE & (np.abs(yo + .115) < .006)] -= .20                                          # toe cap seam
sh[SHOE & (yo > .035) & (Z > .09)] -= .22                                             # collar
SL = is_("sole")
put(SL, "white", .78)
sh[SL & (Z < .012)] = .24
sh[SL & (np.abs(Z - .024) < .005)] -= .16
tread = SL & (nz < -.8)
put(tread, "white", np.where((np.floor(yo / .016) + np.floor(ax / .020)) % 2 < 1, .20, .38))
put(is_("shoe") & (noise(pos, (30,) * 3, 82) > .93), "blood", None, -.02)

# ---- head (ZH: height before the head was lowered)
ZH = Z - DZ
HD = base == "head"
fr = HD & (Y < -.02)
sh[HD] = (.58 + .11 * nz - .10 * ny + .13 * (noise(pos, (24,) * 3, 71) - .5))[HD]
sh[fr & (np.abs(ax - .047) < .013) & (np.abs(ZH - 1.574 - .5 * (ax - .047)) < .010)] -= .17     # cheeks
sh[fr & (np.abs(ax - .044) < .015) & (np.abs(ZH - 1.600) < .006)] += .13
sh[fr & (ax < .005) & (ZH > 1.590) & (ZH < 1.640)] += .12
sh[fr & (ax > .008) & (ax < .016) & (ZH > 1.584) & (ZH < 1.612)] -= .17
sh[fr & (np.abs(ax - .007) < .0045) & (np.abs(ZH - 1.584) < .003)] = .08
sh[fr & (np.abs(ax - .006) < .0028) & (np.abs(ZH - 1.648) < .009)] -= .22                       # frown
sh[fr & (np.abs(ZH - 1.664 - .15 * ax) < .0024) & (ax < .035)] -= .13
sh[fr & (np.abs(ax - .028 - .5 * (1.585 - ZH)) < .0028) & (ZH < 1.587) & (ZH > 1.560)] -= .16   # snarl lines
put(fr & (((ax - .031) / .023) ** 2 + ((ZH - 1.624) / .015) ** 2 < 1), "skin", .14)
put(fr & (np.abs(ZH - (1.6365 + .44 * (ax - .012))) < .0038) & (ax > .009) & (ax < .052), "hair", .16)
jawl = HD & (Y < .02) & (ZH < 1.585) & (ZH > 1.512)                          # even, clean lower face
sh[jawl] = np.clip(sh[jawl], .60, .68)
sh[fr & (ZH > 1.556) & (ZH < 1.587) & (ax < .055)] += .12        # this strip faces down, so lift it
mz = ZH - 1.5535 + 4.5 * ax ** 2 * (1 + 4 * ax)            # corners pulled down
lips = fr & ((X / .031) ** 2 + (mz / .0165) ** 2 < 1)
put(lips, "skin", np.where(ZH > 1.553, .50, .38))
mouth = fr & ((X / .027) ** 2 + (mz / .0138) ** 2 < 1)
put(mouth, "blood", .04)
rowU, rowL = mouth & (mz > .0050), mouth & (mz < -.0095) & (ax < .017)
put((rowU | rowL) & ~(np.sin(X * 1000) > .72), "white", .90)
put(mouth & (np.abs(mz + .0055) < .0032) & (ax < .013), "blood", .50)                           # tongue
# hair pulled back towards the tie, with streaks that follow the pull
hairline = np.where(Y < -.02, 1.676 - .55 * np.clip(ax - .038, 0, 1), np.where(Y < .022, 1.628, 1.590 - .28 * np.clip(Y - .03, 0, 1))) \
    + .006 * (noise(pos, (90, 90, 1), 75) - .5)
HR = HD & (ZH > hairline)
tq = pos - np.array(TIE0[:])
swirl = np.arctan2(tq[..., 0], tq[..., 2] * -1 + .02)
put(HR, "hair", .42 + .26 * np.sin(swirl * 26 + 2 * noise(pos, (20,) * 3, 77)) + .16 * nz)
sh[HR & (ZH - hairline < .006)] -= .12
LOC = base == "loc"
put(LOC, "hair", .30 + .10 * (np.floor(lv / 2) % 2) + .16 * (np.floor(lu) % 3 == 1) + .20 * (lv / 24))
put(LOC & (lv > 21), "gold", .42)                                                               # warm tips
put(is_("tie"), "hair", .26); put(is_("tie") & (np.abs(lv - 4) < 1.6) & (lh > 6) & (wI > 18), "white", .62)
put(is_("gold"), "gold", .52 + .30 * (np.floor(lu / 2) % 2))
sh[base == "ear"] -= .08

# ---- facao
BLD = base == "blade"
rel = pos - np.array(GRIP[:]); bl, bw = rel @ np.array(BL[:]), rel @ np.array(BW[:])
eH = np.interp(bl, [p[0] for p in prof], [p[1] for p in prof]); sH = np.interp(bl, [p[0] for p in prof], [p[2] for p in prof])
v_ = (bw - sH) / np.maximum(eH - sH, 1e-3)
put(BLD, "steel", .58 + .14 * (noise(pos, (22,) * 3, 91) - .5) + .06 * np.sin(bl * 40))
sh[BLD & (v_ > .76)] += .28
sh[BLD & (v_ < .20)] -= .20
rust = BLD & (noise(pos, (30,) * 3, 92) > .76)
put(rust, "gold", .22)
put(BLD & (noise(pos, (20,) * 3, 93) + .25 * (v_ - .5) > .72) & (bl > .25), "blood", .50)
put(is_("grip"), "nail", .42 + .20 * (np.floor(bl / .018) % 2)); put(is_("grip") & (bl > .057), "steel", .40)

# eyes
er = ((ax - .031) / .0148) ** 2 + ((ZH - 1.6225 - .24 * (ax - .031)) / .0068) ** 2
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

img = image("Sprinter_Color", np.dstack([rgb, alpha]))
img_e = image("Sprinter_Glow", np.dstack([glow, np.ones((TEX, TEX))]))

# ------------------------------------------------------------------ Blender objects
scn = bpy.data.scenes.new(SCENE)
if bpy.context.window: bpy.context.window.scene = scn
cchar = bpy.data.collections.new("Sprinter_Character"); scn.collection.children.link(cchar)
cprev = bpy.data.collections.new("Sprinter_Preview"); scn.collection.children.link(cprev)

me = bpy.data.meshes.new("Sprinter_Mesh")
me.from_pydata([v[:] for v in V], [], [f[0] for f in F])
uvl = me.uv_layers.new(name="UVMap")
li = 0
for ids, uvs, isl in F:
    for u, v in uvs:
        uvl.data[li].uv = ((u + ISL[isl]["x"]) / TEX, (v + ISL[isl]["y"]) / TEX); li += 1
me.update()
body = bpy.data.objects.new("Sprinter", me); cchar.objects.link(body)

mt = bpy.data.materials.new("Sprinter_Mat")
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
ad = bpy.data.armatures.new("Sprinter_Skeleton")
rig = bpy.data.objects.new("Sprinter_Rig", ad); cchar.objects.link(rig)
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
for i in range(3):
    bone(f"hair{i + 1}", HAIRJ[i], HAIRJ[i + 1], "head" if i == 0 else f"hair{i}", i > 0)
for sfx, m in ((".L", 1), (".R", -1)):
    q = {k: Vector((v.x * m, v.y, v.z)) for k, v in J.items()}
    bone("shoulder" + sfx, q["clav"], q["shoulder"], "chest")
    bone("upper_arm" + sfx, q["shoulder"], q["elbow"], "shoulder" + sfx, True)
    bone("forearm" + sfx, q["elbow"], q["wrist"], "upper_arm" + sfx, True)
    bone("hand" + sfx, q["wrist"], q["knuckle"], "forearm" + sfx, True)
    if m > 0: bone("fingers" + sfx, q["knuckle"], q["fingertip"], "hand" + sfx, True)
    else: bone("weapon" + sfx, WPN[0], WPN[1], "hand" + sfx)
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


def arm(s, down=0, fwd=0, elbow=20, wrist=0, curl=0, twist=0, shrug=0, yaw=0, blade=0):
    """down: lower from the A-pose; fwd: swing to the front; elbow: flex; yaw: across the body; blade: tip the facao."""
    m = 1 if s == "L" else -1; x = "." + s
    rot("shoulder" + x, y=-shrug * m)
    q = Matrix.Rotation(rad(-fwd), 3, "X") @ Matrix.Rotation(rad(down * m), 3, "Y")
    q = Matrix.Rotation(rad(-yaw * m), 3, "Z") @ q
    d = Vector((.59 * m, 0, -.81)).normalized()
    q = q @ Matrix.Rotation(rad(twist * m), 3, d)
    R = rest["upper_arm" + x].to_3x3()
    PB["upper_arm" + x].rotation_quaternion = (R.inverted() @ q @ R).to_quaternion()
    ax = d.cross(Vector((0, -1, 0))).normalized()
    rot("forearm" + x, axis=ax, ang=elbow)
    palm = Vector((-.81 * m, 0, -.59))
    pax = d.cross(palm).normalized()
    rot("hand" + x, axis=pax, ang=wrist)
    if s == "L": rot("fingers" + x, axis=pax, ang=curl)
    else: rot("weapon" + x, axis=Vector(WPN[1] - WPN[0]).cross(Vector((0, -1, 0))).normalized(), ang=blade)


def frame(d, side):
    z = d.normalized(); x = (side - z * side.dot(z)).normalized(); y = z.cross(x)
    return Matrix((x, y, z)).transposed()


def leg(s, ankle, pitch=0, yaw=0):
    """Two-bone IK solved once and stored as plain FK keys, so nothing needs baking for export."""
    x = "." + s
    vl.update()
    H = PB["thigh" + x].head.copy(); T = Vector(ankle)
    sp, cp = math.sin(rad(pitch)), math.cos(rad(pitch))
    T.z = max(T.z, .190 * sp + .095 * cp, -.084 * sp + .095 * cp)     # toe and heel stay above the floor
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


def hair(x, z=0, y=0):
    for i, g in ((1, .45), (2, .8), (3, 1.1)): rot(f"hair{i}", x * g, y * g, z * g)


def idle(t):
    """Coiled and breathing, facao low."""
    br = sin(t, 0, 2)
    hips(.016 * sin(t), .020, -.085 + .006 * br, 12, 1.5 * sin(t), -6 + 2 * sin(t, .2))
    upper((9 + 1.5 * br, 0, 2), (9 + 2.5 * br, 0, 3), (4, 0, 0), (-25 - 2 * br, 4 * sin(t, .3), 1 + 5 * sin(t, .55)), 7 + 5 * br)
    arm("L", 6, 22 + 3 * br, 48 + 4 * sin(t, .2), 6, 22 + 12 * sin(t, .1, 2), shrug=3 * br)
    arm("R", 2, 2 + 3 * br, 28 + 4 * sin(t, .6), 0, shrug=3 * br, yaw=-8, blade=-14 + 4 * sin(t, .4))
    hair(-3 + 4 * sin(t, .15, 2), 5 * sin(t, .35))
    leg("L", (AN.x + .075, AN.y - .13, AN.z), 0, 14); leg("R", (-AN.x - .085, AN.y + .12, AN.z), 0, -26)


STANCE, FRONT, BACK = .28, -.36, .42
SWING = [(.42, .235, 58), (.56, .43, 88), (.36, .56, 86), (-.06, .50, 42), (-.38, .36, 2), (-.50, .20, -14), (FRONT, .095, -4)]


def stride(p):
    """Ankle (y, z, pitch). The planted part moves at constant speed, so the feet grip the floor."""
    p %= 1
    if p < STANCE:
        k = p / STANCE
        r = smooth((k - .35) / .65)
        return mix(FRONT, BACK, k), .095, mix(-4, 58, r) if k > 0 else -4
    return spline((p - STANCE) / (1 - STANCE), SWING)


def run(t):
    """Flat-out sprint: two flight phases per cycle, facao trailing low."""
    yl, zl, pl = stride(t); yr, zr, pr = stride(t + .5)
    c, bob = cos(t, -.07), cos(t, -.14, 2)
    hips(.012 * c, 0, -.075 - .040 * bob, 20, -3 * c, -13 * c)
    upper((13, 2 * c, 9 * c), (15 + 2 * bob, 2 * c, 15 * c), (2, 0, -4 * c), (-40 - 2 * bob, 0, -8 * c), 17 + 5 * bob)
    arm("L", 16, 8 - 62 * c, 92 + 12 * c, 4, 34, yaw=10)
    arm("R", -4, -26 + 30 * c, 40 + 14 * c, 0, yaw=-6, blade=-28 + 6 * c)
    hair(20 + 12 * sin(t, .05, 2), 10 * sin(t, .1))
    leg("L", (AN.x - .045, yl, zl), pl, 2); leg("R", (-AN.x + .045, yr, zr), pr, -2)


# pose tuples: down, fwd, elbow, wrist, yaw, blade
R_LOW, R_HIGH, R_COCK = (2, 2, 28, 0, -8, -14), (10, 150, 72, 0, -8, -8), (-16, 156, 64, 0, -10, -6)
R_BACK = (-4, 44, 62, 0, -4, 12)          # lifts the blade clear of her legs on the way back
R_HIT, R_THRU = (16, 78, 8, 4, 30, 6), (16, 58, 14, 8, 50, -6)
L_LOW, L_OPEN, L_BACK = (6, 22, 48, 6, 0, 22), (-6, 58, 62, -10, -18, 4), (4, -34, 62, 10, 0, 36)


def armR(v): arm("R", v[0], v[1], v[2], v[3], yaw=v[4], blade=v[5])
def armL(v): arm("L", v[0], v[1], v[2], v[3], v[5], yaw=v[4])


def slash(t):
    """Overhead wind-up, diagonal cut to her left. Contact at t = .5."""
    armR(keys(t, [(0, R_LOW), (.32, R_COCK), (.40, R_COCK), (.52, R_HIT), (.66, R_THRU), (.84, R_BACK), (1, R_LOW)]))
    armL(keys(t, [(0, L_LOW), (.32, L_OPEN), (.52, L_BACK), (.66, L_BACK), (1, L_LOW)]))
    a = lambda i, c, h, f_: keys(t, [(0, i), (.36, c), (.52, h), (.66, f_), (1, i)])
    hips(0, *a((.020, -.085), (.060, -.075), (-.110, -.150), (-.130, -.165)), *a((12, 0, -6), (2, 0, -20), (18, 0, 12), (22, 0, 18)))
    upper(a((9, 0, 2), (-7, 0, -10), (14, 0, 12), (17, 0, 16)), a((9, 0, 3), (-10, 0, -14), (16, 0, 18), (20, 0, 24)),
         (4, 0, 0), a((-25, 0, 1), (-2, 0, 34), (-38, 0, -32), (-46, 0, -42)), a(7, 16, 27, 18))
    hair(a(-3, 12, -26, 14), a(0, 8, -12, 10))
    k = keys(t, [(0, 0), (.30, 0), (.50, 1), (.68, 1), (.96, 0), (1, 0)])
    leg("L", (AN.x + .075, AN.y - .13 - .20 * k, AN.z + (.08 * math.sin(math.pi * k) if 0 < k < 1 else 0)), -8 * math.sin(math.pi * k), 14)
    leg("R", (-AN.x - .085, AN.y + .12, AN.z), 26 * k, -26)


def leap(t):
    """Crouch, spring, tuck in the air, land into a low cut. In place: the game moves her forward."""
    a = lambda *v: keys(t, list(zip((0, .13, .25, .37, .50, .62, 1), v)))
    z = a(-.085, -.340, .130, .330, -.230, -.300, -.085)
    armR(keys(t, [(0, R_LOW), (.13, R_HIGH), (.25, R_COCK), (.37, R_COCK), (.50, R_HIT), (.64, R_THRU), (.82, R_BACK), (1, R_LOW)]))
    armL(a(L_LOW, (10, -30, 50, 10, 0, 30), (-14, 60, 40, -14, -10, 0), (-18, 72, 46, -16, -20, 0), L_BACK, L_BACK, L_LOW))
    hips(0, a(.020, .060, -.060, -.060, -.060, -.080, .020), z,
         *a((12, 0, -6), (30, 0, -10), (14, 0, -16), (4, 0, -18), (26, 0, 10), (32, 0, 16), (12, 0, -6)))
    upper(a((9, 0, 2), (16, 0, -4), (4, 0, -10), (-6, 0, -12), (18, 0, 12), (22, 0, 16), (9, 0, 2)),
         a((9, 0, 3), (14, 0, -6), (0, 0, -12), (-10, 0, -14), (18, 0, 16), (22, 0, 22), (9, 0, 3)), (4, 0, 0),
         a((-25, 0, 1), (-52, 0, 18), (-18, 0, 30), (0, 0, 32), (-50, 0, -28), (-58, 0, -40), (-25, 0, 1)), a(7, 12, 24, 30, 28, 18, 7))
    hair(a(-3, 14, -34, 6, 38, -20, -3))
    air = lambda s: a(0, 0, s, s, 0, 0, 0)
    lz = lambda tuck: AN.z + a(0, 0, tuck * .55, tuck, 0, 0, 0)
    leg("L", (AN.x + .075, AN.y - .13 + a(0, 0, -.12, -.10, -.14, -.14, 0), lz(.76)), a(0, 0, 10, 8, 0, 0, 0), 14)
    leg("R", (-AN.x - .085, AN.y + .12 + a(0, 0, .26, .04, .06, .06, 0), lz(.68)), a(0, 8, 58, 36, 24, 28, 0), -20)


# Legs and hips get a key every other frame so the feet stay put; the upper body only
# gets its real poses, which keeps it easy to edit by hand.
DENSE = ("hips", "thigh.L", "shin.L", "foot.L", "thigh.R", "shin.R", "foot.R")
CLIPS = (("Idle", idle, 72, 6, 9), ("Slash", slash, 16, 1, 2), ("Leap", leap, 24, 1, 2), ("Run", run, 14, 1, 2))
rig.animation_data_create()
for name, fn, frames, legstep, topstep in CLIPS:
    act = bpy.data.actions.new("Sprinter_" + name); act.use_fake_user = True
    rig.animation_data.action = act
    loop = name in ("Idle", "Run")
    prev = {}
    for fr_ in range(0, frames + 1):
        L_, T_ = fr_ % legstep == 0, fr_ % topstep == 0
        if not (L_ or T_): continue
        fn((fr_ / frames) % 1 if loop else fr_ / frames)
        for p in PB:
            if p.name == "root" or not (L_ if p.name in DENSE else T_): continue
            q = p.rotation_quaternion
            if p.name in prev and prev[p.name].dot(q) < 0: p.rotation_quaternion = -q
            prev[p.name] = p.rotation_quaternion.copy()
            p.keyframe_insert("rotation_quaternion", frame=fr_, group=p.name)
        if L_: PB["hips"].keyframe_insert("location", frame=fr_, group="hips")
    act.use_frame_range = True; act.frame_start, act.frame_end = 0, frames
    act.use_cyclic = loop
    # Repeat every clip in Blender. It also makes the automatic handles look across the seam,
    # so loops keep their speed there instead of easing to a stop.
    for fc in anim_utils.action_get_channelbag_for_slot(act, act.slots[0]).fcurves:
        if not loop:                               # attacks still ease in and settle
            for kp in (fc.keyframe_points[0], fc.keyframe_points[-1]):
                kp.handle_left_type = kp.handle_right_type = "FREE"
        fc.modifiers.new("CYCLES"); fc.update()
rig["run_speed_mps"] = round((BACK - FRONT) / (STANCE * 14 / FPS), 3)
rig["slash_hit_time_s"] = round(8 / FPS, 3)
rig["leap_hit_time_s"] = round(12 / FPS, 3)       # SLASH in zombie.ts
scn.frame_start, scn.frame_end = 0, 1007       # a whole number of repeats of every clip (72, 14, 16, 24)
scn.frame_set(4)

# alert, reactions, falls, deaths and evades are shared by the enemies (art/enemy_clips.py)
sys.path.insert(0, os.path.dirname(HERE))
sys.dont_write_bytecode = True
import enemy_clips
importlib.reload(enemy_clips)              # pick up edits when rerun inside an open Blender
kit = enemy_clips.Kit(rig, body, vl, rot=rot, arm=arm, leg=leg, hips=hips, idle=idle, ankle=AN, fps=FPS,
                      stance={"L": (.075, -.13, 0, 0, 14), "R": (-.085, .12, 0, 0, -26)},      # the feet in idle()
                      hang=("hair1", "hair2", "hair3"), held=("weapon.R",), nimble=True)
enemy_clips.build(kit, "Sprinter", run=False, evade=True,
                  existing={"Idle": dict(frames=72, loop=True), "Run": dict(frames=14, loop=True),
                            "Slash": dict(frames=16, loop=False, hit_s=rig["slash_hit_time_s"]),
                            "Leap": dict(frames=24, loop=False, hit_s=rig["leap_hit_time_s"])})

# ------------------------------------------------------------------ preview stage
wd = bpy.data.worlds.new("Sprinter_World"); wd.use_nodes = True
bg = next(n for n in wd.node_tree.nodes if n.type == "BACKGROUND")
bg.inputs[0].default_value = (.006, .008, .018, 1); bg.inputs[1].default_value = 1.0
scn.world = wd
gm = bpy.data.meshes.new("Sprinter_Ground"); gm.from_pydata([(-6, -6, 0), (6, -6, 0), (6, 6, 0), (-6, 6, 0)], [], [(0, 1, 2, 3)])
gmat = bpy.data.materials.new("Sprinter_GroundMat"); gmat.use_nodes = True
gb = next(n for n in gmat.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
gb.inputs["Base Color"].default_value = (.035, .045, .07, 1); gb.inputs["Roughness"].default_value = .55
gm.materials.append(gmat); cprev.objects.link(bpy.data.objects.new("Sprinter_Ground", gm))


def light(name, loc, col, e, size):
    l = bpy.data.lights.new("Sprinter_" + name, "AREA"); l.color, l.energy, l.size = col, e, size
    o = bpy.data.objects.new("Sprinter_" + name, l); o.location = loc
    o.rotation_euler = (Vector((0, 0, 1.05)) - Vector(loc)).to_track_quat("-Z", "Y").to_euler(); cprev.objects.link(o)

light("Key", (-1.2, -3.2, 2.9), (1, .90, .78), 95, 1.2)
light("RimWarm", (-2.0, 1.5, 1.7), (1, .45, .14), 120, .7)
light("RimCool", (2.0, 1.4, 1.9), (.18, .55, 1), 150, .7)
cam = bpy.data.objects.new("Sprinter_Camera", bpy.data.cameras.new("Sprinter_Camera")); cprev.objects.link(cam)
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
    bpy.ops.export_scene.gltf(filepath=os.path.join(HERE, "sprinter.glb"), export_format="GLB", use_selection=True, use_active_scene=True,
                              export_animations=True, export_animation_mode="ACTIONS", export_yup=True,
                              export_extras=True, export_def_bones=False)
import json, struct
with open(os.path.join(HERE, "sprinter.glb"), "rb") as fh:
    head_ = fh.read(20); gltf = json.loads(fh.read(struct.unpack("<I", head_[12:16])[0]))
assert [m_["name"] for m_ in gltf.get("meshes", [])] == ["Sprinter_Mesh"] and gltf.get("skins"), "GLB is missing the skinned mesh"
rig.animation_data.action = bpy.data.actions["Sprinter_Run"]
scn.frame_set(4)
me.calc_loop_triangles()
result = dict(verts=len(me.vertices), tris=len(me.loop_triangles), bones=len(ad.bones), atlas_rows=ATLAS_USED,
              unweighted=sum(1 for v in me.vertices if not v.groups), speed=rig["run_speed_mps"])
