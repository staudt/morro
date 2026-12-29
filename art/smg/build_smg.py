"""Builds death-grid's submachine gun viewmodel. Run: blender -b --factory-startup --python build_smg.py
Shape and colours follow raycaster/assets/sheets/smg.png, timings follow WEAPON_DEFS in src/game/weapons.ts."""
import os, sys
HERE = globals().get("OUT_DIR") or os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.dirname(HERE))
import importlib, viewmodel_kit; importlib.reload(viewmodel_kit)
from viewmodel_kit import *

BORE, MUZ, SIGHT = .0660, .3050, .1300                           # bore height, muzzle, centre of the front ring
HIP = (.148, .415, -.176, 10, 22, -6)
ADS = (0, .390, -SIGHT, 0, 0, 0)
RAISED = (.140, .425, -.122, 20, 30, 2)

GRIP = hand("R", (.000, -.016, -.030), (-.20, .93, -.28), (-.95, -.24, .0), bar=(.074, .0305))
TRIG = fingers((0, 88, 46, -3), (62, 84, 40), (62, 80, 34), (60, 76, 28), (.36, .52, .77), (-.10, .98, -.15), (40, 18))
SQUEEZE = {**TRIG, "index": (4, 98, 52, -3)}
GUARD_C = (0, .168, .042)
SUP = hand("L", GUARD_C, (.56, .66, .50), (.40, -.42, .81), bar=(.066, .043))          # under the copper hand guard, thumb up its left side
CUP = fingers((64, 66, 44, 4), (62, 64, 42), (62, 62, 40), (62, 62, 40, -3), (.18, .60, .66), (-.68, .55, .20), (14, 12))
MAGP = Vector((0, .0850, .0100))                                                         # magazine pivot, in its well
ON_MAG = hand("L", (0, .0980, -.0880), (.50, .84, .20), (.85, -.52, .02), bar=(.074, .035))
WRAP = fingers((50, 66, 36, 3), (54, 70, 38), (58, 72, 38), (62, 74, 38, -3), (.52, .55, .65), (-.40, .85, .35), (24, 14))
OPEN = fingers((22, 34, 18, 5), (28, 38, 22), (34, 42, 24), (40, 46, 26, -4), (.72, .55, .42), (-.20, .50, .85), (12, 10))
BOLT = Vector((-.0230, .1280, .0860)); PULL = .060                                       # charging handle, left side
ON_BOLT = hand("L", (-.0420, .1290, .0850), (.80, .50, .32), (.28, -.86, -.42), bar=(.098, .030), slide=.018)
HOOK = fingers((52, 62, 34), (54, 64, 34), (60, 68, 36), (66, 70, 36, -3), (.40, .62, .68), (-.40, .75, .53), (18, 12))

k = Viewmodel("Smg", HERE, at(*HIP), (GRIP, TRIG), (SUP, CUP),
              [("mag", tuple(MAGP), "weapon"), ("bolt", tuple(BOLT), "weapon"), ("trigger", (0, .036, .012), "weapon")]
              + [(f"case{i}", (0, 0, 0), "root") for i in range(4)], muzzle=(0, MUZ, BORE))
for i in range(4): k.frames[f"case{i}"] = k.frames["case0"]
k.arms()

