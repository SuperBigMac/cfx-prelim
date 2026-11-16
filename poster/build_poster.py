#!/usr/bin/env python
"""Build the CFX hallway poster (24 x 36 in) as one HTML page of SVG charts.

Run from the cfx-disklavier repo root with the repo venv:
    .venv/bin/python ../../cfx-prelim/poster/build_poster.py

It writes cfx_poster.html next to this script; render_poster.py makes the PDF and
make_site.py makes the site page (index.html at the repo root).

Reads committed tables only and fits nothing new: the plotted fits are the study's
leading models, and the script stops if they do not reproduce the reported effects.
"""

import subprocess
import sys
from datetime import date
from html import escape
from io import StringIO
from pathlib import Path

import numpy as np
import pandas as pd

REPO = Path.cwd()
sys.path.insert(0, str(REPO / "analysis" / "trends"))
import harness as h
import robust as r

OUT = Path(__file__).resolve().parent / "cfx_poster.html"
E = REPO / "research" / "experiments"

# ---- palette (validated with the dataviz palette script against white) -------------
INK, MUTED, RULE, FAINT = "#17212B", "#4F5B66", "#C9CFD4", "#EEF0F2"
BLUE, ORANGE, GREY = "#1F5F99", "#C2571A", "#9AA5AF"
PAPER = "#FFFFFF"
CHART = 25  # chart text size in px; 25 px = 18.75 pt on the 24 x 36 sheet


# ---- data --------------------------------------------------------------------------
def pct(x):
    """100 x log units to exact percent."""
    return 100.0 * (np.exp(np.asarray(x, dtype=float) / 100.0) - 1.0)


def d(s):
    return date.fromisoformat(str(s)[:10])


panels = h.build_panels()
decay_p, bright_p = panels[("fixed_hl1", "full")], panels[("sc_rel", "full")]
dates = [d(x) for x in decay_p.dates]
assert (
    len(dates) == 15
    and dates[0] == date(2025, 11, 17)
    and dates[-1] == date(2026, 9, 25)
)
assert date(2025, 11, 24) not in dates
days = np.array([(x - dates[0]).days for x in dates], float)
decay_y, bright_y = r.responses100(decay_p), r.responses100(bright_p)

fx = pd.read_csv(E / "020-robustness-subsets-g4" / "effects_020.csv")


def effect(subset, feature, estimand, date_set="full"):
    row = fx[
        (fx.subset == subset)
        & (fx.feature == feature)
        & (fx.estimand == estimand)
        & (fx.date_set == date_set)
    ]
    assert len(row) == 1, (subset, feature, estimand, date_set)
    return row.iloc[0]


D1, B1, B2 = (
    effect("pooled", "fixed_hl1", "D1"),
    effect("pooled", "sc_rel", "B1"),
    effect("pooled", "sc_rel", "B2"),
)
lin = np.polyfit(days, decay_y, 1)
quad = np.polyfit(days, bright_y, 2)
jun8 = float((date(2026, 6, 8) - dates[0]).days)
assert abs(lin[0] * days[-1] - D1.theta) < 0.01, (lin[0] * days[-1], D1.theta)
assert abs(np.polyval(quad, jun8) - np.polyval(quad, 0) - B1.theta) < 0.01
assert abs(np.polyval(quad, days[-1]) - np.polyval(quad, jun8) - B2.theta) < 0.01
assert [round(float(pct(D1.theta)), 1), round(float(pct(B1.theta)), 1)] == [4.7, 1.7]

axes = pd.read_csv(E / "003-use-axis-audit-primary-u" / "session_axes.csv")
axes = axes[axes.accepted]
corr = np.corrcoef(axes.t_days, axes.U_primary)[0, 1]
assert round(corr, 2) == 0.96, corr

wva = pd.read_csv(REPO / "graphs" / "data" / "within_vs_across.csv")
wva = wva[wva.metric == "cw_hl1"].set_index("source")

weather = pd.read_csv(
    StringIO(
        subprocess.run(
            [
                "git",
                "show",
                "origin/main:research/2026-10-23/weekly_findings/out/weather_augmented.csv",
            ],
            capture_output=True,
            text=True,
            check=True,
        ).stdout
    ),
    parse_dates=["ts"],
)
weather = weather.dropna(subset=["rh"]).sort_values("ts")
assert weather.ts.max().date() == date(2026, 6, 8)


