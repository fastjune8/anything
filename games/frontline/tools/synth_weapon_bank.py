"""FRONTIER arsenal v3: original, deterministic weapon Foley and gunshots.

Offline only: python3 tools/synth_weapon_bank.py [--out DIR] [--preview DIR]
Requires numpy/scipy (as does synth_weapons.py); no game/runtime dependencies.
No recorded samples: noise combustion, pressure pulses, metal/polymer resonances,
sliding friction and individually timed mechanical contacts are synthesized here.
"""
import argparse
import json
from pathlib import Path
import wave

import numpy as np
from scipy import signal

SR = 44100
ROOT = Path(__file__).resolve().parents[1]
# Short automatic tails leave room between rounds. Heavy singles have a longer
# pressure body, not just a louder copy of an automatic weapon.
SHOTS = {
    # length, low/high combustion band, decay, pressure start/end, bass mix,
    # metal resonance, receiver delay, outdoor tail mix
    'ar':       (.32, 420, 5700, .022, 185, 66, .58, 2100, .028, .10),
    'mp5':      (.20, 720, 7300, .013, 250, 105, .38, 3500, .019, .05),
    'm870':     (.68, 160, 3800, .052, 122, 42, .88, 1100, .040, .19),
    'awm':      (.95, 280, 6800, .041, 150, 39, .78, 1700, .042, .25),
    'revolver': (.48, 460, 5600, .029, 210, 64, .64, 2850, .018, .13),
    'akimbo':   (.23, 820, 8200, .016, 280, 115, .34, 4100, .031, .06),
    'm249':     (.37, 270, 4800, .027, 160, 53, .72, 1250, .034, .09),
}
# mass (resonant frequency scale), material brightness, contact length scale.
MATERIALS = {
    'ar': (1.0, .48, 1.0), 'mp5': (1.28, .68, .81),
    'm870': (.74, .42, 1.05), 'awm': (.78, .79, 1.14),
    'revolver': (1.30, .92, .83), 'akimbo': (1.52, .65, .73),
    'm249': (.63, .75, 1.28),
}
STAGES = {
    'ar': ('magout', 'magin', 'boltback', 'boltfwd'),
    'mp5': ('magout', 'magin', 'boltback', 'boltfwd'),
    'm870': ('shell', 'pump'),
    'awm': ('magout', 'magin', 'boltback', 'boltfwd', 'bolt'),
    # High Noon skin uses its authored magazine/bolt choreography.
    'revolver': ('cylopen', 'eject', 'cylload', 'cylclose', 'hammer',
                 'magout', 'magin', 'boltback', 'boltfwd'),
    'akimbo': ('magout', 'magin', 'slide'),
    'm249': ('coveropen', 'magout', 'magin', 'beltin', 'coverclose', 'boltback', 'boltfwd'),
}


def time(duration):
    return np.arange(round(duration * SR)) / SR


def filt(x, band, kind='bandpass'):
    return signal.sosfilt(signal.butter(2, band, kind, fs=SR, output='sos'), x)


def unit(x):
    return x / max(1e-9, np.max(np.abs(x)))


def envelope(t, decay, attack=.0005):
    return np.minimum(t / attack, 1) * np.exp(-t / decay)


def add(target, source, at, gain=1):
    offset = round(at * SR)
    count = min(len(source), len(target) - offset)
    if count > 0:
        target[offset:offset + count] += source[:count] * gain


def noise(rng, duration, band, decay):
    t = time(duration)
    return unit(filt(rng.normal(size=len(t)), band) * envelope(t, decay))


def pressure(duration, start, end, decay):
    t = time(duration)
    frequency = end + (start - end) * np.exp(-t / .009)
    phase = 2 * np.pi * np.cumsum(frequency) / SR
    # Damped asymmetrical pressure pulse: a dry thud rather than a ringing sine.
    return (np.sin(phase) + .22 * np.sin(phase * 2.03)) * envelope(t, decay, .0008)


def contact(rng, frequency=1500, brightness=.6, decay=.018, mass=1):
    t = time(decay * 7)
    y = noise(rng, len(t) / SR, (900, 10000), .0028) * brightness
    for harmonic, level in [(1, 1), (1.67, .56), (2.81, .3), (4.09, .12)]:
        f = frequency * harmonic * rng.uniform(.98, 1.02)
        if f >= SR * .45:
            continue
        y += .35 * level * np.sin(2 * np.pi * f * t) * envelope(t, decay / harmonic)
    y += .6 * mass * pressure(len(t) / SR, 220, 90, .013)
    return unit(y)


