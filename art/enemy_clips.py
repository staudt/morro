"""Alert, reaction, fall, death, run and evade clips shared by the humanoid enemies.

Everything is driven through the helpers an enemy's build script already has (rot, arm,
leg, hips, idle), so it works for any body with the usual bone names. Extra bones (a gun,
a coil) keep their idle pose. Needs Blender 5.x.

    kit = Kit(rig, body, view_layer, rot=rot, arm=arm, leg=leg, hips=hips, idle=idle, ankle=J["ankle"], fps=30)
    build(kit, "Possessed", existing={"Idle": dict(frames=90, loop=True), ...})

Kit options for bodies that differ from the Possessed:
    stance  where idle(0) plants the feet, or the hit reactions start with a jump
    hang    hair bones, root first: they keep pointing where they hang when the head tips over
    held    weapon bones. Like the hair they never carry the body's weight: the body is grounded
            without them, then they are laid on the floor. The arm that carries one moves later and
            swings wider, see armed().
    nimble  gets up straight over both feet instead of rolling onto one hand
    light   other bones that never touch the floor or carry weight: lightning, a muzzle flash, an ammunition belt
    hidden  those of them that every clip made here shrinks to nothing
    settle  called on every frame once the body is posed, to put back what depends on it: a second hand on a gun

Units are metres, Z up, the character faces -Y, left is +X. For rot(): +x leans the torso
forward and swings limbs back, +z turns the left side backwards.
"""
import bpy, json, math
import numpy as np
from mathutils import Matrix, Quaternion, Vector

CORE = ("hips", "spine", "chest", "neck", "head", "jaw", "shoulder.L", "shoulder.R")
LIMBS = ("upper_arm.L", "upper_arm.R", "forearm.L", "forearm.R", "hand.L", "hand.R",
         "thigh.L", "thigh.R", "shin.L", "shin.R", "foot.L", "foot.R")
EASE = {
    "lin": lambda u: u,
    "smooth": lambda u: u * u * (3 - 2 * u),
    "in": lambda u: u * u,                       # accelerating: falls
    "out": lambda u: 1 - (1 - u) ** 3,           # fast attack, soft landing: hit reactions
}


def bump(t, at, width):
    return math.exp(-((t - at) / width) ** 2)


def curve(t, pts):
    """Smoothstepped value through (time, value) points."""
    if t <= pts[0][0]: return pts[0][1]
    for (a, va), (b, vb) in zip(pts, pts[1:]):
        if t <= b:
            return va + (vb - va) * EASE["smooth"]((t - a) / (b - a))
    return pts[-1][1]


