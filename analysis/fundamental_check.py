#!/usr/bin/env python
"""Does counting the bass fundamental only on quiet days move the brightness results?

The study's brightness (graphs/src/features.py::brightness) counts a partial only when it stands
>= 10 dB above the pre-onset noise, separately for each strike and microphone. The lowest bass
fundamentals are weak, so on noisier days they drop out, which raises that strike's centroid.
This script recomputes brightness for every bass strike (MIDI 21-40) three ways:
  rule     the published rule (must reproduce the table's sc_rel: validation gate)
  no_k1    the fundamental never counted
  with_k1  the fundamental always counted (noise-subtracted amplitude)
and re-estimates the brightness rise B1 (Nov 17 -> Jun 8, the study's quadratic leader, wild
bootstrap-t 95%) for the bass section and for the whole piano with each version.

Run on dysso-2 from the cfx-disklavier root with its venv:
    CFX_DRIVE=/scratch/cfx .venv/bin/python /path/to/cfx-prelim/analysis/fundamental_check.py
June 8 has no raw audio, so every estimate (the original values included) uses the 14 dates
that do. Writes analysis/out/fundamental_check_strikes.csv and fundamental_check.json.
"""

import json
import math
import os
import sys
from pathlib import Path

import numpy as np
from scipy.signal import stft

REPO = Path(os.environ.get("CFX_REPO", Path.cwd())).resolve()
HERE = Path(__file__).resolve().parent
OUT = HERE / "out"
BASS = (21, 40)
NPER = 16384
GATE_DB = 10.0
SEED = 20261118
VERSIONS = ("original", "rule", "no_k1", "with_k1")


def partial_table(x, fs, on, held, f0, B):
    """[(k, amplitude, frequency, snr_db)] for every partial up to the brightness band, ungated."""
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
    out = []
    for k in range(1, 200):
        fp = k * f0 * math.sqrt(1 + B * k * k)
        if fp > fmax:
            break
        half = max(min(0.03 * fp, f0 / 4), f[1] - f[0])
        idx = np.flatnonzero(np.abs(f - fp) <= half)
        if idx.size == 0:
            continue
        j = idx[np.argmax(S[idx])]
        out.append(
            (k, float(Sc[j]), float(f[j]), 20 * math.log10(S[j] / (N[j] + 1e-15)))
        )
    return out


def centroids(table, f0) -> dict:
    """Centroid (in partial-rank units, sc_rel) under the three rules."""

    def sc(rows):
        rows = [(a, fr) for _, a, fr, _ in rows]
        if len(rows) < 2:
            return None
        A = np.array([a for a, _ in rows])
        F = np.array([fr for _, fr in rows])
        return float((A * F).sum() / A.sum() / f0) if A.sum() > 0 else None

    gated = [t for t in table if t[3] >= GATE_DB]
    k1 = [t for t in table if t[0] == 1]
    return {
        "rule": sc(gated),
        "no_k1": sc([t for t in gated if t[0] != 1]),
        "with_k1": sc([t for t in gated if t[0] != 1] + k1),
        "k1_in": any(t[0] == 1 for t in gated),
        "k1_snr": k1[0][3] if k1 else None,
    }


# ----------------------------------------------------------------------------- stage 1: audio
def stage1(rows):
    import soundfile as sf

    sys.path.insert(0, str(REPO / "graphs" / "src"))
    import sessions as S

    sys.path.insert(0, str(HERE))
    from spectra import read_segment

    out = []
    for i, r in enumerate(rows):
        sess = S.BY_DATE[r["date"]]
        take = next((t for t in sess.takes if int(t.num) == int(r["take"])), None)
        if take is None:
            continue
        paths = S.take_wavs(sess, take, r["track"])
        if not all(p.exists() for p in paths):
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
        tab = partial_table(x, fs, on_local, held, f0, B)
        if not tab:
            continue
        c = centroids(tab, f0)
        out.append(
            {
                **{
                    k: r[k]
                    for k in (
                        "date",
                        "take",
                        "idx",
                        "track",
                        "note",
                        "midi",
                        "vel",
                        "kind",
                        "pedal",
                        "strike",
                        "sc_rel",
                    )
                },
                **c,
            }
        )
        if i % 500 == 0:
            print(f"  {i}/{len(rows)}", flush=True)
    return out


