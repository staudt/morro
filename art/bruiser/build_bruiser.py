"""Builds the Bruiser from death-grid: low-poly mesh, painted atlas, skeleton and actions.

Run inside Blender 5.x (Text Editor > Run, or --python). It rebuilds the scene
"Bruiser" and leaves every other scene alone. Units are metres, the character
faces -Y in Blender (= +Z in glTF / three.js) with its origin between the feet.
"""
import bpy, importlib, json, math, os, sys
import numpy as np
from bpy_extras import anim_utils
from mathutils import Matrix, Quaternion, Vector

HERE = globals().get("OUT_DIR") or os.path.dirname(os.path.abspath(__file__))
TEX = 256
SCENE = "Bruiser"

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
        if d.name.startswith("Bruiser"):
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


J = {  # joint positions (left side = +X); he stands about 2.08 m
    "hips": (0, .010, 1.080), "spine": (0, .015, 1.200), "chest": (0, .018, 1.400),
    "neck": (0, .022, 1.700), "head": (0, -.008, 1.800), "headtop": (0, -.008, 2.050),
    "clav": (.040, .012, 1.655), "shoulder": (.302, .010, 1.618), "elbow": (.502, .020, 1.323),
    "wrist": (.686, -.030, 1.076), "knuckle": (.752, -.048, .988), "fingertip": (.800, -.061, .924),
    "hip": (.132, .006, 1.040), "knee": (.150, -.014, .580), "ankle": (.160, .026, .112),
    "toe": (.188, -.160, .048),
}
J = {k: Vector(v) for k, v in J.items()}
DS = .70                   # texel density of the body relative to the call values: he is big and the atlas is not

# --- torso: shirt and overall bib share one loft, the bib's edges are painted
TOR = [(1.800, .100, -.074, .112), (1.752, .172, -.108, .160), (1.680, .282, -.158, .200), (1.560, .332, -.226, .218),
       (1.420, .306, -.232, .190), (1.280, .280, -.238, .168), (1.170, .272, -.236, .168), (1.120, .270, -.222, .172)]
loft("torso", [body_ring(*r) for r in TOR],
     [{"chest": .7, "neck": .3}, {"chest": 1}, {"chest": 1}, {"chest": 1}, {"chest": .6, "spine": .4},
      {"spine": .85, "hips": .15}, {"hips": .7, "spine": .3}, {"hips": 1}], density=105 * DS)


def front_y(x, z):
    """Depth of the bib's front at (x, z), to seat pockets and buckles on it."""
    zs = [r[0] for r in TOR][::-1]
    w, f = np.interp(z, zs, [r[1] for r in TOR][::-1]), np.interp(z, zs, [r[2] for r in TOR][::-1])
    return f * (1 - min(abs(x) / w, 1) ** 2.5) ** .4


def box(part, c, hx, hy, hz, weights, density=105, share=None):
    c, hx, hy, hz = (Vector(v) for v in (c, hx, hy, hz))
    ring = lambda k: [c + hy + hx + hz * k, c + hy - hx + hz * k, c - hy - hx + hz * k, c - hy + hx + hz * k]
    loft(part, [ring(1), ring(-1)], [weights] * 2, density=density, caps=(True, True), share=share)


box("bibpocket", (0, front_y(.05, 1.395) + .002, 1.395), (.082, 0, 0), (0, .012, 0), (0, -.004, .058), {"chest": .6, "spine": .4}, density=95)
BK = [island("strapbuckle", 24, 6), island("strapbuckle", 6, 5), island("strapbuckle", 6, 5)]
for s in (1, -1):          # steel buckles where the straps meet the bib
    box("strapbuckle", (s * .125, front_y(.125, 1.535) - .003, 1.535), Matrix.Rotation(.35 * s, 3, "Z") @ Vector((.027, 0, 0)), (0, .009, 0),
        (0, .004, .030), {"chest": 1}, density=110, share=BK)

# --- belt, buckle and trousers' seat
loft("belt", [body_ring(z, .262 + o, -.214 - o, .164 + o) for z, o in ((1.138, 0), (1.132, .016), (1.080, .016), (1.074, 0))], [{"hips": 1}] * 4, density=105 * DS)
box("buckle", (0, -.236, 1.106), (.038, 0, 0), (0, .008, 0), (0, 0, .030), {"hips": 1}, density=105)
loft("pelvis", [body_ring(*r, segs=8) for r in
     [(1.150, .260, -.210, .162), (1.070, .270, -.206, .182), (.975, .270, -.188, .190), (.895, .130, -.095, .120)]],
     [{"hips": 1}] * 4, caps=(False, True), density=105 * DS)

# --- bull neck
tube("neck", [(0, .036, 1.660), (0, .022, 1.755), (0, .006, 1.845)], [(.124, .150), (.106, .120), (.092, .096)],
     [{"chest": .8, "neck": .2}, {"neck": 1}, {"head": 1}], segs=8, density=115 * DS)

# --- head, drawn at normal size and enlarged, with a heavy jaw
ANG = [180, -140, -100, -60, -28, 0, 28, 60, 100, 140]
HS, HW = 1.10, 1.13
hz_ = lambda z: 1.795 + (z - 1.525) * HS


def head_ring(z, w, front, back, nose=0, socket=0, mid=-.005):
    pts = []
    for d in ANG:
        a = math.radians(d)
        r = (mid - front) if abs(d) < 90 else (back - mid)
        y = mid - r * (abs(math.cos(a)) ** .75) * math.copysign(1, math.cos(a))
        if d == 0: y -= nose
        if abs(d) == 28: y += socket
        pts.append(Vector((HW * w * math.copysign(abs(math.sin(a)) ** .85, math.sin(a)), HS * y, hz_(z))))
    return pts


jaw = lambda f: [{"jaw": f, "head": 1 - f} if abs(d) <= 60 else {"head": 1} for d in ANG]
hd = [head_ring(1.492, .058, -.084, .050), head_ring(1.505, .073, -.116, .064, nose=.005),
      head_ring(1.534, .081, -.113, .078, nose=.003), head_ring(1.554, .082, -.098, .084, nose=-.006),
      head_ring(1.574, .082, -.110, .088, nose=.004), head_ring(1.590, .083, -.111, .091, nose=.026),
      head_ring(1.624, .082, -.107, .098, nose=.012, socket=.012), head_ring(1.646, .085, -.119, .102, nose=.003),
      head_ring(1.692, .082, -.106, .102), head_ring(1.728, .066, -.080, .084), head_ring(1.748, .036, -.042, .050)]
loft("head", hd, [jaw(1), jaw(1), jaw(1), jaw(.45)] + [{"head": 1}] * 7, density=176, caps=(True, True))
for s in (1, -1):
    c = Vector((s * .092, .008, hz_(1.612)))
    ids = add_ring([c + Vector(p) for p in [(0, -.013, .024), (s * .020, .014, .029), (s * .013, .010, -.026), (0, -.009, -.028), (0, .018, .0)]], {"head": 1})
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


# --- the fists. Both are modelled closed round a 34 mm bar, because he never lets go of the gun.
BAR_D, BAR_P = .098, .044         # centre of the bar from the wrist: along the hand, out of the palm


def hand_axes(s):
    """Rest frame of a hand as columns: wrist to knuckles, thumb side, out of the palm."""
    m = 1 if s == "L" else -1
    d = (J["knuckle"] - J["wrist"]).normalized(); d = Vector((d.x * m, d.y, d.z))
    f = Vector((0, -1, 0)); f = (f - d * f.dot(d)).normalized()
    return Matrix((d, f, d.cross(f) * m)).transposed()


