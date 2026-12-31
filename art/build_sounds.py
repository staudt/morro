"""Cuts, levels and compresses the recorded sounds in public/sounds.

blender -b --factory-startup -P art/build_sounds.py -- <folder with the unpacked packs> [name ...]

Blender is only here for its audio library. With names, only those sounds are rebuilt. After changing how many clips a sound has, update
src/data/samples.ts and docs/SOUNDS.md. All packs are CC0 and come from opengameart.org/content/...:
  firearm    the-free-firearm-sound-library
  zombies    zombies-sound-pack
  monster    monster-sound-effects-pack
  beasts     monster-or-beast-sounds
  yelling    male-gruntyelling-sounds (also offered as OGA-BY 3.0; used here under CC0)
  steps      different-steps-on-wood-stone-leaves-gravel-and-mud
  metalwood  100-cc0-metal-and-wood-sfx
  airsoft    gun-reload-sounds
  shells     shotgun-reload-sound-effects
  clicks     equipment-clicks-iii (node/5314)
  impacts    impactsgunsfx
  flesh      impact
  water      40-cc0-water-splash-slime-sfx
  waves      beach-ocean-waves
  crickets   crickets-ambient-noise-loopable
Tried and not used: swishes-sound-pack (dull thumps), handgun-reload-sound-effect (no pistol with a magazine yet).

Beware of hard, narrow sounds that repeat: stone01 and wood03 from `steps` were rejected as knocking.
"""
import os
import sys

import aud
import numpy as np

RATE = 44100
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'public', 'sounds')

ZOMBIE = 'zombies/x/zombies/zombie-%d.wav'
MONSTER = 'monster/x/monster_sfx_pack/monster-%d.wav'
BEAST = 'beasts/x/Monsters or Beasts/%s.wav'
YELL = 'yelling/x/yelling sounds/%s.wav'
STEP = 'steps/x/%s.ogg'
METALWOOD = 'metalwood/x/%s.ogg'
AIRSOFT = 'airsoft/x/%s.wav'
SHELLS = 'shells/x/ShotgunSounds/5 Shell Reload.mp3'
CLICKS = 'clicks/x/equipment_clicks3.wav'
IMPACT = 'impacts/x/Impacts/Impact %d.wav'
MEAT = 'flesh/x/qubodupImpact/qubodupImpactMeat0%d.flac'
WATER = 'water/x/%s.ogg'
WAVE = 'waves/x/wave_0%d_cc0-18363__jasinski__alkaibeach.flac'
GUN = 'firearm/x/Prepared SFX Library/%s.wav'


def clip(path, longest=1.2, start=0.0, end=None, drive=0.0, pitch=1.0, low=None, kbps=64, under=None, channel=None, roll=None):
    """longest: seconds kept after the sound begins. start, end: the part of the file to look in. drive: saturation, for punch.
    low: cut everything above this many Hz. under: another clip mixed in, and its level, where this one peaks at 1.
    channel: use only this one instead of mixing both. roll: seconds to fade by 60 dB, evenly, whatever the recording did."""
    return dict(path=path, longest=longest, start=start, end=end, drive=drive, pitch=pitch, low=low, kbps=kbps, under=under,
                channel=channel, roll=roll)


def cut(path, start, end, **more):
    """A click or two out of a longer recording. Where they fall fits the cues in weapons.ts, as the generated ones did."""
    return clip(path, end - start, start, end, **more)


def steps(path, count, **more):
    """One footfall, made into several that differ a little in pitch and brightness."""
    return [clip(path, 0.3, pitch=p, low=l, **more) for p, l in [(1, 9000), (0.93, 7000), (1.06, 8000), (0.97, 5500), (1.1, 6500)][:count]]


def shots(near, far, times, longest, drive, roll, tail=0.6, pitches=(1,)):
    """Single shots, each at these seconds of the close and of the distant recording: crack and punch from one, the tail from the other.
    The distant ones have an echo off the trees after 0.1 to 0.2 s that sounds like a second shot, which `roll` smooths away."""
    return [clip(GUN % near, longest, n, n + 2, drive=drive, pitch=p, kbps=96, channel=0,
                 under=(clip(GUN % far, longest, f, f + 2, pitch=p, channel=0, roll=roll), tail))
            for p in pitches for n, f in times]


