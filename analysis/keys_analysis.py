#!/usr/bin/env python
"""Change in ring time and brightness by string section and by key.

Run from the cfx-disklavier root (research/integration) with its venv:
    .venv/bin/python /path/to/cfx-prelim/analysis/keys_analysis.py

Reuses the study pipeline unchanged: the same series, session response, leading calendar
models and wild bootstrap-t intervals as experiment 020 (robust.py), and the per-key panel
of experiment 005 (perkey.py). Only the grouping is new: the piano technician's four string
sections instead of the study's five register bands, and single keys. Nothing here fits a
new model. Writes analysis/out/sections.csv and analysis/out/perkey.csv.

Units: theta, ci_lo and ci_hi are 100 x log (convert with 100 * (exp(x / 100) - 1)).
"""

import os
import sys
from pathlib import Path

import numpy as np
import pandas as pd

REPO = Path(os.environ.get("CFX_REPO", Path.cwd())).resolve()
sys.path.insert(0, str(REPO / "analysis" / "trends"))
import calendar_shapes as cs
import harness as h
import perkey as pk
import robust as rb

EXP = REPO / "research" / "experiments"
USE_PERKEY = EXP / "005-per-key-power" / "use_perkey.csv"
OUT = Path(__file__).resolve().parent / "out"

# The technician's string sections (MIDI, inclusive). E2 (40) is the last wound string.
SECTIONS = (
    ("bass", 21, 40, True),
    ("tenor", 41, 73, False),
    ("low_treble", 74, 91, False),
    ("treble", 92, 108, False),
)
ESTIMANDS = {"fixed_hl1": ("D1",), "sc_rel": ("B1", "B2")}
PERKEY_ESTIMAND = {"fixed_hl1": "D1", "sc_rel": "B1"}
WINDOW = {"D1": ("2025-11-17", "2026-09-25"), "B1": ("2025-11-17", "2026-06-08")}
SEED_SECTIONS, SEED_KEYS = 20261116, 20261117
NAMES = ("C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B")


def section_of(midi: int) -> str:
    for name, lo, hi, _ in SECTIONS:
        if lo <= midi <= hi:
            return name
    raise ValueError(f"MIDI {midi} is not on an 88-key piano")


def note_name(midi: int) -> str:
    return f"{NAMES[midi % 12]}{midi // 12 - 1}"


def estimate(
    y: np.ndarray, dates: list[str], feature: str, estimand: str, seed
) -> dict:
    """The study's estimand on one response series, with its 95% wild bootstrap-t interval."""
    y = np.asarray(y, float)
    keep = np.isfinite(y)
    y, dates = y[keep], [d for d, k in zip(dates, keep) if k]
    x = rb.leader_candidate(feature).design(cs.Times.from_dates(dates))
    con = {estimand: rb.contrasts(feature)[estimand]}
    w, perm = rb.make_draws(seed, len(y))
    r = rb.infer(x, y, con, w, perm)[estimand]
    return {"theta": r["theta"], "ci_lo": r["lo"], "ci_hi": r["hi"], "n_dates": len(y)}


def _responses(rows, pred, feature: str) -> tuple[np.ndarray, list[str], int]:
    """Session response of the series that pass ``pred`` (tr1 + tr2), as in experiment 020."""
    sub = [r for r in rows if r["track"] in rb.PRIMARY_TRACKS and pred(r)]
    dates = sorted({r["date"] for r in sub})
    a, _ = h.matrix(sub, dates, feature, dict(h.FEATURES)[feature])
    panel = h.Panel(a, cs.Times.from_dates(dates), feature, "full")
    n_series = int((np.isfinite(a).sum(axis=0) >= min(5, len(dates))).sum())
    return rb.responses100(panel), dates, n_series


_ROWS: list = []


def rows() -> list[dict]:
    if not _ROWS:
        _ROWS.extend(rb.load_rows_all())
    return _ROWS


def register_responses(register: str, feature: str):
    """The study's own five-band register subset (for checking against experiment 020)."""
    return _responses(rows(), lambda r: r["register"] == register, feature)


def pooled_series_count(feature: str) -> int:
    return _responses(rows(), lambda r: True, feature)[2]


FIRST_DATE = "2025-11-17"
DATE_SETS = (
    "full",
    "drop_first",
)  # drop_first: re-run without the first session, as experiment 020 does


def section_effects() -> pd.DataFrame:
    out = []
    for si, (name, lo, hi, wound) in enumerate(SECTIONS):
        for fi, feature in enumerate(ESTIMANDS):
            pred = lambda r, lo=lo, hi=hi: lo <= int(r["midi"]) <= hi
            for ds in DATE_SETS:
                rs = (
                    rows()
                    if ds == "full"
                    else [r for r in rows() if r["date"] != FIRST_DATE]
                )
                y, dates, n_series = _responses(rs, pred, feature)
                for estimand in ESTIMANDS[feature]:
                    parts = [SEED_SECTIONS, si, fi] + ([] if ds == "full" else [1])
                    e = estimate(
                        y, dates, feature, estimand, np.random.SeedSequence(parts)
                    )
                    out.append(
                        {
                            "section": name,
                            "lo_midi": lo,
                            "hi_midi": hi,
                            "lo_note": note_name(lo),
                            "hi_note": note_name(hi),
                            "wound": wound,
                            "feature": feature,
                            "estimand": estimand,
                            "date_set": ds,
                            **e,
                            "n_series": n_series,
                        }
                    )
    return pd.DataFrame(out)


def plays_per_key(estimand: str) -> pd.Series:
    """Notes played on each key over the estimand's window (experiment 005's use axis U)."""
    u = pd.read_csv(USE_PERKEY)
    start, end = WINDOW[estimand]
    a = u[u.date == start].set_index("key").U
    b = u[u.date == end].set_index("key").U
    return (b - a).rename("plays")


def perkey_effects() -> pd.DataFrame:
    out = []
    for fi, (feature, estimand) in enumerate(PERKEY_ESTIMAND.items()):
        panel = pk.build_panel(feature)
        plays = plays_per_key(estimand)
        for i, midi in enumerate(panel.keys):
            midi = int(midi)
            seed = np.random.SeedSequence([SEED_KEYS, midi, fi])
            e = estimate(panel.Y[i], list(panel.dates), feature, estimand, seed)
            out.append(
                {
                    "midi": midi,
                    "note": note_name(midi),
                    "section": section_of(midi),
                    "feature": feature,
                    "estimand": estimand,
                    **e,
                    "n_series": int(panel.n_series[i]),
                    "plays": float(plays[midi]),
                }
            )
    return pd.DataFrame(out)


def main() -> None:
    OUT.mkdir(exist_ok=True)
    s = section_effects()
    k = perkey_effects()
    s.to_csv(OUT / "sections.csv", index=False)
    k.to_csv(OUT / "perkey.csv", index=False)
    show = s.assign(
        pct=lambda d: 100 * np.expm1(d.theta / 100),
        lo=lambda d: 100 * np.expm1(d.ci_lo / 100),
        hi=lambda d: 100 * np.expm1(d.ci_hi / 100),
    )
    cols = ["section", "feature", "estimand", "pct", "lo", "hi", "n_series"]
    print(show[cols].round(2).to_string(index=False))
    print(k.groupby("feature").size().rename("keys").to_string())


if __name__ == "__main__":
    main()