# ---- svg helpers -------------------------------------------------------------------
class Svg:
    def __init__(self, w, h, label):
        self.w, self.h, self.label, self.parts = w, h, label, []

    def text(self, x, y, s, size=CHART, anchor="start", fill=MUTED, weight=400):
        self.parts.append(
            f'<text x="{x:.1f}" y="{y:.1f}" font-size="{size}" text-anchor="{anchor}" '
            f'fill="{fill}" font-weight="{weight}">{escape(s)}</text>'
        )

    def line(self, x1, y1, x2, y2, stroke=RULE, width=2, dash=None):
        extra = f' stroke-dasharray="{dash}"' if dash else ""
        self.parts.append(
            f'<line x1="{x1:.1f}" y1="{y1:.1f}" x2="{x2:.1f}" y2="{y2:.1f}" stroke="{stroke}" '
            f'stroke-width="{width}" stroke-linecap="round"{extra}/>'
        )

    def path(self, pts, stroke=BLUE, width=4, dash=None):
        dd = "M" + " L".join(f"{x:.1f} {y:.1f}" for x, y in pts)
        extra = f' stroke-dasharray="{dash}"' if dash else ""
        self.parts.append(
            f'<path d="{dd}" fill="none" stroke="{stroke}" stroke-width="{width}" '
            f'stroke-linejoin="round" stroke-linecap="round"{extra}/>'
        )

    def dot(self, x, y, rad=9, fill=BLUE, stroke=PAPER, sw=3):
        self.parts.append(
            f'<circle cx="{x:.1f}" cy="{y:.1f}" r="{rad}" fill="{fill}" stroke="{stroke}" stroke-width="{sw}"/>'
        )

    def rect(self, x, y, w, ht, fill=FAINT, rx=0, stroke="none", sw=0):
        self.parts.append(
            f'<rect x="{x:.1f}" y="{y:.1f}" width="{max(w, 0):.1f}" height="{ht:.1f}" rx="{rx}" '
            f'fill="{fill}" stroke="{stroke}" stroke-width="{sw}"/>'
        )

    def render(self):
        return (
            f'<svg viewBox="0 0 {self.w} {self.h}" width="{self.w}" height="{self.h}" role="img" '
            f'aria-label="{escape(self.label)}">' + "".join(self.parts) + "</svg>"
        )


def MINUS(t):
    return t.replace("-", "\u2212")


def ci(row):
    """CI half-width in exact percent, as '(\u00b12.2%, 95% CI)'; non-breaking inside."""
    half = (float(pct(row.ci_hi)) - float(pct(row.ci_lo))) / 2
    return f"(\u00b1{half:.1f}%,\u00a095%\u00a0CI)"


def val(row):
    return MINUS(f"{float(pct(row.theta)):+.1f}%")


def pm(row):
    return f"{val(row)}\u00a0{ci(row)}"


MONTHS = [
    "Jan",
    "Feb",
    "Mar",
    "Apr",
    "May",
    "Jun",
    "Jul",
    "Aug",
    "Sep",
    "Oct",
    "Nov",
    "Dec",
]


def time_scale(start, end, left, right):
    span = (end - start).days

    def f(day):
        return left + (day - start).days / span * (right - left)

    return f


def month_ticks(svg, xs, start, end, base, every=2):
    y, m, i = start.year, start.month, 0
    while date(y, m, 1) <= end:
        tick = date(y, m, 1)
        if tick >= start and i % every == 0:
            px = xs(tick)
            svg.line(px, base, px, base + 8, MUTED, 2)
            label = MONTHS[m - 1] + (f" {y}" if m == 1 or i == 0 else "")
            svg.text(px, base + 38, label, anchor="middle")
        i += 1
        m += 1
        if m == 13:
            y, m = y + 1, 1


