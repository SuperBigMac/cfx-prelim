"""Tests for counter_check (synthetic counts, plus the committed result)."""

import json
import sys
from pathlib import Path

import numpy as np
import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import counter_check as cc


@pytest.fixture
def counts():
    return np.random.default_rng(1).poisson(40, size=(8, 86)).astype(float)


def test_finds_the_sessions_a_counter_kept(counts):
    w, chi2 = cc.fit_sessions(counts, counts[2] + counts[5])
    assert w == pytest.approx([0, 0, 1, 0, 0, 1, 0, 0], abs=1e-6)
    assert chi2 < 1e-6


def test_random_undercounting_does_not_fit(counts):
    thinned = np.random.default_rng(2).binomial(counts.sum(0).astype(int), 0.4)
    assert cc.fit_sessions(counts, thinned.astype(float))[1] > 10


def test_sessions_split_at_long_pauses():
    minutes = np.array([0, 5, 24, 50, 51])
    t = np.datetime64("2026-04-21T10:00") + minutes.astype("timedelta64[m]")
    assert cc.session_ids(t).tolist() == [0, 0, 0, 1, 1]


def test_committed_result():
    r = json.loads((cc.OUT / "counter_check.json").read_text())
    by = {i["start"]: i for i in r["intervals"]}
    for start in ("2025-10-21", "2025-11-14", "2026-04-13", "2026-04-27"):
        assert by[start]["median_abs_err"] < 1
        assert by[start]["chi2"] < 1
    assert r["april"]["counter_gain"] == 25104
    assert abs(r["april"]["log_21_22"] / 25104 - 1) < 0.01
    assert r["early_unlogged"] == 39423 - 3463
