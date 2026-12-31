"""What the human enemies share: low-poly geometry, painted atlas, skeleton, three guns and every clip.

It grew out of the player model (art/survivor/build_survivor.py): same joints, hands, submachine gun and painting.
A build script makes a Human, models and paints a body with its helpers, then calls rig(), clips() and export().
art/gangster/build_gangster.py is the shorter example. Needs Blender 5.x.

Units are metres. The character faces -Y in Blender (= +Z in glTF / three.js), origin between the feet, left is +X.

Guns are objects of their own on the bone "gun", all with the origin in the middle of the grip and the muzzle to -Y.
Every model carries all of them: show one and hide the others. A new gun only needs a pistol grip at its origin, and
for the two-handed ones something to hold at SUPPORT. art/military_guns.py and art/bolt_rifle.py are other sets, passed to Human as arms. There are two ways of holding: the plain clips are for long guns,
the ones that start with "Pistol" for handguns, left out if the set has none. Reactions and deaths suit both, the left hand lets go in them.
"""
import bpy, importlib, json, math, os, struct, sys
import numpy as np
from bpy_extras import anim_utils
from mathutils import Matrix, Quaternion, Vector

ART = os.path.dirname(os.path.abspath(__file__))
FPS = 30
TAU = 2 * math.pi
rad = math.radians
sin = lambda t, p=0, k=1: math.sin(TAU * (t * k + p))
cos = lambda t, p=0, k=1: math.cos(TAU * (t * k + p))
mix = lambda a, b, t: a + (b - a) * t
smooth = lambda t: (lambda c: c * c * (3 - 2 * c))(max(0, min(1, t)))

J = {  # joints of the left side (+X): the player's, with a man's shoulders
    "hips": (0, .005, .95), "spine": (0, .010, 1.045), "chest": (0, .012, 1.175),
    "neck": (0, .015, 1.425), "head": (0, -.005, 1.510), "headtop": (0, -.005, 1.730),
    "clav": (.025, .010, 1.395), "shoulder": (.176, .008, 1.372), "elbow": (.326, .016, 1.150),
    "wrist": (.454, -.020, .955), "knuckle": (.500, -.032, .883), "fingertip": (.538, -.042, .797),
    "hip": (.094, .004, .92), "knee": (.112, -.012, .505), "ankle": (.120, .022, .095), "toe": (.142, -.125, .04),
}
J = {k: Vector(v) for k, v in J.items()}
DZ = -.018               # heads are authored at the possessed's height, then lowered onto this neck
BAR = {"R": (.0720, .0330), "L": (.0720, .0400)}       # closed fists wrap a bar this far along and out of the palm

# ------------------------------------------------------------------ guns: bore height, muzzle and what the left hand holds
BORE = .080
SUPPORT = Vector((0, -.230, .060))                       # on every long gun
PISTOL_SUPPORT = Vector((.020, -.026, -.016))            # the left hand closes over the right one
MUZZLES = {"Smg": (0, -.362, BORE), "Shotgun": (0, -.470, BORE), "Revolver": (0, -.205, .062)}
PUMP = .075                                              # travel of the shotgun's fore-end

hexc = lambda s: np.array([tuple(int(c[i:i + 2], 16) / 255 for i in (0, 2, 4)) for c in s.split()])
RAMP = {  # seven shades each, dark to light
    "skin": hexc("2e140c 5a2b1a 8a4a2c b46a40 d28a58 e8a878 f9cda2"),
    "tan": hexc("24100a 47210f 6f3a20 955432 b57146 cf915f e6b487"),
    "brown": hexc("170a06 2f170d 4a2716 673a22 845032 a06a46 bd8a62"),
    "white": hexc("3c3a40 636168 8d8b90 b2b0b2 d0cecb e7e5df fbfaf4"),
    "web": hexc("0a0a0b 161617 232324 333233 474544 615d5a 86807a"),
    "boot": hexc("0a0706 18100c 281b14 3c2a1f 54402f 755b45 a08466"),
    "rubber": hexc("0b0808 17110f 241b18 342823 463730 5a4940 716052"),
    "gun": hexc("0b0b0e 17181d 25272e 383b45 535762 797d88 b3b5bb"),
    "steel": hexc("25262b 41444b 62666e 858a91 a9adb1 cccfd0 eef0ee"),
    "rust": hexc("1c0c06 3a190b 5f2a10 8a4117 ad5a22 c87a3a dda468"),
    "wood": hexc("1a0c06 361a0c 562c15 784121 995a32 b97a4c d6a072"),
    "hair": hexc("060404 0d0806 17100c 231913 33251c 4a382b 66503f"),
}


# ------------------------------------------------------------------ geometry and painting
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


def body_ring(z, w, front, back, segs=10, power=.8):
    """Level ring round the body, seam at the back. z can be a function of the angle: 0 behind, pi in front, left in between."""
    out = []
    for k in range(segs):
        a = math.pi + TAU * k / segs
        ca, sa = (math.copysign(abs(v) ** power, v) for v in (math.cos(a), math.sin(a)))
        out.append(Vector((w * sa, (front if ca > 0 else back) * abs(ca), z(ca, sa) if callable(z) else z)))
    return out


