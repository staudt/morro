"""Builds the bolt-action marksman rifle's viewmodel, after the Karabiner 98k. Run: blender -b --factory-startup --python build_rifle.py
Timings are read by src/data/weapons.ts. The right hand works the bolt, the clip and the rounds, the left one holds the rifle up."""
import os, sys
HERE = globals().get("OUT_DIR") or os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.dirname(HERE))
import importlib, viewmodel_kit; importlib.reload(viewmodel_kit)
from viewmodel_kit import *

# Origin: the wrist of the stock, where the right hand sits. Shorter in front than the real one, so the front sight reads on screen.
BORE, MUZ = .0620, .7600
SIGHT = .1000                                                    # tip of the front post, level with the ears of the rear notch
REAR_Y, FRONT_Y = .3040, .7020                                   # where the two sights stand
PULL, LIFT = .092, 80                                            # the bolt's travel in metres, the handle's turn in degrees
HIP = (.128, .250, -.150, .5, 7, -6)
ADS = (0, .150, -SIGHT, 0, 0, 0)
LOADING = (.098, .262, -.118, 13, 35, -25)                       # turned and rolled towards the eye, so the open action and the brass show

GRIP = hand("R", (.000, -.004, -.006), (-.16, .93, -.34), (-.96, -.20, -.02), bar=(.072, .032))
TRIG = fingers((2, 60, 34, -3), (62, 84, 46), (64, 86, 46), (66, 86, 46), (.42, .52, .74), (-.10, .98, -.15), (40, 20))
SQUEEZE = {**TRIG, "index": (6, 74, 42, -3)}
FORE_C = (0, .400, .0300)                                        # where the left hand holds the fore-end
SUP = hand("L", FORE_C, (.58, .74, .20), (-.06, -.20, .97), bar=(.066, .040))
CUP = fingers((60, 62, 42, 4), (60, 62, 40), (60, 62, 38), (60, 62, 38, -3), (.20, .60, .64), (-.66, .57, .10), (14, 12))
OPEN = fingers((22, 34, 18, 5), (30, 40, 22), (38, 46, 24), (46, 50, 26, -4), (.72, .58, .38), (.10, .30, .95), (14, 12))
KNOBBED = fingers((48, 62, 30, 2), (54, 66, 34), (62, 70, 36), (68, 72, 36, -3), (.34, .62, .71), (-.55, .78, .28), (18, 14))      # round the bolt's knob
HOLDS = fingers((36, 56, 30, 2), (44, 60, 32), (56, 66, 36), (64, 70, 36, -4), (.36, .60, .72), (-.50, .80, .30), (14, 12))          # a clip or a round
PRESS = fingers((44, 60, 32, 4), (52, 66, 34), (58, 70, 36), (64, 72, 36, -4), (.62, .34, .71), (-.72, .10, .68), (16, 22))          # thumb out over the action

KNOB = Vector((.0360, .0630, BORE - .0380))                      # middle of the bolt's knob, closed
SEAT = Vector((0, .1625, .0535))                                 # the top round in the magazine
PORT = Vector((.004, .1625, .0640))                              # where a spent case leaves
GAP = .0120                                                      # from one round to the next

k = Viewmodel("Rifle", HERE, at(*HIP), (GRIP, TRIG), (SUP, CUP),
              [("bolt", (0, .2050, BORE), "weapon"), ("lever", (0, .0630, BORE), "bolt"), ("striker", (0, .0100, BORE), "bolt"),
               ("trigger", (0, .073, .008), "weapon"), ("rounds", tuple(SEAT), "weapon"), ("loader", tuple(SEAT), "weapon"),
               ("shell", (0, 0, 0), "root"), ("hull", (0, 0, 0), "root")], muzzle=(0, MUZ, BORE))
k.arms()

# --- stock: one piece of walnut from the butt to the band, with a steel plate at the end
def sec(y, a, b, hw, tilt=0):
    m, h = (a + b) / 2, (b - a) / 2
    return [Vector((hw * x, y + tilt * z, m + h * z)) for x, z in ((.45, -1), (1, -.45), (1, .35), (.62, 1), (-.62, 1), (-1, .35), (-1, -.45), (-.45, -1))]
k.loft("stock", [sec(.048, -.0045, .0490, .0205), sec(.026, -.0110, .0455, .0198), sec(-.005, -.0265, .0320, .0178), sec(-.045, -.0470, .0195, .0178),
                 sec(-.085, -.0660, .0190, .0200), sec(-.180, -.0940, .0150, .0220), sec(-.272, -.1170, .0100, .0230)], density=230)
