"""Builds the armour plate and the animation that puts it in. Run: blender -b --factory-startup --python build_plate.py
The left hand lifts a plate in front of the player, lets it down into the vest and shoves it home, while the right hand pulls
the vest's pocket open. The clip starts and ends with everything out of view, so that several plates can follow each other.

The 'weapon' bone is the plate, which the game also lays on the ground and draws as an icon. Plate space: +Z up, -Y the side
towards the player. Vest space: the origin is the middle of the pocket's mouth, the plate slides in along -Z."""
import os, sys
HERE = globals().get("OUT_DIR") or os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.dirname(HERE))
import importlib, viewmodel_kit; importlib.reload(viewmodel_kit)
from viewmodel_kit import *
import viewmodel_kit as kit

SEAT, PLATE_S = 48 / FPS, 60 / FPS             # seconds the poses below are written in
SLOW = 2                                       # the clip plays them this many times slower. PLATING in src/data/health.ts follows
HW, TOP, BOTTOM, THICK = .098, .105, -.120, .0095        # half width, edges and half thickness of the plate, metres
SEATED = -.104                                 # the plate's middle below the mouth when it is in

for ramp, colours in (("ceramic", "15171a 24282c 363c41 4b5359 656f76 87929a b6c0c6"), ("canvas", "0d0f09 1a1d11 2a2e1b 3c4227 525a36 6e774b 959d6e"),
                      ("signal", "0c2233 123a56 1b5a82 2a7fb2 45a4da 7cc8f0 c4ebff")):
    kit.RAMP[ramp] = np.array(hexc(colours)); kit.MATS.append(ramp)


class Plate(Viewmodel):
    home = "Insert"

    def loft(s, part, rings, w="weapon", frame="weapon", **kw):
        return super().loft(part, rings, w, "vest" if w == "vest" else frame, **kw)        # built in its own bone's space


def frame(o, d, p, side):
    """Hand matrix from the middle of the palm, where the fingers point and where the palm faces."""
    return hand(side, o, d, p, bar=(.055, .020))

START = at(0, .420, -.050)
PINCH = fingers((8, 12, 8, 2), (8, 12, 8), (10, 14, 8), (14, 16, 10, -3), (.30, .42, .86), (.15, .95, -.10), (16, 22))
PUSH = fingers((26, 30, 18, 3), (26, 32, 18), (28, 34, 18), (32, 36, 20, -4), (.66, .66, .34), tcurl=(14, 18))
HOOK = fingers((48, 52, 26, 2), (50, 54, 26), (52, 54, 28), (54, 54, 28, -3), (.34, .66, .66), (-.30, .55, .78), (20, 26))
# on the plate: fingers flat behind it, thumb over the left edge. Then the heel of the hand on top of it.
HOLD = frame((-HW + .012, THICK + .020, .014), (.96, .10, .26), (.10, -1, 0), "L")
SHOVE = frame((-.022, -.004, TOP + .010), (.62, .62, .18), (.05, .20, -1), "L")
# on the vest: fingers hooked over the lip of the outer panel, pulling it away
PULL = frame((.122, .030, .012), (-.66, .62, .34), (-.30, -.30, -.90), "R")

k = Plate("Plate", HERE, START, (T(.3, 0, -.2) @ PULL, HOOK), (HOLD, PINCH), [("vest", (0, 0, 0), "root")])
k.arms()

# ------------------------------------------------------------------ plate
bow = lambda x: -.013 * (x / HW) ** 2             # curved round the chest: the sides come back towards the player
def section(x, top, bottom, t, c=.0035):
    y = bow(x)
    return [Vector((x, y + a, z)) for a, z in ((-t + c, bottom), (t - c, bottom), (t, bottom + c), (t, top - c), (t - c, top), (-t + c, top), (-t, top - c), (-t, bottom + c))]
# shooter's cut: the upper corners are sloped, the lower ones only clipped
CUT = [(-HW, .040, -.103, .0060), (-HW + .005, .046, -.109, THICK), (-.052, TOP, BOTTOM, THICK), (-.018, TOP, BOTTOM, THICK),
       (.018, TOP, BOTTOM, THICK), (.052, TOP, BOTTOM, THICK), (HW - .005, .046, -.109, THICK), (HW, .040, -.103, .0060)]
k.loft("plate", [section(*c) for c in CUT], density=430, caps=(True, True))

