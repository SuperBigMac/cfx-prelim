#!/usr/bin/env python
"""Cut the recordings behind the spectrum chart into short clips for the website.

Run on dysso-2 (where the raw audio lives) from the cfx-disklavier root, with its venv:
    CFX_DRIVE=/scratch/cfx .venv/bin/python /path/to/cfx-prelim/analysis/clips.py

The clips are the strikes spectra.py measures: same notes, take, velocity and sessions. Left is
air microphone 1 and right is air microphone 2, not mixed, because a mix would cancel some
partials. Each note has one gain for all its sessions, so a louder session sounds louder.
Apart from resampling and MP3 compression, nothing else is done to the sound. The clips are public once the site is published. Writes
site/audio/*.mp3 and site/data/clips.json; reads the recordings only.
"""

import json
import math
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
import spectra as sp
from scipy.signal import resample_poly

SITE = Path(__file__).resolve().parents[1] / "site"
PRE, POST, FADE = 0.1, 1.0, 0.02  # seconds
RATE = 48000  # the highest an MP3 can have
PEAK = 0.7  # of full scale, for the loudest session of each note


def cut(x, fs, onset, held, gain):
    """The strike with PRE before it and POST after its release, scaled, with faded ends."""
    a = round((onset - PRE) * fs)
    y = x[a : a + round((PRE + held + POST) * fs)] * gain
    n = round(FADE * fs)
    ramp = np.linspace(0, 1, n)[:, None]
    y[:n] *= ramp
    y[-n:] *= ramp[::-1]
    return y


def main() -> None:
    import soundfile as sf

    sys.path.insert(0, str(sp.REPO / "graphs" / "src"))
    import sessions as S

    strikes = {}
    for r in sp.strike_rows(sp.REPO / "graphs" / "data" / "strikes.csv.gz"):
        strikes.setdefault((r["note"], r["date"]), {})[r["track"]] = r
    chart = json.loads((SITE / "data" / "spectra.json").read_text())
    (SITE / "audio").mkdir(exist_ok=True)
    index = {}
    for n in chart["notes"]:
        note, cuts = n["note"], {}
        for date in (s["date"] for s in n["sessions"]):
            sess, channels = S.BY_DATE[date], []
            for track in sp.TRACKS:
                # both channels are cut at microphone 1's onset, so their timing is kept
                r = strikes[note, date][sp.TRACKS[0]]
                on, held = float(r["wav_onset_s"]), float(r["held_s"])
                paths = S.take_wavs(sess, sess.take("auto"), track)
                x, fs, local = sp.read_segment(paths, on, held, sf, post=POST + 0.1)
                channels.append(x)
            x = resample_poly(np.column_stack(channels), RATE, fs, axis=0)
            cuts[date] = cut(x, RATE, local, held, gain=1.0)
        gain = PEAK / max(abs(y).max() for y in cuts.values())
        files = {}
        for date, y in cuts.items():
            path = SITE / "audio" / f"{note}_{date}.mp3"
            sf.write(
                path,
                y * gain,
                RATE,
                format="MP3",
                bitrate_mode="CONSTANT",
                compression_level=0.6,
            )
            files[date] = str(path.relative_to(SITE.parent))
        index[note] = {"gain_db": round(20 * math.log10(gain), 1), "files": files}
        print(note, len(files), "clips, gain", index[note]["gain_db"], "dB")
    out = SITE / "data" / "clips.json"
    out.write_text(json.dumps(index, separators=(",", ":")) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