# ----------------------------------------------------------------------------- stage 2: estimates
def stage2(all_rows, strikes):
    import keys_analysis as ka

    key = lambda r: (r["date"], r["take"], r["idx"], r["track"])
    by = {key(s): s for s in strikes}
    dates_audio = sorted({s["date"] for s in strikes})
    base = [
        r
        for r in all_rows
        if r["track"] in ("tr1", "tr2") and r["date"] in set(dates_audio)
    ]
    res = {"dates": dates_audio, "estimates": {}}
    for vi, version in enumerate(VERSIONS):
        rows = []
        for r in base:
            m = int(r["midi"])
            if BASS[0] <= m <= BASS[1]:
                s = by.get(key(r))
                if version == "original":
                    if s is None:
                        continue  # same strikes in every version
                    rows.append(r)
                    continue
                if s is None or s[version] is None:
                    continue
                rows.append({**r, "sc_rel": repr(s[version])})
            else:
                rows.append(r)
        for scope, pred in (
            ("bass", lambda r: BASS[0] <= int(r["midi"]) <= BASS[1]),
            ("pooled", lambda r: True),
        ):
            y, dates, n_series = ka._responses(rows, pred, "sc_rel")
            e = ka.estimate(
                y, dates, "sc_rel", "B1", np.random.SeedSequence([SEED, vi])
            )
            pct = lambda v: 100 * math.expm1(v / 100)
            res["estimates"][f"{scope}:{version}"] = {
                "B1_pct": round(pct(e["theta"]), 3),
                "ci_pct": [round(pct(e["ci_lo"]), 3), round(pct(e["ci_hi"]), 3)],
                "n_dates": e["n_dates"],
                "n_series": n_series,
            }
    return res


def main() -> None:
    sys.path.insert(0, str(REPO / "analysis" / "trends"))
    sys.path.insert(0, str(HERE))
    import robust as rb

    all_rows = rb.load_rows_all()
    bass = [
        r
        for r in all_rows
        if r["track"] in ("tr1", "tr2") and BASS[0] <= int(r["midi"]) <= BASS[1]
    ]
    print(f"bass strikes: {len(bass)}", flush=True)
    strikes = stage1(bass)
    OUT.mkdir(exist_ok=True)
    import csv

    with open(OUT / "fundamental_check_strikes.csv", "w", newline="") as fh:
        w = csv.DictWriter(fh, fieldnames=list(strikes[0]))
        w.writeheader()
        w.writerows(strikes)

    rel = [
        abs(s["rule"] / float(s["sc_rel"]) - 1)
        for s in strikes
        if s["rule"] and s["sc_rel"]
    ]
    gate = {
        "median_rel_diff": float(np.median(rel)),
        "p95_rel_diff": float(np.percentile(rel, 95)),
        "n": len(rel),
    }
    print("validation:", gate, flush=True)
    summary = {"validation": gate}
    if gate["median_rel_diff"] >= 0.005:
        summary["stopped"] = "rule does not reproduce the table's sc_rel"
    else:
        excl = {}
        for s in strikes:
            d = excl.setdefault((s["date"], s["track"]), [0, 0])
            d[0] += 0 if s["k1_in"] else 1
            d[1] += 1
        summary["k1_excluded_share"] = {
            f"{d} {t}": round(a / b, 3) for (d, t), (a, b) in sorted(excl.items())
        }
        summary.update(stage2(all_rows, strikes))
    (OUT / "fundamental_check.json").write_text(json.dumps(summary, indent=1))
    print(json.dumps(summary.get("estimates", summary), indent=1))


if __name__ == "__main__":
    main()
