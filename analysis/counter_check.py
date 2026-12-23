#!/usr/bin/env python
"""Why the piano's own key counter reads lower than the Jamcorder play log.

Run from the cfx-disklavier root with its venv (needs work/001/events.npz, which experiment
001 writes from the raw Jamcorder files and which is not committed):
    .venv/bin/python /path/to/cfx-prelim/analysis/counter_check.py

Between two counter readings, asks whether each key's gain is the sum of *some* of the logged
playing sessions: least squares with one weight in [0, 1] per session, fitted over 86 keys at
once. Weights of 0 and 1 with almost no error mean the counter kept some sessions whole and
lost the others. Counting every note but missing some at random would leave a large error.
C1 and C#1 are left out because their sensors were swapped. Dec 8 to Mar 30 has more sessions
than keys, so its weights are not unique; it is reported but proves nothing.
Writes analysis/out/counter_check.json.
"""

import json
import os
from pathlib import Path

import numpy as np
import pandas as pd
from scipy.optimize import lsq_linear

REPO = Path(os.environ.get("CFX_REPO", Path.cwd())).resolve()
OUT = Path(__file__).resolve().parent / "out"
SNAPSHOTS = (
    REPO
    / "research/experiments/001-use-axis-jamcorder-validation/odometer_snapshots.csv"
)
KEYS = [k for k in range(21, 109) if k not in (24, 25)]
PAUSE = np.timedelta64(20, "m")
# (reading before, reading after, first day, last day); the time of day of a reading is
# unknown, so both end days are included
INTERVALS = (
    ("xl251021", "xl251114", "2025-10-21", "2025-11-14"),
    ("xl251114", "xl251208", "2025-11-14", "2025-12-08"),
    ("xl251208", "pdf260330", "2025-12-08", "2026-03-30"),
    ("xl260413", "xl260427", "2026-04-13", "2026-04-27"),
    ("xl260427", "x260608", "2026-04-27", "2026-06-08"),
)


def fit_sessions(a: np.ndarray, gain: np.ndarray) -> tuple[np.ndarray, float]:
    """Weight in [0, 1] per session (rows of ``a``) that best explains each key's gain."""
    w = 1 / np.sqrt(np.maximum(gain, 1))
    r = lsq_linear(a.T * w[:, None], gain * w, bounds=(0, 1), method="bvls")
    return r.x, float(2 * r.cost)


def session_ids(t: np.ndarray) -> np.ndarray:
    """Number the playing sessions in sorted times: a new one after a 20-minute pause."""
    return np.r_[0, np.cumsum(np.diff(t) > PAUSE)]


def main() -> None:
    ev = np.load(REPO / "work" / "001" / "events.npz")
    local = pd.to_datetime(ev["t_unix"] + ev["off"] * 60.0, unit="s").to_numpy()
    order = np.argsort(local, kind="stable")
    t, key = local[order], ev["key"][order]
    plays = pd.read_csv(SNAPSHOTS).pivot(index="source", columns="midi", values="play")

    def window(first, last):
        end = np.datetime64(last) + np.timedelta64(1, "D")
        return (t >= np.datetime64(first)) & (t < end)

    rows = []
    for a, b, first, last in INTERVALS:
        m = window(first, last)
        gain = (plays.loc[b] - plays.loc[a]).reindex(KEYS).to_numpy(float)
        x = pd.crosstab(session_ids(t[m]), key[m]).reindex(columns=KEYS, fill_value=0)
        x = x.to_numpy(float)
        w, chi2 = fit_sessions(x, gain)
        rows.append(
            {
                "start": first,
                "end": last,
                "counter_gain": int((plays.loc[b] - plays.loc[a]).sum()),
                "log_notes": int(m.sum()),
                "kept_notes": round(float(x.sum(axis=1) @ w)),
                "sessions": len(w),
                "median_abs_err": round(float(np.median(abs(x.T @ w - gain))), 2),
                "chi2": round(chi2, 2),
            }
        )
    out = {
        "intervals": rows,
        "april": {
            "counter_gain": rows[3]["counter_gain"],
            "log_21_22": int(window("2026-04-21", "2026-04-22").sum()),
        },
        # counted by the piano up to Oct 21, 2025 but absent from the log
        "early_unlogged": int(
            plays.loc["xl251021"].sum() - window("2025-09-01", "2025-10-21").sum()
        ),
    }
    (OUT / "counter_check.json").write_text(json.dumps(out, indent=1) + "\n")
    print(json.dumps(out, indent=1))


if __name__ == "__main__":
    main()
