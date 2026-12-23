"""Tests for the audio clips behind the spectrum chart. Run from the cfx-disklavier root."""

import hashlib
import json
import sys
from pathlib import Path

import numpy as np
import pytest
import soundfile as sf
from scipy.signal import butter, sosfiltfilt

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import clips

ROOT = Path(__file__).resolve().parents[2]


@pytest.fixture(scope="module")
def index():
    return json.loads((ROOT / "site/data/clips.json").read_text())


@pytest.fixture(scope="module")
def spectra():
    return json.loads((ROOT / "site/data/spectra.json").read_text())["notes"]


def test_cut_keeps_the_strike_and_fades_both_ends():
    fs = 1000
    x = np.ones((fs * 6, 2), dtype=np.float32)
    y = clips.cut(x, fs, onset=1.0, held=3.0, gain=0.5)
    assert y.shape == (round((clips.PRE + 3.0 + clips.POST) * fs), 2)
    assert abs(y[0]).max() == 0 and abs(y[-1]).max() == 0
    assert y[len(y) // 2] == pytest.approx([0.5, 0.5])


def test_every_session_on_the_chart_has_its_own_clip(index, spectra):
    seen = set()
    for n in spectra:
        files = index[n["note"]]["files"]
        assert list(files) == [s["date"] for s in n["sessions"]]
        seen |= {
            hashlib.sha256((ROOT / p).read_bytes()).hexdigest() for p in files.values()
        }
    assert len(seen) == 56
    assert len(list((ROOT / "site/audio").iterdir())) == 56


def test_clips_are_small_enough_to_load_on_demand():
    sizes = [p.stat().st_size for p in (ROOT / "site/audio").iterdir()]
    assert max(sizes) < 120_000 and sum(sizes) < 6_000_000


def test_each_clip_holds_the_right_note_and_starts_at_the_strike(index, spectra):
    for n in spectra:
        for s in n["sessions"]:
            x, fs = sf.read(ROOT / index[n["note"]]["files"][s["date"]])
            where = (n["note"], s["date"])
            assert x.shape[1] == 2 and abs(x).max() < 1, where
            assert 4.0 < len(x) / fs < 4.4, where
            # A6 fades within a second or so and the room's low hum doesn't, so look above half
            # the note's pitch, soon after the strike
            sos = butter(4, s["f0"] / 2, "high", fs=fs, output="sos")
            x = sosfiltfilt(sos, x, axis=0)
            before = np.sqrt((x[: int(0.08 * fs)] ** 2).mean())
            after = np.sqrt((x[int(0.15 * fs) : int(0.6 * fs)] ** 2).mean())
            assert after > 10 * before, where
            # the strongest tone is a low partial of the note the chart measured that day
            for ch in x[int(0.15 * fs) : int(0.9 * fs)].T:
                spec = abs(np.fft.rfft(ch * np.hanning(len(ch)), 4 * len(ch)))
                k = np.argmax(spec) * fs / (4 * len(ch)) / s["f0"]
                assert round(k) in range(1, 11), where
                assert k == pytest.approx(round(k), rel=0.01), where