FI = [island("finger", 10, 20), None, island("finger", 2, 2)]         # all eight fingers wear the same skin
for sfx, m in ((".L", 1), (".R", -1)):
    S = lambda p: Vector((p[0] * m, p[1], p[2]))
    P_ = {k: S(v) for k, v in J.items()}
    up, fo, ha, fi, cl = ("upper_arm" + sfx, "forearm" + sfx, "hand" + sfx, "fingers" + sfx, "shoulder" + sfx)
    th, sh, ft = "thigh" + sfx, "shin" + sfx, "foot" + sfx
    A = lambda a, b, t: P_[a].lerp(P_[b], t)

    # short sleeve stretched over the shoulder
    tube("sleeve" + sfx, [S((.180, .010, 1.606)), S((.262, .010, 1.606)), S((.338, .011, 1.558)), A("shoulder", "elbow", .36), A("shoulder", "elbow", .62), A("shoulder", "elbow", .64)],
         [(.120, .076), (.134, .098), (.140, .118), (.136, .126), (.134, .126), (.106, .100)],
         [{"chest": .6, cl: .4}, {cl: .6, up: .4}, {cl: .15, up: .85}, {up: 1}, {up: 1}, {up: 1}], segs=8, density=100 * DS)
    # slab of an arm: biceps, then a forearm like a club
    tube("arm" + sfx, [A("shoulder", "elbow", .26), A("shoulder", "elbow", .60), A("shoulder", "elbow", .87), P_["elbow"],
                       A("elbow", "wrist", .17), A("elbow", "wrist", .40), A("elbow", "wrist", .72), A("elbow", "wrist", .97)],
         [(.108, .102), (.114, .106), (.090, .088), (.086, .088), (.104, .098), (.104, .094), (.076, .069), (.056, .049)],
         [{up: 1}, {up: 1}, {up: .85, fo: .15}, {up: .5, fo: .5}, {up: .15, fo: .85}, {fo: 1}, {fo: 1}, {fo: .5, ha: .5}], segs=8, density=100 * DS)
    HM = hand_axes(sfx[1])
    H_ = lambda d, f, p: P_["wrist"] + HM @ Vector((d, f, p))
    ring = lambda d, f0, f1, p0, p1: [H_(d, f0, p) if k else H_(d, f1, p) for k, p in ((1, p0), (0, p0), (0, p1), (1, p1))]
    loft("hand" + sfx, [ring(-.012, -.042, .042, -.034, .034), ring(.040, -.056, .054, -.036, .020), ring(.100, -.060, .056, -.034, .020), ring(.120, -.056, .050, -.018, .024)],
         [{fo: .5, ha: .5}, {ha: 1}, {ha: 1}, {ha: 1}], density=100, caps=(False, True))
    for i in range(4):     # each finger: over the knuckle, down the far side of the bar, tucked back under
        o, L = (.043, .015, -.014, -.043)[i], (1, 1.04, 1, .92)[i]
        path = [(.104, -.018), (.136 * (.97 + .03 * L), .016), (.130, .062), (.084, .079), (.068, .062)]
        rr = [(.013, .015)] * 4 + [(.009, .012)]
        rings = []
        for j, (d_, p_) in enumerate(path):
            a, b = path[max(j - 1, 0)], path[min(j + 1, 4)]
            t = Vector((b[0] - a[0], b[1] - a[1])).normalized(); n = Vector((t.y, -t.x))
            q = [(1, 1), (1, -1), (-1, -1), (-1, 1)]
            rings.append([H_(d_ + n.x * rr[j][0] * u, o + rr[j][1] * w, p_ + n.y * rr[j][0] * u) for u, w in q])
        loft("finger" + sfx, rings, [{ha: 1}] + [{fi: 1}] * 4, density=88, caps=(False, True), share=FI)
    tp = [(.020, .052, .010), (.058, .072, .034), (.104, .060, .072), (.118, .030, .094)]           # thumb locked over the fingers
    tube("thumb" + sfx, [H_(*p) for p in tp], [(.019, .019), (.018, .018), (.016, .016), (.010, .011)], [{ha: 1}] * 4, segs=4,
         ref=HM.col[2], density=90, caps=(False, True))

    # baggy overalls, bunched over the boots
    tube("pants" + sfx, [S((.116, .008, 1.050)), S((.132, .006, .915)), S((.142, -.004, .765)), S((.150, -.014, .640)), S((.152, -.012, .570)),
                         S((.155, .004, .485)), S((.158, .022, .390)), S((.160, .026, .300)), S((.160, .024, .245)), S((.160, .026, .222))],
         [(.176, .134), (.176, .144), (.158, .144), (.136, .128), (.130, .124), (.128, .120), (.142, .130), (.136, .128), (.114, .108), (.088, .084)],
         [{"hips": .6, th: .4}, {"hips": .12, th: .88}, {th: 1}, {th: .9, sh: .1}, {th: .5, sh: .5}, {th: .1, sh: .9}, {sh: 1}, {sh: 1}, {sh: 1}, {sh: 1}],
         segs=8, power=.92, density=92 * DS)
    # boot shaft, foot and lugged sole
    tube("shaft" + sfx, [S((.158, .028, .300)), S((.160, .027, .195)), S((.160, .024, .096))], [(.080, .076), (.078, .074), (.084, .075)],
         [{sh: 1}, {sh: .7, ft: .3}, {ft: 1}], segs=8, density=100 * DS)
    yaw = Matrix.Rotation(math.radians(9 * m), 3, "Z")
    R = lambda x, y, z: P_["ankle"] * 1 + yaw @ Vector((x * 1.34 * m, y * 1.24, z * 1.18)) - Vector((0, 0, P_["ankle"].z))
    tube("shoe" + sfx, [R(0, .076, .074), R(0, .042, .084), R(0, -.020, .084), R(.003, -.080, .078), R(.005, -.140, .074), R(.006, -.188, .054)],
         [(.042, .050), (.064, .068), (.064, .070), (.056, .077), (.053, .077), (.024, .056)], [{ft: 1}] * 6, segs=7, ref=(0, 0, 1),
         density=115 * DS, caps=(True, True))
    out = [(0, .094), (.042, .074), (.048, -.01), (.066, -.095), (.060, -.168), (.016, -.208), (-.040, -.188), (-.058, -.11), (-.048, -.01), (-.042, .074)]
    loft("sole", [[R(x * .97, y * .98, .042) for x, y in out], [R(x, y, 0) for x, y in out]], [{ft: 1}] * 2, density=90 * DS, caps=(True, True))

# ------------------------------------------------------------------ the rotary gun
# Real M134 Minigun measurements: 801.6 mm long with 558.8 mm barrels. Only the grips are extra.
# Gun space matches the character's: muzzle to -Y, origin in the middle of the rear grip.
GUN_LEN, BARREL_LEN = .8016, .5588
AXZ = .030                        # bore axis above the middle of the rear grip
REAR = -.105                      # back plate, leaving room for his knuckles
MUZ = REAR - GUN_LEN
GRIP_TILT = math.radians(12)      # the rear grip leans forward like a pistol's
BAR_L = Vector((.190, -.330, .020))
FEED = Vector((-.128, -.235, AXZ - .030))        # where the ammunition belt enters
CR, BR = .040, .0115              # barrel circle and barrel radius: a bundle about 103 mm across

# rest placement: the right fist, as modelled, already holds the grip
hand_grip = Matrix(((0, 0, 1), (-math.cos(GRIP_TILT), -math.sin(GRIP_TILT), 0), (-math.sin(GRIP_TILT), math.cos(GRIP_TILT), 0)))   # d, f, palm in gun space
W_R = Vector((-J["wrist"].x, J["wrist"].y, J["wrist"].z))
G3 = hand_axes("R") @ hand_grip.transposed()
GUN0 = Matrix.Translation(W_R + hand_axes("R") @ Vector((BAR_D, 0, BAR_P))) @ G3.to_4x4()
g_ = lambda x, y, z: GUN0 @ Vector((x, y, z))
GW, BW = {"gun": 1}, {"barrels": 1}


def disc(part, ys_rs, weights, segs=12, x=0, z=AXZ, density=95, caps=(False, False), share=None, turn=0):
    """Turned part around an axis parallel to the bore: (y, radius) stations from the back forward."""
    rings = [[g_(x + r * math.sin(turn + 2 * math.pi * k / segs), y, z - r * math.cos(turn + 2 * math.pi * k / segs)) for k in range(segs)] for y, r in ys_rs]
    loft(part, rings, [weights] * len(rings), density=density, caps=caps, share=share)


def gbox(part, c, hx, hy, hz, weights=GW, density=95, rot_=None):
    q = rot_ or Matrix.Identity(3)
    box(part, g_(*c), G3 @ q @ Vector((hx, 0, 0)), G3 @ q @ Vector((0, hy, 0)), G3 @ q @ Vector((0, 0, hz)), weights, density=density)


def rod(part, pts, r, weights=GW, segs=6, density=90, caps=(True, True)):
    pts = [g_(*p) for p in pts]
    tube(part, pts, [(r, r)] * len(pts), [weights] * len(pts), segs=segs, ref=G3 @ Vector((.13, .21, .97)), density=density, caps=caps)


BREECH = MUZ + BARREL_LEN         # barrels start here
disc("receiver", [(REAR, .052), (REAR - .012, .070), (REAR - .130, .074), (REAR - .145, .082), (BREECH - .012, .082), (BREECH - .022, .060)], GW, caps=(True, True))
disc("motor", [(REAR - .004, .030), (REAR - .012, .041), (REAR - .150, .041), (REAR - .160, .026)], GW, segs=8, x=.052, z=AXZ + .098, caps=(True, True))
gbox("gunbox", (.040, REAR - .080, AXZ + .066), .030, .050, .022)                               # motor mount
gbox("feeder", (-.078, FEED.y, AXZ - .022), .048, .062, .050, rot_=Matrix.Rotation(math.radians(-8), 3, "Y"))
gbox("chute", (FEED.x + .002, FEED.y, FEED.z - .004), .014, .046, .030)
# rear grip: two arms off the back plate and a leaning handle, with the trigger housing below
top, bot = Vector((0, -.018, .076)), Vector((0, .018, -.078))
rod("frame", [(0, REAR + .004, .076), top], .012, segs=5); rod("frame", [(0, REAR + .004, -.030), (0, -.060, -.078), bot], .012, segs=5)
rod("grip", [top + Vector((0, 0, .008)), bot - Vector((0, 0, .008))], .017, segs=6)
# side handle for his left hand
rod("frame", [(.070, BAR_L.y, AXZ + .044), (.150, BAR_L.y, BAR_L.z + .082), (BAR_L.x, BAR_L.y, BAR_L.z + .080)], .011, segs=5)
rod("frame", [(.070, BAR_L.y, AXZ - .044), (.150, BAR_L.y, BAR_L.z - .080), (BAR_L.x, BAR_L.y, BAR_L.z - .080)], .011, segs=5)
rod("grip", [BAR_L + Vector((0, 0, .094)), BAR_L - Vector((0, 0, .094))], .017, segs=6)
# carrying bail over the receiver
rod("frame", [(-.030, REAR - .030, AXZ + .066), (-.030, REAR - .040, AXZ + .128), (-.030, REAR - .185, AXZ + .128), (-.030, REAR - .195, AXZ + .074)], .009, segs=5)

