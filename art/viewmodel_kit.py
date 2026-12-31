"""Shared kit for death-grid's first-person weapons: geometry, gloved hands, painted atlas, rig, baking and export.

Used by revolver/, shotgun/, smg/ and machete/build_*.py. Same look as the characters: low-poly flat shading and one
indexed, dithered atlas per model with nearest filtering.

Space: the origin is the player's eye. Blender +Y is forward, +X right, +Z up, which exports to three.js as
-Z forward, +X right, +Y up. `camera.add(gltf.scene)` is all the placement a game needs.

Weapon space has the same axes with its origin in the grip. Hand space is (f, d, p): towards the thumb, from the wrist
to the knuckles, out of the palm. Both hands are authored once in it and mirrored.
"""
import bpy, json, math, os, struct
import numpy as np
from bpy_extras import anim_utils
from mathutils import Matrix, Quaternion, Vector

FPS = 60
VFOV = 55                                   # vertical field of view the poses were framed for
UPPER, FORE = .300, .265                    # arm lengths, metres
SHOULDER = {"R": Vector((.205, -.080, -.235)), "L": Vector((-.205, -.080, -.235))}
POLE = {"R": Vector((.55, -.25, -.80)), "L": Vector((-.55, -.25, -.80))}
HIDE = .001
rad = math.radians
TAU = 2 * math.pi

# ------------------------------------------------------------------ small maths
smooth = lambda t: (lambda c: c * c * (3 - 2 * c))(max(0.0, min(1.0, t)))
mix = lambda a, b, k: a + (b - a) * k
sin = lambda t, p=0, k=1: math.sin(TAU * (t * k + p))
cos = lambda t, p=0, k=1: math.cos(TAU * (t * k + p))
EASE = {"s": smooth, "l": lambda t: t, "i": lambda t: t * t, "o": lambda t: 1 - (1 - t) ** 2, "h": lambda t: 0.0}


def T(x=0, y=0, z=0): return Matrix.Translation((x, y, z))
def R(ang, axis): return Matrix.Rotation(rad(ang), 4, axis)


def at(x, y, z, pitch=0, yaw=0, roll=0):
    """Weapon pose. pitch: muzzle up, yaw: muzzle left, roll: top leans right."""
    return T(x, y, z) @ R(yaw, "Z") @ R(pitch, "X") @ R(roll, "Y")


def blend(A, B, k):
    if k <= 0: return A.copy()
    if k >= 1: return B.copy()
    return Matrix.LocRotScale(A.translation.lerp(B.translation, k), A.to_quaternion().slerp(B.to_quaternion(), k), None)


def track(t, ks):
    """Value at t from [(time, value, ease into this key)]. Values: numbers, tuples, matrices or dicts of tuples."""
    if t <= ks[0][0]: return ks[0][1]
    for a, b in zip(ks, ks[1:]):
        if t <= b[0]:
            k = EASE[b[2] if len(b) > 2 else "s"]((t - a[0]) / max(b[0] - a[0], 1e-9)); p, q = a[1], b[1]
            if isinstance(p, Matrix): return blend(p, q, k)
            if isinstance(p, dict): return {n: tuple(mix(x, y, k) for x, y in zip(p[n], q[n])) for n in p}
            if isinstance(p, tuple): return tuple(mix(x, y, k) for x, y in zip(p, q))
            return mix(p, q, k)
    return ks[-1][1]


def flow(t, ks):
    """Smooth path through [(time, matrix)]: Hermite on position and rotation. Starts and ends at rest, never stops between."""
    ts = [k[0] for k in ks]; vs = []
    for _, M in ks:
        q = M.to_quaternion(); v = np.array((*M.translation, *q))
        if vs and v[3:] @ vs[-1][3:] < 0: v[3:] *= -1
        vs.append(v)
    t = max(ts[0], min(ts[-1], t)); i = max(0, min(len(ts) - 2, next((j for j in range(len(ts) - 1) if t <= ts[j + 1]), 0)))
    tan = lambda j: vs[0] * 0 if j in (0, len(vs) - 1) else (vs[min(j + 1, len(vs) - 1)] - vs[max(j - 1, 0)]) / (ts[min(j + 1, len(vs) - 1)] - ts[max(j - 1, 0)])
    h = ts[i + 1] - ts[i]; u = (t - ts[i]) / h; a, b = tan(i) * h, tan(i + 1) * h
    v = (2 * u ** 3 - 3 * u * u + 1) * vs[i] + (u ** 3 - 2 * u * u + u) * a + (3 * u * u - 2 * u ** 3) * vs[i + 1] + (u ** 3 - u * u) * b
    return Matrix.LocRotScale(Vector(v[:3]), Quaternion(v[3:]).normalized(), None)


def kick(t, peak=.035, decay=9.0, wobble=2.2):
    """Recoil envelope: up to 1 in `peak` seconds, then a damped settle."""
    if t <= 0: return 0.0
    if t < peak: return EASE["o"](t / peak)
    u = t - peak
    return math.exp(-decay * u) * math.cos(TAU * wobble * u)


def flick(i, seed=0): return math.modf(abs(math.sin(i * 12.9898 + seed * 78.233) * 43758.5453))[0]


# ------------------------------------------------------------------ hands
FINGERS = {  # f and d of the knuckle, three bone lengths, radius
    "index": (.0305, .0900, (.046, .027, .022), .0098), "middle": (.0105, .0935, (.050, .031, .023), .0100),
    "ring": (-.0095, .0900, (.046, .029, .023), .0096), "pinky": (-.0285, .0820, (.036, .022, .020), .0084)}
THUMB = ((.0230, .0180, .0060), (.040, .033, .026), .0118)
T_DIR, T_TO = (.62, .74, .26), (-.35, .10, .93)
# finger curls in degrees per joint, 4th value spreads towards the thumb. thumb: direction (f, d, p), side it bends to, two curls
def fingers(index, middle, ring, pinky, tdir=T_DIR, tto=T_TO, tcurl=(15, 15)):
    pad = lambda c: tuple(c) + (0,) * (4 - len(c))
    return {"index": pad(index), "middle": pad(middle), "ring": pad(ring), "pinky": pad(pinky), "tdir": tuple(tdir), "tto": tuple(tto), "tcurl": tuple(tcurl)}


STRAIGHT = fingers((0, 0, 0), (0, 0, 0), (0, 0, 0), (0, 0, 0), tcurl=(0, 0))
RELAXED = fingers((18, 25, 15, 3), (24, 32, 18), (30, 36, 20), (34, 38, 22, -4), (.60, .70, .40), tcurl=(12, 18))
FIST = fingers((72, 92, 50), (74, 94, 50), (76, 94, 50), (78, 92, 50), (.18, .72, .67), (-.92, .05, .38), (28, 30))


def hand(side, grip, d, p, bar=(.078, .029), slide=0):
    """Rigid hand frame. grip: where the held bar passes through the fist; d: wrist to knuckles; p: out of the palm."""
    y = Vector(d).normalized(); z = Vector(p); z = (z - y * z.dot(y)).normalized(); x = y.cross(z)
    f = x if side == "R" else -x
    o = Vector(grip) - y * bar[0] - z * bar[1] - f * slide
    return Matrix.Translation(o) @ Matrix((x, y, z)).transposed().to_4x4()


