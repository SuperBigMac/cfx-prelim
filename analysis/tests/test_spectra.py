"""Tests for spectra.py on synthetic tones (no audio files needed)."""

import math
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import spectra as sp

FS = 48000


def tone(f0, amps, dur=3.0, pre=1.0, noise=1e-4, seed=0):
    rng = np.random.default_rng(seed)
    t = np.arange(int(dur * FS)) / FS
    x = sum(a * np.sin(2 * math.pi * k * f0 * t) for k, a in amps.items())
    sig = np.concatenate([np.zeros(int(pre * FS)), x])
    return sig + noise * rng.standard_normal(len(sig)), pre


def test_partials_recovers_relative_amplitudes():
    amps = {1: 1.0, 2: 0.5, 3: 0.25, 4: 0.125}
    x, on = tone(220.0, amps)
    got, _ = sp.partials(x, FS, on, 2.5, 220.0, 0.0)
    assert set(amps) <= set(got)
    ratio = got[2][0] / got[1][0]
    assert abs(ratio - 0.5) < 0.05


def test_shares_sum_to_one():
    sh = sp.shares_db({1: 1.0, 2: 0.5, 3: 0.25})
    total = sum(10 ** (v / 10) for v in sh.values())
    assert abs(total - 1.0) < 1e-9


def test_too_short_returns_none():
    x, on = tone(220.0, {1: 1.0}, dur=0.1)
    assert sp.partials(x, FS, on, 0.1, 220.0, 0.0) is None


def test_curve_grid_shape():
    x, on = tone(110.0, {1: 1.0, 2: 0.3})
    _, (f, S) = sp.partials(x, FS, on, 2.5, 110.0, 0.0)
    grid, c = sp.curve(f, S, 110.0, max_k=10, step=0.1)
    assert len(grid) == len(c) == 101
    peak = grid[int(np.argmax(c))]
    assert abs(peak - 1.0) < 0.11