# --- receiver: rounded top over a slab-sided lower, closed by a heavy end cap
k.slab("upper", [(-.108, .0330, .1010, .0235), (.138, .0330, .1010, .0235), (.150, .0380, .0970, .0205)], ch=.36, chb=.16, density=400)
k.slab("cap", [(-.158, .0160, .0890, .0195), (-.153, .0100, .0960, .0255), (-.112, .0080, .1040, .0275), (-.106, .0100, .1030, .0270)], ch=.30, chb=.16, density=430)
k.slab("lower", [(-.108, .0060, .0360, .0170), (.056, .0060, .0360, .0170), (.062, .0060, .0360, .0170)], ch=.12, density=400)
k.slab("well", [(.058, -.0140, .0400, .0190), (.112, -.0140, .0400, .0190), (.117, -.0060, .0400, .0165)], ch=.10, density=430)
k.box("ridge", (0, .040, .1025), .0060, .0560, .0024, density=400)
# --- copper hand guard, cocking tube, stubby barrel with its collars
k.disc("copper", [(.146, .0235), (.150, .0275), (.158, .0275), (.160, .0255), (.198, .0250), (.200, .0265), (.207, .0265), (.210, .0200)], segs=8, z=.0660, density=430, caps=(False, True))
k.disc("barrel", [(.205, .0105), (.224, .0105), (.225, .0150), (.236, .0150), (.237, .0112), (.258, .0112), (.259, .0165), (.276, .0165), (.277, .0125), (.292, .0125), (.293, .0148), (MUZ, .0148)], segs=8, z=BORE, density=430, caps=(False, True))
k.disc("ctube", [(.138, .0100), (.222, .0100), (.226, .0075)], segs=6, z=.0915, density=400, caps=(False, True))
# --- ring front sight on its post
k.prism("post", [(.2610, .0800), (.2740, .0800), (.2715, SIGHT - .0125), (.2635, SIGHT - .0125)], .0036, c=.0010, density=520)
RR = .0140
for j in range(10):
    a0, a1 = TAU * j / 10, TAU * (j + 1) / 10; ring = []
    for a in (a0, a1):
        ring.append([Vector((q * math.sin(a), .2675 + y, SIGHT - q * math.cos(a))) for q, y in ((RR + .0022, -.0030), (RR + .0022, .0030), (RR - .0018, .0030), (RR - .0018, -.0030))])
    shr = k.loft("ringsight", ring, density=520, share=None if j == 0 else shr)
k.box("pin", (0, .2675, SIGHT - .0070), .0011, .0011, .0068, density=600)
# --- rear sight: block, notch ears, a knurled drum on each side
k.box("rearbase", (0, -.052, .1060), .0130, .0170, .0060, density=430)
for s_ in (1, -1):
    k.box("ears", (s_ * .0098, -.052, .1185), .0022, .0070, .0085, density=520)
    rg = [[Vector((s_ * x, -.052 + r_ * math.sin(a), .1120 + r_ * math.cos(a))) for a in (TAU * (j + .5) / 10 for j in range(10))]
          for x, r_ in ((.0125, .0150), (.0135, .0185), (.0200, .0185), (.0206, .0160), (.0216, .0160), (.0222, .0185), (.0285, .0185), (.0298, .0160))]
    k.loft("drum", rg, density=430, caps=(False, True))
# --- pistol grip, guard, trigger, selector, charging handle
k.tube("grip", [(0, -.0060, .0150), (0, -.0080, .0000), (0, -.0130, -.0220), (0, -.0230, -.0560), (0, -.0320, -.0880), (0, -.0330, -.0910)],
       [(.0230, .0150), (.0205, .0150), (.0190, .0155), (.0200, .0160), (.0215, .0165), (.0190, .0140)], segs=8, turn=.5, ref=(0, 1, 0), density=360, caps=(False, True))