def trend_chart(y100, fit_y100, y_lo, y_hi, y_ticks, label, annotate):
    w, ht = 672, 440
    left, right, top, base = 66, w - 14, 14, ht - 50
    start, end = date(2025, 11, 1), date(2026, 10, 10)
    xs = time_scale(start, end, left, right)
    ys = lambda v: base - (v - y_lo) / (y_hi - y_lo) * (base - top)
    s = Svg(w, ht, label)
    for t in y_ticks:
        s.line(left, ys(t), right, ys(t), INK if t == 0 else FAINT, 2)
        s.text(left - 12, ys(t) + 9, f"{t:+d}%" if t else "0", anchor="end")
    month_ticks(s, xs, start, end, base)
    s.line(left, base, right, base, RULE, 2)
    grid = np.linspace(0, days[-1], 200)
    fy = pct(fit_y100(grid))
    day_dates = [date.fromordinal(dates[0].toordinal() + int(g)) for g in grid]
    solid = [(xs(a), ys(b)) for a, b, g in zip(day_dates, fy, grid) if g <= jun8]
    dashed = [(xs(a), ys(b)) for a, b, g in zip(day_dates, fy, grid) if g >= jun8]
    s.path(solid, BLUE, 5)
    s.path(dashed, BLUE, 4, dash="3 13")
    annotate(s, xs, ys)
    for day, val in zip(dates, pct(y100)):
        s.dot(xs(day), ys(val), 11, annotate.colors.get(day, INK))
    return s.render()


# ---- charts ------------------------------------------------------------------------
def chart_timeline():
    w, ht = 1392, 232
    left, right = 56, w - 16
    start, end = date(2025, 9, 1), date(2026, 10, 20)
    xs = time_scale(start, end, left, right)
    base = 176
    s = Svg(w, ht, "Timeline of recording sessions from September 2025 to October 2026")
    s.line(left, base, right, base, RULE, 2)
    month_ticks(s, xs, start, end, base + 10, every=2)
    s.rect(
        xs(date(2025, 9, 17)),
        64,
        xs(date(2026, 9, 30)) - xs(date(2025, 9, 17)),
        18,
        "#BCD2E6",
        4,
    )
    s.text(
        xs(date(2025, 11, 1)),
        54,
        "Jamcorder: day-to-day log of what people played",
        fill=INK,
        weight=500,
    )
    px = xs(date(2025, 9, 16))
    s.line(px, 8, px, base, INK, 2, dash="3 8")
    s.text(px + 12, 26, "Piano delivered Sep 16, 2025", fill=INK, weight=600)
    a, b = xs(date(2026, 6, 8)), xs(date(2026, 9, 25))
    s.text((a + b) / 2, base - 24, "3.5 months, no sessions", anchor="middle")
    for day in dates:
        s.dot(xs(day), base, 13, BLUE)
    s.dot(xs(date(2025, 11, 24)), base, 11, PAPER, ORANGE, 4)
    s.text(
        xs(date(2025, 11, 24)) - 18,
        base - 24,
        "Nov 24 excluded (setup anomaly)",
        fill=INK,
    )
    return s.render()


def annotate_decay(s, xs, ys):
    s.text(xs(date(2025, 11, 12)), ys(3.3), "Fitted rise, 10 months:", fill=MUTED)
    s.text(xs(date(2025, 11, 12)), ys(2.1), val(D1), size=46, fill=BLUE, weight=700)
    s.text(xs(date(2025, 11, 12)) + 132, ys(2.1), ci(D1), fill=INK)


annotate_decay.colors = {}


def annotate_bright(s, xs, ys):
    s.text(xs(date(2025, 11, 12)), ys(1.68), "Fitted rise, Nov to June:", fill=MUTED)
    s.text(xs(date(2025, 11, 12)), ys(1.08), val(B1), size=46, fill=BLUE, weight=700)
    s.text(xs(date(2025, 11, 12)) + 132, ys(1.08), ci(B1), fill=INK)
    s.text(
        xs(date(2025, 11, 6)),
        ys(-1.78),
        "First session carries much of the rise",
        fill=INK,
    )
    s.text(xs(date(2026, 10, 8)), ys(-0.3), "June to Sep:", anchor="end", fill=INK)
    s.text(
        xs(date(2026, 10, 8)),
        ys(-0.72),
        pm(B2) + ", unresolved",
        anchor="end",
        fill=INK,
    )


annotate_bright.colors = {date(2025, 11, 17): ORANGE, date(2026, 9, 25): ORANGE}


def white_positions():
    pos, x = {}, 0.0
    for m in range(21, 109):
        if m % 12 in (1, 3, 6, 8, 10):
            pos[m] = x - 0.5 + 0.0  # black key centred on the white-key boundary
        else:
            pos[m] = x
            x += 1
    return pos, x