k.loft("plate", [sec(-.271, -.1185, .0115, .0238), sec(-.281, -.1195, .0115, .0238), sec(-.284, -.1165, .0085, .0215)], density=260, caps=(True, True))
k.loft("fore", [sec(.047, -.0045, .0490, .0205), sec(.100, -.0070, .0485, .0215), sec(.212, -.0060, .0485, .0215), sec(.262, .0050, .0500, .0208),
                sec(.340, .0115, .0525, .0200), sec(.480, .0190, .0535, .0180), sec(.602, .0255, .0545, .0162)], density=250, caps=(False, True))
k.loft("upper", [sec(.394, .0480, .0785, .0160), sec(.400, .0480, .0800, .0165), sec(.560, .0480, .0772, .0148), sec(.580, .0480, .0765, .0145)], density=240, caps=(True, True))
k.loft("band", [sec(.470, .0165, .0808, .0196), sec(.484, .0170, .0806, .0194)], density=300, caps=(True, True))
k.loft("band", [sec(.574, .0215, .0792, .0180), sec(.606, .0230, .0785, .0174)], density=300, caps=(True, True))
k.disc("rod", [(.600, .0034), (.684, .0034), (.690, .0024)], segs=5, z=.0390, density=260, caps=(False, True))
# --- receiver: a tang for the bolt to slide on, the bridge with its clip guide, two walls round the open action, the front ring
k.slab("tang", [(-.004, .0300, .0380, .0085), (.030, .0400, .0530, .0130), (.090, .0400, .0540, .0150)], ch=.25, density=400)
k.slab("well", [(.088, .0300, .0555, .0178), (.262, .0300, .0555, .0178)], ch=.06, chb=.06, density=330)
k.slab("bridge", [(.086, .0480, .0805, .0168), (.119, .0480, .0805, .0168)], ch=.40, chb=.05, density=420)
for s_ in (1, -1): k.box("guide", (s_ * .0098, .1140, .0830), .0022, .0050, .0052, density=480)
k.box("wall", (-.0152, .1620, .0605), .0024, .0440, .0082, density=360)
k.box("wall", (.0156, .1620, .0565), .0020, .0440, .0040, density=360)
k.disc("ring", [(.2050, .0178), (.2070, .0192), (.2600, .0192), (.2640, .0172)], segs=8, z=BORE, density=360, caps=(True, True))
# --- stepped barrel
k.disc("barrel", [(.2620, .0168), (.2900, .0152), (.2960, .0138), (.5600, .0122), (.6060, .0104), (MUZ - .0140, .0096), (MUZ - .0130, .0110), (MUZ, .0104)], segs=8, z=BORE, density=260, caps=(False, True))
# --- rear sight: ramp, leaf with its slider, a V between two ears
k.prism("ramp", [(.2980, .0660), (.3900, .0660), (.3900, .0770), (.3720, .0838), (.3450, .0850), (.2980, .0850)], .0118, c=.0018, density=400)
k.slab("leaf", [(REAR_Y - .004, .0862, .0905, .0096), (.3740, .0845, .0876, .0084), (.3800, .0838, .0862, .0070)], ch=.20, chb=.05, density=460)
k.box("slider", (0, .3440, .0872), .0140, .0062, .0046, density=480)
for s_ in (1, -1):
    # the V: outside upright, inside sloping, from the leaf up to the sight line
    ear = lambda y: [Vector((s_ * x, y, z)) for x, z in ((.0118, .0880), (.0118, SIGHT - .0012), (.0104, SIGHT), (.0068, SIGHT), (.0012, .0920), (.0012, .0880))]
    k.loft("ear", [ear(REAR_Y - .0035), ear(REAR_Y + .0035)], density=620, caps=(True, True))
# --- front sight: a post with a pale tip in the middle of a round hood
k.disc("collar", [(FRONT_Y - .0150, .0112), (FRONT_Y - .0135, .0128), (FRONT_Y + .0135, .0128), (FRONT_Y + .0150, .0112)], segs=8, z=BORE, density=330)
k.prism("post", [(FRONT_Y - .0130, .0720), (FRONT_Y + .0130, .0720), (FRONT_Y + .0100, .0850), (FRONT_Y - .0100, .0850)], .0062, c=.0010, density=420)
blade = lambda z, hw, hy: [Vector((x * hw, FRONT_Y + y * hy, z)) for x, y in ((1, 1), (-1, 1), (-1, -1), (1, -1))]
k.loft("blade", [blade(.0840, .0034, .0060), blade(SIGHT - .0050, .0024, .0046)], density=620)
k.loft("tip", [blade(SIGHT - .0050, .0024, .0046), blade(SIGHT, .0019, .0040)], density=900, caps=(False, True))
RH, shr = .0160, None                                            # the hood is centred on the tip, so the ring itself aims
N_ = 12
for j in range(N_):
    seg = []
    for a in (TAU * j / N_, TAU * (j + 1) / N_):
        seg.append([Vector((q * math.sin(a), FRONT_Y + y, SIGHT - q * math.cos(a))) for q, y in ((RH + .0011, -.0085), (RH + .0011, .0085), (RH - .0011, .0085), (RH - .0011, -.0085))])
    shr = k.loft("hood", seg, density=420, share=shr)
