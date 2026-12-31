"""Builds the Scavenger: hooded, in a gas mask, wrapped in a pale shawl over dark clothes, with his finds on his back.

Run: blender -b --factory-startup --python build_scavenger.py
Skeleton, hands and clips come from art/human_kit.py, his rifle from art/bolt_rifle.py. The pale cloth and the dim glint in the lenses are there so
that a player who looks carefully can find him while he hides. Lever for the glint: GLINT.
"""
import importlib, math, os, sys
import numpy as np
from mathutils import Matrix, Vector

HERE = globals().get("OUT_DIR") or os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.dirname(HERE))
sys.dont_write_bytecode = True
import human_kit as hk
importlib.reload(hk)              # pick up edits when rerun inside an open Blender
import bolt_rifle
importlib.reload(bolt_rifle)
from human_kit import DZ, J, body_ring, hexc, noise

GLINT = (.30, .17, .04)           # glow of the lenses, before the material makes it six times as bright
RAMPS = {
    "bone": hexc("3b3429 5e5545 877c67 aca189 cabfa6 e1d9c3 f4eeDC"),
    "teal": hexc("070d0e 0d181a 152528 1f363a 2d4b50 41666b 62888b"),
    "slate": hexc("0a0c10 13171d 1e242c 2c343e 3e4854 56626f 78858f"),
    "wrap": hexc("231f1a 3b352d 595145 776d5e 95897a b1a695 cfc6b5"),
    "canvas": hexc("14110b 261f14 3d3221 574831 726044 91805f b5a583"),
}

# Hunched and wary, the head pushed forward. The butt just clears his shawl: mind it when changing a pose
h = hk.Human("Scavenger", HERE, ramps=RAMPS, feet=((.030, -.160), (-.050, .150)), gun="GunRifle", arms=bolt_rifle.BOLT_RIFLE, poses={
    "ready": (0, .020, -.065, 9, 0, -12, 9, -5, 10, -7, -20, 21, -.140, -.390, 1.090, -20, 24),
    "aim": (.030, -.005, -.085, 9, 0, -14, 9, -7, 10, -9, -21, 28, -.150, -.400, 1.265, 0, 0),
    "carry": (0, 0, -.090, 16, 0, 0, 9, 0, 9, 0, -28, 0, -.110, -.400, 1.060, -12, 56),
    "hide": (0, .070, -.455, 16, 0, -10, 14, -4, 12, -5, -30, 16, -.130, -.400, .800, 40, 30),
    "sneak": (0, .020, -.300, 20, 0, -8, 14, -4, 12, -5, -36, 15, -.140, -.440, .930, -6, 20),
})
h.CLOTH = ("cloth1", "cloth2")
h.GAIT = dict(walk=30, stride=.60, run=18, sway=.7)
g = h.shape

# ------------------------------------------------------------------ mask
h.head(density=150)
HEAD = {"head": 1}
for s in (1, -1):                 # goggles: a rim round a sunken lens
    c, d = Vector((s * .034, -.096, 1.624 + DZ)), Vector((s * .26, -1, .02)).normalized()
    g.tube("goggle", [c, c + d * .024, c + d * .025, c + d * .018], [(.026, .027), (.024, .025), (.018, .019), (.017, .018)], [HEAD] * 4, segs=8, ref=(0, 0, 1), density=200, caps=(False, True))
    c, d = Vector((s * .044, -.112, 1.545 + DZ)), Vector((s * .80, -.60, -.22)).normalized()
    g.tube("filter", [c, c + d * .030, c + d * .032, c + d * .046], [(.019, .019), (.019, .019), (.024, .024), (.023, .023)], [HEAD] * 4, segs=8, ref=(0, 0, 1), density=130, caps=(False, True))
g.tube("snout", [(0, -.080, 1.560 + DZ), (0, -.122, 1.560 + DZ), (0, -.146, 1.553 + DZ), (0, -.156, 1.549 + DZ)], [(.046, .054), (.040, .046), (.033, .036), (.025, .028)], [HEAD] * 4,
       segs=8, ref=(0, 0, 1), density=210, caps=(False, True))