# the spinning half: six barrels, a centre shaft and three clamps
BI = [island("barrel", 9, 46), island("bore", 7, 7)]
CI = [island("clamp", 26, 9), island("clampface", 13, 13), island("clampface", 13, 13)]
for i in range(6):
    a = 2 * math.pi * i / 6
    disc("barrel", [(BREECH - .014, BR), (MUZ, BR)], BW, segs=6, x=CR * math.sin(a), z=AXZ - CR * math.cos(a), share=[BI[0], None, BI[1]], caps=(False, True), turn=a)
disc("shaft_", [(BREECH - .010, .013), (MUZ + .030, .013)], BW, segs=6, caps=(False, True), density=60)
for y, w, r in ((BREECH - .040, .028, .058), (BREECH - .285, .020, .056), (MUZ + .058, .036, .058)):
    disc("clamp", [(y, r), (y - w, r)], BW, segs=12, caps=(True, True), share=CI)

# muzzle flash, on its own bone: a star of flame around a white core
FLASH = g_(0, MUZ - .004, AXZ); FWD = G3 @ Vector((0, -1, 0))
FX = {"flash": (FLASH, FLASH + FWD * .20)}
FL = [island("flame", 6, 16) for _ in range(2)]
rng = np.random.default_rng(11)
for i in range(11):
    a = 2.4 * i; lean = (.25, .75, 1.35)[i % 3]; L = (.34, .24, .19)[i % 3] * rng.uniform(.85, 1.15)
    n = (FWD * math.cos(lean) + G3 @ Vector((math.cos(a), 0, math.sin(a))) * math.sin(lean)).normalized()
    b = FLASH + FWD * .010 + n * .012
    spike("flame", FL[i % 2], [b, b + n * L * .38, b + n * L], (.030, .024), {"flash": 1}, 6, 16)
tube("flamecore", [FLASH + FWD * v for v in (0, .035, .090, .150)], [(.034, .034), (.056, .056), (.044, .044), (.012, .012)],
     [{"flash": 1}] * 4, segs=7, ref=G3 @ Vector((0, 0, 1)), density=90, caps=(True, True))

# ------------------------------------------------------------------ ammunition: box on his right hip, 40 linked rounds to the feeder
BOX = Vector((-.292, .125, 1.045))
box("ammobox", BOX, (.056, 0, 0), (0, .100, 0), (0, 0, .088), {"hips": 1}, density=90)
box("ammolid", BOX + Vector((0, 0, .094)), (.060, 0, 0), (0, .104, 0), (0, 0, .012), {"hips": 1}, density=70)
OUTLET = BOX + Vector((-.030, -.100, .030))
BELT_N, PER, PITCH = 8, 5, .0170           # 7.62 mm rounds: 71 mm long, links a little over a case apart
LINK = PER * PITCH
CART = [island("round", 8, 15), None, island("round", 4, 4)]
for i in range(BELT_N * PER):
    s_ = (i + .5) / PER; b0 = min(int(s_), BELT_N - 1); u = s_ - b0
    wt = {f"belt{b0 + 1}": 1}                # soften the joints between links
    if u < .5 and b0 > 0: wt = {f"belt{b0 + 1}": .5 + u, f"belt{b0}": .5 - u}
    if u > .5 and b0 < BELT_N - 1: wt = {f"belt{b0 + 1}": 1.5 - u, f"belt{b0 + 2}": u - .5}
    c = OUTLET + Vector((0, 0, -LINK * s_)); X1 = Vector((1, 0, 0))
    sq = lambda x, r: [c + X1 * x + Vector((0, r * p, r * q)) for p, q in ((1, 1), (1, -1), (-1, -1), (-1, 1))]
    loft("round", [sq(.030, .0062), sq(-.018, .0062), sq(-.022, .0042), sq(-.041, .0008)], [wt] * 4, density=100, caps=(True, False), share=[CART[0], CART[2], None])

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
    "skin": hexc("2a1310 4d241b 78402e 9c5a41 bb7755 d89c74 efc59c"),
    "shirt": hexc("2c1906 573208 88530b b6760e da991b f2ba3a ffdf80"),
    "denim": hexc("10111b 1e2131 30344a 454a64 5f647f 83879c b4b2b8"),
    "bleach": hexc("2a2224 4b3d3b 6d5a53 8f786b af9582 cbb39c e6d4bd"),
    "leather": hexc("140906 2a150d 432417 5f3724 7f4e33 a37049 c89a69"),
    "boot": hexc("140906 2a150d 442416 603621 7e4c2e a06a42 c49060"),
    "rubber": hexc("0b0808 17110f 241b18 342823 463730 5a4940 716052"),
    "gun": hexc("0c0b0d 1c1a1d 302c2f 484245 675f5e 928781 cdc3b6"),
    "steel": hexc("25262b 41444b 62666e 858a91 a9adb1 cccfd0 eef0ee"),
    "brass": hexc("2e1804 63390a 9a6212 c88c1e e8b53a fbd870 fff3b4"),
    "copper": hexc("260e06 4e1f0c 7c3716 a85428 cc7842 e8a26c f8cfa4"),
    "olive": hexc("0f1009 1f2113 32341e 48492c 61603c 807d54 aaa57c"),
    "hair": hexc("0e0705 1b0f0b 2c1a13 3e271d 543729 6f4c3a 8f6852"),
    "blood": hexc("1a0405 2e0707 480b0a 64100d 801812 9a2418 ac3422"),
    "teeth": hexc("2b2320 4d4038 6f5f52 91806e b09e88 c9b9a0 ded1b8"),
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

# ---- skin: veined, sweaty slabs
SK = is_("arm", "hand", "finger", "thumb", "neck")
sh[SK] = (.52 + .17 * nz - .08 * ny + .22 * (noise(pos, (17,) * 3, 1) - .5) + .05 * (noise(pos, (75,) * 3, 2) - .5))[SK]
ARM = is_("arm")
def along(a, b):
    a, b = np.array(J[a][:]), np.array(J[b][:])
    q = np.stack([ax, Y, Z], -1) - a; d = b - a
    return (q @ d) / (d @ d)
tf = along("elbow", "wrist"); lower = ARM & (tf > 0)
sh[lower & (np.abs(tf - .30) < .16) & (np.abs(Y + .002) < .04)] += .10
sh[(lower | is_("hand")) & (np.abs(noise(pos, (19, 19, 8), 61) - .5) < .028)] -= .16
sh[ARM & ~lower & (np.abs(noise(pos, (12, 12, 7), 63) - .5) < .022)] -= .14
sh[is_("neck")] -= .14
sh[is_("neck") & (np.abs(ax - .040 - .3 * (Z - 1.70)) < .008) & front] += .14
sh[is_("hand") & (np.abs(np.sin((Y + .048) * 95)) < .22) & (along("wrist", "knuckle") > .55)] -= .10
sh[is_("finger") & ((np.abs(lv - lh * .28) < .7) | (np.abs(lv - lh * .62) < .7))] -= .16           # knuckle creases
sh[is_("finger") & (lv < 2)] += .10
put(is_("hand", "arm") & (noise(pos, (24, 24, 16), 64) > .93), "blood", None, -.10)

# ---- mustard shirt under denim overalls
SH = is_("torso", "sleeve")
folds = noise(pos, (13, 13, 5), 11) - .5
put(SH, "shirt", .56 + .16 * nz - .08 * ny + .44 * folds + .10 * (noise(pos, (70,) * 3, 12) - .5))
sh[SH & (np.abs(noise(pos, (11, 11, 7), 13) - .5) < .035)] -= .15
SLV = base == "sleeve"
sh[SLV & (Z < 1.52) & (to_end < 5)] += .10
sh[SLV & (np.abs(to_end - 5) < .7)] -= .24
sh[SH & (noise(pos, (15, 15, 11), 31) > .84)] -= .26                               # oil and grime
put(SH & (noise(pos, (13, 13, 10), 33) > .92), "blood", None, -.08)


def denim(mask, seed=0):
    """Worn work denim: bleached patches, oil and old blood, as on the sprite."""
    put(mask, "denim", .50 + .16 * nz - .08 * ny + .42 * (noise(pos, (13, 13, 8), 41 + seed) - .5) + .12 * (noise(pos, (70,) * 3, 42) - .5))
    wear = noise(pos, (14, 14, 11), 47) + .22 * (noise(pos, (45,) * 3, 48) - .5)
    put(mask & (wear > .74), "bleach", .46 + .14 * nz - .08 * ny + .30 * (noise(pos, (30,) * 3, 49) - .5))
    put(mask & (noise(pos, (12, 12, 10), 45) > .90), "blood", None, -.12)