# --- steel let into the wood: the disc in the butt and the cross bolt behind the ring
for x, y, z, r_ in ((.0204, -.1450, -.0360, .0105), (.0200, .2350, .0220, .0062)):
    for s_ in (1, -1): k.tube("inlay", [(s_ * x, y, z), (s_ * (x + .0022), y, z)], r_, segs=8, turn=.5, ref=(0, 0, 1), density=420, caps=(False, True))
# --- trigger, guard, floor plate
k.tube("guard", [(0, .112, -.004), (0, .110, -.022), (0, .094, -.030), (0, .066, -.030), (0, .050, -.018), (0, .044, -.002)], (.0024, .0055), segs=4, turn=.5, ref=(0, .5, .8), density=300)
k.slab("floor", [(.106, -.0115, -.0040, .0120), (.206, -.0105, -.0040, .0120)], ch=.10, density=300)
k.tube("trigger", [(0, .073, .004), (0, .080, -.010), (0, .076, -.021)], [(.0036, .0034), (.0032, .0036), (.0020, .0034)], "trigger", segs=4, turn=.5, ref=(0, 1, 0), density=420, caps=(False, True))
# --- bolt. Body and handle turn; the shroud, its safety and the extractor only slide; the cocking piece runs forward on firing
k.disc("body", [(.0480, .0098), (.1980, .0098), (.2040, .0088)], "lever", segs=8, z=BORE, density=330, caps=(True, True))
k.disc("root", [(.0520, .0112), (.0540, .0126), (.0740, .0126), (.0760, .0112)], "lever", segs=8, z=BORE, density=420, caps=(True, True))
k.tube("handle", [(.0080, KNOB.y, BORE - .0010), (.0200, KNOB.y, BORE - .0070), (.0300, KNOB.y, BORE - .0210), (KNOB.x - .0030, KNOB.y, KNOB.z + .0080)], [.0058, .0052, .0044, .0044], "lever", segs=6, ref=(0, 1, 0), density=460)
kd = Vector((.36, 0, -.93)); kd.normalize()
k.tube("knob", [KNOB + kd * q for q in (-.0098, -.0070, 0, .0070, .0098)], [.0044, .0082, .0102, .0082, .0040], "lever", segs=8, ref=(0, 1, 0), density=460, caps=(True, True), soft=True)
k.disc("shroud", [(.0500, .0118), (.0470, .0142), (.0240, .0138), (.0130, .0104)], "bolt", segs=8, z=BORE, density=420, caps=(True, True))
k.box("wing", (-.0110, .0300, BORE + .0120), (.0048, 0, -.0040), .0044, (.0015, 0, .0018), "bolt", density=480)
k.box("extractor", (.0100, .1500, BORE + .0030), .0014, .0480, .0034, "bolt", density=360)
k.disc("cocking", [(.0140, .0066), (-.0040, .0066), (-.0055, .0082), (-.0120, .0082), (-.0135, .0060)], "striker", segs=8, z=BORE, density=460, caps=(False, True))
# --- cartridges: five in the magazine or on the clip, one for the thumb, a spent case for the port
SHAPE = [(-.0375, .0066), (-.0350, .0066), (-.0343, .0056), (-.0325, .0062), (.0120, .0060), (.0180, .0046), (.0230, .0045)]
shc = shb = None
def cartridge(b, frame, o=Vector((0, 0, 0)), live=True):
    global shc, shb
    shc = k.disc("case", [(o.y + y, r) for y, r in SHAPE], b, segs=6, x=o.x, z=o.z, frame=frame, density=380, caps=(True, True), share=shc)
    if live: shb = k.disc("bullet", [(o.y + y, r) for y, r in ((.0225, .0042), (.0300, .0036), (.0390, .0010))], b, segs=6, x=o.x, z=o.z, frame=frame, density=380, caps=(False, True), share=shb)
for i in range(5): cartridge("rounds", "weapon", SEAT - Vector((0, 0, GAP * i)))
cartridge("shell", "shell"); cartridge("hull", "hull", live=False)
k.box("strip", (0, SEAT.y - .0392, SEAT.z - GAP * 2), .0072, .0012, GAP * 2.75, "loader", density=420)
for s_ in (1, -1): k.box("strip", (s_ * .0076, SEAT.y - .0365, SEAT.z - GAP * 2), .0010, .0038, GAP * 2.75, "loader", density=420)
k.flash(.210, seed=7)


