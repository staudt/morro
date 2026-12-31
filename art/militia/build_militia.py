"""Builds the Militia: men who dress and arm themselves like the special police, in plate carriers, in three looks.

Run: blender -b --factory-startup --python build_militia.py
Skeleton, hands and clips come from art/human_kit.py, the guns from art/military_guns.py. The looks lie side by side in one
picture, like the Gangster's. What only one of them wears is an object of its own, Militia_Look0 to Militia_Look2:
0 the operator, bare-headed with a scarf; 1 the breacher, in a helmet and heavy armour; 2 the veteran, in black with a beret.
Their patches are made up on purpose and stand for no real unit.
"""
import importlib, math, os, sys
import numpy as np
from mathutils import Matrix, Vector

HERE = globals().get("OUT_DIR") or os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.dirname(HERE))
sys.dont_write_bytecode = True
import human_kit as hk
importlib.reload(hk)              # pick up edits when rerun inside an open Blender
import military_guns
importlib.reload(military_guns)
from human_kit import DZ, J, body_ring, hexc, noise

RAMPS = {
    "khaki": hexc("1c1810 35301f 565036 7a7250 9d9470 beb592 dcd5b8"),
    "olive": hexc("10130b 1e2414 303a20 455230 5e6c43 7e8b60 a5ae88"),
    "forest": hexc("0a0f0b 131c14 1f2d20 2e4030 415643 5c725d 84967f"),
    "coyote": hexc("1a120a 35261a 574029 7c5e3e 9d7b54 bb9b73 d9c09c"),
    "black": hexc("0a0b0d 131518 1f2226 2e3238 41464d 5a6068 7f868e"),
    "amber": hexc("1a0d04 3a1c06 6b340a a45812 d4862a f0b45c ffe2a8"),
}

# Drilled: square to the target, weight forward. The stocks just clear his armour, helmet and arms: mind them when changing a pose
h = hk.Human("Militia", HERE, ramps=RAMPS, feet=((.045, -.160), (-.055, .150)), gun="GunCarbine", arms=military_guns.MILITARY, poses={
    "ready": (0, .005, -.050, 6, 0, -12, 5, -5, 5, -7, -9, 20, -.140, -.375, 1.130, -24, 20),
    "aim": (.050, 0, -.075, 7, 0, -14, 6, -7, 7, -9, -13, 28, -.160, -.375, 1.300, 0, 0),
    "carry": (0, 0, -.080, 14, 0, 0, 7, 0, 8, 0, -23, 0, -.110, -.390, 1.100, -14, 56),
    "hide": (0, .070, -.455, 16, 0, -10, 14, -4, 12, -5, -30, 16, -.100, -.410, .770, 20, 30),
    "pistol_ready": (0, .005, -.050, 6, 0, -6, 5, -2, 5, -3, -9, 10, -.045, -.350, 1.080, -34, 6),
    "pistol_aim": (0, -.020, -.080, 9, 0, -8, 8, -4, 8, -5, -17, 17, -.035, -.485, 1.375, 0, 0),
})
h.GAIT = dict(walk=28, stride=.68, run=18, sway=.8)
g = h.shape
HEAD = {"head": 1}
PACK, MAGS, KIT = {"pack": 1}, {"mags": 1}, {"kit": 1}      # bones of their own for bulky gear: a fallen body sinks into it instead of lying on top


def trunk(z, x=0):
    """Weights of whatever sits on his trunk at this height, so that armour moves with the shirt under it."""
    c = min(max((z - 1.08) / .18, 0), 1); lo = min(max((1.07 - z) / .10, 0), 1) * .85
    return {"chest": c, "spine": max(1 - c - lo, 0), "hips": lo * (1 - c)} if z > .97 else {"hips": 1}


# ------------------------------------------------------------------ body: combat shirt, trousers, gloves, boots
h.head(density=235); h.neck()
for sfx, m in ((".L", 1), (".R", -1)):
    g.tube("ear", [(m * .070, .004, 1.604 + DZ), (m * .086, .012, 1.606 + DZ)], [(.029, .013), (.027, .015)], [HEAD] * 2, segs=6, ref=(0, 0, 1), density=190, caps=(False, True))
TOR = [(1.446, .104, -.074, .098), (1.380, .168, -.108, .120), (1.300, .176, -.134, .124), (1.200, .160, -.122, .112), (1.090, .150, -.108, .100), (.990, .156, -.110, .108)]
g.loft("shirt", [body_ring(*r) for r in TOR], [{"chest": 1} if r[0] > 1.3 else trunk(r[0]) for r in TOR], density=56)
g.loft("seat", [body_ring(*r, segs=8) for r in ((1.000, .160, -.114, .114), (.930, .178, -.120, .136), (.865, .188, -.118, .144), (.790, .094, -.064, .090))], [{"hips": 1}] * 4, caps=(False, True), density=56)

