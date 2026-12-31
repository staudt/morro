"""Builds the player's kicking leg. Run: blender -b --factory-startup --python build_leg.py
Shape and colours follow raycaster/public/sprites/kick.png, at a slower pace: a black laced boot sole first, the toes up, and olive
cargo trousers coming from the lower left. It is the left leg, so it stays clear of the gun.

Bone space is the same for thigh, shin and foot: +Y along the bone, +Z the front of the leg and the top of the foot, -X
the outside. The bind pose is the fully stretched kick, which is also what the light is baked for."""
import os, sys
HERE = globals().get("OUT_DIR") or os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.dirname(HERE))
import importlib, viewmodel_kit; importlib.reload(viewmodel_kit)
from viewmodel_kit import *
import viewmodel_kit as kit

THIGH, SHIN = .470, .460
CONTACT, KICK_S = 11 / FPS, 33 / FPS          # seconds, on whole frames. KICK in src/data/weapons.ts follows these

for ramp, colours in (("olive", "0b0c07 171a0e 272b17 3b4023 535833 717549 989a6c"), ("leather", "060607 0f0f11 1a1a1d 29292d 414146 6c6c71 a9a8a8")):
    kit.RAMP[ramp] = np.array(hexc(colours)); kit.MATS.append(ramp)


class Leg(Viewmodel):
    """The kit's painting, baking and export on a leg instead of a weapon with arms."""
    sides, home = "", "Kick"

    def __init__(s, name, here, bind, tex=256):
        s.name, s.here, s.tex, s.sleeves = name, here, tex, False
        s.V, s.P, s.W, s.Fr, s.F, s.ISL = [], [], [], [], [], []
        s.bones = [("thigh", None, "root"), ("shin", None, "thigh"), ("foot", None, "shin")]
        s.parent = {n: p for n, _, p in s.bones}
        s.bind = {"root": Matrix(), **bind}; s.frames = {**bind, "foot": bind["foot"] @ Matrix.Diagonal((1.2, 1.2, 1.2, 1))}      # a big boot reads better
        s.soft, s.clips, s.info, s.path, s.bend = set(), [], {}, {}, {}

    def loft(s, part, rings, w, frame=None, **kw): return super().loft(part, rings, w, frame or w, **kw)      # built in its bone's space

    def solve(s, pose):
        M = {"root": Matrix(), **pose}
        return {n: (s.bind[p].inverted() @ s.bind[n]).inverted() @ M[p].inverted() @ M[n] for n, _, p in s.bones}


def frame(o, y, z):
    y = Vector(y).normalized(); z = Vector(z); z = (z - y * z.dot(y)).normalized()
    return Matrix.Translation(o) @ Matrix((y.cross(z), y, z)).transposed().to_4x4()


def leg(hip, ankle, rise, turn=0, lean=0):
    """Bones from the hip and ankle. rise: degrees the toes point up, turn: toes to the left, lean: foot rolls over."""
    S, A = Vector(hip), Vector(ankle); D = A - S; L = D.length
    if L > (THIGH + SHIN) * .998: S += D * (1 - (THIGH + SHIN) * .998 / L); D = A - S; L = D.length      # the hip follows a stretched leg
    D.normalize(); a = (THIGH ** 2 - SHIN ** 2 + L * L) / (2 * L)
    pole = Vector((-.28, .10, 1)); pole = (pole - D * pole.dot(D)).normalized()
    K = S + D * a + pole * math.sqrt(max(THIGH ** 2 - a * a, 0))
    return {"thigh": frame(S, K - S, pole), "shin": frame(K, A - K, pole),
            "foot": Matrix.Translation(A) @ R(turn, "Z") @ R(rise, "X") @ R(lean, "Y")}


#        seconds,  hip,                 ankle,              toes up, turn, lean, ease into the key
KEYS = [(0,        (-.12, .02, -.70), (-.10, .44, -.94), 25, 4, 0),
        (.0750,    (-.12, .05, -.52), (-.05, .60, -.44), 58, 6, -3, "l"),
        (CONTACT,  (-.13, .00, -.350), (-.015, .930, -.250), 80, 3, -4, "i"),
        (.2250,    (-.13, .02, -.345), (-.010, .945, -.240), 84, 3, -4, "o"),
        (.3000,    (-.13, .00, -.365), (-.015, .905, -.270), 78, 3, -3, "s"),
        (.4250,    (-.12, .04, -.53), (-.05, .66, -.50), 55, 5, 0, "l"),
        (KICK_S,   (-.12, .02, -.72), (-.10, .44, -.98), 25, 4, 0, "o")]


