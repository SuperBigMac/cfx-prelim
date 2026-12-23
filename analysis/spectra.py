#!/usr/bin/env python
"""Partial spectra of a few fixed notes at each session, for the website.

Run on dysso-2 (where the raw audio lives) from the cfx-disklavier root, with its venv:
    CFX_DRIVE=/scratch/cfx .venv/bin/python /path/to/cfx-prelim/analysis/spectra.py

Notes fixed in advance, one per string section: A1, A3, A5, A6. For each session: the
automatic take, velocity 64, short note, first strike (pedal up), both air mics (tr1, tr2).
The spectrum is computed the way graphs/src/features.py computes brightness: a long-term
average STFT spectrum from onset to key release, minus the pre-onset noise spectrum, with
partial amplitudes read at f_k = k f0 sqrt(1 + B k^2) where they stand >= 10 dB above the
noise, up to 5.5 kHz (11 kHz when f0 > 1 kHz). The two mics are averaged in linear amplitude.
Amplitudes are reported as each partial's share of the note's total partial energy (dB), so a
louder or quieter session doesn't look like a change in tone. The marker uses the study's own
brightness value (sc_rel) for the same strikes. Writes site/data/spectra.json. This
script writes no audio; clips.py cuts the same strikes into the clips the chart plays.
"""

import csv
import gzip
import json
import math
import os
import sys
from pathlib import Path

import numpy as np
from scipy.signal import stft

REPO = Path(os.environ.get("CFX_REPO", Path.cwd())).resolve()
OUT = Path(__file__).resolve().parents[1] / "site" / "data" / "spectra.json"
NOTES = ("A1", "A3", "A5", "A6")
TRACKS = ("tr1", "tr2")
VEL = "64"
NPER = 16384
CURVE_MAX_K = 40
CURVE_STEP = 0.1
EXCLUDED_DATE = "2025-11-24"


def partials(x, fs, on, held, f0, B):
    """{k: (amplitude, frequency)} and (freqs, noise-subtracted LTAS), or None if too short."""
    hop = int(NPER * 0.15)
    a, b = int(on * fs), int((on + held) * fs)
    na, nb = int((on - 0.6) * fs), int((on - 0.1) * fs)
    if na < 0 or b > len(x) or b - a < NPER:
        return None

    def ltas(seg):
        if len(seg) < NPER:
            seg = np.pad(seg, (0, NPER - len(seg)))
        f, _, z = stft(
            seg,
            fs=fs,
            window="hann",
            nperseg=NPER,
            noverlap=NPER - hop,
            boundary=None,
            padded=False,
        )
        return f, np.abs(z).mean(axis=1)

    f, S = ltas(x[a:b])
    _, N = ltas(x[na:nb])
    Sc = np.maximum(S - N, 0)
    fmax = 5512.5 if f0 < 1000 else 11025.0
    out = {}
    for k in range(1, 200):
        fp = k * f0 * math.sqrt(1 + B * k * k)
        if fp > fmax:
            break
        half = max(min(0.03 * fp, f0 / 4), f[1] - f[0])
        idx = np.flatnonzero(np.abs(f - fp) <= half)
        if idx.size == 0:
            continue
        j = idx[np.argmax(S[idx])]
        if 20 * np.log10(S[j] / (N[j] + 1e-15)) >= 10:
            out[k] = (float(Sc[j]), float(f[j]))
    return out, (f, Sc)


def shares_db(amps: dict) -> dict:
    """Each partial's share of total partial energy, in dB."""
    tot = sum(a * a for a in amps.values())
    return {k: 10 * math.log10(a * a / tot) for k, a in amps.items() if a > 0}


def curve(f, S, f0, max_k=CURVE_MAX_K, step=CURVE_STEP):
    """LTAS on a harmonic-number grid (f / f0), max-pooled, in dB relative to its own energy."""
    h = f / f0
    grid = np.arange(0.5, max_k + 0.5 + 1e-9, step)
    out = []
    tot = float((S**2).sum()) or 1.0
    for g in grid:
        m = (h >= g - step / 2) & (h < g + step / 2)
        v = float(S[m].max()) if m.any() else 0.0
        out.append(round(10 * math.log10(v * v / tot + 1e-12), 1))
    return [round(float(g), 2) for g in grid], out


