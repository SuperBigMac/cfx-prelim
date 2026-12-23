#!/usr/bin/env python
"""Export every number and series the website shows as small JSON files in site/data/.

Run from the cfx-disklavier root (research/integration) with its venv, after
keys_analysis.py:
    .venv/bin/python /path/to/cfx-prelim/analysis/export_site_data.py

Reads the study's committed result tables and fits nothing new. It stops if the plotted
fits don't reproduce the reported effects. Percent values use the exact conversion
100 * (exp(x / 100) - 1); "pm" is half the width of the 95% interval in percent.
"""

import gzip
import json
import os
import subprocess
import sys
from datetime import date, timedelta
from io import StringIO
from pathlib import Path

import numpy as np
import pandas as pd

REPO = Path(os.environ.get("CFX_REPO", Path.cwd())).resolve()
sys.path.insert(0, str(REPO / "analysis" / "trends"))
import harness as h
import perkey as pk
import robust as r

sys.path.insert(0, str(Path(__file__).resolve().parent))
from keys_analysis import section_of

HERE = Path(__file__).resolve().parent
KEYS = HERE / "out"
OUT = HERE.parent / "site" / "data"
EXP = REPO / "research" / "experiments"
WEATHER = "origin/main:research/2026-10-23/weekly_findings/out/weather_augmented.csv"
FIRST, JUN8, LAST = date(2025, 11, 17), date(2026, 6, 8), date(2026, 9, 25)
EXTRA_WEATHER = (
    Path(__file__).resolve().parent / "data" / "thermopro_after_2026-06-08.csv"
)
DELIVERED, EXCLUDED = date(2025, 9, 16), date(2025, 11, 24)
# recordings outside the 15 sessions, from the session folders and the tuning and tech log
LONG_PROTOCOL = ("2025-11-03", "2025-12-08", "2026-11-17")
TRIALS = (
    "2025-09-26",
    "2025-09-29",
    "2025-10-10",
    "2025-10-19",
    "2025-10-20",
    "2025-10-21",
    "2025-11-10",
)
# key counter readings (experiment 001's names) and their dates
COUNTER_READINGS = {
    "xl251021": "2025-10-21",
    "xl251114": "2025-11-14",
    "xl251208": "2025-12-08",
    "pdf260330": "2026-03-30",
    "xl260413": "2026-04-13",
    "xl260427": "2026-04-27",
    "x260511": "2026-05-11",
    "x260608": "2026-06-08",
}


def pct(x) -> float:
    return float(100.0 * np.expm1(float(x) / 100.0))


def est(theta, lo, hi) -> dict:
    v, a, b = pct(theta), pct(lo), pct(hi)
    return {
        "value": round(v, 3),
        "ci_lo": round(a, 3),
        "ci_hi": round(b, 3),
        "pm": round((b - a) / 2, 3),
    }


def d(s) -> date:
    return date.fromisoformat(str(s)[:10])


def effects() -> pd.DataFrame:
    return pd.read_csv(EXP / "020-robustness-subsets-g4" / "effects_020.csv")


def effect(fx, subset, feature, estimand, date_set="full"):
    row = fx[
        (fx.subset == subset)
        & (fx.feature == feature)
        & (fx.estimand == estimand)
        & (fx.date_set == date_set)
    ]
    assert len(row) == 1, (subset, feature, estimand, date_set)
    row = row.iloc[0]
    return est(row.theta, row.ci_lo, row.ci_hi)