# ------------------------------------------------------------------ hood: from its dark inside round the lip and over the back of the head
ZC = 1.602 + DZ


def arch(y, w, top, bottom, lean=0, peak=0, n=12):
    out = []
    for k in range(n):
        a = math.pi + math.tau * k / n; ca, sa = math.cos(a), math.sin(a)
        out.append(Vector((w * math.copysign(abs(sa) ** .85, sa), y - lean * ca, ZC + (top if ca > 0 else bottom) * math.copysign(abs(ca) ** .9, ca) + peak * max(ca, 0) ** 6)))
    return out


LOW = lambda ring, k: [{"head": 1} if p.z > ZC - .045 else {"head": 1 - k, "neck": k} for p in ring]
rings = [arch(-.010, .079, .108, .100), arch(-.098, .086, .112, .106, .012), arch(-.124, .098, .128, .116, .020, .006), arch(-.112, .110, .141, .128, .018, .010), arch(-.055, .120, .150, .142, .008, .012),
         arch(.010, .123, .150, .146, 0, .010), arch(.070, .112, .134, .142, -.004), arch(.118, .084, .094, .120, -.010), arch(.142, .040, .045, .065, -.010)]
g.loft("hood", rings, [LOW(r, .45) for r in rings], density=126, caps=(False, True), inward=4)

# ------------------------------------------------------------------ shawl: a loose roll round the neck, then over both shoulders, long on the left
def drape(ring):
    out = []
    for p in ring:
        s, k = ".L" if p.x > 0 else ".R", min(max((abs(p.x) - .105) / .13, 0), 1)
        up = min(max((p.z - 1.44) / .05, 0), 1) * .5
        out.append({"neck": up, "chest": (1 - up) * (1 - .82 * k), "upper_arm" + s: (1 - up) * .60 * k, "shoulder" + s: (1 - up) * .22 * k})
    return out


wavy = lambda sa, ca, f, p=0: math.sin(f * math.atan2(sa, ca) + p)
HEM = lambda ca, sa: 1.160 - .090 * sa + .030 * max(-ca, 0) - .020 * max(ca, 0) + .016 * wavy(sa, ca, 5, 1)
rings = [body_ring(z, *r, segs=16, power=.88) for z, r in (
    (lambda ca, sa: 1.488 - .016 * max(ca, 0), (.088, -.092, .098)), (lambda ca, sa: 1.492 - .022 * max(ca, 0), (.116, -.128, .124)), (lambda ca, sa: 1.456 - .020 * max(ca, 0), (.136, -.150, .140)),
    (lambda ca, sa: 1.436 - .016 * max(ca, 0), (.158, -.142, .140)), (lambda ca, sa: 1.420 - .024 * abs(ca), (.222, -.154, .150)), (lambda ca, sa: 1.362 - .020 * abs(ca), (.272, -.176, .160)),
    (lambda ca, sa: .5 * 1.350 + .5 * HEM(ca, sa), (.296, -.190, .168)), (HEM, (.300, -.188, .172)))]
g.loft("shawl", rings, [drape(r) for r in rings], density=108)
g.ribbon("shawltail", [(.262, .070, 1.120), (.266, .074, 1.010), (.266, .078, .900), (.262, .080, .800)], [(1, 0, .1)] * 4, (.062, .064, .056, .040),
         [{"chest": .2, "upper_arm.L": .8}, {"cloth1": 1}, {"cloth1": .4, "cloth2": .6}, {"cloth2": 1}], thick=.010, density=95)