def paint(k):
    is_, put, X, Y, Z = k.is_, k.put, k.X, k.Y, k.Z; L = k.nor @ LIGHT; ax = np.abs(X)
    ST = is_("plate", "band", "rod", "tang", "well", "bridge", "guide", "wall", "ring", "barrel", "ramp", "leaf", "slider", "ear", "collar", "post", "blade", "hood", "guard", "floor", "trigger", "shroud", "wing", "cocking", "inlay")
    k.metal(ST, "blued", .27, wear=.52, grain=.06, edge=.32)
    k.speck(ST, "bronze", .05, .30, 90, 3, vary=.2)
    k.speck(is_("plate", "band", "floor", "guard"), "rust", .10, .42, 120, 9)
    # the bolt is bright steel, as on most of them, darker where the hand and the handle's root rub
    BO = is_("body", "root", "handle", "knob", "extractor"); k.metal(BO, "steel", .40, wear=.60, grain=.07, light=.26, edge=.24)
    k.sh[is_("root")] -= .08; k.sh[is_("extractor")] -= .16
    k.sh[is_("body") & (np.abs(Y - .1500) < .0014)] -= .14
    # walnut: long grain, darker pores, a band of oil and dirt where hands go
    W = is_("stock", "fore", "upper"); g = noise(k.pos, (150, 9, 150), 31) - .5
    put(W, "wood", .31 + .24 * L + .15 * g + .10 * (noise(k.pos, (38, 7, 38), 32) - .5) + .14 * np.clip((L - .82) / .1, 0, 1))
    k.sh[W & (np.abs(noise(k.pos, (95, 6, 95), 33) - .5) < .022)] -= .13
    k.sh[W & (k.edge < .9)] += .05
    k.sh[is_("stock") & (Y > -.060)] -= .07
    k.speck(W, "wood", .045, .52, 110, 7, vary=.2)                                           # scratches down to pale wood
    FO = is_("fore"); side = FO & (np.abs(k.nf[..., 0]) > .55)
    k.sh[side & (Y > .270) & (Y < .455) & (np.abs(Z - .0400) < .0018)] -= .20                # the finger groove
    k.sh[side & (Y > .270) & (Y < .455) & (np.abs(Z - .0372) < .0012)] += .10
    # butt: the slot for the sling, then the steel let into the wood
    SK = is_("stock") & (np.abs(k.nf[..., 0]) > .55)
    IN_ = is_("inlay") & (np.abs(k.nf[..., 0]) > .8); put(IN_, "steel", .42 + .2 * L); put(IN_ & (np.hypot(Y + .1450, Z + .0360) < .0034), "gun", .05); put(IN_ & (np.abs(Z - .0220) < .0010), "gun", .08)
    put(SK & (np.abs(Y + .2050) < .0060) & (np.abs(Z + .0420) < .0200), "gun", .06)
    # the open magazine: a dark well, with the follower showing when it is empty
    WE = is_("well") & (k.nf[..., 2] > .8); put(WE & (ax < .0118) & (Y > .1190) & (Y < .2040), "gun", .03)
    put(WE & (ax < .0070) & (Y > .1240) & (Y < .1990), "steel", .22); k.sh[WE & (ax < .0012) & (Y > .1240) & (Y < .1990)] = .34
    k.sh[is_("bridge") & (np.abs(Y - .0900) < .0014)] -= .16
    RI = is_("ring"); k.sh[RI & (np.abs(Y - .2560) < .0014)] -= .18
    # a worn crest and numbers on the ring
    d = np.hypot(X, Y - .2320); top = RI & (Z > BORE + .0120)
    put(top & (np.abs(d - .0085) < .0012), "steel", .42); put(top & (d < .0040) & ((np.floor(X * 900) + np.floor(Y * 900)) % 2 < 1), "steel", .46)
    # range marks on the leaf
    LE = is_("leaf") & (k.nf[..., 2] > .7); put(LE & (((Y - REAR_Y) / .0090) % 1 < .16) & (ax > .0040), "steel", .58)
    SL = is_("slider"); k.sh[SL & (ax > .0110) & (np.floor(Y / .0018) % 2 < 1)] -= .16
    # sights: dull black towards the eye, so nothing shines in the way, and a pale tip
    k.sh[is_("ear", "blade", "hood", "post") & (k.nf[..., 1] < -.5)] = .16
    k.sh[is_("ear") & (k.nf[..., 1] < -.5) & (Z > SIGHT - .0016)] = .40
    put(is_("tip"), "steel", .86)
    mz = k.full == "barrel.b"; d = np.hypot(X, Z - BORE); k.sh[mz] += .12; put(mz & (d < .0052), "gun", .02)
    CA, BU, SP = is_("case"), is_("bullet"), is_("strip")
    put(CA, "brass", .54 + .26 * L); v = k.lv / np.maximum(k.lh, 1); end = np.char.endswith(k.full, ".a")
    k.sh[CA & ~end & ~np.char.endswith(k.full, ".b") & (v > .03) & (v < .09)] -= .26
    rim = np.hypot(k.lu - k.lw / 2, k.lv - k.lh / 2) / np.maximum(k.lw, 1); k.sh[CA & end] = .66; put(CA & end & (rim < .20), "bronze", .52); put(k.full == "case.b", "gun", .05)
    put(BU, "bronze", .66 + .24 * L); k.metal(SP, "steel", .34, wear=.5)

