"""Tests for fundamental_check (synthetic partial tables; no audio)."""

import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import fundamental_check as fc

F0 = 55.0


def table(snr1):
    # (k, amplitude, frequency, snr_db): fundamental weak, partial 2 strong
    return [
        (1, 0.1, F0, snr1),
        (2, 1.0, 2 * F0, 30.0),
        (3, 0.6, 3 * F0, 28.0),
        (4, 0.3, 4 * F0, 20.0),
    ]


def test_gate_excludes_quiet_fundamental():
    c = fc.centroids(table(6.0), F0)
    assert not c["k1_in"]
    assert c["rule"] == pytest.approx(c["no_k1"])
    assert c["with_k1"] < c["rule"]


def test_gate_keeps_loud_fundamental():
    c = fc.centroids(table(20.0), F0)
    assert c["k1_in"]
    assert c["rule"] == pytest.approx(c["with_k1"])
    assert c["no_k1"] > c["rule"]


def test_noise_level_never_changes_fixed_versions():
    a = fc.centroids(table(6.0), F0)
    b = fc.centroids(table(20.0), F0)
    assert a["no_k1"] == pytest.approx(b["no_k1"])
    assert a["with_k1"] == pytest.approx(b["with_k1"])


def test_too_few_partials_gives_none():
    c = fc.centroids([(1, 0.1, F0, 20.0)], F0)
    assert c["rule"] is None
