"""Builds the Gangster: shirtless, a T-shirt wound round his head as a mask, in three looks.

Run: blender -b --factory-startup --python build_gangster.py
Skeleton, hands, guns and clips come from art/human_kit.py. The looks lie side by side in one picture: the body is mapped
to the first, and moving the texture a quarter to the right gives the next. Gangster_Jeans belongs to look 1 only, the
others wear shorts. The tattoos are made up on purpose and stand for nobody.
"""
import importlib, math, os, sys
import numpy as np
from mathutils import Vector

HERE = globals().get("OUT_DIR") or os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.dirname(HERE))
sys.dont_write_bytecode = True
import human_kit as hk
importlib.reload(hk)              # pick up edits when rerun inside an open Blender
from human_kit import DZ, J, body_ring, hexc, noise

RAMPS = {
    "ink": hexc("0c1214 141e22 1d2b31 283b42 35494f 475d62 60777a"),
    "grey": hexc("1e2022 34373a 4d5154 696d70 868a8c a3a6a7 c2c4c4"),
    "blue": hexc("0c1220 15213a 203357 2f4a78 446598 6585b3 93add0"),
    "denim": hexc("0e131d 182133 25334c 364a69 4d6485 6d84a2 97a9bf"),
    "black": hexc("08080a 101013 19191e 24242a 323239 46464e 62626b"),
    "print": hexc("2a1208 53230f 853a19 b45a2a d1834a e5ad77 f3d3a8"),
}

# Upright and loose: he isn't hiding from anybody
h = hk.Human("Gangster", HERE, ramps=RAMPS, feet=((.055, -.130), (-.075, .125)), gun="GunShotgun", poses={
    "ready": (0, .015, -.030, 1, 0, -10, 1, -5, 1, -7, -2, 20, -.110, -.275, 1.080, -26, 26),
    "aim": (0, -.020, -.075, 8, 0, -14, 7, -7, 8, -9, -16, 28, -.080, -.335, 1.285, 0, 0),
    "pistol_ready": (0, .015, -.030, 1, 0, -4, 1, -2, 1, -3, -2, 8, -.050, -.310, 1.010, -38, 6),
})
h.CLOTH = ("cloth1", "cloth2")
h.GAIT = dict(walk=28, stride=.70, run=18, sway=1.7)
g = h.shape

# ------------------------------------------------------------------ body
h.head(density=225); h.neck()
TOR = [(1.462, .060, -.050, .070), (1.432, .112, -.070, .098), (1.380, .168, -.108, .118), (1.305, .178, -.136, .124),
       (1.245, .166, -.130, .116), (1.165, .146, -.106, .098), (1.085, .138, -.098, .092), (.985, .143, -.100, .098)]
g.loft("torso", [body_ring(*r, segs=12) for r in TOR],
       [{"chest": .7, "neck": .3}, {"chest": 1}, {"chest": 1}, {"chest": 1}, {"chest": .75, "spine": .25}, {"spine": .8, "chest": .2}, {"spine": .75, "hips": .25}, {"hips": .85, "spine": .15}], density=125)
g.loft("waist", [body_ring(*r, segs=8) for r in ((1.006, .154, -.112, .110), (.990, .160, -.117, .116), (.930, .176, -.118, .134), (.865, .186, -.116, .142), (.790, .094, -.064, .090))],
       [{"hips": 1}] * 5, caps=(False, True), density=96)

