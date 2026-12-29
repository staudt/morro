"""Builds death-grid's .38 revolver viewmodel. Run: blender -b --factory-startup --python build_revolver.py
Shape and colours follow raycaster/assets/sheets/revolver-*.png, timings follow WEAPON_DEFS in src/game/weapons.ts."""
import os, sys
HERE = globals().get("OUT_DIR") or os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.dirname(HERE))
import importlib, viewmodel_kit; importlib.reload(viewmodel_kit)
from viewmodel_kit import *

BORE, CYL, CR, CH, MUZ = .0735, .0585, .0222, .0142, .1960      # bore and cylinder axis height, cylinder radius, chamber circle, muzzle
SIGHT = .1040                                                    # top of the red post, level with the rear notch
HIP = (.112, .360, -.136, 13, 17, -6)
ADS = (0, .310, -SIGHT, 0, 0, 0)

AX = Vector((0, .30, .954))                                      # the grip leans back
GRIP = hand("R", (.000, -.018, -.016), (-.22, .925, -.30), (-.95, -.24, .0), bar=(.074, .0295))
TRIG = fingers((0, 90, 48, -3), (66, 88, 48), (68, 90, 48), (70, 90, 48), (.34, .50, .80), (-.10, .98, -.15), (42, 18))
SQUEEZE = {**TRIG, "index": (4, 102, 54, -3)}
THUMB_UP = {**TRIG, "tdir": (.62, .42, .66), "tcurl": (20, 10)}
# left hand: finger tips and thumb round the loader, which sits in front of the palm
PINCH = fingers((14, 46, 28, 6), (20, 48, 28), (30, 52, 30), (42, 56, 30), (.30, .52, .80), (-.30, .90, .10), (18, 14))
ELBOW = Vector((-.85, -.25, -.45))                                    # out to the left, clear of the gun
AWAY = at(-.24, .18, -.42) @ hand("L", (0, 0, 0), (.25, .85, .35), (.7, -.2, -.2))
HOLD_D, HOLD_P = (.62, .60, .50), (.74, -.62, -.10)               # it comes in from the left, thumb on the near side
def hold(M): return hand("L", M.translation, HOLD_D, HOLD_P, bar=(.108, .040), slide=.004)

k = Viewmodel("Revolver", HERE, at(*HIP), (GRIP, TRIG), (AWAY, PINCH),
              [("hammer", (0, .001, .054), "weapon"), ("trigger", (0, .037, .027), "weapon"),
               ("crane", (0, .076, .031), "weapon"), ("cylinder", (0, .030, CYL), "crane")]
              + [(f"case{i}", (CH * math.sin(TAU * i / 6), .030, CYL + CH * math.cos(TAU * i / 6)), "cylinder") for i in range(6)]
              + [("loader", (0, 0, 0), "root"), ("rounds", (0, 0, 0), "loader")],
              muzzle=(0, MUZ, BORE), left_idle=False)
k.frames["rounds"] = k.frames["loader"]
k.arms()

# --- frame: a window round the cylinder, built from convex plates
FW = .0108
k.prism("frame", [(.010, .0835), (.090, .0835), (.090, .0915), (.082, .0945), (.020, .0965), (.010, .0930)], FW, c=.0022)              # top strap
k.prism("frame", [(.027, .0950), (.013, .0950), (.0075, .0790), (-.014, .0500), (-.017, .0350), (.004, .0235), (.027, .0235)], FW, c=.0022)
k.prism("frame", [(.022, .0235), (.092, .0235), (.095, .0300), (.092, .0345), (.022, .0345)], FW * .96, c=.0018)
k.prism("frame", [(.079, .0240), (.092, .0240), (.0955, .0320), (.0955, .0880), (.090, .0935), (.079, .0935)], FW, c=.0020)
k.disc("shield", [(.0195, .0150), (.0235, .0205), (.0290, .0212)], segs=10, z=CYL, caps=(True, True))
for s_ in (1, -1):                                                                                                                      # rear sight ears
    k.box("sight", (s_ * .0062, .0165, .0990), .0026, .0045, .0048, density=520)
