"""Military guns for human_kit: a carbine, a battle rifle, a light machine gun and a service pistol.

Pass MILITARY to Human as arms. Same rules as the kit's own guns: the origin is the middle of the grip, the muzzle points to
-Y, and the long ones have something to hold at SUPPORT. They have shoulder stocks, so whoever carries them holds them a
little farther from his body.
"""
import numpy as np
from mathutils import Vector
from human_kit import BORE, Shape, flash_paint, flash_shape, hexc, noise

RAMPS = {"olive": hexc("11130b 1f2314 32381f 474e2c 5f683e 7d8657 a2a97c"), "lens": hexc("1a0606 3a0b08 6a140c a52312 d8401c f07a3c ffc890")}
MUZZLES = {"Carbine": (0, -.500, BORE), "Fal": (0, -.590, BORE), "Lmg": (0, -.500, BORE), "Pistol": (0, -.158, .060)}
PARTS = {"GunCarbine": ("car", "gun"), "GunFal": ("fal", "gun"), "GunLmg": ("lmg", "gun"), "GunPistol": ("pis", "gun"), "Flash": ("flame", "muzzle")}


def guard(g, part):
    g.rod(part, [(0, -.018, .024), (0, -.030, -.002), (0, -.054, -.002), (0, -.064, .024)], .0035, segs=4)


def magazine(g, part, rows, x, y):
    """rows: (z, how far it has moved along Y), top to bottom."""
    g.loft(part, [[Vector((a, o + b, z)) for a, b in ((x, y), (x, -y), (-x, -y), (-x, y))] for z, o in rows], [{}] * len(rows), density=100, caps=(False, True))