share = h.finger_islands()
for sfx, m, S, A in h.sides():
    up, fo, ha, cl, th, sh, ft = (n + sfx for n in ("upper_arm", "forearm", "hand", "shoulder", "thigh", "shin", "foot"))
    g.tube("sleeve" + sfx, [S((.096, .008, 1.378)), S((.158, .008, 1.370)), S((.198, .009, 1.328)), A("shoulder", "elbow", .42), A("shoulder", "elbow", .84), S(J["elbow"]), A("elbow", "wrist", .30), A("elbow", "wrist", .80), A("elbow", "wrist", .97)],
           [(.066, .042), (.069, .052), (.067, .058), (.061, .057), (.051, .050), (.050, .050), (.053, .050), (.038, .034), (.032, .028)],
           [{"chest": .6, cl: .4}, {cl: .5, up: .5}, {cl: .15, up: .85}, {up: 1}, {up: .85, fo: .15}, {up: .5, fo: .5}, {up: .1, fo: .9}, {fo: 1}, {fo: .5, ha: .5}], segs=8, density=84)
    h.hand(sfx, share)
    g.tube("pants" + sfx, [S((.082, .008, .930)), S((.096, .006, .800)), S((.104, -.004, .660)), S((.110, -.012, .560)), S((.113, -.010, .490)), S((.115, .008, .400)), S((.118, .022, .270)), S((.119, .022, .205)), S((.119, .022, .200))],
           [(.116, .092), (.113, .095), (.100, .093), (.086, .082), (.081, .077), (.081, .075), (.077, .070), (.072, .066), (.050, .046)],
           [{"hips": .6, th: .4}, {"hips": .12, th: .88}, {th: 1}, {th: .9, sh: .1}, {th: .5, sh: .5}, {th: .1, sh: .9}, {sh: 1}, {sh: 1}, {sh: 1}], segs=8, power=.92, density=72)
    g.tube("pad" + sfx, [S((.112, -.078, .578)), S((.113, -.100, .560)), S((.114, -.106, .505)), S((.115, -.090, .446)), S((.115, -.066, .428))],
           [(.012, .040), (.018, .060), (.022, .064), (.018, .056), (.010, .036)], [{th: .8, sh: .2}, {th: .6, sh: .4}, {th: .4, sh: .6}, {th: .2, sh: .8}, {th: .1, sh: .9}], segs=6, density=96, caps=(True, True))
    g.tube("shaft" + sfx, [S((.119, .024, .225)), S((.120, .023, .150)), S((.120, .021, .082))], [(.055, .050), (.056, .049), (.060, .050)], [{sh: 1}, {sh: .5, ft: .5}, {ft: 1}], segs=8, density=76)
    h.shoe(sfx, m)

# ------------------------------------------------------------------ plate carrier: open at the sides for the arms, straps over the shoulders
TOP = lambda ca, sa: 1.262 + .122 * abs(ca) ** .7
CAR = [(lambda ca, sa: TOP(ca, sa) - .004, .158, -.112, .124), (TOP, .186, -.158, .158), (1.235, .192, -.170, .166), (1.130, .182, -.164, .156), (1.056, .174, -.152, .146), (1.052, .150, -.112, .110)]
rings = [body_ring(*r, segs=12) for r in CAR]
g.loft("vest", rings, [[trunk(p.z) for p in r] for r in rings], density=76)
for s in (1, -1):
    g.ribbon("strap", [(s * .078, -.140, 1.368), (s * .086, -.088, 1.440), (s * .090, .010, 1.462), (s * .088, .096, 1.440), (s * .080, .146, 1.376)], [(0, -1, .4), (0, -.5, 1), (0, 0, 1), (0, .5, 1), (0, 1, .4)],
             (.026, .029, .030, .029, .026), [{"chest": 1}] * 5, thick=.016, density=90)
g.box("plate", (0, -.164, 1.290), (.098, 0, 0), (0, .020, 0), (0, .004, .078), PACK, density=96)
g.box("backplate", (0, .168, 1.255), (.112, 0, 0), (0, .020, 0), (0, 0, .118), PACK, density=70)
g.tube("bladder", [(0, .196, 1.372), (0, .204, 1.352), (0, .206, 1.180), (0, .196, 1.160)], [(.012, .058), (.026, .074), (.028, .076), (.012, .060)], [PACK] * 4, segs=8, power=.7, density=78, caps=(True, True))


def turned(part, x, y, z, a, hx, hy, hz, weights, **kw):
    q = Matrix.Rotation(math.radians(a), 3, "Z")
    g.box(part, (x, y, z), q @ Vector((hx, 0, 0)), q @ Vector((0, hy, 0)), (0, 0, hz), weights, **kw)