share = h.finger_islands()
for sfx, m, S, A in h.sides():
    up, fo, ha, cl, th, sh, ft = (n + sfx for n in ("upper_arm", "forearm", "hand", "shoulder", "thigh", "shin", "foot"))
    g.tube("arm" + sfx, [S((.096, .008, 1.378)), S((.158, .008, 1.370)), S((.196, .009, 1.330)), A("shoulder", "elbow", .38), A("shoulder", "elbow", .58), A("shoulder", "elbow", .86), S(J["elbow"]),
                         A("elbow", "wrist", .16), A("elbow", "wrist", .38), A("elbow", "wrist", .97)],
           [(.066, .040), (.068, .050), (.066, .055), (.058, .054), (.057, .051), (.043, .042), (.041, .042), (.049, .046), (.048, .043), (.029, .025)],
           [{"chest": .6, cl: .4}, {cl: .5, up: .5}, {cl: .15, up: .85}, {up: 1}, {up: 1}, {up: .85, fo: .15}, {up: .5, fo: .5}, {up: .15, fo: .85}, {fo: 1}, {fo: .5, ha: .5}], segs=8, density=108)
    h.hand(sfx, share)
    # wide shorts to the knee, turned in at the hem
    g.tube("shorts" + sfx, [S((.082, .008, .930)), S((.096, .006, .800)), S((.104, -.002, .660)), S((.111, -.009, .545)), S((.113, -.008, .462)), S((.113, -.008, .470))],
           [(.116, .092), (.118, .097), (.108, .099), (.099, .092), (.098, .091), (.066, .062)],
           [{"hips": .6, th: .4}, {"hips": .12, th: .88}, {th: 1}, {th: .85, sh: .15}, {th: .6, sh: .4}, {th: .6, sh: .4}], segs=8, power=.92, density=96)
    g.tube("leg" + sfx, [S((.110, -.012, .600)), S(J["knee"]), S((.114, .012, .410)), S((.117, .026, .310)), S((.119, .025, .180)), S((.120, .022, .085))],
           [(.068, .064), (.058, .054), (.060, .054), (.056, .050), (.037, .034), (.039, .036)],
           [{th: 1}, {th: .5, sh: .5}, {sh: 1}, {sh: 1}, {sh: .9, ft: .1}, {ft: 1}], segs=7, density=92)
    g.tube("jeans" + sfx, [S((.112, -.010, .500)), S((.114, .002, .420)), S((.117, .018, .330)), S((.119, .022, .200)), S((.120, .012, .105)), S((.120, .012, .080))],
           [(.096, .089), (.089, .082), (.083, .075), (.075, .067), (.080, .068), (.084, .070)],
           [{th: .6, sh: .4}, {th: .1, sh: .9}, {sh: 1}, {sh: 1}, {sh: .8, ft: .2}, {sh: .6, ft: .4}], segs=8, density=90)
    h.shoe(sfx, m, .93)

# ------------------------------------------------------------------ the shirt round his head
RIM = lambda ca, sa: (1.600 if ca > 0 else 1.652) + (.030 * (1 - abs(ca)) if ca > 0 else 0) + DZ         # high at the back, below the eyes in front
g.loft("wrap", [body_ring(z, *r, segs=12, power=.86) for z, r in (
    (RIM, (.079, -.108, .100)), (lambda c, s: RIM(c, s) + .003, (.088, -.128, .108)), (1.560 + DZ, (.089, -.132, .108)), (1.522 + DZ, (.086, -.120, .104)), (1.490, (.082, -.100, .098)))],
    [{"head": 1}] * 3 + [{"head": .8, "neck": .2}, {"head": .4, "neck": .6}], density=135)
BROW = lambda ca, sa: (1.638 if ca > 0 else 1.612) - (.026 * (1 - abs(ca)) if ca > 0 else 0) + DZ
g.loft("turban", [body_ring(z, *r, segs=12, power=.86) for z, r in (
    (BROW, (.080, -.102, .104)), (lambda c, s: BROW(c, s) - .002, (.090, -.121, .116)), (1.676 + DZ, (.095, -.124, .121)), (1.720 + DZ, (.083, -.100, .112)), (1.752 + DZ, (.050, -.056, .074)))],
    [{"head": 1}] * 5, density=130, caps=(False, True))
