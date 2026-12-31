"""Paint matching cylindrical Rio horizons. Run with Python, Pillow and NumPy."""
from pathlib import Path

import numpy as np
from PIL import Image

W, H = 2048, 512
# buildSky projects a quarter circumference vertically, with 0.22 radii below eye level.
EYE = H - round(.22 * W / (2 * np.pi))
Y, X = np.ogrid[:H, :W]
OUT = Path(__file__).resolve().parents[1] / 'public' / 'textures'


def mix(a, b, t):
    t = np.clip(t, 0, 1)[..., None]
    return a * (1 - t) + b * t


def paint(day):
    rng = np.random.default_rng(21)

    def noise(w, h):
        # Resize three repeats together so the bicubic neighbours wrap.
        grid = rng.standard_normal((h, w)).astype('f')
        field = Image.fromarray(np.tile(grid, 3)).resize((W * 3, H), Image.Resampling.BICUBIC)
        return np.asarray(field)[:, W:2*W]

    def distance(x):
        return (X - x + W//2) % W - W//2

    def palette(a, b):
        return np.array(a if day else b)

    high = palette([43, 108, 169], [9, 15, 36])
    low = palette([255, 217, 164], [123, 87, 97])
    sky = mix(high, low, (Y / EYE)**3.2)
    sky = np.repeat(sky, W, axis=1)
    # Sun and moon share the map light's bearing, above the mouth of the bay.
    r = np.hypot(distance(697), (Y - 225) * .84)
    sky += np.exp(-r[..., None] / 79) * palette([100, 100, 74], [49, 75, 96])
    stars = rng.random((H, W))
    if not day:
        sky += ((stars > .9986) * (stars - .9986) * 85000 * np.clip((390-Y)/130, 0, 1))[..., None]
    sky = mix(sky, palette([255, 255, 231], [226, 236, 235]), 16 - r)

    # Wind-stretched cloud banks with stepped, sunlit edges.
    cloud = sum(noise(14 * 2**i, 7 * 2**i) * .54**i for i in range(6))
    cloud -= 1.15 + np.exp(-r/62) + np.maximum(0, (Y-352)/45)
    rim = np.roll(cloud, 9, axis=0)
    light = np.round(np.clip(.85 - rim*.62 - cloud*.18, 0, 1)*4)/4
    vapour = mix(palette([143, 164, 182], [26, 32, 54]), palette([255, 244, 215], [72, 83, 108]), light)
    sky = mix(sky, vapour, cloud * 4)
    sea = palette([62, 133, 150], [14, 28, 46])
    ripple = noise(146, 400)
    water = mix(sea, low, .4 - (Y-EYE)/110 + ripple*.08)
    water += (np.exp(-abs(distance(697))/30) * np.maximum(0, ripple))[..., None]*90
    sky = np.where((Y >= EYE)[..., None], water, sky)

    # North wraps through x=0. Leave open water to the southeast and south.
    layers = [
        [(20, 175, 124), (276, 136, 107), (468, 116, 75), (640, 87, 29),
         (1095, 76, 24), (1260, 152, 97), (1460, 177, 133), (1760, 156, 98)],
        [(1980, 123, 110), (116, 114, 84), (351, 100, 62), (498, 74, 41),
         (833, 37, 123), (897, 52, 52), (1190, 63, 46), (1354, 54, 100),
         (1420, 44, 83), (1650, 127, 138), (1798, 88, 73)],
        [(78, 124, 66), (242, 86, 42), (403, 53, 29), (773, 45, 36),
         (923, 42, 18), (1282, 100, 36), (1537, 117, 53), (1860, 118, 78)],
    ]
    colours = palette([[145, 158, 166], [68, 105, 113], [36, 72, 68]],
                      [[60, 58, 78], [32, 41, 62], [15, 24, 39]])
    for layer, peaks in enumerate(layers):
        height = sum(h * np.exp(-abs(distance(x)/w)**2.4) for x, w, h in peaks)
        rough = sum(noise(24 * 2**i, 1)[0] * .53**i for i in range(6))
        height += rough * np.minimum(height*.17, 9)
        if layer == 0:
            height *= .82
        edge = EYE - height
        rock = noise(100, 8) + .5*noise(380, 26) + .23*noise(940, 80)
        slope = np.gradient(height[0])
        facing = np.sign(distance(697)) * slope
        shade = np.round(np.clip(rock*.28 + facing*.33, -1, 1)*3)/3
        ridge = colours[layer] + shade[..., None] * (21 if day else 5)
        if layer == 1:
            cliff = (height > 75) & (Y < edge + height*.72 + rock*12)
            ridge[cliff] += palette([39, 26, 18], [6, 5, 7])
        land = (Y >= edge) & (height > 2) & (Y <= EYE + layer*3)
        sky[land] = ridge[land]
        if layer:
            # Clusters of houses follow the folds in the lower slopes.
            streets = noise(36, 17) + .4*noise(155, 55)
            lots = (streets > .3) & land & (Y > edge + height*.32 + 4)
            if layer == 1:
                lots &= ~cliff
            windows = rng.random((H, W))
            sky[lots & (windows > .83)] += palette([70, 56, 43], [42, 29, 18])
            sky[lots & (windows > .971)] = palette([196, 169, 137], [242, 164, 81])

    # Apartment towers on the waterfront, with narrow shaded returns.
    for centre, width in [(304, 185), (551, 53), (1216, 73), (1520, 146), (1870, 97)]:
        shore = abs(distance(centre)) / width
        strip = (shore < 1.08) & (Y >= EYE - 5) & (Y < EYE + 15 - 10*shore**8)
        sky[strip] = colours[2]
        for _ in range(width):
            x = rng.integers(centre-width, centre+width)
            w = rng.integers(3, 10)
            base = EYE + rng.integers(2, 6)
            top = base - int(rng.uniform(9, 48) * (1 - .65*abs(x-centre)/width))
            wall = palette([161, 157, 144], [21, 29, 45]) * rng.uniform(.72, 1.2)
            sky[top:base, x:x+w] = wall
            sky[top:base, x:x+2] = wall*.67
            panes = sky[top+2:base:3, x+2:x+w:2]
            panes *= .68
            panes[rng.random(panes.shape[:2]) > .78] = palette([201, 188, 164], [203, 154, 96])

    sky = mix(sky, palette([82, 116, 128], [12, 15, 19]), (Y-EYE-3)/39)
    return Image.fromarray(np.clip(sky, 0, 255).astype('uint8'))


if __name__ == '__main__':
    for mode in ('day', 'night'):
        paint(mode == 'day').save(OUT / f'rio_{mode}.png')