TO = base == "torso"
fr_t = ny < .08
bibF = np.where(Z < 1.52, .140 + .55 * np.clip(1.52 - Z, 0, 1) ** 1.35, 0)
bibB = np.where(Z < 1.46, .075 + 1.10 * np.clip(1.46 - Z, 0, 1) ** 1.35, 0)
bw_ = np.where(fr_t, bibF, bibB)
strapc = np.where(fr_t, .125 + .02 * np.clip(Z - 1.50, 0, 1), .045 + .40 * np.clip(Z - 1.44, 0, 1) ** 1.0)
strapc = np.minimum(strapc, .150)
strap = TO & (np.abs(ax - strapc) < .0265) & (Z > np.where(fr_t, 1.50, 1.42)) & (Z < 1.755)
bib = TO & (ax < bw_)
denim(bib | strap)
sh[strap] += .02
sh[strap & (np.abs(np.abs(ax - strapc) - .021) < .005)] -= .16
sh[TO & ~strap & (np.abs(np.abs(ax - strapc) - .031) < .006) & (Z > 1.50)] -= .18            # shadow beside the straps
sh[bib & (bw_ - ax < .012) & (bw_ < .24)] -= .20
sh[bib & fr_t & (np.abs(Z - 1.508) < .009)] += .12
sh[bib & fr_t & (np.abs(Z - 1.490) < .005)] -= .18
put(TO & ~strap & front & (ax < .065) & (Z > 1.690 - .1 * ax), "skin", .44)
PK = is_("bibpocket")
denim(PK); sh[PK] += .05
sh[PK & front & (np.abs(Z - 1.424) < .005)] -= .28
sh[PK & front & ((ax > .074) | (Z < 1.344))] -= .18
put(PK & front & (np.abs(Z - 1.438) < .006) & (np.abs(ax - .062) < .007), "steel", .80)
put(is_("strapbuckle"), "steel", .66 + .2 * nz)
put(is_("strapbuckle") & front & (np.abs(Z - 1.538) < .012) & (np.abs(ax - .125) < .013), "denim", .20)

# ---- belt
put(is_("belt"), "leather", .54 + .2 * (noise(pos, (24,) * 3, 34) - .5) - .22 * (np.abs(np.abs(Z - 1.106) - .020) < .004))
loops = is_("belt") & (np.abs(np.abs(np.arctan2(X, -Y)) - .62) < .07) | is_("belt") & (np.abs(np.abs(np.arctan2(X, -Y)) - 2.4) < .07)
put(loops, "denim", .55)
put(is_("buckle"), "steel", .70)
put(is_("buckle") & front & (ax < .024) & (np.abs(Z - 1.106) < .016), "leather", .30)
put(is_("buckle") & front & (ax < .004) & (np.abs(Z - 1.106) < .016), "steel", .80)

# ---- trousers
LG = base == "pants"; PV = base == "pelvis"
DN = LG | PV
denim(DN)
sh[LG & front] += (.10 * np.exp(-((Z - .80) / .09) ** 2) + .14 * np.exp(-((Z - .58) / .04) ** 2) - .12 * np.exp(-((Z - .51) / .015) ** 2))[LG & front]
sh[LG & (np.abs(noise(pos, (10, 10, 20), 43) - .5) < .040) & (Z < .52)] -= .18
sh[LG & (np.abs(np.abs(nx) - .98) < .02) & (np.abs(Y - .004) < .008)] -= .16
sh[LG & (Z < .258)] -= .14
sh[PV & front & (ax < .009)] -= .20
sh[PV & front & (np.abs(Z - (1.01 + .7 * (ax - .13))) < .007) & (ax > .105)] -= .20
sh[PV & (ny > .2) & (ax < .010)] -= .20
sh[PV & (ny > .2) & (np.abs(np.maximum(np.abs(ax - .112) / .062, np.abs(Z - 1.005) / .050) - .95) < .10)] -= .16
for sx, xc, zc, rx_, rz_ in ((1, .150, .605, .050, .040), (-1, .130, .800, .030, .020)):           # torn left knee, slashed right thigh
    e_ = ((X * sx - xc) / rx_) ** 2 + ((Z - zc) / rz_) ** 2 + .9 * (noise(pos, (48,) * 3, 50) - .5)
    put(LG & front & (X * sx > 0) & (e_ < 1.75), "bleach", .82)
    put(LG & front & (X * sx > 0) & (e_ < 1.0), "blood", .52 + .5 * (noise(pos, (40,) * 3, 51) - .5))
    put(LG & front & (X * sx > 0) & (e_ < .30), "skin", .40)

# ---- boots
BT = is_("shaft", "shoe")
yo = (Y - J["ankle"].y) / 1.2
put(BT, "boot", .52 + .20 * nz - .06 * ny + .24 * (noise(pos, (26,) * 3, 81) - .5))
top_ = (base == "shoe") & (nz > .35)
tongue = (top_ & (yo < .0) & (yo > -.105) & (np.abs(ax - .167 + .16 * yo) < .030)) | ((base == "shaft") & (ny < -.55))
sh[tongue] -= .16
lace = np.where(base == "shoe", np.floor((yo + .3) / .016) % 2 < 1, np.floor(Z / .024) % 2 < 1)
put(tongue & lace, "bleach", .62)
sh[(base == "shoe") & (np.abs(yo + .118) < .008)] -= .26
sh[(base == "shoe") & top_ & (yo < -.128)] += .16
sh[(base == "shoe") & (yo > .040) & (np.abs(Z - .100) < .008)] -= .20
SL = is_("sole")
put(SL, "rubber", .56)
sh[SL & (Z > .036)] += .22
sh[SL & (Z < .024) & (np.floor((yo + ax) / .020) % 2 < 1)] = .10
tread = SL & (nz < -.8)
put(tread, "rubber", np.where((np.floor(yo / .024) + np.floor(ax / .034)) % 2 < 1, .16, .52))

# ---- the gun, shaded in its own space so the light sits on top when he holds it level
GI = np.array(GUN0.inverted()); gp = pos @ GI[:3, :3].T + GI[:3, 3]; gn = nor @ np.array(G3)
gX, gY, gZ = gp[..., 0], gp[..., 1], gp[..., 2]
wearg = .20 * (noise(gp, (30,) * 3, 21) - .5) + .14 * (noise(gp, (80,) * 3, 22) - .5)
GM = is_("receiver", "motor", "gunbox", "feeder", "chute", "frame", "barrel", "bore", "clamp", "clampface", "shaft_")
put(GM, "gun", .42 + .24 * gn[..., 2] + wearg)
RC = base == "receiver"
for y_ in (REAR - .012, REAR - .130, REAR - .145, BREECH - .012):
    sh[RC & (np.abs(gY - y_) < .005)] += .22                                        # worn edges
sh[RC & (np.abs(gY - REAR + .075) < .004)] -= .24
ga = np.arctan2(gX, gZ - AXZ)
put(RC & (np.abs(gY - (REAR - .152)) < .006) & (np.abs(np.sin(ga * 5)) < .30), "steel", .62)      # bolts
MO = base == "motor"
put(MO & (np.abs(gY - (REAR - .080)) < .030), "copper", .42 + .22 * gn[..., 2] + wearg)
sh[MO & (np.abs(np.abs(gY - (REAR - .080)) - .034) < .005)] -= .22
FE = is_("feeder", "gunbox", "chute")
rim_ = FE & ((lu < 1) | (lv < 1) | (to_end < 1))
sh[rim_] += .16
put(is_("feeder") & (np.abs(np.abs(gY - FEED.y) - .045) < .006) & (np.abs(np.abs(gZ - AXZ + .022) - .034) < .006), "steel", .70)
put(is_("grip"), "rubber", .50 + .20 * gn[..., 2] + .20 * (np.floor(gZ / .012) % 2))
BA = base == "barrel"
sh[BA] = (.46 + .26 * np.cos((lu / 9 - .5) * 2 * math.pi) + .08 * (noise(gp, (60,) * 3, 23) - .5))[BA]
sh[BA & (to_end < 5)] -= .20                                                       # scorched at the muzzle
sh[base == "clamp"] += .12
sh[(base == "clamp") & ((lv < 1.2) | (to_end < 1.2))] += .16
sh[base == "clampface"] = (.34 + .5 * wearg)[base == "clampface"]
bo = base == "bore"; br_ = np.hypot(lu - 3.5, lv - 3.5)
put(bo, "steel", .60); put(bo & (br_ < 2.2), "gun", .02)

# ---- ammunition
AB = is_("ammobox", "ammolid")
put(AB, "olive", .50 + .16 * nz - .08 * ny + .30 * (noise(pos, (24,) * 3, 24) - .5))
sh[AB & (noise(pos, (36,) * 3, 25) > .80)] -= .24
sh[is_("ammobox") & ((lv < 1) | (to_end < 1))] -= .18
put(is_("ammobox") & (nx < -.6) & (np.abs(Z - 1.050) < .010) & (np.abs(Y - .120) < .060) & (np.floor(Y / .013) % 3 > 0), "brass", .60)       # stencil
RD = base == "round"
put(RD, "brass", .42 + .38 * np.abs(np.sin(lu / 8 * 2 * math.pi)) - .22 * ((lv > 4) & (lv < 6)))
put(RD & (lv > 10.5), "copper", .66)

# ---- head, painted in its own space
HD = base == "head"
Zh, xh, Xh, Yh = (Z - 1.795) / HS + 1.525, ax / HW, X / HW, Y / HS
fr = HD & (Yh < -.02)
sh[HD] = (.58 + .12 * nz - .10 * ny + .12 * (noise(pos, (20,) * 3, 71) - .5))[HD]
sh[fr & (np.abs(xh - .052) < .015) & (np.abs(Zh - 1.576 - .4 * (xh - .05)) < .012)] -= .18
sh[fr & (np.abs(xh - .048) < .018) & (np.abs(Zh - 1.602) < .006)] += .14
sh[fr & (xh < .008) & (Zh > 1.590) & (Zh < 1.638)] += .14
sh[fr & (xh > .010) & (xh < .020) & (Zh > 1.584) & (Zh < 1.616)] -= .20
sh[fr & (np.abs(xh - .009) < .005) & (np.abs(Zh - 1.584) < .003)] = .08
sh[fr & (np.abs(xh - .038 - .6 * (1.590 - Zh)) < .0034) & (Zh < 1.592) & (Zh > 1.545)] -= .24
for zc, k in ((1.668, .22), (1.682, .16)):
    sh[fr & (np.abs(Zh - zc - .10 * xh - .003 * np.sin(Xh * 150)) < .0028) & (xh < .050)] -= k
