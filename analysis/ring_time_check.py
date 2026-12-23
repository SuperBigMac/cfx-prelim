#!/usr/bin/env python
"""Does leaving out poorly fitted notes shape the ring-time result?

Run from the cfx-disklavier root with its venv:
    .venv/bin/python /path/to/cfx-prelim/analysis/ring_time_check.py

The study keeps a note's ring time only if its decay fit is good (R^2 >= 0.5, and the partial
stands above the noise). Two questions:
1. Why do low notes fail? If coupled strings bent the decay, the overtones of the same notes
   would tend to fail too. If the fundamental is just too quiet, only it fails, and soft
   notes fail more than loud ones. Neither rules out some effect of the coupling.
2. Does it matter? The same estimate is repeated with every fit kept.
Reuses the study's estimator unchanged. Writes analysis/out/ring_time_check.json.
theta, ci_lo and ci_hi are 100 x log.
"""

import json
import sys
from pathlib import Path

import numpy as np
import pandas as pd

sys.path.insert(0, str(Path(__file__).resolve().parent))
import keys_analysis as ka

OUT = Path(__file__).resolve().parent / "out"
SEED = 20261222
LOW_BASS = (21, 32)  # A0 to G#1
LOUDNESS = {"soft": 1, "medium": 64, "loud": 127}  # MIDI velocities in the note file


def pct(x) -> float:
    return float(100.0 * np.expm1(float(x) / 100.0))


def rise(gate: str | None) -> dict:
    """Nov 17 to Sep 25 change in ring time, all notes, both air microphones."""
    sub = [r for r in ka.rows() if r["track"] in ka.rb.PRIMARY_TRACKS]
    dates = sorted({r["date"] for r in sub})
    a, _ = ka.h.matrix(sub, dates, "fixed_hl1", gate)
    panel = ka.h.Panel(a, ka.cs.Times.from_dates(dates), "fixed_hl1", "full")
    e = ka.estimate(
        ka.rb.responses100(panel),
        dates,
        "fixed_hl1",
        "D1",
        np.random.SeedSequence([SEED]),
    )
    n = int((np.isfinite(a).sum(axis=0) >= 5).sum())
    return {k: round(float(e[k]), 4) for k in ("theta", "ci_lo", "ci_hi")} | {
        "n_series": n
    }


def main() -> None:
    d = pd.read_csv(ka.h.STRIKES)
    d = d[
        d.track.isin(ka.rb.PRIMARY_TRACKS)
        & (d.date != ka.h.EXCLUDED_DATE)
        & (d.kind == "short")
        & (d.pitch_ok == 1)
    ]
    low = d[d.midi.between(*LOW_BASS)]
    level = low.groupby("fixed_ok1").fmr_db.mean()
    by_vel = low.groupby("vel").fixed_ok1.mean()
    out = {
        "low_bass": {
            "notes": [ka.note_name(k) for k in LOW_BASS],
            "pass_share": {
                str(k): round(float(low[f"fixed_ok{k}"].mean()), 3) for k in range(1, 9)
            },
            "pass_by_loudness": {
                name: round(float(by_vel[v]), 3) for name, v in LOUDNESS.items()
            },
            # level of the fundamental against the mean of partials 3 to 8
            "fundamental_db": {
                "passed": round(float(level[1]), 1),
                "failed": round(float(level[0]), 1),
            },
        },
        "gated": rise("fixed_ok1"),
        "every_fit": rise(None),
    }
    (OUT / "ring_time_check.json").write_text(json.dumps(out, indent=1) + "\n")
    print(json.dumps(out, indent=1))


if __name__ == "__main__":
    main()