MAG = [g.island("magpouch", 17, 13), g.island("magpouch", 7, 4), g.island("magpouch", 7, 4)]
for x, y, a in ((-.076, -.180, -7), (0, -.186, 0), (.076, -.180, 7)):            # three magazines across the stomach
    turned("magpouch", x, y, 1.138, a, .034, .022, .058, MAGS, share=MAG)
    turned("magtop", x, y, 1.206, a, .026, .012, .018, MAGS, density=80)
turned("radio", .148, -.140, 1.250, 40, .030, .020, .058, PACK, density=96)
g.rod("antenna", [(.166, -.140, 1.300), (.176, -.130, 1.440), (.186, -.112, 1.560)], .0045, segs=3)
for i in range(len(g.V) - 9, len(g.V)): g.W[i] = dict(PACK)
turned("utility", -.158, -.106, 1.110, -56, .038, .024, .050, trunk(1.110), density=90)

# ------------------------------------------------------------------ belt and what hangs from it
g.loft("belt", [body_ring(z, .166 + o, -.122 - o, .122 + o) for z, o in ((1.030, -.006), (1.026, .012), (.974, .014), (.970, .002))], [{"hips": 1}] * 4, density=86)
turned("firstaid", .060, .158, .990, 0, .058, .026, .044, KIT, density=84)
turned("beltpouch", -.080, .150, .994, -12, .040, .022, .038, KIT, density=84)
LEGR, LEGL = {"hips": .25, "thigh.R": .75}, {"hips": .25, "thigh.L": .75}
g.box("holster", (-.212, -.004, .800), (.017, 0, .003), (0, .034, 0), (-.004, .006, .082), LEGR, density=100)      # pistol on the right thigh
g.rod("holstergun", [(-.214, .010, .872), (-.216, .040, .920), (-.214, .048, .924)], (.017, .016, .010), flat=.7)
for i in range(len(g.V) - 18, len(g.V)): g.W[i] = dict(LEGR)
g.tube("dump", [(.212, .014, .930), (.224, .014, .900), (.232, .012, .800), (.226, .010, .714), (.214, .010, .700)], [(.050, .012), (.074, .026), (.080, .036), (.070, .032), (.048, .014)], [{"hips": .7, "thigh.L": .3}, {"hips": .5, "thigh.L": .5}, LEGL, LEGL, LEGL],
       segs=8, power=.7, density=84, caps=(True, True))                                                            # the drop bag on the left
for s, sfx in ((1, ".L"), (-1, ".R")):
    g.tube("legstrap", [(s * .099, .002, z) for z in (.772, .748)], [(.113, .106), (.112, .105)], [{"thigh" + sfx: 1}] * 2, segs=8, power=.92, density=70)

# ------------------------------------------------------------------ look 0: a chequered scarf, an earpiece
SCARF = lambda ca, sa: 1.392 - .062 * max(ca, 0) ** 1.4 + .012 * max(-ca, 0) + .010 * math.sin(5 * sa + 2 * ca)
g.loft("look0scarf", [body_ring(z, *r, segs=12, power=.88) for z, r in ((1.490, (.066, -.066, .078)), (1.500, (.090, -.108, .098)), (1.466, (.112, -.136, .118)), (1.436, (.104, -.126, .114)), (1.424, (.136, -.158, .134)), (SCARF, (.152, -.176, .150)))],
       [{"head": .5, "neck": .5}, {"head": .4, "neck": .6}, {"neck": .8, "chest": .2}, {"neck": .5, "chest": .5}, {"neck": .15, "chest": .85}, {"chest": 1}], density=102)
g.tube("look0earpiece", [(.084, -.004, 1.602 + DZ), (.098, -.002, 1.602 + DZ)], [(.020, .017), (.016, .014)], [HEAD] * 2, segs=6, ref=(0, 0, 1), density=150, caps=(False, True))
g.ribbon("look0mic", [(.092, -.014, 1.594 + DZ), (.088, -.060, 1.566 + DZ), (.064, -.106, 1.550 + DZ)], [(1, 0, 0), (1, -.4, 0), (.6, -1, 0)], (.005, .005, .007), [HEAD] * 3, thick=.007, density=120)

# ------------------------------------------------------------------ look 1: helmet, goggles pushed up, collar, shoulder plates, groin plate
RIM = lambda ca, sa: 1.664 - .070 * max(-ca, 0) ** .7 - .062 * abs(sa) ** 3 * (1 if ca < .35 else .3) + DZ
g.loft("look1helmet", [body_ring(z, *r, segs=12, power=.88) for z, r in (
    (RIM, (.080, -.104, .102)), (lambda c, s: RIM(c, s) - .003, (.098, -.126, .122)), (lambda c, s: max(RIM(c, s) + .024, 1.682 + DZ), (.102, -.131, .128)), (1.722 + DZ, (.096, -.120, .121)), (1.756 + DZ, (.074, -.090, .095)), (1.772 + DZ, (.036, -.045, .050)))],
    [HEAD] * 6, density=110, caps=(False, True))