class Kit:
    #         ankle offset from rest (x, y, z), pitch, yaw
    STANCE = {"L": (.035, -.05, 0, 0, 8), "R": (-.035, .06, 0, 0, -14)}

    def __init__(self, rig, body, view_layer, *, rot, arm, leg, hips, idle, ankle, fps, stance=STANCE, hang=(), held=(),
                 nimble=False, light=(), hidden=(), settle=None):
        self.rig, self.vl, self.fps = rig, view_layer, fps
        self.rot, self.arm, self.leg, self.hips, self.idle = rot, arm, leg, hips, idle
        self.ankle = Vector(ankle)
        self.stance, self.hang, self.held, self.loose, self.nimble = stance, hang, held, (*hang, *held), nimble
        self.light, self.hidden, self.settle = (*light, *hidden), hidden, settle
        # seconds the weapon arm trails the body, so a heavy blade does not jump on the first frame of a hit
        self.heavy = {"upper_arm.R": .035, "forearm.R": .05, "hand.R": .06, "weapon.R": .07} if held else {}
        self.pb = rig.pose.bones
        self.rest = {b.name: b.matrix_local.copy() for b in rig.data.bones}
        self.bones = [p.name for p in self.pb if p.name != "root"]
        # skin data for a fast ground check (same linear blend as the armature modifier and glTF)
        me = body.data
        names = [g.name for g in body.vertex_groups]
        self.co = np.array([(*v.co, 1.0) for v in me.vertices])
        self.weights = {n: np.zeros(len(me.vertices)) for n in names}
        for v in me.vertices:
            for g in v.groups:
                self.weights[names[g.group]][v.index] = g.weight
        total = sum(self.weights.values())
        for n in names:
            self.weights[n] /= total
        self.solid = sum(self.weights[n] for n in names if n not in self.loose and n not in self.light) > .5      # what can carry the body
        self.info = {}
        self.idle(0)
        self.vl.update()
        self.hanging = self.hair_now()

    # ---------------------------------------------------------------- pose snapshots
    def snap(self):
        return {n: self.pb[n].rotation_quaternion.copy() for n in self.bones}, self.pb["hips"].location.copy()

    def put(self, s):
        for n, q in s[0].items():
            self.pb[n].rotation_quaternion = q
            if n != "hips": self.pb[n].location = (0, 0, 0)
        self.pb["hips"].location = s[1]
        self.vl.update()

    def idle_pose(self):
        self.idle(0)
        return self.snap()

    def add(self, name, x=0, y=0, z=0):
        """Turn a bone further, about armature axes, on top of the pose it already has."""
        q = (Matrix.Rotation(math.radians(z), 3, "Z") @ Matrix.Rotation(math.radians(y), 3, "Y")
             @ Matrix.Rotation(math.radians(x), 3, "X"))
        R = self.rest[name].to_3x3()
        self.pb[name].rotation_quaternion = (R.inverted() @ q @ R).to_quaternion() @ self.pb[name].rotation_quaternion

    def arm_to(self, s, hit, w):
        """Blend one arm from wherever idle put it towards `hit`."""
        names = [n + "." + s for n in ("shoulder", "upper_arm", "forearm", "hand", "fingers", "weapon")]
        names = [n for n in names if n in self.pb]
        was = [self.pb[n].rotation_quaternion.copy() for n in names]
        self.arm(s, **hit)
        for n, q in zip(names, was):
            self.pb[n].rotation_quaternion = q.slerp(self.pb[n].rotation_quaternion, max(0.0, min(1.0, w)))

    def move_hips(self, x=0, y=0, z=0):
        self.pb["hips"].location += self.rest["hips"].to_3x3().inverted() @ Vector((x, y, z))

    def stand(self, s, dx=0, dy=0, dz=0, pitch=0, yaw=0):
        """Leg parameters for a foot where idle plants it, optionally moved from there."""
        return ik(*(a + b for a, b in zip(self.stance[s], (dx, dy, dz, pitch, yaw))))

    def plant(self, s, *moved):
        """Put a foot there right away. Call it last: the leg is solved from where the hips are."""
        _, dx, dy, dz, pitch, yaw = self.stand(s, *moved)
        self.leg(s, (self.ankle.x * (1 if s == "L" else -1) + dx, self.ankle.y + dy, self.ankle.z + dz), pitch, yaw)

    def armed(self, bare, holding):
        """Right arm parameters: `holding` keeps a blade clear of the body where `bare` would cut through it."""
        return holding if self.held else bare

    def hair_now(self):
        return {n: self.pb[n].matrix.to_quaternion() for n in self.hang}

    def trail(self, k=.7, hanging=None):
        """Turn the hair back towards the way it hangs in idle, so it does not move as one piece with the head."""
        for n in self.hang:
            self.vl.update()
            m = self.pb[n].matrix
            q = m.to_quaternion().slerp((hanging or self.hanging)[n], k)
            self.pb[n].matrix = Matrix.Translation(m.translation) @ q.to_matrix().to_4x4()
            self.pb[n].location = (0, 0, 0)

    def pose(self, hips=(0, 0, 0, 0, 0, 0), spine=(0, 0, 0), chest=(0, 0, 0), neck=(0, 0, 0), head=(0, 0, 0),
             jaw=10, armL=None, armR=None, legL=None, legR=None):
        """A full pose from parameters. Legs are either
        ("ik", dx, dy, dz, pitch, yaw)          ankle offset from rest, foot planted on the floor, or
        ("fk", (thigh x, y, z), knee, foot x)    relative to the pelvis, for airborne and lying bodies."""
        self.idle(0)
        self.hips(*hips)
        for n, v in (("spine", spine), ("chest", chest), ("neck", neck), ("head", head)):
            self.rot(n, *v)
        self.rot("jaw", jaw)
        for s, a in (("L", armL), ("R", armR)):
            if a is not None: self.arm(s, **a)
        for s, l in (("L", legL), ("R", legR)):
            if l is None: continue
            m = 1 if s == "L" else -1
            if l[0] == "ik":
                _, dx, dy, dz, pitch, yaw = l
                self.leg(s, (self.ankle.x * m + dx, self.ankle.y + dy, self.ankle.z + dz), pitch, yaw)
            else:
                _, thigh, knee, foot = l
                self.rot("thigh." + s, *thigh)
                self.rot("shin." + s, knee)
                self.rot("foot." + s, foot)
        self.trail()
        self.vl.update()
        return self.snap()

    def blend(self, line, t, lag=None):
        """Sample a timeline [(seconds, snapshot, ease), ...]; ease shapes the segment that ends at that key.
        lag = {bone name prefix: seconds} makes those bones trail the body (flop, follow-through)."""
        end = line[-1][0]

        def at(time):
            if time <= 0: return line[0][1], line[0][1], 0
            for (a, sa, _), (b, sb, ease) in zip(line, line[1:]):
                if time <= b: return sa, sb, EASE[ease]((time - a) / (b - a))
            return line[-1][1], line[-1][1], 0

        quats = {}
        for n in self.bones:
            d = next((v for k, v in (lag or {}).items() if n.startswith(k)), 0)
            # the lag fades out towards the end, so every clip still finishes exactly on its last key
            time = t - d * min(1.0, (end - t) / (3 * d)) if d else t
            a, b, u = at(time)
            quats[n] = a[0][n].slerp(b[0][n], u)
        a, b, u = at(t)
        return quats, a[1].lerp(b[1], u)

    # ---------------------------------------------------------------- ground contact
    def verts(self):
        out = np.zeros((len(self.co), 3))
        for n, w in self.weights.items():
            M = np.array(self.pb[n].matrix @ self.rest[n].inverted())
            out += w[:, None] * (self.co @ M.T)[:, :3]
        return out

    def lowest(self, bones=None):
        z = self.verts()[:, 2]
        on = sum(self.weights[b] for b in bones if b in self.weights) > .5 if bones else self.solid
        return float(z[on].min())

    def chain(self, name):
        b = self.rig.data.bones[name]
        return [name] + [c.name for c in b.children_recursive if c.name not in self.loose and c.name not in self.light]

    def swing(self, name, axis, deg):
        """Rotate a posed bone (and its children) about an armature axis through its head."""
        p = self.pb[name]
        h = p.head.copy()
        p.matrix = Matrix.Translation(h) @ Matrix.Rotation(math.radians(deg), 4, axis) @ Matrix.Translation(-h) @ p.matrix
        self.vl.update()

    def tilt_to_floor(self, name, floor, drop=False):
        """Swing a limb about the horizontal axis across it until it rests on `floor`: lifts it out of the
        ground, and with drop=True also lets a floating limb fall onto it."""
        p = self.pb[name]
        bones = self.chain(name)
        low = self.lowest(bones) - floor
        if low >= -.004 and not (drop and low > .008): return
        d = p.tail - p.head
        axis = d.cross(Vector((0, 0, 1)))                 # positive angles raise the tip
        if axis.length < .05 * d.length: return
        axis.normalize()
        sign = 1 if low < 0 else -1
        before = p.rotation_quaternion.copy()
        step, total = 4.0, 0.0
        while total < 100:
            self.swing(name, axis, sign * step)
            total += step
            now = self.lowest(bones) - floor
            if (sign > 0 and now >= -.004) or (sign < 0 and now <= .008):
                if sign < 0 and now < -.004: self.swing(name, axis, step * .5)
                return
        p.rotation_quaternion = before                    # cannot reach: leave the pose as authored
        self.vl.update()

    def lay(self, name, drop=False):
        """tilt_to_floor for hair and weapons: exact, because they are long enough to show a coarse step."""
        self.vl.update()
        p = self.pb[name]
        bones = [name] + [c.name for c in self.rig.data.bones[name].children_recursive]
        P = self.verts()[sum(self.weights[b] for b in bones) > .5] - np.array(p.head)
        d = p.tail - p.head
        axis = d.cross(Vector((0, 0, 1)))                 # positive angles raise the tip
        low = P[:, 2].min() + p.head.z
        if axis.length < .02 * d.length or (low >= -.003 and not (drop and low > .004)): return
        axis.normalize()
        up = low < 0
        turn = np.radians(np.arange(0, 120, .5)) * (1 if up else -1)
        lows = (np.outer(np.cos(turn), P[:, 2]) + np.outer(np.sin(turn), np.cross(np.array(axis), P)[:, 2])).min(1) + p.head.z
        there = lows >= -.003 if up else lows <= .004
        best = int(there.argmax()) if there.any() else int(lows.argmax() if up else lows.argmin())
        self.swing(name, axis, math.degrees(turn[best]))

    def lay_loose(self, drop=False):
        for n in self.loose:
            self.lay(n, drop)

    def ground(self, air=0.0, lying=False, drop=False):
        """Put the lowest vertex `air` metres above the floor. lying=True first tidies the limbs against the
        lowest point of the torso, so an arm under the body does not leave the whole body floating."""
        self.vl.update()
        if lying:
            floor = self.lowest(CORE)
            for n in LIMBS:
                self.tilt_to_floor(n, floor, drop)
        self.move_hips(z=air - self.lowest())
        self.vl.update()
        self.lay_loose(drop)

    def resting(self, s):
        """A snapshot of a lying pose settled on the floor with every limb resting on it."""
        self.put(s)
        self.ground(lying=True, drop=True)
        if self.loose:                                    # settle again, as every lying frame does, before laying the blade
            self.ground(lying=True)
            self.lay_loose(drop=True)
        return self.snap()

    # ---------------------------------------------------------------- recording
    def record(self, prefix, name, seconds, loop, fn, **extra):
        """fn(t seconds) leaves the rig posed. Every frame is keyed, so interpolation adds nothing."""
        frames = round(seconds * self.fps)
        self.rig.animation_data.action = None               # or vl.update() would replay the action over the pose
        poses = []
        for f in range(frames + 1):
            t = f / self.fps
            fn(0 if loop and f == frames else t)
            if self.settle: self.settle()
            poses.append(self.snap())
        act = bpy.data.actions.new(f"{prefix}_{name}")
        act.use_fake_user = True
        self.rig.animation_data.action = act
        prev = {}
        for f, (quats, loc) in enumerate(poses):
            for n, q in quats.items():
                q = q.copy()
                if n in prev and prev[n].dot(q) < 0: q.negate()
                prev[n] = q
                self.pb[n].rotation_quaternion = q
                self.pb[n].keyframe_insert("rotation_quaternion", frame=f, group=n)
            for n in self.hidden:
                self.pb[n].scale = (.001,) * 3
                self.pb[n].keyframe_insert("scale", frame=f, group=n)
            self.pb["hips"].location = loc
            self.pb["hips"].keyframe_insert("location", frame=f, group="hips")
        act.use_frame_range = True
        act.frame_start, act.frame_end = 0, frames
        act.use_cyclic = loop
        self.rig.animation_data.action = None
        self.info[name] = dict(seconds=round(frames / self.fps, 4), loop=loop, **extra)