k.tube("guard", [(0, .064, .010), (0, .063, -.012), (0, .048, -.022), (0, .024, -.022), (0, .008, -.012)], (.0024, .0055), segs=4, turn=.5, ref=(0, .5, .8), density=360)
k.tube("trigger", [(0, .035, .010), (0, .042, -.004), (0, .038, -.016)], [(.0036, .0034), (.0032, .0036), (.0020, .0034)], "trigger", segs=4, turn=.5, ref=(0, 1, 0), density=420, caps=(False, True))
for s_ in (1, -1): k.box("lever", (s_ * .0185, -.0060, .0200), .0018, .0035, .0105, density=520)
k.tube("handle", [(BOLT.x + .006, BOLT.y, BOLT.z), (BOLT.x - .010, BOLT.y, BOLT.z), (BOLT.x - .011, BOLT.y, BOLT.z), (BOLT.x - .028, BOLT.y + .002, BOLT.z)], [.0042, .0042, .0062, .0056], "bolt", segs=6, density=460, caps=(False, True))
# --- curved magazine with a round on top
def ms(z, o, hy=.0195, hx=.0115): return [Vector((x, MAGP.y + o + y, z + (o * .55 if z < -.02 else 0) - y * o * 7)) for x, y in ((hx, hy), (hx, -hy), (-hx, -hy), (-hx, hy))]
k.loft("mag", [ms(.0330, 0), ms(-.0140, .0005), ms(-.0560, .0060), ms(-.0960, .0170), ms(-.1330, .0330)], "mag", density=430, caps=(True, False))
k.loft("magfloor", [ms(-.1330, .0330, .0215, .0135), ms(-.1400, .0365, .0215, .0135)], "mag", density=430, caps=(True, True))
k.disc("round", [(.070, .0046), (.090, .0046), (.096, .0036), (.101, .0012)], "mag", segs=6, z=.0350, density=420)
sh = None
for i in range(4): sh = k.disc("case", [(-.0095, .0052), (.0095, .0048)], f"case{i}", segs=6, frame=f"case{i}", density=420, caps=(True, True), share=sh)
k.flash(.170, seed=5)