sh[fr & (np.abs(xh - .007) < .0032) & (np.abs(Zh - 1.650) < .010)] -= .24
sh[fr & (Zh > 1.556) & (Zh < 1.588) & (xh < .055)] += .10
# buzz cut and a short beard
line = np.where(Yh < -.035, 1.694 - .10 * np.clip(xh - .045, 0, 1), np.where(Yh < .020, 1.640, 1.555))
HR = HD & (Zh > line)
put(HR, "hair", .40 + .34 * (noise(pos, (100,) * 3, 77) - .5) + .20 * nz)
stub = HD & (Yh < .024) & ((Zh < 1.538 + .8 * np.clip(xh - .040, 0, .05)) | ((np.abs(Zh - 1.5780) < .0045) & (xh < .040) & fr)
                       | ((Yh > -.012) & (Yh < .012) & (Zh < 1.645) & (Zh > 1.53)))
sh[stub] -= .14
put(stub & (noise(pos, (110,) * 3, 74) > .50), "hair", .36)                       # stubble and sideburns
put(fr & (((xh - .033) / .026) ** 2 + ((Zh - 1.624) / .017) ** 2 < 1), "skin", .12)
put(fr & (np.abs(Zh - (1.6385 + .46 * (xh - .014))) < .0056) & (xh > .008) & (xh < .057), "hair", .12)
mouth = fr & ((Xh / .036) ** 2 + ((Zh - 1.551) / .0180) ** 2 < 1)
lips = fr & ((Xh / .041) ** 2 + ((Zh - 1.551) / .0220) ** 2 < 1)
put(lips, "skin", .32); put(mouth, "blood", .06)
rowU = mouth & (Zh > 1.5570); rowL = mouth & (Zh < 1.5415)
put((rowU | rowL) & ~(np.sin(Xh * 820) > .70), "teeth", .95)
put(mouth & (np.abs(Zh - 1.5455) < .0032) & (xh < .015), "blood", .55)
sh[base == "ear"] -= .08

# eyes
er = ((xh - .033) / .0150) ** 2 + ((Zh - 1.6225 - .24 * (xh - .033)) / .0068) ** 2
eye, core = fr & (er < 1), fr & (er < .34)
halo = fr & (er >= 1) & (er < 3.0)

# shade -> indexed ramp with ordered dither, like a hand-indexed skin
bayer = np.array([[0, 2], [3, 1]]) / 4 - .375
d2 = bayer[gy.astype(int) % 2, gx.astype(int) % 2]
idx = np.clip(np.floor(np.clip(sh, 0, .999) * 7 + d2 * .55), 0, 6).astype(int)
rgb = np.stack([RAMP[m] for m in MATS])[mat, idx]
rgb[eye] = (1.0, .62, .10); rgb[core] = (1.0, .93, .55)
glow[halo] = (.20, .045, .0); glow[eye] = (1.0, .50, .05); glow[core] = (1.0, .86, .38)
# muzzle flash: white-hot at the root, yellow, then orange tips
FM, FC = base == "flame", base == "flamecore"
for m, a, b in ((FM & (lv < 6), (1, .96, .75), (1.0, .82, .36)), (FM & (lv >= 6) & (lv < 11), (1, .76, .16), (1.0, .40, .03)),
                (FM & (lv >= 11), (1, .42, .06), (.80, .13, .01)), (FC, (1, 1, .9), (1.0, .92, .60))):
    rgb[m], glow[m] = a, b
rgb[own < 0] = (.17, .08, .07)


def image(name, a):
    im = bpy.data.images.new(name, TEX, TEX, alpha=True)
    im.pixels.foreach_set(a.astype(np.float32).ravel())
    im.filepath_raw = os.path.join(HERE, name.lower() + ".png"); im.file_format = "PNG"
    im.save(); im.pack()
    return im

img = image("Bruiser_Color", np.dstack([rgb, alpha]))
img_e = image("Bruiser_Glow", np.dstack([glow, np.ones((TEX, TEX))]))

# ------------------------------------------------------------------ Blender objects
scn = bpy.data.scenes.new(SCENE)
if bpy.context.window: bpy.context.window.scene = scn
cchar = bpy.data.collections.new("Bruiser_Character"); scn.collection.children.link(cchar)
cprev = bpy.data.collections.new("Bruiser_Preview"); scn.collection.children.link(cprev)

me = bpy.data.meshes.new("Bruiser_Mesh")
me.from_pydata([v[:] for v in V], [], [f[0] for f in F])
uvl = me.uv_layers.new(name="UVMap")
li = 0
for ids, uvs, isl in F:
    for u, v in uvs:
        uvl.data[li].uv = ((u + ISL[isl]["x"]) / TEX, (v + ISL[isl]["y"]) / TEX); li += 1
me.update()
body = bpy.data.objects.new("Bruiser", me); cchar.objects.link(body)

mt = bpy.data.materials.new("Bruiser_Mat")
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
ad = bpy.data.armatures.new("Bruiser_Skeleton")
rig = bpy.data.objects.new("Bruiser_Rig", ad); cchar.objects.link(rig)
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
bone("jaw", (0, -.010, hz_(1.560)), (0, -.115, hz_(1.512)), "head")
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
bone("gun", g_(0, 0, 0), g_(0, -.25, 0), "hand.R")               # rides in the right fist; the left is placed on it
bone("barrels", g_(0, BREECH, AXZ), g_(0, BREECH - .30, AXZ), "gun")
for n, (a, b) in FX.items(): bone(n, a, b, "gun")                 # muzzle flash, so the game can hide or detach it
for i in range(BELT_N):
    bone(f"belt{i + 1}", OUTLET + Vector((0, 0, -LINK * i)), OUTLET + Vector((0, 0, -LINK * (i + 1))), f"belt{i}" if i else "hips", i > 0)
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


def hold(pos_, pitch=0, yaw=0, roll=0, out_l=55, shrug=(0, 0), poles=((.75, .35, -.55), (-.55, .75, -.35))):
    """Put the gun somewhere (pos_: middle of the rear grip, pitch: muzzle up) and close both fists on it."""
    rot("shoulder.L", y=-shrug[0]); rot("shoulder.R", y=shrug[1])
    G = Matrix.Rotation(rad(yaw), 3, "Z") @ Matrix.Rotation(rad(-pitch), 3, "X") @ Matrix.Rotation(rad(roll), 3, "Y")
    H = G @ hand_grip
    reach("R", Vector(pos_) - H @ Vector((BAR_D, 0, BAR_P)), H, poles[1])
    d = Vector((-math.sin(rad(out_l)), -math.cos(rad(out_l)), 0)); f = Vector((0, 0, 1))
    H = G @ Matrix((d, f, d.cross(f))).transposed()
    vl.update()
    g = PB["gun"].matrix @ rest["gun"].inverted() @ GUN0          # where the gun really ended up
    reach("L", g @ BAR_L - H @ Vector((BAR_D, 0, BAR_P)), H, poles[0])
    return g


def belt(g, swing=0):
    """Hang the ammunition belt between the box and the feeder: a catenary of fixed length."""
    P0 = PB["hips"].matrix @ rest["hips"].inverted() @ OUTLET; P1 = g @ FEED
    v = P1 - P0; e = Vector((v.x, v.y, 0)); w = max(e.length, .02); e.normalize(); L = BELT_N * LINK
    STATS["belt"] = max(STATS.get("belt", 0), v.length / L)
    k = math.sqrt(max(L * L - v.z ** 2, 1e-6)) / w; lo, hi = 1e-4, 30.0       # solve sinh(q)/q = k
    for _ in range(60):
        q = (lo + hi) / 2
        lo, hi = (q, hi) if math.sinh(q) / q < k else (lo, q)
    c = w / (2 * q); x0 = w / 2 - c * math.asinh(v.z / (2 * c * math.sinh(q)))
    s0 = c * math.sinh(-x0 / c)
    pts = []
    for i in range(BELT_N + 1):
        X_ = x0 + c * math.asinh((s0 + L * i / BELT_N) / c)
        pts.append(P0 + e * X_ + Vector((0, 0, c * (math.cosh((X_ - x0) / c) - math.cosh(x0 / c)))))
    if swing:
        R = Matrix.Rotation(rad(swing), 3, v.normalized()); pts = [P0 + R @ (p - P0) for p in pts]
    for p in pts: p.z = max(p.z, .03)        # lying on the floor, once he is down
    for _ in range(12):                      # rigid links: tidy the chords so the last one still meets the feeder
        pts[-1] = P1.copy()
        for i in range(BELT_N - 1, -1, -1): pts[i] = pts[i + 1] + (pts[i] - pts[i + 1]).normalized() * LINK
        pts[0] = P0.copy()
        for i in range(BELT_N): pts[i + 1] = pts[i] + (pts[i + 1] - pts[i]).normalized() * LINK
    STATS["gap"] = max(STATS.get("gap", 0), (pts[-1] - P1).length)
    n = e.cross(Vector((0, 0, 1))); n = -n if n.x < 0 else n
    if swing: n = R @ n
    for i in range(BELT_N):
        place(f"belt{i + 1}", pts[i], frame(pts[i + 1] - pts[i], n) @ frame(Vector((0, 0, -1)), Vector((1, 0, 0))).transposed())