g.box("look1mount", (0, -.132, 1.716 + DZ), (.017, 0, 0), (0, .009, .003), (0, .004, .020), HEAD, density=130)
for s in (1, -1):
    g.box("look1rail", (s * .101, .010, 1.668 + DZ), (.006, 0, 0), (0, .050, 0), (0, 0, .011), HEAD, density=110)
    g.tube("look1cup", [(s * .076, .008, 1.602 + DZ), (s * .108, .010, 1.602 + DZ), (s * .114, .010, 1.602 + DZ)], [(.036, .030), (.036, .030), (.026, .021)], [HEAD] * 3, segs=8, ref=(0, 0, 1), density=110, caps=(False, True))
g.tube("look1goggles", [(-.090, -.062, 1.706 + DZ), (-.062, -.120, 1.704 + DZ), (-.022, -.147, 1.702 + DZ), (.022, -.147, 1.702 + DZ), (.062, -.120, 1.704 + DZ), (.090, -.062, 1.706 + DZ)],
       [(.012, .008), (.026, .016), (.027, .017), (.027, .017), (.026, .016), (.012, .008)], [HEAD] * 6, segs=6, ref=(0, 0, 1), density=170, caps=(True, True))
COL = lambda ca, sa: 1.478 + .030 * max(-ca, 0) - .028 * max(ca, 0)
g.loft("look1collar", [body_ring(z, *r, segs=10, power=.88) for z, r in ((COL, (.092, -.100, .102)), (lambda c, s: COL(c, s) + .002, (.108, -.122, .120)), (1.418, (.128, -.142, .140)), (1.400, (.130, -.144, .142)))],
       [{"chest": .7, "neck": .3}] * 2 + [{"chest": 1}] * 2, density=84)
for s, sfx in ((1, ".L"), (-1, ".R")):
    P = lambda t, o: Vector((s * J["shoulder"].x, J["shoulder"].y, J["shoulder"].z)).lerp(Vector((s * J["elbow"].x, J["elbow"].y, J["elbow"].z)), t) + Vector((s * .80, 0, .60)) * o
    U = {"upper_arm" + sfx: .85, "shoulder" + sfx: .15}
    g.tube("look1shoulder", [P(-.14, .020), P(.02, .034), P(.34, .036), P(.62, .030), P(.64, .024)], [(.050, .026), (.078, .040), (.082, .044), (.074, .040), (.058, .028)], [{"upper_arm" + sfx: .6, "shoulder" + sfx: .4}, U, U, U, U], segs=8, density=76, caps=(True, True))
g.ribbon("look1groin", [(0, -.146, 1.000), (0, -.162, .940), (0, -.166, .860), (0, -.150, .800)], [(0, -1, 0)] * 4, (.070, .078, .070, .044), [{"hips": 1}] * 4, thick=.020, density=84)

# ------------------------------------------------------------------ look 2: beret pulled to the right, dark glasses, sleeves rolled up
BAND = lambda ca, sa: 1.672 - .010 * max(-ca, 0) + DZ


def felt(z, w, front, back, dx, tilt):
    return [Vector((p.x + dx, p.y, p.z + tilt * p.x)) for p in body_ring(z, w, front, back, segs=12, power=.9)]


g.loft("look2beret", [felt(lambda c, s: BAND(c, s) - .010, .081, -.106, .104, 0, 0), felt(BAND, .086, -.113, .110, 0, 0), felt(lambda c, s: BAND(c, s) + .018, .087, -.114, .111, 0, .05), felt(1.724 + DZ, .116, -.128, .124, -.026, .30), felt(1.752 + DZ, .100, -.108, .106, -.024, .30), felt(1.772 + DZ, .056, -.062, .062, -.020, .30)],
       [HEAD] * 6, density=108, caps=(False, True))
g.box("look2badge", (.040, -.118, 1.716 + DZ), (.013, .005, 0), (.003, -.006, 0), (0, -.004, .015), HEAD, density=230)
g.tube("look2glasses", [(-.081, -.020, 1.624 + DZ), (-.070, -.080, 1.623 + DZ), (-.040, -.117, 1.620 + DZ), (0, -.122, 1.626 + DZ), (.040, -.117, 1.620 + DZ), (.070, -.080, 1.623 + DZ), (.081, -.020, 1.624 + DZ)],
       [(.005, .003), (.015, .004), (.017, .005), (.009, .005), (.017, .005), (.015, .004), (.005, .003)], [HEAD] * 7, segs=4, ref=(0, 0, 1), density=240, caps=(True, True))
for sfx, m, S, A in h.sides():
    g.tube("look2cuff", [A("elbow", "wrist", t) for t in (.12, .13, .29, .30)], [(.050, .048), (.062, .060), (.062, .058), (.048, .046)], [{"forearm" + sfx: .9, "upper_arm" + sfx: .1}] * 2 + [{"forearm" + sfx: 1}] * 2, segs=8, density=84)