# --- barrel with rib, ramp and the red post; ejector shroud below
k.disc("barrel", [(.0940, .0155), (.1010, .0155), (.1022, .0138), (MUZ - .003, .0138), (MUZ, .0122)], segs=8, z=BORE, caps=(False, True))
k.prism("rib", [(.092, .0850), (.192, .0850), (.192, .0905), (.092, .0915)], .0048, c=.0012)
k.prism("ramp", [(.150, .0895), (.1915, .0895), (.1915, .0985), (.1800, .0985)], .0034, c=0)
k.box("redsight", (0, .1865, .1005), .0024, .0042, .0036, density=700)
k.disc("lug", [(.0940, .0082), (.1440, .0082), (.1500, .0060)], segs=6, z=.0560, caps=(False, True))
# --- lockwork
k.tube("guard", [(0, .069, .026), (0, .070, .006), (0, .058, -.007), (0, .034, -.0085), (0, .016, .000), (0, .010, .022)], (.0022, .0042), segs=4, turn=.5, ref=(0, .5, .8))
k.tube("trigger", [(0, .036, .028), (0, .0425, .014), (0, .040, .001)], [(.0035, .0030), (.0030, .0032), (.0020, .0030)], "trigger", segs=4, turn=.5, ref=(0, 1, 0), caps=(False, True))
k.prism("hammer", [(.009, .050), (-.007, .050), (-.0175, .0800), (-.0060, .0850), (.004, .0680)], .0042, "hammer", c=.0010)                # shank
k.prism("hammer", [(-.0060, .0760), (.0020, .0800), (.0060, .0935), (.0010, .0940), (-.0085, .0850)], .0036, "hammer", c=.0008)            # nose: the front of the Y
k.prism("hammer", [(-.0080, .0800), (-.0175, .0790), (-.0300, .0930), (-.0290, .1000), (-.0180, .0985)], .0062, "hammer", c=.0012)         # spur
# --- wooden grip
k.tube("wood", [(0, -.0105, .0440), (0, -.0120, .0330), (0, -.0150, .0100), (0, -.0205, -.0160), (0, -.0310, -.0460), (0, -.0430, -.0720), (0, -.0455, -.0770)],
       [(.0100, .0070), (.0205, .0140), (.0195, .0150), (.0185, .0155), (.0200, .0170), (.0225, .0175), (.0170, .0120)], segs=8, turn=.5, ref=(0, 1, 0), caps=(True, True))
# --- crane, fluted cylinder, ejector rod
k.box("crane", (0, .0765, .0440), .0060, .0022, .0150, "crane", caps=(True, True))
k.disc("cylinder", [(.0300, .0205), (.0312, CR), (.0420, CR), (.0480, CR), (.0725, CR * .985), (.0745, CR * .90)], "cylinder", segs=12, turn=0, z=CYL, alt=(1, 1, 1, .84, .84, .86), caps=(True, True))
k.disc("rod", [(.0740, .0040), (.1330, .0040)], "cylinder", segs=6, z=CYL, caps=(False, True))
k.disc("star", [(.0290, .0042), (.0305, .0055)], "cylinder", segs=6, z=CYL, caps=(True, False))
# --- brass: six spent cases in the cylinder, six live rounds on the loader
sh = None
for i in range(6):
    p = k.pivot[f"case{i}"]
    sh = k.disc("case", [(.0286, .0060), (.0300, .0060), (.0304, .0050), (.0560, .0050)], f"case{i}", segs=6, x=p.x, z=p.z, density=420, caps=(True, True), share=sh)
k.disc("knurl", [(-.0145, .0200), (-.0135, .0212), (-.0015, .0212), (0, .0200)], "loader", segs=10, frame="loader", density=420, caps=(True, True))
k.disc("knob", [(-.0300, .0078), (-.0290, .0090), (-.0200, .0090), (-.0190, .0060), (-.0145, .0060)], "loader", segs=8, frame="loader", density=420, caps=(True, False))
sh = None
for i in range(6):
    a = TAU * i / 6
    sh = k.disc("round", [(-.001, .0052), (.0250, .0050), (.0255, .0044), (.0310, .0036), (.0345, .0014)], "rounds", segs=6, x=CH * math.sin(a), z=CH * math.cos(a), frame="rounds", density=420, caps=(False, True), share=sh)
