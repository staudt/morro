"""Builds death-grid's pump shotgun viewmodel. Run: blender -b --factory-startup --python build_shotgun.py
Shape and colours follow raycaster/assets/sheets/shotgun*.png, timings follow WEAPON_DEFS in src/game/weapons.ts."""
import os, sys
HERE = globals().get("OUT_DIR") or os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.dirname(HERE))
import importlib, viewmodel_kit; importlib.reload(viewmodel_kit)
from viewmodel_kit import *

# Origin: the wrist of the stock, where the right hand sits. The port is on the left, as on the sprite.
BORE, TUBE, MUZ, RB, RT = .0560, .0250, .6900, .0125, .0125     # barrel and magazine axis heights, muzzle, radii
SIGHT = .0905                                                    # top of the brass bead, level with the rear ears
PUMP = .088                                                      # travel of the fore-end
HIP = (.128, .270, -.142, 3.5, 12, -6)
ADS = (0, .290, -SIGHT, 0, 0, 0)
RAISED = (.105, .300, -.150, 27, 30, 18)                         # reload and inspect: muzzle up, left side and loading port to the eye

GRIP = hand("R", (.000, -.004, -.006), (-.16, .93, -.34), (-.96, -.20, -.02), bar=(.072, .032))
TRIG = fingers((2, 60, 34, -3), (62, 84, 46), (64, 86, 46), (66, 86, 46), (.42, .52, .74), (-.10, .98, -.15), (40, 20))
TRIG_ADS = {**TRIG, "tdir": (.10, .97, .20), "tto": (-.2, .1, .9), "tcurl": (10, 8)}
LOWER = T(.007, -.004, -.022)                                    # aiming, the right hand sits below the sight line
SQUEEZE = {**TRIG, "index": (6, 74, 42, -3)}
FORE_C = (0, .405, TUBE + .004)                                  # middle of the fore-end
SUP = hand("L", FORE_C, (.58, .74, .20), (-.06, -.20, .97), bar=(.066, .038))
CUP = fingers((66, 70, 46, 4), (66, 68, 44), (66, 68, 42), (66, 68, 40, -3), (.20, .60, .64), (-.66, .57, .10), (16, 14))
OPEN = fingers((22, 34, 18, 5), (30, 40, 22), (38, 46, 24), (46, 50, 26, -4), (.72, .58, .38), (.10, .30, .95), (14, 12))
HOLDS = fingers((30, 58, 34, 0), (36, 60, 34), (52, 66, 36), (62, 70, 36, -4), (.40, .62, .68), (-.55, .75, .30), (16, 12))
PUSH = {**HOLDS, "tdir": (.30, .80, .52), "tcurl": (4, 4)}
PORT = Vector((-.0215, .205, .0440))                             # ejection port, left side
GATE = Vector((-.004, .165, .0080))                              # loading gate, underneath

k = Viewmodel("Shotgun", HERE, at(*HIP), (GRIP, TRIG), (SUP, CUP),
              [("pump", FORE_C, "weapon"), ("bolt", tuple(PORT), "weapon"), ("trigger", (0, .073, .008), "weapon"),
               ("shell", (0, 0, 0), "root"), ("hull", (0, 0, 0), "root")], muzzle=(0, MUZ, BORE))
k.arms()

# --- receiver: long, slab sided, rounded on top, falling away into the stock
k.slab("receiver", [(.040, .0020, .0560, .0190), (.052, -.0040, .0665, .0215), (.095, -.0060, .0745, .0220), (.268, -.0060, .0745, .0220), (.280, .0010, .0720, .0205)], ch=.30, chb=.14, density=330)
k.box("sightbase", (0, .100, .0765), .0095, .0100, .0030, density=420)
for s_ in (1, -1):
    k.box("sight", (s_ * .0070, .100, .0845), .0024, .0050, .0062, density=520)