def spin(deg):
    PB["barrels"].rotation_quaternion = Quaternion((0, 1, 0), rad(deg))


def flash(size, roll=0):
    """Scale the muzzle flash; 0 hides it."""
    PB["flash"].rotation_quaternion = Quaternion((0, 1, 0), rad(roll)); PB["flash"].scale = (max(size, .001),) * 3


def leg(s, ankle, pitch=0, yaw=0):
    """Two-bone IK solved once and stored as plain FK keys, so nothing needs baking for export."""
    x = "." + s
    vl.update()
    H = PB["thigh" + x].head.copy(); T = Vector(ankle)
    sp, cp = math.sin(rad(pitch)), math.cos(rad(pitch))
    T.z = max(T.z, .250 * sp + .112 * cp, -.114 * sp + .112 * cp)     # toe and heel stay above the floor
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
    """Repeatable 0..1 noise for the muzzle flash."""
    return math.modf(abs(math.sin(i * 12.9898 + seed * 78.233) * 43758.5453))[0]


FOOT_L, FOOT_R = (AN.x + .080, AN.y - .20, AN.z), (-AN.x - .100, AN.y + .16, AN.z)
SHOTS_PER_S = 14                    # SHOT_INTERVAL in zombie.ts; six barrels, so each shot turns the bundle 60 degrees
DEG = 60 * SHOTS_PER_S / FPS        # degrees a frame at full speed

# Two poses he keeps returning to, as flat tuples so clips can blend them:
#        hips x, y, z,  rx, ry, rz | spine x,z | chest x,z | head x,z | jaw | gun x, y, z, pitch, yaw
CARRY = (0, .030, -.060, 5, 0, -5, 6, -5, 10, -9, -13, 17, 6, -.290, .005, 1.062, -21, 3)
AIM = (0, .050, -.110, 3, 0, -8, 6, -7, 13, -13, -17, 27, 24, -.290, -.020, 1.055, 0, 0)


def pose(P, dg=(0, 0, 0), dp=0, dy=0, br=0, jawd=0, headd=(0, 0, 0), swing=0, shrug=(4, 4), out_l=55):
    """Apply one of the flat poses plus small offsets: dg moves the gun, dp/dy tip it, br breathes."""
    hips(P[0], P[1], P[2], *P[3:6])
    upper((P[6] + br, 0, P[7]), (P[8] + 1.6 * br, 0, P[9]), (3, 0, P[11] * .3), (P[10] - 2 * br + headd[0], headd[1], P[11] * .7 + headd[2]), P[12] + jawd)
    g = hold((P[13] + dg[0], P[14] + dg[1], P[15] + dg[2]), P[16] + dp, P[17] + dy, 0, out_l, shrug)
    belt(g, swing)


def stand(l=0, r=0):
    leg("L", FOOT_L, l, 12); leg("R", FOOT_R, r, -26)


def idle(t):
    """Heavy breathing, the muzzle hanging low."""
    br = sin(t, 0, 2); sw = sin(t)
    P = list(CARRY); P[0] += .016 * sw; P[2] += .006 * br; P[4] += 1.2 * sw
    pose(P, dg=(.010 * sw, 0, .008 * br), dp=1.5 * sin(t, .1), br=br, jawd=4 * br, headd=(0, 2 * sin(t, .3), 7 * sin(t, .5)), swing=3 * sin(t, .2), shrug=(4 + 2 * br, 4 + 2 * br))
    stand(); spin(0); flash(0)


STANCE, STRIDE = .62, .70          # share of the cycle on the floor, metres the foot travels there
WALK_FRAMES = 40


def step(p):
    """Ankle offset (y, z, pitch). The planted part is linear, so the feet grip the floor."""
    p %= 1
    if p < STANCE:
        k = p / STANCE; heel = smooth((k - .72) / .28)
        return mix(-STRIDE / 2, STRIDE / 2, k), 0, 26 * heel - 14 * (1 - smooth(k / .14))
    k = (p - STANCE) / (1 - STANCE)
    return mix(STRIDE / 2, -STRIDE / 2, smooth(k)), .110 * math.sin(math.pi * k) ** .9, mix(26, -14, smooth(k * 1.25))


def walk(t):
    """Ponderous stomp. The gun's mass lags behind each footfall."""
    yl, zl, pl = step(t); yr, zr, pr = step(t + .5)
    c, sw = cos(t), sin(t, .06); bob = sin(t, -.05, 2)
    P = list(CARRY)
    P[0] += .042 * sw; P[1] = 0; P[2] = -.080 + .020 * bob; P[3] = 7; P[4] = -3.5 * sw; P[5] += -6 * c
    P[7] += 3 * c; P[9] += 6 * c; P[11] -= 4 * c; P[16] = -13
    pose(P, dg=(.020 * sw, -.030 + .014 * c, .012 + .016 * sin(t, -.14, 2)), dp=2.2 * sin(t, -.18, 2), dy=2.5 * c, jawd=4 * sin(t, .3, 2),
         headd=(2 * sin(t, .2, 2), 2.5 * sw, 0), swing=7 * sin(t, .15), shrug=(5, 5))
    leg("L", (AN.x + .035, AN.y + yl, AN.z + zl), pl, 10); leg("R", (-AN.x - .035, AN.y + yr, AN.z + zr), pr, -12)
    spin(0); flash(0)


def spin_up(t):
    """Swings the gun level while the barrels wind up. Ends on the first frame of Fire."""
    k = keys(t, [(0, 0), (.62, 1), (1, 1)]); dip = math.sin(math.pi * min(t / .62, 1))
    P = [mix(a, b, k) for a, b in zip(CARRY, AIM)]
    pose(P, dg=(0, .015 * dip, .015 * dip), dp=3 * math.sin(math.pi * k) * k, shrug=(4 + 3 * k, 4 + 3 * k))
    stand(); spin(240 * t * t); flash(0)                 # 240 degrees ends at full speed with the barrels lined up


FIRE_FRAMES = 30


def fire(t):
    """Sustained burst: 14 rounds a second. Recoil shakes the gun, his shoulders and his jowls."""
    i = round(t * FIRE_FRAMES) % FIRE_FRAMES
    shot = i * SHOTS_PER_S / FPS; on = shot - math.floor(shot + 1e-6) < SHOTS_PER_S / FPS - 1e-6      # first frame of every round
    j = 1 if on else -.6
    P = list(AIM); sw = sin(t); q = j * (i > 0)                       # the loop point is the settled pose, so SpinUp and Lower meet it
    pose(P, dg=(.003 * (flick(i, 1) - .5) * (i > 0), .007 * q, .0035 * q + .004 * sw), dp=.45 * q + .6 * sin(t, 0, 2), dy=1.2 * sw, br=.5 * q, jawd=3 * q,
         headd=(.8 * q, 1.2 * sin(t, 0, 3), 0), swing=5 * sin(t, 0, 3), shrug=(7 + q, 7 + 1.5 * q))
    stand(); spin(DEG * round(t * FIRE_FRAMES))
    flash((.85 + .40 * flick(i, 2)) if on else 0, 360 * flick(i, 3))


def lower(t):
    """The burst ends: barrels coast down while the muzzle sinks."""
    k = smooth(t)
    P = [mix(a, b, k) for a, b in zip(AIM, CARRY)]
    pose(P, dg=(0, 0, -.012 * math.sin(math.pi * k)), dp=-3 * math.sin(math.pi * k), shrug=(mix(7, 4, k),) * 2)
    stand(); spin(180 * (1 - (1 - t) ** 2)); flash(0)


KICK_FRAMES, KICK_HIT = 15, 6       # contact at .2 s, boot down at .5 s


def kick(t):
    """Front kick with the left boot, gun hauled up out of the way."""
    f_ = t * KICK_FRAMES
    a = lambda *v: keys(f_, list(zip((0, 3, 6, 7.5, 11, 15), v)))
    H = a((0, .030, -.060), (-.070, .020, -.040), (-.075, -.055, -.030), (-.075, -.060, -.030), (-.060, 0, -.050), (0, .030, -.060))
    P = list(CARRY); P[:3] = H
    P[3] = a(5, -2, -15, -16, 0, 5); P[5] = a(-5, -2, -14, -14, -6, -5)
    P[6] = a(6, 14, 12, 12, 10, 6); P[8] = a(10, 16, 17, 17, 14, 10); P[10] = a(-13, -22, -12, -11, -18, -13); P[12] = a(6, 14, 30, 30, 14, 6)
    P[13:18] = a(CARRY[13:], (-.285, .025, 1.180, 0, 0), (-.285, .045, 1.250, 9, -3), (-.285, .045, 1.255, 9, -3), (-.285, .020, 1.140, -9, 0), CARRY[13:])
    pose(P, swing=a(0, -4, 8, 8, -4, 0), shrug=(6, 6))
    F = (FOOT_L, (.150, -.300, .620), (.075, -1.020, 1.020), (.075, -1.020, 1.015), (.150, -.420, .560), FOOT_L)
    leg("L", a(*F), a(0, -12, -72, -72, -20, 0), a(12, 6, 0, 0, 6, 12)); leg("R", FOOT_R, 0, -26)
    spin(0); flash(0)


RUN_STANCE, RUN_STRIDE, RUN_FRAMES = .56, .98, 24