class Shape:
    """Lofted parts that share one atlas. Every part paints by its position in space, so seams never show."""

    def __init__(self, width, height=None, ramps=None):
        self.tw, self.th = width, height or width
        self.V, self.W, self.F, self.ISL = [], [], [], []      # points, bone weights, (point ids, texel uvs, island), islands
        self.ramps = {**RAMP, **(ramps or {})}

    def ring(self, pts, weights):
        i0 = len(self.V)
        for k, p in enumerate(pts):
            self.V.append(Vector(p)); self.W.append(dict(weights[k] if isinstance(weights, list) else weights))
        return list(range(i0, len(self.V)))

    def island(self, part, w, h):
        self.ISL.append(dict(part=part, w=max(2, math.ceil(w)), h=max(2, math.ceil(h))))
        return len(self.ISL) - 1

    def face(self, ids, uvs, isl, outward_from):
        a, b, c = (self.V[i] for i in ids[:3])
        n = (b - a).cross(c - a)
        if len(ids) == 4: n += (c - a).cross(self.V[ids[3]] - a)
        mid = sum((self.V[i] for i in ids), Vector()) / len(ids)
        if n.dot(mid - outward_from) < 0: ids, uvs = ids[::-1], uvs[::-1]
        self.F.append((ids, uvs, isl))

    def cap(self, ids, part, density, inside, share=None):
        pts = [self.V[i] for i in ids]
        c = sum(pts, Vector()) / len(pts)
        n = Vector()
        for i in range(len(pts)): n += (pts[i] - c).cross(pts[(i + 1) % len(pts)] - c)
        n.normalize()
        ref = Vector((1, 0, 0)) if abs(n.x) < .8 else Vector((0, 1, 0))
        e1 = (ref - n * ref.dot(n)).normalized(); e2 = n.cross(e1)
        uv = [((p - c).dot(e1) * density, (p - c).dot(e2) * density) for p in pts]
        mu, mv = min(u for u, _ in uv), min(v for _, v in uv)
        uv = [(u - mu, v - mv) for u, v in uv]
        if share is None: isl = self.island(part, max(u for u, _ in uv), max(v for _, v in uv))
        else:
            isl = share; fit = [self.ISL[isl][k] / max(max(p[j] for p in uv), 1e-6) for j, k in enumerate("wh")]
            uv = [(u * fit[0], v * fit[1]) for u, v in uv]
        for i in range(1, len(ids) - 1):       # a fan from one corner needs no extra point
            self.face([ids[0], ids[i], ids[i + 1]], [uv[0], uv[i], uv[i + 1]], isl, inside)

    def loft(self, part, rings, weights, density=105, caps=(False, False), share=None, inward=None):
        """Skin a list of equally sized rings, the UV seam at point 0. share: islands (side, first cap, last cap) to reuse.
        inward: for rings whose centre is no guide to what is outside, such as a hood that turns in on itself. All faces follow the
        ring order, and the band with this number, which does face away from its centre, says which way round."""
        share = share or (None,) * 3
        n = len(rings[0])
        ids = [self.ring(r, w) for r, w in zip(rings, weights)]
        ctr = [sum((Vector(p) for p in r), Vector()) / n for r in rings]
        us, vs = [0.0], [0.0]
        for k in range(n):
            us.append(us[-1] + density * sum((Vector(r[(k + 1) % n]) - Vector(r[k])).length for r in rings) / len(rings))
        for j in range(len(rings) - 1):
            vs.append(vs[-1] + density * sum((Vector(rings[j + 1][k]) - Vector(rings[j][k])).length for k in range(n)) / n)
        isl = self.island(part, us[-1], vs[-1]) if share[0] is None else share[0]
        su, sv = self.ISL[isl]["w"] / us[-1], self.ISL[isl]["h"] / vs[-1]
        flip = False
        if inward is not None:
            a, b, d = Vector(rings[inward][0]), Vector(rings[inward][1]), Vector(rings[inward + 1][0])
            flip = (b - a).cross(d - a).dot(a - ctr[inward]) < 0
        for j in range(len(rings) - 1):
            for k in range(n):
                k2 = (k + 1) % n
                quad = [ids[j][k], ids[j][k2], ids[j + 1][k2], ids[j + 1][k]]
                uv = [(us[k] * su, vs[j] * sv), (us[k + 1] * su, vs[j] * sv), (us[k + 1] * su, vs[j + 1] * sv), (us[k] * su, vs[j + 1] * sv)]
                if inward is not None: self.F.append((quad[::-1], uv[::-1], isl) if flip else (quad, uv, isl))
                else: self.face(quad, uv, isl, (ctr[j] + ctr[j + 1]) / 2)
        mid = sum(ctr, Vector()) / len(ctr)
        if caps[0]: self.cap(ids[0], part, density, mid, share[1])
        if caps[1]: self.cap(ids[-1], part, density, mid, share[2])
        return ids

    def tube(self, part, centers, radii, weights, segs=6, ref=(0, -1, 0), power=1.0, **kw):
        """Loft along a path; radii are (towards ref, sideways)."""
        cs = [Vector(c) for c in centers]
        rings = []
        for i, c in enumerate(cs):
            t = (cs[min(i + 1, len(cs) - 1)] - cs[max(i - 1, 0)]).normalized()
            f = Vector(ref); f = (f - t * f.dot(t)).normalized(); s = t.cross(f)
            ra, rb = radii[i]
            ring = []
            for k in range(segs):
                a = math.pi + TAU * (k + (.5 if segs == 4 else 0)) / segs
                ca, sa = (math.copysign(abs(v) ** power, v) for v in (math.cos(a), math.sin(a)))
                ring.append(c + f * ra * ca + s * rb * sa)
            rings.append(ring)
        return self.loft(part, rings, weights, **kw)

    def box(self, part, c, hx, hy, hz, weights, density=105, share=None):
        c, hx, hy, hz = (Vector(v) for v in (c, hx, hy, hz))
        ring = lambda k: [c + hy + hx + hz * k, c + hy - hx + hz * k, c - hy - hx + hz * k, c - hy + hx + hz * k]
        self.loft(part, [ring(1), ring(-1)], [weights] * 2, density=density, caps=(True, True), share=share)

    def ribbon(self, part, pts, normals, widths, weights, thick=.006, density=100):
        """A flat strip of cloth or webbing through pts, lying against `normals`."""
        pts = [Vector(p) for p in pts]; rings = []
        for i, p in enumerate(pts):
            t = (pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)]).normalized()
            n = Vector(normals[i]); n = (n - t * n.dot(t)).normalized(); w = t.cross(n) * widths[i]
            rings.append([p + w, p + n * thick + w * .8, p + n * thick - w * .8, p - w])
        self.loft(part, rings, weights, density=density, caps=(False, True))

    # parts of guns, along Y
    def disc(self, part, ys_rs, segs=8, x=0, z=0, density=95, caps=(False, False)):
        self.loft(part, [[Vector((x + r * math.sin(TAU * k / segs), y, z - r * math.cos(TAU * k / segs))) for k in range(segs)] for y, r in ys_rs],
                  [{}] * len(ys_rs), density=density, caps=caps)

    def rod(self, part, pts, r, segs=6, density=90, caps=(True, True), flat=1):
        self.tube(part, pts, [(v, v * flat) for v in (r if isinstance(r, tuple) else (r,) * len(pts))], [{}] * len(pts), segs=segs, ref=(.13, -.41, .90), density=density, caps=caps)

    def slab(self, part, rows, density=105, caps=(True, True)):
        """Chamfered bar: rows of (y, bottom, top, half width)."""
        self.loft(part, [[Vector(p) for p in ((w * .5, y, a), (w, y, a + c), (w, y, b - c), (w * .5, y, b), (-w * .5, y, b), (-w, y, b - c), (-w, y, a + c), (-w * .5, y, a))]
                         for y, a, b, w in rows for c in ((b - a) * .28,)], [{}] * len(rows), density=density, caps=caps)

    # ---------------------------------------------------------------- atlas
    def unwrap(self):
        """Pack the islands and find out which point of the body every texel shows."""
        pad = 1; x = y = shelf = 0
        for isl in sorted(self.ISL, key=lambda i: (-i["h"], -i["w"])):
            w, h = isl["w"] + 2 * pad, isl["h"] + 2 * pad
            if x + w > self.tw: x, y, shelf = 0, y + shelf, 0
            isl["x"], isl["y"] = x + pad, y + pad
            x += w; shelf = max(shelf, h)
        self.rows = y + shelf
        assert self.rows <= self.th, f"atlas overflow: {self.rows} of {self.th} rows"
        tw, th, V = self.tw, self.th, np.array([v[:] for v in self.V])
        N, tris = np.zeros_like(V), []
        for ids, uvs, isl in self.F:
            I = self.ISL[isl]; uv = [(u + I["x"], v + I["y"]) for u, v in uvs]
            for k in range(1, len(ids) - 1):
                t = (ids[0], ids[k], ids[k + 1])
                N[list(t)] += np.cross(V[t[1]] - V[t[0]], V[t[2]] - V[t[0]])
                tris.append((t, (uv[0], uv[k], uv[k + 1]), isl))
        N /= np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-9)
        pos, nor = np.zeros((th, tw, 3)), np.zeros((th, tw, 3))
        own, best = np.full((th, tw), -1), np.full((th, tw), -1e9)
        gx, gy = np.meshgrid(np.arange(tw) + .5, np.arange(th) + .5)
        for t, uv, isl in tris:
            (x0, y0), (x1, y1), (x2, y2) = uv
            det = (y1 - y2) * (x0 - x2) + (x2 - x1) * (y0 - y2)
            if abs(det) < 1e-6: continue
            lo = [max(0, int(min(a)) - 2) for a in ((x0, x1, x2), (y0, y1, y2))]
            hi = [min(m, int(max(a)) + 3) for a, m in (((x0, x1, x2), tw), ((y0, y1, y2), th))]
            sl = (slice(lo[1], hi[1]), slice(lo[0], hi[0]))
            X, Y = gx[sl], gy[sl]
            l0 = ((y1 - y2) * (X - x2) + (x2 - x1) * (Y - y2)) / det
            l1 = ((y2 - y0) * (X - x2) + (x0 - x2) * (Y - y2)) / det
            l2 = 1 - l0 - l1
            q = np.minimum(np.minimum(l0, l1), l2)          # inside > 0; a slight bleed fills the padding
            I = self.ISL[isl]
            rect = (X > I["x"] - pad) & (X < I["x"] + I["w"] + pad) & (Y > I["y"] - pad) & (Y < I["y"] + I["h"] + pad)
            hit = rect & (np.minimum(q, 0) > best[sl]) & (q > -.9)
            best[sl] = np.where(hit, np.minimum(q, 0), best[sl]); own[sl] = np.where(hit, isl, own[sl])
            b = np.stack([l0, l1, l2], -1)
            pos[sl] = np.where(hit[..., None], b @ V[list(t)], pos[sl]); nor[sl] = np.where(hit[..., None], b @ N[list(t)], nor[sl])
        self.pos, self.nor, self.own = pos, nor, own
        self.full = np.array([i["part"] for i in self.ISL] + [""])[own]
        self.base = np.char.partition(self.full, ".")[..., 0]
        self.X, self.Y, self.Z = (pos[..., i] for i in range(3))
        self.nx, self.ny, self.nz = (nor[..., i] for i in range(3))
        self.gx, self.gy = gx, gy
        self.lu, self.lv, self.lw, self.lh = np.zeros((th, tw)), np.zeros((th, tw)), np.ones((th, tw)), np.ones((th, tw))
        for i, I in enumerate(self.ISL):       # texel coordinates inside the island
            m = own == i
            self.lu[m], self.lv[m], self.lw[m], self.lh[m] = (gx - I["x"])[m], (gy - I["y"])[m], I["w"], I["h"]
        self.to_end = self.lh - self.lv

    def start(self, material):
        """A blank coat of paint: one material, lit a little from above and in front, slightly dirty."""
        self.names = list(self.ramps)
        self.mat = np.full(self.own.shape, self.names.index(material))
        self.sh = .50 + .16 * self.nz - .08 * self.ny + .30 * (noise(self.pos, (38,) * 3, 1) - .5) + .16 * (noise(self.pos, (90,) * 3, 2) - .5)
        self.flat, self.glow = {}, np.zeros((*self.own.shape, 3))

    def is_(self, *names): return np.isin(self.base, names)

    def put(self, mask, m, s=None, add=0.0):
        """Paint a mask with a material; s: its shade 0..1, as a number or one per texel."""
        self.mat[mask] = self.names.index(m)
        if s is not None: self.sh[mask] = (s[mask] if isinstance(s, np.ndarray) else s)
        self.sh[mask] += add

    def color(self):
        """Shade to indexed ramp with ordered dither, like a hand-indexed skin."""
        bayer = np.array([[0, 2], [3, 1]]) / 4 - .375
        d2 = bayer[self.gy.astype(int) % 2, self.gx.astype(int) % 2]
        idx = np.clip(np.floor(np.clip(self.sh, 0, .999) * 7 + d2 * .55), 0, 6).astype(int)
        return np.stack([self.ramps[m] for m in self.names])[self.mat, idx]