def scrape(rng, duration, frequency, brightness):
    t = time(duration)
    n = rng.normal(size=len(t))
    a = filt(n, (frequency * .45, frequency * 2))
    b = filt(n, (frequency * .3, frequency))
    progress = t / duration
    y = (a * (1 - progress) + b * progress) * np.sin(np.pi * progress) ** .8
    # Fine surface teeth break up a plain white-noise whoosh.
    y *= .65 + .35 * np.sin(2 * np.pi * (73 * t + 160 * t * t)) ** 2
    return unit(y) * brightness


def master(y, peak, fade=.025):
    y = filt(y, 38, 'highpass')  # no DC/subsonic pumping
    # Moderate saturation thickens the transient without flattening the tail.
    y = np.tanh(unit(y) * 1.45)
    ramp = min(round(fade * SR), len(y) // 4)
    y[-ramp:] *= np.linspace(1, 0, ramp) ** 2
    y[:22] *= np.linspace(0, 1, 22)
    return unit(y) * peak


def shot(weapon, variant):
    rng = np.random.default_rng(31000 + list(SHOTS).index(weapon) * 100 + variant)
    length, low, high, decay, start, end, bass, metal, delay, wet = SHOTS[weapon]
    t = time(length)
    y = np.zeros(len(t))
    # Combustion changes from bright crack to darker gas, with separate grains.
    bright = noise(rng, length, (low, high), decay)
    dark = noise(rng, length, (max(90, low * .45), high * .35), decay * 2.1)
    y += bright * .92 + dark * .4
    add(y, noise(rng, .026, (2200, 12000), .0015), 0, .72 if weapon == 'awm' else .42)
    y += pressure(length, start * rng.uniform(.97, 1.03), end, decay * 1.6) * bass
    add(y, contact(rng, metal, .75, .009, .5), delay, .16)
    if weapon == 'm870':
        # Wide scatter of short combustion grains, no pump baked into the shot.
        for at, gain in [(.003, .38), (.008, .30), (.014, .22)]:
            add(y, noise(rng, .10, (350, 6500), .018), at, gain)
    elif weapon == 'm249':
        add(y, contact(rng, 940, .7, .012, 1.4), .057, .20)
        add(y, contact(rng, 3400, .8, .008, .2), .073, .07)
    elif weapon == 'revolver':
        add(y, noise(rng, .07, (1500, 9500), .009), .004, .30)
    elif weapon == 'akimbo':
        add(y, contact(rng, 3900, .8, .009, .3), .052, .14)
    # Diffuse, low-level outdoor decay: no conspicuous repeated echo in bursts.
    tail = noise(rng, length, (170, min(3200, high * .55)), length / 6)
    tail *= 1 - np.exp(-t / .022)
    y += tail * wet
    if weapon == 'awm':
        for at, gain in [(.11, .12), (.23, .06)]:
            add(y, noise(rng, .32, (220, 1800), .046), at, gain)
    return master(y, .84, min(.10, length / 5))


def mechanism(weapon, kind):
    index = STAGES[weapon].index(kind)
    rng = np.random.default_rng(47000 + list(SHOTS).index(weapon) * 100 + index)
    pitch, bright, speed = MATERIALS[weapon]
    y = np.zeros(round(.75 * SR))
    finish = .04

    def hit(at, level=1, frequency=1450, decay=.013, weight=1):
        nonlocal finish
        x = contact(rng, frequency * pitch, bright, decay * speed, weight)
        add(y, x, at, level)
        finish = max(finish, at + len(x) / SR)

    def drag(at, duration, level=.35, frequency=1700):
        nonlocal finish
        duration *= speed
        add(y, scrape(rng, duration, frequency * pitch, bright), at, level)
        finish = max(finish, at + duration + .025)

    if kind == 'magout':
        hit(0, .48, 2800, .008, .3)  # release button
        drag(.016, .095, .34)
        hit(.095 * speed, .54, 1000, .012, 1.1)
    elif kind == 'magin':
        drag(0, .06, .28, 1150)
        hit(.052 * speed, 1, 950, .019, 1.5)  # seat, then latch
        hit(.074 * speed, .5, 3100, .009, .3)
    elif kind == 'boltback':
        hit(0, .4, 2700, .008, .3)
        drag(.008, .105, .56, 2300)
        hit(.105 * speed, .8, 1500, .014, 1)
    elif kind in ('boltfwd', 'slide'):
        drag(0, .033, .36, 2600)
        hit(.030 * speed, 1, 1800, .016, 1.3)
        hit(.044 * speed, .33, 3400, .007, .3)
    elif kind == 'bolt':
        # A complete post-shot lift/pull/close, separate from reload stage clips.
        hit(0, .65, 1850, .012, 1)
        drag(.025, .095, .5, 2100)
        hit(.12, .55, 3000, .01, .5)
        drag(.17, .08, .40, 1400)
        hit(.255, 1, 1300, .023, 1.4)
    elif kind == 'shell':
        drag(0, .025, .18, 950)
        hit(.008, .6, 780, .008, .8)
        hit(.036, .8, 2700, .009, .3)  # brass rim and magazine catch
    elif kind == 'pump':
        drag(0, .083, .70, 1300)
        hit(.078, .85, 1550, .012, 1.1)
        drag(.14, .067, .55, 1900)
        hit(.205, 1, 1100, .020, 1.6)
    elif kind == 'cylopen':
        hit(0, .65, 3200, .008, .3)
        hit(.045, 1, 1350, .023, .7)
        hit(.075, .24, 2400, .012, .3)
    elif kind == 'eject':
        hit(0, .75, 1800, .013, .7)
        for at in [.025, .036, .052, .067, .083, .105]:
            hit(at, rng.uniform(.20, .43), rng.uniform(2400, 4600), .014, .1)
    elif kind == 'cylload':
        for at in [0, .013, .026, .042, .057, .071]:
            hit(at, rng.uniform(.30, .65), rng.uniform(1500, 2700), .012, .4)
        hit(.09, .9, 1200, .015, .8)
    elif kind == 'cylclose':
        hit(0, 1, 1200, .022, 1.2)
        hit(.019, .4, 3500, .010, .3)
    elif kind == 'hammer':
        hit(0, .8, 3500, .010, .4)
        hit(.027, .6, 2100, .009, .3)
    elif kind == 'coveropen':
        hit(0, .7, 2100, .013, .5)
        drag(.015, .08, .25, 900)
        hit(.105, 1, 750, .028, 1.3)
    elif kind == 'coverclose':
        hit(0, 1, 650, .032, 1.8)
        hit(.025, .6, 2400, .014, .7)
    elif kind == 'beltin':
        drag(0, .14, .3, 1400)
        for at in [0, .022, .049, .081, .109, .145]:
            hit(at, rng.uniform(.4, .7), rng.uniform(1700, 3300), .016, .4)
        hit(.185, 1, 1050, .018, 1.1)
    else:
        raise ValueError(kind)
    # Stage peaks deliberately below shots; the existing master compressor is
    # retained. No normalization to 0 dBFS and no gain increase in the game.
    return master(y[:round(min(.75, finish + .015) * SR)], .62 if kind == 'pump' else .48)


def save(path, samples):
    path.parent.mkdir(parents=True, exist_ok=True)
    with wave.open(str(path), 'wb') as f:
        f.setnchannels(1)
        f.setsampwidth(2)
        f.setframerate(SR)
        f.writeframes(np.rint(samples * 32767).astype('<i2').tobytes())


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--out', type=Path, default=ROOT / 'content/sounds/arsenal_v3')
    parser.add_argument('--preview', type=Path, help='optional per-weapon shot/burst/reload WAVs')
    args = parser.parse_args()
    count = 0
    weapons = {w['id']: w for w in json.loads((ROOT / 'content/weapons.json').read_text())}
    for weapon in SHOTS:
        shots = [shot(weapon, v) for v in range(1, 4)]
        stages = {k: mechanism(weapon, k) for k in STAGES[weapon]}
        for i, samples in enumerate(shots, 1):
            save(args.out / f'{weapon}_shot_{i}.wav', samples)
        for k, samples in stages.items():
            save(args.out / f'{weapon}_{k}.wav', samples)
        count += len(shots) + len(stages)
        if args.preview:
            w = weapons[weapon]
            shot_times = [.1, 1.4, 2.9, 2.9 + 60/w['rpm'], 2.9 + 120/w['rpm']]
            reload_at = max(4.8, shot_times[-1] + len(shots[0]) / SR + .35)
            demo = np.zeros(round((reload_at + w['reload'] + .6) * SR))
            for i, at in enumerate(shot_times):
                add(demo, shots[i % 3], at, w['snd']['vol'] * 1.1 * .6)
                if weapon in ('m870', 'awm'):
                    pump = weapon == 'm870'
                    add(demo, stages['pump' if pump else 'bolt'], at + (.28 if pump else .5), .6 * (.55 if pump else .95))
            for cue in w['snd']['reload']:
                at = reload_at + cue['t'] * w['reload']
                add(demo, stages[cue['k']], at, .57)
                if w['snd'].get('twin'):
                    add(demo, stages[cue['k']], at + .035 * (1-cue['t']) * w['reload'], .456)
            save(args.preview / f'{weapon}_preview.wav', demo)
    print(f'Wrote {count} original mono PCM16/44.1kHz assets to {args.out}')


if __name__ == '__main__':
    main()
