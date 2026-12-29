"""Builds death-grid's machete viewmodel. Run: blender -b --factory-startup --python build_machete.py
Shape and colours follow raycaster/assets/sheets/machete*.png, with one right-to-left cut in place of the sprite's three swings."""
import os, sys
HERE = globals().get("OUT_DIR") or os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.dirname(HERE))
import importlib, viewmodel_kit; importlib.reload(viewmodel_kit)
from viewmodel_kit import *

def held(x, y, z, blade, edge):
    """Weapon matrix from the grip position, where the blade points and where its edge faces."""
    b = Vector(blade).normalized(); up = -Vector(edge); up = (up - b * up.dot(b)).normalized()
    return Matrix.Translation((x, y, z)) @ Matrix((b.cross(up), b, up)).transposed().to_4x4()

REST = held(.100, .450, -.178, (.30, .16, .94), (-.95, .22, .20))
GRIP = hand("R", (0, 0, 0), (0, .16, -.99), (-1, 0, 0), bar=(.074, .0300))
AWAY = Matrix.Translation((-.26, .10, -.45)) @ hand("L", (0, 0, 0), (.25, .85, .35), (.7, -.2, -.2)).to_3x3().to_4x4()

# weapon space: blade along +Y, cutting edge to -Z, handle round the origin
k = Viewmodel("Machete", HERE, REST, (GRIP, FIST), (AWAY, RELAXED), [("tip", (0, .470, .020), "weapon")], sleeves=True, left_idle=False)
k.arms()
#        y,    edge,   spine: broad belly, spine dropping to an upswept point
BLADE = [(.066, -.0170, .0160), (.090, -.0205, .0175), (.200, -.0255, .0205), (.310, -.0320, .0235), (.375, -.0335, .0240), (.420, -.0275, .0225), (.450, -.0160, .0215), (.472, .0010, .0215), (.488, .0205, .0235)]
rings = []
for y, e, s in BLADE:
    h = s - e; th = .0021 if y < .46 else .0014 if y < .48 else .0004
    rings.append([Vector((0, y, e)), Vector((-th, y, e + h * .20)), Vector((-th, y, s - h * .02)), Vector((th, y, s - h * .02)), Vector((th, y, e + h * .20))])
k.loft("blade", rings, density=520, caps=(True, True))
# wooden handle: guard shoulder, waist, bird's-head butt
hs = lambda y, a, b, t: [Vector((t * x, y, (a + b) / 2 + (b - a) / 2 * z)) for x, z in ((.5, -1), (1, -.45), (1, .45), (.5, 1), (-.5, 1), (-1, .45), (-1, -.45), (-.5, -1))]
k.loft("handle", [hs(.0700, -.0165, .0155, .0100), hs(.0660, -.0195, .0180, .0125), hs(.0560, -.0190, .0175, .0130), hs(.0480, -.0145, .0140, .0115), hs(.0050, -.0165, .0140, .0125),
                  hs(-.0420, -.0155, .0135, .0120), hs(-.0600, -.0200, .0150, .0130), hs(-.0760, -.0260, .0135, .0130), hs(-.0800, -.0230, .0090, .0100)], density=430, caps=(True, True))


def paint(k):
    put, X, Y, Z = k.put, k.X, k.Y, k.Z; L = k.nor @ LIGHT
    B, H = k.is_("blade"), k.is_("handle"); ys = [b[0] for b in BLADE]
    e, s = np.interp(Y, ys, [b[1] for b in BLADE]), np.interp(Y, ys, [b[2] for b in BLADE]); v = (Z - e) / np.maximum(s - e, 1e-4)      # 0 edge .. 1 spine
    n1, n2, n3 = noise(k.pos, (60, 44, 60), 1), noise(k.pos, (150,) * 3, 2), noise(k.pos, (420,) * 3, 3)
    put(B, "steel", .31 + .22 * (n1 - .5) + .16 * (n2 - .5) + .12 * (n3 - .5) + .10 * v)
    rust = n1 * .55 + n2 * .35 + .16 * n3
    put(B & (rust > .52) & (v > .20), "warm", .56 + .5 * (n2 - .5)); put(B & (rust > .635) & (v > .18), "rust", .36 + .6 * (n2 - .5) + .2 * (n3 - .5))
    k.speck(B & (v > .24), "rust", .10, .16, 230, 7, vary=.2)                       # pits
    bev = B & (v < .20); put(bev, "steel", .72 + .22 * (n2 - .5) + .10 * (n3 - .5)); put(bev & (v < .09), "steel", .95)
    nick = noise(k.pos, (1, 95, 1), 11); k.sh[bev & (nick > .80)] -= .38            # nicked edge
    k.sh[B & (np.abs(v - .215) < .020)] -= .16
    put(B & (v > .955), "bronze", .62 + .3 * (n2 - .5))                             # warm rim along the spine
    put(B & (noise(k.pos, (34, 26, 34), 13) > .82) & (Y > .22) & (v < .75) & (n2 > .35), "red", .10 + .16 * n2)       # a little dried blood
    g = noise(k.pos, (330, 26, 330), 5) - .5
    put(H, "wood", .42 + .26 * L + .30 * g + .12 * (noise(k.pos, (80,) * 3, 6) - .5)); k.sh[H & (np.abs(noise(k.pos, (260, 15, 260), 7) - .5) < .035)] -= .20
    k.sh[H & (k.edge < .9)] += .10; k.sh[H & (np.abs(Y - .0610) < .0016)] -= .20
    for y in (-.030, .012, .050):
        d = np.hypot(Y - y, Z + .0010); m = H & (np.abs(k.nf[..., 0]) > .8); put(m & (d < .0052), "wood", .06); put(m & (d < .0037), "brass", .52)