def chart_register():
    w, ht = 672, 492
    left, right, top = 66, w - 14, 12
    base = 330
    y_lo, y_hi = -2.0, 8.0
    ys = lambda v: base - (v - y_lo) / (y_hi - y_lo) * (base - top)
    pos, n_white = white_positions()
    kw = (right - left) / n_white
    xpos = lambda white: left + white * kw
    s = Svg(
        w,
        ht,
        "Change in brightness from November to June by register, above an 88-key keyboard",
    )
    for t in [-2, 0, 2, 4, 6, 8]:
        s.line(left, ys(t), right, ys(t), INK if t == 0 else FAINT, 2)
        s.text(left - 12, ys(t) + 9, f"{t:+d}%" if t else "0", anchor="end")
    regs = [
        ("bass", ["Bass"], "A0–B2", 21, 47),
        ("low_mid", ["Low", "mid"], "C3–B3", 48, 59),
        ("mid", ["Mid"], "C4–B4", 60, 71),
        ("high_mid", ["High", "mid"], "C5–B5", 72, 83),
        ("treble", ["Treble"], "C6–C8", 84, 108),
    ]
    key_top, key_h = base + 14, 44
    for name, lines, rng, lo, hi in regs:
        a = xpos(pos[lo])
        b = xpos(pos[hi] + (1 if hi % 12 not in (1, 3, 6, 8, 10) else 0.5))
        mid = (a + b) / 2
        row = effect(name, "sc_rel", "B1")
        v, lo_ci, hi_ci = (
            float(pct(row.theta)),
            float(pct(row.ci_lo)),
            float(pct(row.ci_hi)),
        )
        clear = row.label == "confirmed"
        s.line(mid, ys(lo_ci), mid, ys(hi_ci), BLUE if clear else GREY, 5)
        if clear:
            s.dot(mid, ys(v), 14, BLUE)
        else:
            s.dot(mid, ys(v), 12, PAPER, GREY, 5)
        s.line(b, key_top - 8, b, key_top + key_h + 8, PAPER, 0)
        left_side = name in ("bass", "low_mid")
        s.text(
            mid + (-22 if left_side else 22),
            ys(v) + (36 if name == "treble" else 9),
            MINUS(f"{v:+.1f}%"),
            anchor="end" if left_side else "start",
            fill=INK,
            weight=700 if clear else 400,
        )
        for i, part in enumerate(lines):
            s.text(
                mid,
                key_top + key_h + 32 + i * 26,
                part,
                anchor="middle",
                fill=INK,
                weight=600,
            )
        s.text(mid, key_top + key_h + 32 + 2 * 26, rng, size=22, anchor="middle")
        s.line(a + 2, key_top + key_h + 6, b - 2, key_top + key_h + 6, INK, 3)
    for m, white in pos.items():
        if m % 12 not in (1, 3, 6, 8, 10):
            s.rect(xpos(white), key_top, kw, key_h, PAPER, 0, INK, 1.2)
    for m, white in pos.items():
        if m % 12 in (1, 3, 6, 8, 10):
            s.rect(xpos(white) + kw * 0.2, key_top, kw * 0.6, key_h * 0.62, INK)
    return s.render()


def chart_use():
    w, ht = 672, 360
    left, right, top, base = 76, w - 14, 10, ht - 50
    start, end = date(2025, 11, 1), date(2026, 10, 10)
    xs = time_scale(start, end, left, right)
    ys = lambda v: base - v / 500 * (base - top)
    s = Svg(w, ht, "Estimated cumulative plays against date for each recording session")
    for t in [0, 100, 200, 300, 400, 500]:
        s.line(left, ys(t), right, ys(t), FAINT, 2)
        s.text(left - 12, ys(t) + 9, f"{t}k", anchor="end")
    month_ticks(s, xs, start, end, base)
    s.line(left, base, right, base, RULE, 2)
    days_u = [d(x) for x in axes.date]
    vals = (axes.U_primary / 1000).to_numpy()
    s.path([(xs(a), ys(b)) for a, b in list(zip(days_u, vals))[:-1]], BLUE, 5)
    s.path(
        [(xs(a), ys(b)) for a, b in list(zip(days_u, vals))[-2:]], BLUE, 4, dash="3 13"
    )
    for a, b in zip(days_u, vals):
        s.dot(xs(a), ys(b), 10, BLUE)
    s.text(
        xs(date(2025, 11, 8)),
        ys(435),
        f"Correlation with date: {corr:.2f}",
        fill=INK,
        weight=600,
    )
    s.text(
        xs(date(2026, 10, 8)), ys(340), "Summer: no sessions.", anchor="end", fill=INK
    )
    s.text(
        xs(date(2026, 10, 8)), ys(340) + 30, "How much playing?", anchor="end", fill=INK
    )
    return s.render()