k.flash(.150)


def paint(k):
    is_, put, sh, X, Y, Z = k.is_, k.put, k.sh, k.X, k.Y, k.Z
    ST = is_("frame", "shield", "sight", "barrel", "rib", "ramp", "lug", "guard", "trigger", "hammer", "crane", "cylinder", "rod", "star")
    k.metal(ST, "gun")
    k.speck(ST, "warm", .13, .34, 90, vary=.2)
    k.speck(ST, "bronze", .05, .34, 160, 5)
    k.sh[is_("hammer", "trigger")] += .12
    k.sh[is_("shield")] += .05
    k.sh[(k.base == "barrel") & (np.abs(Y - .1015) < .0012)] -= .22
    mz = k.full == "barrel.b"; r = np.hypot(X, Z - BORE); k.sh[mz] += .10; put(mz & (r < .0078), "gun", .02)
    FL = (k.base == "cylinder") & (Y > .0440) & (Y < .0735); a = np.arctan2(X, Z - CYL) / (TAU / 6); fl = np.abs(a - np.round(a - .5) - .5)
    k.sh[FL & (fl < .20)] -= .17; k.sh[FL & (np.abs(fl - .27) < .05)] += .12
    k.sh[(k.base == "cylinder") & (np.abs(Y - .0405) < .0009)] -= .14
    for cp in ("cylinder.a", "cylinder.b"):
        m = k.full == cp
        for i in range(6):
            p = k.pivot[f"case{i}"]; d = np.hypot(X - p.x, Z - p.z); k.sh[m & (d < .0070)] += .20; put(m & (d < .0050), "gun", .03)
    F = is_("frame") & (np.abs(k.nf[..., 0]) > .8)
    d = np.hypot(Y - .0100, Z - .0400); put(F & (d < .0058), "gun", .10); put(F & (d < .0044), "steel", .40)
    put(F & (d < .0040) & (np.abs(Z - .0400) < .0009), "gun", .05)
    put(is_("redsight"), "red", .60 + .22 * (k.nor @ LIGHT)); k.sh[is_("redsight") & (k.nf[..., 1] < -.5)] = .68
    W = is_("wood"); g = noise(k.pos, (420, 420, 34), 31) - .5
    put(W, "wood", .33 + .27 * (k.nor @ LIGHT) + .16 * g + .10 * (noise(k.pos, (70,) * 3, 32) - .5) + .20 * np.clip((k.nor @ LIGHT - .82) / .1, 0, 1))
    k.sh[W & (np.abs(noise(k.pos, (300, 300, 20), 33) - .5) < .04)] -= .20
    for part in ("case", "round"):
        B = is_(part); put(B, "brass", .50 + .24 * (k.nor @ LIGHT) + .10 * (noise(k.pos, (300,) * 3, 34) - .5))
    CA = k.full == "case.a"; p = k.pivot["case5"]; d = np.hypot(k.lu - k.lw / 2, k.lv - k.lh / 2) / np.maximum(k.lw, 1)
    k.sh[CA] = .66; k.sh[CA & (d > .40)] = .42; put(CA & (d < .20), "steel", .58); k.sh[CA & (d < .20) & (d > .13)] = .20
    put(is_("round") & (k.lv > k.lh * .72), "bronze", .62 + .24 * (k.nor @ LIGHT)); put(k.full == "round.b", "bronze", .80)
    KN = is_("knurl", "knob"); k.metal(KN, "gun", .38)
    side = KN & (np.abs(k.nf[..., 1]) < .5) & (k.lv > 1) & (k.lv < k.lh - 1); k.sh[side & ((np.floor(k.lu) + np.floor(k.lv)) % 2 < 1)] -= .20

k.paint(paint); k.finish()

# ------------------------------------------------------------------ poses
def base(W, r=TRIG, **kw):
    return dict(W=W, R=(W @ GRIP, r), L=(AWAY, PINCH, ELBOW), **{**dict(hide=("loader",)), **kw})