# -------------------------------------------------------------------- the clips
def A(down=0, fwd=0, elbow=20, wrist=0, curl=0, shrug=0):
    """Arm parameters common to every enemy's arm()."""
    return dict(down=down, fwd=fwd, elbow=elbow, wrist=wrist, curl=curl, shrug=shrug)


def fk(tx=0, ty=0, tz=0, knee=0, foot=0):
    return ("fk", (tx, ty, tz), knee, foot)


def ik(dx=0, dy=0, dz=0, pitch=0, yaw=0):
    return ("ik", dx, dy, dz, pitch, yaw)


# ------------------------------------------------------------ run
def run_clip(kit, prefix, speed=3.2, seconds=.633, lean=1.0, crouch=.085):
    """A lurching run. The planted foot travels backwards at exactly `speed`, so it does not skate."""
    T = round(seconds * kit.fps) / kit.fps
    #         phase offset, stance share of the cycle, swing lift, sideways, foot yaw, where stance is centred
    gait = {"L": (0.0, .34, .17, .030, 6, -.035), "R": (.47, .29, .10, -.045, -17, .045)}

    bone = kit.rig.data.bones["foot.L"]
    ball = bone.tail_local - bone.head_local              # ankle to ball of the foot

    def roll(pitch):
        """How the ankle moves (y, z) when the foot tips up about its ball, which stays planted."""
        c, sn = math.cos(math.radians(pitch)), math.sin(math.radians(pitch))
        return ball.y * (1 - c) + ball.z * sn, ball.z * (1 - c) - ball.y * sn

    def foot(t, s):
        off, duty, lift, dx, yaw, centre = gait[s]
        p = (t / T - off) % 1
        travel = speed * duty * T
        if p < duty:
            k = p / duty
            heel = EASE["smooth"](max(0, (k - .55) / .45))
            ry, rz = roll(34 * heel)
            return ik(dx, centre - travel / 2 + travel * k + ry, rz, 34 * heel, yaw), k
        k = (p - duty) / (1 - duty)
        ry, rz = roll(34)
        y0, y1 = centre + travel / 2 + ry, centre - travel / 2
        v = travel / duty * (1 - duty)                    # keep the stance speed through lift-off and landing
        h = ((2 * k**3 - 3 * k**2 + 1) * y0 + (k**3 - 2 * k**2 + k) * v
             + (-2 * k**3 + 3 * k**2) * y1 + (k**3 - k**2) * v)
        z = rz * (1 - k) ** 2 + lift * math.sin(math.pi * min(1, k * 1.15) ** .8)
        pitch = curve(k, [(0, 34), (.3, 45), (.75, -12), (1, 0)])
        return ik(dx, h, z, pitch, yaw), None

    def fn(t):
        p = t / T
        c, s2 = math.cos(2 * math.pi * p), math.sin(2 * math.pi * p)
        legL, _ = foot(t, "L")
        legR, _ = foot(t, "R")
        # hips sink as each foot takes the weight, harder on the good (left) leg
        dipL, dipR = bump((p - .19 + .5) % 1, .5, .13), bump((p - .63 + .5) % 1, .5, .11)
        kit.pose(hips=(.030 * s2 + .008, .035, -crouch - .050 * dipL - .028 * dipR + .022,
                       17 * lean + 5 * dipL, 4 * s2 + 5 * dipR, -9 * c),
                 spine=(14 * lean + 4 * dipL, 3 * s2, 5 * c), chest=(13 * lean + 5 * dipR, 5 * s2 - 4, 9 * c),
                 neck=(5, 0, 0), head=(-36 * lean - 6 * dipL, 10 - 7 * s2, -6 * c), jaw=22 + 7 * math.sin(4 * math.pi * p),
                 # left arm claws out ahead, right one is flung about behind
                 armL=A(down=10 + 5 * s2, fwd=92 + 14 * c, elbow=22 + 16 * max(0, -c), wrist=-18, curl=24 + 14 * s2, shrug=8),
                 armR=A(down=20, fwd=-8 + 40 * math.cos(2 * math.pi * (p - .08)), elbow=52 + 26 * math.cos(2 * math.pi * (p - .25)),
                        wrist=14, curl=34, shrug=2),
                 legL=legL, legR=legR)

    kit.record(prefix, "Run", T, True, fn)
    kit.rig["run_speed_mps"] = speed