def chart_humidity():
    w, ht = 672, 360
    left, right, top, base = 76, w - 14, 10, ht - 84
    start, end = date(2025, 11, 1), date(2026, 10, 10)
    xs = time_scale(start, end, left, right)
    y_lo, y_hi = 20, 70
    ys = lambda v: base - (v - y_lo) / (y_hi - y_lo) * (base - top)
    s = Svg(
        w,
        ht,
        "Room humidity readings over time; readings after June 8 not yet downloaded",
    )
    a = xs(date(2026, 6, 8))
    s.rect(a, top, right - a, base - top, FAINT)
    s.text(
        (a + right) / 2, ys(50) - 15, "Not yet", anchor="middle", fill=INK, weight=600
    )
    s.text(
        (a + right) / 2,
        ys(50) + 15,
        "downloaded",
        anchor="middle",
        fill=INK,
        weight=600,
    )
    s.text(
        (a + right) / 2,
        ys(50) + 45,
        "after June 8",
        anchor="middle",
        fill=INK,
        weight=600,
    )
    for t in [20, 40, 60]:
        s.line(left, ys(t), a, ys(t), FAINT, 2)
        s.text(left - 12, ys(t) + 9, f"{t}%", anchor="end")
    s.line(left, base, right, base, RULE, 2)
    wx = weather[weather.ts.dt.date >= start]
    seg, last = [], None
    for ts, rh in zip(wx.ts, wx.rh):
        if last is not None and (ts - last).total_seconds() > 2 * 86400:
            if len(seg) > 1:
                s.path(seg, BLUE, 3)
            seg = []
        seg.append(
            (
                xs(ts.date()) + (ts.hour / 24) * (right - left) / (end - start).days,
                ys(rh),
            )
        )
        last = ts
    if len(seg) > 1:
        s.path(seg, BLUE, 3)
    s.text(left - 10, base + 31, "Sessions", size=19, anchor="end")
    for day in dates:
        s.dot(xs(day), base + 25, 8, INK)
    month_ticks(s, xs, start, end, base + 38)
    return s.render()


def chart_wander():
    w, ht = 672, 360
    left, right = 4, w - 76
    rows = [
        ("repeat", "Same notes replayed, Jun 8"),
        ("fs", "False start vs. full take"),
        ("ampm", "Morning vs. afternoon, Dec 8"),
    ]
    xs = lambda v: left + v / 25 * (right - left)
    s = Svg(
        w, ht, "How much one note changes within a day compared with between sessions"
    )
    s.rect(left, 12, 26, 26, BLUE, 4)
    s.text(left + 36, 34, "Same day", fill=INK)
    s.rect(left + 190, 12, 26, 26, GREY, 4)
    s.text(left + 226, 34, "Between sessions", fill=INK)
    y = 44
    for key, label in rows:
        within, across = wva.loc[key, "within_med"], wva.loc[key, "across_med"]
        s.text(left, y + 22, label, fill=INK, weight=500)
        s.rect(left, y + 32, xs(within) - left, 24, BLUE, 3)
        s.text(xs(within) + 10, y + 53, f"{within:.0f}%", fill=INK, weight=700)
        s.rect(left, y + 60, xs(across) - left, 24, GREY, 3)
        s.text(xs(across) + 10, y + 81, f"{across:.0f}%", fill=INK, weight=700)
        y += 104
    return s.render()