# ------------------------------------------------------------------ jacket, belt, trousers
TOR = [(1.440, .110, -.080, .100), (1.380, .170, -.112, .124), (1.300, .182, -.142, .130), (1.235, .172, -.136, .122), (1.155, .158, -.118, .108), (1.080, .154, -.114, .106), (1.000, .166, -.122, .116)]
g.loft("jacket", [body_ring(*r) for r in TOR], [{"chest": 1}] * 3 + [{"chest": .75, "spine": .25}, {"spine": .8, "chest": .2}, {"spine": .75, "hips": .25}, {"hips": .85, "spine": .15}], density=88)
side = lambda ring, k: [{"hips": 1 - k * min(abs(p.x) / .12, 1), "thigh" + (".L" if p.x > 0 else ".R"): k * min(abs(p.x) / .12, 1) + 1e-4} for p in ring]
skirt = [body_ring(z, *r, segs=12) for z, r in ((1.012, (.164, -.122, .116)), (.960, (.186, -.134, .132)), (.880, (.206, -.146, .150)), (lambda ca, sa: .815 + .012 * wavy(sa, ca, 4), (.216, -.150, .160)))]
g.loft("skirt", skirt, [side(r, k) for r, k in zip(skirt, (0, .1, .35, .5))], density=80)
g.loft("belt", [body_ring(z, .168 + o, -.124 - o, .118 + o) for z, o in ((1.030, -.006), (1.026, .008), (.984, .012), (.980, .004))], [{"hips": .9, "spine": .1}] * 4, density=80)
PO = [g.island("pouch", 18, 12), g.island("pouch", 7, 4), g.island("pouch", 7, 4)]
for x, y, a in ((.070, -.142, 14), (.130, -.112, 36), (-.070, -.142, -14)):
    q = Matrix.Rotation(math.radians(a), 3, "Z")
    g.box("pouch", (x, y, .985), q @ Vector((.026, 0, 0)), q @ Vector((0, .016, 0)), (0, 0, .036), {"hips": 1}, share=PO)
g.loft("seat", [body_ring(*r, segs=8) for r in ((.920, .172, -.112, .128), (.865, .184, -.114, .140), (.800, .092, -.062, .088))], [{"hips": 1}] * 3, caps=(False, True), density=60)
g.box("satchel", (-.226, .035, .850), (.030, 0, .004), (0, .088, 0), (-.006, 0, .080), {"hips": .7, "thigh.R": .3}, density=90)
g.box("satchelflap", (-.262, .035, .888), (.005, 0, .001), (0, .092, 0), (-.003, 0, .046), {"hips": .7, "thigh.R": .3}, density=90)

share = h.finger_islands()
for sfx, m, S, A in h.sides():
    up, fo, ha, cl, th, sh, ft = (n + sfx for n in ("upper_arm", "forearm", "hand", "shoulder", "thigh", "shin", "foot"))
    g.tube("sleeve" + sfx, [S((.105, .008, 1.372)), S((.160, .008, 1.366)), S((.196, .009, 1.326)), A("shoulder", "elbow", .42), A("shoulder", "elbow", .84), S(J["elbow"]), A("elbow", "wrist", .20), A("elbow", "wrist", .22)],
           [(.066, .040), (.070, .052), (.068, .058), (.063, .059), (.056, .053), (.054, .054), (.059, .056), (.044, .042)],
           [{"chest": .6, cl: .4}, {cl: .5, up: .5}, {cl: .15, up: .85}, {up: 1}, {up: .85, fo: .15}, {up: .5, fo: .5}, {up: .1, fo: .9}, {fo: 1}], segs=7, density=80)
    t, r = [], []                 # strips of cloth wound round the forearm, each turn standing out over the next
    for i in range(6):
        k = .20 + .125 * i; q = .050 - .0030 * i
        t += [A("elbow", "wrist", k), A("elbow", "wrist", k + .100)]; r += [(q, q * .95), (q - .0065, (q - .0065) * .95)]
    g.tube("bands" + sfx, t, r, [{fo: 1}] * 11 + [{fo: .6, ha: .4}], segs=7, density=92)
    h.hand(sfx, share)
    g.tube("pants" + sfx, [S((.080, .008, .930)), S((.094, .006, .800)), S((.102, -.004, .660)), S((.109, -.012, .560)), S((.112, -.010, .495)), S((.114, .006, .420)), S((.117, .022, .350))],
           [(.116, .090), (.112, .092), (.099, .090), (.086, .081), (.081, .077), (.080, .074), (.066, .062)],
           [{"hips": .6, th: .4}, {"hips": .12, th: .88}, {th: 1}, {th: .9, sh: .1}, {th: .5, sh: .5}, {th: .1, sh: .9}, {sh: 1}], segs=8, power=.92, density=78)
    t, r = [], []
    for i in range(4):
        z = .392 - .060 * i; q = .069 - .0035 * i; y = .014 + .010 * min(i, 1)
        t += [S((.117 + .001 * i, y, z)), S((.117 + .001 * i, y + .002, z - .050))]; r += [(q, q * .95), (q - .008, (q - .008) * .95)]
    g.tube("gaiter" + sfx, t, r, [{sh: 1}] * 7 + [{sh: .8, ft: .2}], segs=7, density=72)
    g.tube("shaft" + sfx, [S((.119, .024, .180)), S((.120, .023, .130)), S((.120, .021, .082))], [(.057, .052), (.058, .051), (.060, .050)], [{sh: .8, ft: .2}, {sh: .4, ft: .6}, {ft: 1}], segs=8, density=80)
    h.shoe(sfx, m)

