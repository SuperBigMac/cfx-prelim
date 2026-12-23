"""Tests for export_site_data. Run from the cfx-disklavier root with its venv."""

import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import export_site_data as ex


@pytest.fixture(scope="module")
def data():
    return ex.build()


def test_headline_values_match_poster(data):
    f = data["findings"]
    assert [round(f[k]["value"], 1) for k in ("D1", "B1", "B2")] == [4.7, 1.7, -0.2]
    assert [round(f[k]["pm"], 1) for k in ("D1", "B1", "B2")] == [2.2, 0.9, 1.9]
    assert [round(f[k]["pm"], 1) for k in ("D1_tr1", "D1_tr2")] == [8.5, 4.1]


def test_sessions(data):
    s = data["sessions"]["sessions"]
    dates = [x["date"] for x in s]
    assert len(dates) == 15 and dates[0] == "2025-11-17" and dates[-1] == "2026-09-25"
    assert "2025-11-24" not in dates
    assert data["sessions"]["counts"]["sessions"] == 15


def test_counts_match_poster(data):
    c = data["sessions"]["counts"]
    assert round(c["notes"], -2) == 9100 and c["mics"] == 4
    assert c["measurements"] >= 36000


def test_sections_and_keys(data):
    sec = data["sections"]
    assert {x["section"] for x in sec} == {"bass", "tenor", "low_treble", "treble"}
    assert len(sec) == 4 * 3 * 2
    assert all(x["wound"] for x in sec if x["section"] == "bass")
    keys = data["perkey"]
    assert {x["feature"] for x in keys} == {"fixed_hl1", "sc_rel"}


def test_use_and_humidity(data):
    assert data["use"]["corr"] == pytest.approx(0.940, abs=0.001)
    hum = data["humidity"]
    assert hum["last_reading"] == "2026-11-15"
    assert hum["missing_share"] == pytest.approx(0.310, abs=0.002)
    ts = [t for t, _ in hum["readings"]]
    assert len(ts) == 598
    assert ts == sorted(set(ts))


def test_humidity_without_new_exports(tmp_path):
    hum = ex.humidity(tmp_path / "absent.csv")
    assert hum["last_reading"] == "2026-06-08"
    assert len(hum["readings"]) == 456
    assert 0.40 <= hum["missing_share"] <= 0.55


def test_files_small(tmp_path, monkeypatch):
    monkeypatch.setattr(ex, "OUT", tmp_path)
    ex.main()
    for p in tmp_path.glob("*.json"):
        assert p.stat().st_size < 200 * 1024, p.name


def test_perkey_sessions(data):
    m = data["perkey_sessions"]
    assert m["feature"] == "sc_rel"
    assert len(m["dates"]) == 15 and m["dates"][0] == "2025-11-17"
    assert 80 <= len(m["keys"]) <= 88
    assert len(m["values"]) == len(m["keys"])
    assert all(len(row) == 15 for row in m["values"])
    flat = [v for row in m["values"] for v in row if v is not None]
    assert len(flat) > 0.9 * 15 * len(m["keys"])


def test_wander_notes(data):
    w = data["wander_notes"]
    assert [n["note"] for n in w["notes"]] == ["C#4", "F5", "A6"]
    for n in w["notes"]:
        assert len(n["sessions"]) == 15
        assert len(n["same_day"]) == 6
        assert n["same_day_date"] == "2026-06-08"
        # the middle session is the reference, so the session values straddle 0
        vals = sorted(s["value"] for s in n["sessions"])
        assert abs(vals[7]) < 1e-6


def test_drop_last_rise(data):
    # the rise to June barely depends on the one post-summer session
    assert round(data["findings"]["B1_drop_last"]["value"], 2) == 1.78


def test_review_numbers(data):
    f = data["findings"]
    assert round(f["D1_drop_last"]["value"], 1) == 5.4
    assert -0.3 < f["mic_resid_corr"] < 0.1
    assert data["use"]["corr_no_last"] == pytest.approx(0.969, abs=0.001)
    days = data["sessions"]["timeline"]["jamcorder_days"]
    assert len(days) == data["sessions"]["counts"]["jamcorder_days"] == 132
    assert days[0] == "2025-09-17" and days[-1] == "2026-10-01"
    bass = [
        s
        for s in data["sections"]
        if s["section"] == "bass"
        and s["estimand"] == "B1"
        and s["date_set"] == "drop_first"
    ]
    assert len(bass) == 1 and bass[0]["ci_lo"] > 0


def test_key_use(data):
    import keys_analysis as ka

    u = data["key_use"]
    d = u["dates"]
    assert len(d) == 16
    assert d[0] == "2025-09-16" and d[1] == "2025-11-17" and d[-1] == "2026-09-25"
    keys = u["keys"]
    assert [k["midi"] for k in keys] == list(range(21, 109))
    for k in keys:
        assert k["section"] == ka.section_of(k["midi"])
        assert len(k["total"]) == len(k["human"]) == len(k["protocol"]) == 16
        assert k["total"][0] == 0
        assert all(a <= b for a, b in zip(k["total"], k["total"][1:]))
        assert k["total"] == [h + p for h, p in zip(k["human"], k["protocol"])]
    assert sum(k["total"][-1] for k in keys) == 2824234
    assert max(keys, key=lambda k: k["total"][-1])["midi"] == 64


def test_long_protocol_point_is_extra_not_a_session(data):
    s = data["sessions"]
    assert len(s["sessions"]) == 15 and s["fits"]["decay"][-1][0] == "2026-09-25"
    (e,) = s["extra"]
    assert e["date"] == "2026-11-17" and e["kind"] == "long_protocol"
    assert round(e["decay"], 1) == -0.7 and round(e["bright"], 1) == 2.4
    assert e["n_decay"] == 376 and e["n_bright"] == 431


def test_extra_is_empty_without_the_results_packet(tmp_path):
    assert ex.extra_points(tmp_path / "missing.csv.gz") == []


def test_use_has_the_play_log_and_the_key_counter(data):
    u = data["use"]
    assert len(u["sessions"]) == 15
    assert all(set(s) == {"date", "log"} for s in u["sessions"])
    assert u["sessions"][0]["log"] == 191058 and u["sessions"][-1]["log"] == 2742479
    c = u["counter"]
    assert len(c) == 8
    assert c[0] == {"date": "2025-10-21", "plays": 39423}
    assert c[-1] == {"date": "2026-06-08", "plays": 471362}
    assert [r["plays"] for r in c] == sorted(r["plays"] for r in c)
    assert u["early_unlogged"] == 35960
    assert u["april"]["counter_gain"] == 25104


def test_every_microphone_is_reported(data):
    f = data["findings"]
    assert round(f["D1_tr3"]["value"], 1) == 2.0
    assert round(f["D1_tr4"]["value"], 1) == 4.1
    assert all(f[f"B1_tr{i}"]["ci_lo"] > 0 for i in (1, 2, 3, 4))


def test_ring_time_with_every_fit_kept(data):
    f = data["findings"]
    assert round(f["D1_every_fit"]["value"], 1) == 5.5
    assert f["low_bass_pass"]["1"] < 0.4
    assert f["low_bass_pass"]["4"] > 0.85


def test_timeline_lists_other_recordings(data):
    t = data["sessions"]["timeline"]
    assert t["long"] == ["2025-11-03", "2025-12-08", "2026-11-17"]
    assert t["trials"][0] == "2025-09-26" and "2025-10-21" in t["trials"]
    # none of the trial dates is one of the 15 sessions
    assert not set(t["trials"]) & {s["date"] for s in data["sessions"]["sessions"]}