def run(t):
    """As fast as he gets: long, falling strides with the gun held low across him."""
    def foot(p):
        p %= 1
        if p < RUN_STANCE:
            k = p / RUN_STANCE; heel = smooth((k - .62) / .38)
            return mix(-RUN_STRIDE / 2, RUN_STRIDE / 2, k), .05 * heel, 38 * heel - 16 * (1 - smooth(k / .14))
        k = (p - RUN_STANCE) / (1 - RUN_STANCE)
        return mix(RUN_STRIDE / 2, -RUN_STRIDE / 2, smooth(k)), .05 * (1 - k) ** 2 + .16 * math.sin(math.pi * k) ** .9, mix(38, -16, smooth(k * 1.2))
    yl, zl, pl = foot(t); yr, zr, pr = foot(t + .5)
    c, sw = cos(t), sin(t, .06); bob = sin(t, -.05, 2)
    P = list(CARRY)
    P[0] += .050 * sw; P[1] = -.02; P[2] = -.125 + .034 * bob; P[3] = 13; P[4] = -4.5 * sw; P[5] += -9 * c
    P[6] += 5; P[8] += 5; P[10] -= 14; P[12] += 10
    P[7] += 4 * c; P[9] += 9 * c; P[11] -= 6 * c; P[16] = -10
    pose(P, dg=(.028 * sw, -.055 + .024 * c, -.035 + .028 * sin(t, -.14, 2)), dp=4 * sin(t, -.18, 2), dy=4 * c, jawd=6 * sin(t, .3, 2),
         headd=(3 * sin(t, .2, 2), 3 * sw, 0), swing=10 * sin(t, .15), shrug=(7, 7))
    leg("L", (AN.x + .030, AN.y + yl, AN.z + zl), pl, 8); leg("R", (-AN.x - .030, AN.y + yr, AN.z + zr), pr, -10)
    spin(0); flash(0)


# The hands, belt and feet have to stay on their marks, so the whole body is keyed on the same
# frames. The barrels and the flash get a key every frame.
CLIPS = (("Idle", idle, 72, 4), ("SpinUp", spin_up, 18, 2), ("Fire", fire, FIRE_FRAMES, 1), ("Lower", lower, 12, 2), ("Kick", kick, KICK_FRAMES, 1),
         ("Walk", walk, WALK_FRAMES, 1), ("Run", run, RUN_FRAMES, 1))
LOOPS = ("Idle", "Fire", "Walk", "Run")
EVERY = ("barrels", "flash")
rig.animation_data_create()
for name, fn, frames, step_ in CLIPS:
    act = bpy.data.actions.new("Bruiser_" + name); act.use_fake_user = True
    rig.animation_data.action = act
    loop = name in LOOPS
    prev = {}
    for fr_ in range(0, frames + 1):
        fn((fr_ / frames) % 1 if loop else fr_ / frames)
        if name == "Fire" and fr_ == frames: spin(DEG * frames)          # 2 1/3 turns: another barrel stands where the first one did
        for p in PB:
            if p.name in ("root", "gun") or not (p.name in EVERY or fr_ % step_ == 0): continue
            q = p.rotation_quaternion
            if p.name in prev and prev[p.name].dot(q) < 0: p.rotation_quaternion = -q
            prev[p.name] = p.rotation_quaternion.copy()
            p.keyframe_insert("rotation_quaternion", frame=fr_, group=p.name)
            if p.name in FX: p.keyframe_insert("scale", frame=fr_, group=p.name)
        if fr_ % step_ == 0: PB["hips"].keyframe_insert("location", frame=fr_, group="hips")
    act.use_frame_range = True; act.frame_start, act.frame_end = 0, frames
    act.use_cyclic = loop
    # Repeat every clip in Blender. It also makes the automatic handles look across the seam,
    # so loops keep their speed there instead of easing to a stop.
    for fc in anim_utils.action_get_channelbag_for_slot(act, act.slots[0]).fcurves:
        if any(f'"{n}"' in fc.data_path for n in EVERY):
            for kp in fc.keyframe_points: kp.interpolation = "LINEAR"        # no overshoot below zero scale
        elif not loop:                             # attacks still ease in and settle
            for kp in (fc.keyframe_points[0], fc.keyframe_points[-1]):
                kp.handle_left_type = kp.handle_right_type = "FREE"
        fc.modifiers.new("CYCLES"); fc.update()
rig["walk_speed_mps"] = round(STRIDE / (STANCE * WALK_FRAMES / FPS), 3)
rig["spin_up_s"] = round(18 / FPS, 3)                         # SPIN_UP in zombie.ts
rig["shots_per_s"] = SHOTS_PER_S                              # 1 / SHOT_INTERVAL
rig["burst_shots"] = 56                                       # BURST_SHOTS: four rounds of the Fire loop
rig["lower_s"] = round(12 / FPS, 3)
rig["kick_contact_s"] = round(KICK_HIT / FPS, 3)              # KICK_CONTACT
rig["gun_length_m"] = GUN_LEN
rig["run_speed_mps"] = round(RUN_STRIDE / (RUN_STANCE * RUN_FRAMES / FPS), 3)

# ------------------------------------------------------------------ reactions and deaths
# Too heavy to knock over: enough punishment puts him on one knee. The gun never leaves his right fist.
sys.path.insert(0, os.path.dirname(HERE))
sys.dont_write_bytecode = True
import enemy_clips
importlib.reload(enemy_clips)              # pick up edits when rerun inside an open Blender
curve, fk = enemy_clips.curve, enemy_clips.fk


def regrip(left=True):
    """The left hand back on its bar and the belt back in the feeder, wherever the body has gone."""
    vl.update()
    g = PB["gun"].matrix @ rest["gun"].inverted() @ GUN0
    if left:
        d = Vector((-math.sin(rad(55)), -math.cos(rad(55)), 0)); f = Vector((0, 0, 1))
        H = g.to_3x3().normalized() @ Matrix((d, f, d.cross(f))).transposed()
        reach("L", g @ BAR_L - H @ Vector((BAR_D, 0, BAR_P)), H, (.75, .35, -.55))
    belt(g)


kit = enemy_clips.Kit(rig, body, vl, rot=rot, arm=None, leg=leg, hips=hips, idle=idle, ankle=AN, fps=FPS,
                      stance={"L": (.080, -.20, 0, 0, 12), "R": (-.100, .16, 0, 0, -26)},      # stand()
                      held=("gun",), light=("barrels", *(f"belt{i + 1}" for i in range(BELT_N))), hidden=("flash",))


def shaken(w, late, body_=(0, 0, 0, 0, 0, 0), sp=(0, 0), ch=(0, 0), hd_=(0, 0, 0), jw=0, gun=(0, 0, 0, 0, 0)):
    """CARRY pushed off balance: w moves the body, late the head and the gun, which has more mass."""
    P = list(CARRY)
    for i in range(6): P[i] += body_[i] * w
    P[6] += sp[0] * w; P[7] += sp[1] * w; P[8] += ch[0] * w; P[9] += ch[1] * w
    pose(P, dg=tuple(v * late for v in gun[:3]), dp=gun[3] * late, dy=gun[4] * late, jawd=jw * w,
         headd=tuple(v * late for v in hd_), swing=8 * late, shrug=(4 + 6 * w, 4 + 6 * w))
    spin(0); flash(0)


def reaction(name, frames, hold_, legs=None, **k):
    T = frames / FPS

    def fn(t):
        w = curve(t, [(0, 0), (.07, 1), (hold_, .92), (T * .74, -.08), (T, 0)])
        late = curve(t, [(0, 0), (.115, 1), (hold_ + .05, .92), (T, 0)])
        shaken(w, late, **k)
        if legs: legs(w)
        else: stand()
    kit.record("Bruiser", name, T, False, fn)


reaction("FlinchL", 11, .11, body_=(-.035, .045, -.025, -4, -3, 9), sp=(-9, 11), ch=(-12, 17), hd_=(6, -12, -16), jw=16, gun=(-.03, .05, .04, 9, 9))
reaction("FlinchR", 11, .11, body_=(.035, .045, -.025, -4, 3, -9), sp=(-9, -10), ch=(-12, -13), hd_=(6, 12, 16), jw=16, gun=(.03, .06, .05, 10, -9))
reaction("FlinchHead", 12, .14, body_=(0, .055, -.02, -5, 0, -3), sp=(-10, 0), ch=(-15, -5), hd_=(-42, -13, 9), jw=26, gun=(0, .06, .06, 14, 0))
reaction("LegHit", 14, .19, body_=(-.075, .02, -.15, 7, -12, -8), sp=(9, 0), ch=(8, 8), hd_=(-10, -8, 0), jw=18, gun=(-.03, -.02, -.14, -12, -5),
         legs=lambda w: (leg("L", FOOT_L, 0, 12), leg("R", (FOOT_R[0] + .04 * w, FOOT_R[1] + .16 * w, AN.z + .10 * w), 55 * w, -26 + 20 * w)))