# ---- page --------------------------------------------------------------------------
CSS = f"""
@page {{ size: 24in 36in; margin: 0 }}
* {{ box-sizing: border-box }}
html, body {{ margin: 0; padding: 0; background: {PAPER}; width: 2304px; height: 3456px; overflow: hidden }}
body {{ width: 2304px; height: 3456px; color: {INK}; font-family: 'Source Sans 3', 'Liberation Sans', sans-serif;
  font-size: 32px; line-height: 1.28; -webkit-print-color-adjust: exact; print-color-adjust: exact; overflow: hidden }}
svg {{ display: block; font-family: 'Source Sans 3', 'Liberation Sans', sans-serif }}
h1, h2, h3 {{ font-family: 'Source Serif 4', Georgia, serif; margin: 0; text-wrap: balance }}
p {{ margin: 0 }}
header {{ background: {INK}; color: #fff; padding: 46px 96px 44px; display: grid; grid-template-columns: 1fr 720px; column-gap: 72px; row-gap: 14px; align-items: end }}
header .kicker {{ grid-column: 1 / -1; font-size: 32px; letter-spacing: .02em; color: #C8D3DD }}
h1 {{ font-size: 102px; line-height: 1.04; font-weight: 600 }}
header .answer {{ font-size: 36px; line-height: 1.26; border-top: 3px solid #6F8192; padding-top: 22px }}
header .answer b {{ font-family: 'Source Serif 4', Georgia, serif; font-weight: 600 }}
main {{ padding: 0 96px; display: flex; flex-direction: column }}
section {{ padding-top: 24px }}
section + section {{ margin-top: 28px; border-top: 4px solid {INK} }}
h2 {{ font-size: 60px; font-weight: 600; line-height: 1.1 }}
h2 .n {{ color: {BLUE}; margin-right: 22px }}
.sub {{ color: {MUTED}; font-size: 31px; margin: 4px 0 18px }}
.three {{ display: grid; grid-template-columns: repeat(3, 672px); gap: 48px }}
.s1 {{ display: grid; grid-template-columns: 672px 1392px; gap: 48px }}
.s1 h3, .settle h3 {{ font-size: 37px; font-weight: 600; margin-bottom: 8px }}
.s1 p + p {{ margin-top: 10px }}
.stats {{ display: grid; grid-template-columns: repeat(4, 1fr); gap: 32px; margin-bottom: 8px }}
.stat b {{ display: block; font-family: 'Source Serif 4', Georgia, serif; font-weight: 600; font-size: 74px; line-height: 1; color: {BLUE}; font-variant-numeric: tabular-nums }}
.stat span {{ display: block; font-size: 27px; line-height: 1.18; color: {INK}; margin-top: 4px }}
.finding h3 {{ font-size: 44px; line-height: 1.1; font-weight: 600; min-height: 98px }}
.finding .num {{ color: {BLUE}; margin-right: 12px }}
.finding p {{ margin-top: 10px; font-size: 31px; line-height: 1.25 }}
.finding p.def {{ color: {MUTED}; font-size: 29px; margin: 6px 0 8px; min-height: 76px; line-height: 1.26 }}
.key {{ font-size: 26px; color: {MUTED}; margin-top: 2px; display: flex; gap: 32px; flex-wrap: wrap; align-items: center }}
.key i {{ display: inline-block; vertical-align: -3px; width: 24px; height: 24px; border-radius: 50%; margin-right: 8px }}
.fig h3 {{ font-size: 37px; line-height: 1.14; font-weight: 600; margin-bottom: 8px }}
.fig p {{ font-size: 28px; line-height: 1.23; margin-top: 6px }}
.bottom {{ display: grid; grid-template-columns: 1392px 672px; gap: 48px; margin-top: 18px }}
table {{ border-collapse: collapse; width: 100%; font-size: 29px; line-height: 1.22 }}
th {{ text-align: left; font-weight: 600; border-bottom: 3px solid {INK}; padding: 0 22px 8px 0; color: {INK} }}
td {{ vertical-align: top; padding: 7px 22px 7px 0; border-bottom: 1.5px solid {RULE} }}
td:first-child {{ font-weight: 600; white-space: nowrap }}
tr:last-child td {{ border-bottom: none }}
.settle {{ background: {FAINT}; padding: 18px 28px 16px }}
.settle ol {{ margin: 0; padding-left: 38px; font-size: 29px; line-height: 1.23 }}
.settle li + li {{ margin-top: 9px }}
.settle p {{ font-size: 29px; line-height: 1.23; margin-top: 14px; font-weight: 600 }}
footer {{ position: absolute; left: 96px; right: 96px; bottom: 36px; font-size: 23px; line-height: 1.25; color: {MUTED};
  border-top: 2px solid {RULE}; padding-top: 12px }}
"""