def findings(fx) -> dict:
    ring = json.loads((KEYS / "ring_time_check.json").read_text())
    every = ring["every_fit"]
    return {
        "D1": effect(fx, "pooled", "fixed_hl1", "D1"),
        "B1": effect(fx, "pooled", "sc_rel", "B1"),
        "B2": effect(fx, "pooled", "sc_rel", "B2"),
        "B1_drop_first": effect(fx, "pooled", "sc_rel", "B1", "drop_first"),
        "B1_drop_last": effect(fx, "pooled", "sc_rel", "B1", "drop_last"),
        "D1_drop_last": effect(fx, "pooled", "fixed_hl1", "D1", "drop_last"),
        "mic_resid_corr": mic_residual_corr(),
        "D1_tr1": effect(fx, "tr1", "fixed_hl1", "D1"),
        "D1_tr2": effect(fx, "tr2", "fixed_hl1", "D1"),
        # the contact pickups: the study's secondary check (tr4 has 10 usable sessions)
        "D1_tr3": effect(fx, "tr3", "fixed_hl1", "D1"),
        "D1_tr4": effect(fx, "tr4", "fixed_hl1", "D1"),
        **{f"B1_tr{i}": effect(fx, f"tr{i}", "sc_rel", "B1") for i in (1, 2, 3, 4)},
        # ring_time_check.py: the same estimate without dropping poor fits
        "D1_every_fit": est(every["theta"], every["ci_lo"], every["ci_hi"]),
        "low_bass_pass": ring["low_bass"]["pass_share"]
        | ring["low_bass"]["pass_by_loudness"],
        # experiment 020 jackknife range of D1 (REPORT.md R5 table), 100 x log
        "D1_jackknife": [round(pct(4.10), 3), round(pct(5.23), 3)],
        # experiment 010: test of "same brightness trend in every register",
        # on the study's five register bands (not the four string sections)
        "register_test_p": 0.001,
        # experiment 007, register-adjusted per-key dose-response; 100 x log per 10^4 notes
        "dose_response": {
            "fixed_hl1": est(-0.122, -5.14, 5.24) | {"label": "inconclusive"},
            "sc_rel": est(0.372, -0.735, 1.527) | {"label": "inconclusive"},
        },
    }


def mic_residual_corr() -> float:
    """Correlation between the two air mics' session-to-session wobbles in ring time.

    Each mic's session response (same pipeline as the pooled one) minus its own straight-line
    fit; near zero means the wobbles are unrelated, so averaging the mics cancels some of them.
    """
    import calendar_shapes as cs

    rows = r.load_rows_all()
    res = []
    for tr in ("tr1", "tr2"):
        sub_rows = [x for x in rows if x["track"] == tr]
        dates = sorted({x["date"] for x in sub_rows})
        a, _ = h.matrix(sub_rows, dates, "fixed_hl1", "fixed_ok1")
        y = r.responses100(h.Panel(a, cs.Times.from_dates(dates), "fixed_hl1", "full"))
        X = cs.Candidate("linear", "linear").design(cs.Times.from_dates(dates))
        res.append(y - X @ np.linalg.lstsq(X, y, rcond=None)[0])
    return round(float(np.corrcoef(res[0], res[1])[0, 1]), 3)


LONG_PACKET = REPO / "research" / "2026-11-17-long02" / "strikes_2026-11-17.csv.gz"
# the long protocol's first 3 s stand in for the short protocol's whole-note measurements
LONG_STANDIN = (
    ("decay", "fixed_hl1", "fixed_ok1", "cw_hl1", "cw_ok1"),
    ("bright", "sc_rel", None, "cw_sc_rel", None),
)


def extra_points(packet: Path = LONG_PACKET) -> list[dict]:
    """The 2026-11-17 long-protocol session as one point on the sessions' scale, outside the fits.

    Each held tone stands in for the automatic take's pedal-up first strike of the same key,
    loudness and microphone, measured over its first 3 s. Its value is compared with that
    note's middle value across the 15 sessions; the point is the same 20%-trimmed mean the
    sessions use. Returns [] when the results packet is not in this checkout.
    """
    from scipy.stats import trim_mean

    if not packet.exists():
        return []
    new = pd.read_csv(packet)
    new = new[
        (new.use == "main")
        & (new.kind == "long")
        & (new.pitch_ok == 1)
        & new.track.isin(["tr1", "tr2"])
    ]
    rows = h.load_rows()
    dates = sorted({x["date"] for x in rows})
    point = {"date": "2026-11-17", "kind": "long_protocol"}
    for name, col, ok, new_col, new_ok in LONG_STANDIN:
        a, ids = h.matrix(rows, dates, col, ok)
        keep = np.sum(np.isfinite(a), axis=0) >= 5
        ref = dict(
            zip([i for i, k in zip(ids, keep) if k], np.nanmedian(a[:, keep], axis=0))
        )
        sub = new if new_ok is None else new[new[new_ok] == 1]
        dev = []
        for x in sub.itertuples():
            key = (x.track, "auto", "short", x.note, str(x.vel), "0", "1")
            v = getattr(x, new_col)
            if key in ref and np.isfinite(v) and v > 0:
                dev.append(np.log(v) - ref[key])
        point[name] = round(pct(100.0 * trim_mean(dev, 0.2)), 3)
        point[f"n_{name}"] = len(dev)
    return [point]