# the shirt's own body hangs open over the collarbones, longer in front
HEM = lambda ca, sa: 1.392 - .085 * max(ca, 0) ** 1.5 + .012 * max(-ca, 0) + .012 * math.sin(5 * sa + 2 * ca)
MIDDLE = lambda ca, sa: 1.425 - .030 * max(ca, 0)
g.loft("cowl", [body_ring(z, *r, segs=14, power=.86) for z, r in (
    (1.505, (.084, -.108, .098)), (1.462, (.094, -.118, .102)), (MIDDLE, (.128, -.136, .120)), (HEM, (.166, -.158, .140)))],
    [{"head": .5, "neck": .5}, {"neck": .8, "chest": .2}, {"neck": .25, "chest": .75}, {"chest": 1}], density=125)
# knotted over his left ear, both sleeves hanging from it
g.tube("knot", [(.078, .020, 1.668 + DZ), (.100, .026, 1.655 + DZ), (.108, .034, 1.630 + DZ), (.098, .040, 1.606 + DZ), (.078, .040, 1.596 + DZ)],
       [(.022, .012), (.032, .020), (.036, .023), (.030, .018), (.020, .010)], [{"head": 1}] * 5, segs=6, density=125)
CL = lambda k: {"head": 1} if k == 0 else {"cloth1": 1} if k == 1 else {"cloth1": .5, "cloth2": .5} if k == 2 else {"cloth2": 1}
for y, x, dz, w, n in ((.012, .012, .016, .030, (.6, -.8, 0)), (.056, .000, -.026, .034, (.9, .4, 0))):
    g.ribbon("tail", [(.100, y * .5 + .017, 1.628 + DZ), (.106 + x * .3, y, 1.580 + DZ), (.112 + x, y + .004, 1.520 + DZ), (.124 + x, y + .008, 1.440 + DZ + dz)], [n] * 4, (w * .5, w * .95, w * 1.15, w * 1.35), [CL(k) for k in range(4)], thick=.016, density=115)

g.unwrap()

# ------------------------------------------------------------------ paint
X, Y, Z, nx, ny, nz, is_, put, to_end = g.X, g.Y, g.Z, g.nx, g.ny, g.nz, g.is_, g.put, g.to_end
ax, front = np.abs(X), ny < -.1
N = lambda fr, s: noise(g.pos, fr if isinstance(fr, tuple) else (fr,) * 3, s) - .5


def along(a, b):
    a, b = np.array(J[a][:]), np.array(J[b][:]); q = np.stack([ax, Y, Z], -1) - a; d = b - a
    return (q @ d) / (d @ d)
tu, tf = along("shoulder", "elbow"), along("elbow", "wrist")


def stamp(where, u, v, art, size):
    """A tattoo drawn as text, one character a texel or so. u, v: metres to the right and up from its middle, as he is seen."""
    a = np.array([[c == "#" for c in row] for row in art.split()])
    i, j = np.floor(a.shape[0] / 2 - v / size).astype(int), np.floor(a.shape[1] / 2 + u / size).astype(int)
    ok = where & (i >= 0) & (i < a.shape[0]) & (j >= 0) & (j < a.shape[1])
    hit = np.zeros_like(where); hit[ok] = a[i[ok], j[ok]]
    return hit


CROWN = "#...#...# ##.###.## ######### .#######. ......... .#######."
CROSS = "..#.. ..#.. ##### ..#.. ..#.. ..#.. ..#.. ..#.."
STAR = "...#... ...#... ####### .#####. ..###.. .##.##. .#...#."
SKULL = ".#####. ####### #..#..# #..#..# ###.### .#####. .#.#.#."


def script(where, u, v, seed, w):
    """A line of handwriting nobody can read."""
    s = np.sin(u * 260 + seed) * .0055 + np.sin(u * 610 + 2 * seed) * .0035
    return where & (np.abs(u) < w) & (np.abs(v - s) < .0036) & (np.sin(u * 95 + seed) > -.86)


