"""Run python art/build_surfaces.py for missing geometric tiles. Uses the town painter's grain and palette."""
import numpy as np
from centro.build_pictures import noise, plain, rng, save

S = 128
y, x = np.indices((S, S))
grain = rng.random(x.shape)


def tint(a, intensity):
    return a * intensity[..., None]


def pavement():
    # The same bitumen meets every painted strip at its long edges.
    base = plain(S, S, (66, 65, 65), .54, .32, 6)
    base += ((grain > .94) * 28 - (grain < .11) * 18)[..., None]
    save("aero_runway", base)
    yellow, white = (218, 155, 43), (214, 210, 190)
    wear = noise(S, S, 14, 4) + .45 * grain
    for name, mask, colour in [
        ("aero_taxi", abs(x - 63.5) < 5, yellow),
        ("aero_threshold", abs(x - 63.5) < 29, white),
        ("aero_center", (abs(x - 63.5) < 10) & (abs(y - 63.5) < 40), white),
        ("aero_hold", (abs((y - 24) % 20 - 9.5) < 5) & (abs(y - 63.5) < 40)
         & ((y >= 64) | (x % 64 < 32)), yellow),
        ("road_double", abs(abs(x - 63.5) - 7) < 3, yellow),
        ("road_edge", abs(x - 63.5) < 4, white),
    ]:
        ink = np.clip(2 * wear + .46, 0, .94) * mask
        save(name, base + tint(np.array(colour) - base, ink))

    # Same asphalt along both edges, so landing rubber can sit beside a clean strip.
    rubber = np.clip(1 - abs(abs(x - 63.5) - 28) / 19, 0, 1)
    streaks = .62 + .32 * (grain[:1] - .5) + .35 * wear
    save("aero_rubber", tint(base, 1 - rubber * np.clip(streaks, .2, .83)))

    slab = plain(S, S, (149, 142, 129), .42, .18)
    joint = np.minimum(abs(x - 63.5), abs(y - 63.5))
    chip = noise(S, S, 26) * 3
    apron = tint(slab, np.select([joint < 1, joint < 2 + chip, joint < 3 + chip], [.24, .63, 1.16], 1))
    save("aero_apron", apron)
    # Offset from the expansion joint and preserve its shadow under the paint.
    stripe = (abs(x - 31.5) < 4) * np.clip(.63 + wear, 0, .94)
    save("aero_limit", apron * (1 - stripe[..., None] * np.array([0, .83, .85])))


def ribs():
    # Eight pressed channels. Rust collects along the folds and runs down the sheet.
    section = np.array([.55, .65, .69, .7, .91, 1.22, 1.1, 1, 1, 1, 1, 1, .9, .68, .48, .52])
    for colour, name in [((41, 93, 110), "blue"), ((151, 58, 38), "red"), ((188, 135, 48), "gold")]:
        paint = plain(S, S, colour, .34, .13)
        rust = noise(S, S, 10, 4) + .48 * noise(S, 1, 36) + grain * .12
        rust += .13 * (section[x % 16] < .7)
        paint[rust > .38] = (178, 107, 60)
        paint[rust > .46] = (95, 51, 29)
        save("porto_" + name, tint(paint, section[x % 16]))

    # Brushed aluminium panels for hangars and terminal cladding.
    a = plain(S, S, (117, 131, 135), .22, .1)
    a += noise(1, S, 70)[..., None] * 34
    seam = np.minimum(x % 64, y % 32)
    bolt = (np.minimum(x % 64, 64 - x % 64) - 4)**2 + (np.minimum(y % 32, 32 - y % 32) - 4)**2
    save("aero_panel", tint(a, np.select([seam == 0, seam == 1, bolt < 2, bolt < 4], [.29, 1.4, .51, 1.18], 1)))


def market():
    for name, dye in [("red", (169, 49, 34)), ("green", (24, 116, 102))]:
        cloth = plain(S, S, (226, 202, 152), .28, .13)
        cloth[x % 32 < 16] *= np.array(dye) / (226, 202, 152)
        weave = .92 + .14 * ((x + y) % 2) + .08 * np.sin(x * np.pi / 8)
        weave[x % 32 == 0] *= .59
        weave[(x % 32 == 2) & (y % 4 < 2)] *= 1.48
        save("feira_" + name, tint(cloth, weave))