# ------------------------------------------------------------ hit reactions (feet stay planted)
def reaction_clips(kit, prefix):
    def planted():
        kit.plant("L")
        kit.plant("R")
        kit.trail()
        kit.lay_loose()

    def recoil(t, T, attack=.07, hold=.11):
        """1 at the hit, back to 0 at the end with a small overshoot."""
        return curve(t, [(0, 0), (attack, 1), (hold, .93), (T * .72, -.10), (T, 0)])

    def flinch(side):
        m = 1 if side == "L" else -1
        T = 11 / kit.fps

        def fn(t):
            w, late = recoil(t, T), recoil(max(0, t - .035), T - .035)
            kit.idle(0)
            kit.move_hips(x=-.045 * m * w, y=.060 * w, z=-.035 * w)
            kit.add("hips", -6 * w, -4 * m * w, 11 * m * w)
            kit.add("spine", -15 * w, -8 * m * w, 17 * m * w)
            kit.add("chest", -20 * w, -9 * m * w, 27 * m * w)
            kit.add("neck", 6 * late, 0, -6 * m * late)
            kit.add("head", 8 * late, -16 * m * late, -20 * m * late)
            kit.add("jaw", 18 * w)
            # the struck arm is thrown out and back, the other whips across the chest
            struck = A(down=-22, fwd=-48, elbow=58, wrist=-24, curl=-6, shrug=14)
            other = A(down=6, fwd=74, elbow=82, wrist=20, curl=38, shrug=2)
            if side == "L": other = kit.armed(other, A(down=0, fwd=46, elbow=50, wrist=10, shrug=2))
            kit.arm_to(side, struck, late)
            kit.arm_to("R" if side == "L" else "L", other, late)
            planted()

        kit.record(prefix, "Flinch" + side, T, False, fn)

    flinch("L")
    flinch("R")

    T = 12 / kit.fps

    def head(t):
        w, late = recoil(t, T, .065, .14), recoil(max(0, t - .045), T - .045, .09, .14)
        kit.idle(0)
        kit.move_hips(y=.070 * w, z=-.030 * w)
        kit.add("hips", -7 * w, 0, -3 * w)
        kit.add("spine", -14 * w)
        kit.add("chest", -20 * w, 4 * w, -7 * w)
        kit.add("neck", -28 * w)
        kit.add("head", -52 * w, -15 * w, 10 * w)
        kit.add("jaw", 30 * late)
        kit.arm_to("L", A(down=-4, fwd=52, elbow=44, wrist=-28, curl=-8, shrug=12), late)
        kit.arm_to("R", A(down=-16, fwd=16, elbow=76, wrist=-16, curl=-4, shrug=16), late)
        planted()

    kit.record(prefix, "FlinchHead", T, False, head)

    T = 14 / kit.fps

    def leghit(t):
        w = curve(t, [(0, 0), (.10, 1), (.19, .92), (.36, -.06), (T, 0)])
        late = curve(t, [(0, 0), (.15, 1), (.24, .85), (T, 0)])
        kit.idle(0)
        kit.move_hips(x=-.105 * w, z=-.19 * w)
        kit.add("hips", 9 * w, -21 * w, -12 * w)
        kit.add("spine", 11 * w, 10 * w, 0)
        kit.add("chest", 8 * w, 17 * w, 10 * w)
        kit.add("head", -20 * w, -12 * late, 0)
        kit.add("jaw", 20 * w)
        kit.arm_to("L", A(down=-30, fwd=30, elbow=34, wrist=-10, curl=2, shrug=10), late)
        kit.arm_to("R", A(down=22, fwd=54, elbow=22, wrist=30, curl=44, shrug=0), late)
        kit.plant("L")
        # the right knee folds inwards and forwards, heel off the floor
        kit.plant("R", .05 * w, .24 * w, .12 * w, 66 * w, 34 * w)
        kit.trail()
        kit.lay_loose()

    kit.record(prefix, "LegHit", T, False, leghit)