def sessions(fx) -> dict:
    panels = h.build_panels()
    dp, bp = panels[("fixed_hl1", "full")], panels[("sc_rel", "full")]
    dates = [d(x) for x in dp.dates]
    assert len(dates) == 15 and dates[0] == FIRST and dates[-1] == LAST
    assert EXCLUDED not in dates
    days = np.array([(x - FIRST).days for x in dates], float)
    dy, by = r.responses100(dp), r.responses100(bp)
    lin, quad = np.polyfit(days, dy, 1), np.polyfit(days, by, 2)
    j = float((JUN8 - FIRST).days)
    D1, B1, B2 = (
        fx[(fx.subset == "pooled") & (fx.estimand == e) & (fx.date_set == "full")]
        .iloc[0]
        .theta
        for e in ("D1", "B1", "B2")
    )
    assert abs(lin[0] * days[-1] - D1) < 0.01
    assert abs(np.polyval(quad, j) - np.polyval(quad, 0) - B1) < 0.01
    assert abs(np.polyval(quad, days[-1]) - np.polyval(quad, j) - B2) < 0.01
    grid = np.arange(0, days[-1] + 1, 7.0)
    if grid[-1] != days[-1]:
        grid = np.r_[grid, days[-1]]

    def iso(n):
        return (FIRST + timedelta(days=int(n))).isoformat()

    return {
        "sessions": [
            {
                "date": x.isoformat(),
                "decay": round(pct(a), 3),
                "bright": round(pct(b), 3),
            }
            for x, a, b in zip(dates, dy, by)
        ],
        "extra": extra_points(),
        "fits": {
            "decay": [[iso(g), round(pct(np.polyval(lin, g)), 3)] for g in grid],
            "bright": [[iso(g), round(pct(np.polyval(quad, g)), 3)] for g in grid],
        },
        "timeline": {
            "delivered": DELIVERED.isoformat(),
            "excluded": EXCLUDED.isoformat(),
            "jamcorder": ["2025-09-17", "2026-10-01"],
            "jamcorder_days": jamcorder_days(),
            "summer_gap": [JUN8.isoformat(), LAST.isoformat()],
            "long": list(LONG_PROTOCOL),
            "trials": list(TRIALS),
        },
        "counts": counts(dates),
    }


def counts(dates) -> dict:
    keep = {x.isoformat() for x in dates}
    with gzip.open(h.STRIKES, "rt") as f:
        df = pd.read_csv(f, usecols=["date", "take", "idx", "track"])
    df = df[df.date.isin(keep)]
    strikes = len(df.drop_duplicates(["date", "take", "idx"]))
    return {
        "sessions": len(dates),
        "notes": int(strikes),
        "mics": int(df.track.nunique()),
        "measurements": len(df),
        "jamcorder_days": len(jamcorder_days()),
    }


def jamcorder_days() -> list:
    """Days with a play-log file (listed from the raw Jamcorder folder on dysso-2)."""
    return (KEYS / "jamcorder_days.txt").read_text().split()