g.unwrap()

# ------------------------------------------------------------------ paint
X, Y, Z, nx, ny, nz, is_, put, to_end = g.X, g.Y, g.Z, g.nx, g.ny, g.nz, g.is_, g.put, g.to_end
ax, front, ang, ZH = np.abs(X), ny < -.1, np.arctan2(X, -Y), Z - DZ
N = lambda fr, s: noise(g.pos, fr if isinstance(fr, tuple) else (fr,) * 3, s) - .5
lit = .17 * nz - .09 * ny
yo = Y - J["ankle"].y
starts = lambda p: np.char.startswith(g.full, p)


def along(a, b):
    a, b = np.array(J[a][:]), np.array(J[b][:]); q = np.stack([ax, Y, Z], -1) - a; d = b - a
    return (q @ d) / (d @ d)
tu, tf = along("shoulder", "elbow"), along("elbow", "wrist")


def camo(where, k=1.0):
    """Four colours in blocks a few texels wide, long side across, as on cloth cut from a roll."""
    q = np.floor(g.pos / .011) * .011
    f = lambda s, a=26, b=42: noise(q, (a, a, b), s)
    put(where, "khaki", (.55 + lit + .14 * N(85, 2)) * k)
    for m, s, cut, tone in (("olive", 5, .56, .58), ("coyote", 6, .68, .50), ("forest", 7, .66, .56)):
        put(where & (f(s) > cut), m, (tone + lit + .14 * N(85, 2)) * k)
    put(where & (f(8, 44, 60) > .88), "khaki", (.72 + lit) * k)


def webbing(where, lo, hi, step=.026):
    """Rows of sewn tape for hanging pouches on."""
    row = where & (Z > lo) & (Z < hi) & (np.abs(nz) < .6); u = np.where(np.abs(nx) > np.abs(ny), Y, X)
    g.sh[row & ((Z / step) % 1 < .42)] += .13; g.sh[row & (np.abs((Z / step) % 1 - .50) < .09)] -= .20
    g.sh[row & ((Z / step) % 1 < .42) & (np.abs((u / .038) % 1 - .5) < .07)] -= .22