decay_rng = f"+{float(pct(D1.ci_lo)):.1f}% to +{float(pct(D1.ci_hi)):.0f}%"
bright_rng = f"+{float(pct(B1.ci_lo)):.1f}% to +{float(pct(B1.ci_hi)):.1f}%"
jk_lo, jk_hi = float(pct(4.10)), float(pct(5.23))
tr1 = float(pct(effect("tr1", "fixed_hl1", "D1").theta))
tr2 = float(pct(effect("tr2", "fixed_hl1", "D1").theta))
b_df = effect("pooled", "sc_rel", "B1", "drop_first")
b2_lo, b2_hi = float(pct(B2.ci_lo)), float(pct(B2.ci_hi))
bass_v = float(pct(effect("bass", "sc_rel", "B1").theta))
mid_v = float(pct(effect("mid", "sc_rel", "B1").theta))

decay_chart = trend_chart(
    decay_y,
    lambda g: np.polyval(lin, g),
    -4,
    4,
    [-4, -2, 0, 2, 4],
    "Fundamental half-life by session with a rising straight-line fit",
    annotate_decay,
)
bright_chart = trend_chart(
    bright_y,
    lambda g: np.polyval(quad, g),
    -2,
    2,
    [-2, -1, 0, 1, 2],
    "Brightness by session with a curve rising to spring and flattening after summer",
    annotate_bright,
)