def paint(k):
    is_, put, X, Y, Z = k.is_, k.put, k.X, k.Y, k.Z; L = k.nor @ LIGHT; ax = np.abs(X)
    ST = is_("upper", "cap", "lower", "well", "ridge", "barrel", "ctube", "post", "ringsight", "pin", "rearbase", "ears", "drum", "grip", "guard", "trigger", "lever", "handle", "mag", "magfloor")
    k.metal(ST, "blued", .265, wear=.50, grain=.06, edge=.30)
    k.sh[is_("lower", "well")] -= .06; k.speck(is_("lower", "well", "mag"), "warm", .40, .34, 60, vary=.3)
    # worn copper on every edge and in patches: the signature of this sprite
    wn = noise(k.pos, (85,) * 3, 71)
    put(ST & (k.edge < .95) & (wn > .54), "bronze", .44 + .30 * L + .5 * (wn - .6))
    k.speck(ST & ~is_("grip"), "bronze", .10, .34, 95, 3)
    k.speck(ST & ~is_("grip"), "rust", .04, .52, 150, 9)
    CP = is_("copper"); k.metal(CP, "bronze", .33, wear=.45, grain=.12, light=.30, edge=.26); k.speck(CP, "warm", .26, .30, 100, 4)
    k.sh[CP & (np.floor(np.arctan2(X, Z - BORE) / (TAU / 24)) % 2 < 1) & (Y > .161) & (Y < .197)] -= .15
    fr = is_("barrel") & (Y > .206); put(fr & (wn > .56), "bronze", .34 + .28 * L)
    put(is_("ringsight", "post", "pin") & (wn > .45), "bronze", .38 + .30 * L)
    # ejection port on the right, charging slot on the left, seams, screws
    U = is_("upper"); rt, lf = U & (k.nf[..., 0] > .5), U & (X < -.012)
    put(rt & (np.abs(Z - .0780) < .0095) & (np.abs(Y - .012) < .0240), "gun", .04)
    slot = lf & (np.abs(Z - BOLT.z) < .0040) & (Y > BOLT.y - PULL - .008) & (Y < BOLT.y + .008); put(slot, "gun", .03)
    k.sh[U & (np.abs(Z - .0560) < .0013)] -= .16; put(U & (np.abs(Z - .0585) < .0013) & (wn > .56), "bronze", .46)
    k.sh[U & (np.abs(Y - .1050) < .0014)] -= .18; k.sh[U & (np.abs(Y + .0900) < .0014)] -= .18
    for part, y, z in (("upper", -.080, .0460), ("upper", .020, .0460), ("lower", -.0560, .0200), ("lower", .0420, .0260), ("well", .0700, .0200)):
        s = is_(part) & (np.abs(k.nf[..., 0]) > .7); d = np.hypot(Y - y, Z - z); k.sh[s & (d < .0062)] -= .12; put(s & (d < .0036), "bronze", .56)
    CA = is_("cap"); k.sh[CA & (np.abs(Y + .1200) < .0016)] -= .20
    bk = CA & (k.nf[..., 1] < -.7); k.sh[bk] = (.38 + .22 * noise(k.pos, (70,) * 3, 72) - .8 * np.abs(Z - .055))[bk]
    d = np.hypot(X, Z - .0600); put(bk & (d < .0068), "blued", .10); put(bk & (d < .0052), "bronze", .56); put(bk & (np.abs(Z - .0600) < .0012) & (d < .0046), "gun", .05)
    DR = is_("drum"); rim = DR & (np.abs(k.nf[..., 0]) < .4); ph = np.arctan2(Y + .052, Z - .112) / (TAU / 34); k.sh[rim & ((ph % 1) < .5)] -= .20
    fc = DR & (np.abs(k.nf[..., 0]) > .8); d = np.hypot(Y + .052, Z - .112); k.sh[fc & (np.abs(d - .0105) < .0013)] -= .18; put(fc & (d < .0036), "bronze", .62); put(fc & (np.abs(d - .0050) < .0010), "gun", .06)
    G = is_("grip"); put(G, "gun", .30 + .24 * L + .08 * (noise(k.pos, (200,) * 3, 73) - .5)); k.sh[G & (Z < .004) & (np.floor((Z + .3 * Y) / .0055) % 2 < 1)] -= .10
    M = is_("mag") & (np.abs(k.nf[..., 0]) > .7); u = (k.lu * 0 + (Y - MAGP.y) + np.clip(-Z - .014, 0, 1) * -.25)
    k.sh[M & (np.abs(np.abs(u) - .0085) < .0012)] -= .16; k.sh[M & (np.abs(np.abs(u) - .0060) < .0012)] += .09
    put(k.full == "mag.a", "gun", .08)
    mz = k.full == "barrel.b"; d = np.hypot(X, Z - BORE); put(mz & (d < .0075), "gun", .02)
    B = is_("round", "case"); put(B, "brass", .56 + .26 * L); put(k.full == "case.a", "brass", .36); put(k.full == "case.b", "gun", .06); put(is_("round") & (Y > .091), "bronze", .72)

k.paint(paint); k.finish()

# ------------------------------------------------------------------ poses
CASES = tuple(f"case{i}" for i in range(4))
def pose(P, d=(0, 0, 0, 0, 0, 0)): return at(*(a + b for a, b in zip(P, d)))
def base(W, r=TRIG, **kw): return dict(W=W, R=(W @ GRIP, r), L=(W @ SUP, CUP), **{**dict(hide=CASES), **kw})
def breathe(t, T_=4.0, g=1.0): return tuple(g * v for v in (.0012 * sin(t / T_), 0, .0022 * sin(t / T_, 0, 2), .4 * sin(t / T_, 0, 2), .3 * sin(t / T_), .3 * sin(t / T_)))

def idle(t): return base(pose(HIP, breathe(t)))
def ads(t): return base(pose(ADS, breathe(t, g=.14)))
def walk(t):
    u = t / .8; return base(pose(HIP, (.0085 * sin(u), .003 * cos(u, 0, 2), -.0055 * abs(sin(u)) + .003, .8 * cos(u, 0, 2), .9 * sin(u, .05), 1.5 * sin(u, -.05))))