# --- barrel over magazine tube, joined by a clamp; the bead stands on the muzzle
k.disc("barrel", [(.276, .0155), (.296, .0155), (.300, RB), (MUZ - .022, RB), (MUZ - .020, .0142), (MUZ, .0142)], segs=8, z=BORE, density=270, caps=(False, True))
k.disc("tube", [(.276, RT), (.628, RT), (.630, .0142), (.655, .0142), (.660, .0100)], segs=8, z=TUBE, density=270, caps=(False, True))
k.prism("clamp", [(.596, .0140), (.612, .0140), (.612, .0670), (.596, .0670)], .0150, c=.004, density=330)
k.prism("beadpost", [(.6580, .0680), (.6780, .0680), (.6740, .0835), (.6660, .0835)], .0030, c=0, density=420)
k.tube("bead", [(0, .6655, SIGHT - .0035), (0, .6745, SIGHT - .0035)], .0040, segs=6, turn=.5, density=500, caps=(True, True))
# --- ribbed fore-end
RIBS, y0 = [], .322
RIBS += [(y0, .0175), (y0 + .004, .0245), (y0 + .022, .0255)]
for i in range(6): RIBS += [(y0 + .030 + i * .017, .0228), (y0 + .038 + i * .017, .0262)]
RIBS += [(y0 + .138, .0245), (y0 + .158, .0235), (y0 + .163, .0180)]
rings = []
for y, r in RIBS:
    rings.append([Vector((r * .98 * math.sin(a), y, TUBE + .0045 - r * 1.02 * math.cos(a) * (1 if math.cos(a) > 0 else .72))) for a in (TAU * (j + .5) / 8 for j in range(8))])
k.loft("fore", rings, "pump", density=330, caps=(True, True))
for s_ in (1, -1): k.box("bar", (s_ * .0135, .296, TUBE + .006), .0022, .040, .0050, "pump", density=250)
# --- stock: wrist, comb, rubber pad
def sec(y, a, b, hw, tilt=0):
    m, h = (a + b) / 2, (b - a) / 2
    return [Vector((hw * x, y + tilt * z, m + h * z)) for x, z in ((.45, -1), (1, -.45), (1, .35), (.55, 1), (-.55, 1), (-1, .35), (-1, -.45), (-.45, -1))]
k.loft("stock", [sec(.046, -.0010, .0600, .0195), sec(.030, -.0100, .0520, .0205), sec(-.005, -.0270, .0300, .0185), sec(-.045, -.0480, .0170, .0185),
                 sec(-.080, -.0680, .0175, .0205), sec(-.170, -.0940, .0130, .0225), sec(-.262, -.1180, .0070, .0235)], density=250, caps=(True, False))
k.loft("pad", [sec(-.262, -.1200, .0085, .0245), sec(-.280, -.1230, .0085, .0245), sec(-.284, -.1200, .0055, .0215)], density=300, caps=(True, True))
# --- trigger, guard, bolt, loading gate
k.tube("guard", [(0, .112, -.003), (0, .110, -.022), (0, .094, -.031), (0, .066, -.031), (0, .050, -.018), (0, .046, .002)], (.0024, .0055), segs=4, turn=.5, ref=(0, .5, .8), density=300)
k.tube("trigger", [(0, .073, .004), (0, .080, -.010), (0, .076, -.022)], [(.0036, .0034), (.0032, .0036), (.0020, .0034)], "trigger", segs=4, turn=.5, ref=(0, 1, 0), density=420, caps=(False, True))
k.box("bolt", (PORT.x - .0004, PORT.y, PORT.z), .0012, .0400, .0125, "bolt", density=430)
k.box("handle", (PORT.x - .0050, PORT.y - .030, PORT.z), .0050, .0045, .0040, "bolt", density=430)
k.box("gate", (0, GATE.y, -.0062), .0110, .0330, .0010, density=330)
# --- shells: a live one for the hand, a spent hull for the port. Axis along Y, brass at the back
for b in ("shell", "hull"):
    k.disc("brassbase", [(-.0320, .0108), (-.0305, .0112), (-.0290, .0100), (-.0140, .0100)], b, segs=8, frame=b, density=420, caps=(True, False))
    k.disc("plastic", [(-.0140, .0098), (.0290, .0098), (.0310, .0075)], b, segs=8, frame=b, density=420, caps=(False, True))
k.flash(.24, seed=9)