def kick_pose(t):
    v = track(t, [(k[0], (*k[1], *k[2], *k[3:6]), *k[6:]) for k in KEYS])
    return leg(v[0:3], v[3:6], *v[6:9])


k = Leg("Leg", HERE, kick_pose(CONTACT))
T_, S_, F_ = {"thigh": 1}, {"shin": 1}, {"foot": 1}
BEND = {"thigh": .5, "shin": .5}

# ------------------------------------------------------------------ trousers
def cloth(y, a, b, seed, z=0, n=10, wob=.075):
    """A ring of loose cloth: half width a, half depth b, uneven so the outline has folds."""
    return [Vector((a * w * math.sin(q), y, z - b * w * math.cos(q))) for j in range(n) for q, w in ((TAU * (j + .5) / n, 1 + wob * (2 * flick(j, seed) - 1)),)]

TROUSERS = [(cloth(-.02, .098, .100, 1), T_, "thigh"), (cloth(.10, .096, .098, 2), T_, "thigh"), (cloth(.20, .091, .092, 3), T_, "thigh"), (cloth(.29, .088, .088, 4), T_, "thigh"),
            (cloth(.375, .080, .082, 5), T_, "thigh"), (cloth(.430, .078, .080, 6), {"thigh": .8, "shin": .2}, "thigh"), (cloth(.000, .074, .078, 7), BEND, "shin"),
            (cloth(.045, .076, .077, 8), {"thigh": .15, "shin": .85}, "shin"), (cloth(.110, .073, .074, 9, -.004), S_, "shin"), (cloth(.165, .077, .079, 10, -.008), S_, "shin"),
            (cloth(.215, .070, .071, 11, -.008), S_, "shin"), (cloth(.255, .075, .076, 12, -.006), S_, "shin"), (cloth(.285, .066, .066, 13, -.004, wob=.04), S_, "shin"), (cloth(.292, .050, .050, 14, -.002, wob=0), S_, "shin")]
k.loft("trousers", [r for r, *_ in TROUSERS], [w for _, w, _ in TROUSERS], [f for *_, f in TROUSERS], density=300, soft=True)
# cargo pocket on the outside of the thigh, with its flap and two buttons
k.box("pocket", (-.074, .350, .026), (.016, 0, 0), (0, .066, 0), (.010, 0, .050), "thigh", density=300)
k.box("flap", (-.078, .294, .026), (.0165, 0, 0), (0, .020, 0), (.010, 0, .054), "thigh", density=300)

# ------------------------------------------------------------------ boot
def oval(y, a, b, z=0, n=8): return [Vector((a * math.sin(q), y, z - b * math.cos(q))) for q in (TAU * (j + .5) / n for j in range(n))]
k.loft("collar", [oval(.268, .050, .052, -.004), oval(.272, .057, .059, -.004), oval(.300, .058, .060, -.004), oval(.306, .053, .055, -.004)], "shin", "shin", density=430)
k.loft("shaft", [oval(.300, .054, .056, -.004), oval(.345, .050, .054, -.004), oval(.400, .046, .055, -.004), oval(.450, .044, .058, -.002), oval(.485, .043, .058, .000)], "shin", "shin", density=430)

def upper(y, w, top, crown):
    """Section of the boot across the foot: straight sides from the welt, a rounded top."""
    b = -.066; h = top - b
    return [Vector(p) for p in ((-w, y, b), (-w * 1.03, y, b + h * .45), (-w * .80, y, b + h * .82), (-w * crown, y, top), (w * crown, y, top), (w * .80, y, b + h * .82), (w * 1.03, y, b + h * .45), (w, y, b))]
k.loft("upper", [upper(-.074, .024, .004, .40), upper(-.062, .037, .022, .45), upper(-.030, .041, .034, .45), upper(.020, .041, .030, .42), upper(.060, .043, .012, .42),
                 upper(.100, .048, -.004, .45), upper(.130, .050, -.014, .50)], F_, "foot", density=470, caps=(True, False))