def build_guns():
    """The three guns and a muzzle flash, in one small atlas. Parts are named <gun><part>."""
    g = Shape(256, 64)
    # --- compact 9 mm submachine gun, the player's
    g.slab("smgbody", [(.138, .040, .100, .014), (.130, .030, .108, .019), (.106, .030, .108, .019), (.104, .044, .108, .017), (-.128, .044, .108, .017), (-.134, .050, .102, .014)])
    g.slab("smglower", [(.056, .024, .050, .013), (-.040, .024, .050, .013), (-.052, .020, .050, .014), (-.112, .014, .050, .014)])
    g.slab("smgguard", [(-.130, .042, .092, .019), (-.140, .036, .094, .025), (-.272, .038, .094, .024), (-.282, .046, .090, .017)])
    g.rod("smggrip", [(0, -.016, .040), (0, -.002, .000), (0, .022, -.078)], .0185, flat=.80)
    g.rod("smgmetal", [(0, -.018, .022), (0, -.030, -.004), (0, -.054, -.004), (0, -.062, .022)], .0035, segs=4)
    g.loft("smgmag", [[Vector((x, y + o, z)) for x, y in ((.011, .019), (.011, -.019), (-.011, -.019), (-.011, .019))] for z, o in ((.030, -.090), (-.030, -.096), (-.090, -.110), (-.145, -.132))],
           [{}] * 4, density=100, caps=(False, True))
    g.disc("smgmetal", [(-.272, .0085), (-.320, .0085), (-.322, .0125), (-.362, .0125)], segs=7, z=BORE, caps=(False, True))
    g.box("smgmetal", (0, -.302, .110), (.004, 0, 0), (0, .006, 0), (0, 0, .022), {}, density=90)
    g.box("smgmetal", (0, .060, .116), (.010, 0, 0), (0, .010, 0), (0, 0, .009), {}, density=90)
    # --- sawn-off pump shotgun: a taped pistol grip where the stock was. The fore-end is its own object and slides
    g.slab("shotbody", [(.050, .034, .084, .015), (.036, .026, .098, .021), (-.120, .026, .098, .021), (-.128, .034, .094, .018)])
    g.rod("shotgrip", [(0, .022, .056), (0, .006, .020), (0, .012, -.028), (0, .036, -.092)], (.021, .0215, .0195, .023), flat=.78)
    g.rod("shotmetal", [(0, -.020, .028), (0, -.032, .000), (0, -.062, .000), (0, -.072, .028)], .0035, segs=4)
    g.disc("shotmetal", [(-.124, .0135), (-.470, .0135)], segs=7, z=BORE, caps=(False, True))
    g.disc("shotmetal", [(-.124, .0125), (-.408, .0125), (-.418, .0070)], segs=7, z=.046, caps=(False, True))
    g.box("shotmetal", (0, -.392, .062), (.012, 0, 0), (0, .009, 0), (0, 0, .024), {}, density=90)
    g.box("shotbead", (0, -.458, .096), (.003, 0, 0), (0, .004, 0), (0, 0, .004), {}, density=110)
    fore = [(-.158, .017), (-.162, .023)] + [(-.170 - .024 * i - d, r) for i in range(5) for d, r in ((0, .0225), (.012, .0262))] + [(-.300, .023), (-.304, .017)]
    g.disc("pumpwood", fore, segs=7, z=.049, density=100, caps=(True, True))
    # --- .38 revolver
    g.slab("revframe", [(.018, .036, .070, .009), (.010, .012, .084, .011), (-.012, .012, .088, .011), (-.080, .018, .084, .011), (-.086, .026, .078, .010)])
    g.disc("revdrum", [(-.018, .017), (-.022, .0215), (-.064, .0215), (-.068, .018)], segs=8, z=.052, caps=(True, True))
    g.disc("revmetal", [(-.084, .0125), (-.200, .0115), (-.205, .0100)], segs=7, z=.062, caps=(False, True))
    g.disc("revmetal", [(-.084, .0070), (-.150, .0060)], segs=5, z=.040, caps=(False, True))
    g.box("revsight", (0, -.194, .078), (.0025, 0, 0), (0, .007, 0), (0, 0, .006), {}, density=110)
    g.box("revmetal", (0, .020, .086), (.005, 0, 0), (0, .010, -.004), (0, .004, .010), {}, density=90)
    g.rod("revmetal", [(0, -.016, .014), (0, -.022, -.006), (0, -.044, -.006), (0, -.054, .016)], .0032, segs=4)
    g.rod("revgrip", [(0, .006, .034), (0, .003, .004), (0, .014, -.036), (0, .034, -.076)], (.017, .0175, .0170, .021), flat=.80)
    flash_shape(g)

    g.unwrap(); g.start("gun")
    is_, put, X, Y, Z, sh = g.is_, g.put, g.X, g.Y, g.Z, g.sh
    wear = .22 * (noise(g.pos, (42,) * 3, 21) - .5) + .12 * (noise(g.pos, (110,) * 3, 22) - .5)
    put(g.own >= 0, "gun", .46 + .22 * g.nz + wear)
    body = is_("smgbody", "shotbody", "revframe")
    sh[body & (np.abs(np.abs(g.nz) - .7) < .25)] += .10
    sh[(g.base == "smgbody") & ((np.abs(Z - .092) < .003) | (np.abs(Y - .105) < .004))] -= .22
    put((g.base == "smgbody") & (g.nx < -.5) & (np.abs(Z - .080) < .008) & (Y < -.040) & (Y > -.095), "gun", .10)
    put((g.base == "shotbody") & (g.nx < -.5) & (np.abs(Z - .074) < .009) & (Y < -.030) & (Y > -.092), "gun", .08)
    sh[(g.base == "shotbody") & (np.abs(Z - .052) < .003)] -= .20
    put(is_("shotbody", "shotmetal", "smgbody", "revmetal") & (noise(g.pos, (50,) * 3, 23) > .87), "rust", .46)
    sh[is_("smgguard") & (np.floor(Y / .012) % 2 < 1) & (np.abs(g.nx) > .4)] -= .18
    put(is_("smggrip"), "web", .40 + .16 * g.nz + .14 * (np.floor(Z / .008) % 2))
    sh[is_("smgmag") & (g.to_end < 2)] += .16
    put(is_("shotgrip"), "web", .56 + .14 * g.nz + .20 * (np.floor((Z + .35 * Y) / .013) % 2))           # wound with tape
    put(is_("pumpwood"), "wood", .56 + .20 * g.nz + .16 * (noise(g.pos, (70, 14, 70), 31) - .5) - .22 * (np.floor((-Y - .170) / .012) % 2 < 1))
    put(is_("revgrip"), "wood", .50 + .16 * g.nz + .18 * (noise(g.pos, (70, 70, 14), 32) - .5))
    put(is_("shotbead"), "steel", .85); put(is_("revsight"), "rust", .72)
    sh[is_("revdrum") & (np.floor(np.arctan2(X, Z - .052) / .52) % 2 < 1)] -= .20
    sh[is_("revframe", "revmetal", "revdrum")] += .06
    flash_paint(g)
    return g


def flash_shape(g):
    """A muzzle flash at its own origin."""
    rng = np.random.default_rng(23)
    for i in range(9):
        a = 2.4 * i; lean = (.25, .80, 1.35)[i % 3]; L = (.20, .14, .11)[i % 3] * rng.uniform(.85, 1.15); F0 = Vector((0, -1, 0))
        n = (F0 * math.cos(lean) + Vector((math.cos(a), 0, math.sin(a))) * math.sin(lean)).normalized()
        g.tube("flame", [n * .008, n * L * .38, n * L], [(.018, .018), (.014, .014), (.0008, .0008)], [{}] * 3, segs=3, ref=(.31, .22, .92), density=70, share=(g.flame, None, None) if i else None)
        if not i: g.flame = len(g.ISL) - 1
    g.tube("flamecore", [(0, y, 0) for y in (0, -.020, -.055, -.090)], [(.018, .018), (.032, .032), (.026, .026), (.008, .008)], [{}] * 4, ref=(0, 0, 1), density=80, caps=(True, True))


def flash_paint(g):
    """Turn the paint into colours, with the flash on top: it is the only part that glows by itself."""
    is_ = g.is_
    rgb = g.color()
    FM, FC = is_("flame"), is_("flamecore"); v = g.lv / g.lh
    for m, a, b in ((FM & (v < .36), (1, .96, .75), (1.0, .82, .36)), (FM & (v >= .36) & (v < .70), (1, .76, .16), (1.0, .40, .03)),
                    (FM & (v >= .70), (1, .42, .06), (.80, .13, .01)), (FC, (1, 1, .9), (1.0, .92, .60))):
        rgb[m], g.glow[m] = a, b
    g.rgb = rgb


GUN_PARTS = {"GunSmg": ("smg", "gun"), "GunShotgun": ("shot", "gun"), "GunShotgunPump": ("pump", "pump"), "GunRevolver": ("rev", "gun"), "Flash": ("flame", "muzzle")}
# A set of guns. first: the muzzle of this one is where the flash rests. long: the one that has to fit on the floor when he falls,
# and ends: the points of it that would dip into the floor. hand: held in both hands like a pistol. fire: the clips it needs.
CIVIL = dict(build=build_guns, parts=GUN_PARTS, muzzles=MUZZLES, first="Smg", long="GunShotgun", hand=("Revolver",), fire=("FireAuto", "FirePump", "PistolFire"),
             ends=((0, .036, -.095), (0, -.470, .095), (0, -.420, .032)))

# ------------------------------------------------------------------ poses, as flat tuples so clips can blend them
#       hips x, y, z,  rx, ry, rz | spine x,z | chest x,z | head x,z | gun x, y, z, pitch, yaw
POSES = {
    "ready": (0, .005, -.040, 4, 0, -12, 4, -5, 5, -7, -8, 21, -.085, -.290, 1.125, -20, 20),
    "aim": (0, -.010, -.060, 6, 0, -14, 6, -7, 8, -9, -14, 28, -.075, -.335, 1.300, 0, 0),
    "carry": (0, 0, -.070, 13, 0, 0, 7, 0, 8, 0, -22, 0, -.115, -.290, 1.140, -8, 46),
    "hide": (0, .070, -.455, 16, 0, -10, 14, -4, 12, -5, -30, 16, -.095, -.300, .770, 34, 30),
    "sneak": (0, .020, -.300, 20, 0, -8, 14, -4, 12, -5, -36, 15, -.090, -.360, .930, -6, 18),
    "pistol_ready": (0, .005, -.040, 4, 0, -6, 4, -2, 5, -3, -8, 10, -.045, -.310, 1.050, -36, 8),
    "pistol_aim": (0, -.010, -.060, 6, 0, -8, 6, -4, 8, -5, -14, 17, -.035, -.465, 1.385, 0, 0),
    "pistol_carry": (0, 0, -.070, 13, 0, 0, 7, 0, 8, 0, -22, 0, -.215, -.245, 1.090, 10, 10),
    "pistol_hide": (0, .070, -.455, 16, 0, -6, 14, -2, 12, -3, -30, 10, -.050, -.300, .800, 38, 6),
    "pistol_sneak": (0, .020, -.300, 20, 0, -6, 14, -2, 12, -3, -36, 10, -.045, -.400, .880, -22, 6),
}


def frame(d, side):
    z = d.normalized(); x = (side - z * side.dot(z)).normalized(); y = z.cross(x)
    return Matrix((x, y, z)).transposed()


def hand_axes(s):
    """Rest frame of a hand as columns: wrist to knuckles, thumb side, out of the palm."""
    m = 1 if s == "L" else -1
    d = (J["knuckle"] - J["wrist"]).normalized(); d = Vector((d.x * m, d.y, d.z))
    f = Vector((0, -1, 0)); f = (f - d * f.dot(d)).normalized()
    return Matrix((d, f, d.cross(f) * m)).transposed()


_tilt = rad(16)                                           # pistol grips lean
GUN_HAND = Matrix(((0, 0, 1), (-math.cos(_tilt), -math.sin(_tilt), 0), (-math.sin(_tilt), math.cos(_tilt), 0)))      # right hand in gun space
_a, _r = rad(50), rad(-14)                                # left palm under the fore-end, turned a little towards it
SUP_HAND = Matrix.Rotation(_r, 3, "Y") @ Matrix(((-math.cos(_a), math.sin(_a), 0), (-math.sin(_a), -math.cos(_a), 0), (0, 0, 1)))
_d = Vector((-.42, -.86, -.28)).normalized(); _f = Vector((0, -.25, 1)); _f = (_f - _d * _f.dot(_d)).normalized()
PISTOL_HAND = Matrix((_d, _f, _d.cross(_f))).transposed()
GRIP_R = Vector((-J["wrist"].x, J["wrist"].y, J["wrist"].z)) + hand_axes("R") @ Vector((BAR["R"][0], 0, BAR["R"][1]))
GUN0 = Matrix.Translation(GRIP_R) @ (hand_axes("R") @ GUN_HAND.transposed()).to_4x4()