# ------------------------------------------------------------------ vest
VW, DEEP = .130, .235
def panel(part, y, t, lip, w=VW):
    """An upright cloth panel, curved like the plate, with its padded rim at `lip`."""
    rows = [(-DEEP, t * .8), (-.110, t), (-.030, t), (lip - .016, t), (lip - .013, t * 1.5), (lip - .003, t * 1.5), (lip, t * .8)]
    # skinned from side to side: across its height, the middle of a curved ring would lie outside the cloth
    rings = [[Vector((x, y + bow(x) - h, z)) for z, h in rows] + [Vector((x, y + bow(x) + h, z)) for z, h in rows[::-1]] for x in (-w, -w * .55, 0, w * .55, w)]
    k.loft(part, rings, "vest", density=300, caps=(True, True))
panel("inner", -.0215, .0050, -.004)
panel("outer", .0215, .0050, .010)
for s in (-1, 1): k.box("gusset", (s * (VW - .004), -.013, -.125), (.004, 0, 0), (0, .024, 0), (0, 0, .108), "vest", density=260)
for z in (-.058, -.092, -.126): k.box("webbing", (0, -.0300, z), (.088, 0, 0), (0, .0022, 0), (0, 0, .0085), "vest", density=300)
for s in (-1, 1):                                                                # shoulder straps, dropping towards the player
    k.box("strap", (s * .110, -.072, -.062), (.0165, 0, 0), (s * .004, -.032, -.050), (0, .0030, -.0019), "vest", density=300)
    k.box("buckle", (s * .104, -.0400, -.014), (.0205, 0, 0), (0, .0100, 0), (0, 0, .0075), "vest", density=300)


def paint(k):
    put, X, Y, Z = k.put, k.X, k.Y, k.Z; lt = k.nw @ LIGHT
    n1, n2, n3 = noise(k.pos, (55,) * 3, 1) - .5, noise(k.pos, (150,) * 3, 2) - .5, noise(k.pos, (420,) * 3, 3) - .5
    P = k.is_("plate"); near = P & (k.nf[..., 1] < -.5); far = P & (k.nf[..., 1] > .5)
    put(P, "ceramic", .46 + .24 * lt + .16 * n1 + .12 * n2 + .08 * n3)
    rim = np.minimum(np.minimum(TOP - Z, Z - BOTTOM), np.minimum(HW - np.abs(X), (TOP - Z) * .62 + (HW - np.abs(X)) * .78 - .024))
    k.sh[(near | far) & (rim > .0095) & (rim < .0125)] -= .20                        # the wrap's seam
    k.sh[(near | far) & (rim <= .0095)] -= .07; k.sh[P & (k.edge < .9)] += .20
    k.speck(P & (rim < .008), "steel", .22, .50, 130, 4)                                     # worn where it rubs
    for a, b, c in ((.030, -.9, .030), (-.050, .7, -.060)): k.sh[(near | far) & (np.abs((X - a) + b * (Z - c)) < .0011) & (np.abs(Z - c) < .020)] += .22
    tape = (near | far) & (Z > .042) & (Z < .060) & (rim > .0125); put(tape, "signal", .66 + .12 * lt + .14 * n2)         # found at a glance, like the HUD's plates
    lab = near & (np.abs(X) < .044) & (Z > -.050) & (Z < .030); put(lab, "thread", .80 + .10 * n2)
    row = np.floor((Z + .050) / .0100); wide = .014 + .024 * np.modf(np.abs(np.sin(row * 12.99) * 43758.5))[0]
    k.sh[lab & (np.modf((Z + .050) / .0100)[0] > .55) & (X > -.037) & (X < -.037 + wide * 2) & (Z < .010)] = .22          # lines of small print
    put(lab & (Z > .014) & (Z < .024) & (np.abs(X) < .037), "red", .55)
    C = k.is_("inner", "outer", "gusset"); weave = (np.floor(k.lu / 2) + np.floor(k.lv / 2)) % 2
    put(C, "canvas", .44 + .26 * lt + .16 * n1 + .12 * n2 + .05 * weave)
    k.sh[C & (k.edge < .9)] += .10; k.sh[C & (k.crease < 1)] -= .14
    lip = np.where(k.is_("inner"), -.004, .010)
    k.sh[k.is_("inner", "outer") & (np.abs(Z - lip + .0165) < .0016)] -= .20
    put(k.is_("inner", "outer") & (np.abs(Z - lip + .0195) < .0011) & (np.floor(X * 260) % 2 < 1), "thread", .46)
    put(k.is_("outer") & (k.nf[..., 1] < -.4) & (Z > -.050) & (Z < -.008), "glove", .36 + .5 * n3 + .2 * n2)                    # velcro inside the pocket
    W = k.is_("webbing", "strap"); put(W, "canvas", .58 + .24 * lt + .14 * n2 + .10 * n3); k.sh[W & (k.edge < .9)] += .10
    put(k.is_("webbing") & (np.abs(np.modf(np.abs(X) / .034 + .5)[0] - .5) < .035), "canvas", .20)                                # bar tacks
    put(k.is_("buckle"), "gun", .44 + .28 * lt + .14 * n2); k.sh[k.is_("buckle") & (k.edge < .9)] += .20

