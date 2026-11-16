"""Tests for keys_analysis. Run from the cfx-disklavier root with its venv:

.venv/bin/python -m pytest /path/to/cfx-prelim/analysis/tests -q
"""

import sys
from pathlib import Path

import numpy as np
import pandas as pd
import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import keys_analysis as ka


def test_section_bounds():
    got = [ka.section_of(m) for m in (21, 40, 41, 73, 74, 91, 92, 108)]
    assert (
        got == ["bass", "bass", "tenor", "tenor"] + ["low_treble"] * 2 + ["treble"] * 2
    )


def test_section_of_rejects_off_keyboard():
    with pytest.raises(ValueError):
        ka.section_of(20)


def test_estimate_reproduces_020_bass_register():
    fx = pd.read_csv(ka.EXP / "020-robustness-subsets-g4" / "effects_020.csv")
    row = fx[
        (fx.subset == "bass")
        & (fx.feature == "sc_rel")
        & (fx.estimand == "B1")
        & (fx.date_set == "full")
    ].iloc[0]
    y, dates, _ = ka.register_responses("bass", "sc_rel")
    got = ka.estimate(y, dates, "sc_rel", "B1", np.random.SeedSequence(0))
    assert abs(got["theta"] - row.theta) < 1e-9


@pytest.fixture(scope="module")
def sections():
    return ka.section_effects()


@pytest.fixture(scope="module")
def perkey():
    return ka.perkey_effects()


def test_sections_table(sections):
    assert sorted(sections.section.unique()) == sorted(s[0] for s in ka.SECTIONS)
    assert set(zip(sections.feature, sections.estimand)) == {
        ("fixed_hl1", "D1"),
        ("sc_rel", "B1"),
        ("sc_rel", "B2"),
    }
    ok = (sections.ci_lo <= sections.theta) & (sections.theta <= sections.ci_hi)
    assert ok.all()


def test_sections_series_sum_to_pooled(sections):
    full = sections[sections.date_set == "full"]
    for f, g in full[full.estimand.isin(["D1", "B1"])].groupby("feature"):
        assert g.n_series.sum() == ka.pooled_series_count(f)


def test_perkey_table(perkey):
    assert set(perkey.feature) == {"fixed_hl1", "sc_rel"}
    assert perkey.midi.between(21, 108).all()
    assert perkey.groupby("feature").midi.apply(lambda s: s.is_unique).all()
    assert ((perkey.ci_lo <= perkey.theta) & (perkey.theta <= perkey.ci_hi)).all()
    assert (perkey.n_dates >= 8).all()
    assert (perkey.plays > 0).all()


def test_sections_without_first_session(sections):
    df = sections[
        (sections.date_set == "drop_first") & (sections.estimand == "B1")
    ].set_index("section")
    pct = lambda v: 100 * np.expm1(v / 100)
    assert (
        round(float(pct(df.loc["bass", "theta"])), 1) > 0
        and float(pct(df.loc["bass", "ci_lo"])) > 0
    )
    assert float(pct(df.loc["treble", "ci_hi"])) < 0.5
    assert set(sections.date_set) == {"full", "drop_first"}
    assert (df.n_dates == 14).all()