SOUNDS = {
    # Smith & Wesson 642, .38 Special.
    'revolver_fire': shots('Smith & Wesson 642/V_27P', 'Smith & Wesson 642/V_22P', [(0.7, 0.57), (6.11, 5.4)], 0.8, 5, 0.75, pitches=(0.97, 0.9)),
    # Winchester Model 12 and Benelli Nova, both pump action, 12 gauge.
    'shotgun_fire': shots('Model 12/K_22P', 'Model 12/K_17P', [(0.74, 0.8), (7.34, 6.95)], 1, 6, 1)
    + shots('Nova/O_21P', 'Nova/O_17P', [(0.33, 0.59), (3.36, 3.6)], 1, 6, 1),
    # Carl Gustav M45, 9 mm. Hardly any tail: the shots come every 77 ms.
    'smg_fire': shots('Carl Gustav M45/G_31P', 'Carl Gustav M45/G_20P', [(0.21, 0.24), (3.4, 2.15), (6.62, 5.16)], 0.2, 5, 0.2, 0.4),
    # Mosin Nagant, 7.62 x 54.
    'rifle_fire': shots('Mosin Nagant/M_21P', 'Mosin Nagant/M_26P', [(0.93, 1.03), (4.91, 6), (9.05, 10.64)], 1.3, 6, 1.2),
    # AK-47, for want of a minigun.
    'minigun_fire': shots('AK-47/C_28P', 'AK-47/C_31P', [(0.51, 0.23), (3.15, 4.3), (5.92, 0.23), (9.05, 4.3)], 0.18, 5, 0.2, 0.4, pitches=(0.9,)),
    'shotgun_pump': [cut(AIRSOFT % 'shotguncock_0', 0.095, 0.37)],
    'shell_insert': [cut(SHELLS, a, a + 0.165) for a in (2.385, 3.5, 4.56)],
    'smg_mag_out': [cut(AIRSOFT % 'assaultriflereload1_0', 0.265, 0.4)],
    'smg_mag_in': [cut(AIRSOFT % 'assaultriflereload1_0', 1.04, 1.19)],
    'smg_bolt': [cut(AIRSOFT % 'assaultriflereload1_0', 1.198, 1.44)],
    'rifle_open': [cut(CLICKS, 1.485, 1.68)],
    'rifle_close': [cut(CLICKS, 2.185, 2.4)],
    'rifle_clip': [cut(CLICKS, 3.735, 3.87)],
    'rifle_round': [cut(CLICKS, 2.822, 2.96), cut(CLICKS, 3.28, 3.42), cut(CLICKS, 13.28, 13.43)],
    'revolver_open': [cut(CLICKS, 22.545, 22.67)],
    'revolver_close': [cut(CLICKS, 21.305, 21.46)],
    'dry_fire': [cut(CLICKS, 0.21, 0.28)],
    'enemy_groan': [clip(ZOMBIE % n, 1.5) for n in (16, 17, 18, 20, 21, 4, 15, 8)],
    'enemy_alert': [clip(ZOMBIE % n) for n in (9, 19, 12, 1)],
    'enemy_attack': [clip(ZOMBIE % n, 0.7) for n in (11, 13, 10, 5, 24, 6)],
    'enemy_hurt': [clip(MONSTER % n, 0.45) for n in (2, 3, 4, 5, 7, 9)],
    'enemy_death': [clip(MONSTER % n) for n in (6, 8, 1)] + [clip(ZOMBIE % n) for n in (23, 14)],
    # The Bruiser plays these at 0.68 of their pitch, so they last half as long again.
    'brute_groan': [clip(BEAST % 'Beast Growl 2', 1.6), clip(BEAST % 'Beast Growl 3', 1.6), clip(BEAST % 'Beast Growl 5', 1.6)],
    'brute_alert': [clip(BEAST % 'Beast Growl 1', 1), clip(BEAST % 'Yucky Beast 6', 1)],
    'brute_death': [clip(BEAST % 'Dieing Beast', 1.4)],
    'human_alert': [clip(YELL % n, 0.8) for n in ('yell12', 'yell13', '1yell10', '3yell4', 'yell7', '1yell1', '2yell9')],
    'human_hurt': [clip(YELL % n, 0.5) for n in ('1yell9', '3grunt1', '3yell3', '2yell1', '1yell15', '1yell14', '1yell6', '1yell8')],
    'human_death': [clip(YELL % n, 1.2) for n in ('1yell12', '2yell11', '3yell14', '3yell5', '2yell2', '1yell4')],
    'player_hurt': [clip(YELL % n, 0.45) for n in ('3grunt3', '3grunt4', '3grunt5')],
    # Steps on concrete stay generated: the owner found stone01 and wood03 funny, like knocking.
    'step_earth': steps(STEP % 'mud02', 4),
    'rustle': steps(STEP % 'leaves01', 2) + steps(STEP % 'leaves02', 2),
    # Wading stays generated: to the owner, splash_03, 06, 08, 14 and 15 sounded like breaking sticks.
    'impact_wall': [clip(IMPACT % n, 0.17) for n in (1, 4, 7, 10)],
    'impact_flesh': [clip(MEAT % 2, 0.24), clip(MEAT % 2, 0.24, pitch=0.87), clip(MEAT % 2, 0.24, pitch=1.1, under=(clip(WATER % 'slime_04', 0.24), 0.5)),
                     clip(WATER % 'slime_04', 0.24, under=(clip(MEAT % 2, 0.24, pitch=0.94), 0.8))],
    'machete_hit': [clip(MEAT % 2, 0.28, pitch=p, under=(clip(MEAT % 1, 0.28, pitch=q), 0.7)) for p, q in ((1, 1), (0.9, 0.93), (1.08, 0.87))],
    'kick_hit': [clip(IMPACT % n, 0.27, start, under=(clip(MEAT % 2, 0.24, pitch=0.85), 0.5)) for n, start in ((8, 0), (6, 0.118))],
    'impact_metal': [clip(METALWOOD % n, 0.35) for n in ('metal_hit_01', 'metal_hit_05', 'metal_hit_04')],
    'impact_wood': [clip(METALWOOD % n, 0.3) for n in ('wood_hit_01', 'wood_hit_06', 'wood_hit_04')],
}