k.paint(paint); k.finish()

# ------------------------------------------------------------------ the one clip
VEST = T(.004, .350, -.128) @ R(-17, "X")                                            # pulled up and tipped away, so that the mouth shows
VEST_DOWN = T(.010, .270, -.400) @ R(-38, "X")
inside = lambda z, tip=0, x=0: VEST @ T(x, 0, z) @ R(tip, "Y")
PLATE_DOWN = at(-.170, .330, -.420, -30, 25, -25)
PLATE_KEYS = [(0, PLATE_DOWN), (.200, at(-.034, .410, -.052, -6, 10, -9)), (.300, at(-.008, .398, -.016, -5, -5, 3)),
              (.400, inside(.098, 2)), (.540, inside(-.012, -1)), (.620, inside(-.030, 1.5))]
HAND_AWAY = T(-.260, .250, -.420) @ frame((0, 0, 0), (.50, .80, .20), (.5, -.1, -.8), "L")


def insert(t):
    bump = kick((t - SEAT) * SLOW + .035, .035, 16, 3.0) * (1 - smooth((t - .93) / .07)) if t > SEAT - .035 / SLOW else 0
    out = smooth((t - .840) / (PLATE_S - .840)) ** 1.15
    V = track(t, [(0, VEST_DOWN), (.070, VEST_DOWN), (.330, VEST, "o")]) if t < .5 else blend(VEST, VEST_DOWN, out)
    V = T(.0018 * sin(t / .5), 0, .0022 * sin(t / .5, .2) * smooth(t / .1) * (1 - smooth((t - .9) / .1)) - .016 * bump) @ V @ R(-4 * bump, "X")
    shake = V @ VEST.inverted()
    if t <= .620: W = flow(t, PLATE_KEYS)
    else: W = inside(track(t, [(.620, -.030), (.690, -.036), (SEAT, SEATED, "i")]), 1.5 * (1 - smooth((t - .66) / .14)))
    if t > .400: W = shake @ W
    # the left hand carries the plate halfway in, goes over the top of it and shoves
    rest = W @ SHOVE
    if t <= .560: L, fl = W @ HOLD, PINCH
    elif t <= .690:
        u = smooth((t - .560) / .130); L = T(-.022 * math.sin(math.pi * u), -.030 * math.sin(math.pi * u), .050 * math.sin(math.pi * u)) @ blend(W @ HOLD, rest, u)
        fl = track(u, [(0, PINCH), (1, PUSH)])
    else: L, fl = blend(rest, HAND_AWAY, smooth((t - .830) / (PLATE_S - .830))), PUSH
    if t > .970: k_ = smooth((t - .970) / .030); fl = track(k_, [(0, PUSH), (1, PINCH)]); L = blend(L, PLATE_DOWN @ HOLD, k_); W = blend(W, PLATE_DOWN, k_)
    # fingers open round the lip while the vest comes up, and let go at the end
    grip = track(t, [(0, 0.0), (.170, 0.0), (.300, 1.0), (.850, 1.0), (.960, 0.0), (PLATE_S, 0.0)])
    H = V @ blend(T(.060, -.010, .045) @ PULL, PULL, grip)
    return dict(W=W, L=(L, fl), R=(H, track(grip, [(0, RELAXED), (1, HOOK)])), world={"vest": V}, local={}, hide=())


k.clip("Insert", lambda t: insert(t / SLOW), PLATE_S * SLOW, after="", next="Insert", insert_s=SEAT * SLOW)
k.export()
k.preview([("Insert", t * SLOW) for t in (.3, .5, .7, SEAT)])
if os.environ.get("SHEET"):
    k.shots(os.environ["SHEET"], [("Insert", t * SLOW) for t in (.1, .2, .3, .4, .5, .6, .7, .75, .8, .85, .9, .95)], 3, (560, 315))
    k.shots(os.environ["SHEET"].replace(".png", "_side.png"), [("Insert", t * SLOW) for t in (.3, .3, .5, .5, .7, .7, .8, .8)], 2, (560, 400),
            [((-.75, -.05, .25), (0, .36, -.12), 40), ((.55, -.1, .35), (.03, .36, -.12), 40)])