# ------------------------------------------------------------------ what he found: a pack, a bedroll under it, a dented pot
PACK = {"pack": 1}
g.tube("pack", [(0, .190, 1.440), (0, .206, 1.425), (0, .220, 1.340), (0, .218, 1.200), (0, .200, 1.085), (0, .190, 1.070)],
       [(.030, .090), (.058, .132), (.072, .146), (.076, .150), (.066, .142), (.040, .110)], [PACK] * 6, segs=10, power=.62, density=72, caps=(True, True))
g.box("packflap", (0, .290, 1.375), (.120, 0, 0), (0, .008, .004), (0, .006, .046), PACK, density=78)
g.tube("bedroll", [(x, .184, 1.030) for x in (-.190, -.184, .184, .190)], [(.044, .044), (.058, .058), (.058, .058), (.044, .044)], [PACK] * 4, segs=8, ref=(0, 0, 1), density=80, caps=(True, True))
g.tube("pot", [(.140, .230, 1.250), (.196, .236, 1.236), (.200, .236, 1.235)], [(.044, .044), (.048, .048), (.040, .040)], [PACK] * 3, segs=8, ref=(0, 0, 1), density=85, caps=(False, True))

g.unwrap()

# ------------------------------------------------------------------ paint
X, Y, Z, nx, ny, nz, is_, put, to_end = g.X, g.Y, g.Z, g.nx, g.ny, g.nz, g.is_, g.put, g.to_end
ax, front, ang = np.abs(X), ny < -.1, np.arctan2(X, -Y)
N = lambda fr, s: noise(g.pos, fr if isinstance(fr, tuple) else (fr,) * 3, s) - .5
g.start("teal"); sh = g.sh
lit = .16 * nz - .09 * ny
yo = Y - J["ankle"].y

# --- mask: black rubber, scratched metal, lenses that catch what light there is
put(is_("head"), "web", .40 + lit + .20 * N(40, 3))
sh[is_("head") & front & (np.abs(ax - .063) < .004)] += .14
put(is_("snout"), "gun", .52 + 1.2 * lit + .24 * N(50, 4))
sn = g.full == "snout"; tip = is_("snout") & (ny < -.80)
slots = is_("snout") & (ny < -.35) & (np.abs(Z - 1.553 - DZ) < .024) & (ax < .034)
put(slots & ((ax / .0125) % 1 < .46), "web", .06); sh[slots & ((ax / .0125) % 1 >= .46)] += .16
sh[is_("snout") & (np.abs(Y + .120) < .004)] -= .26
put(is_("filter"), "gun", .50 + 1.2 * lit + .2 * N(60, 5)); sh[is_("filter") & (to_end < 1.5)] += .14
rust = is_("snout", "filter", "pot") & (N(48, 6) > .24); put(rust, "rust", .48)
GO = is_("goggle"); put(GO, "steel", .40 + 1.2 * lit)
lens = GO & (np.hypot(ax - .040, (Z - 1.624 - DZ)) < .0175) & (Y < -.108); put(lens, "web", .12)

