"""Builds the Atlantic Forest: plants, logs and rocks, and the pictures they and the ground wear.
Run: blender -b --factory-startup --python build_forest.py          (add -- paint to repaint pictures that already exist)

Pictures go to public/textures, and one that is already there is left alone, since the owner may have replaced it. The model
holds no pictures, only shapes: public/models/forest.glb with one node per plant, its foot at the origin.

Every mesh has up to two materials, `wood` (flora_bark) and `leaves` (flora_leaves). The second UV set isn't for a picture:
x is how lit that spot is inside its own plant, y how far it sways, in metres. The game bakes both into the forest.
"""
import bpy, math, os, struct, sys, zlib
import numpy as np
from mathutils import Matrix, Vector

HERE = os.path.dirname(os.path.abspath(__file__))
PUBLIC = os.path.join(HERE, "..", "..", "public")
REPAINT = "paint" in sys.argv
TAU = 2 * math.pi
rng = np.random.default_rng(7)

# ================================================================== pictures
hexc = lambda s: np.array([[int(c[i:i + 2], 16) for i in (0, 2, 4)] for c in s.split()], float)
RAMP = {
    "leaf": hexc("121c0d 1e2f13 2e461b 446128 5e8038 7f9f50 a6bd71"),
    "cold": hexc("0f1c12 1a301d 29492b 3c653b 55824f 749e69 9dbd8b"),
    "dry": hexc("1a100a 2c1a0f 432816 5e3b20 7d532d 9d7040 bf955e"),
    "bark": hexc("120e0b 201914 32281f 47392c 5f4e3d 7b6853 9a866d"),
    "pale": hexc("26231e 3c382f 555043 706a59 8d8672 aba48e c9c3ad"),
    "stem": hexc("121a0c 1f2c13 2f431c 455e29 60793a 7f9650 a3b56f"),
    "rock": hexc("141516 222425 343737 494d4c 626665 7f8380 9fa29c"),
    "earth": hexc("1b120c 2c1d13 402b1c 573c27 6f4f35 8a6748 a78563"),
}


def write_png(name, img):
    path = os.path.join(PUBLIC, "textures", name + ".png")
    if os.path.exists(path) and not REPAINT: return print("KEPT", name)
    a = np.clip(img, 0, 255).astype(np.uint8); h, w, n = a.shape
    chunk = lambda t, d: struct.pack(">I", len(d)) + t + d + struct.pack(">I", zlib.crc32(t + d))
    raw = b"".join(b"\0" + a[y].tobytes() for y in range(h))
    with open(path, "wb") as f:
        f.write(b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 6 if n == 4 else 2, 0, 0, 0)) + chunk(b"IDAT", zlib.compress(raw, 9)) + chunk(b"IEND", b""))
    print("PAINTED", name)


def noise(w, h, nx, ny, octaves=1, keep=.5, warp=None):
    """Value noise that repeats at the edges, 0..1."""
    X, Y = np.meshgrid(np.arange(w) / w, np.arange(h) / h)
    if warp is not None: X, Y = X + warp[0], Y + warp[1]
    out, total, k = np.zeros((h, w)), 0, 1
    for _ in range(octaves):
        g = rng.random((ny, nx)); x, y = (X % 1) * nx, (Y % 1) * ny
        i, j = np.floor(x).astype(int), np.floor(y).astype(int); fx, fy = x - i, y - j
        fx, fy = fx * fx * (3 - 2 * fx), fy * fy * (3 - 2 * fy)
        at = lambda a, b: g[b % ny, a % nx]
        out += k * ((at(i, j) * (1 - fx) + at(i + 1, j) * fx) * (1 - fy) + (at(i, j + 1) * (1 - fx) + at(i + 1, j + 1) * fx) * fy)
        total += k; k *= keep; nx, ny = nx * 2, ny * 2
    return out / total


BAYER = np.array([[0, 2], [3, 1]]) / 4 - .375


def shade(ramp, v):
    """Shade 0..1 to a colour of the ramp, dithered like the rest of the game's pictures."""
    h, w = v.shape; d = BAYER[np.arange(h)[:, None] % 2, np.arange(w)[None] % 2]
    return RAMP[ramp][np.clip(np.floor(np.clip(v, 0, .999) * 7 + d * .5), 0, 6).astype(int)]


def leaf(img, x, y, angle, length, width, ramp, light, tip=.45, wrap=False, rib=True):
    """One leaf from its stalk at x, y. `tip`: where it is widest. Pixels are drawn whole, so edges stay crisp."""
    h, w = img.shape[:2]; r = int(length + 2)
    ys, xs = np.mgrid[int(y) - r:int(y) + r + 1, int(x) - r:int(x) + r + 1]
    dx, dy = xs - x, ys - y; c, s = math.cos(angle), math.sin(angle)
    u, v = (dx * c + dy * s) / length, -dx * s + dy * c
    p = np.where(u < tip, np.clip(u / tip, 0, 1), np.clip((1 - u) / (1 - tip), 0, 1)) ** .7
    m = (u >= 0) & (u <= 1) & (np.abs(v) <= np.maximum(width / 2 * p, .5))
    if wrap: xs, ys = xs % w, ys % h
    else: m &= (xs >= 0) & (xs < w) & (ys >= 0) & (ys < h)
    t = np.full(u.shape, light) + np.where(v < 0, .09, -.07) + .06 * u
    if rib: t = np.where(np.abs(v) < .6, t + .13, t)
    col = RAMP[ramp][np.clip((t * 7).astype(int), 0, 6)]
    X, Y = xs[m], ys[m]
    img[Y, X, :3] = col[m]
    if img.shape[2] == 4: img[Y, X, 3] = 255