def use() -> dict:
    """The two counts of playing: the Jamcorder play log at each session, and every reading
    of the piano's own key counter. The counter loses whole playing sessions
    (counter_check.py), so the correlation with time uses the log."""
    axes = pd.read_csv(EXP / "003-use-axis-audit-primary-u" / "session_axes.csv")
    axes = axes[axes.accepted]
    meta = pd.read_csv(
        EXP / "001-use-axis-jamcorder-validation" / "odometer_meta.csv"
    ).set_index("source")
    check = json.loads((KEYS / "counter_check.json").read_text())

    def corr(x) -> float:
        return round(float(np.corrcoef(x.t_days, x.U_jam)[0, 1]), 3)

    return {
        "sessions": [
            {"date": str(x)[:10], "log": int(n)} for x, n in zip(axes.date, axes.U_jam)
        ],
        "counter": [
            {"date": day, "plays": int(meta.play_sum[src])}
            for src, day in COUNTER_READINGS.items()
        ],
        "corr": corr(axes),
        # the one late session is where playing and time come apart
        "corr_no_last": corr(axes[:-1]),
        "april": check["april"],
        "early_unlogged": check["early_unlogged"],
    }


def humidity(extra: Path = EXTRA_WEATHER) -> dict:
    txt = subprocess.run(
        ["git", "show", WEATHER], cwd=REPO, capture_output=True, text=True, check=True
    ).stdout
    w = pd.read_csv(StringIO(txt), parse_dates=["ts"]).dropna(subset=["rh"])
    assert w.ts.max().date() == JUN8
    # sensor exports downloaded after the committed table was built (Jun 8 to Nov 15, 2026)
    if extra.exists():
        more = pd.read_csv(extra, parse_dates=["ts"]).dropna(subset=["rh"])
        w = pd.concat([w, more]).drop_duplicates("ts")
    w = w.sort_values("ts")
    # share of days from the first to the last session with no reading
    study = pd.date_range(FIRST, LAST, freq="D").date
    have = set(w.ts.dt.date)
    missing = sum(1 for x in study if x not in have) / len(study)
    return {
        "readings": [
            [t.strftime("%Y-%m-%dT%H:%M"), round(float(v), 1)]
            for t, v in zip(w.ts, w.rh)
        ],
        "last_reading": w.ts.max().date().isoformat(),
        "missing_share": round(missing, 3),
        "missing_window": [FIRST.isoformat(), LAST.isoformat()],
    }


def wander() -> list:
    w = pd.read_csv(REPO / "graphs" / "data" / "within_vs_across.csv")
    w = w[w.metric == "cw_hl1"].set_index("source")
    labels = {
        "repeat": "Same notes replayed, Jun 8",
        "fs": "False start vs. full take",
        "ampm": "Morning vs. afternoon, Dec 8",
    }
    return [
        {
            "key": k,
            "label": lab,
            "within": round(float(w.loc[k, "within_med"]), 2),
            "across": round(float(w.loc[k, "across_med"]), 2),
            "n_series": int(w.loc[k, "n_series"]),
        }
        for k, lab in labels.items()
    ]


def sections() -> list:
    s = pd.read_csv(KEYS / "sections.csv")
    return [
        {
            "section": x.section,
            "lo_midi": int(x.lo_midi),
            "hi_midi": int(x.hi_midi),
            "lo_note": x.lo_note,
            "hi_note": x.hi_note,
            "wound": bool(x.wound),
            "feature": x.feature,
            "estimand": x.estimand,
            "date_set": x.date_set,
            "n_series": int(x.n_series),
            **est(x.theta, x.ci_lo, x.ci_hi),
        }
        for x in s.itertuples()
    ]


def perkey() -> list:
    k = pd.read_csv(KEYS / "perkey.csv")
    return [
        {
            "midi": int(x.midi),
            "note": x.note,
            "section": x.section,
            "feature": x.feature,
            "estimand": x.estimand,
            "n_dates": int(x.n_dates),
            "n_series": int(x.n_series),
            "plays": round(float(x.plays)),
            **est(x.theta, x.ci_lo, x.ci_hi),
        }
        for x in k.itertuples()
    ]


def perkey_sessions() -> dict:
    """Brightness of each key at each session vs. that key's typical value (percent)."""
    panel = pk.build_panel("sc_rel")
    return {
        "feature": "sc_rel",
        "dates": [str(x)[:10] for x in panel.dates],
        "keys": [int(k) for k in panel.keys],
        "values": [
            [round(pct(v), 2) if np.isfinite(v) else None for v in row]
            for row in panel.Y
        ],
    }