def paint(look):
    skin = ("tan", "skin", "brown")[look]; gear, pouch, boots = (("olive", "coyote", "coyote"), ("coyote", "olive", "coyote"), ("black", "black", "boot"))[look]
    g.start("khaki"); sh = g.sh
    # --- uniform: folds at the joints, a pocket on each thigh behind the bags
    U = is_("shirt", "seat", "sleeve", "pants") | starts("look2cuff") | starts("look1shoulder") | starts("look1groin")
    if look == 2: put(U, "black", .52 + lit + .34 * N((16, 16, 10), 41) + .12 * N(85, 42))
    else: camo(U)
    sh[U] += .20 * N((15, 15, 26), 43)[U]
    SLV, PA = is_("sleeve"), is_("pants")
    for M, v, c in ((SLV, tu, .93), (SLV, tf, .10)): sh[M & (np.abs(v - c) < .025)] -= .14
    sh[PA & (np.abs(N((10, 10, 30), 44)) < .030) & (Z < .42)] -= .16; sh[PA & (to_end < 3)] -= .16
    sh[PA & (np.abs(ny) < .25) & (np.abs(nx) > .8) & (np.abs(Y - .004) < .006)] -= .14                                   # outer seam
    # a round patch below each shoulder, green and black, a white bar over it
    PZ, PY = Z - 1.262, Y - .012; r = np.hypot(PY, PZ); arm = SLV & (np.abs(nx) > .45)
    put(arm & (r < .034), "black", .30); put(arm & (r < .028), "forest", .62 + lit); put(arm & (np.abs(PZ + .004 - .9 * np.abs(PY)) < .0065) & (r < .024), "khaki", .84)
    put(arm & (np.abs(PZ - .047) < .0075) & (np.abs(PY) < .030), "black", .34); put(arm & (np.abs(PZ - .047) < .0030) & (np.abs(PY) < .022) & ((PY / .009) % 1 < .66), "khaki", .80)
    if look == 2:                                          # rolled up: the forearms are bare
        BA = SLV & (tf > .22); put(BA, skin, .58 + .17 * nz - .09 * ny + .13 * N(26, 1)); sh[BA & (np.abs(tf - .40) < .12) & (np.abs(Y) < .025)] += .08
        sh[starts("look2cuff")] += .10
        put(BA & (X > 0) & (np.abs(tf - .86) < .045), "black", .30); put(BA & (X > 0) & (np.abs(tf - .86) < .035) & (ny < -.55), "steel", .62)      # watch
    # --- gloves without fingertips
    put(is_("palm", "finger", "thumb"), "black", .46 + 1.2 * lit + .20 * N(40, 65))
    if look != 1: put(is_("finger", "thumb") & (to_end < g.lh * .24), skin, .46 + lit); sh[is_("finger") & (np.abs(g.lv - g.lh * .30) < .8)] -= .18
    put(is_("palm") & (g.lv < 2.5), "black", .66)
    # --- armour
    dim = -.13 if look == 2 else 0; V = is_("vest", "strap", "plate", "backplate", "belt"); put(V, gear, .54 + dim + 1.1 * lit + .26 * N((22, 22, 16), 51) + .12 * N(90, 52))
    webbing(is_("vest"), 1.060, 1.250); webbing(is_("plate"), 1.215, 1.300); webbing(is_("backplate"), 1.140, 1.370); webbing(is_("belt"), .978, 1.022, .046)
    sh[is_("vest") & (g.lv < 3)] -= .10; sh[is_("plate", "backplate") & ((g.lv < 1.2) | (to_end < 1.2))] -= .18; sh[is_("strap") & (np.abs(np.abs(X) - .087) > .021)] -= .18
    put(is_("strap") & (np.abs(Y + .098) < .012), "black", .30)                                                          # buckles
    tag = is_("plate") & (ny < -.7); put(tag & (np.abs(Z - 1.337) < .017) & (ax < .070), "black", .26); put(tag & (np.abs(Z - 1.337) < .0065) & (ax < .056) & ((X / .0135) % 1 < .68), "khaki", .80)
    flap = is_("plate") & (ny < -.7) & (np.abs(Z - 1.312) < .005); sh[flap] -= .22
    BD = is_("bladder"); put(BD, pouch if look != 1 else gear, .56 + dim * .6 + 1.1 * lit + .24 * N(24, 53)); sh[BD & (np.abs(np.abs(X) - .050) < .005)] -= .22; sh[BD & (np.abs(Z - 1.300) < .005)] -= .20
    PK = is_("magpouch", "utility", "firstaid", "beltpouch", "dump"); put(PK, pouch, .55 + dim * .6 + 1.1 * lit + .26 * N((24, 24, 18), 54) + .12 * N(90, 55))
    MP = is_("magpouch"); sh[MP & ((g.lu / g.lw * 4) % 1 < .10)] -= .20; sh[MP & (np.abs(g.lv - g.lh * .36) < .8)] -= .26; sh[MP & (g.lv < g.lh * .30)] += .10
    put(is_("magtop"), "web", .52 + lit); sh[is_("magtop") & (nz > .7)] = .28
    sh[is_("utility", "firstaid", "beltpouch") & (np.abs(g.lv - g.lh * .34) < .8)] -= .26
    FA = is_("firstaid") & (ny > .7); put(FA & (np.hypot(X - .060, Z - .984) < .024), "khaki", .74); put(FA & (np.minimum(np.abs(X - .060), np.abs(Z - .984)) < .0065) & (np.hypot(X - .060, Z - .984) < .020), "rust", .56)
    DU = is_("dump"); sh[DU & (np.abs(Z - .872) < .006)] -= .26; sh[DU & (np.abs(np.abs(Y - .010) - .040) < .005) & (Z < .872)] -= .18; put(DU & (np.abs(Y - .012) < .010) & (np.abs(Z - .866) < .026), "black", .44)
    put(is_("legstrap"), "black", .42 + lit); put(is_("holster"), "black", .48 + 1.2 * lit + .16 * N(50, 56)); sh[is_("holster") & (np.abs(Z - .860) < .006)] += .20
    put(is_("holstergun"), "web", .44 + lit)
    put(is_("belt") & front & (ax < .028) & (np.abs(Z - 1.000) < .020), "black", .30); put(is_("belt") & front & (ax < .017) & (np.abs(Z - 1.000) < .010), "steel", .52)
    RA = is_("radio"); put(RA, "web", .50 + 1.2 * lit); put(RA & (ny < -.4) & (Z > 1.262) & (Z < 1.286), "olive", .82); sh[RA & (ny < -.4) & (Z < 1.252) & (np.floor(Z / .009) % 2 < 1)] -= .20
    put(is_("antenna"), "web", .26)
    PD = is_("pad"); put(PD, "black" if look == 2 else gear, .48 + 1.2 * lit + .16 * N(40, 57)); sh[PD & (np.abs(Z - .530) < .005)] -= .22; sh[PD & (np.abs(Z - .470) < .005)] -= .22; sh[PD & (N(44, 58) > .30)] += .20
    # --- boots, laced up the shaft
    BO = is_("shaft", "shoe"); put(BO, boots, .52 + 1.2 * lit + .24 * N(34, 81))
    lace = (is_("shoe") & (nz > .35) & (yo < .01) & (yo > -.100)) | (is_("shaft") & (ny < -.75)); sh[lace] -= .12
    put(lace & (np.floor(((yo + .3) * is_("shoe") + Z * is_("shaft")) / .0125) % 2 < 1), "khaki" if look < 2 else "web", .58)
    SL = is_("sole"); put(SL, "rubber" if look < 2 else "web", .46); sh[SL & (Z < .018) & (np.floor((yo + ax) / .017) % 2 < 1)] = .10
    put((BO | SL) & (Z < .11) & (N(24, 84) > .26), "boot", .54); put(is_("pants") & (Z < .46) & (N((18, 18, 13), 46) > .34), "boot", .52)          # mud
    # --- head
    H = is_("head"); EAR = is_("ear"); NK = is_("neck"); F = H & (Y < -.02)
    put(H | EAR | NK, skin, .60 + .17 * nz - .11 * ny + .10 * N(26, 1) + .05 * N(90, 2)); sh[NK] -= .16; sh[EAR & (np.hypot(Y - .008, ZH - 1.606) < .012)] -= .20
    sh[F & (((ax - .031) / .024) ** 2 + ((ZH - 1.622) / .014) ** 2 < 1)] -= .20                                          # sockets
    nose = F & (ax < .013) & (ZH < 1.640) & (ZH > 1.583); sh[nose] += .10; sh[F & (np.abs(ax - .0165) < .0035) & (ZH < 1.612) & (ZH > 1.583)] -= .16; sh[F & (ax < .015) & (np.abs(ZH - 1.5795) < .0030)] -= .30
    sh[F & (np.abs(ax - .046) < .014) & (np.abs(ZH - 1.600) < .008)] += .08; sh[F & (np.abs(ax - .052) < .008) & (np.abs(ZH - 1.572) < .014)] -= .12       # cheekbones, hollow cheeks
    sh[F & (np.abs(ZH - 1.5545) < .0055) & (ax < .021)] -= .10; sh[F & (np.abs(ZH - 1.5500) < .0022) & (ax < .024)] -= .34; sh[F & (np.abs(ZH - 1.5430) < .0030) & (ax < .014)] += .08; sh[F & (np.abs(ZH - 1.5355) < .0025) & (ax < .016)] -= .14
    beard = F & ((ZH < 1.541) | (ax > .040) & (ZH < 1.572) | (np.abs(ZH - 1.5665) < .0058) & (ax < .028)) & (ax < .070)
    if look == 0: sh[beard] -= .15
    if look == 2: put(F & ((np.abs(ZH - 1.5650) < .0072) & (ax < .030) | (np.abs(ax - .0275) < .0055) & (ZH < 1.566) & (ZH > 1.528) | (ZH < 1.539) & (ax < .032)), "hair", .52 + lit + .5 * N(120, 91)); sh[beard & (ax > .040)] -= .10
    put(F & (np.abs(ZH - (1.6375 + .14 * (ax - .012))) < .0042) & (ax > .009) & (ax < .054), "hair", .20)
    hair = H & ((ZH > 1.692 - .22 * np.clip(ax - .045, 0, 1)) & (Y < -.04) | (Y >= -.04) & (ZH > 1.640) | (Y > .012) & (ZH > 1.578) | (np.abs(Y + .022) < .016) & (ZH > 1.598) & (ax > .05))
    put(hair, "hair", .36 + 1.2 * lit + .5 * N(120, 92)); fade = hair & (ZH < 1.662) & (nz < .5); put(fade & ((g.gx + g.gy) % 2 < 1), skin, .34 + lit)
    if look == 1:                                          # a balaclava with one opening for the eyes
        slit = (np.abs(ZH - 1.624) < .0165 - .10 * np.clip(ax - .040, 0, 1)) & (ax < .062) & (Y < -.02)
        put((H | EAR | NK) & ~(slit & H), "black", .50 + 1.2 * lit + .22 * N((60, 60, 24), 93)); sh[H & (np.abs(np.abs(ZH - 1.624) - .0200) < .0028) & (ax < .066) & F] -= .18
        sh[F & (ax < .030) & (np.abs(ZH - 1.552) < .012) & (np.floor(ZH / .006) % 2 < 1)] -= .10
        put((H | NK) & (np.abs(Y + .010 + .9 * (ZH - 1.560)) < .009) & (ax > .035) & (ZH < 1.62), "olive", .56); put(H & (np.abs(ZH - 1.517) < .007) & (Y < -.03), "olive", .52)      # chin strap
    ez = ZH - 1.6200 - .10 * (ax - .031); er = ((ax - .031) / .0155) ** 2 + (ez / .0058) ** 2
    eye = F & (er < 1); iris = eye & (np.abs(ax - .0305) < .0062); lash = F & (er >= 1) & (((ax - .0315) / .019) ** 2 + ((ez - .0022) / .0080) ** 2 < 1) & (ez > 0)
    # --- look 0: scarf and earpiece
    C = starts("look0scarf"); fold = noise(np.stack([ang * .5 + 1.2 * Z, Z * .8, np.zeros_like(Z)], -1), (7, 9, 1), 11) - .5
    put(C, "olive", .52 + 1.1 * lit + .42 * fold); check = (np.floor(ang / .16 + 5 * Z) + np.floor(Z / .015 + 1.2 * fold)) % 2 < 1; put(C & check, "black", .44 + 1.1 * lit + .36 * fold)
    sh[C & (np.abs(((ang * 1.4 + 7 * Z) % 1) - .5) < .06)] -= .20; sh[C & (g.lv < g.lh * .16)] = .10
    fringe = C & (to_end < 2.5); put(fringe & (np.floor(ang / .075) % 2 < 1), "khaki", .60)
    put(starts("look0earpiece") | starts("look0mic"), "web", .44 + 1.2 * lit)
    # --- look 1: helmet with a cloth cover, goggles, heavy plates
    HE = starts("look1helmet"); camo(HE, .96); sh[HE & (g.lv < g.lh * .13)] = .12; sh[HE & (np.abs(ax - .050) < .004) & (Z > 1.690)] -= .20; sh[HE & (np.abs(ZH - 1.700) < .003)] -= .16
    put(HE & (np.abs(ZH - 1.706) < .010) & (Y > -.085) & (Z < 1.735) & (np.abs(nz) < .7), "black", .40 + lit)                                    # goggle strap
    put(starts("look1mount") | starts("look1rail") | starts("look1cup"), "web", .48 + 1.2 * lit); sh[starts("look1cup") & (np.abs(nx) > .8)] += .12
    GO = starts("look1goggles"); put(GO, "web", .40 + 1.2 * lit); lens = GO & (np.abs(ZH - 1.703) < .0165) & (Y < -.085) & (np.abs(nz) < .93); put(lens, "black", .16); sh[lens & (ZH > 1.708)] = .36; put(lens & (np.abs(X - .034 - 1.2 * (ZH - 1.703)) < .0060), "amber", .88)
    for n in ("look1collar", "look1shoulder", "look1groin"):
        M = starts(n); put(M, gear, .56 + 1.1 * lit + .26 * N((22, 22, 16), 51) + .10 * N(90, 52)); sh[M & ((g.lv < 1.5) | (to_end < 1.5))] -= .20
    webbing(starts("look1groin"), .84, .97); sh[starts("look1shoulder") & (np.abs(tu - .30) < .03)] -= .20; put(starts("look1shoulder") & (np.abs(tu - .50) < .05), "black", .36 + lit)
    # --- look 2: beret, badge, glasses
    BE = starts("look2beret"); put(BE, "black", .42 + 1.3 * lit + .22 * N(30, 95) + .10 * N(110, 96)); sh[BE & (g.lv < g.lh * .20)] = .20
    BG = starts("look2badge"); put(BG, "web", .20); put(BG & (np.abs(X - .040) / .012 + np.abs(Z - 1.716 - DZ) / .015 < .85), "steel", .74)
    GL = starts("look2glasses"); put(GL, "web", .10); put(GL & (np.abs(np.abs(X - .036 * np.sign(X)) - .002) < .003) & (np.abs(ZH - 1.625 - .8 * (X - .036 * np.sign(X))) < .006) & (ny < -.2), "steel", .50)
    rgb = g.color()
    rgb[lash] = (.045, .022, .018); rgb[eye] = (.84, .79, .72); rgb[iris] = (.10, .05, .03)
    rgb[g.own < 0] = (.12, .12, .09)
    return rgb