k.loft("toecap", [upper(.126, .0525, -.010, .52), upper(.150, .0520, -.013, .52), upper(.178, .0450, -.020, .50), upper(.198, .0320, -.032, .48), upper(.208, .0180, -.046, .45)], F_, "foot", density=470, caps=(True, True))
# tongue over the instep, under the laces
k.loft("tongue", [[Vector((x, y, z + d)) for x, d in ((-.017, -.010), (-.015, .003), (.015, .003), (.017, -.010))] for y, z in ((.112, -.006), (.075, .010), (.040, .026), (.018, .036))], F_, "foot", density=430, caps=(True, True))

def outsole(y, w, b=-.090, t=-.064): return [Vector(p) for p in ((-w * .94, y, b), (-w, y, b + .007), (-w, y, t), (w, y, t), (w, y, b + .007), (w * .94, y, b))]
SOLE = [(-.082, .026), (-.070, .040), (-.030, .044), (.015, .040), (.060, .043), (.110, .054), (.150, .056), (.182, .048), (.204, .034), (.216, .018)]
k.loft("sole", [outsole(y, w, -.090 if y < .02 or y > .07 else -.080) for y, w in SOLE], F_, "foot", density=430, caps=(True, True))
for i, (y, w) in enumerate(((-.056, .042), (-.022, .044), (.088, .049), (.120, .054), (.152, .054), (.184, .046))):    # lugs that show past the edge
    for sx in (-1, 1): k.box("lug", (sx * w * .62, y, -.092), (w * .42, 0, 0), (0, .011, 0), (0, 0, .005), "foot", density=300)

# laces: crosses up the instep and the shaft, with a bow at the top
def lace(a, b, bone, r=.0030):
    A, B = Vector(a), Vector(b); mid = (A + B) / 2 + Vector((0, 0, .004))
    k.tube("lace", [A, mid, B], r, bone, segs=4, ref=(0, 0, 1), turn=.5, frame=bone, density=300)
INSTEP = [(.104, -.001), (.084, .008), (.064, .017), (.044, .026)]
for (y0, z0), (y1, z1) in zip(INSTEP, INSTEP[1:]):
    lace((-.024, y0, z0), (.024, y1, z1), "foot"); lace((.024, y0, z0), (-.024, y1, z1), "foot", .0027)
for y0, y1 in zip((.440, .408, .376, .344), (.408, .376, .344, .312)):
    lace((-.025, y0, .050), (.025, y1, .049), "shin"); lace((.025, y0, .050), (-.025, y1, .049), "shin", .0027)
for sx in (-1, 1):
    k.tube("lace", [(0, .316, .056), (sx * .020, .302, .064), (sx * .036, .312, .058), (sx * .022, .324, .058), (0, .316, .057)], .0026, "shin", segs=4, turn=.5, frame="shin", density=300)
    k.tube("lace", [(0, .316, .057), (sx * .010, .338, .060), (sx * .020, .366, .057)], .0024, "shin", segs=4, turn=.5, frame="shin", density=300)