def pose(P, d=(0, 0, 0, 0, 0, 0)): return at(*(a + b for a, b in zip(P, d)))
def breathe(t, T_=4.0, g=1.0): return tuple(g * v for v in (.0012 * sin(t / T_), 0, .0022 * sin(t / T_, 0, 2), .45 * sin(t / T_, 0, 2), .35 * sin(t / T_), .3 * sin(t / T_)))

def idle(t): return base(pose(HIP, breathe(t)))
def ads(t): return base(pose(ADS, breathe(t, g=.16)))
def walk(t):
    u = t / .8; return base(pose(HIP, (.0085 * sin(u), .003 * cos(u, 0, 2), -.0055 * abs(sin(u)) + .003, .8 * cos(u, 0, 2), .9 * sin(u, .05), 1.6 * sin(u, -.05))))

SHOT = 20 / 60                                                   # fireInterval, .34 s, in whole frames
def shot(P, g):
    def f(t):
        """Hammer falls, muzzle climbs, the wrist gives, then the thumb cocks it again."""
        e = 1 - smooth((t - .15) / .18); a, b = e * kick(t, .035, 10, 1.6), e * kick(t - .012, .05, 9, 1.4)      # home by the last frame
        W = pose(P, (.004 * a * g, -.040 * a * g, .012 * b * g, 17 * b * g, -1.5 * a * g, -3.5 * b * g))
        cock = track(t, [(0, 0), (.12, 0), (.20, -34), (.32, 0, "i")])
        turn = track(t, [(.12, 0), (.22, -60)])
        return base(W, track(t, [(0, TRIG), (.016, SQUEEZE), (.07, SQUEEZE), (.16, TRIG)]), flash=((1.15, 25) if t < .018 else (.95, 70) if t < .035 else (.55, 110) if t < .05 else (0, 0)),
                    local=dict(hammer=R(cock, "X"), trigger=R(track(t, [(0, 0), (.016, 14), (.08, 14), (.15, 0)]), "X"), cylinder=R(turn, "Y")))
    return f

# Speedloader reload, 1.5 s. The loader seats at 11/18 of it, as the game expects.
SEAT = 1.5 * 11 / 18
UP = (.060, .335, -.082, 24, 32, -14)                                  # raised, left side and open cylinder towards the eye
def reload(t):
    W = at(*track(t, [(0, HIP), (.17, UP), (.27, (.062, .330, -.074, 52, 28, -14)), (.40, (.062, .332, -.076, 48, 29, -14)), (.56, UP, "o"), (SEAT - .05, (.062, .330, -.077, 28, 34, -11), "l"),
                      (SEAT + .02, (.062, .346, -.085, 21, 32, -14), "o"), (1.10, UP), (1.20, (.054, .335, -.080, 24, 27, -2)), (1.27, (.076, .335, -.094, 23, 25, -24), "i"), (1.5, HIP)]))
    op = track(t, [(.08, 0), (.20, 1), (1.13, 1), (1.26, 0, "i")])
    lo = dict(crane=R(-104 * op, "Y"), cylinder=R(track(t, [(.1, 0), (.26, 90), (.5, 120), (1.13, 120), (1.4, 180, "o")]), "Y"))
    wor, hide = {}, []
    if .27 <= t < SEAT:                                                # spent brass slides out and drops, each case on its own arc
        u = t - .27; W0 = at(*track(.27, [(0, HIP), (.27, (.062, .330, -.074, 52, 28, -14))])); q = s_solve(W0, R(-104, "Y"), R(91, "Y"))
        for i in range(6):
            n = f"case{i}"; v = u - .012 * i; M0 = q[n]
            if v <= 0: wor[n] = M0; continue
            back = M0.to_3x3() @ Vector((0, -1, 0)); slide = min(v, .06) / .06 * .034
            fl = max(v - .045, 0); o = Vector((flick(i, 1) - .55, -.55 - .5 * flick(i, 2), .35 * flick(i, 3))) * .42
            wor[n] = Matrix.Translation(M0.translation + back * slide + o * fl + Vector((0, 0, -4.4 * fl * fl))) @ (R(fl * (500 + 500 * flick(i, 4)), "X") @ R(fl * 420 * (flick(i, 5) - .5), "Z")).to_3x3().to_4x4() @ M0.to_3x3().to_4x4()
            if v > .33: hide.append(n)
    q = s_solve(W, lo["crane"], lo["cylinder"])["cylinder"]            # the loader follows the cylinder once it is lined up
    seat, line = q @ T(0, -.002, 0) @ R(30, "Y") @ R(-30, "Y"), q @ T(0, -.044, 0)
    tilt = q.to_3x3().to_4x4()
    from_ = Matrix.Translation((-.20, .20, -.34)) @ R(30, "X") @ tilt; near = Matrix.Translation(q.translation + Vector((-.055, -.055, -.050))) @ R(-14, "Z") @ tilt
    gone = Matrix.Translation((-.24, .20, -.40)) @ R(35, "X") @ tilt
    L = track(t, [(0, from_), (.42, from_), (.70, near), (SEAT - .09, line), (SEAT, seat, "i"), (SEAT + .10, seat), (SEAT + .20, Matrix.Translation(q.translation + Vector((-.040, -.060, -.045))) @ tilt), (1.32, gone, "i")])
    if t < SEAT: pass
    else: hide.append("rounds")
    if t < .40 or t > 1.31: hide.append("loader")
    wor["loader"] = L; twist = track(t, [(SEAT, 0), (SEAT + .08, 22), (SEAT + .2, 0)])
    return dict(W=W, R=(W @ GRIP, track(t, [(0, TRIG), (.08, THUMB_UP), (.25, TRIG), (1.5, TRIG)])), L=(track(t, [(0, AWAY), (.36, hold(L) @ R(twist, "Y")), (1.33, hold(L) @ R(twist, "Y")), (1.48, AWAY)]), PINCH, ELBOW), local=lo, world=wor, hide=hide)