def line(img, x0, y0, x1, y1, ramp, light, thick=1.0):
    n = int(max(abs(x1 - x0), abs(y1 - y0)) * 2 + 2)
    for t in np.linspace(0, 1, n):
        x, y = x0 + (x1 - x0) * t, y0 + (y1 - y0) * t
        for i in range(int(math.floor(x - thick / 2 + .5)), int(math.floor(x + thick / 2 + .5)) + 1):
            j = int(y)
            if 0 <= i < img.shape[1] and 0 <= j < img.shape[0]: img[j, i, :3] = RAMP[ramp][int(np.clip(light * 7, 0, 6))]; img[j, i, 3] = 255


# name: x, y, width, height in the 512 x 512 leaf picture
CELL = {
    "crown": (0, 0, 256, 256), "crown2": (256, 0, 256, 256),
    "fern": (0, 256, 128, 128), "bush": (128, 256, 128, 128), "grass": (256, 256, 128, 128), "bamboo": (384, 256, 128, 128),
    "star": (0, 384, 128, 128), "broad": (128, 384, 128, 128), "palm": (256, 384, 128, 64), "banana": (256, 448, 128, 64),
    "vine": (384, 384, 64, 128), "spike": (448, 384, 64, 128),
}


def leaves_picture():
    sheet = np.zeros((512, 512, 4)); sheet[..., :3] = RAMP["leaf"][2]
    r = lambda a, b: rng.uniform(a, b)

    def cell(name, ramp="leaf"):
        x, y, w, h = CELL[name]; c = np.zeros((h, w, 4)); c[..., :3] = RAMP[ramp][2]
        return c, lambda: sheet.__setitem__((slice(y, y + h), slice(x, x + w)), c)

    def crown(name, ramp, size, slim):
        """Clusters of leaves on twigs, dark behind and light in front, with gaps for the sky."""
        c, done = cell(name, ramp)
        spots = []
        for k in range(46):
            a = r(0, TAU); d = math.sqrt(r(0, 1)) * (100 + 9 * math.sin(3 * a) + 7 * math.sin(5 * a + 1))
            spots.append((128 + math.cos(a) * d, 128 + math.sin(a) * d))
        for x, y in spots[:16]: line(c, 128, 128, x, y, "bark", .3, 2)
        for layer, light in enumerate((.12, .28, .42, .56)):
            for x, y in spots[layer * 7:]:
                turn = r(0, TAU)
                for i in range(9):
                    a = turn + i * TAU / 9 + r(-.3, .3); far = r(2, 13)
                    leaf(c, x + math.cos(a) * far + r(-4, 4), y + math.sin(a) * far + r(-4, 4), a, r(*size), r(*size) * slim, ramp, light + r(-.09, .09))
        done()
    crown("crown", "leaf", (13, 21), .42)
    crown("crown2", "cold", (10, 16), .5)

    c, done = cell("fern")                                       # one frond, stalk at the bottom middle
    for i in range(34):
        t = i / 33; y = 125 - t * 118; L = 56 * math.sin(math.pi * (.16 + .84 * (1 - t)) ** .8) * (1 if t < .9 else .7) * r(.88, 1.04)
        for s in (-1, 1): leaf(c, 64, y, -math.pi / 2 + s * (1.32 - .45 * t), max(L, 5), max(4.2 - 2 * t, 2), "leaf", .34 + .24 * t + r(-.08, .08), .3, rib=False)
    line(c, 64, 127, 64, 8, "stem", .5, 1); done()

    c, done = cell("bush", "cold")                                # a dense spray for thickets, fullest at the foot
    for light, n in ((.12, 60), (.28, 60), (.42, 46), (.56, 26)):
        for _ in range(n):
            a = r(0, TAU); d = math.sqrt(r(0, 1)); x, y = 64 + math.cos(a) * d * 50, 72 + math.sin(a) * d * 50
            leaf(c, x, y, math.atan2(y - 100, x - 64) + r(-.7, .7), r(12, 21), r(6, 9), "cold", light + r(-.08, .08))
    for _ in range(26): leaf(c, r(18, 110), r(104, 118), math.pi / 2 + r(-1.2, 1.2), r(9, 14), 6, "cold", r(.1, .3))
    done()

    c, done = cell("grass")
    for i in range(64):
        x = 64 + r(-44, 44); leaf(c, x, 128, -math.pi / 2 + (x - 64) / 95 + r(-.22, .22), r(46, 118), r(3, 5.5), "stem" if i % 3 else "leaf", .16 + .46 * i / 64 + r(-.06, .06), .3)
    done()

    c, done = cell("bamboo", "stem")
    for k in range(9):
        a = -math.pi / 2 + (k - 4) * .33; L = r(38, 60); x1, y1 = 64 + math.cos(a) * L, 122 + math.sin(a) * L * 1.55
        line(c, 64, 126, x1, y1, "stem", .4, 1)
        for i in range(11):
            t = r(.25, 1); leaf(c, 64 + (x1 - 64) * t, 126 + (y1 - 126) * t, r(-.5, .5) + (math.pi if r(0, 1) < .5 else 0) + .45, r(15, 28), r(3, 5), "stem", r(.25, .66), .3)
    done()

    c, done = cell("star")                                        # embauba: a hand of nine lobes, pale veins
    for i in range(9):
        a = math.pi / 2 + (i + .5) * TAU / 9 * .94 + .19; leaf(c, 64, 64, a, r(52, 61), r(17, 21), "cold", .34 + .16 * (i % 2) + r(-.05, .05), .68)
    done()

    c, done = cell("broad")                                       # a philodendron leaf: heart, cut at the edge
    ys, xs = np.mgrid[0:128, 0:128]; u, v = (122 - ys) / 118, (xs - 63.5) / 56
    half = np.where(u < .3, .98 * np.sqrt(np.clip(u / .3 + .18, 0, 1)), .98 * np.clip((1 - u) / .7, 0, 1) ** .62)
    cuts = (np.abs(((u * 8.5 - np.abs(v) * 2.2) % 1) - .5) < .13) & (np.abs(v) > half * .5)
    m = (u > 0) & (u < 1) & (np.abs(v) < half) & ~cuts
    vein = np.abs(((u * 8.5 - np.abs(v) * 2.2) % 1)) < .1
    t = .38 + .14 * (v < 0) + .1 * u + .1 * vein + .16 * (np.abs(v) < .025) + .1 * (noise(128, 128, 8, 8, 2) - .5)
    c[m, :3] = shade("leaf", t)[m]; c[m, 3] = 255; line(c, 63, 127, 63, 118, "stem", .5, 2); done()

    c, done = cell("palm", "stem")                                # lies along x, stalk on the left
    for i in range(44):
        t = i / 43; x = 4 + t * 112; L = 30 * math.sin(math.pi * (.2 + .8 * (1 - t)) ** .9) + 3
        for s in (-1, 1): leaf(c, x, 32, s * (1.15 - .75 * t), L * 1.12 * r(.85, 1.05), 3.4, "leaf", .3 + .3 * (s < 0) + r(-.1, .08), .3, rib=False)
    line(c, 0, 32, 120, 32, "stem", .62, 1); done()

    c, done = cell("banana", "stem")                              # torn along its veins, as wind does
    ys, xs = np.mgrid[0:64, 0:128]; u, v = xs / 127, (ys - 31.5) / 30
    half = np.clip(np.sin(math.pi * np.clip(u, 0, 1) ** .75), 0, 1) ** .55; k = np.floor(u * 34 + np.abs(v) * 4)
    tear = (((k * 7919) % 11) < 2) & (np.abs(v) > .3)
    m = ((np.abs(v) < half) & ~tear) | ((np.abs(v) < .06) & (u < .97))
    t = .36 + .15 * (v < 0) + .09 * (k % 2) + .24 * (np.abs(v) < .05) + .08 * (noise(128, 64, 8, 4, 2) - .5)
    c[m, :3] = shade("stem", t)[m]; c[m, 3] = 255; done()

    c, done = cell("vine", "leaf")                                # hangs down from the top
    for x0 in (14, 31, 47):
        x, stop = x0, r(80, 126)
        for y in range(0, int(stop)):
            x += r(-.45, .45); line(c, x, y, x, y + 1, "bark", .36, 1)
            if r(0, 1) < .24: leaf(c, x, y, math.pi / 2 + r(-1.4, 1.4), r(7, 12), r(4, 6), "leaf", r(.2, .55))
    done()

    c, done = cell("spike", "stem")                               # one bromeliad leaf
    leaf(c, 32, 127, -math.pi / 2, 124, 30, "stem", .42, .25)
    for y in range(8, 120, 9): c[y:y + 2, :, :3] *= .86
    done()
    write_png("flora_leaves", sheet)