def build():
    g = Shape(256, 64, ramps=RAMPS)
    grip = [(0, -.014, .036), (0, -.002, .000), (0, .020, -.074)]
    # --- carbine: flat top, holographic sight, four-rail fore-end, collapsed stock
    g.slab("carupper", [(.058, .056, .098, .012), (.050, .050, .104, .016), (-.108, .050, .104, .016), (-.114, .056, .098, .014)])
    g.slab("carlower", [(.052, .030, .054, .012), (.030, .022, .054, .014), (-.050, .022, .054, .014), (-.056, .002, .054, .015), (-.108, .002, .054, .015)])
    g.slab("carguard", [(-.112, .046, .096, .018), (-.120, .038, .102, .024), (-.326, .038, .102, .024), (-.334, .046, .094, .018)])
    g.rod("cargrip", grip, .0180, flat=.80); guard(g, "carmetal")
    magazine(g, "carmag", ((.004, -.082), (-.050, -.087), (-.100, -.099), (-.142, -.116)), .0105, .028)
    g.disc("carmetal", [(-.330, .0085), (-.452, .0085), (-.454, .0125), (-.500, .0125)], segs=7, z=BORE, caps=(False, True))
    g.box("carmetal", (0, -.348, .106), (.004, 0, 0), (0, .008, 0), (0, 0, .022), {}, density=90)
    g.disc("carmetal", [(.170, .0125), (.052, .0125)], segs=6, z=.080)
    g.slab("carstock", [(.112, .058, .098, .012), (.124, .050, .101, .017), (.186, .028, .101, .017), (.214, -.008, .103, .018), (.232, -.008, .103, .018)])
    g.box("carsight", (0, -.012, .112), (.014, 0, 0), (0, .034, 0), (0, 0, .009), {}, density=120)
    g.box("carhood", (0, -.026, .137), (.018, 0, 0), (0, .016, 0), (0, 0, .017), {}, density=170)
    g.box("carlamp", (.031, -.300, .072), (.008, 0, 0), (0, .034, 0), (0, 0, .009), {}, density=100)
    # --- battle rifle: long, wooden furniture, straight magazine, long flash hider
    g.slab("falbody", [(.074, .038, .092, .013), (.060, .024, .104, .017), (-.112, .024, .104, .017), (-.120, .032, .098, .016)])
    g.rod("falgrip", grip, .0185, flat=.82); guard(g, "falmetal")
    magazine(g, "falmag", ((.028, -.080), (-.110, -.100)), .0125, .030)
    g.slab("falwood", [(-.118, .040, .096, .018), (-.128, .034, .100, .024), (-.300, .037, .098, .023), (-.324, .046, .094, .017)])
    g.disc("falmetal", [(-.320, .0090), (-.500, .0090), (-.502, .0120), (-.590, .0110)], segs=7, z=BORE, caps=(False, True))
    g.disc("falmetal", [(-.320, .0070), (-.400, .0070)], segs=5, z=.101, caps=(False, True))
    g.box("falmetal", (0, -.392, .108), (.004, 0, 0), (0, .009, 0), (0, 0, .024), {}, density=90)
    g.box("falmetal", (0, .052, .110), (.009, 0, 0), (0, .009, 0), (0, 0, .009), {}, density=90)
    g.rod("falmetal", [(-.016, -.060, .088), (-.040, -.062, .088)], .0055, segs=4)
    g.slab("falstock", [(.066, .040, .090, .013), (.110, .030, .088, .016), (.200, -.012, .090, .019), (.240, -.026, .092, .019)])
    # --- light machine gun: belt box, feed cover, folded bipod, carrying handle
    g.slab("lmgbody", [(.082, .040, .100, .016), (.070, .026, .106, .022), (-.120, .026, .106, .022), (-.130, .034, .100, .020)])
    g.slab("lmgcover", [(.040, .104, .118, .016), (-.020, .104, .128, .021), (-.118, .104, .126, .021), (-.124, .104, .118, .018)])
    g.rod("lmggrip", grip, .0185, flat=.80); guard(g, "lmgmetal")
    g.box("lmgbox", (.010, -.106, -.028), (.034, 0, 0), (0, .038, 0), (0, 0, .056), {}, density=100)
    g.slab("lmgguard", [(-.126, .046, .092, .019), (-.134, .036, .096, .025), (-.292, .036, .096, .025), (-.300, .044, .090, .019)])
    g.disc("lmgmetal", [(-.296, .0130), (-.440, .0115), (-.442, .0160), (-.500, .0145)], segs=7, z=BORE, caps=(False, True))
    g.disc("lmgmetal", [(-.296, .0090), (-.400, .0090)], segs=5, z=.050, caps=(False, True))
    for s in (1, -1): g.rod("lmgmetal", [(s * .010, -.418, .056), (s * .026, -.300, .034)], .0050, segs=4)
    g.rod("lmgmetal", [(0, -.150, .100), (-.020, -.158, .138), (-.020, -.226, .138)], .0065, segs=5)
    g.box("lmgmetal", (0, -.418, .108), (.0035, 0, 0), (0, .007, 0), (0, 0, .020), {}, density=90)
    g.slab("lmgstock", [(.074, .046, .092, .014), (.110, .040, .096, .018), (.190, .006, .096, .020), (.236, -.008, .098, .020)])
    # --- service pistol
    g.slab("pisslide", [(.034, .050, .076, .0105), (.028, .044, .080, .0125), (-.150, .044, .080, .0125), (-.156, .050, .076, .0110)])
    g.slab("pisframe", [(.026, .026, .046, .010), (-.060, .026, .046, .011), (-.134, .030, .046, .011)])
    g.rod("pisgrip", [(0, .004, .032), (0, .004, .000), (0, .024, -.070)], (.0185, .0185, .0195), flat=.74)
    g.rod("pismetal", [(0, -.018, .028), (0, -.024, .002), (0, -.046, .002), (0, -.054, .028)], .0032, segs=4)
    flash_shape(g)

    g.unwrap(); g.start("gun")
    is_, put, X, Y, Z, sh, nx = g.is_, g.put, g.X, g.Y, g.Z, g.sh, g.nx
    wear = .20 * (noise(g.pos, (42,) * 3, 21) - .5) + .10 * (noise(g.pos, (110,) * 3, 22) - .5)
    put(g.own >= 0, "gun", .44 + .22 * g.nz + wear)
    BODY = is_("carupper", "carlower", "falbody", "lmgbody", "lmgcover", "pisslide")
    sh[BODY & (np.abs(np.abs(g.nz) - .7) < .25)] += .12                                                    # edges rubbed bright
    port = (nx < -.5) & (Y < -.030) & (Y > -.092)
    put(is_("carupper") & port & (np.abs(Z - .078) < .008), "gun", .08); put(is_("falbody") & port & (np.abs(Z - .080) < .009), "gun", .08)
    sh[is_("carlower") & (np.abs(Z - .050) < .003)] -= .20; sh[is_("falbody") & (np.abs(Z - .058) < .003)] -= .22
    rail = is_("carupper") & (g.nz > .5) | is_("carguard"); sh[rail & (np.floor(Y / .010) % 2 < 1)] -= .18
    sh[is_("lmgguard") & (np.floor(Y / .016) % 2 < 1) & (np.abs(nx) > .4)] -= .20
    put(is_("cargrip", "falgrip", "lmggrip", "pisgrip"), "web", .40 + .16 * g.nz + .14 * (np.floor(Z / .008) % 2))
    put(is_("carstock", "lmgstock"), "web", .50 + .20 * g.nz + wear)
    for p, y in (("carstock", .222), ("lmgstock", .226), ("falstock", .230)): put(is_(p) & (Y > y), "rubber", .30)
    sh[is_("carmag") & (np.abs(np.abs(Y - .20 * Z + .085) - .012) < .004)] -= .18; sh[is_("falmag") & (np.floor((Z + .2) / .016) % 3 < 1)] -= .14
    sh[is_("carmag", "falmag") & (g.to_end < 2)] += .14
    put(is_("falwood", "falstock") & ~(is_("falstock") & (Y > .230)), "wood", .52 + .20 * g.nz + .22 * (noise(g.pos, (70, 14, 70), 31) - .5))
    sh[is_("falwood") & (np.abs(nx) > .6) & (np.abs(Z - .078) < .004) & (np.floor(Y / .020) % 2 < 1)] = .10                # vents
    put(is_("lmgbox"), "olive", .56 + .20 * g.nz + wear); sh[is_("lmgbox") & (np.abs(Z + .002) < .004)] -= .24
    put(is_("carhood", "carsight"), "web", .46 + .18 * g.nz + wear)
    lens = is_("carhood") & (np.abs(g.ny) > .7) & (np.abs(X) < .013) & (np.abs(Z - .139) < .012); put(lens, "lens", .28)
    put(lens & (np.abs(X) < .004) & (np.abs(Z - .139) < .004), "lens", .80)
    sh[is_("pisslide") & (Y > .002) & (np.abs(nx) > .5) & (np.floor(Y / .006) % 2 < 1)] -= .22
    put(is_("falmetal", "lmgmetal", "lmgbody") & (noise(g.pos, (50,) * 3, 23) > .90), "rust", .42)
    flash_paint(g)
    return g


MILITARY = dict(build=build, parts=PARTS, muzzles=MUZZLES, first="Carbine", long="GunFal", hand=("Pistol",), semi="Fal", fire=("FireAuto", "FireSemi", "PistolFire"),
                ends=((0, .036, -.095), (0, -.590, .095), (0, -.500, .066), (0, .240, -.026), (0, .240, .100)))