# --- pale cloth: long soft folds, worn thin at the edges, dirty at the hem
CLOTH = is_("hood", "shawl", "shawltail")
fold = noise(np.stack([ang * 1.0 + 1.6 * Z, Z * .8, np.zeros_like(Z)], -1), (6.5, 7, 1), 11) - .5
put(CLOTH, "bone", .66 + 1.15 * lit + .52 * fold + .12 * N(70, 12))
SW = is_("shawl")
line = np.abs(((ang * 1.75 + 2.4 * Z + .25 * np.sin(9 * Z)) % 1) - .5); sh[SW & (line < .06) & (Z < 1.44)] -= .24; sh[SW & (line > .06) & (line < .15) & (Z < 1.44)] += .09
roll = np.abs((((Z - 1.44) * 34 + ang * .8) % 1) - .5); sh[SW & (roll < .10) & (Z > 1.435)] -= .24                                # turns of cloth round the neck
sh[SW & (np.abs(to_end - 2.5) < .8)] -= .22; sh[is_("shawltail") & (to_end < 4)] -= .14
dirt = SW & (to_end < 9) & (N((26, 26, 14), 15) > .02) | CLOTH & (N((13, 13, 10), 16) > .30); put(dirt, "wrap", .60 + lit)
patch = SW & front & (np.abs(X - .125) < .034) & (np.abs(Z - 1.215 - .18 * (X - .125)) < .032); put(patch, "teal", .62 + lit)           # mended with a scrap of his jacket
edge = SW & front & (np.maximum(np.abs(X - .125) / .034, np.abs(Z - 1.215 - .18 * (X - .125)) / .032) > .80) & patch; put(edge & (np.floor((X + Z) / .009) % 2 < 1), "bone", .80)
HO = is_("hood"); inside = HO & (g.lv < g.lh * .235) & (Y < .02)              # not the cap at the back
sh[HO & (np.abs(ax - .055 - .10 * np.clip(Y + .1, 0, 1)) < .004) & (Z > ZC)] -= .16; sh[HO & (ax < .005) & (Z > ZC)] -= .20                    # seams
put(inside, "wrap", .16); sh[HO & (np.abs(g.lv - g.lh * .275) < 1.2) & (Y < .02)] += .12

# --- dark clothes
put(is_("jacket", "skirt", "sleeve"), "teal", .52 + 1.1 * lit + .36 * N((18, 18, 10), 21) + .12 * N(85, 22))
JK = is_("jacket", "skirt"); gap = .016 + .22 * np.clip(1.0 - Z, 0, 1); open_ = JK & (ny < -.2) & (X + .012 < gap) & (X + .012 > -gap)
put(open_, "slate", .40 + lit + .2 * N(40, 23)); sh[JK & front & (np.abs(np.abs(X + .012) - gap - .006) < .005)] += .18
sh[is_("skirt") & (to_end < 2)] -= .16; sh[is_("sleeve") & (np.abs(N((14, 14, 26), 24)) < .040)] -= .16; sh[is_("jacket") & (Z > 1.24)] -= .10
put(is_("pants", "seat"), "slate", .54 + lit + .40 * N((16, 16, 9), 41) + .12 * N(85, 42))
sh[is_("pants") & front & (np.abs(np.maximum(np.abs(ax - .112) / .050, np.abs(Z - .520) / .065) - .94) < .07)] -= .20              # knee patches
put(is_("pants", "skirt") & (Z < .62) & (N((18, 18, 13), 46) > .30), "boot", .48)
for part, d in (("bands", .072), ("gaiter", .066)):
    B = is_(part); put(B, "wrap", .58 + 1.1 * lit + .34 * N((40, 40, 26), 51) + .12 * (np.floor(g.lv * 1.0 + .25 * g.lu) % 2))
    k = 12 if part == "bands" else 8; turn = (g.lv / g.lh * (k - 1)) % 2; sh[B & (turn > 1.0)] -= .30; sh[B & (turn < .35)] += .12
