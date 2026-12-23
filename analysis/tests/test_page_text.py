"""The page's wording: facts readers asked about stay, and withdrawn claims stay out."""

import html
import re
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[2]
PAGE = (ROOT / "index.html").read_text(encoding="utf-8")
TEXT = " ".join(html.unescape(re.sub(r"<[^>]+>", "", PAGE)).split())


@pytest.mark.parametrize(
    "phrase",
    [
        "point upward",
        "The study's planned test",
        "The formal test",
        "couldn't rule out one as large as the trend",
        "about 6 times the key counter's count",
        "failed our checks",
        "the Jamcorder play log counts more",
        "aren't used yet",
        "are simply very quiet",
        "catching everything",
        "not used in these results",
        "haven't analysed it yet",
        "press Play",
        "Press Play",
    ],
)
def test_withdrawn_wording_is_gone(phrase):
    assert phrase not in TEXT


@pytest.mark.parametrize(
    "phrase",
    [
        "for the same microphones in the same positions",
        "held for 3 seconds, with about 2 seconds of silence",
        "soft pedal",
        "chords",
        "Recordings we can compare start on November 17",
        "at the factory",
        "misses whole stretches of playing",
        "coupled",
        "with every fit kept",
        "The likelier reason",
        "On October 21 the key counter already read",
        "Both lines count notes played by hand",
        "a typical key",
    ],
)
def test_asked_for_facts_are_there(phrase):
    assert phrase in TEXT


def test_key_use_figure_comes_before_the_dose_step():
    assert PAGE.index('data-chart="key_use"') < PAGE.index('data-step="plays"')


def button_labels(name):
    js = (ROOT / "site" / "js" / "charts" / f"{name}.js").read_text(encoding="utf-8")
    return '"Play"' in js, '"Step through"' in js


def test_only_the_chart_with_sound_says_play():
    assert button_labels("spectra") == (True, False)
    assert button_labels("key_use") == (False, True)


def test_the_page_says_what_the_clips_are():
    assert "hear each session's recording" in TEXT
    assert "there is no sound" not in TEXT