def strike_rows(strikes_path: Path) -> list[dict]:
    with gzip.open(strikes_path, "rt") as fh:
        rows = list(csv.DictReader(fh))
    return [
        r
        for r in rows
        if r["note"] in NOTES
        and r["role"] == "auto"
        and r["vel"] == VEL
        and r["kind"] == "short"
        and r["strike"] == "1"
        and r["track"] in TRACKS
        and r["date"] != EXCLUDED_DATE
        and r["pitch_ok"] == "1"
    ]


def read_segment(paths, onset_s, held_s, sf, post=0.2):
    """Read only the frames around one strike from a take that may be split over files."""
    start_s, stop_s = onset_s - 0.7, onset_s + held_s + post
    offset = 0
    for p in paths:
        info = sf.info(str(p))
        n = info.frames
        a = int(start_s * info.samplerate) - offset
        b = int(stop_s * info.samplerate) - offset
        if 0 <= a and b <= n:
            x, fs = sf.read(str(p), start=a, stop=b, dtype="float32", always_2d=False)
            if x.ndim > 1:
                x = x.mean(axis=1)
            return x, fs, onset_s - (a + offset) / fs
        offset += n
    return None


def main() -> None:
    import soundfile as sf

    sys.path.insert(0, str(REPO / "graphs" / "src"))
    import sessions as S

    rows = strike_rows(REPO / "graphs" / "data" / "strikes.csv.gz")
    by = {}
    for r in rows:
        by.setdefault((r["note"], r["date"]), []).append(r)
    dates = sorted({s.date for s in S.SESSIONS if s.date != EXCLUDED_DATE})
    result = {
        "notes": [],
        "dates": dates,
        "method": {
            "take": "automatic",
            "velocity": int(VEL),
            "mics": list(TRACKS),
            "window": "onset to key release",
        },
    }
    for note in NOTES:
        sessions, missing = [], []
        midi = None
        for date in dates:
            sess = S.BY_DATE[date]
            take = sess.take("auto")
            amps_sum, curve_sum, scs, f0s, n = {}, None, [], [], 0
            grid = None
            for r in by.get((note, date), []):
                midi = int(r["midi"])
                paths = S.take_wavs(sess, take, r["track"]) if take else []
                if not paths or not all(p.exists() for p in paths):
                    continue
                try:
                    on, held = float(r["wav_onset_s"]), float(r["held_s"])
                    f0, B = float(r["f0_hz"]), float(r["B"] or 0)
                except ValueError:
                    continue
                seg = read_segment(paths, on, held, sf)
                if seg is None:
                    continue
                x, fs, on_local = seg
                got = partials(x, fs, on_local, held, f0, B)
                if not got:
                    continue
                amps, (f, Sc) = got
                for k, (a, _) in amps.items():
                    amps_sum.setdefault(k, []).append(a)
                g, c = curve(f, Sc, f0)
                grid = g
                curve_sum = (
                    np.array(c) if curve_sum is None else curve_sum + np.array(c)
                )
                if r["sc_rel"]:
                    scs.append(float(r["sc_rel"]))
                f0s.append(f0)
                n += 1
            if n == 0:
                missing.append(date)
                continue
            amps = {k: float(np.mean(v)) for k, v in amps_sum.items() if len(v) == n}
            sh = shares_db(amps)
            sessions.append(
                {
                    "date": date,
                    "n_strikes": n,
                    "partials": [[k, round(sh[k], 2)] for k in sorted(sh)],
                    "curve": [round(v / n, 1) for v in curve_sum],
                    "sc_rel": round(float(np.mean(scs)), 3) if scs else None,
                    "f0": round(float(np.mean(f0s)), 2),
                }
            )
        result["notes"].append(
            {
                "note": note,
                "midi": midi,
                "sessions": sessions,
                "missing": missing,
                "curve_grid": grid,
            }
        )
        print(note, "sessions", len(sessions), "missing", missing)
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(result, separators=(",", ":")), encoding="utf-8")
    print(f"wrote {OUT} {OUT.stat().st_size / 1024:.1f} KB")


if __name__ == "__main__":
    main()