h.rig([paint(i) for i in range(3)], bones=(("pack", (0, .100, 1.300), (0, .220, 1.300), "chest"), ("mags", (0, -.100, 1.140), (0, -.200, 1.140), "spine"), ("kit", (0, .100, .990), (0, .190, .990), "hips")),
      extra=[(f"Look{i}", f"look{i}") for i in range(3)])
h.arm_ob["looks"] = '{"Look0": [0], "Look1": [1], "Look2": [2]}'


def alert(h, kit):
    """Snaps his fist up to stop the others, then points where it is."""
    ready, up = h.poses["ready"], list(h.poses["ready"])
    up[2] -= .03; up[3] += 3; up[11] -= 4; up[15] += 6
    def sign(wrist, along, palm, head):
        h.gun_pose(up, headd=head, left=False)
        h.free_hand(wrist, along, palm, pole=(.9, .1, -.5), shrug=9); h.stand(); h.cloth(); h.flash(); h.vl.update()
        return kit.snap()
    start = kit.idle_pose()
    fist, point = sign((.330, -.170, 1.520), (-.05, .05, 1), (-.2, -1, 0), (-3, 0, -10)), sign((.200, -.420, 1.400), (-.10, -1, .06), (-1, .1, -.1), (3, 0, -14))
    return [(0, start, "lin"), (.18, fist, "out"), (.36, fist, "lin"), (.54, point, "out"), (.68, point, "lin"), (.96, start, "smooth")]


h.clips(alert=alert, light=("pack", "mags", "kit"), ducks=True)
h.export()