hexc = lambda s: [tuple(int(c[i:i + 2], 16) / 255 for i in (0, 2, 4)) for c in s.split()]
RAMP = {
    "skin": hexc("2e140c 5a2b1a 8a4a2c b46a40 d28a58 e8a878 f9cda2"),
    "glove": hexc("080707 131110 1f1b1a 2e2927 423a36 5e534c 85776a"),
    "cloth": hexc("0c0909 1a1414 2a2121 3b302f 4e4140 665653 877471"),
    "thread": hexc("2a241c 463c2e 5f5341 7a6c55 95866b afa084 cabd9f"),
    "gun": hexc("0b0b0e 17181d 25272e 383b45 535762 797d88 b3b5bb"),
    "warm": hexc("0c0a0a 191616 272322 393332 524947 7a6e69 baaca3"),
    "blued": hexc("0b0b10 171a21 272b36 3b404e 575d6d 808795 babfc9"),
    "steel": hexc("25262b 41444b 62666e 858a91 a9adb1 cccfd0 eef0ee"),
    "rust": hexc("1c0c06 3a190b 5f2a10 8a4117 ad5a22 c87a3a dda468"),
    "bronze": hexc("170d08 2f1b0f 4d2e18 714622 966331 bd8748 e6bb78"),
    "wood": hexc("140805 2b120a 471f10 642f18 834424 a86138 d08d5c"),
    "brass": hexc("2c1706 57310b 855213 b27a20 d6a136 f0c75c fff0ae"),
    "red": hexc("260404 4e0807 7c0f0c ab1a13 d02f20 ec5a40 ffa384"),
}
RAMP = {k: np.array(v) for k, v in RAMP.items()}
MATS = list(RAMP)
LIGHT = np.array((-.38, -.30, .875)); LIGHT = LIGHT / np.linalg.norm(LIGHT)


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