def paint(k):
    is_, put, X, Y, Z = k.is_, k.put, k.X, k.Y, k.Z; L = k.nor @ LIGHT; ax = np.abs(X)
    ST = is_("receiver", "sightbase", "sight", "barrel", "tube", "clamp", "beadpost", "bar", "guard", "trigger", "bolt", "handle", "gate")
    k.metal(ST, "warm", .27, wear=.55, grain=.05)
    k.speck(ST, "bronze", .035, .30, 60, vary=.2)
    PL = is_("fore", "stock", "pad"); k.metal(PL, "warm", .24, wear=.35, edge=.24, shine=.28, grain=.045)
    k.sh[(k.base == "fore")] -= .05
    rib = (k.base == "fore") & (Y > y0 + .026) & (Y < y0 + .130)
    ph = ((Y - y0 - .030) / .017) % 1; k.sh[rib & (np.abs(ph - .5) < .16)] += .13; k.sh[rib & ((ph < .14) | (ph > .90))] -= .12
    RC = k.base == "receiver"; side = RC & (np.abs(k.nf[..., 0]) > .8)
    # panel line round the side plate, pins and screws, as drawn
    k.sh[side & (np.abs(Z - .0560) < .0014) & (Y > .110) & (Y < .262)] -= .14; k.sh[side & (np.abs(Z - .0588) < .0014) & (Y > .110) & (Y < .262)] += .10
    k.sh[RC & (np.abs(Y - .0560) < .0016)] -= .18
    for y, z in ((.070, .018), (.072, .044), (.122, .004), (.255, .058), (.255, .004)):
        d = np.hypot(Y - y, Z - z); k.sh[side & (d < .0068)] -= .10; put(side & (d < .0040), "warm", .58)
    # the port: a dark well with the next shell lying in it. The bolt slides back to show it
    u, v = Y - PORT.y, Z - PORT.z; left = side & (X < 0)
    put(left & (np.abs(u) < .0440) & (np.abs(v) < .0155), "warm", .50); put(left & (np.abs(u) < .0410) & (np.abs(v) < .0130), "gun", .03)
    put(left & (np.abs(u) < .0380) & (np.abs(v + .001) < .0088), "brass"); k.sh[left & (np.abs(u) < .0380) & (np.abs(v + .001) < .0088)] = (.45 + 24 * (v + .001))[left & (np.abs(u) < .0380) & (np.abs(v + .001) < .0088)]
    put(left & (np.abs(u - .018) < .0010) & (np.abs(v + .001) < .0088), "brass", .15)
    BO = is_("bolt"); k.metal(BO, "warm", .34, wear=.7); k.sh[BO & (np.abs(np.abs(Z - PORT.z) - .0055) < .0011)] -= .16
    put(is_("gate") & (Y > GATE.y - .030) & (Y < GATE.y + .030) & (ax < .0095), "gun", .04)
    mz = k.full == "barrel.b"; d = np.hypot(X, Z - BORE); k.sh[mz] += .12; put(mz & (d < .0092), "gun", .02)
    k.sh[(k.base == "barrel") & (np.abs(Y - .2985) < .0016)] -= .20
    put(is_("bead"), "brass", .62 + .26 * L)
    k.sh[(k.base == "stock") & (np.abs(noise(k.pos, (14, 5, 24), 41) - .5) < .02)] += .09        # scuffs
    PA = is_("pad"); k.sh[PA] -= .05; bk = PA & (k.nf[..., 1] < -.8); k.sh[bk & (np.floor(Z / .0055) % 3 < 1) & (ax < .013)] = .06
    BB, PP = is_("brassbase"), is_("plastic")
    put(BB, "brass", .54 + .26 * L); k.sh[BB & (np.abs(Y + .0280) < .0014)] -= .25
    rm = BB & (k.nf[..., 1] < -.8); d = np.hypot(X, Z); k.sh[rm] = .72; put(rm & (d < .0040), "bronze", .30); k.sh[rm & (np.abs(d - .0072) < .0010)] = .46
    put(PP, "red", .46 + .28 * L); k.sh[PP & (np.floor(np.arctan2(X, Z) / .30) % 2 < 1)] -= .05; k.sh[PP & (Y > .0270)] -= .12

k.paint(paint); k.finish()

# ------------------------------------------------------------------ poses
def pose(P, d=(0, 0, 0, 0, 0, 0)): return at(*(a + b for a, b in zip(P, d)))
def pumped(W, x): return W @ T(0, -PUMP * x, 0) @ SUP
def base(W, x=0, bolt=None, r=TRIG, **kw):
    """x: how far the fore-end is pulled back, 0..1. The left hand rides on it and the bolt follows."""
    lo = {"pump": T(0, -PUMP * x, 0), "bolt": T(0, -.066 * (x if bolt is None else bolt), 0), **kw.pop("local", {})}
    return dict(W=W, R=(W @ GRIP, r), L=(pumped(W, x), CUP), **{**dict(hide=("shell", "hull"), local=lo), **kw})