k.paint(paint); k.finish()

# ------------------------------------------------------------------ poses
def pose(P, d=(0, 0, 0, 0, 0, 0)): return at(*(a + b for a, b in zip(P, d)))
def tips(fp, thumb):
    """Where the thumb's tip (1), the index finger's (0) or a point between them is, in the right hand's space."""
    D = k._digits("R", Matrix(), fp)
    return (D["index3.R"] @ Vector((0, FINGERS["index"][2][2] - .006, .006))).lerp(D["thumb3.R"] @ Vector((0, THUMB[1][2] - .006, .006)), thumb)
def reach(point, M, d, p, fp, thumb=.5):
    """The right hand with those finger tips on a world point. d and p are given in M's space, as for hand()."""
    q = M.to_3x3().normalized(); H = hand("R", (0, 0, 0), q @ Vector(d), q @ Vector(p), bar=(0, 0)).to_3x3().to_4x4()
    return Matrix.Translation(Vector(point) - H.to_3x3() @ tips(fp, thumb)) @ H

BOLT_D, BOLT_P = (-.30, .90, -.10), (-.88, -.28, .38)             # beside the action, palm to it and a little up
LOAD_D, LOAD_P = (-.34, .80, -.50), (-.90, -.42, -.10)           # over it, thumb on top
def action(u, x, fired=0.0):
    """u: how far the handle is turned up, x: how far the bolt is back, both 0..1. fired: the cocking piece is forward."""
    return {"bolt": T(0, -PULL * x, 0), "lever": R(-LIFT * u, "Y"), "striker": T(0, .0100 * fired * (1 - u), 0)}
def knob(W, u, x):
    """The hand on the knob. It turns half as far as the handle does."""
    A = W @ T(0, -PULL * x, BORE); K = A @ R(-LIFT * u, "Y") @ (KNOB - Vector((0, 0, BORE)))
    return reach(K, W @ R(-LIFT * u * .5, "Y"), BOLT_D, BOLT_P, KNOBBED)
def base(W, u=0, x=0, fired=0.0, r=TRIG, **kw):
    lo = {**action(u, x, fired), **kw.pop("local", {})}
    return dict(W=W, R=(W @ GRIP, r), L=(W @ SUP, CUP), **{**dict(hide=("shell", "hull", "loader"), local=lo), **kw})
def breathe(t, T_=4.0, g=1.0): return tuple(g * v for v in (.0012 * sin(t / T_), 0, .0024 * sin(t / T_, 0, 2), .35 * sin(t / T_, 0, 2), .25 * sin(t / T_), .25 * sin(t / T_)))
def clear_of(W, A, B, out=.022): return W @ T(out, -.006, .004) @ W.inverted() @ blend(A, B, .5)      # between two holds, off the gun

def idle(t): return base(pose(HIP, breathe(t)))
def ads(t): return base(pose(ADS, breathe(t, g=.12)))
def walk(t):
    u = t / .8; return base(pose(HIP, (.0085 * sin(u), .004 * cos(u, 0, 2), -.0060 * abs(sin(u)) + .003, .7 * cos(u, 0, 2), .8 * sin(u, .05), 1.4 * sin(u, -.05))))