k.paint(paint); k.finish()

# ------------------------------------------------------------------ poses
def base(W, L=None, fl=RELAXED, pole=None): return dict(W=W, R=(W @ GRIP, FIST) + ((Vector(pole),) if pole else ()), L=L or (AWAY, fl), local={}, hide=())
def drift(W, t, T_=4.0): return Matrix.Translation((.0016 * sin(t / T_), 0, .0032 * sin(t / T_, 0, 2))) @ Matrix.Translation(W.translation) @ (R(.7 * sin(t / T_), "Y") @ R(.6 * sin(t / T_, 0, 2), "X")).to_3x3().to_4x4() @ W.to_3x3().to_4x4()
def idle(t): return base(drift(REST, t))
def walk(t):
    u = t / .8; W = Matrix.Translation(REST.translation + Vector((.011 * sin(u), 0, -.008 * abs(sin(u)) + .004))) @ (R(2.0 * sin(u, -.05), "Y") @ R(1.4 * cos(u, 0, 2), "X")).to_3x3().to_4x4() @ REST.to_3x3().to_4x4()
    return base(W)

# One attack: wind up to the right, cut across to the left, drop under the view and rise back to rest
WIND_S, HIT_S, SWING_S = .15, .24, .65
WIND = held(.225, .410, -.075, (.84, -.06, .54), (-.42, .50, .76))
SWING = [(0, REST), (WIND_S, WIND), (.20, held(.110, .480, -.070, (.74, .40, .54), (-.62, .70, .34))), (HIT_S, held(-.015, .510, -.085, (.26, .76, .60), (-.95, .30, .05))),
         (.29, held(-.165, .470, -.130, (-.54, .73, .42), (-.80, -.60, .02))), (.35, held(-.250, .415, -.205, (-.84, .48, .25), (-.50, -.86, -.02))),
         (.45, held(-.130, .400, -.300, (-.36, .56, .75), (-.90, -.38, -.14))), (.55, held(.040, .430, -.245, (.12, .30, .95), (-.98, .10, .09))), (SWING_S, REST)]
def tremble(t, c): w = .0011 * c * sin(12 * t); return Matrix.Translation((w, 0, w))          # whole cycles in every clip, so it closes
def charge(t):
    """Hold attack: the same wind-up, quick at first, then tighter until the meter is full. Let go by entering Swing at windup_s."""
    c = 1 - (1 - t) ** 2; return base(tremble(t, smooth(t)) @ blend(REST, WIND, .82 * smooth(t / .30) + .18 * c))
GUARD = held(.115, .400, -.125, (-.60, .20, .78), (-.72, .30, -.62))
PALM = fingers((30, 40, 24, 4), (34, 44, 24), (38, 46, 26), (44, 48, 28, -4), (.70, .45, .55), (-.10, .45, .90), (16, 12))
def guard(t, bump=0):
    """Blade across the view, left hand bracing the right wrist."""
    W = drift(GUARD, t); W = Matrix.Translation((.004 * bump, -.045 * bump, -.018 * bump)) @ W @ R(7 * bump, "X"); H = W @ GRIP
    return base(W, (hand("L", H @ Vector((0, -.006, -.016)), (.86, .30, .42), (.10, .82, -.56), bar=(.078, .034)), PALM))

k.clip("Idle", idle, 4.0, True)
k.clip("Walk", walk, .8, True)
k.clip("Swing", lambda t: base(flow(t, SWING)), SWING_S, windup_s=WIND_S, contact_s=HIT_S)
k.clip("Charge", charge, 1.0, next="ChargeHold")
k.clip("ChargeHold", lambda t: base(tremble(t, 1) @ WIND), .5, True)
k.clip("Guard", guard, 4.0, True)
k.clip("GuardHit", lambda t: guard(0, kick(t, .04, 10, 1.5) * (1 - smooth((t - .2) / .1))), .30, after="Guard", next="Guard")
DOWN = held(.150, .330, -.480, (.35, .75, .56), (-.90, .40, .10))
k.clip("SwitchIn", lambda t: base(track(t, [(0, DOWN), (.25, REST, "o")])), .25, after="")
k.clip("SwitchOut", lambda t: base(track(t, [(0, REST), (.2, DOWN, "i")])), .20, next="")
k.export()
k.preview([("Idle", 0), ("Swing", .15), ("Swing", .25), ("Guard", 0)])