HTML = f"""<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>Does a new concert grand change as it is played in?</title>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Source+Sans+3:wght@400;500;600;700&family=Source+Serif+4:opsz,wght@8..60,600;8..60,700&display=swap">
<style>{CSS}</style></head><body>
<header>
  <div class="kicker">Longitudinal study of a Yamaha CFX at Campbell Recital Hall, Stanford &nbsp;&middot;&nbsp; Preliminary findings, November 2026</div>
  <h1>Does a new concert grand change as it is played in?</h1>
  <div class="answer"><b>So far:</b> a few of the piano's measurements shifted by a few percent over ten months. We don't yet know why, or whether anyone could hear it.</div>
</header>
<main>
<section>
  <h2><span class="n">1</span>The data we collected</h2>
  <p class="sub">The piano plays the same files for the same microphones at every session, so recordings from different dates can be compared directly.</p>
  <div class="s1">
    <div>
      <h3>How a session works</h3>
      <p><b>The piano:</b> a 9-foot Yamaha CFX Disklavier, new in September 2025, tuned before each session.</p>
      <p><b>What it plays:</b> all 88 keys at soft, medium and loud, pedal up and down (about 67 unattended minutes), plus eleven long bass notes held by hand.</p>
      <p><b>What listens:</b> two air microphones above the strings and two contact pickups under the soundboard.</p>
    </div>
    <div>
      <div class="stats">
        <div class="stat"><b>15</b><span>session dates, Nov 2025 to Sep 2026: our true sample size</span></div>
        <div class="stat"><b>~9,100</b><span>single notes measured across those dates</span></div>
        <div class="stat"><b>4</b><span>microphones on every note, 36,000+ recorded measurements</span></div>
        <div class="stat"><b>133</b><span>daily logs of what people played on the piano</span></div>
      </div>
      {chart_timeline()}
    </div>
  </div>
</section>
<section>
  <h2><span class="n">2</span>What we've found so far</h2>
  <p class="sub">Each dot is one session: hundreds of notes from the two air microphones, each compared with its own typical value. Dotted lines cross the summer, which had no sessions. CI means confidence interval: how far an estimate could plausibly be off.</p>
  <div class="three">
    <article class="finding">
      <h3><span class="num">1</span>Notes ring slightly longer</h3>
      <p class="def"><b>Ring time:</b> how long a note's fundamental (its lowest tone) takes to fade to half strength.</p>
      {decay_chart}
      <p><b>Up {pm(D1).lstrip("+")}.</b> A straight line fits as well as anything fancier, and dropping any one session leaves the estimate between +{jk_lo:.1f}% and +{jk_hi:.1f}%. Both air microphones rise, {pm(effect("tr1", "fixed_hl1", "D1"))} and {pm(effect("tr2", "fixed_hl1", "D1"))}, but the result is only clear when they are combined.</p>
    </article>
    <article class="finding">
      <h3><span class="num">2</span>Brightness rises, then it's unclear</h3>
      <p class="def"><b>Brightness:</b> where a note's energy balances across its overtones, relative to pitch. Higher is brighter.</p>
      {bright_chart}
      <p><b>Up {pm(B1).lstrip("+")} by June,</b> but without the first session that becomes {pm(b_df)}, too uncertain to call. After summer: {pm(B2)}. Leveling off and falling back both still fit; only new sessions can tell.</p>
    </article>
    <article class="finding">
      <h3><span class="num">3</span>Brightness doesn't change evenly across the keyboard</h3>
      <p class="def" style="min-height:auto">Change from November to June by register. Vertical lines show the 95% confidence interval.</p>
      {chart_register()}
      <div class="key"><span><i style="background:{BLUE}"></i>Clear rise</span><span><i style="background:#fff;border:5px solid {GREY}"></i>Not clear either way</span></div>
      <p><b>The bass, {pm(effect("bass", "sc_rel", "B1"))}, and middle, {pm(effect("mid", "sc_rel", "B1"))}, clearly rise; the treble stays about flat.</b> A formal test rejects "same trend in every register" (p&nbsp;=&nbsp;0.001), so one average for the whole piano hides this.</p>
    </article>
  </div>
</section>
<section>
  <h2><span class="n">3</span>What we can't rule out yet</h2>
  <p class="sub">We can describe what changed. These factors could explain it, and with 15 dates we can't yet tell them apart.</p>
  <div class="three">
    <div class="fig">
      <h3>Playing and time move together</h3>
      {chart_use()}
      <p>Estimated plays from the key counter. More playing and later dates are nearly the same thing, so this data can't separate them. The counter and the play log also disagree.</p>
    </div>
    <div class="fig">
      <h3>Our humidity record is incomplete</h3>
      {chart_humidity()}
      <p>About 48% of study days have no reading so far. Readings after June 8 aren't downloaded yet, and some may not have been kept. We detect no humidity effect, but can't rule out one as large as the trend.</p>
    </div>
    <div class="fig">
      <h3>Single notes wander between sessions</h3>
      {chart_wander()}
      <p>Typical change in one note's ring time. Each note moves far more than the average trend. Fresh tuning and unisons might be why; that's untested.</p>
    </div>
  </div>
  <div class="bottom">
    <table>
      <tr><th>Also on our list</th><th>Why it could matter</th><th>Where it stands</th></tr>
      <tr><td>Tuning</td><td>Each session follows a fresh tuning, so drift between tunings is invisible</td><td>Measured tuning doesn't explain the Sep 25 value; unisons unmeasured</td></tr>
      <tr><td>Hammers and action</td><td>Felt may compact or reshape with use</td><td>Untested</td></tr>
      <tr><td>Disklavier playback</td><td>Drifting strike strength would change tone by itself</td><td>Not measured; the play log omits playback</td></tr>
      <tr><td>Recording setup</td><td>Mics are reset each session; pickup noise rose from Dec 2025</td><td>Nov 24 excluded; possible channel swap, unconfirmed</td></tr>
      <tr><td>Audibility</td><td>A few percent may or may not be something people hear</td><td>No listening test yet</td></tr>
    </table>
    <aside class="settle">
      <h3>Next steps</h3>
      <ol>
        <li>Keep recording through a second winter and spring</li>
        <li>Download humidity readings after June 8, then at every session</li>
        <li>Record before tuning, and retune and re-record once</li>
        <li>Schedule a heavy-play block to pull use apart from time</li>
      </ol>
      <p>In progress: we're working toward a long-term device that would collect this data.</p>
    </aside>
  </div>
</section>
</main>
<footer>
Preliminary results, not peer reviewed. No causal or perceptual claim is made. Percentages are converted from log-scale estimates. Each \u00b1 is half the width of a 95% confidence interval, with dates as the unit of evidence; the intervals are not perfectly symmetric.
</footer>
</body></html>
"""

OUT.write_text(HTML, encoding="utf-8")
print("wrote", OUT, f"{len(HTML) / 1024:.0f} KB")
print(
    f"D1 {pct(D1.theta):.2f}% [{decay_rng}]  B1 {pct(B1.theta):.2f}% [{bright_rng}]  B2 {pct(B2.theta):.2f}% [{b2_lo:.2f}, {b2_hi:.2f}]"
)
print(
    "register B1:",
    {
        n: round(float(pct(effect(n, "sc_rel", "B1").theta)), 2)
        for n in ["bass", "low_mid", "mid", "high_mid", "treble"]
    },
)