# The shot and the bolt, one after the other, fill the fire interval of 1.2 s. Times below count from the shot
FIRE, BOLT_T = 18 / 60, 54 / 60
UP = [(.35, 0), (.45, 1, "i"), (.79, 1), (.89, 0, "o")]
BACK = [(.44, 0), (.56, .93, "i"), (.62, 1, "l"), (.77, 0)]
OUT = .555                                                       # the case leaves
def body(P, g, t):
    """Where the gun is t seconds after the shot. One curve for both clips: the recoil runs into the bolt's turn with no stop."""
    e = 1 - smooth((t - .22) / .24); a, b = kick(t, .035, 10, 1.4) * e * g, kick(t - .010, .05, 9, 1.2) * e * g
    j = track(t, [(.10, 0), (.40, 1), (.60, 1.12), (.80, .92), (1.2, 0)]); x = track(t, BACK); u = track(t, UP)
    if P is ADS: m = (.0010 * j, -.006 * x, -.0020 * x, .5 * x, -.3 * j, -5.5 * j - 1.5 * u)
    else: m = (-.030 * j, .012 * j - .012 * x, .016 * j, 3.0 * j + 1.6 * x, 5 * j - 1.5 * x, -22 * j - 3 * u)
    return pose(P, tuple(p + q for p, q in zip(m, (.004 * a, -.080 * a, .010 * b, 9.0 * b, -1.2 * a, -3.5 * b))))
def shot(P, g):
    def f(t):
        W = body(P, g, t); d = base(W, 0, 0, track(t, [(0, 0), (.016, 1)]),
                 flash=(1.20, 20) if t < .018 else (1.05, 75) if t < .035 else (.75, 130) if t < .052 else (.40, 160) if t < .068 else (0, 0),
                 local=dict(trigger=R(track(t, [(0, 0), (.016, 16), (.09, 16), (.17, 0)]), "X")))
        d["R"] = work(W, t, track(t, [(0, TRIG), (.016, SQUEEZE), (.09, SQUEEZE), (.17, TRIG)])); return d
    return f
def work(W, t, r=TRIG):
    """The right hand from the grip to the knob, along with it, and back."""
    G, u, x = W @ GRIP, track(t, UP), track(t, BACK); K = knob(W, u, x); M = clear_of(W, G, K)
    if t < .34: return track(t, [(.15, G), (.25, M, "i"), (.34, K, "o")]), track(t, [(.15, r), (.24, OPEN), (.34, KNOBBED)])
    return track(t, [(.90, K), (1.02, M, "i"), (1.18, G, "o")]), track(t, [(.89, KNOBBED), (.98, OPEN), (1.18, TRIG)])
def flung(W0, u, v=(1.25, -.35, 1.10)):
    """A spent case u seconds after it left the action at W0."""
    o, d = W0 @ PORT, W0.to_3x3() @ Vector(v); q = W0.to_3x3().to_4x4()
    return Matrix.Translation(o + d * u + Vector((0, 0, -4.4 * u * u))) @ (R(-1000 * u, "Z") @ R(380 * u, "X")).to_3x3().to_4x4() @ q
def cycle(P, g):
    def f(t):
        s = FIRE + t; W = body(P, g, s); d = base(W, track(s, UP), track(s, BACK), 1 if s < .5 else 0); d["R"] = work(W, s)
        if s > OUT: d["world"] = {"hull": flung(body(P, g, OUT), s - OUT)}; d["hide"] = ("shell", "loader")
        return d
    return f

# ------------------------------------------------------------------ loading
WL = pose(LOADING)
def low(tilt=0): return Matrix.Translation((.150, .235, -.330)) @ (R(24, "Z") @ R(30 + tilt, "X")).to_3x3().to_4x4()      # below the picture, where the pouch is
def held(M, dz=0, fp=HOLDS): return reach(M @ Vector((.007, -.026, dz)), M, LOAD_D, LOAD_P, fp)      # by the rims, so the brass shows
def pressed(W, z): return reach(W @ Vector((.001, SEAT.y - .004, z)), W, LOAD_D, LOAD_P, PRESS, 1)
AT_SEAT = T(*SEAT)