class Human:
    def __init__(self, name, here, ramps=None, poses=None, feet=((.020, -.150), (-.045, .140)), gun="GunSmg", arms=CIVIL):
        """name: prefix of everything it makes. poses: changes to POSES that give him his bearing.
        feet: where he stands, metres from the rest pose (left, right). gun: the one shown at first. arms: the set of guns he carries."""
        self.name, self.here, self.gun, self.arms = name, here, gun, arms
        self.muzzle = Vector(arms["muzzles"][arms["first"]])
        self.poses = {**POSES, **(poses or {})}
        self.feet = tuple((J["ankle"].x * m + dx, J["ankle"].y + dy, J["ankle"].z) for m, (dx, dy) in zip((1, -1), feet))
        self.shape = Shape(256, ramps=ramps)
        self.stats = dict(over=0.0, wrist=0.0, twist=0.0)          # worst stretch and wrist angles, reported by the build
        self.clean()

    def clean(self):
        old = bpy.data.scenes.get(self.name)
        if old:
            for o in list(old.collection.all_objects): bpy.data.objects.remove(o, do_unlink=True)
            for c in list(old.collection.children_recursive): bpy.data.collections.remove(c)
            if len(bpy.data.scenes) == 1: bpy.data.scenes.new("Scene")
            bpy.data.scenes.remove(old)
        for coll in (bpy.data.meshes, bpy.data.armatures, bpy.data.materials, bpy.data.images, bpy.data.actions, bpy.data.lights, bpy.data.cameras, bpy.data.worlds):
            for d in list(coll):
                if d.name.startswith(self.name + "_"): coll.remove(d)

    # ---------------------------------------------------------------- parts of the body
    def head(self, density=250):
        g = self.shape; ang = [180, -140, -100, -60, -28, 0, 28, 60, 100, 140]; mid = -.005

        def ring(z, w, front, back, nose=0, socket=0):
            pts = []
            for d in ang:
                a = rad(d); r = (mid - front) if abs(d) < 90 else (back - mid)
                y = mid - r * (abs(math.cos(a)) ** .75) * math.copysign(1, math.cos(a))
                if d == 0: y -= nose
                if abs(d) == 28: y += socket
                pts.append(Vector((w * math.copysign(abs(math.sin(a)) ** .85, math.sin(a)), y, z + DZ)))
            return pts
        jaw = lambda f: [{"jaw": f, "head": 1 - f} if abs(d) <= 60 else {"head": 1} for d in ang]
        rings = [ring(1.508, .036, -.078, .036), ring(1.518, .048, -.101, .050, nose=.003), ring(1.538, .061, -.103, .066, nose=.003),
                 ring(1.553, .067, -.103, .076, nose=.003), ring(1.571, .072, -.103, .084, nose=.004), ring(1.588, .075, -.103, .090, nose=.018),
                 ring(1.624, .077, -.103, .096, nose=.008, socket=.008), ring(1.645, .078, -.109, .100, nose=.002), ring(1.690, .075, -.097, .102), ring(1.727, .052, -.058, .080)]
        g.loft("head", rings, [jaw(1), jaw(1), jaw(1), jaw(.45)] + [{"head": 1}] * 6, density=density, caps=(True, True))

    def neck(self):
        self.shape.tube("neck", [(0, .018, 1.400), (0, .012, 1.455), (0, .002, 1.535)], [(.058, .066), (.050, .052), (.050, .050)],
                        [{"chest": .8, "neck": .2}, {"neck": 1}, {"head": 1}], segs=8, density=100)

    def sides(self):
        """For left and right: suffix, mirror sign, a function that mirrors a point, and one that finds a point between two joints."""
        for sfx, m in ((".L", 1), (".R", -1)):
            S = lambda p, m=m: Vector((p[0] * m, p[1], p[2]))
            yield sfx, m, S, lambda a, b, t, S=S: S(J[a]).lerp(S(J[b]), t)

    def hand(self, sfx, share):
        """A fist closed round a grip."""
        g = self.shape; m = 1 if sfx == ".L" else -1; fo, ha, fi = "forearm" + sfx, "hand" + sfx, "fingers" + sfx
        W0 = J["wrist"]; HM = hand_axes(sfx[1])
        H_ = lambda d, f, p: Vector((W0.x * m, W0.y, W0.z)) + HM @ Vector((d, f, p))
        ring = lambda d, f0, f1, p0, p1: [H_(d, f0, p) if k else H_(d, f1, p) for k, p in ((1, p0), (0, p0), (0, p1), (1, p1))]
        g.loft("palm" + sfx, [ring(-.012, -.027, .027, -.022, .022), ring(.030, -.041, .040, -.026, .016), ring(.072, -.044, .042, -.025, .016), ring(.088, -.042, .038, -.013, .018)],
               [{fo: .4, ha: .6}, {ha: 1}, {ha: 1}, {ha: 1}], density=105, caps=(False, True))
        for i in range(4):
            o, L = (.031, .010, -.011, -.032)[i], (1, 1.03, 1, .94)[i]
            path = [(.077, -.012), (.101 * L, .012), (.097, .046), (.063, .058), (.051, .045)] if m < 0 else [(.077, -.012), (.106 * L, .012), (.108, .048), (.084, .072), (.066, .070)]
            rr = [(.0100, .0112)] * 4 + [(.0068, .0088)]
            rings = []
            for j, (d_, p_) in enumerate(path):
                a, b = path[max(j - 1, 0)], path[min(j + 1, 4)]
                t = Vector((b[0] - a[0], b[1] - a[1])).normalized(); n = Vector((t.y, -t.x))
                rings.append([H_(d_ + n.x * rr[j][0] * u, o + rr[j][1] * w, p_ + n.y * rr[j][0] * u) for u, w in ((1, 1), (1, -1), (-1, -1), (-1, 1))])
            g.loft("finger" + sfx, rings, [{ha: 1}] + [{fi: 1}] * 4, density=88, caps=(False, True), share=share)
        tp = [(.014, .037, .007), (.043, .052, .024), (.076, .046, .050), (.088, .028, .064)] if m < 0 else [(.014, .037, .010), (.036, .056, .034), (.058, .058, .062), (.072, .050, .080)]
        g.tube("thumb" + sfx, [H_(*p) for p in tp], [(.0140, .0140), (.0130, .0130), (.0115, .0115), (.007, .008)], [{ha: 1}] * 4, segs=4, ref=HM.col[2], density=90, caps=(False, True))

    def finger_islands(self): return [self.shape.island("finger", 9, 17), None, self.shape.island("finger", 2, 2)]

    def shoe(self, sfx, m, k=1.0):
        """The upper from the ankle down, and the sole. k scales its bulk: 1 is the player's boot."""
        g = self.shape; ft = "foot" + sfx; A0 = J["ankle"]; yaw = Matrix.Rotation(rad(8 * m), 3, "Z")
        R = lambda x, y, z: Vector((A0.x * m, A0.y, 0)) + yaw @ Vector((x * m, y, z))
        g.tube("shoe" + sfx, [R(0, .070, .070), R(0, .040, .080), R(0, -.016, .080), R(.003, -.072, .070), R(.005, -.128, .064), R(.006, -.174, .048)],
               [(a * k, b * k) for a, b in ((.036, .036), (.052, .046), (.050, .047), (.040, .051), (.036, .051), (.016, .037))], [{ft: 1}] * 6, segs=7, ref=(0, 0, 1), density=105, caps=(True, True))
        out = [(0, .087), (.038, .068), (.044, -.01), (.059, -.090), (.054, -.158), (.013, -.194), (-.036, -.173), (-.051, -.10), (-.044, -.01), (-.038, .068)]
        g.loft("sole" + sfx, [[R(x * .96, y * .97, .038) for x, y in out], [R(x, y, 0) for x, y in out]], [{ft: 1}] * 2, density=85, caps=(True, True))

    # ---------------------------------------------------------------- Blender objects
    def image(self, name, a):
        im = bpy.data.images.new(f"{self.name}_{name}", a.shape[1], a.shape[0], alpha=True)
        im.pixels.foreach_set(np.dstack([a, np.ones(a.shape[:2])]).astype(np.float32).ravel())
        im.filepath_raw = os.path.join(self.here, f"{self.name}_{name}.png".lower()); im.file_format = "PNG"
        im.save(); im.pack()
        return im

    def material(self, name, color, glow):
        mt = bpy.data.materials.new(f"{self.name}_{name}"); mt.use_nodes = True
        nt = mt.node_tree; bsdf = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
        for im, y, slot in ((color, 300, "Base Color"), (glow, -60, "Emission Color")):
            if im is None: continue
            n = nt.nodes.new("ShaderNodeTexImage"); n.image = im; n.interpolation = "Closest"; n.location = (-620, y)
            nt.links.new(n.outputs["Color"], bsdf.inputs[slot])
        bsdf.inputs["Emission Strength"].default_value = 6 if glow else 0
        bsdf.inputs["Roughness"].default_value = 1; bsdf.inputs["Specular IOR Level"].default_value = 0
        return mt

    def mesh(self, name, shape, prefixes, cells=1, skip=()):
        """Faces whose part starts with one of the prefixes. cells: looks side by side in the picture, the first one is mapped."""
        part = lambda f: shape.ISL[f[2]]["part"]
        fs = [f for f in shape.F if part(f).startswith(prefixes) and not (skip and part(f).startswith(skip))]
        used = sorted({i for f in fs for i in f[0]}); new = {i: k for k, i in enumerate(used)}
        me = bpy.data.meshes.new(f"{self.name}_{name}_Mesh")
        me.from_pydata([shape.V[i][:] for i in used], [], [[new[i] for i in f[0]] for f in fs])
        uvl = me.uv_layers.new(name="UVMap"); li = 0
        for ids, uvs, isl in fs:
            for u, v in uvs:
                uvl.data[li].uv = ((u + shape.ISL[isl]["x"]) / (shape.tw * cells), (v + shape.ISL[isl]["y"]) / shape.th); li += 1
        me.update()
        return me, [shape.W[i] for i in used]

    def rig(self, looks, glow=None, bones=(), extra=()):
        """Meshes, material and skeleton. looks: one painted picture per look, put side by side; power-of-two width.
        bones: (name, head, tail, parent) on top of the shared skeleton. extra: (object name, part prefix) for clothes the
        game shows for some looks only."""
        name = self.name
        scn = self.scn = bpy.data.scenes.new(name)
        if bpy.context.window: bpy.context.window.scene = scn
        cchar = self.cchar = bpy.data.collections.new(name + "_Character"); scn.collection.children.link(cchar)
        self.cprev = bpy.data.collections.new(name + "_Preview"); scn.collection.children.link(self.cprev)
        cells = 1 if len(looks) == 1 else 2 ** math.ceil(math.log2(len(looks)))
        sheet = np.hstack([*looks, *[np.zeros_like(looks[0])] * (cells - len(looks))])
        skin = self.material("Mat", self.image("Color", sheet), self.image("Glow", glow) if glow is not None else None)
        guns = self.arms["build"]()
        steel = self.material("GunMat", self.image("Gun_Color", guns.rgb), self.image("Gun_Glow", guns.glow))

        ad = self.ad = bpy.data.armatures.new(name + "_Skeleton")
        rig = self.arm_ob = bpy.data.objects.new(name + "_Rig", ad); cchar.objects.link(rig)
        vl = self.vl = scn.view_layers[0]
        for o in vl.objects: o.select_set(False)
        vl.objects.active = rig; rig.select_set(True)

        def bone(n, a, b, parent, connect=False, deform=True):
            e = ad.edit_bones.new(n); e.head, e.tail = a, b
            e.parent = ad.edit_bones.get(parent) if parent else None
            e.use_connect = connect; e.use_deform = deform
            e.align_roll(Vector((0, -1, 0)) if abs((e.tail - e.head).normalized().y) < .8 else Vector((0, 0, 1)))
        with bpy.context.temp_override(scene=scn, view_layer=vl, active_object=rig, object=rig):
            bpy.ops.object.mode_set(mode="EDIT")
            bone("root", (0, 0, 0), (0, -.20, 0), None, deform=False)
            for a, b, p in (("hips", "spine", "root"), ("spine", "chest", "hips"), ("chest", "neck", "spine"), ("neck", "head", "chest"), ("head", "headtop", "neck")):
                bone(a, J[a], J[b], p, a != "hips")
            bone("jaw", (0, -.010, 1.560 + DZ), (0, -.100, 1.515 + DZ), "head")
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
            for b in bones: bone(*b)
            g_ = lambda x, y, z: GUN0 @ Vector((x, y, z)); mz = self.muzzle
            bone("gun", g_(0, 0, 0), g_(0, -.15, 0), "hand.R", deform=False)
            bone("pump", g_(*SUPPORT), g_(*(SUPPORT + Vector((0, -.05, 0)))), "gun", deform=False)
            bone("muzzle", g_(*mz), g_(*(mz + Vector((0, -.10, 0)))), "gun", deform=False)
            bpy.ops.object.mode_set(mode="OBJECT")
        ad.display_type = "STICK"; rig.show_in_front = True

        skip = tuple(p for _, p in extra)
        self.skins = []
        for n, prefix, but in (("Body", ("",), skip), *((n, (p,), ()) for n, p in extra)):
            me, W = self.mesh(n, self.shape, prefix, cells, but); me.materials.append(skin)
            o = bpy.data.objects.new(name if n == "Body" else f"{name}_{n}", me); cchar.objects.link(o); self.skins.append(o)
            groups = {b.name: o.vertex_groups.new(name=b.name) for b in ad.bones if b.use_deform}
            for i, w in enumerate(W):
                t = sum(w.values())
                for k, a in w.items():
                    if a > 0: groups[k].add([i], a / t, "REPLACE")
            o.parent = rig; o.modifiers.new("Armature", "ARMATURE").object = rig
        self.body = self.skins[0]

        self.weapons = {}
        at = {"gun": Matrix(), "pump": Matrix(), "muzzle": Matrix.Translation(self.muzzle)}
        for n, (prefix, bn) in self.arms["parts"].items():
            me, _ = self.mesh(n, guns, (prefix,)); me.materials.append(steel)
            o = bpy.data.objects.new(f"{name}_{n}", me); cchar.objects.link(o); self.weapons[n] = o
            o.parent, o.parent_type, o.parent_bone = rig, "BONE", bn
            vl.update(); o.matrix_world = GUN0 @ at[bn]
        self.show(self.gun)
        self.guns = guns

        scn.render.fps = FPS
        self.rest = {b.name: b.matrix_local.copy() for b in ad.bones}
        self.PB = rig.pose.bones
        for p in self.PB: p.rotation_mode = "QUATERNION"

    def show(self, gun):
        """Only one gun is visible in Blender. The file always holds all of them."""
        for n, o in self.weapons.items():
            o.hide_viewport = o.hide_render = n.startswith("Gun") and n not in (gun, gun + "Pump", gun + "Bolt")

    # ---------------------------------------------------------------- posing
    def rot(self, name, x=0, y=0, z=0, axis=None, ang=0):
        """Rotate a bone about armature axes. +x: lean/bend forward for the spine, back for limbs."""
        q = Matrix.Rotation(rad(z), 3, "Z") @ Matrix.Rotation(rad(y), 3, "Y") @ Matrix.Rotation(rad(x), 3, "X")
        if axis: q = q @ Matrix.Rotation(rad(ang), 3, axis)
        R = self.rest[name].to_3x3()
        self.PB[name].rotation_quaternion = (R.inverted() @ q @ R).to_quaternion()

    def place(self, name, head, Q):
        """Pose a bone from an armature-space rotation relative to its rest orientation."""
        self.PB[name].matrix = Matrix.Translation(head) @ (Q @ self.rest[name].to_3x3()).to_4x4()
        self.PB[name].location = (0, 0, 0); self.vl.update()

    def arm(self, s, down=0, fwd=0, elbow=20, wrist=0, curl=0, shrug=0):
        """An arm by its angles, for the shared reactions. The fists are modelled closed, so curl does nothing here."""
        m = 1 if s == "L" else -1; x = "." + s
        self.rot("shoulder" + x, y=-shrug * m)
        q = Matrix.Rotation(rad(-fwd), 3, "X") @ Matrix.Rotation(rad(down * m), 3, "Y")
        R = self.rest["upper_arm" + x].to_3x3(); self.PB["upper_arm" + x].rotation_quaternion = (R.inverted() @ q @ R).to_quaternion()
        f = (J["wrist"] - J["elbow"]).normalized(); f = Vector((f.x * m, f.y, f.z))
        q = Matrix.Rotation(rad(elbow), 3, f.cross(Vector((0, -1, 0))).normalized())
        R = self.rest["forearm" + x].to_3x3(); self.PB["forearm" + x].rotation_quaternion = (R.inverted() @ q @ R).to_quaternion()
        self.rot("hand" + x, axis=f.cross(Vector((-.81 * m, 0, -.59))).normalized(), ang=wrist)
        self.PB["fingers" + x].rotation_quaternion = (1, 0, 0, 0)

    def reach(self, s, wrist, hand, pole):
        """Two-bone IK that puts a hand exactly on its grip. pole: direction the elbow points."""
        x = "." + s; r = lambda n: self.rest[n + x].translation; PB, st = self.PB, self.stats
        self.vl.update()
        S0, E0, W0 = r("upper_arm"), r("forearm"), r("hand")
        S = PB["upper_arm" + x].head.copy(); D = Vector(wrist) - S
        l1, l2 = (E0 - S0).length, (W0 - E0).length
        st["over"] = max(st["over"], D.length - (l1 + l2) * .9985)
        L = min(D.length, (l1 + l2) * .9985); D.normalize(); T = S + D * L
        pv = Vector(pole); pv = (pv - D * pv.dot(D)).normalized()
        a = (l1 * l1 - l2 * l2 + L * L) / (2 * L)
        K = S + D * a + pv * math.sqrt(max(l1 * l1 - a * a, 0))
        h0, h = (E0 - S0).cross(W0 - E0), (K - S).cross(T - K)
        Q1 = frame(K - S, h) @ frame(E0 - S0, h0).transposed(); Q2 = frame(T - K, h) @ frame(W0 - E0, h0).transposed()
        Qh = hand @ hand_axes(s).transposed()
        ax0 = (W0 - E0).normalized(); rel = (Q2.transposed() @ Qh).to_quaternion()
        tw = 2 * math.atan2(Vector((rel.x, rel.y, rel.z)).dot(ax0), rel.w)
        tw = (tw + math.pi) % TAU - math.pi
        st["twist"] = max(st["twist"], abs(math.degrees(tw))); st["wrist"] = max(st["wrist"], math.degrees((T - K).angle(hand.col[0])))
        self.place("upper_arm" + x, S, Q1)
        self.place("forearm" + x, K, Q2 @ Matrix.Rotation(tw * .6, 3, ax0))       # the forearm carries most of the roll
        self.place("hand" + x, T, Qh)
        PB["fingers" + x].rotation_quaternion = (1, 0, 0, 0)

    def hold(self, pos, pitch=0, yaw=0, roll=0, shrug=(0, 0), pistol=False, left=True, slide=0, poles=((.55, .10, -.80), (-.75, .35, -.60))):
        """Put the gun somewhere (pos: middle of its grip, pitch: muzzle up, yaw: muzzle to his left) and both hands on it.
        slide: how far the pump is pulled back, 0..1. left=False leaves the left arm alone."""
        self.rot("shoulder.R", y=shrug[1])
        G = Matrix.Rotation(rad(yaw), 3, "Z") @ Matrix.Rotation(rad(-pitch), 3, "X") @ Matrix.Rotation(rad(roll), 3, "Y")
        H = G @ GUN_HAND
        self.reach("R", Vector(pos) - H @ Vector((BAR["R"][0], 0, BAR["R"][1])), H, poles[1])
        self.PB["pump"].location = self.rest["pump"].to_3x3().inverted() @ GUN0.to_3x3() @ Vector((0, PUMP * slide, 0))
        if not left: return
        self.rot("shoulder.L", y=-shrug[0])
        self.vl.update()
        g = self.PB["gun"].matrix @ self.rest["gun"].inverted() @ GUN0          # where the gun really ended up
        H = G @ (PISTOL_HAND if pistol else SUP_HAND)
        grip = PISTOL_SUPPORT if pistol else SUPPORT + Vector((0, PUMP * slide, 0))
        self.reach("L", g @ grip - H @ Vector((BAR["L"][0], 0, BAR["L"][1])), H, poles[0])

    def free_hand(self, wrist, along, palm, pole=(.75, .45, -.55), shrug=3):
        """Left fist on its own: wrist position, direction of the hand, direction of the palm."""
        d = Vector(along).normalized(); p = Vector(palm); p = (p - d * p.dot(d)).normalized()
        self.rot("shoulder.L", y=-shrug)
        self.reach("L", Vector(wrist), Matrix((d, p.cross(d), p)).transposed(), pole)

    def leg(self, s, ankle, pitch=0, yaw=0):
        """Two-bone IK solved once and stored as plain FK keys, so nothing needs baking for export."""
        x = "." + s; PB, rest = self.PB, self.rest
        self.vl.update()
        H = PB["thigh" + x].head.copy(); T = Vector(ankle)
        sp, cp = math.sin(rad(pitch)), math.cos(rad(pitch))
        T.z = max(T.z, .200 * sp + .095 * cp, -.092 * sp + .095 * cp)     # toe and heel stay above the floor
        l1 = (rest["shin" + x].translation - rest["thigh" + x].translation).length
        l2 = (rest["foot" + x].translation - rest["shin" + x].translation).length
        D = T - H; L = min(D.length, (l1 + l2) * .9985); D.normalize(); T = H + D * L
        side = Matrix.Rotation(rad(yaw), 3, "Z") @ Vector((1, 0, 0))
        fwd = D.cross(side); fwd = -fwd if fwd.y > 0 else fwd; fwd.normalize()
        a = (l1 * l1 - l2 * l2 + L * L) / (2 * L)
        K = H + D * a + fwd * math.sqrt(max(l1 * l1 - a * a, 0)); X_ = Vector((1, 0, 0))
        for n, p, q, r0, r1 in (("thigh" + x, H, K, "thigh" + x, "shin" + x), ("shin" + x, K, T, "shin" + x, "foot" + x)):
            self.place(n, p, frame(q - p, side) @ frame(rest[r1].translation - rest[r0].translation, X_).transposed())
        self.place("foot" + x, T, Matrix.Rotation(rad(yaw), 3, "Z") @ Matrix.Rotation(rad(pitch), 3, "X"))

    def hips(self, x=0, y=0, z=0, rx=0, ry=0, rz=0):
        self.rot("hips", rx, ry, rz)
        self.PB["hips"].location = self.rest["hips"].to_3x3().inverted() @ Vector((x, y, z))

    def stand(self, l=0, r=0):
        self.leg("L", self.feet[0], l, 8); self.leg("R", self.feet[1], r, -28)

    def flash(self, size=0, roll=0, gun=None):
        """Scale the muzzle flash and put it at that gun's muzzle. 0 hides it."""
        p = self.PB["muzzle"]; R = self.rest["muzzle"].to_3x3().inverted() @ GUN0.to_3x3()
        p.scale = (max(size, .001),) * 3; p.rotation_quaternion = Quaternion((0, 1, 0), rad(roll))
        p.location = R @ (Vector(self.arms["muzzles"][gun or self.arms["first"]]) - self.muzzle)

    def gun_pose(self, P, dg=(0, 0, 0), dp=0, dy=0, br=0, headd=(0, 0, 0), shrug=(3, 3), **kw):
        """One of the flat poses plus small offsets: dg moves the gun, dp/dy tip it, br breathes."""
        if isinstance(P, str): P = self.poses[P]
        self.hips(*P[:6])
        self.rot("spine", P[6] + br, 0, P[7]); self.rot("chest", P[8] + 1.4 * br, 0, P[9]); self.rot("neck", 2, 0, P[11] * .3)
        self.rot("head", P[10] - 1.6 * br + headd[0], headd[1], P[11] * .7 + headd[2]); self.rot("jaw", 0)
        self.hold((P[12] + dg[0], P[13] + dg[1], P[14] + dg[2]), P[15] + dp, P[16] + dy, 0, shrug, **kw)

    # ---------------------------------------------------------------- clips
    CLOTH = ()                 # hanging cloth, root first
    GAIT = dict(walk=28, stride=.66, run=18, sway=1.0)

    def cloth(self, x=0, z=0, y=0):
        """Hang the loose cloth straight down, however the body leans, then swing it. x: back, y and z: sideways."""
        for i, n in enumerate(self.CLOTH):
            self.vl.update()
            p = self.PB[n]; k = .5 + .5 * i
            body = (p.parent.matrix @ self.rest[p.parent.name].inverted()).to_quaternion()
            swing = Matrix.Rotation(rad(z * k), 3, "Z") @ Matrix.Rotation(rad(y * k), 3, "Y") @ Matrix.Rotation(rad(x * k), 3, "X")
            self.place(n, p.head.copy(), swing @ body.slerp(Quaternion(), .8).to_matrix())

    def idle(self, t, pistol=False):
        """Low ready: weight on both feet, eyes moving."""
        br, sw = sin(t, 0, 2), sin(t)
        P = list(self.poses["pistol_ready" if pistol else "ready"]); P[0] += .012 * sw; P[2] += .004 * br; P[4] += 1.0 * sw
        self.gun_pose(P, dg=(.006 * sw, 0, .006 * br), dp=1.2 * sin(t, .1), br=.9 * br, headd=(0, 1.5 * sin(t, .3), 11 * sin(t, .5) * (.6 + .4 * cos(t))),
                      shrug=(3 + 1.5 * br, 3 + 1.5 * br), pistol=pistol)
        self.cloth(2 * sin(t, .15, 2), 2 * sin(t, .3)); self.stand(); self.flash()

    @staticmethod
    def step(p, stride, lift=.085, stance=.60):
        """Ankle offset (y, z, pitch). The planted part is linear, so the feet grip the floor."""
        p %= 1
        if p < stance:
            k = p / stance; heel = smooth((k - .68) / .32)
            return mix(-stride / 2, stride / 2, k), 0, 30 * heel - 14 * (1 - smooth(k / .14))
        k = (p - stance) / (1 - stance)
        return mix(stride / 2, -stride / 2, smooth(k)), lift * math.sin(math.pi * k) ** .9, mix(30, -14, smooth(k * 1.25))

    def walk(self, t, pistol=False):
        """Advancing with the gun half up, head level."""
        yl, zl, pl = self.step(t, self.GAIT["stride"]); yr, zr, pr = self.step(t + .5, self.GAIT["stride"])
        c, sw, k = cos(t), sin(t, .06), self.GAIT["sway"]; bob = sin(t, -.05, 2)
        a, b = ("pistol_ready", "pistol_aim") if pistol else ("ready", "aim")
        P = [mix(u, v, .45) for u, v in zip(self.poses[a], self.poses[b])]
        P[0] += .018 * sw * k; P[1] = 0; P[2] += -.012 + .012 * bob; P[4] = -2.5 * sw * k; P[5] = -8 - 6 * c * k; P[7] += 3 * c * k; P[9] += 3 * c * k
        self.gun_pose(P, dg=(.008 * sw, .004 * c, .007 * sin(t, -.12, 2)), dp=1.2 * sin(t, -.18, 2), dy=1.2 * c, headd=(-.8 * bob, 1.5 * sw, 0), pistol=pistol)
        self.cloth(5 * sin(t, .1, 2), 5 * sin(t, .15))
        A = J["ankle"]; self.leg("L", (A.x - .030, A.y + yl, A.z + zl), pl, 6); self.leg("R", (-A.x + .030, A.y + yr, A.z + zr), pr, -9); self.flash()

    RSTANCE, FRONT, BACKY = .30, -.33, .40
    SWING = [(.40, .215, 54), (.52, .38, 82), (.33, .48, 78), (-.05, .43, 38), (-.34, .32, 2), (-.45, .19, -14), (-.33, .095, -4)]

    def stride(self, p):
        p %= 1
        if p < self.RSTANCE:
            k = p / self.RSTANCE
            return mix(self.FRONT, self.BACKY, k), .095, mix(-4, 54, smooth((k - .35) / .65)) if k > 0 else -4
        k, P = (p - self.RSTANCE) / (1 - self.RSTANCE), self.SWING                      # Catmull-Rom, for smooth arcs
        n = len(P) - 1; i = min(int(k * n), n - 1); u = k * n - i
        return tuple(.5 * (2 * q + (r - o) * u + (2 * o - 5 * q + 4 * r - s) * u * u + (3 * q - o - 3 * r + s) * u ** 3)
                     for o, q, r, s in zip(P[max(i - 1, 0)], P[i], P[i + 1], P[min(i + 2, n)]))

    def run(self, t, pistol=False):
        """Sprint. A long gun is held across the body, a handgun in the right fist while the left arm pumps."""
        c, bob = cos(t, -.07), cos(t, -.14, 2)
        P = list(self.poses["pistol_carry" if pistol else "carry"])
        P[0] = .010 * c; P[2] += -.005 - .034 * bob; P[4] = -3 * c; P[5] = -10 * c; P[7] = 7 * c; P[9] = 9 * c; P[11] = -6 * c
        dg = (.020 * c, -.080 * c, -.010 + .030 * c) if pistol else (-.022 * c, 0, -.012 - .016 * bob)
        self.gun_pose(P, dg=dg, dp=3 * bob, dy=6 * c, headd=(-2 * bob, 0, 0), shrug=(5, 5), pistol=pistol, left=not pistol,
                      poles=((.55, .10, -.80), (-.40, .9, -.45) if pistol else (-.75, .35, -.60)))
        if pistol: self.free_hand((.235 + .030 * c, -.130 + .170 * c, 1.110 - .050 * c), (-.20 + .15 * c, -.80, .35 - .45 * c), (-.95, .10, -.10), pole=(.30, 1, -.35))
        self.cloth(26 + 13 * sin(t, .05, 2), 9 * sin(t, .1))
        yl, zl, pl = self.stride(t); yr, zr, pr = self.stride(t + .5); x = J["ankle"].x - .045
        self.leg("L", (x, yl, zl), pl, 2); self.leg("R", (-x, yr, zr), pr, -2); self.flash()

    def aim(self, t, pistol=False):
        br = sin(t)
        self.gun_pose("pistol_aim" if pistol else "aim", dg=(.003 * sin(t, .2), 0, .004 * br), dp=.5 * sin(t, .1), dy=.6 * sin(t, .35), br=.5 * br, shrug=(4, 4), pistol=pistol)
        self.cloth(1.5 * br); self.stand(); self.flash()

    AUTO, SHOTS = 18, 6        # frames and rounds in a turn of the FireAuto loop: ten rounds a second

    def fire_auto(self, t):
        """Shouldered burst. Loops for as long as he holds the trigger."""
        flick = lambda i, s: math.modf(abs(math.sin(i * 12.9898 + s * 78.233) * 43758.5453))[0]
        i = round(t * self.AUTO) % self.AUTO; k = i % (self.AUTO // self.SHOTS); j = (1, .1, -.6)[k]
        self.gun_pose("aim", dg=(.002 * (flick(i, 1) - .5), .010 * j, .002 * j + .003 * sin(t)), dp=1.1 * j + .6 * sin(t, 0, 2), dy=.9 * sin(t), br=-.5 * j, headd=(.6 * j, 0, 0), shrug=(4, 4 + 1.5 * j))
        self.cloth(2 * j, 2 * sin(t)); self.stand(); self.flash((.80 + .45 * flick(i, 2)) if k == 0 else 0, 360 * flick(i, 3))

    def kick(self, s, up=.05, down=.16):
        """0..1..0 after a shot, s seconds later."""
        return smooth(s / up) if s < up else 1 - smooth((s - up) / down)

    PUMPED, SINGLE, SEMI = 26, 13, 12     # frames of FirePump, PistolFire and FireSemi
    SLIDE = (.30, .42, .47, .60)      # seconds: hand starts back, is back, starts forward, is home

    def fire_pump(self, t):
        """One shell, then the pump. It starts and ends in the Aim pose."""
        s = t * self.PUMPED / FPS; a, b = self.kick(s, .045, .24), self.kick(s - .015, .075, .28)
        p0, p1, p2, p3 = self.SLIDE
        x = smooth((s - p0) / (p1 - p0)) if s < p2 else 1 - smooth((s - p2) / (p3 - p2))
        tip = smooth((s - .20) / .12) * (1 - smooth((s - .58) / .22))
        self.gun_pose("aim", dg=(-.012 * tip, .070 * a + .020 * x, .035 * b - .055 * tip), dp=17 * b + 9 * tip, dy=-3 * b + 5 * tip, br=-5 * b,
                      headd=(5 * b - 2 * tip, 0, 0), shrug=(4, 4 + 9 * a), slide=x)
        self.cloth(7 * b - 3 * tip, 2 * b); self.stand(0, 5 * b); self.flash((1.45, 1.1)[round(s * FPS)] if s * FPS < 1.5 else 0, 40 + 130 * s * FPS, "Shotgun")

    def fire_semi(self, t):
        """One round from a heavy rifle. It starts and ends in the Aim pose, so aimed shots can follow each other."""
        s = t * self.SEMI / FPS; a, b = self.kick(s, .035, .17), self.kick(s - .010, .060, .26)
        self.gun_pose("aim", dg=(0, .042 * a, .012 * b), dp=7 * b, dy=-1.5 * b, br=-3.5 * b, headd=(3 * b, 0, 0), shrug=(4, 4 + 7 * a))
        self.cloth(5 * b, b); self.stand(0, 3 * b); self.flash((1.25, .9)[round(s * FPS)] if s * FPS < 1.5 else 0, 20 + 110 * s * FPS, self.arms["semi"])

    BOLTED = 30                       # frames of FireBolt
    BOLT = (.30, .35, .46, .50, .61, .67)      # seconds: hand on the knob, handle up, bolt back, starts forward, is home, handle down

    def fire_bolt(self, t):
        """One round, then he works the bolt with his right hand while the left one holds the rifle up. Starts and ends in the Aim pose."""
        s = t * self.BOLTED / FPS; a, b = self.kick(s, .035, .19), self.kick(s - .010, .065, .27)
        on, up, back, fwd, home, down = self.BOLT
        lift = smooth((s - on) / (up - on)) * (1 - smooth((s - home) / (down - home)))
        x = smooth((s - up) / (back - up)) * (1 - smooth((s - fwd) / (home - fwd)))
        off = smooth((s - .15) / (on - .15)) * (1 - smooth((s - down) / .19))                        # how far his hand is from the grip to the knob
        tip = smooth((s - .16) / .16) * (1 - smooth((s - down) / .22))
        gun, bolt = self.PB["gun"], self.PB["pump"]
        gun.matrix_basis = bolt.matrix_basis = Matrix()
        self.gun_pose("aim", dg=(-.006 * tip, .060 * a + .012 * x, .022 * b - .030 * tip), dp=11 * b + 5 * tip + 2 * x, dy=-2 * b + 3 * tip, br=-4 * b,
                      headd=(4 * b, 0, 0), shrug=(4, 4 + 8 * a))
        self.cloth(6 * b - 2 * tip, 2 * b); self.stand(0, 4 * b); self.vl.update()
        self.flash((1.4, 1.0)[round(s * FPS)] if s * FPS < 1.5 else 0, 30 + 120 * s * FPS)
        if off <= 0: return
        held = gun.matrix.copy(); g = held @ self.rest["gun"].inverted() @ GUN0                       # stays where it is without the hand
        axis = Matrix.Translation((0, 0, BORE)); turn = axis @ Matrix.Rotation(rad(70 * lift), 4, "Y") @ axis.inverted()
        work = Matrix.Translation((0, PUMP * x, 0)) @ turn
        q = g.to_3x3().normalized(); d = (q @ Vector((.34, -.80, .50))).normalized(); p = q @ Vector((.86, .30, .20)); p = (p - d * p.dot(d)).normalized()
        H1 = Matrix((d, d.cross(p), p)).transposed()
        w1 = g @ work @ Vector(self.arms["knob"]) - H1 @ Vector((BAR["R"][0] + .012, 0, BAR["R"][1] - .008))
        w0 = self.PB["hand.R"].head.copy(); H0 = q @ GUN_HAND
        out = q @ Vector((-.050, .010, -.010)) * math.sin(math.pi * off)                             # round the stock, not through it
        H = Quaternion().slerp((H1 @ H0.transposed()).to_quaternion(), off).to_matrix() @ H0          # a right hand's frame is mirrored, only the turn between two is a rotation
        self.reach("R", w0.lerp(w1, off) + out, H, (-.85, .25, -.45))
        self.vl.update(); gun.matrix = held
        self.vl.update(); bolt.matrix = g @ work @ GUN0.inverted() @ self.rest["pump"]
        self.vl.update()

    def pistol_fire(self, t):
        s = t * self.SINGLE / FPS; a, b = self.kick(s, .035, .15), self.kick(s - .01, .06, .26)
        self.gun_pose("pistol_aim", dg=(0, .045 * a, .040 * b), dp=26 * b, dy=-2 * b, br=-2.5 * b, headd=(2 * b, 0, 0), shrug=(4 + 3 * a, 4 + 3 * a), pistol=True)
        self.cloth(4 * b); self.stand(); self.flash((.95, .7)[round(s * FPS)] if s * FPS < 1.5 else 0, 60 + 100 * s * FPS, self.arms["hand"][0])

    def hide(self, t, pistol=False):
        """Down on his heels behind something, gun to his chest, looking left and right."""
        br = sin(t, 0, 2); look = math.tanh(2.4 * sin(t)) / .98
        self.gun_pose("pistol_hide" if pistol else "hide", dg=(0, 0, .005 * br), dp=1.5 * br, br=.8 * br, headd=(-3 * abs(look), 3 * look, 26 * look), pistol=pistol)
        self.cloth(-6 + 2 * br, 4 * look); A = J["ankle"]
        self.leg("L", (A.x + .030, A.y - .180, A.z), 0, 14); self.leg("R", (-A.x - .030, A.y + .190, A.z + .1), 46, -18); self.flash()

    def sneak(self, t, pistol=False):
        """Bent low, rolling his feet, the gun level with his eyes' way."""
        yl, zl, pl = self.step(t, .50, .070, .64); yr, zr, pr = self.step(t + .5, .50, .070, .64)
        c, sw = cos(t), sin(t, .06); bob = sin(t, -.05, 2)
        P = list(self.poses["pistol_sneak" if pistol else "sneak"]); P[0] += .020 * sw; P[2] += .008 * bob; P[4] = -2 * sw; P[5] -= 5 * c; P[7] += 2.5 * c; P[9] += 2.5 * c
        self.gun_pose(P, dg=(.006 * sw, 0, .006 * bob), dp=bob, dy=c, headd=(0, 1.5 * sw, 9 * sin(t, .2)), pistol=pistol)
        self.cloth(-4 + 3 * bob, 4 * sw); A = J["ankle"]
        self.leg("L", (A.x + .010, A.y + yl - .02, A.z + zl), pl * .7, 9); self.leg("R", (-A.x - .010, A.y + yr - .02, A.z + zr), pr * .7, -12); self.flash()

    def loot(self, t):
        """On one knee, digging with the left hand, the gun on his thigh and an eye over his shoulder now and then."""
        dig, up = sin(t, 0, 3), smooth((sin(t, -.12) - .55) / .35)
        self.hips(.012 * dig, .060, -.466, 22 - 6 * up, 0, 5 + 3 * dig)
        self.rot("spine", 18 - 8 * up, 0, 4 * dig); self.rot("chest", 16 - 9 * up, 0, 6 + 5 * dig); self.rot("neck", 4, 0, 6 * up); self.rot("jaw", 0)
        self.rot("head", 4 - 42 * up, 0, -6 - 34 * up + 5 * dig)
        self.hold((-.200, -.230, .610 + .010 * up), -14, 24, 0, (0, 2), left=False, poles=((.55, .10, -.80), (-.80, .55, -.30)))
        self.free_hand((.095 + .060 * sin(t, .1, 3), -.440 + .035 * cos(t, 0, 3), .500 + .035 * sin(t, .3, 6) + .050 * up), (-.10 + .2 * dig, -.62, -.78), (-.55, .55, -.40), pole=(.85, .25, .10), shrug=0)
        self.cloth(-12 + 3 * dig, 3 * dig); A = J["ankle"]
        self.leg("L", (A.x + .050, A.y - .200, A.z), 0, 16); self.leg("R", (-A.x - .020, A.y + .400, A.z + .1), 62, -10); self.flash()

    def key(self, name, fn, frames, loop, every=1, **info):
        """Hands and feet have to stay on their marks, so the whole body is keyed on the same frames."""
        rig, PB = self.arm_ob, self.PB
        act = bpy.data.actions.new(f"{self.name}_{name}"); act.use_fake_user = True
        rig.animation_data_create(); rig.animation_data.action = act
        prev, flashing, pumping, bolting = {}, "Fire" in name, name == "FirePump", name == "FireBolt"
        for f in range(0, frames + 1):
            if f % every: continue
            fn((f / frames) % 1 if loop else f / frames)
            for p in PB:
                if bolting and p.name in ("gun", "pump"):                                   # his hand lets go of the gun, and the bolt turns as well
                    for path in ("location", "rotation_quaternion"): p.keyframe_insert(path, frame=f, group=p.name)
                    continue
                if p.name in ("root", "gun"): continue
                if p.name == "pump":
                    if pumping or f in (0, frames): p.keyframe_insert("location", frame=f, group="pump")
                    continue
                if p.name == "muzzle":
                    if flashing or f in (0, frames):
                        for path in ("scale", "location", "rotation_quaternion"): p.keyframe_insert(path, frame=f, group="muzzle")
                    continue
                q = p.rotation_quaternion
                if p.name in prev and prev[p.name].dot(q) < 0: p.rotation_quaternion = -q
                prev[p.name] = p.rotation_quaternion.copy()
                p.keyframe_insert("rotation_quaternion", frame=f, group=p.name)
            PB["hips"].keyframe_insert("location", frame=f, group="hips")
        act.use_frame_range = True; act.frame_start, act.frame_end = 0, frames; act.use_cyclic = loop
        # Repeat every clip in Blender. It also makes the automatic handles look across the seam, so loops keep their speed there.
        for fc in anim_utils.action_get_channelbag_for_slot(act, act.slots[0]).fcurves:
            if '"muzzle"' in fc.data_path:
                for kp in fc.keyframe_points: kp.interpolation = "CONSTANT" if flashing else "LINEAR"       # a flash is there or it isn't
            elif not loop:
                for kp in (fc.keyframe_points[0], fc.keyframe_points[-1]): kp.handle_left_type = kp.handle_right_type = "FREE"
            fc.modifiers.new("CYCLES"); fc.update()
        self.info[name] = dict(seconds=round(frames / FPS, 4), loop=loop, **info)
        print("CLIP", self.name, name, {k: round(v, 3) for k, v in self.stats.items()}); self.stats = {k: 0 for k in self.stats}

    def lay_gun(self):
        """A fallen gun lies on its side: the closer the fist is to the floor, the flatter."""
        self.vl.update()
        p, up = self.PB["gun"], Vector((0, 0, 1)); h = p.head.z
        k = smooth((.46 - h) / .22)
        if k <= 0: return
        fist = self.PB["hand.R"].matrix @ self.rest["hand.R"].inverted() @ GUN0                     # where it would point, held firmly
        muzzle = fist.to_3x3() @ Vector((0, -1, 0)) + .35 * (self.PB["hand.R"].matrix.to_3x3() @ Vector((0, 1, 0)))
        muzzle.z = 0; muzzle.normalize(); muzzle.z = -max(h - .030, 0) / .46; muzzle.normalize()     # until the barrel touches the floor
        side = muzzle.cross(up).normalized()
        if side.dot(fist.to_3x3() @ Vector((0, 0, -1))) < 0: side.negate()                          # the grip falls to the nearer side
        flat = Matrix((-muzzle.cross(-side), -muzzle, -side)).transposed()                          # columns: gun axes x, y and z
        Q = flat @ GUN0.to_3x3().transposed() @ self.rest["gun"].to_3x3()
        held, back = p.matrix.to_quaternion(), (GUN0.inverted() @ self.rest["gun"]).inverted()
        ends = [back @ Vector(v) for v in self.arms["ends"]]
        while True:                                                                                 # sooner, if an end would dip into the floor
            q = held.slerp(Q.to_quaternion(), k)
            if k >= 1 or min((q @ v).z for v in ends) + h > 0: break
            k = min(k + .04, 1)
        p.matrix = Matrix.Translation(p.head) @ q.to_matrix().to_4x4(); p.location = (0, 0, 0)

    def proxy(self):
        """The body with the longest gun in its hand as one skinned mesh, so the shared clips can lay both on the floor."""
        gun = self.weapons[self.arms["long"]].data; me = self.body.data
        both = bpy.data.meshes.new(self.name + "_Proxy")
        both.from_pydata([v.co[:] for v in me.vertices] + [(GUN0 @ v.co)[:] for v in gun.vertices], [], [])
        o = bpy.data.objects.new(self.name + "_Proxy", both)
        for g in self.body.vertex_groups: o.vertex_groups.new(name=g.name)
        for v in me.vertices:
            for g in v.groups: o.vertex_groups[g.group].add([v.index], g.weight, "REPLACE")
        o.vertex_groups.new(name="gun").add(list(range(len(me.vertices), len(both.vertices))), 1, "REPLACE")
        for n in ("pump", "muzzle"): o.vertex_groups.new(name=n)          # carry nothing, but the clips look them up
        return o

    def clips(self, sneaky=False, alert=None, light=(), ducks=False):
        """Everything he can do. sneaky adds Hide, Sneak and Loot, ducks only Hide. alert(self, kit) returns the key poses of his Alert as
        [(seconds, snapshot, ease), ...]. light: bones that never touch the floor, such as a backpack the body would lie on."""
        self.info = {}
        G = self.GAIT; one = lambda fn: (lambda t: fn(t, True))
        walk = round(G["stride"] / (.60 * G["walk"] / FPS), 3); run = round((self.BACKY - self.FRONT) / (self.RSTANCE * G["run"] / FPS), 3)
        for pre, w in (("", lambda f: f), ("Pistol", one))[:2 if self.arms["hand"] else 1]:
            self.key(pre + "Idle", w(self.idle), 90, True, 5)
            self.key(pre + "Walk", w(self.walk), G["walk"], True, pace=walk)
            self.key(pre + "Run", w(self.run), G["run"], True, pace=run)
            self.key(pre + "Aim", w(self.aim), 60, True, 5)
            if sneaky or ducks: self.key(pre + "Hide", w(self.hide), 120, True, 4)
            if sneaky:
                self.key(pre + "Sneak", w(self.sneak), 34, True, pace=round(.50 / (.64 * 34 / FPS), 3))
        if "FireAuto" in self.arms["fire"]: self.key("FireAuto", self.fire_auto, self.AUTO, True, shots_per_s=round(self.SHOTS * FPS / self.AUTO, 3))
        if "FirePump" in self.arms["fire"]: self.key("FirePump", self.fire_pump, self.PUMPED, False, hit=0, pump_s=self.SLIDE[0])
        if "FireSemi" in self.arms["fire"]: self.key("FireSemi", self.fire_semi, self.SEMI, False, hit=0)
        if "FireBolt" in self.arms["fire"]: self.key("FireBolt", self.fire_bolt, self.BOLTED, False, hit=0, bolt_s=[self.BOLT[0], self.BOLT[3]])
        if "PistolFire" in self.arms["fire"]: self.key("PistolFire", self.pistol_fire, self.SINGLE, False, hit=0)
        if sneaky: self.key("Loot", self.loot, 120, True, 2)

        # reactions, falls and deaths are the ones all humanoids share
        sys.dont_write_bytecode = True
        import enemy_clips
        importlib.reload(enemy_clips)
        A = J["ankle"]; proxy = self.proxy()
        stance = {s: (f[0] - A.x * m, f[1] - A.y, 0, 0, yaw) for s, m, f, yaw in (("L", 1, self.feet[0], 8), ("R", -1, self.feet[1], -28))}
        kit = enemy_clips.Kit(self.arm_ob, proxy, self.vl, rot=self.rot, arm=self.arm, leg=self.leg, hips=self.hips, idle=self.idle, ankle=A, fps=FPS, stance=stance,
                              hang=self.CLOTH, held=("gun",), nimble=True, light=("pump", *light), hidden=("muzzle",), settle=self.lay_gun)
        enemy_clips.reaction_clips(kit, self.name); enemy_clips.down_clips(kit, self.name); enemy_clips.death_clips(kit, self.name)
        if alert:
            line = alert(self, kit)
            kit.record(self.name, "Alert", line[-1][0], False, lambda t: (kit.put(kit.blend(line, t, lag={"head": .02, "hand": .03})), kit.plant("L"), kit.plant("R")))
        self.info.update(kit.info)
        bpy.data.objects.remove(proxy); bpy.data.meshes.remove(bpy.data.meshes[self.name + "_Proxy"])
        self.arm_ob["clips"] = json.dumps(self.info)
        self.arm_ob["guns"] = json.dumps({n: dict(muzzle=[round(v, 3) for v in m], clips="Pistol" if n in self.arms["hand"] else "") for n, m in self.arms["muzzles"].items()})

    # ---------------------------------------------------------------- preview stage and files
    def stage(self):
        name, scn = self.name, self.scn
        wd = bpy.data.worlds.new(name + "_World"); wd.use_nodes = True
        bg = next(n for n in wd.node_tree.nodes if n.type == "BACKGROUND")
        bg.inputs[0].default_value = (.006, .008, .018, 1); bg.inputs[1].default_value = 1.0; scn.world = wd
        gm = bpy.data.meshes.new(name + "_Ground"); gm.from_pydata([(-6, -6, 0), (6, -6, 0), (6, 6, 0), (-6, 6, 0)], [], [(0, 1, 2, 3)])
        gmat = bpy.data.materials.new(name + "_GroundMat"); gmat.use_nodes = True
        gb = next(n for n in gmat.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
        gb.inputs["Base Color"].default_value = (.035, .045, .07, 1); gb.inputs["Roughness"].default_value = .55
        gm.materials.append(gmat); self.cprev.objects.link(bpy.data.objects.new(name + "_Ground", gm))
        for n, loc, col, e, size in (("Key", (-1.2, -3.2, 2.9), (1, .90, .78), 95, 1.2), ("RimWarm", (-2.0, 1.5, 1.7), (1, .45, .14), 120, .7), ("RimCool", (2.0, 1.4, 1.9), (.18, .55, 1), 150, .7)):
            l = bpy.data.lights.new(f"{name}_{n}", "AREA"); l.color, l.energy, l.size = col, e, size
            o = bpy.data.objects.new(f"{name}_{n}", l); o.location = loc
            o.rotation_euler = (Vector((0, 0, 1.05)) - Vector(loc)).to_track_quat("-Z", "Y").to_euler(); self.cprev.objects.link(o)
        cam = bpy.data.objects.new(name + "_Camera", bpy.data.cameras.new(name + "_Camera")); self.cprev.objects.link(cam)
        cam.data.lens = 60; cam.location = (-1.1, -4.2, 1.25)
        cam.rotation_euler = (Vector((0, -.10, .90)) - cam.location).to_track_quat("-Z", "Y").to_euler()
        scn.camera = cam; scn.render.engine = "BLENDER_EEVEE"; scn.render.resolution_x, scn.render.resolution_y = 700, 1000
        scn.view_settings.view_transform = "Standard"; scn.frame_start, scn.frame_end = 0, 359

    def export(self):
        """public/models/<name>.glb for the game, and <name>.blend beside the script when run without a window."""
        self.stage()
        rig, vl = self.arm_ob, self.vl; out = os.path.join(os.path.dirname(ART), "public", "models", self.name.lower() + ".glb")
        for o in self.weapons.values(): o.hide_viewport = False
        wanted = (rig, *self.skins, *self.weapons.values())
        for o in vl.objects: o.select_set(o in wanted, view_layer=vl)
        vl.objects.active = rig
        # Export from the rest pose: an object measured against a bone that is scaled to nothing comes out misplaced.
        rig.animation_data.action = None
        for p in self.PB: p.matrix_basis = Matrix()
        vl.update()
        # Name the scene explicitly: without a window Blender keeps the old one active.
        with bpy.context.temp_override(scene=self.scn, view_layer=vl):
            bpy.ops.export_scene.gltf(filepath=out, export_format="GLB", use_selection=True, use_active_scene=True, export_animations=True,
                                      export_animation_mode="ACTIONS", export_yup=True, export_extras=True, export_def_bones=False)
        with open(out, "rb") as fh:
            head = fh.read(20); gltf = json.loads(fh.read(struct.unpack("<I", head[12:16])[0]))
        have = {n["name"] for n in gltf["nodes"] if "mesh" in n}
        assert have == {o.name for o in wanted[1:]} and gltf.get("skins"), f"GLB holds {have}"
        assert {a["name"].split("_", 1)[1] for a in gltf["animations"]} == set(self.info), "GLB is missing a clip"
        self.show(self.gun)
        rig.animation_data.action = bpy.data.actions[self.name + "_Idle"]; self.scn.frame_set(0)
        tris = lambda o: sum(len(p.vertices) - 2 for p in o.data.polygons)
        print("RESULT", dict(tris={o.name: tris(o) for o in wanted[1:]}, bones=len(self.ad.bones), rows=self.shape.rows, gun_rows=self.guns.rows,
                             unweighted=sum(1 for v in self.body.data.vertices if not v.groups), clips=len(self.info), kb=os.path.getsize(out) // 1024))
        if bpy.app.background:
            for s in list(bpy.data.scenes):
                if s != self.scn: bpy.data.scenes.remove(s)
            bpy.ops.wm.save_as_mainfile(filepath=os.path.join(self.here, self.name.lower() + ".blend"), compress=True)