# ------------------------------------------------------------ knocked down and back up
def down_clips(kit, prefix):
    start = kit.idle_pose()
    # flat on the back, head away from the attacker: one knee up, arms thrown wide
    lying = kit.resting(kit.pose(
        hips=(0, .40, -.78, -91, 0, -4), spine=(2, 0, 3), chest=(-3, 0, 2), neck=(2, 0, 0), head=(10, 20, 8), jaw=20,
        armL=A(down=-16, fwd=4, elbow=34, wrist=12, curl=24), armR=kit.armed(
            A(down=6, fwd=-2, elbow=62, wrist=8, curl=40), A(down=-34, fwd=2, elbow=34)),
        legL=fk(-42, -12, 0, 78, 14), legR=fk(-5, 13, 0, 9, 34)))

    T, LAND = 17 / kit.fps, 11 / kit.fps
    hit = kit.pose(
        hips=(0, .09, -.07, -8, 0, 5), spine=(-20, 0, 6), chest=(-32, 0, 8), neck=(8, 0, 0), head=(18, 6, 0), jaw=34,
        armL=A(down=-6, fwd=74, elbow=30, wrist=-20, curl=-6, shrug=14), armR=kit.armed(
            A(down=2, fwd=60, elbow=46, wrist=-20, curl=0, shrug=12), A(down=-18, fwd=44, elbow=34, wrist=-10, shrug=12)),
        legL=kit.stand("L"), legR=kit.stand("R", dy=.04))
    flying = kit.pose(
        hips=(0, .28, -.1, -54, 6, 8), spine=(-6, 0, 3), chest=(4, 0, 4), neck=(12, 0, 0), head=(26, 4, 0), jaw=30,
        armL=A(down=-30, fwd=96, elbow=28, wrist=-16, curl=0, shrug=12), armR=kit.armed(
            A(down=-12, fwd=58, elbow=64, wrist=-10, curl=8, shrug=8), A(down=-34, fwd=40, elbow=36, wrist=-10, shrug=8)),
        legL=fk(-66, -10, 0, 40, 25), legR=fk(-26, 10, 0, 62, 40))
    impact = kit.pose(
        hips=(0, .39, -.78, -97, 0, -4), spine=(8, 0, 3), chest=(6, 0, 2), neck=(10, 0, 0), head=(22, 8, 0), jaw=36,
        armL=A(down=-34, fwd=30, elbow=22, wrist=0, curl=10), armR=kit.armed(
            A(down=-18, fwd=26, elbow=46, wrist=0, curl=20), A(down=-40, fwd=14, elbow=30)),
        legL=fk(-72, -13, 0, 52, 24), legR=fk(-38, 14, 0, 34, 40))
    bounce = kit.pose(
        hips=(0, .40, -.78, -84, 0, -4), spine=(7, 0, 3), chest=(5, 0, 2), neck=(4, 0, 0), head=(-6, 14, 4), jaw=26,
        armL=A(down=-20, fwd=16, elbow=40, wrist=6, curl=18), armR=kit.armed(
            A(down=2, fwd=12, elbow=70, wrist=4, curl=30), A(down=-36, fwd=8, elbow=32)),
        legL=fk(-52, -12, 0, 72, 16), legR=fk(-12, 13, 0, 18, 36))
    line = [(0, start, "lin"), (.07, hit, "out"), (.20, flying, "lin"), (LAND, impact, "in"),
            (.45, bounce, "out"), (T, lying, "smooth")]

    def knock(t):
        kit.put(kit.blend(line, t, lag={**kit.heavy, "head": .03, "forearm": .03, "hand": .045, "hair": .07}))
        air = curve(t, [(0, 0), (.08, 0), (.21, .21), (LAND - .03, .03), (LAND, 0), (.44, .045), (T - .03, 0)])
        kit.ground(air, lying=t >= LAND - .01)

    kit.record(prefix, "KnockBack", T, False, knock, land_s=round(LAND, 4))

    D = 36 / kit.fps
    kit.put(lying)
    on_floor = kit.hair_now()

    def down_idle(t):
        p = t / D
        br = .5 - .5 * math.cos(4 * math.pi * p)
        j = bump(p, .24, .034) + .6 * bump(p, .34, .028)      # head and chest jerk up off the floor
        k = bump(p, .58, .040) + .5 * bump(p, .69, .032)      # leg kick
        h = bump(p, .80, .055)                                # hand claws at the air
        kit.put(lying)
        kit.add("spine", 5 * j)
        kit.add("chest", 3 * br + 13 * j, 0, 9 * j)
        kit.add("neck", 10 * j)
        kit.add("head", 22 * j, 0, 14 * j + 16 * math.sin(2 * math.pi * p))
        kit.add("jaw", 12 * br + 20 * j)
        kit.add("upper_arm.L", -40 * h, 0, 0)
        kit.add("forearm.L", -55 * h)
        kit.add("fingers.L", -40 * h + 25 * j)
        kit.add("forearm.R", -45 * j)
        kit.add("hand.R", -30 * j)
        kit.add("thigh.R", -34 * k)
        kit.add("shin.R", -(7 if kit.nimble else 20) * k)     # her leg is thrown wider: any more bends the knee backwards
        kit.add("thigh.L", 0, -14 * k, 0)
        kit.trail(.85, on_floor)
        kit.ground(lying=True)

    kit.record(prefix, "DownIdle", D, True, down_idle)

    U = 27 / kit.fps
    # snaps upright into a sit, rolls over onto the left hand, gathers the feet and springs up
    situp = kit.pose(
        hips=(0, .36, -.74, -46, -6, -10), spine=(26, 0, -8), chest=(28, 0, -14), neck=(8, 0, 0), head=(-6, -8, -10), jaw=30,
        armL=A(down=8, fwd=-34, elbow=16, wrist=-40, curl=0), armR=kit.armed(
            A(down=-6, fwd=104, elbow=34, wrist=-20, curl=8, shrug=8), A(down=-22, fwd=42, elbow=30, shrug=8)),
        # nimble: thighs higher, so the weight sits on the floor and not on the heels
        legL=fk(-100, -16, 0, 124, 10) if kit.nimble else fk(-84, -16, 0, 112, 10),
        legR=fk(-62, 16, 0, 20, 20) if kit.nimble else fk(-44, 16, 0, 20, 20))
    roll = kit.pose(
        hips=(.07, .22, -.55, 12, 26, -30), spine=(24, 8, -6), chest=(20, 10, -8), neck=(0, 0, 0), head=(-34, -18, 16), jaw=26,
        armL=A(down=20, fwd=50, elbow=8, wrist=-50, curl=-8), armR=A(down=-20, fwd=30, elbow=70, wrist=0, curl=30, shrug=10),
        legL=fk(-92, -20, 0, 128, -10), legR=fk(-20, 30, 0, 96, 30))
    crouched = kit.pose(
        hips=(.02, .09, -.40, 30, -5, 10), spine=(22, 0, 5), chest=(20, -5, 8), neck=(0, 0, 0), head=(-48, 10, -8), jaw=24,
        armL=A(down=4, fwd=44, elbow=40, wrist=-30, curl=10, shrug=10), armR=kit.armed(
            A(down=14, fwd=-18, elbow=62, wrist=10, curl=36, shrug=6), A(down=-22, fwd=4, elbow=46, shrug=6)),
        legL=kit.stand("L", .035, -.04, 0, 0, 6), legR=kit.stand("R", -.035, .06, .06, 30, -4))
    rise = kit.pose(
        hips=(-.01, .0, -.02, -5, 2, -4), spine=(-4, 0, -3), chest=(-10, 0, -5), neck=(-4, 0, 0), head=(-20, -8, 6), jaw=34,
        armL=A(down=-14, fwd=18, elbow=58, wrist=-22, curl=-8, shrug=14), armR=A(down=-8, fwd=8, elbow=64, wrist=-18, curl=-4, shrug=14),
        legL=kit.stand("L"), legR=kit.stand("R"))
    up = [(0, lying, "lin"), (.20, situp, "out"), (.40, roll, "smooth"), (.56, crouched, "smooth"),
          (.74, rise, "out"), (U, start, "smooth")]
    if kit.nimble:
        # rocks forward from the sit, straight over both feet
        tuck = kit.pose(
            hips=(0, .20, -.55, 16, 0, 6), spine=(24, 0, 4), chest=(20, 0, 6), neck=(0, 0, 0), head=(-44, 6, -6), jaw=26,
            armL=A(down=4, fwd=50, elbow=20, wrist=-40, curl=-6), armR=A(down=-26, fwd=16, elbow=40, shrug=8),
            legL=fk(-112, -14, 0, 132, -26), legR=fk(-104, 16, 0, 128, -18))
        up[2:4] = [(.36, tuck, "smooth"), (.52, crouched, "smooth")]

    def get_up(t):
        kit.put(kit.blend(up, t, lag={**kit.heavy, "head": .04, "jaw": .04, "hand": .03, "hair": .07}))
        kit.ground(lying=t < .10)
        for n in ("upper_arm.L", "upper_arm.R", "forearm.L", "forearm.R", "hand.L", "hand.R"):
            kit.tilt_to_floor(n, 0)
        kit.lay_loose()

    kit.record(prefix, "GetUp", U, False, get_up)