# Five at once from a stripper clip, into an empty rifle
CLIP_T, ON_CLIP = 2.4, GAP * 4 + .004                            # length, and how high the clip holds the top round over its seat
C_OUT, C_IN, C_PRESS, C_DOWN, C_SHUT = .40, 1.06, 1.14, 1.36, 1.70      # case out, clip in its guide, thumb starts, rounds seated, bolt forward
def reload(t):
    n, m, s = kick(t - C_IN, .03, 16, 2.4), kick(t - C_DOWN, .03, 14, 2.2), kick(t - C_SHUT, .025, 14, 2.2)
    dip = track(t, [(C_PRESS, 0), (C_DOWN - .03, 1), (C_DOWN + .10, 0)])
    P = track(t, [(0, HIP), (.26, LOADING), (.62, pose_add(LOADING, (.004, 0, .006, 2, 2, 3))), (1.02, LOADING), (1.90, LOADING), (CLIP_T, HIP)])
    u = track(t, [(.20, 0), (.30, 1, "i"), (1.72, 1), (1.82, 0, "o")]); x = track(t, [(.29, 0), (.41, 1, "i"), (1.56, 1), (C_SHUT, 0, "i")])
    W = pose(P, (0, -.008 * x * (t < .7) + .005 * s, -.004 * n - .007 * dip - .003 * m, -1.2 * n - 2.0 * dip + 1.4 * s, 0, 1.5 * n + 1.2 * dip - 1.5 * s))
    S = W @ AT_SEAT; guide = S @ T(0, 0, ON_CLIP)
    M = flow(t, [(.58, low()), (.76, guide @ T(.105, -.045, -.010) @ R(16, "X")), (.92, guide @ T(.016, -.004, .040) @ R(9, "X")), (C_IN, guide)])      # round the right side
    push = track(t, [(C_PRESS, 1), (C_DOWN, 0, "i")]); B = S @ T(0, 0, ON_CLIP * push) if t > C_IN else M
    wor, hide = {"rounds": B, "loader": M}, ["shell", "hull"]
    if t < .56: hide += ["rounds", "loader"]
    if C_OUT < t < .95: wor["hull"] = flung(WL, t - C_OUT); hide.remove("hull")
    q = t - (C_SHUT - .055)                                      # the closing bolt throws the empty clip out
    if q > 0:
        G = pose(LOADING) @ AT_SEAT @ T(0, 0, ON_CLIP); v = G.to_3x3() @ Vector((.55, .50, 1.35))
        wor["loader"] = Matrix.Translation(G.translation + v * q + Vector((0, 0, -4.4 * q * q))) @ (R(-520 * q, "X") @ R(260 * q, "Y")).to_3x3().to_4x4() @ G.to_3x3().to_4x4()
        if q > .45: hide.append("loader")
    d = base(W, u, x, 0, world=wor, hide=hide); G, K = W @ GRIP, knob(W, u, x)
    top = SEAT.z + ON_CLIP * push + .0065; TH = pressed(W, top); HO = held(M, -.006)
    if t < .44: H = track(t, [(0, G), (.10, clear_of(W, G, K), "i"), (.19, K, "o")]); F = track(t, [(0, TRIG), (.09, OPEN), (.19, KNOBBED)])
    elif t < C_IN + .02: H = track(t, [(.44, K), (.60, held(low(), -.006), "i"), (.62, HO)]) if t < .62 else HO; F = track(t, [(.44, KNOBBED), (.50, OPEN), (.60, HOLDS)])
    elif t < 1.44: H = track(t, [(C_IN + .02, HO), (C_PRESS, TH)]) if t < C_PRESS else TH; F = track(t, [(C_IN + .02, HOLDS), (C_PRESS, PRESS)])
    else: H = track(t, [(1.40, TH), (1.48, clear_of(W, TH, K, .030), "i"), (1.555, K, "o"), (1.84, K), (1.98, clear_of(W, K, G), "i"), (2.14, G, "o")]); F = track(t, [(1.40, PRESS), (1.48, OPEN), (1.555, KNOBBED), (1.83, KNOBBED), (1.96, OPEN), (2.16, TRIG)])
    d["R"] = (H, F); return d
def pose_add(P, d): return tuple(a + b for a, b in zip(P, d))

# One by one with the thumb, when there are rounds left: ReloadStart opens the bolt, ReloadInsert once per round, ReloadEnd closes it
START, INSERT, END = 34 / 60, 30 / 60, 36 / 60; IN = .300
def r_start(t):
    u, x = track(t, [(.19, 0), (.28, 1, "i")]), track(t, [(.27, 0), (.38, 1, "i")])
    W = pose(track(t, [(0, HIP), (.24, LOADING)]), (0, -.008 * x * (1 - smooth((t - .38) / .16)), 0, 1.2 * x * (1 - smooth((t - .38) / .16)), 0, 0)); d = base(W, u, x); G, K = W @ GRIP, knob(W, u, x)
    d["R"] = (track(t, [(0, G), (.09, clear_of(W, G, K), "i"), (.18, K, "o"), (.38, K), (START, held(low()), "s")]), track(t, [(0, TRIG), (.09, OPEN), (.18, KNOBBED), (.38, KNOBBED), (.45, OPEN), (START, HOLDS)])); return d