STRIPS = ["furrowed", "mossy", "pale", "stem", "rock", "dead", "fibre", "cut"]


def bark_picture():
    """Eight strips of 128 x 256, each repeating upwards and around."""
    W, H = 128, 256; out = []
    warp = lambda k: (k * (noise(W, H, 3, 4, 2) - .5), 0 * noise(W, H, 2, 2))
    fine = lambda: noise(W, H, 48, 80, 2) - .5

    def moss(img, v, amount, ramp="leaf"):
        m = noise(W, H, 4, 6, 4, .62) + .22 * fine() > 1 - amount; img[m] = shade(ramp, .24 + .5 * v + .3 * fine())[m]; return img
    ridge = np.abs(noise(W, H, 13, 5, 2, .5, warp(.09)) - .5) * 2
    v = .16 + .62 * np.sqrt(ridge) + .26 * fine() + .16 * (noise(W, H, 3, 3, 2) - .5); out.append(moss(shade("bark", v), v, .33))
    ridge = np.abs(noise(W, H, 18, 9, 2, .5, warp(.07)) - .5) * 2
    v = .2 + .42 * np.sqrt(ridge) + .3 * fine(); out.append(moss(shade("bark", v), v, .56))
    Y = np.arange(H)[:, None] + 3 * (noise(W, H, 4, 4) - .5)
    ring = np.minimum(Y % 32, 32 - Y % 32); v = .56 + .2 * (noise(W, H, 5, 9, 3) - .5) + .26 * fine() - .26 * (ring < 1.6) + .1 * ((ring > 1.6) & (ring < 3.4))
    img = shade("pale", v); m = noise(W, H, 6, 9, 3, .6) > .62; img[m] = shade("rock", v + .1)[m]; out.append(moss(img, v, .26, "cold"))
    Y = np.arange(H)[:, None] * np.ones((1, W)); ring = np.minimum(Y % 64, 64 - Y % 64)
    v = .5 + .2 * (noise(W, H, 24, 2) - .5) + .16 * fine() - .3 * (ring < 1.2) + .2 * ((ring >= 1.2) & (ring < 3)); out.append(shade("stem", v))
    crack = np.abs(noise(W, H, 4, 7, 3, .55) - .5); v = .5 + .4 * (noise(W, H, 5, 9, 4, .6) - .5) + .25 * fine() - .3 * (crack < .022); out.append(moss(shade("rock", v), v, .42))
    v = .5 + .5 * (noise(W, H, 26, 3, 2) - .5) + .2 * fine() - .3 * (noise(W, H, 30, 3, 1, .5, warp(.05)) > .8); out.append(moss(shade("pale", v * .8), v, .38))
    v = .26 + .7 * (noise(W, H, 32, 40, 2) - .5) + .2 * (noise(W, H, 6, 10) - .5); out.append(moss(shade("bark", v), v, .3))
    ys, xs = np.mgrid[0:H, 0:W]; d = np.hypot(xs - 63.5, (ys % 128) - 63.5) + 4 * (noise(W, H, 6, 6) - .5)
    v = .52 + .16 * np.sin(d * .9) + .25 * fine() - .004 * d; out.append(shade("dry", v))
    write_png("flora_bark", np.concatenate(out, 1))