# ------------------------------------------------------------ deaths
def death_clips(kit, prefix):
    start = kit.idle_pose()
    arms = ("upper_arm.L", "upper_arm.R", "forearm.L", "forearm.R", "hand.L", "hand.R")
    flop = {**kit.heavy, "forearm": .045, "hand": .07, "fingers": .08, "head": .035, "jaw": .06, "hair": .09}

    def fall(name, seconds, line, air, lie_from, lag=flop):
        def fn(t):
            kit.put(kit.blend(line, t, lag=lag))
            lying = t >= lie_from - .001
            kit.ground(air(t), lying=lying)
            if not lying:
                for n in arms:
                    kit.tilt_to_floor(n, 0)
                kit.lay_loose()
        kit.record(prefix, name, seconds, False, fn)

    # ---- shot in the chest: thrown back off the heels, lands limp and sprawled
    T = 21 / kit.fps
    punch = kit.pose(
        hips=(0, .08, -.06, -6, 0, -6), spine=(-16, 0, -8), chest=(-34, 0, -12), neck=(14, 0, 0), head=(28, -10, 0), jaw=30,
        armL=A(down=12, fwd=62, elbow=44, wrist=20, curl=30, shrug=16), armR=A(down=-4, fwd=70, elbow=30, wrist=20, curl=20, shrug=14),
        legL=kit.stand("L"), legR=kit.stand("R", dy=.06))
    tip = kit.pose(
        hips=(0, .24, -.3, -46, -5, -10), spine=(-12, 0, -4), chest=(-14, -4, -6), neck=(6, 0, 0), head=(30, -8, -8), jaw=24,
        armL=A(down=-26, fwd=56, elbow=20, wrist=6, curl=10, shrug=8), armR=A(down=-40, fwd=36, elbow=52, wrist=6, curl=14, shrug=8),
        legL=fk(-28, -8, 0, 62, 10), legR=fk(-4, 8, 0, 46, 30))
    slam = kit.pose(
        hips=(-.03, .38, -.78, -94, 4, 12), spine=(0, 0, 5), chest=(-4, 4, 6), neck=(12, 0, 0), head=(20, -10, -6), jaw=28,
        armL=A(down=-34, fwd=14, elbow=24, curl=10), armR=A(down=-50, fwd=22, elbow=40, curl=20),
        legL=fk(-34, -18, 0, 40, 30), legR=fk(-8, 10, 0, 14, 40))
    sprawl = kit.resting(kit.pose(
        hips=(-.04, .38, -.78, -90, 3, 14), spine=(0, 3, 6), chest=(-2, 4, 6), neck=(-4, 0, 0), head=(-6, 30, -34), jaw=26,
        armL=A(down=-78, fwd=0, elbow=26, wrist=0, curl=28), armR=A(down=-34, fwd=0, elbow=74, wrist=10, curl=24),
        legL=fk(-3, -28, 0, 6, 38), legR=fk(-8, 26, -20, 30, 30)))
    fall("DeathBack", T, [(0, start, "lin"), (.09, punch, "out"), (.23, tip, "lin"), (.40, slam, "in"), (.56, sprawl, "out"), (T, sprawl, "lin")],
         lambda t: curve(t, [(0, 0), (.20, 0), (.30, .06), (.40, 0), (.47, .022), (.55, 0)]), .40)

    # ---- knees go, drops onto them, then pitches onto its face
    T = 27 / kit.fps
    double = kit.pose(
        hips=(0, .05, -.10, 12, 0, 4), spine=(22, 0, 4), chest=(24, 0, 6), neck=(6, 0, 0), head=(14, 6, 0), jaw=24,
        armL=A(down=30, fwd=36, elbow=92, wrist=20, curl=50, shrug=12), armR=A(down=30, fwd=30, elbow=102, wrist=20, curl=50, shrug=14),
        legL=kit.stand("L"), legR=kit.stand("R", dy=.02))
    knees = kit.pose(
        hips=(0, .07, -.46, 3, -6, 6), spine=(6, -3, 3), chest=(2, -4, 4), neck=(10, 0, 0), head=(30, 14, 0), jaw=28,
        armL=A(down=30, fwd=6, elbow=20, wrist=10, curl=30), armR=A(down=26, fwd=12, elbow=30, wrist=10, curl=30),
        legL=fk(-12, -8, 0, 104, 36), legR=fk(4, 9, 0, 96, 40))
    sway = kit.pose(
        hips=(0, .04, -.48, -5, 7, -4), spine=(-5, 4, -3), chest=(-9, 6, -5), neck=(-4, 0, 0), head=(-20, -16, 8), jaw=34,
        armL=A(down=36, fwd=-10, elbow=12, wrist=0, curl=20), armR=A(down=32, fwd=-6, elbow=20, wrist=0, curl=20),
        legL=fk(-6, -8, 0, 98, 36), legR=fk(8, 9, 0, 92, 40))
    topple = kit.pose(
        hips=(0, -.19, -.6, 50, 4, -6), spine=(6, 0, -4), chest=(2, 0, -6), neck=(-12, 0, 0), head=(-30, 6, -12), jaw=20,
        armL=A(down=24, fwd=20, elbow=34, curl=20), armR=A(down=10, fwd=60, elbow=44, curl=20),
        legL=fk(8, -9, 0, 72, 36), legR=fk(18, 9, 0, 58, 40))
    face = kit.resting(kit.pose(
        hips=(0, -.40, -.8, 91, -3, -8), spine=(-2, 0, -5), chest=(-3, 0, -6), neck=(-8, 0, 0), head=(-14, 8, 58), jaw=14,
        armL=A(down=34, fwd=-6, elbow=12, wrist=-10, curl=26), armR=A(down=-72, fwd=6, elbow=74, wrist=0, curl=30),
        legL=fk(3, -12, 0, 6, 44), legR=fk(-2, 16, 0, 34, 30)))
    fall("DeathFront", T, [(0, start, "lin"), (.12, double, "out"), (.32, knees, "in"), (.50, sway, "smooth"),
                           (.62, topple, "in"), (.74, face, "in"), (T, face, "lin")],
         lambda t: curve(t, [(0, 0), (.74, 0), (.80, .030), (.87, 0)]), .74)

    # ---- head shot: the neck whips back, then everything switches off and it drops in a heap
    T = 18 / kit.fps
    snapped = kit.pose(
        hips=(0, .07, -.05, -6, 0, 0), spine=(-13, 0, 4), chest=(-19, 0, 5), neck=(-32, 0, 0), head=(-55, -16, 12), jaw=38,
        armL=A(down=-6, fwd=28, elbow=36, wrist=-16, curl=-8, shrug=12), armR=A(down=-10, fwd=14, elbow=52, wrist=-16, curl=-8, shrug=14),
        legL=kit.stand("L"), legR=kit.stand("R"))
    buckle = kit.pose(
        hips=(.02, .05, -.42, -10, 8, 8), spine=(2, 6, 6), chest=(6, 10, 8), neck=(-6, 0, 0), head=(-20, -20, 10), jaw=30,
        armL=A(down=6, fwd=30, elbow=44, wrist=0, curl=10), armR=A(down=24, fwd=4, elbow=30, wrist=0, curl=20),
        legL=fk(-62, -22, 0, 118, 20), legR=fk(-30, 16, 0, 108, 30))
    crumple = kit.pose(
        hips=(.05, .12, -.76, -14, 20, 16), spine=(30, 10, 10), chest=(34, 14, 12), neck=(12, 0, 0), head=(20, 10, 14), jaw=24,
        armL=A(down=20, fwd=36, elbow=40, curl=20), armR=A(down=26, fwd=24, elbow=34, curl=20),
        legL=fk(-86, -34, 0, 134, 10), legR=fk(-62, 8, 0, 136, 20))
    heap = kit.resting(kit.pose(
        hips=(.02, .12, -.8, -4, 82, 34), spine=(14, 6, -8), chest=(16, 6, -14), neck=(4, 12, 0), head=(10, 26, -18), jaw=26,
        armL=A(down=6, fwd=86, elbow=34, wrist=10, curl=30), armR=A(down=44, fwd=56, elbow=50, wrist=20, curl=36),
        legL=fk(-66, 4, 0, 104, 30), legR=fk(-30, 18, 0, 66, 34)))
    fall("DeathHead", T, [(0, start, "lin"), (.07, snapped, "out"), (.21, buckle, "in"), (.37, crumple, "in"), (.52, heap, "out"), (T, heap, "lin")],
         lambda t: 0.0, .37)