def load(root, path, pitch=1.0, channel=None):
    s = aud.Sound(os.path.join(root, path))
    rate = int(s.specs[0])
    d = s.data()
    m = d if d.ndim == 1 else d.mean(axis=1) if channel is None else d[:, channel]
    step = rate * pitch / RATE
    if step > 1:
        m = lowpass(m, rate, 0.45 * rate / step)
    return np.interp(np.arange(0, len(m) - 1, step), np.arange(len(m)), m)


def lowpass(m, rate, hz):
    f = np.fft.rfftfreq(len(m), 1 / rate)
    return np.fft.irfft(np.fft.rfft(m) / np.sqrt(1 + (f / hz) ** 8), len(m))


def even(m, roll):
    """Divides the sound by its own level and gives it a straight fade instead. Up to 26 dB louder, or it would be mostly noise."""
    w = int(0.02 * RATE)
    level = np.sqrt(np.convolve(np.pad(m, w, mode='reflect') ** 2, np.hanning(w) / np.hanning(w).sum(), 'same')[w:-w])
    level = level / level.max()
    return m * np.minimum(10 ** (-3 * np.arange(len(m)) / RATE / roll) / np.maximum(level, 1e-6), 20)


def make(root, c):
    m = load(root, c['path'], c['pitch'], c['channel'])
    at = RATE / c['pitch']
    m = m[int(c['start'] * at):int(c['end'] * at) if c['end'] else None]
    m = m - m.mean()
    level = np.abs(m)
    loud = np.where(level > level.max() * 0.03)[0]
    # Begins right where it can be heard: a shot must not lag behind its flash.
    a = max(0, loud[0] - int(0.002 * RATE))
    b = min(len(m), loud[-1] + int(0.03 * RATE), a + int(c['longest'] * RATE))
    m = m[a:b]
    if c['roll']:
        m = even(m, c['roll'])
    if c['under']:
        other = make(root, c['under'][0])
        m = np.pad(m / np.abs(m).max(), (0, max(0, len(other) - len(m))))
        m[:len(other)] += other * c['under'][1]
    if c['low']:
        m = lowpass(m, RATE, c['low'])
    m = m / np.abs(m).max()
    if c['drive']:
        m = np.tanh(m * c['drive']) / np.tanh(c['drive'])
    fade = min(len(m) // 4, int(0.12 * RATE)) if len(m) >= int(c['longest'] * RATE) else int(0.015 * RATE)
    m[-fade:] *= np.linspace(1, 0, fade) ** 2
    m[:44] *= np.linspace(0, 1, 44)
    return m / np.abs(m).max() * 0.85


def sea(root):
    """Four recorded waves rolling in at uneven times, once up close and once further out and lower. Placed around a circle, so it has no ends."""
    out = np.zeros(int(LOOPS['sea'] * RATE))
    for wave, at, pitch, level in ((1, 0, 1, 1), (3, 3.9, 1, 0.7), (4, 6.6, 1, 1), (2, 10.8, 1, 0.8), (1, 12.6, 0.86, 0.75),
                                   (4, 1.9, 0.7, 0.4), (2, 5.2, 0.66, 0.4), (1, 8.4, 0.72, 0.45), (3, 13.5, 0.62, 0.4)):
        m = load(root, WAVE % wave, pitch)
        ramp = int(0.4 * RATE)
        m[:ramp] *= np.linspace(0, 1, ramp) ** 2
        m[-ramp:] *= np.linspace(1, 0, ramp) ** 2
        np.add.at(out, (int(at * RATE) + np.arange(len(m))) % len(out), m * level)
    return out


def forest(root):
    m = load(root, 'crickets/x/crickets_1.mp3')[int(0.05 * RATE):]
    n, x = int(LOOPS['forest'] * RATE), int(0.4 * RATE)
    out = m[:n].copy()
    a = np.linspace(0, 1, x)
    out[:x] = out[:x] * np.sqrt(a) + m[n:n + x] * np.sqrt(1 - a)
    return out


# Seconds until they repeat, as in BED_LOOPS in src/data/samples.ts, and how loud: set so that a place sounds as loud as when all of it was generated.
LOOPS = {'sea': 16, 'forest': 10.9}
BED_RMS = {'sea': 0.05, 'forest': 0.03}


def beds(root, only):
    for name, make_bed in (('sea', sea), ('forest', forest)):
        if only and f'bed_{name}' not in only:
            continue
        m = make_bed(root)
        m = m - m.mean()
        m = m * BED_RMS[name] / np.sqrt((m ** 2).mean())
        # Half a second more of the circle: the game loops inside the file, where no encoder has left a gap.
        save(f'bed_{name}', np.concatenate([m, m[:RATE // 2]]), 64)


def save(name, m, kbps):
    path = os.path.join(OUT, f'{name}.mp3')
    aud.Sound.buffer(m.astype(np.float32).reshape(-1, 1), RATE).write(
        path, RATE, aud.CHANNELS_MONO, aud.FORMAT_S16, aud.CONTAINER_MP3, aud.CODEC_MP3, kbps * 1000)
    print(f'{name} {len(m) / RATE:.2f}s peak {np.abs(m).max():.2f} {os.path.getsize(path)}')


def main():
    root, *only = sys.argv[sys.argv.index('--') + 1:]
    os.makedirs(OUT, exist_ok=True)
    for name, clips in SOUNDS.items():
        if only and name not in only:
            continue
        for f in os.listdir(OUT):
            if f.rsplit('_', 1)[0] == name:
                os.remove(os.path.join(OUT, f))
        for i, c in enumerate(clips):
            save(f'{name}_{i}', make(root, c), c['kbps'])
    beds(root, only)
    print('total', sum(os.path.getsize(os.path.join(OUT, f)) for f in os.listdir(OUT)))


main()