def floors():
    # Light terrazzo with dark green stone inlay at the mall.
    a = plain(S, S, (194, 177, 149), .2, .11)
    edge = np.minimum(abs(x % 64 - 31.5), abs(y % 64 - 31.5))
    a[edge > 27] *= (.21, .45, .49)
    a[edge > 31] *= .43
    a[abs(edge - 25) < 1] *= (.78, .58, .31)
    save("shopping_inlay", tint(a, np.select([grain < .08, grain > .95], [.62, 1.32], 1)))

    # Staggered street pavers and rubber running track.
    u, v = (x + y // 16 * 16) % 32, y % 16
    block = rng.uniform(.81, 1.13, (8, 4))[y // 16, ((x - u) % S) // 32]
    bevel = np.select([(u == 0) | (v == 0), (u == 1) | (v == 1), (u == 31) | (v == 15)], [.38, 1.2, .74], 1)
    save("cidade_pavers", tint(plain(S, S, (134, 118, 101), .3, .24), block * bevel))
    save("estadio_track", tint(plain(S, S, (151, 63, 43), .23, .38), 1 - .46 * (grain < .16)))


def city():
    # A single tactile paving slab. Keep the ribs parallel to the route.
    base = plain(S, S, (216, 151, 40), .32, .22)
    base[grain < .04] *= .58
    edge = np.minimum.reduce([x, y, S - 1 - x, S - 1 - y])
    base = tint(base, np.select([edge < 2, edge == 2], [.34, 1.17], 1))
    dx, dy = x % 32 - 15.5, y % 32 - 15.5
    for name, offset in [("guide", y - np.clip(y, 12, S - 13)), ("warning", dy)]:
        distance = np.hypot(dx, offset)
        light = (dx + offset) / 18
        relief = np.select([distance < 7, distance < 10, distance < 12], [1.1, 1 - light, .64], 1)
        save("cidade_" + name, tint(base, relief))

    # Slatted walnut lining for lift lobbies and reception walls.
    veneer = plain(S, S, (129, 81, 51), .28, .12)
    streak = noise(S, 1, 48) + noise(S, S, 5) * .3
    relief = np.select([x % 8 < 2, x % 8 == 2, x % 8 == 7], [.22, 1.38, .63], 1)
    save("cidade_walnut", tint(veneer, relief * (1 + streak * .65)))

    # Alternating raised lozenges on service stairs and site walkways.
    a = plain(S, S, (91, 96, 98), .42, .24)
    u, v = x % 16 - 7.5, y % 16 - 7.5
    v *= 1 - 2 * ((x // 16 + y // 16) % 2)
    ridge = abs(u + v) + .27 * abs(u - v)
    save("cidade_plate", tint(a, np.select([ridge < 3, ridge < 5], [1.46, .91 - (u + v) * .13], 1)))


def airport():
    # Baggage belt slats and aluminium louvres follow the moving or folded geometry.
    belt = plain(S, S, (49, 52, 54), .32, .19)
    groove = np.select([y % 16 == 0, y % 16 == 1, y % 16 == 15], [.21, 1.54, .6], 1)
    save("aero_belt", tint(belt, groove * (.88 + .15 * (x % 4 != 0))))
    louvre = plain(S, S, (120, 131, 132), .26, .09)
    blade = np.array([.23, .34, .47, .73, .84, .96, 1, 1.32])
    save("aero_louvre", tint(louvre, blade[y % 8]))

    # Red and white paint for the sides of airfield structures.
    enamel = plain(S, S, (216, 211, 196), .24, .15)
    red = (x // 32 + y // 32) % 2 == 0
    enamel[red] *= (.84, .22, .16)
    chip = noise(S, S, 22) + .27 * grain
    enamel[chip > .52] = (93, 87, 78)
    save("aero_check", tint(enamel, 1 - .23 * noise(S, 1, 24)))


if __name__ == "__main__":
    pavement()
    ribs()
    market()
    floors()
    city()
    airport()