# ------------------------------------------------------------ alert: the scream when it notices you
def alert_clip(kit, prefix):
    T = 18 / kit.fps

    def fn(t):
        dip = curve(t, [(0, 0), (.06, 1), (.15, 0)])                         # a short coil sells the jump upwards
        w = curve(t, [(0, 0), (.05, 0), (.18, 1), (.36, .97), (T, 0)])
        late = curve(t, [(0, 0), (.08, 0), (.22, 1), (.38, 1), (T, 0)])
        shake = math.sin(2 * math.pi * 11 * t) * curve(t, [(0, 0), (.17, 0), (.22, 1), (.36, 1), (.45, 0), (T, 0)])
        kit.idle(0)
        kit.move_hips(y=-.075 * w, z=.012 * w - .055 * dip)
        kit.add("hips", -15 * w + 5 * dip)
        kit.add("spine", -20 * w + 6 * dip)
        kit.add("chest", -25 * w + 8 * dip, 0, 1.5 * shake)
        # the neck pushes the face out in front, the head stays tipped back so the open jaw clears the chest
        kit.add("neck", 34 * w)
        kit.add("head", -4 * w - 8 * dip, 2.5 * shake, 3 * shake)
        kit.add("jaw", 44 * late + 3 * shake)
        # one arm higher than the other, or it reads as a T-pose
        for s, m, high, bend in (("L", 1, -58, 44), ("R", -1, -80, 30)):
            kit.arm_to(s, A(down=high, fwd=-26, elbow=bend, wrist=-28, curl=-12, shrug=6), late)
            kit.add("upper_arm." + s, 0, 0, (30 * late + 2 * shake) * m)
        kit.plant("L")
        kit.plant("R")
        kit.trail()
        kit.lay_loose()

    kit.record(prefix, "Alert", T, False, fn)