def paint(k):
    put, X, Y, Z = k.put, k.X, k.Y, k.Z; lt = k.nw @ LIGHT
    n1, n2, n3 = noise(k.pos, (60,) * 3, 1) - .5, noise(k.pos, (150,) * 3, 2) - .5, noise(k.pos, (420,) * 3, 3) - .5
    # trousers: heavy slanted folds, lit on their upper side, seams and dirt towards the hem
    TR, PO = k.is_("trousers"), k.is_("pocket", "flap")
    w = Y * 62 + X * 30 + 11 * noise(k.pos, (13, 15, 13), 8); fold = np.sin(w) * (.35 + .9 * noise(k.pos, (22,) * 3, 9))
    put(TR, "olive", .47 + .26 * lt + .15 * fold + .16 * n1 + .12 * n2 + .06 * n3)
    k.sh[TR & (fold < -.70)] -= .10; k.sh[TR & (fold > .88) & (lt > .1)] += .10
    k.sh[TR & (np.abs(X + .074) < .0022)] -= .20; k.sh[TR & (np.abs(X + .068) < .0016) & (np.floor(Y * 300) % 2 < 1)] += .16
    k.speck(TR & (Y > .16) & (k.full == "trousers"), "olive", .13, .33, 40, 3, vary=.25)
    put(PO, "olive", .50 + .26 * lt + .16 * n1 + .12 * n2 + .08 * n3)
    k.sh[PO & (k.edge < .9)] += .14
    k.sh[PO & (k.edge > 1.6) & (k.edge < 2.7) & (np.floor((Y + Z) * 260) % 2 < 1)] -= .22
    FL = k.is_("flap")
    for z in (-.006, .058): put(FL & (np.hypot(Y - .300, Z - z) < .0055), "bronze", .62)
    # leather: dark, with a broad cold shine and scuffs on whatever sticks out
    LE = k.is_("upper", "toecap", "shaft", "tongue", "collar")
    shine = np.clip((lt - .30) / .5, 0, 1)
    put(LE, "leather", .27 + .20 * lt + .16 * shine + .16 * n1 + .12 * n2 + .06 * n3)
    TC = k.is_("toecap"); k.sh[TC] += (.04 + .13 * np.clip((lt - .60) / .25, 0, 1))[TC]
    k.sh[LE & (k.edge < .9)] += .13; k.sh[LE & (k.crease < 1)] -= .12
    k.speck(TC, "warm", .20, .46, 120, 5, vary=.4)
    UP, SH, CO = k.is_("upper"), k.is_("shaft"), k.is_("collar")
    crease = np.abs(np.sin(Y * 190 + 3 * noise(k.pos, (70,) * 3, 6)))
    k.sh[UP & (Y > .065) & (Y < .118) & (crease < .28)] -= .15                                         # where the toes bend
    k.sh[SH & (crease < .16)] -= .11
    k.sh[CO & (np.abs(Y - .287) < .0022)] -= .22                                     # padded roll
    for sx in (-1, 1):                                                                                # eyelet strips, stitched
        strip = np.where(UP, np.abs(X - sx * .029), 9); k.sh[strip < .0016] -= .18
        put(SH & (Z > 0) & (np.abs(X - sx * .034) < .0013) & (np.floor(Y * 260) % 2 < 1), "thread", .40 + .2 * lt)
        for y, _ in INSTEP: put(UP & (np.hypot(X - sx * .026, Y - y) < .0042), "brass", .52 + .2 * lt)
        for y in (.440, .408, .376, .344, .312): put(SH & (Z > 0) & (np.hypot(X - sx * .027, Y - y) < .0042), "brass", .52 + .2 * lt)
    put(k.is_("tongue"), "leather", .20 + .16 * lt + .16 * n2)
    put(k.is_("lace"), "thread", .34 + .26 * lt + .20 * n3 + .10 * n2)
    SO, LU = k.is_("sole"), k.is_("lug")
    put(SO | LU, "warm", .24 + .20 * lt + .16 * n1 + .16 * n2)
    k.sh[SO & (k.edge < .9)] += .14
    put(SO & (np.abs(Z + .0668) < .0018) & (np.floor(k.lu / 1.5) % 2 < 1), "thread", .46 + .22 * lt)      # welt stitching
    k.speck(SO | LU, "bronze", .22, .30, 90, 9, vary=.4)                                                  # street dirt


k.paint(paint); k.finish()
k.meshes[0].name = k.meshes[0].data.name = "Leg_Mesh"
k.clip("Kick", kick_pose, KICK_S, after="", next="", contact_s=CONTACT)
k.export()
if os.environ.get("SHEET"):
    k.shots(os.environ["SHEET"], [("Kick", f / FPS) for f in (2, 5, 8, 11, 14, 18, 22, 26, 30)], 3)
    k.shots(os.environ["SHEET"].replace(".png", "_side.png"), [("Kick", CONTACT)] * 3 + [("Kick", 5 / FPS)] * 3, 3, (520, 400),
            [((-1.1, .1, .35), (-.05, .65, -.32), 45), ((.35, .45, .25), (-.02, .95, -.22), 40), ((-.35, .55, .12), (-.02, .95, -.22), 40)])