def paint(look):
    skin, shirt, stripe = (("tan", "white", None), ("skin", "grey", None), ("brown", "blue", "white"))[look]
    g.start(skin); sh = g.sh
    BARE = is_("torso", "arm", "leg", "palm", "finger", "thumb", "neck", "head")
    put(BARE, skin, .58 + .17 * nz - .09 * ny + .13 * N(26, 1) + .05 * N(90, 2))
    # --- trunk: collarbones, chest, ribs, stomach
    T = is_("torso"); F = T & front
    lines = ((np.abs(Z - (1.268 - .55 * np.clip(ax - .085, 0, 1) + .25 * np.clip(.050 - ax, 0, 1))) < .006) & (ax < .150) & (ax > .012), -.20), \
            ((ax < .006) & (Z < 1.330) & (Z > 1.030), -.14), ((np.abs(Z - 1.385 - .22 * ax) < .007) & (ax > .025) & (ax < .150), .12), \
            ((np.abs(ax - .056 - .10 * (Z - 1.10)) < .006) & (Z < 1.235) & (Z > 1.020), -.12), ((ax < .052) & (np.abs((Z - 1.055) % .052 - .026) < .005) & (Z > 1.055) & (Z < 1.225), -.12), \
            ((ax > .085) & (np.abs((Z + .5 * ax) % .034 - .017) < .004) & (Z > 1.150) & (Z < 1.260), -.09), ((np.abs(ax - .075) < .050) & (np.abs(Z - 1.312) < .022), .06)
    for mask, d in lines: sh[F & mask] += d
    put(F & (((ax - .098) / .010) ** 2 + ((Z - 1.283) / .008) ** 2 < 1), "rust", .20 if look < 2 else .06)
    put(F & (np.hypot(X, Z - 1.062) < .007), skin, .16)
    B = T & (ny > .1); sh[B & (ax < .008)] -= .16; sh[B & (np.abs(ax - .080 - .25 * (Z - 1.30)) < .008) & (Z > 1.19) & (Z < 1.36)] -= .13
    sh[T & (Z > 1.395)] -= .12; sh[T & (Z < 1.020)] -= .10                         # in the shade of the shirt, and above the waistband
    ARM = is_("arm")
    sh[ARM & front & (np.abs(tu - .62) < .14)] += .10; sh[ARM & (np.abs(tu - .30) < .03)] -= .12; sh[ARM & (np.abs(tf - .26) < .13) & (np.abs(Y) < .025)] += .08
    sh[ARM & (np.abs(tf - .02) < .05) & (ny > .2)] -= .12
    LEG = is_("leg"); sh[LEG & front & (np.abs(Z - .505) < .030)] += .10; sh[LEG & front & (np.abs(Z - .462) < .010)] -= .12; sh[LEG & (ny > .3) & (np.abs(Z - .36) < .06)] += .08
    sh[is_("finger") & ((np.abs(g.lv - g.lh * .28) < .7) | (np.abs(g.lv - g.lh * .62) < .7))] -= .16
    sh[is_("neck")] -= .20
    put(BARE & ~is_("head") & (N(17, 63) > .36), "boot", .52)                       # dirt
    # --- tattoos
    ink = np.zeros_like(T); ARML, ARMR = ARM & (X > 0), ARM & (X < 0)
    if look == 0:
        ink |= stamp(F, -X, Z - 1.215, CROWN, .0090) | script(F, X - .085, Z - 1.318, 1.0, .055) | script(F, X + .085, Z - 1.318, 4.0, .055) | script(F, X, Z - 1.105, 2.2, .085)
        ink |= ARML & (np.abs(tu - .62) < .030) | ARML & (np.abs(tu - .73) < .014) | script(ARMR & (nx < 0), Y, (tf - .45) * .23, 3.0, .040)
    elif look == 1:
        ink |= script(F, X, Z - 1.335, 2.0, .125) | script(F, X, Z - 1.315, 5.0, .100) | stamp(F, -X - .075, Z - 1.160, SKULL, .0090)
        ink |= ARMR & (np.abs((tu * 8) % 1 - .5) < .20) & (tu > .35) & (tu < .85) | stamp(ARML & (nx > .2), Y, (tu - .55) * -.27, STAR, .0085)
    else:
        ink |= stamp(F, -X, Z - 1.180, CROSS, .0110) | (ARML & (N((30, 30, 30), 81) + .4 * np.sin(tu * 34) * .5 > .02) & (tu > .10) & (tf < .80))
        ink |= stamp(F, -X + .088, Z - 1.325, STAR, .0085) | script(B, X, Z - 1.340, 1.5, .110)
    put(ink, "ink", .40 + .16 * nz + .30 * N(60, 83) + (.12 if look < 2 else -.10))
    # --- eyes in the slit
    ZH = Z - DZ; H = is_("head") & (Y < -.02)
    sh[H] = np.clip(sh[H] - .12, .18, .62); sh[H & (((ax - .031) / .023) ** 2 + ((ZH - 1.622) / .013) ** 2 < 1)] -= .16
    put(H & (np.abs(ZH - (1.6345 + .10 * (ax - .012))) < .0040) & (ax > .008) & (ax < .056), "hair", .12)
    sh[H & (ax < .005)] += .14
    ez = ZH - 1.6200 - .12 * (ax - .031); er = ((ax - .031) / .0155) ** 2 + (ez / .0060) ** 2
    eye = H & (er < 1); iris = eye & (np.hypot(ax - .0305, ez) < .0056); lash = H & (er >= 1) & (((ax - .0315) / .020) ** 2 + ((ez - .0018) / .0092) ** 2 < 1)
    # --- the shirt on his head: long folds, sweat, a ribbed collar round the eyes
    M = is_("wrap", "turban", "cowl", "knot", "tail"); ang = np.arctan2(X, -Y)
    fold = noise(np.stack([ang * .10 + .55 * Z, ang * .02, Z], -1), (46, 1, 46), 11) - .5
    put(M, shirt, .66 + .15 * nz - .10 * ny + .62 * fold + .10 * N(80, 12))
    sh[is_("cowl")] += (.28 * (noise(np.stack([ang, Z], -1).repeat(2, -1)[..., :3], (7, .1, 9), 13) - .5))[is_("cowl")]
    if stripe:
        band = np.where(is_("cowl"), (Z * 1.0) % .044 < .020, np.where(is_("tail", "knot"), (g.lv % 6) < 2.6, (Z + .30 * X + .10 * Y) % .036 < .016))
        put(M & band, stripe, sh * .96)
    sh[is_("wrap") & (g.lv < 3)] += .06; sh[is_("wrap") & (np.abs(g.lv - 4.5) < .8)] -= .26
    sh[is_("turban") & (np.abs(g.lv - 4.0) < .8)] -= .24
    sh[is_("cowl") & (np.abs(to_end - 2.5) < .7)] -= .20; sh[is_("tail") & (np.abs(to_end - 3) < .7)] -= .20
    sh[is_("wrap") & front & (ax < .040) & (np.abs(ZH - 1.548) < .010)] -= .18                                          # drawn in at the mouth
    crease = np.abs(((ang * 2.1 + 9 * np.abs(Z - 1.40) * np.sign(X)) % 1) - .5)
    sh[is_("cowl") & (crease < .07)] -= .20; sh[is_("cowl") & (crease > .43)] += .08
    grime = M & (N((13, 13, 11), 31) > .22) & ~((Z > 1.50) & front); sh[grime] -= .16             # sweat and dust, never over his face
    # --- shorts or jeans, the elastic of his underpants above them
    D = is_("waist", "shorts", "jeans"); cloth = ("black", "denim", "blue")[look]
    put(D, cloth, .52 + .16 * nz - .08 * ny + .38 * N((16, 16, 9), 41) + .12 * N(85, 42))
    if look == 0:                                          # a loud print, bleached by the sun
        side = np.where(np.abs(nx) > np.abs(ny), Y, X) / .066 + np.floor(Z / .058) * .5
        u, v = side % 1 - .5, (Z / .058) % 1 - .5; r, a = np.hypot(u, v), np.arctan2(v, u)
        put(D & (r < .30 + .10 * np.cos(5 * a)), "print", .66); put(D & (r < .11), "white", .60)
    elif look == 1:
        put(D & front & (np.abs(Z - .660) < .070) & (N((22, 22, 40), 44) > .02), "denim", .84)                            # worn thighs
        sh[D & (np.abs(np.abs(nx) - .98) < .03) & (np.abs(Y - .004) < .008)] += .20
        put(is_("jeans") & (to_end < 2), "denim", .80); sh[is_("jeans") & (np.abs(N((12, 12, 26), 45)) < .035)] -= .18
        sh[is_("jeans")] += .05
    else:
        put(D & (np.abs(nx) > .80) & (np.abs(np.abs(Y - .002) - .014) < .007), "white", .74)
        put(is_("shorts") & (np.abs(to_end - 9) < 1.2), "white", .70)
    if look != 1: sh[is_("shorts") & (np.abs(to_end - 7) < .7)] -= .20
    W = is_("waist"); put(W & (Z > .972), ("white", "black", "grey")[look], .62 + .10 * nz); sh[W & (np.abs(Z - .981) < .004)] -= .26
    sh[W & (np.abs(Z - .966) < .006)] -= .24; sh[W & front & (ax < .006)] -= .18
    # --- worn trainers
    SO, SL = is_("shoe"), is_("sole"); yo = Y - J["ankle"].y; col = ("white", "black", "grey")[look]
    put(SO, col, .56 + .18 * nz - .06 * ny + .24 * N(34, 81))
    tongue = SO & (nz > .35) & (yo < .01) & (yo > -.095); put(tongue & (np.floor((yo + .3) / .0125) % 2 < 1), "white" if look else "black", .62)
    put(SO & (np.abs(nx) > .55) & (np.abs(yo + .045 + .8 * (Z - .055)) < .011), ("blue", "print", "ink")[look], .60)
    put(SL, "white", .50 + .14 * nz); sh[SL & (nz < -.8)] -= .34; put((SO | SL) & (N(24, 84) > .28), "boot", .50)
    rgb = g.color()
    rgb[lash] = (.045, .022, .018); rgb[eye] = (.86, .81, .74); rgb[iris] = (.12, .055, .03)
    rgb[g.own < 0] = (.12, .07, .06)
    return rgb