put(is_("palm", "finger", "thumb"), "boot", .50 + lit + .26 * N(34, 65)); sh[is_("finger") & (np.abs(g.lv - g.lh * .45) < .8)] -= .16
put(is_("belt"), "boot", .58 + lit + .2 * N(40, 66)); put(is_("belt") & front & (ax < .024) & (np.abs(Z - 1.005) < .015), "steel", .60); put(is_("belt") & front & (ax < .012) & (np.abs(Z - 1.005) < .007), "web", .2)
put(is_("pouch"), "canvas", .56 + lit + .2 * N(40, 67)); sh[is_("pouch") & (np.abs(Z - .998) < .004)] -= .28
put(is_("shaft", "shoe"), "boot", .48 + 1.2 * lit + .22 * N(34, 81))
tongue = is_("shoe") & (nz > .35) & (yo < 0) & (yo > -.100); put(tongue & (np.floor((yo + .3) / .0125) % 2 < 1), "wrap", .56)
SL = is_("sole"); put(SL, "rubber", .50); sh[SL & (Z > .028)] += .18; sh[SL & (Z < .018) & (np.floor((yo + ax) / .017) % 2 < 1)] = .10

# --- luggage
PK = is_("pack", "packflap", "satchel", "satchelflap"); put(PK, "canvas", .56 + lit + .34 * N((20, 20, 14), 71) + .12 * N(80, 72))
sh[is_("packflap", "satchelflap") & ((to_end < 1.6) | (g.lv < 1))] -= .20; sh[is_("pack") & (np.abs(ax - .090) < .009)] -= .22
put(is_("packflap") & (np.abs(ax - .070) < .012), "boot", .56); put(is_("satchelflap") & (np.abs(Y - .035) < .012), "boot", .56)
put(is_("bedroll"), "wrap", .56 + lit + .2 * N(40, 73) + .16 * (np.floor(X / .016) % 2)); put(is_("bedroll") & (np.abs(ax - .100) < .011), "boot", .40)
end = is_("bedroll") & (np.abs(nx) > .8); put(end, "wrap", .42 + .24 * (np.floor(np.hypot(Y - .184, Z - 1.030) / .010) % 2))
put(is_("pot") & ~rust, "steel", .44 + 1.2 * lit + .3 * N(40, 74))

rgb = g.color()
u, v = ax - .040, Z - 1.624 - DZ
bright = lens & (np.abs(v - .004 - .5 * u) < .0052)                              # a slanting reflection across the glass
rgb[lens] = (.10, .065, .03); rgb[bright] = (.80, .52, .20)
g.glow[lens] = [c * .45 for c in GLINT]; g.glow[bright] = GLINT
rgb[g.own < 0] = (.10, .11, .10)

h.rig([rgb], g.glow, bones=(("cloth1", (.262, .070, 1.120), (.266, .076, .955), "upper_arm.L"), ("cloth2", (.266, .076, .955), (.262, .080, .800), "cloth1", True),
                            ("pack", (0, .150, 1.300), (0, .290, 1.300), "chest")))


def alert(h, kit):
    """Freezes, ducks and has the gun on you before he is down."""
    start = kit.idle_pose()
    def snap(pose, **kw):
        h.gun_pose(pose, **kw); h.stand(); h.cloth(8, 4); h.flash(); h.vl.update(); return kit.snap()
    r, a = h.poses["ready"], h.poses["aim"]
    jerk = snap(r, dg=(0, .02, .05), dp=8, br=-6, headd=(-6, 0, -14))
    low = list(a); low[2] -= .16; low[3] += 5; low[6] += 4; low[10] -= 9; low[14] -= .165
    duck = snap(low)
    return [(0, start, "lin"), (.10, jerk, "out"), (.30, duck, "smooth"), (.52, duck, "lin"), (.80, start, "smooth")]


h.clips(sneaky=True, alert=alert, light=("pack",))
h.export()
