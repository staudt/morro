"""Paints first versions of the pictures downtown wears: facades, pavement, signs and the fronts of what can be searched.
Run: python build_pictures.py          (needs numpy and Pillow; add "paint" to repaint pictures that already exist)

They go to public/textures. One that is already there is left alone, since the owner may have replaced it.
Facades are 256 pixels for 6 x 6 m: two bays wide and two storeys high, so buildings that wear them measure multiples of 3 m.
"""
import os, sys
import numpy as np
from PIL import Image, ImageDraw, ImageFont

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "public", "textures")
REPAINT = "paint" in sys.argv
rng = np.random.default_rng(23)
BAYER = np.array([[0, 8, 2, 10], [12, 4, 14, 6], [3, 11, 1, 9], [15, 7, 13, 5]]) / 16 - .47


def noise(w, h, n, octaves=3, keep=.55):
    """Value noise that repeats at the edges, -0.5..0.5."""
    out, total, k = np.zeros((h, w)), 0, 1
    X, Y = np.meshgrid(np.arange(w) / w, np.arange(h) / h)
    for _ in range(octaves):
        g = rng.random((n, n)); x, y = X * n, Y * n
        i, j = np.floor(x).astype(int), np.floor(y).astype(int); fx, fy = x - i, y - j
        fx, fy = fx * fx * (3 - 2 * fx), fy * fy * (3 - 2 * fy)
        at = lambda a, b: g[b % n, a % n]
        out += k * ((at(i, j) * (1 - fx) + at(i + 1, j) * fx) * (1 - fy) + (at(i, j + 1) * (1 - fx) + at(i + 1, j + 1) * fx) * fy)
        total += k; k *= keep; n *= 2
    return out / total - .5


def plain(w, h, colour, uneven=.35, grain=.12, n=5):
    """A flat colour with blotches and grain, as an array."""
    v = 1 + uneven * noise(w, h, n, 4) + grain * (rng.random((h, w)) - .5)
    return np.array(colour, float)[None, None] * v[..., None]


def save(name, img, levels=26):
    path = os.path.join(OUT, name + ".png")
    if os.path.exists(path) and not REPAINT: return print("KEPT", name)
    a = np.asarray(img, float)[..., :3]; h, w, _ = a.shape
    d = BAYER[np.arange(h)[:, None] % 4, np.arange(w)[None] % 4][..., None]
    step = 255 / levels
    Image.fromarray(np.clip(np.round(a / step + d) * step, 0, 255).astype(np.uint8)).save(path, optimize=True)
    print("PAINTED", name)


def canvas(a):
    im = Image.fromarray(np.clip(a, 0, 255).astype(np.uint8)); return im, ImageDraw.Draw(im)


def weather(im, amount=.3, streaks=.25):
    """Dirt over a finished drawing: blotches, and runs below edges."""
    a = np.asarray(im, float); h, w, _ = a.shape
    v = 1 - amount * np.clip(noise(w, h, 4, 4) + .1, 0, 1) * 2
    run = np.repeat(np.clip(noise(w, 1, 24, 2)[:1] - .08, 0, 1), h, 0) * (.5 + noise(w, h, 3, 2))
    return a * (v - streaks * 4 * np.clip(run, 0, .25))[..., None] * (1 + .1 * (rng.random((h, w)) - .5))[..., None]


def bevel(d, box, light, dark):
    x0, y0, x1, y1 = box
    d.line([(x0, y1), (x0, y0), (x1, y0)], fill=light); d.line([(x1, y0), (x1, y1), (x0, y1)], fill=dark)


