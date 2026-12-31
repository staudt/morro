"""The marksman rifle for human_kit, after the player's (art/rifle/build_rifle.py): a Karabiner 98k with walnut furniture.

Pass BOLT_RIFLE to Human as arms. Same rules as the kit's own guns: the origin is where the right hand sits, the muzzle points
to -Y and the left hand holds SUPPORT. The bolt is an object of its own on the bone "pump", and the clip FireBolt works it.
It has a shoulder stock, so whoever carries it holds it a little farther from his body.
"""
import math
import numpy as np
from mathutils import Vector
from human_kit import BORE, Shape, flash_paint, flash_shape, noise

MUZZLE = (0, -.660, BORE)
KNOB = (-.046, -.052, BORE - .036)                       # the bolt's handle, closed. FireBolt's hand goes there
PARTS = {"GunRifle": ("rif", "gun"), "GunRifleBolt": ("bolt", "pump"), "Flash": ("flame", "muzzle")}


def stock(y, a, b, hw, lean=0):
    """A section of the wood, a: bottom, b: top. lean: how far the top is ahead of the bottom."""
    m, h = (a + b) / 2, (b - a) / 2
    return [Vector((hw * x, y - lean * z, m + h * z)) for x, z in ((.45, -1), (1, -.45), (1, .35), (.55, 1), (-.55, 1), (-1, .35), (-1, -.45), (-.45, -1))]


def build():
    g = Shape(256, 128)
    # --- wood: the fore-end, then the wrist, dropping steeply enough for a fist, and the butt
    wood = [stock(*r) for r in ((-.440, .046, .076, .0150), (-.300, .036, .076, .0190), (-.150, .024, .072, .0215), (-.060, .018, .068, .0210), (-.030, .006, .068, .0190, .012),
                                (.012, -.032, .046, .0170, .022), (.055, -.058, .030, .0175, .016), (.105, -.074, .032, .0195), (.218, -.092, .028, .0215))]
    g.loft("rifwood", wood, [{}] * len(wood), density=120, caps=(True, False))
    g.loft("rifplate", [stock(.216, -.094, .030, .0225), stock(.226, -.094, .030, .0225)], [{}] * 2, density=110, caps=(True, True))
    g.loft("rifband", [stock(-.336, .034, .096, .0205), stock(-.352, .035, .096, .0200)], [{}] * 2, density=110, caps=(True, True))
    g.loft("rifband", [stock(-.420, .043, .094, .0170), stock(-.442, .044, .094, .0165)], [{}] * 2, density=110, caps=(True, True))
    # --- steel: receiver, stepped barrel, sights, trigger guard
    g.slab("rifbody", [(-.020, .056, .086, .0135), (-.034, .054, .097, .0170), (-.080, .054, .097, .0170), (-.086, .054, .080, .0170),
                       (-.160, .054, .080, .0170), (-.166, .054, .099, .0175), (-.222, .054, .099, .0175), (-.230, .058, .096, .0150)])
    g.disc("rifmetal", [(-.226, .0150), (-.300, .0128), (-.520, .0112), (-.522, .0095), (-.646, .0088), (-.647, .0108), (-.660, .0104)], segs=7, z=BORE, caps=(False, True))
    g.box("rifmetal", (0, -.282, .101), (.0095, 0, 0), (0, .036, 0), (0, .002, .007), {}, density=100)
    g.box("rifmetal", (0, -.256, .113), (.0085, 0, 0), (0, .004, 0), (0, 0, .006), {}, density=110)
    g.box("rifmetal", (0, -.628, .101), (.0035, 0, 0), (0, .009, 0), (0, 0, .015), {}, density=110)
    g.rod("rifmetal", [(0, -.436, .057), (0, -.506, .057)], .0045, segs=4)
    g.rod("rifmetal", [(0, -.030, .014), (0, -.040, -.008), (0, -.072, -.008), (0, -.088, .022)], .0038, segs=4)
    g.box("rifmetal", (0, -.128, .019), (.0130, 0, 0), (0, .044, 0), (0, 0, .004), {}, density=90)
    # --- bolt: bright steel, its handle turned down on his right
    g.disc("boltbody", [(.014, .0085), (.010, .0115), (-.018, .0115), (-.022, .0098), (-.150, .0092)], segs=7, z=BORE + .004, caps=(True, True))
    x, y, z = KNOB
    g.rod("bolthandle", [(-.006, y, BORE + .002), (-.028, y, BORE - .006), (x + .004, y, z + .010)], .0052, segs=5)
    g.tube("boltknob", [(x + .003, y, z + .010), (x, y, z), (x - .003, y, z - .009)], [(.0070, .0070), (.0110, .0110), (.0060, .0060)], [{}] * 3, segs=6, ref=(0, 1, 0), density=110, caps=(True, True))
    flash_shape(g)

    g.unwrap(); g.start("gun")
    is_, put, X, Y, Z, sh, nx = g.is_, g.put, g.X, g.Y, g.Z, g.sh, g.nx
    wear = .22 * (noise(g.pos, (42,) * 3, 21) - .5) + .12 * (noise(g.pos, (110,) * 3, 22) - .5)
    put(g.own >= 0, "gun", .40 + .22 * g.nz + wear)
    BO = is_("rifbody"); sh[BO & (np.abs(np.abs(g.nz) - .7) < .25)] += .14
    put(BO & (g.nz > .5) & (Y < -.088) & (Y > -.158), "gun", .06)                                        # the open action
    W = is_("rifwood"); put(W, "wood", .47 + .22 * g.nz + .26 * (noise(g.pos, (70, 12, 70), 31) - .5) + .10 * (noise(g.pos, (120,) * 3, 32) - .5))
    side = W & (np.abs(nx) > .55)
    sh[side & (Y < -.170) & (Y > -.320) & (np.abs(Z - .062) < .003)] -= .24                               # finger groove
    sh[W & (Y > -.030) & (Y < .050)] -= .10                                                              # dark where the hand goes
    put(side & (np.hypot(Y - .150, Z + .030) < .0105), "steel", .44)
    put(is_("rifplate", "rifband"), "gun", .50 + .22 * g.nz + wear)
    put(is_("rifplate", "rifband", "rifmetal") & (noise(g.pos, (50,) * 3, 23) > .86), "rust", .44)
    put(is_("boltbody", "bolthandle", "boltknob"), "steel", .52 + .26 * g.nz + wear)
    flash_paint(g)
    return g


# Along with the muzzle and the butt, the knob would dip into the floor.
BOLT_RIFLE = dict(build=build, parts=PARTS, muzzles={"Rifle": MUZZLE}, first="Rifle", long="GunRifle", hand=(), fire=("FireBolt",), knob=KNOB,
                  ends=(KNOB, (0, -.660, .095), (0, -.440, .040), (0, .226, -.094), (0, .226, .030)))