def breathe(t, T_=4.0, g=1.0): return tuple(g * v for v in (.0012 * sin(t / T_), 0, .0024 * sin(t / T_, 0, 2), .35 * sin(t / T_, 0, 2), .25 * sin(t / T_), .25 * sin(t / T_)))

def idle(t): return base(pose(HIP, breathe(t)))
def aimed(d): d["R"] = (d["W"] @ LOWER @ GRIP, d["R"][1]); return d
def ads(t): return aimed(base(pose(ADS, breathe(t, g=.14)), r=TRIG_ADS))
def walk(t):
    u = t / .8; return base(pose(HIP, (.0085 * sin(u), .004 * cos(u, 0, 2), -.0060 * abs(sin(u)) + .003, .7 * cos(u, 0, 2), .8 * sin(u, .05), 1.4 * sin(u, -.05))))

FIRE, PUMP_T = 17 / 60, 34 / 60                                          # one after the other they fill fireInterval, .85 s
def lift(t): return track(t, [(-.09, 0), (.13, .85), (.27, 1.05, "l"), (.41, -.35), (.55, 0)])             # how far the gun is tipped for the pump, from the pump's start
def body(P, g, t):
    """Where the gun is t seconds after the shot. One curve for both clips: the recoil runs into the pump with no stop."""
    a, b, j = kick(t, .035, 11, 1.5), kick(t - .010, .05, 10, 1.3), lift(t - FIRE); e = 1 - smooth((t - .20) / .22)
    if P is ADS: j *= .35
    return pose(P, (.006 * a * g * e - .004 * j, -.075 * a * g * e - .018 * j, .010 * b * g * e + .010 * j, 8.5 * b * g * e + 7 * j, -1.5 * a * g * e + 5 * j, -4 * b * g * e + 7 * j))
def shot(P, g):
    TR = TRIG if g == 1 else TRIG_ADS; SQ = {**TR, "index": SQUEEZE["index"]}
    def f(t):
        return (aimed if P is ADS else lambda d: d)(base(body(P, g, t), r=track(t, [(0, TR), (.016, SQ), (.08, SQ), (.16, TR)]),
                    flash=(1.15, 20) if t < .018 else (1.0, 75) if t < .035 else (.75, 130) if t < .052 else (.40, 160) if t < .068 else (0, 0),
                    local=dict(trigger=R(track(t, [(0, 0), (.016, 16), (.08, 16), (.15, 0)]), "X"))))
    return f

def pump(P, g):
    def f(t):
        """Back, hull out to the left, forward."""
        x = track(t, [(.02, 0), (.17, .92, "i"), (.24, 1, "l"), (.38, 0, "i")])
        kw = dict(hide=("shell",), r=TRIG if P is HIP else TRIG_ADS); u = t - .17
        if u > 0:
            W0 = body(P, g, FIRE + .17); o = W0 @ Vector((PORT.x - .006, PORT.y - .01, PORT.z)); d = W0.to_3x3() @ Vector((-1.15, -.42, .62))
            kw["world"] = {"hull": Matrix.Translation(o + d * u + Vector((0, 0, -3.2 * u * u))) @ (R(-900 * u, "Z") @ R(420 * u, "X")).to_3x3().to_4x4() @ W0.to_3x3().to_4x4()}
        else: kw["hide"] = ("shell", "hull")
        return (aimed if P is ADS else lambda d: d)(base(body(P, g, FIRE + t), x, **kw))
    return f