def ground_pictures():
    S = 128; n = lambda k, o=3, keep=.55: noise(S, S, k, k, o, keep) - .5
    # Leaf litter: a hundred and seventy leaves over dark soil.
    img = shade("earth", .22 + .5 * n(8) + .3 * n(40, 1))
    for i in range(210):
        ramp = ("dry", "dry", "earth", "dry", "leaf")[int(rng.integers(5))]
        leaf(img, rng.uniform(0, S), rng.uniform(0, S), rng.uniform(0, TAU), rng.uniform(8, 15), rng.uniform(4, 7), ramp, .14 + .36 * i / 210 + rng.uniform(-.09, .09), wrap=True, rib=i > 90)
    write_png("mata_litter", img)
    # Trodden earth with pebbles.
    v = .5 + .55 * n(5, 4) + .3 * n(42, 1); img = shade("earth", v)
    for _ in range(34):
        x, y, r, t = rng.uniform(0, S), rng.uniform(0, S), rng.uniform(1.2, 3), rng.uniform(.35, .65); ys, xs = np.mgrid[-4:5, -4:5]; m = xs ** 2 + (ys * 1.3) ** 2 < r * r
        X, Y = (xs + int(x)) % S, (ys + int(y)) % S; img[Y[m], X[m]] = RAMP["rock"][np.clip(((t - .12 * (ys + xs) / r) * 7).astype(int), 0, 6)][m]
    write_png("mata_earth", img)
    v = .36 + .5 * n(9, 4, .7) + .4 * n(44, 1); img = shade("leaf", v); m = n(5, 3) > .13; img[m] = shade("earth", v)[m]
    write_png("mata_moss", img)
    crack = np.abs(n(4, 4)); v = .46 + .5 * n(6, 4, .6) + .25 * n(44, 1) - .3 * (crack < .02); img = shade("rock", v); m = n(5, 4, .6) > .1; img[m] = shade("leaf", v * .8)[m]
    write_png("mata_rock", img)


