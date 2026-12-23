"""Tests for the committed ring_time_check result. Run from the cfx-disklavier root."""

import json
import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import ring_time_check as rt


@pytest.fixture(scope="module")
def r():
    return json.loads((rt.OUT / "ring_time_check.json").read_text())


def test_low_bass_fails_on_the_fundamental_not_on_its_overtones(r):
    p = r["low_bass"]["pass_share"]
    assert p["1"] < 0.4 and p["4"] > 0.85


def test_failed_low_notes_have_a_weaker_fundamental(r):
    # same keys on both sides, so pitch is not mixed in
    b = r["low_bass"]["fundamental_db"]
    assert b["failed"] < b["passed"] - 3


def test_loud_low_notes_pass_far_more_often_than_soft_ones(r):
    s = r["low_bass"]["pass_by_loudness"]
    assert s["soft"] == pytest.approx(0.108, abs=0.001)
    assert s["loud"] == pytest.approx(0.490, abs=0.001)
    assert s["soft"] < s["medium"] < s["loud"]


def test_study_estimate_is_reproduced_and_every_fit_also_rises(r):
    assert rt.pct(r["gated"]["theta"]) == pytest.approx(4.73, abs=0.01)
    assert rt.pct(r["every_fit"]["theta"]) == pytest.approx(5.5, abs=0.1)
    assert r["every_fit"]["ci_lo"] > 0