SHOT, BURST = .075, 8                                            # fireInterval; the loop is eight rounds
def burst(P, g, i, u, hold=1.0):
    """The gun u seconds into round i: it shoves back and throws a case to the right. hold: how much of the braced hold is left."""
    e = math.exp(-u / .024) * min(u / .008 + .35, 1); s1, s2 = flick(i, 1) - .5, flick(i, 2) - .5
    W = pose(P, (.0022 * s1 * e * g, (-.017 * e - .004 * hold) * g, .0036 * e * g, (2.3 * e + .8 * hold) * g, 1.4 * s2 * e * g, 3.0 * s1 * e * g))
    kw = dict(world={}, hide=[], local=dict(bolt=T(0, -.018 * e, 0), trigger=R(14 * smooth(hold), "X")))
    for c in range(4):                                           # each case is in the air for four shots
        n = (i - c) % 4; v = u + n * SHOT; q = (i - n) % BURST
        if v > SHOT * 4 + 1e-6: kw["hide"].append(f"case{c}")
        o = pose(P) @ Vector((.026, .012, .080)); d = pose(P).to_3x3() @ Vector((1.42 + .24 * flick(q, 4), -.28 + .15 * flick(q, 5), 1.25 + .2 * flick(q, 6)))
        kw["world"][f"case{c}"] = Matrix.Translation(o + d * v + Vector((0, 0, -4.9 * v * v))) @ (R(1500 * v + 90 * c, "Z") @ R(900 * v, "X")).to_3x3().to_4x4()
    return W, kw

def fire(P, g):
    def f(t):
        """Loops while the trigger is held, one flash a round. Every round ends in the same pose, so FireEnd can follow any of them."""
        i = int(t / SHOT + 1e-6); u = t - i * SHOT; W, kw = burst(P, g, i, u)
        return base(W, SQUEEZE, flash=(.80 + .40 * flick(i, 3), 360 * flick(i, 7)) if u < .032 else (0, 0), **kw)
    return f

END = .25
def fire_end(P, g):
    """Trigger released: the last cases drop and the gun rocks back to rest."""
    def f(t):
        h = 1 - smooth(t / .20); W, kw = burst(P, g, BURST - 1, SHOT + t, h); n = math.sin(math.pi * min(t / END, 1)) ** 2
        return base(W @ R(-1.1 * n * g, "X") @ T(0, .004 * n * g, 0), track(t, [(0, SQUEEZE), (.20, base(W)["R"][1])]), **kw)
    return f

# Magazine reload, 1.5 s: grab, pull, swap below the frame, seat, run the bolt
def reload(t):
    n, b = kick(t - .86, .03, 14, 2.4), kick(t - 1.235, .02, 16, 2.4)
    P = track(t, [(0, HIP), (.20, RAISED), (.96, RAISED), (1.10, (.146, .420, -.140, 15, 28, -8)), (1.28, (.146, .420, -.140, 15, 28, -8)), (1.5, HIP)])
    W = pose(P, (0, .008 * b, .007 * n, 2.2 * n + 1.0 * b, 0, -2.5 * n + 2 * b))
    M0 = W @ T(*MAGP); rel = T(*MAGP).inverted() @ ON_MAG
    out = W @ T(*(MAGP + Vector((0, .010, -.085)))) @ R(-6, "X"); side = Matrix.Translation((-.072, .410, -.078)) @ (R(22, "Z") @ R(28, "X") @ R(-24, "Y")).to_3x3().to_4x4(); low = Matrix.Translation((-.17, .330, -.46)) @ side.to_3x3().to_4x4()
    M = track(t, [(0, M0), (.24, M0), (.34, out, "i"), (.44, side), (.53, low, "i"), (.56, low), (.70, side, "o"), (.79, out), (.86, M0, "i"), (1.5, M0)])
    x = track(t, [(1.12, 0), (1.215, 1), (1.235, 0, "i")])
    hb = W @ T(0, -PULL * x, 0) @ ON_BOLT; grab = M @ rel; mid = Matrix.Translation(blend(grab, hb, .5).translation + Vector((-.030, -.030, .000))) @ blend(grab, hb, .5).to_3x3().to_4x4()
    if t < .20: H, F = blend(W @ SUP, grab, smooth(t / .18)), track(t, [(0, CUP), (.08, OPEN), (.20, WRAP)])
    elif t < .92: H, F = grab, WRAP
    elif t < 1.215: H, F = track(t, [(.92, grab), (1.01, mid, "i"), (1.10, hb, "o")]), track(t, [(.92, WRAP), (1.00, OPEN), (1.11, HOOK)])
    else: H, F = track(t, [(1.215, hb), (1.28, W @ T(-.045, -.045, .010) @ ON_BOLT, "o"), (1.46, W @ SUP)]), track(t, [(1.215, HOOK), (1.26, OPEN), (1.34, OPEN), (1.47, CUP)])
    if 1.215 <= t < 1.24: H = W @ T(-.006, -PULL, 0) @ ON_BOLT
    d = base(W, local=dict(bolt=T(0, -PULL * x, 0))); d["L"] = (H, F); d["world"] = {"mag": M}; return d