# Shell by shell: ReloadStart, ReloadInsert once per shell (seated at .55 of it), ReloadEnd
START, INSERT, END = 17 / 60, 25 / 60, .30; SEAT = INSERT * .55
AJAR = .62                                                       # the bolt stays part open, so the brass shows in the port
IN_W = lambda P, x, y, z: P @ Vector((x, y, z))
HD, HP = (.42, .50, .76), (.88, -.30, -.29)                      # the loading hand: up from the lower left, its back to the left, thumb near
def shell_hand(M): return hand("L", M.translation, HD, HP, bar=(.106, .046), slide=.016)
WR = pose(RAISED)
G0 = WR @ T(*GATE)
S_IN = G0 @ R(14, "X") @ T(0, .012, .010)                        # seated, inside the receiver
S_AT = G0 @ T(-.022, -.030, -.030) @ R(-38, "Z") @ R(30, "X")                  # nose at the gate
S_LOW = Matrix.Translation((-.075, .300, -.190)) @ (R(-18, "Z") @ R(38, "X")).to_3x3().to_4x4()
def r_start(t):
    W = at(*track(t, [(0, HIP), (START, RAISED)])); a, b = track(t, [(0, 0), (.06, 0), (START, 1)]), track(t, [(.08, 0), (START, AJAR)])
    d = base(W, 0, b); d["L"] = (blend(pumped(W, 0), shell_hand(S_LOW), a), track(t, [(.02, CUP), (.12, OPEN), (START, HOLDS)])); return d
def r_insert(t):
    n = kick(t - SEAT, .03, 16, 2.5); W = pose(RAISED, (0, .004 * n, .004 * n, 1.4 * n, 0, -1.5 * n))
    M = track(t, [(0, S_LOW), (.13, S_AT), (.155, S_AT), (SEAT, S_IN, "i"), (.27, S_IN), (INSERT, S_LOW)])
    d = base(W, 0, AJAR); H = shell_hand(M)
    if t > .15: H = blend(H, shell_hand(S_AT @ T(.002, .030, .012)), track(t, [(.155, 0), (SEAT, .75), (.27, .75), (.36, 0)]))
    d["L"] = (H, track(t, [(0, HOLDS), (.15, HOLDS), (SEAT, PUSH), (.28, OPEN), (INSERT, HOLDS)]))
    d["world"] = {"shell": M}; d["hide"] = ("hull",) if t < SEAT + .02 or t > INSERT - .02 else ("hull", "shell")
    return d
def r_end(t):
    W = at(*track(t, [(0, RAISED), (END, HIP)])); d = base(W, 0, track(t, [(.02, AJAR), (.12, 0, "i")]))
    d["L"] = (blend(shell_hand(S_LOW), pumped(W, 0), track(t, [(0, 0), (.24, 1)])), track(t, [(0, HOLDS), (.10, OPEN), (.26, CUP)])); return d

def inspect(t):
    A, B = (.095, .300, -.120, 24, 42, 14), (-.035, .340, -.120, 10, -38, -14)
    W = flow(t, [(0, at(*HIP)), (.45, at(*A)), (1.05, at(*tuple(a + b for a, b in zip(A, (.003, 0, .003, 2, 4, 2))))), (1.5, at(*B)), (2.0, at(*tuple(a + b for a, b in zip(B, (0, 0, .003, 2, -4, -2))))), (2.5, at(*HIP))])
    return base(W, 0, track(t, [(.5, 0), (.62, .8), (.92, .8), (1.0, 0, "i")]))

LOW = (.190, .230, -.460, -34, 20, -16)
k.clip("Idle", idle, 4.0, True)
k.clip("Walk", walk, .8, True)
k.clip("Fire", shot(HIP, 1), FIRE, next="Pump")
k.clip("Pump", pump(HIP, 1), PUMP_T, after="", eject_s=.17)
k.clip("Ads", ads, 4.0, True)
k.clip("AdsFire", shot(ADS, .5), FIRE, after="Ads", next="AdsPump")
k.clip("AdsPump", pump(ADS, .5), PUMP_T, after="", next="Ads", eject_s=.17)
k.clip("ReloadStart", r_start, START, next="ReloadInsert")
k.clip("ReloadInsert", r_insert, INSERT, True, insert_s=round(SEAT, 4), next="ReloadEnd")
k.clip("ReloadEnd", r_end, END, after="ReloadInsert")
k.clip("Inspect", inspect, 2.5)
k.clip("SwitchIn", lambda t: base(at(*track(t, [(0, LOW), (.22, tuple(a + b for a, b in zip(HIP, (0, 0, .006, 3, 0, 0))), "o"), (.30, HIP)]))), .30, after="")
k.clip("SwitchOut", lambda t: base(at(*track(t, [(0, HIP), (.2, LOW, "i")]))), .20, next="")
k.export()
k.preview([("Idle", 0), ("Fire", .017), ("Pump", .25), ("ReloadInsert", .15)])