def pane(d, box, state):
    """One sheet of glass: whole, broken, missing, or with a blind behind it."""
    x0, y0, x1, y1 = box; w, h = x1 - x0, y1 - y0
    glass, hole = (30, 40, 52), (7, 8, 11)
    if state == "gone": return d.rectangle(box, fill=hole)
    d.rectangle(box, fill=glass)
    if state == "blind":
        for y in range(y0, y1, 4): d.line([(x0, y), (x1, y + (1 if y % 8 else 0))], fill=(92, 90, 80)); d.line([(x0, y + 1), (x1, y + 1)], fill=(58, 57, 52))
        d.polygon([(x0 + w * .55, y1), (x1, y0 + h * .5), (x1, y1)], fill=glass)
    s = int(rng.integers(0, max(1, w // 2)))
    d.polygon([(x0 + s, y1), (x0 + s + w // 4, y0), (x0 + s + w // 4 + 5, y0), (x0 + s + 5, y1)], fill=(50, 65, 80))
    if state == "broken":
        cx, cy = x0 + w * rng.uniform(.3, .7), y0 + h * rng.uniform(.3, .7)
        pts = []
        for i in range(14):
            t, r = i / 14 * 2 * np.pi, (.62 if i % 2 else .3) * rng.uniform(.75, 1.25)
            pts.append((np.clip(cx + np.cos(t) * r * w, x0, x1), np.clip(cy + np.sin(t) * r * h, y0, y1)))
        d.polygon(pts, fill=hole, outline=(98, 118, 132))


STATES = ("whole", "broken", "gone", "blind")


def office():
    im, d = canvas(plain(256, 256, (112, 108, 98)))
    odds = (.34, .3, .2, .16)
    for by in range(2):
        for bx in range(2):
            x, y = bx * 128, by * 128
            # The slab's edge, a recessed band of windows, and a parapet of tiles below it.
            d.rectangle((x, y, x + 127, y + 9), fill=(128, 123, 110)); d.line([(x, y + 10), (x + 127, y + 10)], fill=(48, 46, 42))
            d.rectangle((x + 8, y + 18, x + 119, y + 84), fill=(32, 31, 30))
            for i in range(3):
                x0 = x + 11 + i * 36
                pane(d, (x0, y + 22, x0 + 32, y + 81), rng.choice(STATES, p=odds))
                d.line([(x0, y + 40), (x0 + 32, y + 40)], fill=(58, 57, 54)); bevel(d, (x0 - 1, y + 21, x0 + 33, y + 82), (74, 73, 69), (40, 39, 37))
            d.rectangle((x + 5, y + 85, x + 122, y + 89), fill=(140, 134, 120)); d.line([(x + 5, y + 90), (x + 122, y + 90)], fill=(40, 38, 35))
            d.rectangle((x, y, x + 5, y + 127), fill=(120, 115, 104)); d.line([(x + 6, y + 11), (x + 6, y + 127)], fill=(62, 60, 55))
            if rng.random() < .5:
                d.rectangle((x + 46, y + 94, x + 84, y + 118), fill=(122, 120, 112)); bevel(d, (x + 46, y + 94, x + 84, y + 118), (150, 148, 138), (50, 48, 45))
                for k in range(97, 117, 3): d.line([(x + 49, y + k), (x + 72, y + k)], fill=(66, 65, 62))
    # Plaster that came off shows the bricks.
    a = weather(im); bare = noise(256, 256, 5, 4) > .2; bricks = plain(256, 256, (104, 56, 40)); ys, xs = np.mgrid[:256, :256]
    joint = (ys % 8 == 0) | ((xs + (ys // 8 % 2) * 8) % 16 == 0); bricks[joint] = (70, 62, 54)
    wall = np.asarray(im, float).sum(2) > 290; a[bare & wall] = bricks[bare & wall]
    save("centro_office", a)


def curtain():
    im, d = canvas(plain(256, 256, (40, 44, 48), .2))
    for j in range(4):
        for i in range(4):
            x, y = i * 64, j * 64; low = j % 2 == 1
            pane(d, (x + 3, y + 3, x + 60, y + 60), rng.choice(STATES, p=(.52, .22, .2, .06)))
            if low: d.rectangle((x + 3, y + 40, x + 60, y + 60), fill=(44, 56, 64)); d.line([(x + 3, y + 40), (x + 60, y + 40)], fill=(80, 88, 92))
            bevel(d, (x + 1, y + 1, x + 62, y + 62), (92, 98, 102), (24, 26, 29))
    save("centro_glass", weather(im, .22, .3))


def sobrado():
    im, d = canvas(plain(256, 256, (150, 112, 92)))
    stone, dark = (158, 148, 126), (70, 60, 50)
    for by in range(2):
        for bx in range(2):
            x, y = bx * 128, by * 128
            d.rectangle((x, y, x + 127, y + 7), fill=stone); d.rectangle((x, y + 8, x + 127, y + 10), fill=dark)
            for k in range(4, 128, 12): d.rectangle((x + k, y + 11, x + k + 5, y + 14), fill=stone)
            cx = x + 64
            d.pieslice((cx - 33, y + 20, cx + 33, y + 72), 180, 360, fill=stone); d.rectangle((cx - 33, y + 46, cx + 33, y + 122), fill=stone)
            d.pieslice((cx - 26, y + 26, cx + 26, y + 68), 180, 360, fill=(12, 12, 14)); d.rectangle((cx - 26, y + 47, cx + 26, y + 122), fill=(12, 12, 14))
            shut = rng.random(2) < .6
            for s, on in zip((0, 1), shut):
                x0 = cx - 26 + s * 27
                if on:
                    d.rectangle((x0, y + 48, x0 + 25, y + 121), fill=(52, 74, 62)); bevel(d, (x0, y + 48, x0 + 25, y + 121), (84, 108, 92), (24, 34, 30))
                    for k in range(53, 118, 4): d.line([(x0 + 4, y + k), (x0 + 21, y + k)], fill=(32, 48, 40))
                else: pane(d, (x0 + 2, y + 50, x0 + 23, y + 104), "broken")
            d.line([(cx, y + 28), (cx, y + 122)], fill=(60, 56, 48)); d.line([(cx - 25, y + 47), (cx + 25, y + 47)], fill=(60, 56, 48))
            # Iron balcony.
            for k in range(-38, 39, 6): d.line([(cx + k, y + 98), (cx + k, y + 121)], fill=(22, 22, 24))
            d.rectangle((cx - 39, y + 96, cx + 39, y + 98), fill=(34, 34, 36)); d.rectangle((cx - 42, y + 122, cx + 42, y + 127), fill=(140, 130, 110))
    a = weather(im, .4, .35); flat = np.abs(np.asarray(im, float) - np.array((150, 112, 92))).sum(2) < 90
    bare = (noise(256, 256, 4, 5) > .13) & flat; a[bare] = plain(256, 256, (112, 98, 82), .5)[bare]
    save("centro_sobrado", a)


def wave():
    """The black and white waves of Rio's pavements, in small stones."""
    S = 128; ys, xs = np.mgrid[:S, :S]
    cy, cx = ys // 4 * 4 + 2, (xs + (ys // 4 % 2) * 2) // 4 * 4
    dark = ((cy + 13 * np.sin(cx % S / S * 2 * np.pi)) % 64) < 30
    v = 1 + .3 * (rng.random((S // 4 + 1, S // 4 + 1))[cy // 4, cx % S // 4] - .5) + .3 * noise(S, S, 4)
    a = np.where(dark[..., None], (44, 44, 46), (150, 146, 134)) * v[..., None]
    a[(ys % 4 == 0) | ((xs + (ys // 4 % 2) * 2) % 4 == 0)] *= .72
    gone = noise(S, S, 6, 4) > .27; a[gone] = plain(S, S, (62, 52, 40), .4)[gone]
    save("centro_wave", a)


def rubble():
    """Broken slabs and bricks, seen from above and from the side alike."""
    S = 128; im, d = canvas(plain(S, S, (50, 46, 41), .5))
    kinds = [(112, 108, 100), (98, 94, 88), (124, 118, 106), (112, 58, 42), (92, 48, 36), (80, 77, 72)]
    for i in range(330):
        r = rng.uniform(3, 13) * (1 - i / 480); x, y, t = rng.uniform(0, S), rng.uniform(0, S), rng.uniform(0, 7)
        c = np.array(kinds[int(rng.integers(len(kinds)))]) * rng.uniform(.65, 1.1); n = int(rng.integers(4, 6))
        shape = [(np.cos(t + k / n * 6.28) * r * rng.uniform(.7, 1.1), np.sin(t + k / n * 6.28) * r * rng.uniform(.45, .9)) for k in range(n)]
        for ox in (-S, 0, S):
            for oy in (-S, 0, S):
                at = lambda m, dx=0, dy=0: [(x + ox + px * m + dx, y + oy + py * m + dy) for px, py in shape]
                d.polygon(at(1, 1, 2), fill=(20, 18, 17)); d.polygon(at(1), fill=tuple((c * .7).astype(int))); d.polygon(at(.82, -.6, -1), fill=tuple(c.astype(int)))
    save("centro_rubble", weather(im, .3, 0))


def rust():
    S = 128; a = plain(S, S, (88, 46, 26), .7, .25); m = noise(S, S, 5, 4)
    a[m > .08] = plain(S, S, (56, 40, 34), .5)[m > .08]; paint = noise(S, S, 4, 5) > .2; a[paint] = plain(S, S, (96, 98, 96), .3)[paint]
    save("centro_rust", a)


def tags():
    """Pixacao: the tall black letters on every wall in town."""
    S = 256; im, d = canvas(plain(S, S, (108, 106, 100), .35))
    for row, (y, h) in enumerate(((36, 62), (118, 70), (206, 38))):
        x = 14 + 8 * row
        while x < S - 34:
            w = int(rng.integers(12, 24)); ink = (16, 16, 18) if row != 2 else (110, 24, 22)
            p = lambda u, v: (x + u * w, y + v * h)
            strokes = [[(0, 1), (0, 0), (1, .5), (1, 0)], [(1, 0), (0, 0), (0, 1), (1, 1)], [(0, 0), (.5, 1), (1, 0)], [(0, 1), (0, 0), (1, 0), (1, 1)], [(0, .5), (1, .5), (1, 0), (0, 1)], [(0, 1), (.5, 0), (1, 1), (.2, .6)]]
            d.line([p(*q) for q in strokes[int(rng.integers(6))]], fill=ink, width=4)
            if rng.random() < .4: d.line([p(.5, 1), p(.5, 1.25)], fill=ink, width=2)
            x += w + 11
    save("centro_tags", weather(im, .25, .3))


def shop():
    """A looted shop: sign board, a rolled up shutter and what is left of the window. 3 x 3 m."""
    S = 128; im, d = canvas(plain(S, S, (92, 88, 82)))
    d.rectangle((3, 4, 124, 30), fill=(112, 38, 32)); bevel(d, (3, 4, 124, 30), (150, 66, 54), (44, 16, 14))
    for x in range(14, 112, 13):
        if rng.random() < .75: d.rectangle((x, 11, x + 8, 23), fill=(170, 160, 132)); d.rectangle((x + 3, 14, x + 5, 20), fill=(112, 38, 32))
    d.rectangle((6, 33, 121, 42), fill=(96, 98, 96))
    for y in (35, 38, 41): d.line([(6, y), (121, y)], fill=(52, 54, 54))
    d.rectangle((6, 43, 121, 124), fill=(9, 9, 11))
    pane(d, (8, 45, 78, 104), "broken"); d.rectangle((6, 105, 80, 124), fill=(74, 72, 68)); bevel(d, (6, 105, 80, 124), (104, 100, 92), (34, 33, 31))
    d.rectangle((80, 43, 84, 124), fill=(78, 76, 72)); pane(d, (87, 46, 118, 122), "gone"); d.line([(87, 122), (118, 96)], fill=(96, 66, 40), width=4); d.line([(87, 84), (118, 70)], fill=(84, 58, 36), width=5)
    save("centro_shop", weather(im, .3, .3))


def sign(name, text, back, ink, size, extra=None):
    S = 128; im, d = canvas(plain(S, S, (38, 38, 40), .2)); d.rectangle((4, 4, 123, 123), fill=back); bevel(d, (4, 4, 123, 123), tuple(min(255, c + 45) for c in back), tuple(c // 3 for c in back))
    try: font = ImageFont.truetype("arialbd.ttf", size)
    except OSError: font = ImageFont.load_default(size)
    d.fontmode = "1"; d.text((64, 64 if not extra else 98), text, fill=ink, font=font, anchor="mm")
    if extra: extra(d)
    save(name, weather(im, .22, .3))


def signs():
    # A light box over the stairs. Bright enough that the game makes it glow.
    sign("centro_metro", "M", (18, 52, 150), (240, 244, 250), 104)
    def notes(d): d.ellipse((38, 16, 90, 68), fill=(196, 160, 60)); d.ellipse((46, 24, 82, 60), fill=(24, 62, 44)); d.rectangle((61, 26, 66, 58), fill=(196, 160, 60))
    sign("centro_banco", "BANCO", (24, 62, 44), (222, 214, 188), 33, notes)
    def drop(d): d.polygon([(64, 12), (84, 50), (80, 64), (64, 72), (48, 64), (44, 50)], fill=(230, 224, 206))
    sign("centro_posto", "POSTO", (150, 40, 28), (236, 228, 204), 33, drop)
    def star(d): d.polygon([(64 + np.cos(-np.pi / 2 + i * np.pi / 5) * (30 if i % 2 == 0 else 13), 42 + np.sin(-np.pi / 2 + i * np.pi / 5) * (30 if i % 2 == 0 else 13)) for i in range(10)], fill=(212, 196, 130))
    sign("centro_policia", "POLICIA", (28, 34, 52), (226, 222, 206), 26, star)
    def reel(d):
        d.ellipse((34, 10, 94, 70), fill=(214, 186, 96))
        for i in range(5): x, y = 64 + 18 * np.cos(i * 1.2566), 40 + 18 * np.sin(i * 1.2566); d.ellipse((x - 7, y - 7, x + 7, y + 7), fill=(92, 22, 30))
    sign("centro_cine", "CINE", (92, 22, 30), (236, 214, 150), 40, reel)


def cableway():
    """Its sign: a cabin on a slanting cable. One picture, 2.5 x 2.5 m."""
    def cabin(d):
        ink, dark = (240, 230, 200), (20, 92, 96)
        d.line([(12, 34), (116, 14)], fill=ink, width=3); d.line([(64, 24), (64, 38)], fill=ink, width=4); d.rectangle((54, 20, 74, 25), fill=ink)
        d.polygon([(42, 38), (86, 38), (93, 50), (93, 70), (85, 80), (43, 80), (35, 70), (35, 50)], fill=ink)
        for x in (41, 56, 74): d.rectangle((x, 45, x + 13, 60), fill=dark)
        d.rectangle((35, 66, 93, 69), fill=(206, 128, 40))
    sign("teleferico", "TELEFERICO", (20, 92, 96), (240, 230, 200), 19, cabin)


def fronts():
    """Fronts of what can be searched, 1 x 1 m."""
    S = 128; im, d = canvas(plain(S, S, (104, 78, 50)))
    d.rectangle((0, 62, 127, 127), fill=(88, 62, 38)); bevel(d, (3, 66, 124, 124), (124, 92, 58), (44, 30, 18)); d.rectangle((10, 74, 117, 116), outline=(60, 42, 26))
    d.rectangle((0, 56, 127, 62), fill=(140, 134, 120))
    d.rectangle((26, 24, 102, 55), fill=(64, 66, 68)); bevel(d, (26, 24, 102, 55), (112, 114, 114), (24, 25, 26)); d.rectangle((36, 6, 78, 24), fill=(48, 50, 52)); d.rectangle((40, 9, 74, 20), fill=(20, 58, 36)); d.rectangle((52, 11, 70, 18), fill=(96, 214, 130))
    for y in range(28, 42, 5):
        for x in range(34, 72, 7): d.rectangle((x, y, x + 4, y + 2), fill=(186, 180, 164))
    d.rectangle((30, 45, 98, 53), fill=(44, 46, 48)); d.rectangle((60, 48, 68, 50), fill=(150, 150, 146))
    save("centro_till", weather(im, .25, .1))
    im, d = canvas(plain(S, S, (86, 94, 88), .25))
    for c in range(2):
        for r in range(3):
            x, y = 3 + c * 62, 3 + r * 41
            d.rectangle((x, y, x + 58, y + 38), fill=(98, 108, 100) if (c, r) != (1, 1) else (18, 18, 19)); bevel(d, (x, y, x + 58, y + 38), (136, 146, 136), (40, 44, 41))
            if (c, r) == (1, 1):
                for k in range(6, 54, 6): d.line([(x + k, y + 10), (x + k + 2, y + 36)], fill=(178, 166, 132), width=3)
            else: d.rectangle((x + 18, y + 7, x + 40, y + 14), fill=(190, 182, 156)); d.rectangle((x + 20, y + 22, x + 38, y + 25), fill=(46, 48, 47))
    save("centro_files", weather(im, .25, .15))
    im, d = canvas(plain(S, S, (116, 104, 70), .2))
    for r in range(6):
        for c in range(4):
            x, y = 2 + c * 31, 2 + r * 21; out = (c, r) in ((1, 2), (3, 4))
            d.rectangle((x, y, x + 28, y + 18), fill=(14, 13, 12) if out else (142, 126, 82)); bevel(d, (x, y, x + 28, y + 18), (186, 168, 114), (54, 46, 28))
            if not out: d.ellipse((x + 5, y + 6, x + 10, y + 11), fill=(48, 40, 24)); d.rectangle((x + 15, y + 6, x + 23, y + 11), fill=(98, 86, 54))
    save("centro_vault", weather(im, .2, .1))


def town_signs():
    """The shops of the final map's town, src/data/maps/bairro.ts."""
    def tyre(d): d.ellipse((32, 8, 96, 72), fill=(24, 24, 26)); d.ellipse((46, 22, 82, 58), fill=(196, 190, 170)); d.ellipse((57, 33, 71, 47), fill=(60, 58, 54))
    sign("vila_pneus", "PNEUS", (206, 150, 30), (28, 26, 24), 33, tyre)
    def basket(d): d.polygon([(30, 36), (98, 36), (88, 70), (40, 70)], fill=(236, 228, 204)); d.arc((42, 8, 86, 62), 180, 360, fill=(236, 228, 204), width=5)
    sign("vila_mercado", "MERCADO", (30, 96, 52), (236, 228, 204), 24, basket)
    def glass(d): d.polygon([(44, 14), (84, 14), (79, 70), (49, 70)], fill=(222, 166, 48)); d.rectangle((42, 8, 86, 22), fill=(240, 236, 220))
    sign("vila_bar", "BAR", (120, 30, 26), (240, 226, 180), 44, glass)
    def loaf(d):
        d.ellipse((26, 22, 102, 66), fill=(198, 134, 62))
        for x in (44, 60, 76): d.line([(x, 28), (x + 8, 52)], fill=(118, 70, 30), width=4)
    sign("vila_padaria", "PADARIA", (238, 222, 180), (110, 54, 24), 26, loaf)
    def cross(d): d.rectangle((54, 10, 74, 70), fill=(238, 242, 236)); d.rectangle((34, 30, 94, 50), fill=(238, 242, 236))
    sign("vila_farmacia", "SAUDE", (20, 112, 78), (238, 242, 236), 32, cross)
    def ring(d): d.ellipse((42, 24, 86, 68), fill=(222, 184, 78)); d.ellipse((51, 33, 77, 59), fill=(44, 34, 66)); d.polygon([(64, 6), (76, 16), (64, 28), (52, 16)], fill=(190, 224, 236))
    sign("vila_ouro", "OURO", (44, 34, 66), (222, 184, 78), 36, ring)


if __name__ == "__main__":
    for paint in (office, curtain, sobrado, wave, rubble, rust, tags, shop, signs, fronts, cableway, town_signs): paint()