def inspect(t):
    A, B = (.090, .400, -.105, 16, 54, -4), (.110, .410, -.105, 20, 36, 22)
    W = flow(t, [(0, at(*HIP)), (.40, at(*A)), (.95, at(*tuple(a + b for a, b in zip(A, (.004, 0, .003, 3, 4, 2))))), (1.25, at(*B)), (1.85, at(*tuple(a + b for a, b in zip(B, (.004, .004, .010, 6, -8, 4))))), (2.1, at(*tuple(a + b for a, b in zip(B, (.006, .002, .006, 3, -16, 0))))), (2.5, at(*HIP))])
    x = track(t, [(1.45, 0), (1.62, .85), (1.85, .85), (1.91, 0, "i")]); hb = W @ T(0, -PULL * x, 0) @ ON_BOLT
    d = base(W, local=dict(bolt=T(0, -PULL * x, 0))); away = W @ T(-.050, -.030, -.020) @ blend(SUP, ON_BOLT, .5)
    d["L"] = (track(t, [(1.05, W @ SUP), (1.22, away, "i"), (1.40, hb, "o"), (1.90, hb), (2.05, away, "i"), (2.28, W @ SUP, "o")]), track(t, [(1.05, CUP), (1.2, OPEN), (1.42, HOOK), (1.88, HOOK), (2.0, OPEN), (2.3, CUP)])); return d

LOW = (.190, .350, -.500, -36, 28, -14)
k.clip("Idle", idle, 4.0, True)
k.clip("Walk", walk, .8, True)
k.clip("Fire", fire(HIP, 1), SHOT * BURST, True, shots=BURST, interval_s=SHOT, next="FireEnd")
k.clip("FireEnd", fire_end(HIP, 1), END, after="")
k.clip("Ads", ads, 4.0, True)
k.clip("AdsFire", fire(ADS, .45), SHOT * BURST, True, shots=BURST, interval_s=SHOT, next="AdsFireEnd")
k.clip("AdsFireEnd", fire_end(ADS, .45), END, after="", next="Ads")
k.clip("Reload", reload, 1.5, mag_out_s=.24, insert_s=.86, bolt_s=1.235)
k.clip("Inspect", inspect, 2.5)
k.clip("SwitchIn", lambda t: base(at(*track(t, [(0, LOW), (.18, tuple(a + b for a, b in zip(HIP, (0, 0, .006, 3, 0, 0))), "o"), (.25, HIP)]))), .25, after="")
k.clip("SwitchOut", lambda t: base(at(*track(t, [(0, HIP), (.2, LOW, "i")]))), .20, next="")
k.export()
k.preview([("Idle", 0), ("Fire", 0), ("Reload", .44), ("Reload", 1.2)])