# ================================================================== shapes
class Plant:
    """Blender axes: z up. `wood` and `leaves` hold (points, uvs, (lit, sway) per point, normals or None) for every face."""
    made = []

    def __init__(s, name, seed=0):
        s.name, s.wood, s.leaves = name, [], []; s.r = np.random.default_rng(1000 + seed); Plant.made.append(s)

    def u(s, a, b): return float(s.r.uniform(a, b))

    def tube(s, pts, radii, sides, strip, sway=0.0, lit=(1, 1), twist=.0, around=None):
        """A bent, tapering stem. The picture keeps 64 pixels to the metre, and repeats around thick ones."""
        pts = [Vector(p) for p in pts]; k = STRIPS.index(strip); rings, up = [], 0
        around = around or max(1, round(TAU * max(radii) / 2)); per = max(1, sides // around)
        for i, (p, r) in enumerate(zip(pts, radii)):
            d = (pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)]).normalized(); ref = Vector((1, 0, 0)) if abs(d.x) < .9 else Vector((0, 1, 0))
            a = d.cross(ref).normalized(); b = d.cross(a); up += (p - pts[i - 1]).length if i else 0
            rings.append(([p + (a * math.cos(q) + b * math.sin(q)) * r for q in (TAU * j / sides + twist * i for j in range(sides))], up / 4))
        for i in range(len(rings) - 1):
            (A, va), (B, vb) = rings[i], rings[i + 1]; f = [n / (len(rings) - 1) for n in (i, i + 1)]
            e = [(lit[0] + (lit[1] - lit[0]) * q, sway * q * q) for q in f]
            for j in range(sides):
                m = (j + 1) % sides; u0, u1 = [(k + .02 + .96 * q) / 8 for q in ((j % per) / per, (j % per + 1) / per)]
                s.wood.append(([A[j], A[m], B[m], B[j]], [(u0, va), (u1, va), (u1, vb), (u0, vb)], [e[0], e[0], e[1], e[1]], None))
        return pts[-1]

    def cap(s, centre, normal, r, sides=7):
        n = Vector(normal).normalized(); a = n.orthogonal().normalized(); b = n.cross(a)
        ring = [Vector(centre) + (a * math.cos(q) + b * math.sin(q)) * r for q in (TAU * j / sides for j in range(sides))]
        s.wood.append((ring, [((7.5 + .46 * math.cos(q)) / 8, .25 + .23 * math.sin(q)) for q in (TAU * j / sides for j in range(sides))], [(1, 0)] * sides, None))

    def root(s, angle, height, reach, thick, strip, r=.4, sink=.8):
        """A buttress: a fin from the trunk down to the ground."""
        c, q = math.cos(angle), math.sin(angle); out, side = Vector((c, q, 0)), Vector((-q, c, 0)) * thick / 2; k = STRIPS.index(strip)
        top, foot, low, back = out * r * .7 + Vector((0, 0, height)), out * (r + reach), out * (r + reach * 1.12) + Vector((0, 0, -sink)), out * r * .3 + Vector((0, 0, -sink))
        mid = out * (r + reach * .34) + Vector((0, 0, height * .36))
        prof = [back, low, foot, mid, top]
        for sg in (1, -1):
            P = [p + side * sg * (1.6 if i in (0, 4) else 1) for i, p in enumerate(prof)]; uv = [((k + .04 + .9 * min(1, Vector((p.x, p.y)).length / 2)) / 8, p.z / 4) for p in prof]
            for t in ((0, 1, 2), (0, 2, 3), (0, 3, 4)):
                t = t if sg < 0 else t[::-1]; s.wood.append(([P[i] for i in t], [uv[i] for i in t], [(.75 if prof[i].z < .1 else 1, 0) for i in t], None))
        for i in (1, 2, 3):
            a, b = prof[i], prof[i + 1]; f = lambda p, sg, j: p + side * sg * (1.6 if j == 4 else 1)
            s.wood.append(([f(a, 1, i), f(a, -1, i), f(b, -1, i + 1), f(b, 1, i + 1)][::-1], [((k + x) / 8, y / 4) for x, y in ((.4, b.z), (.55, b.z), (.55, a.z), (.4, a.z))], [(1, 0)] * 4, None))

    def card(s, base, along, across, cell, lit=(1, 1), sway=(0, 0), normal=(0, 0, 1), centre=False, flip=False):
        """A flat picture. `along` runs from its foot to its top, `across` from left to right."""
        base, along, across = Vector(base), Vector(along), Vector(across); x, y, w, h = CELL[cell]
        if centre: base = base - along / 2
        u0, u1 = (x + .5) / 512, (x + w - .5) / 512; v0, v1 = 1 - (y + h - .5) / 512, 1 - (y + .5) / 512
        if flip: u0, u1 = u1, u0
        P = [base - across / 2, base + across / 2, base + along + across / 2, base + along - across / 2]; n = Vector(normal).normalized()
        s.leaves.append((P, [(u0, v0), (u1, v0), (u1, v1), (u0, v1)], [(lit[0], sway[0])] * 2 + [(lit[1], sway[1])] * 2, [n] * 4))

    def frond(s, base, angle, length, width, cell, rise=.7, droop=1.2, parts=3, sway=.1, lit=(.5, 1), lying=False):
        """A long leaf bending over under its weight. `lying`: its picture runs along x."""
        out = Vector((math.cos(angle), math.sin(angle), 0)); side = Vector((-out.y, out.x, 0)); p, a = Vector(base), rise; x, y, w, h = CELL[cell]
        pts, dirs = [p], []
        for i in range(parts):
            d = out * math.cos(a) + Vector((0, 0, math.sin(a))); p = p + d * length / parts; pts.append(p); dirs.append(d); a -= droop / parts
        for i in range(parts):
            a, b = i / parts, (i + 1) / parts; n = [(Vector((0, 0, 1)) + out * .5 * q).normalized() for q in (a, b)]
            at = (lambda t, q: ((x + .5 + (w - 1) * t) / 512, 1 - (y + .5 + (h - 1) * q) / 512)) if lying else (lambda t, q: ((x + .5 + (w - 1) * q) / 512, 1 - (y + h - .5 - (h - 1) * t) / 512))
            e = [(lit[0] + (lit[1] - lit[0]) * q, sway * q * q) for q in (a, b)]
            P = [pts[i] - side * width / 2, pts[i] + side * width / 2, pts[i + 1] + side * width / 2, pts[i + 1] - side * width / 2]
            s.leaves.append((P, [at(a, 0), at(a, 1), at(b, 1), at(b, 0)], [e[0], e[0], e[1], e[1]], [n[0], n[0], n[1], n[1]]))

    def crown(s, centre, radius, height, cards, size, cell, sway=.12, low=.34):
        """Cards turned every way in a flattened ball. Dark at the bottom and inside, light on top."""
        centre = Vector(centre)
        for i in range(cards):
            t = (i + .5) / cards; z = 1 - 2 * t; a = i * 2.39996 + s.u(-.3, .3); q = math.sqrt(1 - z * z) * s.u(.62, 1)
            at = Vector((math.cos(a) * q * radius, math.sin(a) * q * radius, z * height)); n = (at + Vector((0, 0, height * .7))).normalized()
            # Those in the middle lie flat and make the roof seen from below. Those around lean out, or from the side there would only be edges.
            out = s.u(.1, .5) + 1.5 * (1 - abs(z)) * s.u(.4, 1); tilt = Vector((math.cos(a) * out, math.sin(a) * out, 1)).normalized(); x = tilt.orthogonal().normalized(); x = Matrix.Rotation(s.u(0, TAU), 3, tilt) @ x; y = tilt.cross(x); k = size * s.u(.82, 1.12)
            lit = low + (1 - low) * (z + 1) / 2
            s.card(centre + at, x * k, y * k, cell, (lit, lit), (sway, sway), n, centre=True)

    def hang(s, at, length, sway=.12, width=.9):
        a = s.u(0, math.pi); s.card(Vector(at) - Vector((0, 0, length)), (0, 0, length), (math.cos(a) * width, math.sin(a) * width, 0), "vine", (.8, .5), (sway, 0), (math.sin(a), -math.cos(a), .5))

    def bromeliad(s, at, size=.5, n=6):
        for i in range(n): s.frond(at, i * TAU / n + s.u(-.2, .2), size * s.u(.8, 1.1), size * .24, "spike", 1.1, 1.1, 2, .01, (.45, 1))

    def tree(s, height, r, bend, crown, strip, sides=7, forks=3, cell="crown", cards=12, size=4.2, spread=3.0, thick=1.5, vines=0, taper=.6):
        """Trunk with a bend, a few boughs, and a crown over each."""
        a = s.u(0, TAU); d = Vector((math.cos(a), math.sin(a), 0)); w = Vector((-d.y, d.x, 0)); H = height
        # Straight at the foot, where bodies and bullets meet it: they hit a plain post there.
        path = [(0, 0, -.8), (0, 0, .15), tuple(d * bend * .08 + w * bend * .05 + Vector((0, 0, H * .3))), tuple(d * bend * .6 + Vector((0, 0, H * .65))), tuple(d * bend + Vector((0, 0, H)))]
        top = s.tube(path, [r * 1.45, r * 1.2, r, r * (1 + taper) / 2, r * taper], sides, strip, .03, (.8, .8), .12)
        for i in range(forks):
            q = a + i * TAU / forks + s.u(-.5, .5); reach = spread * s.u(.55, .9); up = s.u(1.4, 2.6)
            start = Vector(path[3]).lerp(Vector(path[4]), s.u(.35, 1)); knee = start + Vector((math.cos(q) * reach * .55, math.sin(q) * reach * .55, up * .45)); end = start + Vector((math.cos(q) * reach, math.sin(q) * reach, up))
            s.tube([start, knee, end], [r * taper * .62, r * taper * .42, r * .16], 4, strip, .06, (.7, .6))
            s.crown(end + Vector((0, 0, .5)), spread * .62, thick, cards // forks, size, cell)
            for _ in range(vines): s.hang(knee.lerp(end, s.u(0, .8)), s.u(2.2, 5))
        s.crown(top + Vector((0, 0, crown)), spread * .7, thick, cards - cards // forks * (forks - 1), size, cell)
        return Vector(path[2]), top

    def build(s, mats):
        me = bpy.data.meshes.new(s.name); V, F, UV, E, N, M = [], [], [], [], [], []
        for m, faces in enumerate((s.wood, s.leaves)):
            for P, uv, extra, n in faces:
                P = [Vector(p) for p in P]; flat = n or [(P[1] - P[0]).cross(P[2] - P[0]).normalized()] * len(P)
                F.append(range(len(V), len(V) + len(P))); V += [p[:] for p in P]; UV += uv; E += extra; N += [tuple(x) for x in flat]; M.append(m)
        me.from_pydata(V, [], [list(f) for f in F])
        for m in mats: me.materials.append(m)
        for name, data in (("UVMap", UV), ("Extra", E)):
            layer = me.uv_layers.new(name=name); layer.data.foreach_set("uv", np.array(data, np.float32).ravel())
        me.polygons.foreach_set("material_index", M); me.polygons.foreach_set("use_smooth", [True] * len(F)); me.normals_split_custom_set(N); me.update()
        o = bpy.data.objects.new(s.name, me); bpy.context.scene.collection.objects.link(o); s.obj = o; s.tris = sum(len(f) - 2 for f in F)
        return o


def plants():
    p = Plant("giant", 1)                                         # jequitiba
    d = p.tree(17, .85, .8, 1.2, "furrowed", 10, 5, "crown", 46, 6.2, 6.4, 2.6, 2, .62)
    for i in range(6): p.root(i * TAU / 6 + p.u(-.25, .25), p.u(1.5, 2.7), p.u(.9, 1.7), .2, "furrowed", .85)
    p.bromeliad((.75, .1, 5.2), .7)

    p = Plant("tree_a", 2); p.tree(12.5, .36, 1.1, .9, "mossy", 7, 3, "crown2", 27, 4.4, 3.6, 1.9, 1)
    for i in range(3): p.root(i * TAU / 3 + .4, p.u(.5, .9), p.u(.35, .7), .14, "mossy", .34)
    p.bromeliad((.32, .12, 3.6), .5)
    p = Plant("tree_b", 3); p.tree(11, .28, 1.9, .8, "furrowed", 7, 3, "crown", 24, 4.0, 3.1, 1.7, 1)
    p = Plant("tree_c", 4); p.tree(10, .19, .7, .6, "mossy", 6, 2, "crown2", 16, 3.4, 2.2, 1.5, 0)

    p = Plant("embauba", 5)
    top = p.tube([(0, 0, -.8), (.05, 0, 2.5), (-.08, .1, 6), (.1, .1, 10)], [.17, .14, .12, .09], 6, "pale", .06, (.95, .8), around=1)
    for i in range(5):
        q = i * TAU / 5 + p.u(-.3, .3); start = top - Vector((0, 0, p.u(.2, 2.2))); end = start + Vector((math.cos(q) * p.u(1, 1.7), math.sin(q) * p.u(1, 1.7), p.u(.9, 1.7))); p.tube([start, start.lerp(end, .5) - Vector((0, 0, .22)), end], [.06, .05, .035], 4, "pale", .1)
        for j in range(4):
            a = j * TAU / 4 + p.u(0, .8); o = Vector((math.cos(a), math.sin(a), .1)); side = Vector((-o.y, o.x, 0)); p.card(end + o * .6 + Vector((0, 0, p.u(-.15, .15))), o * 1.15, side * 1.15, "star", (.85, 1), (.12, .16), o * .3 + Vector((0, 0, 1)), centre=True)

    p = Plant("palm", 6)
    top = p.tube([(0, 0, -.6), (.1, 0, 2), (.05, .15, 5), (.25, .2, 8.2)], [.13, .1, .09, .085], 6, "pale", .08, (.9, .8), around=1)
    top = p.tube([top, top + Vector((.02, 0, .9))], [.1, .06], 6, "stem", .08)
    for i in range(11): p.frond(top - Vector((0, 0, .08)), i * 2.4, p.u(2.3, 2.9), 1.15, "palm", p.u(.35, 1.15), p.u(1.5, 2.1), 4, .3, (.6, 1), True)

    p = Plant("treefern", 7)
    top = p.tube([(0, 0, -.5), (.1, 0, 1.2), (.05, .12, 2.7)], [.17, .12, .13], 6, "fibre", .02, (.85, .6), around=1)
    for i in range(11): p.frond(top, i * 2.4, p.u(1.6, 2.1), .95, "fern", p.u(.35, .95), p.u(1.2, 1.7), 3, .16, (.5, 1))

    p = Plant("bamboo", 8)
    for i in range(11):
        a = i * 2.4; r = .12 + .045 * i; H = p.u(6, 9.5); o = Vector((math.cos(a), math.sin(a), 0)); lean = p.u(.8, 2.6)
        pts = [o * r + Vector((0, 0, -.4)), o * (r + lean * .12) + Vector((0, 0, H * .4)), o * (r + lean * .5) + Vector((0, 0, H * .78)), o * (r + lean * 1.25) + Vector((0, 0, H))]
        p.tube(pts, [.05, .048, .036, .012], 4, "stem", .35, (.55, 1), around=1)
        for j in range(3):
            b = pts[1].lerp(pts[3], .35 + .3 * j); q = p.u(0, TAU); side = Vector((math.cos(q), math.sin(q), 0)); p.card(b, o * p.u(.5, 1.1) + Vector((0, 0, p.u(.5, 1.1))), side * 1.5, "bamboo", (.6, 1), (.12, .32), o + Vector((0, 0, 1)))

    p = Plant("banana", 9)
    top = p.tube([(0, 0, -.3), (.03, 0, 1), (.08, .04, 2)], [.15, .12, .08], 6, "stem", .02, (.8, .9), around=1)
    for i in range(8): p.frond(top, i * 2.4, p.u(1.6, 2.2), p.u(.55, .7), "banana", p.u(.75, 1.35), p.u(1.4, 2.2), 4, .22, (.65, 1), True)

    for k, (n, L) in enumerate(((8, 1.05), (6, .75))):
        p = Plant("fern_" + "ab"[k], 10 + k)
        for i in range(n): p.frond((0, 0, -.04), i * 2.4 + p.u(-.3, .3), L * p.u(.85, 1.15), L * .52, "fern", p.u(.75, 1.2), p.u(1.1, 1.7), 2, .06, (.42, 1))
    for k, (n, H, W) in enumerate(((7, 2.1, 2.2), (5, 1.35, 1.7))):
        p = Plant("bush_" + "ab"[k], 12 + k)
        for i in range(n):
            a = i * math.pi / n + p.u(-.2, .2); x = Vector((math.cos(a), math.sin(a), 0)); o = Vector((-x.y, x.x, 0)) * p.u(-.35, .35); p.card(o + Vector((0, 0, -.18)), Vector((o.x * .5, o.y * .5, H * p.u(.8, 1.08))), x * W * p.u(.85, 1.1), "bush", (.4, 1), (0, .07), o * 1.4 + Vector((0, 0, 1)), flip=i % 2 > 0)
    p = Plant("broadleaf", 14)
    for i in range(9):
        a = i * 2.4; o = Vector((math.cos(a), math.sin(a), 0)); H = p.u(.35, .95); at = o * p.u(.15, .42) + Vector((0, 0, H)); p.tube([(0, 0, -.05), at], [.014, .01], 3, "stem", .03, (.5, .8), around=1)
        L = p.u(.42, .62); p.card(at - o * .06, o * L + Vector((0, 0, -L * p.u(.05, .6))), Vector((-o.y, o.x, 0)) * L * .95, "broad", (.7, 1), (.03, .06), o * .4 + Vector((0, 0, 1)))
    p = Plant("grass", 15)
    for i in range(3): a = i * math.pi / 3 + .2; p.card((0, 0, -.05), (p.u(-.1, .1), p.u(-.1, .1), .62), (math.cos(a) * .85, math.sin(a) * .85, 0), "grass", (.45, 1), (0, .07))
    p = Plant("bromeliad", 16); p.bromeliad((0, 0, 0), .62, 8)
    p = Plant("sapling", 17)
    top = p.tube([(0, 0, -.2), (.06, .03, 1.3), (-.04, .1, 2.8)], [.03, .024, .012], 4, "mossy", .08, (.6, 1), around=1)
    for i in range(9): a = i * 2.4; o = Vector((math.cos(a), math.sin(a), p.u(.7, 1.5))).normalized(); p.card(Vector((0, .04, .9 + i * .22)), o * p.u(.85, 1.25), Vector((-o.y, o.x, p.u(-.3, .3))).normalized() * p.u(.95, 1.3), "bush", (.6, 1), (.05, .1), o * .5 + Vector((0, 0, 1)))

    p = Plant("log", 18)                                          # lies along x, 5 m
    p.tube([(-2.5, 0, .26), (-.8, .06, .3), (1, -.04, .29), (2.5, .05, .24)], [.36, .34, .32, .27], 8, "mossy", around=1); p.cap((-2.5, 0, .26), (-1, 0, 0), .36, 8); p.cap((2.5, .05, .24), (1, 0, 0), .27, 8)
    p.tube([(.7, 0, .4), (1, .35, .95)], [.1, .06], 5, "dead", around=1)
    for x in (-1.6, .2): p.leaves += [f for f in fern_on((x, .1, .52), p)]
    p = Plant("stump", 19); p.tube([(0, 0, -.5), (0, 0, .1), (.03, 0, .72)], [.46, .36, .31], 8, "dead", around=1); p.cap((.03, 0, .72), (0, 0, 1), .31, 8)
    for i in range(4): p.root(i * TAU / 4 + .3, .45, .4, .14, "dead", .33)

    for k, (sx, sy, sz) in enumerate(((1.0, .8, .72), (.55, .62, .4))):
        p = Plant("rock_" + "ab"[k], 20 + k); bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=2 - k, radius=1); o = bpy.context.object; g = p.r
        V = [Vector((v.co.x * sx, v.co.y * sy, v.co.z * sz)) * float(g.uniform(.84, 1.1)) + Vector((0, 0, sz * .35)) for v in o.data.vertices]
        for f in o.data.polygons:
            P = [V[i] for i in f.vertices]; n = (P[1] - P[0]).cross(P[2] - P[0]).normalized(); a = Vector((-n.y, n.x, 0)); a = a.normalized() if a.length > .1 else Vector((1, 0, 0)); b = n.cross(a)
            uv = [((4.5 + max(-.48, min(.48, q.dot(a) / 2))) / 8, q.dot(b) / 4) for q in P]; p.wood.append((P, uv, [(max(.45, min(1, .6 + q.z)), 0) for q in P], None))
        bpy.data.objects.remove(o, do_unlink=True)


def fern_on(at, p):
    keep, p.leaves = p.leaves, []
    for i in range(5): p.frond(at, i * 2.4, p.u(.45, .65), .3, "fern", 1, 1.3, 2, .04, (.5, 1))
    new, p.leaves = p.leaves, keep
    return new


leaves_picture(); bark_picture(); ground_pictures()
for o in list(bpy.data.objects): bpy.data.objects.remove(o, do_unlink=True)
plants()
mats = [bpy.data.materials.new(n) for n in ("wood", "leaves")]
for p in Plant.made: p.build(mats)
for o in bpy.context.scene.objects: o.select_set(True)
path = os.path.join(PUBLIC, "models", "forest.glb")
bpy.ops.export_scene.gltf(filepath=path, export_format="GLB", use_selection=True, export_yup=True, export_animations=False, export_texcoords=True, export_normals=True)
for i, p in enumerate(Plant.made): p.obj.location.x = i * 6
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(HERE, "forest.blend"), compress=True)
print("RESULT", {p.name: p.tris for p in Plant.made}, "KB", os.path.getsize(path) // 1024)