def r_insert(t):
    n = kick(t - IN, .03, 16, 2.4) * (1 - smooth((t - .40) / .10)); dip = track(t, [(.20, 0), (IN, 1, "i"), (.42, 0)])
    W = pose(LOADING, (0, 0, -.004 * dip - .002 * n, -1.4 * dip, 0, 1.0 * dip + 1.0 * n)); S = W @ AT_SEAT
    M = track(t, [(0, low()), (.10, S @ T(.075, -.030, .004) @ R(14, "X"), "l"), (.18, S @ T(.004, -.002, .026) @ R(8, "X"), "o"), (.21, S @ T(0, 0, .015)), (IN, S @ T(0, 0, .0005), "i"), (INSERT, S)])
    d = base(W, 1, 1); d["world"] = {"shell": M, "rounds": S @ T(0, 0, -GAP * track(t, [(.21, 0), (IN, 1, "i"), (.34, 1), (.341, 0, "h"), (.36, 0)]))}
    d["hide"] = ("hull", "loader") if t < .34 else ("hull", "loader", "shell")
    TH = pressed(W, track(t, [(.21, SEAT.z + .0215), (IN, SEAT.z + .0070, "i")]))
    d["R"] = (track(t, [(0, held(low())), (.10, held(S @ T(.075, -.030, .004) @ R(14, "X")), "l"), (.18, held(M), "o"), (.24, TH), (.34, TH), (INSERT, held(low()))]), track(t, [(0, HOLDS), (.17, HOLDS), (.24, PRESS), (.34, PRESS), (INSERT, HOLDS)]))
    return d
def r_end(t):
    u, x = track(t, [(.29, 1), (.38, 0, "o")]), track(t, [(.16, 1), (.28, 0, "i")]); s = kick(t - .28, .025, 14, 2.2) * (1 - smooth((t - .45) / .14))
    W = pose(track(t, [(0, LOADING), (.26, LOADING), (END, HIP)]), (0, .005 * s, 0, 1.2 * s, 0, -1.2 * s)); d = base(W, u, x); G, K = W @ GRIP, knob(W, u, x)
    d["R"] = (track(t, [(0, held(low())), (.15, K, "o"), (.39, K), (.47, clear_of(W, K, G), "i"), (.57, G, "o")]), track(t, [(0, HOLDS), (.07, OPEN), (.15, KNOBBED), (.38, KNOBBED), (.47, OPEN), (.58, TRIG)])); return d

def inspect(t):
    """The left side: the bolt comes back far enough to show brass and goes home. Then over to the right side."""
    A, B = (.082, .268, -.112, 15, 35, -29), (-.045, .300, -.118, 14, -36, -12)
    W = flow(t, [(0, at(*HIP)), (.42, at(*A)), (1.35, at(*pose_add(A, (.004, .004, .005, 4, 5, 8)))), (1.85, at(*B)), (2.45, at(*pose_add(B, (.003, .003, .005, 4, -6, 8)))), (3.0, at(*HIP))])
    u = track(t, [(.52, 0), (.63, 1), (1.17, 1), (1.27, 0, "o")]); x = track(t, [(.62, 0), (.80, .84), (.98, .90, "l"), (1.15, 0, "i")])
    d = base(W, u, x); G, K = W @ GRIP, knob(W, u, x); M = clear_of(W, G, K)
    if t < .9: d["R"] = (track(t, [(.22, G), (.36, M, "i"), (.50, K, "o")]), track(t, [(.22, TRIG), (.35, OPEN), (.50, KNOBBED)]))
    else: d["R"] = (track(t, [(1.28, K), (1.42, M, "i"), (1.58, G, "o")]), track(t, [(1.27, KNOBBED), (1.40, OPEN), (1.60, TRIG)]))
    return d

LOW = (.185, .215, -.470, -34, 20, -16)
k.clip("Idle", idle, 4.0, True)
k.clip("Walk", walk, .8, True)
k.clip("Fire", shot(HIP, 1), FIRE, next="Pump")
k.clip("Pump", cycle(HIP, 1), BOLT_T, after="", eject_s=round(OUT - FIRE, 4))
k.clip("Ads", ads, 4.0, True)
k.clip("AdsFire", shot(ADS, .5), FIRE, after="Ads", next="AdsPump")
k.clip("AdsPump", cycle(ADS, .5), BOLT_T, after="", next="Ads", eject_s=round(OUT - FIRE, 4))
k.clip("Reload", reload, CLIP_T, eject_s=C_OUT, insert_s=C_DOWN)
k.clip("ReloadStart", r_start, START, next="ReloadInsert")
k.clip("ReloadInsert", r_insert, INSERT, True, insert_s=IN, next="ReloadEnd")
k.clip("ReloadEnd", r_end, END, after="ReloadInsert")
k.clip("Inspect", inspect, 3.0)
k.clip("SwitchIn", lambda t: base(at(*track(t, [(0, LOW), (.26, pose_add(HIP, (0, 0, .006, 3, 0, 0)), "o"), (.35, HIP)]))), .35, after="")
k.clip("SwitchOut", lambda t: base(at(*track(t, [(0, HIP), (.2, LOW, "i")]))), .20, next="")
k.export()
k.preview([("Idle", 0), ("Ads", 0), ("Pump", .28), ("Reload", 1.2)])