# ------------------------------------------------------------ evade: a low sideways hop, the game moves the body
def evade_clips(kit, prefix):
    T, UP, DOWN = 15 / kit.fps, .05, .37                   # off the floor between UP and DOWN

    def hop(side):
        m = 1 if side == "L" else -1                      # towards the side she hops to
        other = "R" if side == "L" else "L"

        def fn(t):
            u = max(0.0, min(1.0, (t - UP) / (DOWN - UP)))
            air = .20 * 4 * u * (1 - u)
            crouch = curve(t, [(0, 0), (.06, .13), (.20, .10), (.33, .14), (.41, .25), (T, 0)])
            fly = curve(t, [(0, 0), (.13, 1), (.24, 1), (.38, 0), (T, 0)])
            land = curve(t, [(0, 0), (.28, 0), (.41, 1), (T, 0)])
            kit.idle(0)
            kit.move_hips(x=(.03 * fly + .05 * land) * m, z=air - crouch)
            # the legs lead, the trunk hangs back in the air and then whips over on landing
            kit.add("hips", 6 * fly + 12 * land, (-24 * fly + 9 * land) * m, 0)
            kit.add("spine", 6 * fly + 10 * land, (3 * fly + 7 * land) * m, 0)
            kit.add("chest", 4 * fly + 8 * land, (6 * fly + 8 * land) * m, 0)
            kit.add("head", -14 * fly - 26 * land, (9 * fly - 16 * land) * m, 0)
            kit.add("jaw", 10 * fly)
            kit.arm_to(side, A(down=-26, fwd=20, elbow=34, wrist=-10, curl=6, shrug=8), max(fly, .7 * land))
            kit.arm_to(other, A(down=-34, fwd=-8, elbow=40, wrist=-6, curl=6, shrug=10), max(fly, .5 * land))
            # leading foot reaches out for the landing, trailing one tucks up under her
            kit.plant(side, .30 * fly * m, -.02 * fly, air + .04 * fly, 10 * fly, 0)
            kit.plant(other, .20 * fly * m, .10 * fly, air + .16 * fly, 40 * fly, 0)
            kit.trail()
            kit.lay_loose()

        kit.record(prefix, "Evade" + side, T, False, fn)

    hop("L")
    hop("R")


def build(kit, prefix, existing, run=True, evade=False):
    """Add the clips and write the `clips` table. existing = {name: dict(frames, loop, ...)} already keyed.
    run=False for a body that has its own Run."""
    for name, d in existing.items():
        d = dict(d)
        frames = d.pop("frames")
        kit.info[name] = dict(seconds=round(frames / kit.fps, 4), **d)
    if run: run_clip(kit, prefix)
    reaction_clips(kit, prefix)
    down_clips(kit, prefix)
    death_clips(kit, prefix)
    alert_clip(kit, prefix)
    if evade: evade_clips(kit, prefix)
    kit.rig["clips"] = json.dumps(kit.info)