def kneel(t):
    """The right knee hits the floor, the muzzle digs in, and he heaves himself back up."""
    T = 42 / FPS
    k = curve(t, [(0, 0), (.27, 1), (.92, .97), (T, 0)])
    thud = curve(t, [(0, 0), (.25, 0), (.32, 1), (.50, 0)])
    pant = math.sin(2 * math.pi * 2.6 * t) * curve(t, [(0, 0), (.35, 0), (.45, 1), (.85, 1), (1.0, 0)])
    heave = curve(t, [(0, 0), (.88, 0), (1.05, 1), (1.3, 0)])
    shaken(k, k, body_=(-.02, .02, -.475 - .02 * thud / max(k, .01), 10, -4, -6), sp=(12 + 5 * thud, 2), ch=(11 + 6 * thud + 2 * pant, 4),
           hd_=(-8 + 16 * thud - 10 * heave, -6, 0), jw=12 + 6 * pant + 14 * heave, gun=(-.02, -.06, -.445 - .02 * thud, -9 - 3 * thud, -4))
    leg("L", (FOOT_L[0], FOOT_L[1] - .10 * k, AN.z), 0, 12)
    leg("R", (FOOT_R[0] + .03 * k, FOOT_R[1] + .33 * k, AN.z + .10 * k), 68 * k, -26 + 18 * k)


kit.record("Bruiser", "Kneel", 42 / FPS, False, kneel, down_s=.27)


def alert(t):
    """Heaves the gun up and bellows."""
    T = 27 / FPS
    w = curve(t, [(0, 0), (.08, -.25), (.27, 1), (.62, .97), (T, 0)])
    shake = math.sin(2 * math.pi * 10 * t) * curve(t, [(0, 0), (.25, 0), (.32, 1), (.60, 1), (.70, 0)])
    shaken(w, w, body_=(0, .05, .01, -9, 0, 3), sp=(-13, 0), ch=(-18 + shake, 4), hd_=(-4, 2 * shake, 3 * shake), jw=36 + 2 * shake,
           gun=(.02, .04, .17, 44 + 1.5 * shake, 5))
    stand()


kit.record("Bruiser", "Alert", 27 / FPS, False, alert)


def dead_pose(gun, legL, legR, **k):
    """A whole-body key for the deaths: the kit poses the body, then the arms follow the gun (x, y, z, pitch, yaw)."""
    kit.pose(legL=legL, legR=legR, **k)
    hold(gun[:3], gun[3], gun[4])
    return kit.snap()


def death(name, seconds, line, air, lie_from, let_go=99):
    def fn(t):
        kit.put(kit.blend(line, t, lag={"head": .035, "jaw": .06}))
        kit.ground(air(t), lying=t >= lie_from)
        regrip(t < let_go)
    kit.record("Bruiser", name, seconds, False, fn)


upright = kit.idle_pose()
# blown backwards: the gun swings up and comes down across his belly
rocked = dead_pose((-.27, .06, 1.20, 28, 0), kit.stand("L"), kit.stand("R", dy=.05),
                   hips=(0, .08, -.07, -7, 0, -5), spine=(-12, 0, -6), chest=(-24, 0, -8), neck=(10, 0, 0), head=(24, -8, 0), jaw=32)
tipping = dead_pose((-.24, .28, 1.06, 62, 0), fk(-30, -8, 0, 56, 10), fk(-8, 8, 0, 48, 30),
                    hips=(0, .26, -.34, -44, -4, -8), spine=(-10, 0, -4), chest=(-10, -3, -5), neck=(8, 0, 0), head=(26, -8, -6), jaw=26)
on_back = dead_pose((-.20, .50, .52, 12, 16), fk(-26, -16, 0, 40, 30), fk(-6, 14, 0, 14, 40),
                    hips=(-.02, .40, -.86, -90, 3, 8), spine=(0, 0, 4), chest=(-2, 2, 4), neck=(4, 0, 0), head=(4, 22, -20), jaw=28)
death("DeathBack", 27 / FPS, [(0, upright, "lin"), (.11, rocked, "out"), (.33, tipping, "lin"), (.54, on_back, "in"), (27 / FPS, on_back, "lin")],
      lambda t: curve(t, [(0, 0), (.54, 0), (.61, .030), (.69, 0)]), .54)

# the knees go, then he comes down on top of the gun
sag = dead_pose((-.27, -.06, .90, -20, 0), kit.stand("L"), kit.stand("R"),
                hips=(0, .05, -.16, 12, 0, 2), spine=(18, 0, 3), chest=(20, 0, 4), neck=(6, 0, 0), head=(10, 6, 0), jaw=24)
kneeling = dead_pose((-.27, -.14, .46, -14, 0), fk(-14, -9, 0, 104, 36), fk(2, 10, 0, 98, 40),
                     hips=(0, .06, -.54, 6, -4, 4), spine=(10, 0, 3), chest=(10, 0, 4), neck=(10, 0, 0), head=(20, 12, 0), jaw=28)
on_face = dead_pose((-.36, -.55, .16, 0, -10), fk(6, -14, 0, 14, 44), fk(0, 16, 0, 30, 34),
                    hips=(0, -.34, -.86, 84, -3, -6), spine=(2, 0, -4), chest=(2, 0, -5), neck=(-8, 0, 0), head=(-16, 8, 50), jaw=16)
death("DeathFront", 33 / FPS, [(0, upright, "lin"), (.15, sag, "out"), (.42, kneeling, "in"), (.60, kneeling, "lin"), (.88, on_face, "in"), (33 / FPS, on_face, "lin")],
      lambda t: curve(t, [(0, 0), (.88, 0), (.94, .024), (1.01, 0)]), .88)

# switched off: the head snaps back, he sits down and keels over
snapped = dead_pose((-.28, .03, 1.10, 12, 0), kit.stand("L"), kit.stand("R"),
                    hips=(0, .05, -.05, -5, 0, 0), spine=(-10, 0, 3), chest=(-14, 0, 4), neck=(-28, 0, 0), head=(-46, -14, 10), jaw=36)
sitting = dead_pose((-.26, .10, .60, 4, 6), fk(-88, -20, 0, 84, 16), fk(-70, 18, 0, 78, 26),
                    hips=(0, .24, -.74, -8, 6, 6), spine=(14, 5, 4), chest=(16, 8, 6), neck=(8, 0, 0), head=(16, -16, 8), jaw=28)
death("DeathHead", 27 / FPS, [(0, upright, "lin"), (.08, snapped, "out"), (.40, sitting, "in"), (.68, on_back, "in"), (27 / FPS, on_back, "lin")],
      lambda t: curve(t, [(0, 0), (.68, 0), (.73, .018), (.79, 0)]), .68)

for name, fn, frames, step_ in CLIPS:
    kit.info[name] = dict(seconds=round(frames / FPS, 4), loop=name in LOOPS)
rig["clips"] = json.dumps(kit.info)
scn.frame_start, scn.frame_end = 0, 359       # a whole number of repeats of every clip
scn.frame_set(4)

# ------------------------------------------------------------------ preview stage
wd = bpy.data.worlds.new("Bruiser_World"); wd.use_nodes = True
bg = next(n for n in wd.node_tree.nodes if n.type == "BACKGROUND")
bg.inputs[0].default_value = (.006, .008, .018, 1); bg.inputs[1].default_value = 1.0
scn.world = wd
gm = bpy.data.meshes.new("Bruiser_Ground"); gm.from_pydata([(-6, -6, 0), (6, -6, 0), (6, 6, 0), (-6, 6, 0)], [], [(0, 1, 2, 3)])
gmat = bpy.data.materials.new("Bruiser_GroundMat"); gmat.use_nodes = True
gb = next(n for n in gmat.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
gb.inputs["Base Color"].default_value = (.035, .045, .07, 1); gb.inputs["Roughness"].default_value = .55
gm.materials.append(gmat); cprev.objects.link(bpy.data.objects.new("Bruiser_Ground", gm))


def light(name, loc, col, e, size):
    l = bpy.data.lights.new("Bruiser_" + name, "AREA"); l.color, l.energy, l.size = col, e, size
    o = bpy.data.objects.new("Bruiser_" + name, l); o.location = loc
    o.rotation_euler = (Vector((0, 0, 1.05)) - Vector(loc)).to_track_quat("-Z", "Y").to_euler(); cprev.objects.link(o)

light("Key", (-1.2, -3.2, 2.9), (1, .90, .78), 95, 1.2)
light("RimWarm", (-2.0, 1.5, 1.7), (1, .45, .14), 120, .7)
light("RimCool", (2.0, 1.4, 1.9), (.18, .55, 1), 150, .7)
cam = bpy.data.objects.new("Bruiser_Camera", bpy.data.cameras.new("Bruiser_Camera")); cprev.objects.link(cam)
cam.data.lens = 60; cam.location = (-1.6, -5.0, 1.40)
cam.rotation_euler = (Vector((0, -.15, 1.02)) - cam.location).to_track_quat("-Z", "Y").to_euler()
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
    bpy.ops.export_scene.gltf(filepath=os.path.join(HERE, "bruiser.glb"), export_format="GLB", use_selection=True, use_active_scene=True,
                              export_animations=True, export_animation_mode="ACTIONS", export_yup=True,
                              export_extras=True, export_def_bones=False)
import json, struct
with open(os.path.join(HERE, "bruiser.glb"), "rb") as fh:
    head_ = fh.read(20); gltf = json.loads(fh.read(struct.unpack("<I", head_[12:16])[0]))
assert [m_["name"] for m_ in gltf.get("meshes", [])] == ["Bruiser_Mesh"] and gltf.get("skins"), "GLB is missing the skinned mesh"
rig.animation_data.action = bpy.data.actions["Bruiser_Walk"]
scn.frame_set(4)
me.calc_loop_triangles()
result = dict(verts=len(me.vertices), tris=len(me.loop_triangles), bones=len(ad.bones), atlas_rows=ATLAS_USED,
              unweighted=sum(1 for v in me.vertices if not v.groups), walk=rig["walk_speed_mps"],
              **{k: round(v, 4) for k, v in STATS.items()})