h.rig([paint(i) for i in range(3)], bones=(("cloth1", (.100, .036, 1.628 + DZ), (.112, .040, 1.535 + DZ), "head"), ("cloth2", (.112, .040, 1.535 + DZ), (.124, .044, 1.430 + DZ), "cloth1", True)),
      extra=(("Jeans", "jeans"),))


def alert(h, kit):
    """Spots someone, throws an arm up to call the others and brings the gun round."""
    ready, up = h.poses["ready"], list(h.poses["ready"])
    up[1] -= .02; up[3] -= 5; up[6] -= 6; up[8] -= 9; up[10] -= 4; up[14] += .06; up[15] += 22
    def wave(wrist, along, head):
        h.gun_pose(up, headd=head, left=False); h.rot("jaw", 14)
        h.free_hand(wrist, along, (0, -1, -.1), pole=(.9, .2, -.4), shrug=12); h.stand(); h.cloth(8, 6); h.flash(); h.vl.update()
        return kit.snap()
    start = kit.idle_pose()
    a, b = wave((.330, -.060, 1.720), (-.10, .10, 1), (-4, 0, -12)), wave((.260, -.260, 1.690), (-.25, -.75, .75), (2, 0, -6))
    return [(0, start, "lin"), (.20, a, "out"), (.36, b, "smooth"), (.50, a, "smooth"), (.80, start, "smooth")]


h.clips(alert=alert)
h.export()