def s_solve(W, crane, cyl):
    """World matrices of the cylinder and its cases for a given crane swing."""
    rr = lambda n: k.bind[k.parent[n]].inverted() @ k.bind[n]
    C = W @ rr("crane") @ crane @ rr("cylinder") @ cyl
    return {"cylinder": C, **{f"case{i}": C @ rr(f"case{i}") for i in range(6)}}

def inspect(t):
    """Turn it over: left side, then roll to the right side, closed cylinder ticking round."""
    A, B = (.045, .320, -.062, 18, 56, -10), (.040, .320, -.070, 30, -42, 18)
    W = flow(t, [(0, at(*HIP)), (.38, at(*A)), (.95, at(*tuple(a + b for a, b in zip(A, (.004, 0, .003, 3, 5, 2))))), (1.35, at(*B)), (1.85, at(*tuple(a + b for a, b in zip(B, (0, 0, .003, 3, -5, 2))))), (2.3, at(*HIP))])
    return base(W, track(t, [(0, TRIG), (.4, THUMB_UP), (1.9, THUMB_UP), (2.2, TRIG)]), local=dict(cylinder=R(track(t, [(.5, 0), (.62, 60), (.72, 60), (.84, 120), (2.3, 120)]), "Y")))

LOW = (.170, .330, -.430, -38, 22, -14)
k.clip("Idle", idle, 4.0, True)
k.clip("Walk", walk, .8, True)
k.clip("Fire", shot(HIP, 1), SHOT)
k.clip("Ads", ads, 4.0, True)
k.clip("AdsFire", shot(ADS, .55), SHOT, after="Ads", next="Ads")
k.clip("Reload", reload, 1.5, insert_s=round(SEAT, 4))
k.clip("Inspect", inspect, 2.3)
k.clip("SwitchIn", lambda t: base(at(*track(t, [(0, LOW), (.18, tuple(a + b for a, b in zip(HIP, (0, 0, .006, 4, 0, 0))), "o"), (.25, HIP)]))), .25, after="")
k.clip("SwitchOut", lambda t: base(at(*track(t, [(0, HIP), (.2, LOW, "i")]))), .2, next="")
k.export()
k.preview([("Idle", 0), ("Fire", .017), ("Reload", .75), ("Inspect", .6)])