class Viewmodel:
    """One weapon with its arms. Order of use: bones and parts, paint(), finish_mesh(), clip() per action, export()."""
    sides, home = "RL", "Idle"                  # the arms it has, and the clip whose first pose the nodes are exported in

    def __init__(s, name, here, idle, right, left, bones, muzzle=None, tex=256, sleeves=False, left_idle=True):
        """idle: weapon matrix; right / left: (hand matrix in weapon space, fingers) at idle; left may be a world matrix
        when left_idle is False (the hand waits off screen). bones: [(name, pivot in weapon space, parent)]."""
        s.name, s.here, s.tex, s.sleeves = name, here, tex, sleeves
        s.V, s.P, s.W, s.Fr, s.F, s.ISL = [], [], [], [], [], []
        s.idle, s.right, s.left, s.left_idle = idle, right, left, left_idle
        s.bones = [("weapon", (0, 0, 0), "root")] + list(bones) + ([("muzzle", muzzle, "weapon")] if muzzle else [])
        s.parent = {n: p for n, _, p in s.bones}
        s.pivot = {n: Vector(v) for n, v, _ in s.bones}
        s.bind = {"root": Matrix()}
        for n, v, p in s.bones:
            s.bind[n] = idle @ T(*v) if p != "root" or n == "weapon" else T(*v)
        s.frames = {"weapon": idle}
        for n, v, p in s.bones:
            if p == "root" and n != "weapon": s.frames[n] = T(*v)
        hands = {"R": idle @ right[0], "L": idle @ left[0] if left_idle else left[0]}
        for side, H in hands.items(): s._bind_arm(side, H)
        s.soft = set()
        s.clips, s.info, s.path, s.bend = [], {}, {}, {"R": (0, ""), "L": (0, "")}

    # -------------------------------------------------------------- skeleton maths
    @staticmethod
    def _solve(side, H, sh=None, pole=None):
        """Two-bone IK. Out of reach, the shoulder follows, as a body would."""
        S, W = (sh or SHOULDER[side]).copy(), H.translation
        D = W - S; L = D.length; mx = (UPPER + FORE) * .995
        if L > mx: S += D * (1 - mx / L); L = mx
        D.normalize(); L = max(L, .12)
        pv = pole or POLE[side]; pv = (pv - D * pv.dot(D)).normalized()
        a = (UPPER ** 2 - FORE ** 2 + L * L) / (2 * L)
        E = S + D * a + pv * math.sqrt(max(UPPER ** 2 - a * a, 0))
        out = []
        for o, e in ((S, E), (E, W)):
            y = (e - o).normalized(); z = H.col[2].to_3d(); z = z - y * z.dot(y)
            z = z.normalized() if z.length > .05 else (H.col[0].to_3d() - y * H.col[0].to_3d().dot(y)).normalized()
            out.append(Matrix.Translation(o) @ Matrix((y.cross(z), y, z)).transposed().to_4x4())
        return out

    @staticmethod
    def _digits(side, H, fp):
        """World matrices of every finger bone for a hand matrix and a finger pose."""
        m = 1 if side == "R" else -1; out = {}
        for n, (f, d, L, _) in FINGERS.items():
            c1, c2, c3, sp = fp[n]
            M = H @ T(f * m, d, 0) @ R(-sp * m, "Z") @ R(c1, "X"); out[f"{n}1.{side}"] = M
            M = M @ T(0, L[0], 0) @ R(c2, "X"); out[f"{n}2.{side}"] = M
            out[f"{n}3.{side}"] = M @ T(0, L[1], 0) @ R(c3, "X")
        o, L, _ = THUMB; y = Vector((fp["tdir"][0] * m, *fp["tdir"][1:])).normalized(); z = Vector((fp["tto"][0] * m, *fp["tto"][1:]))
        z = (z - y * z.dot(y)).normalized()
        M = H @ Matrix.Translation((o[0] * m, o[1], o[2])) @ Matrix((y.cross(z), y, z)).transposed().to_4x4(); out[f"thumb1.{side}"] = M
        M = M @ T(0, L[0], 0) @ R(fp["tcurl"][0], "X"); out[f"thumb2.{side}"] = M
        out[f"thumb3.{side}"] = M @ T(0, L[1], 0) @ R(fp["tcurl"][1], "X")
        return out

    def _bind_arm(s, side, H):
        up, fo = s._solve(side, H)
        s.bind.update({f"upper_arm.{side}": up, f"forearm.{side}": fo, f"hand.{side}": H, **s._digits(side, H, STRAIGHT)})
        s.parent.update({f"upper_arm.{side}": "root", f"forearm.{side}": f"upper_arm.{side}", f"hand.{side}": f"forearm.{side}"})
        for n in (*FINGERS, "thumb"):
            s.parent.update({f"{n}1.{side}": f"hand.{side}", f"{n}2.{side}": f"{n}1.{side}", f"{n}3.{side}": f"{n}2.{side}"})
        flip = Matrix.Diagonal((1 if side == "R" else -1, 1, 1, 1))
        s.frames.update({f"hand.{side}": H @ flip, f"forearm.{side}": fo @ T(0, FORE, 0) @ flip, f"upper_arm.{side}": up @ flip,
                         f"thumb.{side}": s.bind[f"thumb1.{side}"] @ flip})

    # -------------------------------------------------------------- geometry
    def ring(s, pts, w, frame="weapon"):
        i0 = len(s.V); M = s.frames[frame]
        for p in pts:
            p = Vector(p); s.P.append(p); s.V.append(M @ p); s.W.append(w if isinstance(w, dict) else {w: 1}); s.Fr.append(frame)
        return list(range(i0, len(s.V)))

    def island(s, part, w, h):
        s.ISL.append(dict(part=part, w=max(w, 1.5), h=max(h, 1.5)))
        return len(s.ISL) - 1

    def face(s, ids, uvs, isl, inside):
        V = s.V; a, b, c = (V[i] for i in ids[:3])
        n = (b - a).cross(c - a)
        if len(ids) == 4: n += (c - a).cross(V[ids[3]] - a)
        mid = sum((V[i] for i in ids), Vector()) / len(ids)
        if n.dot(mid - inside) < 0: ids, uvs = ids[::-1], uvs[::-1]
        s.F.append((list(ids), list(uvs), isl))

    def cap(s, ids, part, density, inside, share=None):
        pts = [s.V[i] for i in ids]; loc = [s.P[i] for i in ids]
        c = sum(loc, Vector()) / len(loc); n = Vector()
        for i in range(len(loc)): n += (loc[i] - c).cross(loc[(i + 1) % len(loc)] - c)
        n.normalize()
        ref = Vector((0, 1, 0)) if abs(n.y) < .8 else Vector((1, 0, 0))
        e1 = (ref - n * ref.dot(n)).normalized(); e2 = n.cross(e1)
        uv = [((p - c).dot(e1) * density, (p - c).dot(e2) * density) for p in loc]
        mu, mv = min(u for u, _ in uv), min(v for _, v in uv); uv = [(u - mu, v - mv) for u, v in uv]
        if share is None: isl = s.island(part, max(u for u, _ in uv), max(v for _, v in uv))
        else:
            isl = share; fit = [s.ISL[isl][k] / max(max(p[j] for p in uv), 1e-6) for j, k in enumerate("wh")]
            uv = [(u * fit[0], v * fit[1]) for u, v in uv]
        if len(ids) == 4: s.face(ids, uv, isl, inside)
        else:
            for i in range(1, len(ids) - 1): s.face([ids[0], ids[i], ids[i + 1]], [uv[0], uv[i], uv[i + 1]], isl, inside)
        return isl

    def loft(s, part, rings, w="weapon", frame="weapon", density=460, caps=(False, False), share=None, soft=False):
        """Skin equally sized rings. w and frame may be lists, one per ring. soft: round, so its length has no worn edges.
        Returns its islands for sharing."""
        n, m = len(rings[0]), len(rings); share = share or (None,) * 3
        ws = w if isinstance(w, list) else [w] * m; fs = frame if isinstance(frame, list) else [frame] * m
        ids = [s.ring(r, a, b) for r, a, b in zip(rings, ws, fs)]
        if soft: s.soft.update(tuple(sorted((ids[j][k], ids[j + 1][k]))) for j in range(m - 1) for k in range(n))
        P = [[s.V[i] for i in r] for r in ids]; ctr = [sum(r, Vector()) / n for r in P]
        us, vs = [0.0], [0.0]
        for k in range(n): us.append(us[-1] + density * max((r[(k + 1) % n] - r[k]).length for r in P))
        for j in range(m - 1): vs.append(vs[-1] + density * max(sum((P[j + 1][k] - P[j][k]).length for k in range(n)) / n, .0004))
        isl = s.island(part, us[-1], vs[-1]) if share[0] is None else share[0]
        su, sv = s.ISL[isl]["w"] / us[-1], s.ISL[isl]["h"] / vs[-1]
        for j in range(m - 1):
            for k in range(n):
                k2 = (k + 1) % n
                s.face([ids[j][k], ids[j][k2], ids[j + 1][k2], ids[j + 1][k]],
                       [(us[k] * su, vs[j] * sv), (us[k + 1] * su, vs[j] * sv), (us[k + 1] * su, vs[j + 1] * sv), (us[k] * su, vs[j + 1] * sv)],
                       isl, (ctr[j] + ctr[j + 1]) / 2)
        mid = sum(ctr, Vector()) / m
        a = s.cap(ids[0], part + ".a", density, mid, share[1]) if caps[0] else None
        b = s.cap(ids[-1], part + ".b", density, mid, share[2]) if caps[1] else None
        return isl, a, b

    def tube(s, part, pts, radii, w="weapon", segs=6, ref=(0, 0, 1), turn=0.0, **kw):
        """Loft along a path; radii are (along ref, sideways). turn: rotates the section, in segments."""
        cs = [Vector(c) for c in pts]; rings = []
        radii = radii if isinstance(radii, list) else [radii] * len(cs)
        for i, c in enumerate(cs):
            t = (cs[min(i + 1, len(cs) - 1)] - cs[max(i - 1, 0)]).normalized()
            f = Vector(ref); f = (f - t * f.dot(t)).normalized(); q = t.cross(f)
            ra, rb = radii[i] if isinstance(radii[i], tuple) else (radii[i],) * 2
            rings.append([c + f * ra * -math.cos(a) + q * rb * math.sin(a) for a in (TAU * (k + turn) / segs for k in range(segs))])
        return s.loft(part, rings, w, **kw)

    def disc(s, part, ys_rs, w="weapon", segs=8, x=0, z=0, turn=.5, alt=None, **kw):
        """Turned part around an axis parallel to Y: (y, radius) stations. alt: per station factor on every other point."""
        rings = []
        for j, (y, r) in enumerate(ys_rs):
            q = []
            for k in range(segs):
                a = TAU * (k + turn) / segs; rr = r * (alt[j] if alt and k % 2 else 1)
                q.append(Vector((x + rr * math.sin(a), y, z - rr * math.cos(a))))
            rings.append(q)
        return s.loft(part, rings, w, soft=alt is None, **kw)

    def prism(s, part, prof, hw, w="weapon", c=.0015, x=0, density=460, share=None):
        """Convex side profile [(y, z)] given a thickness of 2 * hw along X, with chamfered edges."""
        cy, cz = (sum(p[i] for p in prof) / len(prof) for i in (0, 1))
        def rim(xx, k):
            q = []
            for y, z in prof:
                L = math.hypot(cy - y, cz - z) or 1; q.append(Vector((x + xx, y + (cy - y) / L * k * 1.4, z + (cz - z) / L * k * 1.4)))
            return q
        rings = [rim(-hw, c), rim(-hw + c, 0), rim(hw - c, 0), rim(hw, c)] if c else [rim(-hw, 0), rim(hw, 0)]
        return s.loft(part, rings, w, density=density, caps=(True, True), share=share)

    def slab(s, part, rows, w="weapon", x=0, density=460, caps=(True, True), ch=.28, chb=None, share=None):
        """Bar along Y with chamfered corners: rows of (y, bottom, top, half width). ch, chb: chamfer top and bottom."""
        rings = []
        for y, a, b, hw in rows:
            c, d = (b - a) * ch, (b - a) * (ch if chb is None else chb); i, j = hw - min(c, hw * .55), hw - min(d, hw * .55)
            rings.append([Vector((x + p, y, q)) for p, q in ((j, a), (hw, a + d), (hw, b - c), (i, b), (-i, b), (-hw, b - c), (-hw, a + d), (-j, a))])
        return s.loft(part, rings, w, density=density, caps=caps, share=share)

    def box(s, part, c, hx, hy, hz, w="weapon", density=460, caps=(True, True), share=None):
        c = Vector(c); hx, hy, hz = (Vector(v) if isinstance(v, (tuple, Vector)) else Vector([v if i == j else 0 for j in range(3)]) for i, v in enumerate((hx, hy, hz)))
        ring = lambda k: [c + hz + hx + hy * k, c + hz - hx + hy * k, c - hz - hx + hy * k, c - hz + hx + hy * k]
        return s.loft(part, [ring(-1), ring(1)], w, density=density, caps=caps, share=share)

    def flash(s, size=.17, seed=3):
        """Muzzle flash: a spiky star around a white-hot core, in the muzzle bone."""
        rng = np.random.default_rng(seed); o = s.pivot["muzzle"]; F0 = Vector((0, 1, 0))
        I = [s.island("flame", 7, 15) for _ in range(2)]
        for i in range(13):
            a = 2.4 * i; lean = (.35, .95, 1.42, 1.20)[i % 4]; L = size * (1.05, .72, .85, .55)[i % 4] * rng.uniform(.8, 1.15)
            n = (F0 * math.cos(lean) + Vector((math.cos(a), 0, math.sin(a))) * math.sin(lean)).normalized()
            u = n.cross(Vector((.31, .22, .92))).normalized(); v = n.cross(u); rs = []
            for q, r in ((.05, .022), (.42, .017)):
                rs.append(s.ring([o + n * L * q + (u * math.cos(b) + v * math.sin(b)) * r * size / .17 for b in (0, 2.094, 4.189)], "muzzle"))
            tip = s.ring([o + n * L], "muzzle")[0]; mid = s.frames["weapon"] @ (o + n * L * .3)
            for k in range(3):
                k2 = (k + 1) % 3; u0, u1 = k * 7 / 3, (k + 1) * 7 / 3
                s.face([rs[0][k], rs[0][k2], rs[1][k2], rs[1][k]], [(u0, 0), (u1, 0), (u1, 7), (u0, 7)], I[i % 2], mid)
                s.face([rs[1][k], rs[1][k2], tip], [(u0, 7), (u1, 7), ((u0 + u1) / 2, 15)], I[i % 2], mid)
        q = size / .17
        s.disc("flamecore", [(o.y + y * q, r * q) for y, r in ((-.002, .014), (.020, .034), (.055, .026), (.092, .006))], "muzzle", segs=7, x=o.x, z=o.z, density=60, caps=(True, True))

    def arms(s, hd=330):
        """Gloved hands, wrists and forearms (bare, or in a jacket sleeve)."""
        for side in "RL":
            H, FO, UP = "hand." + side, "forearm." + side, "upper_arm." + side
            # palm: rounded box, fuller at the base of the thumb
            def pr(d, f0, f1, p0, p1):
                m, h = (f0 + f1) / 2, (f1 - f0) / 2; a, b = h * .62, (p1 - p0) * .28
                return [Vector(v) for v in ((m - a, d, p0), (f0, d, p0 + b), (f0, d, p1 - b), (m - a, d, p1), (m + a, d, p1), (f1, d, p1 - b), (f1, d, p0 + b), (m + a, d, p0))]
            s.loft("palm." + side, [pr(-.012, -.028, .028, -.019, .019), pr(.012, -.034, .035, -.019, .021), pr(.044, -.040, .043, -.0165, .021),
                                    pr(.074, -.0405, .042, -.0150, .0145), pr(.094, -.0375, .0405, -.0110, .0105)],
                   H, H, density=hd, caps=(True, True))
            share = None
            for n, (f, d, L, r) in FINGERS.items():
                b = [f"{n}{i}.{side}" for i in (1, 2, 3)]
                st = [(d - .016, 1.14, {H: 1}), (d + .003, 1.20, {H: .5, b[0]: .5}), (d + L[0] * .56, 1.17, {b[0]: 1}), (d + L[0] * .565, .96, {b[0]: 1}),
                      (d + L[0], 1.03, {b[0]: .5, b[1]: .5}), (d + L[0] + L[1], .95, {b[1]: .5, b[2]: .5}), (d + sum(L) - L[2] * .38, .88, {b[2]: 1}), (d + sum(L), .52, {b[2]: 1})]
                rings = [[Vector((f + r * k * math.sin(a), y, -r * k * math.cos(a))) for a in (TAU * (j + .5) / 6 for j in range(6))] for y, k, _ in st]
                share = s.loft("finger." + side, rings, [w for *_, w in st], H, density=hd, caps=(False, True), share=share)
            _, L, r = THUMB; b = [f"thumb{i}.{side}" for i in (1, 2, 3)]
            st = [(-.006, 1.05, {H: .6, b[0]: .4}), (.016, 1.36, {b[0]: .8, H: .2}), (L[0], 1.16, {b[0]: .5, b[1]: .5}), (L[0] + L[1] * .42, 1.10, {b[1]: 1}), (L[0] + L[1] * .43, .92, {b[1]: 1}),
                  (L[0] + L[1], .98, {b[1]: .5, b[2]: .5}), (sum(L) - .010, .90, {b[2]: 1}), (sum(L), .50, {b[2]: 1})]
            rings = [[Vector((r * k * math.sin(a), y, -r * k * .92 * math.cos(a))) for a in (TAU * (j + .5) / 6 for j in range(6))] for y, k, _ in st]
            s.loft("thumb." + side, rings, [w for *_, w in st], f"thumb.{side}", density=hd, caps=(False, True))
            # cuff of the glove, then the arm
            el = lambda y, a, b, n=8: [Vector((a * math.sin(q), y, -b * math.cos(q))) for q in (TAU * (j + .5) / n for j in range(n))]
            s.loft("cuff." + side, [el(-.0485, .0290, .0240), el(-.048, .0355, .0300), el(-.036, .0365, .0310), el(-.032, .0325, .0265), el(-.004, .0300, .0225)], FO, FO, density=hd, caps=(False, True))
            if s.sleeves:
                s.loft("sleeve." + side, [el(-.0605, .028, .024), el(-.060, .043, .038), el(-.074, .045, .041), el(-.088, .042, .037), el(-.108, .051, .046), el(-.126, .046, .042),
                                          el(-.152, .057, .052), el(-.176, .051, .047), el(-.208, .062, .058), el(-.236, .056, .054), el(-.275, .060, .060)], FO, FO, density=hd * .62)
                s.loft("arm." + side, [el(-.062, .026, .022), el(-.034, .0275, .023)], FO, FO, density=hd * .7)
                s.loft("upsleeve." + side, [el(UPPER + .02, .056, .056), el(UPPER - .05, .064, .062), el(UPPER - .12, .060, .060), el(UPPER - .19, .068, .068), el(.0, .070, .070)], UP, UP, density=hd * .34, caps=(True, False))
            else:
                s.loft("arm." + side, [el(-FORE - .02, .040, .038), el(-FORE + .05, .0475, .0430), el(-.140, .0420, .0360), el(-.085, .0340, .0285), el(-.034, .0285, .0235)], FO, FO, density=hd * .62)
                s.loft("uparm." + side, [el(UPPER + .02, .036, .036), el(UPPER - .06, .046, .044), el(.10, .054, .052), el(0, .056, .056)], UP, UP, density=hd * .22, caps=(True, False))

    # -------------------------------------------------------------- atlas
    def pack(s):
        TEX, PAD = s.tex, 1
        def place(k):
            x = y = shelf = 0
            for isl in sorted(s.ISL, key=lambda i: (-math.ceil(i["h"] * k), -i["w"])):
                w, h = max(2, math.ceil(isl["w"] * k)), max(2, math.ceil(isl["h"] * k))
                if w + 2 * PAD > TEX: return None
                if x + w + 2 * PAD > TEX: x, y, shelf = 0, y + shelf, 0
                isl["x"], isl["y"], isl["pw"], isl["ph"] = x + PAD, y + PAD, w, h
                x += w + 2 * PAD; shelf = max(shelf, h + 2 * PAD)
            return y + shelf
        lo, hi = .05, 3.0
        for _ in range(24):
            k = (lo + hi) / 2; q = place(k)
            if q is not None and q <= TEX: lo = k
            else: hi = k
        s.rows = place(lo); s.scale = lo

    def paint(s, fn):
        """Rasterise the UVs, shade the arms, then let the weapon paint itself: fn(self)."""
        s.pack(); TEX, PAD = s.tex, 1
        Va, Pa = np.array([v[:] for v in s.V]), np.array([p[:] for p in s.P])
        rot = {n: np.array(M.to_3x3().normalized()) for n, M in s.frames.items()}
        N = np.zeros_like(Va); fn_, polys = [], []
        fd = {}
        for q, (ids, uvs, isl) in enumerate(s.F):
            I = s.ISL[isl]; uv = [(u / I["w"] * I["pw"] + I["x"], v / I["h"] * I["ph"] + I["y"]) for u, v in uvs]
            n = np.zeros(3)
            for k in range(1, len(ids) - 1):
                c = np.cross(Va[ids[k]] - Va[ids[0]], Va[ids[k + 1]] - Va[ids[0]]); n += c; N[[ids[0], ids[k], ids[k + 1]]] += c
            n /= max(np.linalg.norm(n), 1e-12); fn_.append(n); polys.append(uv)
            for k in range(len(ids)): fd.setdefault(tuple(sorted((ids[k], ids[(k + 1) % len(ids)]))), []).append(q)
        s.polys = polys
        N /= np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-9)
        z3 = lambda: np.zeros((TEX, TEX, 3))
        s.pos, s.nor, s.nf, s.nw = z3(), z3(), z3(), z3()
        s.own = np.full((TEX, TEX), -1); best = np.full((TEX, TEX), -1e9)
        s.edge, s.crease = np.full((TEX, TEX), 99.0), np.full((TEX, TEX), 99.0)
        gx, gy = np.meshgrid(np.arange(TEX) + .5, np.arange(TEX) + .5)
        for q, (ids, _, isl) in enumerate(s.F):
            uv, I = polys[q], s.ISL[isl]; Rf = rot[s.Fr[ids[0]]]
            hard = []
            for k in range(len(ids)):
                e = (ids[k], ids[(k + 1) % len(ids)]); o = [f for f in fd[tuple(sorted(e))] if f != q]
                if not o or tuple(sorted(e)) in s.soft: continue
                c = float(fn_[q] @ fn_[o[0]])
                if c < .90:
                    other = np.mean([Va[i] for i in s.F[o[0]][0]], axis=0)
                    hard.append((uv[k], uv[(k + 1) % len(ids)], (other - Va[e[0]]) @ fn_[q] < 1e-7))
            for k in range(1, len(ids) - 1):
                t = [ids[0], ids[k], ids[k + 1]]; (x0, y0), (x1, y1), (x2, y2) = uv[0], uv[k], uv[k + 1]
                det = (y1 - y2) * (x0 - x2) + (x2 - x1) * (y0 - y2)
                if abs(det) < 1e-6: continue
                lo = [max(0, int(min(a)) - 2) for a in ((x0, x1, x2), (y0, y1, y2))]; hi = [min(TEX, int(max(a)) + 3) for a in ((x0, x1, x2), (y0, y1, y2))]
                sl = (slice(lo[1], hi[1]), slice(lo[0], hi[0])); X, Y = gx[sl], gy[sl]
                l0 = ((y1 - y2) * (X - x2) + (x2 - x1) * (Y - y2)) / det; l1 = ((y2 - y0) * (X - x2) + (x0 - x2) * (Y - y2)) / det; l2 = 1 - l0 - l1
                m = np.minimum(np.minimum(l0, l1), l2)
                rect = (X > I["x"] - PAD) & (X < I["x"] + I["pw"] + PAD) & (Y > I["y"] - PAD) & (Y < I["y"] + I["ph"] + PAD)
                hit = rect & (np.minimum(m, 0) > best[sl]) & (m > -1.2)
                best[sl] = np.where(hit, np.minimum(m, 0), best[sl]); s.own[sl] = np.where(hit, isl, s.own[sl])
                b = np.stack([l0, l1, l2], -1); b = np.clip(b, 0, 1); b /= b.sum(-1, keepdims=True); h = hit[..., None]
                s.pos[sl] = np.where(h, b @ Pa[t], s.pos[sl]); nw = b @ N[t]
                s.nw[sl] = np.where(h, nw, s.nw[sl]); s.nor[sl] = np.where(h, nw @ Rf, s.nor[sl]); s.nf[sl] = np.where(h, fn_[q] @ Rf, s.nf[sl])
                for arr, convex in ((s.edge, True), (s.crease, False)):
                    dd = np.full(X.shape, 99.0)
                    for (ax, ay), (bx, by), cv in hard:
                        if cv != convex: continue
                        L2 = (bx - ax) ** 2 + (by - ay) ** 2 or 1e-9; w = np.clip(((X - ax) * (bx - ax) + (Y - ay) * (by - ay)) / L2, 0, 1)
                        dd = np.minimum(dd, np.hypot(X - ax - w * (bx - ax), Y - ay - w * (by - ay)))
                    arr[sl] = np.where(hit, dd, arr[sl])
        parts = np.array([i["part"] for i in s.ISL] + [""]); s.full = parts[s.own]; s.base = np.char.partition(s.full, ".")[..., 0]
        s.mat = np.full((TEX, TEX), MATS.index("gun")); s.sh = np.full((TEX, TEX), .5); s.glow = z3(); s.fix = {}
        s.lu, s.lv, s.lw, s.lh = (np.zeros((TEX, TEX)) for _ in range(4))
        for i, I in enumerate(s.ISL):
            m = s.own == i; s.lu[m], s.lv[m] = (gx - I["x"])[m], (gy - I["y"])[m]; s.lw[m], s.lh[m] = I["pw"], I["ph"]
        s.X, s.Y, s.Z = s.pos[..., 0], s.pos[..., 1], s.pos[..., 2]
        s._paint_arms(); fn(s)
        # shade -> indexed ramp with ordered dither, like a hand-indexed skin
        bayer = np.array([[0, 2], [3, 1]]) / 4 - .375; d2 = bayer[gy.astype(int) % 2, gx.astype(int) % 2]
        idx = np.clip(np.floor(np.clip(s.sh, 0, .999) * 7 + d2 * .38), 0, 6).astype(int)
        s.rgb = np.stack([RAMP[m] for m in MATS])[s.mat, idx]
        FM, FC, v = s.base == "flame", s.base == "flamecore", s.lv / np.maximum(s.lh, 1)
        for m, a, b in ((FM & (v < .36), (1, .96, .75), (1.0, .82, .36)), (FM & (v >= .36) & (v < .68), (1, .76, .16), (1.0, .40, .03)),
                        (FM & (v >= .68), (1, .42, .06), (.80, .13, .01)), (FC, (1, 1, .9), (1.0, .92, .60))):
            s.rgb[m], s.glow[m] = a, b
        s.rgb[s.own < 0] = (.10, .08, .07)

    def is_(s, *n): return np.isin(s.base, n)

    def put(s, mask, m, sh=None, add=0.0):
        s.mat[mask] = MATS.index(m)
        if sh is not None: s.sh[mask] = sh[mask] if isinstance(sh, np.ndarray) else sh
        s.sh[mask] += add

    def metal(s, mask, ramp, base=.29, wear=.50, grain=.09, light=.27, edge=.36, shine=.22, seed=0):
        """Painted steel: baked light from the top left, a streak where it catches, bright worn edges, dark creases."""
        n = s.nf * .6 + s.nor * .4; n = n / np.maximum(np.linalg.norm(n, axis=-1, keepdims=True), 1e-9); L = n @ LIGHT
        g = noise(s.pos, (95,) * 3, 21 + seed) - .5; g2 = noise(s.pos, (420,) * 3, 22 + seed) - .5
        sh = base + light * L + grain * 1.5 * g + grain * g2 + shine * np.clip((s.nor @ LIGHT - .88) / .08, 0, 1)
        worn = noise(s.pos, (75,) * 3, 23 + seed) + .20 * g2
        sh = sh + edge * (s.edge < .90) * np.where(worn > 1 - wear, 1, .45) * (.75 + .35 * L)
        sh = sh - .15 * (s.crease < 1.0) + .13 * ((worn > .84) & (g2 > .20) & (s.edge > 1.5))
        s.put(mask, ramp, sh)

    def speck(s, mask, ramp, amount, sh=.5, fr=150, seed=0, vary=.4):
        """Patches of another material (rust, bronze showing through)."""
        n = noise(s.pos, (fr,) * 3, 61 + seed) + .22 * (noise(s.pos, (fr * 3.1,) * 3, 62 + seed) - .5)
        s.put(mask & (n > 1 - amount), ramp, sh + vary * (noise(s.pos, (fr * 2,) * 3, 63 + seed) - .5))

    def _paint_arms(s):
        f, d, p, lt = s.X, s.Y, s.Z, s.nw @ LIGHT
        n1, n2 = noise(s.pos, (120,) * 3, 1) - .5, noise(s.pos, (330,) * 3, 2) - .5
        # skin: forearm with cords and veins, fingertips past the gloves
        AR0 = s.is_("arm", "uparm")
        SK = s.is_("arm", "uparm", "finger", "thumb")
        s.put(SK, "skin", .56 + .27 * lt + np.where(AR0, .04, .10) * n1 + np.where(AR0, 0, .05) * n2)
        AR = s.is_("arm")
        cord = np.abs(noise(s.pos, (55, 9, 55), 3) - .5)
        s.sh[AR & (cord < .045)] -= .13; s.sh[AR & (cord > .30)] += .05
        s.sh[AR & (np.abs(noise(s.pos, (40, 10, 40), 5) - .5) < .020) & (d > -.17)] += .07
        s.sh[AR] += (.16 * (noise(s.pos, (48, 13, 48), 4) - .5))[AR]                      # muscle
        s.sh[AR & (d > -.062)] -= .16                                                  # shade under the glove
        v = s.lv / np.maximum(s.lh, 1)
        end = np.char.endswith(s.full, ".b"); FI, TH = (s.base == "finger") & ~end, (s.base == "thumb") & ~end
        # islands are shared by all four fingers, so work from the v coordinate: glove, knuckles, nail
        back = np.where(FI, -s.nor[..., 2], 0); tb = np.where(TH, -s.nor[..., 2], 0)
        tot = .016 + sum(FINGERS["pinky"][2]); L = FINGERS["pinky"][2]
        vg = (.016 + L[0] * .56) / tot; vk1, vk2 = (.016 + L[0]) / tot, (.016 + L[0] + L[1]) / tot
        for mk, bk, g, joints in ((FI, back, vg, (vk1, vk2)), (TH, tb, (.006 + THUMB[1][0] + THUMB[1][1] * .42) / (.006 + sum(THUMB[1])), ((.006 + THUMB[1][0] + THUMB[1][1]) / (.006 + sum(THUMB[1])),))):
            s.put(mk & (v < g), "glove", .48 + .25 * lt + .20 * n1 + .10 * n2)
            s.sh[mk & (np.abs(v - g + .025) < .022)] += .16; s.sh[mk & (v >= g) & (v < g + .05)] -= .22
            for j in joints: s.sh[mk & (np.abs(v - j) < .020)] -= .13; s.sh[mk & (bk > .3) & (np.abs(v - j - .045) < .022)] += .09
            nail = mk & (bk > .75) & (v > .86) & (v < .965); s.sh[nail] = .80
        # leather: creases across the back, pale stitching, a rolled cuff
        GL = s.is_("palm", "cuff")
        fold = np.abs(np.sin((d * 260 + 26 * f * np.sign(f) + 3.0 * noise(s.pos, (60,) * 3, 6))))
        s.put(GL, "glove", .46 + .27 * lt + .22 * n1 + .12 * n2)
        s.sh[s.is_("palm") & (fold < .24)] -= .13; s.sh[s.is_("palm") & (fold > .93)] += .10
        bkp = s.is_("palm") & (s.nor[..., 2] < -.35)
        s.sh[bkp & (np.abs(d - .082 - .004 * np.cos(f * 320)) < .0035)] += .16              # knuckle line
        seam = bkp & (np.abs(f - .004) < .0016); s.sh[seam] -= .16
        s.put(bkp & (np.abs(np.abs(f - .004) - .0042) < .0012) & (np.floor(d * 420) % 2 < 1), "thread", .52 + .2 * lt)
        CU = s.base == "cuff"
        s.sh[CU & (d < -.034)] += .10; s.sh[CU & (np.abs(d + .0335) < .0022)] -= .24
        s.put(CU & (np.abs(d + .0420) < .0016) & (np.floor(s.lu / 1.5) % 2 < 1), "thread", .50 + .22 * lt)
        s.put(CU & (np.abs(np.abs(f) - .017) < .0022 + .10 * np.abs(d + .030)) & (np.abs(d + .030) < .009) & (s.nor[..., 2] < 0) & (n2 > -.12), "thread", .56)
        # jacket: heavy diagonal folds with a warm rim, as on the sprite
        SL = s.is_("sleeve", "upsleeve")
        if SL.any():
            w = noise(s.pos, (26, 34, 26), 8) * 5 + d * 105 + f * 46
            s.put(SL, "cloth", .46 + .24 * lt + .22 * np.sin(w) + .14 * n1 + .10 * n2)
            s.sh[SL & (np.sin(w) < -.80)] -= .12
            s.put(SL & (np.sin(w) > .86) & (lt > .15) & (n2 > -.05), "bronze", .58)
            s.sh[(s.base == "sleeve") & (np.abs(d + .070) < .0018)] -= .22

    # -------------------------------------------------------------- Blender objects
    def finish(s):
        for o in list(bpy.data.objects): bpy.data.objects.remove(o, do_unlink=True)
        scn = s.scn = bpy.context.scene; scn.name = s.name; scn.render.fps = FPS
        for c in list(bpy.data.collections): bpy.data.collections.remove(c)
        s.coll = bpy.data.collections.new(s.name + "_Viewmodel"); scn.collection.children.link(s.coll)
        s.prev = bpy.data.collections.new(s.name + "_Preview"); scn.collection.children.link(s.prev)
        def image(n, a):
            im = bpy.data.images.new(n, s.tex, s.tex, alpha=False); im.pixels.foreach_set(np.dstack([a, np.ones((s.tex, s.tex))]).astype(np.float32).ravel())
            im.filepath_raw = os.path.join(s.here, n.lower() + ".png"); im.file_format = "PNG"; im.save(); im.pack(); return im
        img, img_e = image(s.name + "_Color", s.rgb), image(s.name + "_Glow", s.glow)
        mt = s.material = bpy.data.materials.new(s.name + "_Mat"); mt.use_nodes = True; mt.use_backface_culling = True
        nt = mt.node_tree; bs = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
        for im, y, sock in ((img, 300, "Base Color"), (img_e, -60, "Emission Color")):
            n = nt.nodes.new("ShaderNodeTexImage"); n.image = im; n.interpolation = "Closest"; n.location = (-520, y); nt.links.new(n.outputs["Color"], bs.inputs[sock])
        bs.inputs["Emission Strength"].default_value = 6; bs.inputs["Roughness"].default_value = 1; bs.inputs["Specular IOR Level"].default_value = 0

        ad = bpy.data.armatures.new(s.name + "_Skeleton"); rig = s.rig = bpy.data.objects.new(s.name + "_Rig", ad); s.coll.objects.link(rig)
        vl = s.vl = scn.view_layers[0]; vl.objects.active = rig; rig.select_set(True)
        bpy.ops.object.mode_set(mode="EDIT")
        order = ["root"] + [n for n, *_ in s.bones] + [n for n in s.parent if n.endswith((".R", ".L"))]
        LEN = {"upper_arm": UPPER, "forearm": FORE, "hand": .09, "root": .1}
        for n in order:
            e = ad.edit_bones.new(n); e.head, e.tail = (0, 0, 0), (0, LEN.get(n[:-2], .03) if n.endswith((".R", ".L")) else .05, 0)
            e.matrix = s.bind[n]; e.use_deform = n != "root"
            if n != "root": e.parent = ad.edit_bones[s.parent[n]]
        bpy.ops.object.mode_set(mode="OBJECT")
        ad.display_type = "STICK"; rig.show_in_front = True
        s.order = order; s.rest = {b.name: b.matrix_local.copy() for b in ad.bones}
        err = max(abs(a - b) for n in order for r1, r2 in zip(s.rest[n], s.bind[n]) for a, b in zip(r1, r2))
        assert err < 1e-4, f"bind mismatch {err}"
        armparts = ("palm", "finger", "thumb", "cuff", "arm", "uparm", "sleeve", "upsleeve")
        kind = lambda isl: (lambda b: "Flash" if b in ("flame", "flamecore") else "Arms" if b in armparts else "Weapon")(s.ISL[isl]["part"].split(".")[0])
        s.meshes, s.tris = [], {}
        for k in ("Weapon", "Arms", "Flash"):
            fs = [(f, uv) for f, uv in zip(s.F, s.polys) if kind(f[2]) == k]
            if not fs: continue
            used = sorted({i for f, _ in fs for i in f[0]}); new = {i: j for j, i in enumerate(used)}
            me = bpy.data.meshes.new(f"{s.name}_{k}"); me.from_pydata([s.V[i][:] for i in used], [], [[new[i] for i in f[0]] for f, _ in fs])
            uvl = me.uv_layers.new(name="UVMap"); li = 0
            for _, uv in fs:
                for u, v in uv: uvl.data[li].uv = (u / s.tex, v / s.tex); li += 1
            me.materials.append(mt); me.update(); o = bpy.data.objects.new(f"{s.name}_{k}", me); s.coll.objects.link(o)
            for i in used:
                for b, w in s.W[i].items(): (o.vertex_groups.get(b) or o.vertex_groups.new(name=b)).add([new[i]], w, "REPLACE")
            o.parent = rig; o.modifiers.new("Armature", "ARMATURE").object = rig
            s.meshes.append(o); s.tris[k] = sum(len(p.vertices) - 2 for p in me.polygons)
        for p in rig.pose.bones: p.rotation_mode = "QUATERNION"
        rig.animation_data_create()

    # -------------------------------------------------------------- animation
    def solve(s, pose):
        """pose: W weapon matrix; R / L: (hand world matrix, fingers[, elbow pole]); local: {bone: matrix about its pivot};
        world: {bone: world matrix}; hide: bones shrunk away; flash: (size, roll). Returns local matrices for every bone."""
        M, K = {"root": Matrix(), "weapon": pose["W"]}, {}
        loc, wor, hide = pose.get("local", {}), pose.get("world", {}), set(pose.get("hide", ()))
        rr = lambda n: s.bind[s.parent[n]].inverted() @ s.bind[n]
        for n, _, p in s.bones:
            if n in wor: M[n] = wor[n]
            elif n != "weapon": M[n] = M[p] @ rr(n) @ loc.get(n, Matrix())
        for side in "RL":
            H, fp, *pole = pose[side]; up, fo = s._solve(side, H, pole=pole[0] if pole else None)
            M.update({f"upper_arm.{side}": up, f"forearm.{side}": fo, f"hand.{side}": H, **s._digits(side, H, fp)})
        for n in s.order[1:]: K[n] = rr(n).inverted() @ M[s.parent[n]].inverted() @ M[n]
        size, roll = pose.get("flash", (0, 0))
        if "muzzle" in s.parent:
            K["muzzle"] = R(roll, "Y") @ Matrix.Diagonal((max(size, HIDE),) * 3 + (1,))
        for n in hide: K[n] = K[n] @ Matrix.Diagonal((HIDE,) * 3 + (1,))
        return K

    def clip(s, name, fn, dur, loop=False, **info):
        """Bake fn(seconds) to an action. Baked keys are linear, one per frame, so three.js plays exactly this.
        after / next: the clips whose pose this one starts from and hands over to, so a chain has no cut in it."""
        if not loop: info = {"after": "Idle", "next": "Idle", **info}
        frames = round(dur * FPS); assert abs(frames - dur * FPS) < .01, f"{name}: {dur} s is not a whole number of frames"
        act = bpy.data.actions.new(f"{s.name}_{name}"); act.use_fake_user = True
        s.rig.animation_data.action = act
        data = {n: np.zeros((frames + 1, 10)) for n in s.order[1:]}
        for f in range(frames + 1):
            K = s.solve(fn((f % frames) / FPS if loop else f / FPS)); s.path.setdefault(name, []).append(s._where(K))
            for sd in s.sides: s.bend[sd] = max(s.bend[sd], (math.degrees(K[f"hand.{sd}"].col[1].to_3d().angle(Vector((0, 1, 0)))), f"{name}@{f / FPS:.2f}"))
            for n, m in K.items():
                l, q, c = m.decompose()
                if f and np.dot(q[:], data[n][f - 1][3:7]) < 0: q = -q
                data[n][f] = (*l, *q, *c)
        slot = None
        for n, a in data.items():
            for path, i0, cnt in (("location", 0, 3), ("rotation_quaternion", 3, 4), ("scale", 7, 3)):
                if path == "scale" and n.endswith((".R", ".L")): continue
                if path == "location" and n.endswith((".R", ".L")) and not n.startswith("upper_arm"): continue
                for i in range(cnt):
                    col = a[:, i0 + i]; flat = np.ptp(col) < 1e-6
                    fr = np.array([0, frames]) if flat else np.arange(frames + 1); co = np.stack([fr, col[fr]], -1).astype(np.float32)
                    fc = act.fcurve_ensure_for_datablock(s.rig, f'pose.bones["{n}"].{path}', index=i, group_name=n)
                    fc.keyframe_points.add(len(fr)); fc.keyframe_points.foreach_set("co", co.ravel())
                    fc.keyframe_points.foreach_set("interpolation", np.ones(len(fr), np.int32))        # 1: linear
                    fc.update()
        act.use_frame_range = True; act.frame_start, act.frame_end = 0, frames; act.use_cyclic = loop
        s.clips.append((act.name, frames, loop)); s.info[name] = dict(seconds=round(dur, 4), loop=loop, **info)

    def _where(s, K):
        """Where every bone but the loose props is: a point beside its pivot, so that turning counts as well."""
        M, out = {"root": Matrix()}, {}
        for n in s.order[1:]:
            M[n] = M[s.parent[n]] @ s.bind[s.parent[n]].inverted() @ s.bind[n] @ K[n]
            if n.rstrip("0123456789") not in ("case", "hull", "shell", "loader", "rounds", "muzzle"): out[n] = M[n] @ Vector((.01, .02, .02))
        return out

    def check(s):
        """No clip may stand still for .05 s or more, and every chain must meet within half a millimetre."""
        gap = lambda A, B, skip=(): max((round((A[n] - B[n]).length * 1000, 2), n) for n in A if n not in skip); bad = []
        turns = ("cylinder",)                                    # looks the same every sixth of a turn
        for n, P in s.path.items():
            i = s.info[n]
            if i["loop"]: continue
            if i["after"] and gap(P[0], s.path[i["after"]][0], turns)[0] > .5: bad.append(f"{n} starts {gap(P[0], s.path[i['after']][0], turns)} mm from {i['after']}")
            if i["next"] and gap(P[-1], s.path[i["next"]][0], turns)[0] > .5: bad.append(f"{n} ends {gap(P[-1], s.path[i['next']][0], turns)} mm from {i['next']}")
            still = 0
            for f in range(1, len(P)):
                still = still + 1 if gap(P[f], P[f - 1])[0] * FPS < 15 else 0        # millimetres a second, the pace of breathing
                if still == 3: bad.append(f"{n} freezes at {(f - 3) / FPS:.2f} s")
        print("MOTION", s.name, bad or "ok"); s.bad = bad

    # -------------------------------------------------------------- preview and export
    def stage(s):
        scn = s.scn
        wd = bpy.data.worlds.new(s.name + "_World"); wd.use_nodes = True; bg = next(n for n in wd.node_tree.nodes if n.type == "BACKGROUND")
        bg.inputs[0].default_value = (.020, .024, .040, 1); bg.inputs[1].default_value = 1.6; scn.world = wd
        def light(name, loc, aim, col, e, size):
            l = bpy.data.lights.new(f"{s.name}_{name}", "AREA"); l.color, l.energy, l.size = col, e, size
            o = bpy.data.objects.new(l.name, l); o.location = loc; o.rotation_euler = (Vector(aim) - Vector(loc)).to_track_quat("-Z", "Y").to_euler(); s.prev.objects.link(o)
        light("Key", (-.7, -.5, 1.0), (.1, .5, -.1), (1, .93, .84), 17, .5)
        light("RimWarm", (.9, .9, .5), (.1, .5, -.1), (1, .55, .22), 9, .3)
        light("RimCool", (-.9, 1.1, .1), (.1, .5, -.1), (.30, .58, 1), 7, .4)
        cam = bpy.data.objects.new(s.name + "_Camera", bpy.data.cameras.new(s.name + "_Camera")); s.prev.objects.link(cam)
        cam.rotation_euler = (math.pi / 2, 0, 0); cam.data.sensor_fit = "VERTICAL"; cam.data.angle_y = rad(VFOV); cam.data.clip_start = .01
        scn.camera = cam; scn.render.engine = "BLENDER_EEVEE"; scn.render.resolution_x, scn.render.resolution_y = 960, 540
        scn.view_settings.view_transform = "Standard"

    def export(s):
        s.check(); assert not s.bad or os.environ.get("DRAFT"), s.bad
        rig, scn, vl = s.rig, s.scn, s.vl; s.stage()
        rig["clips"] = json.dumps(s.info); rig["vertical_fov"] = VFOV
        vl.update()
        for o in vl.objects: o.select_set(o in (rig, *s.meshes))
        vl.objects.active = rig
        rig.animation_data.action = bpy.data.actions[f"{s.name}_{s.home}"]; scn.frame_set(0); vl.update()
        path = os.path.join(s.here, s.name.lower() + ".glb")
        # nodes are exported in the idle pose, so the model also looks right before a clip plays
        bpy.ops.export_scene.gltf(filepath=path, export_format="GLB", use_selection=True, export_animations=True, export_animation_mode="ACTIONS",
                                  export_yup=True, export_extras=True, export_def_bones=False, export_rest_position_armature=False, export_optimize_animation_size=True)
        with open(path, "rb") as fh: head = fh.read(20); g = json.loads(fh.read(struct.unpack("<I", head[12:16])[0]))
        assert len(g["animations"]) == len(s.clips) and len(g["meshes"]) == len(s.meshes), "GLB is missing something"
        rig.animation_data.action = bpy.data.actions[f"{s.name}_{s.home}"]; scn.frame_start, scn.frame_end = 0, 120; scn.frame_set(0)
        bpy.ops.wm.save_as_mainfile(filepath=os.path.join(s.here, s.name.lower() + ".blend"), compress=True)
        for f in (os.path.join(s.here, s.name.lower() + ".blend1"),):
            if os.path.exists(f): os.remove(f)
        print("RESULT", s.name, "tris", s.tris, sum(s.tris.values()), "bones", len(s.order), "atlas", s.rows, "scale", round(s.scale, 2), "wrist", s.bend, "KB", os.path.getsize(path) // 1024, [c[0] for c in s.clips])

    def shots(s, path, frames, cols=4, size=(480, 270), views=None):
        """Contact sheet of [(clip, seconds)] through the player's eye, or of the camera set by views[(loc, target, fov)]."""
        scn = s.scn; scn.render.resolution_x, scn.render.resolution_y = size; tiles = []
        cam = scn.camera; home = cam.matrix_world.copy()
        tmp = os.path.join(bpy.app.tempdir, "shot.png"); scn.render.filepath = tmp; scn.render.image_settings.file_format = "PNG"
        for i, (c, t) in enumerate(frames):
            s.rig.animation_data.action = bpy.data.actions[f"{s.name}_{c}"]; scn.frame_set(round(t * FPS))
            if views:
                loc, aim, fov = views[i % len(views)]; cam.location = loc; cam.rotation_euler = (Vector(aim) - Vector(loc)).to_track_quat("-Z", "Y").to_euler(); cam.data.angle_y = rad(fov)
            bpy.ops.render.render(write_still=True)
            im = bpy.data.images.load(tmp); a = np.empty(size[0] * size[1] * 4, np.float32); im.pixels.foreach_get(a); bpy.data.images.remove(im)
            tiles.append(a.reshape(size[1], size[0], 4))
        while len(tiles) % cols: tiles.append(np.zeros_like(tiles[0]))
        rows = [np.concatenate(tiles[i:i + cols], 1) for i in range(0, len(tiles), cols)][::-1]
        a = np.concatenate(rows, 0); a[..., 3] = 1; im = bpy.data.images.new("sheet", a.shape[1], a.shape[0]); im.pixels.foreach_set(a.ravel())
        im.filepath_raw = path; im.file_format = "PNG"; im.save(); bpy.data.images.remove(im)
        cam.matrix_world = home; cam.data.angle_y = rad(VFOV)

    def preview(s, frames):
        if os.environ.get("DRAFT"): return
        """preview.png beside the model: four moments through the player's eye."""
        s.shots(os.path.join(s.here, "preview.png"), frames, 2, (800, 450))
