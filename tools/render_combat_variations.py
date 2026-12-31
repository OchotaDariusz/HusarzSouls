"""Rebuild the local combat layers from the original mono WAVs. Requires numpy and scipy."""
from pathlib import Path

import numpy as np
from scipy import signal
from scipy.io import wavfile

ROOT = Path(__file__).resolve().parents[1] / 'public/assets/audio'
SR = 44100
rng = np.random.default_rng(413)
paths = {p.stem: p for p in ROOT.glob('*/*.wav') if '-' not in p.stem}


def normalize(x):
    return x / max(np.sqrt(np.mean(x ** 2)), 1e-8)


def clip(name, speed=1, start=0):
    rate, x = wavfile.read(paths[name])
    assert rate == SR and x.ndim == 1
    return normalize(np.interp((t - start) * speed * SR, np.arange(len(x)), x, left=0, right=0))


def texture(low, high):
    filt = signal.butter(2, (low, high), btype='bandpass', fs=SR, output='sos')
    return signal.sosfilt(filt, rng.standard_normal(len(t)))


def air(peak, width, low, high):
    return normalize(texture(low, high) * np.exp(-((t - peak) / width) ** 2))


def strike(freq, fall, start=0):
    # A short drop in pitch gives the body of the impact its weight.
    u = np.maximum(0, t - start)
    phase = freq * (u + .018 * (1 - np.exp(-55 * u)))
    return normalize(np.sin(2 * np.pi * phase) * np.exp(-u / fall))


def metal(freq, decay, start=0):
    u = np.maximum(0, t - start)
    ring = sum(np.sin(2 * np.pi * f * freq * u) / f for f in (1, 1.53, 2.71, 3.92))
    return normalize(ring * np.exp(-u / decay))


def write(name, mix):
    mix[:32] *= np.linspace(0, 1, 32)
    mix[-1323:] *= np.linspace(1, 0, 1323) ** 2
    # Match the loudest 50 ms blocks without clipping the attack.
    blocks = mix[:len(mix) // 2205 * 2205].reshape(-1, 2205)
    level = np.percentile(np.sqrt(np.mean(blocks ** 2, axis=1)), 92)
    mix *= min(.78 / np.max(np.abs(mix)), .154 / level)
    folder = paths[name].parent if name in paths else ROOT / 'combat'
    wavfile.write(folder / f'{name}-{take}.wav', SR, (mix * 32767).round().astype('<i2'))


for take in (2, 3):
    bright = take == 2
    speed = 1.065 if bright else .925
    for name in ('swing', 'heavy', 'hit', 'block', 'parry', 'lance', 'step', 'roll', 'hurt', 'zombie', 'elder'):
        t = np.arange(len(wavfile.read(paths[name])[1])) / SR
        base = clip(name, speed)
        if name in ('swing', 'heavy'):
            peak = .115 if name == 'swing' else .196
            edge = air(peak, .044 if bright else .087, 700 if bright else 180, 4000 if bright else 960)
            mix = .65 * base + edge + .44 * air(peak + .024, .061, 95, 450)
        elif name in ('hit', 'block'):
            wood = name == 'block'
            mix = base + .75 * strike((138 if wood else 81) * speed, .063)
            mix += .58 * (metal(1200 if wood else 1880, .074, .008) if bright else air(.036, .029, 260, 1200))
        elif name == 'parry':
            mix = base + .77 * metal(1975 if bright else 1072, .22 if bright else .16)
            mix += .36 * clip('block', 1.38)
        elif name == 'lance':
            mix = base + .52 * air(.12, .09, 190, 1850)
            mix += .48 * metal(2340 if bright else 1420, .23, .052)
        elif name == 'step':
            mix = base + .58 * strike(103 * speed, .046, .01)
            mix += .19 * metal(2050, .016, .063) if bright else .5 * air(.083, .042, 470, 4500)
        elif name == 'roll':
            mix = base + .55 * air(.11, .073, 210, 2300)
            mix += .63 * clip('step', speed, .28 if bright else .31)
        elif name == 'hurt':
            mix = clip(name, speed, -.042 if bright else 0) + .43 * clip('hit', .82 if bright else 1.18)
            mix += .34 * air(.19, .092, 440, 2700)
        else:
            # Alternate a breathy rasp with a low double-tracked throat sound.
            mix = base + (.56 * air(.24, .16, 750, 4300) if bright else .62 * clip(name, .73, .037))
        write(name, mix)

    t = np.arange(round(.34 * SR)) / SR
    write('dash', clip('swing', 1.3 * speed) + .74 * air(.083, .05, 120, 1100)
          + .34 * clip('lance', 1.4 * speed))
    t = np.arange(round(.75 * SR)) / SR
    write('critical', clip('hit', .83 * speed) + .8 * strike(57 * speed, .116)
          + .59 * clip('parry', 1.21 * speed, .013) + .38 * air(.047, .028, 750, 3800))