def key_use() -> dict:
    """Each key's running count of notes in the play log, from delivery to each session.

    Play-log note-ons plus the recording sessions' own strikes (experiment 005's U), on the
    play log's scale, not the key counter's. Delivery is added as the zero point.
    """
    u = pd.read_csv(EXP / "005-per-key-power" / "use_perkey.csv")
    dates = sorted(u.date.unique())
    keys = []
    for midi, k in u.groupby("key"):
        k = k.set_index("date").loc[dates]
        keys.append(
            {
                "midi": int(midi),
                "section": section_of(int(midi)),
                **{
                    name: [0] + [int(v) for v in k[col]]
                    for name, col in (
                        ("total", "U"),
                        ("human", "human"),
                        ("protocol", "protocol"),
                    )
                },
            }
        )
    return {"dates": [DELIVERED.isoformat(), *dates], "keys": keys}


WANDER_NOTES = ("C#4", "F5", "A6")


def wander_notes() -> dict:
    """Ring time of a few notes at each session vs. the same note struck six times on Jun 8.

    Common-window ring time (cw_hl1: from the peak for at most 3 s), so the long repeat strikes
    compare with the 3 s session strikes. Velocity 64, first strike with the pedal up, the two air
    mics averaged (geometric mean). Each note is shown in percent vs. its middle value across the
    15 sessions.
    """
    import csv as _csv
    import gzip as _gz

    with _gz.open(h.STRIKES, "rt") as fh:
        rows = [
            row
            for row in _csv.DictReader(fh)
            if row["note"] in WANDER_NOTES
            and row["vel"] == "64"
            and row["track"] in ("tr1", "tr2")
            and row["pitch_ok"] == "1"
            and row["date"] != EXCLUDED.isoformat()
            and row["cw_hl1"] not in ("", "nan")
        ]

    def gm(vals):
        return float(np.exp(np.mean(np.log(vals))))

    out = []
    for note in WANDER_NOTES:
        auto = {}
        for row in rows:
            if (
                row["note"] == note
                and row["role"] == "auto"
                and row["kind"] == "short"
                and row["strike"] == "1"
            ):
                auto.setdefault(row["date"], []).append(float(row["cw_hl1"]))
        per_date = {d: gm(v) for d, v in auto.items() if len(v) == 2}
        ref = float(np.median(list(per_date.values())))
        rep = {}
        for row in rows:
            if (
                row["note"] == note
                and row["date"] == JUN8.isoformat()
                and (
                    row["role"] == "repeat"
                    or (
                        row["role"] == "auto"
                        and row["kind"] == "short"
                        and row["strike"] == "1"
                    )
                )
            ):
                rep.setdefault((row["role"], row["idx"]), {})[row["track"]] = float(
                    row["cw_hl1"]
                )
        same_day = [gm(list(v.values())) for v in rep.values() if len(v) == 2]
        out.append(
            {
                "note": note,
                "sessions": [
                    {"date": d, "value": round(100 * (v / ref - 1), 3)}
                    for d, v in sorted(per_date.items())
                ],
                "same_day_date": JUN8.isoformat(),
                "same_day": [round(100 * (v / ref - 1), 3) for v in same_day],
            }
        )
    return {"notes": out, "metric": "cw_hl1", "velocity": 64}


def build() -> dict:
    fx = effects()
    return {
        "findings": findings(fx),
        "sessions": sessions(fx),
        "sections": sections(),
        "perkey": perkey(),
        "perkey_sessions": perkey_sessions(),
        "use": use(),
        "key_use": key_use(),
        "humidity": humidity(),
        "wander": wander(),
        "wander_notes": wander_notes(),
    }


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    for name, obj in build().items():
        p = OUT / f"{name}.json"
        p.write_text(json.dumps(obj, separators=(",", ":")), encoding="utf-8")
        print(f"{p.name}  {p.stat().st_size / 1024:.1f} KB")


if __name__ == "__main__":
    main()
