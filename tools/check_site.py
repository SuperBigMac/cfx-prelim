#!/usr/bin/env python
"""Load the site in headless Chromium at several widths and check it.

Usage: python tools/check_site.py [screenshot_dir [width ...]]
(give one width per process to check several widths at the same time)
Needs Playwright with Chromium. Serves the repo root on a free local port.

Fails (exit 1) if any number in the text is left empty, the browser logs an error, the page
scrolls sideways, a chart has no SVG, or the poster view is missing.
"""

import functools
import http.server
import sys
import threading
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
WIDTHS = (390, 1024, 1440)


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


def serve():
    handler = functools.partial(Quiet, directory=str(ROOT))
    httpd = http.server.ThreadingHTTPServer(("127.0.0.1", 0), handler)
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    return httpd


def check_audio(page, requests) -> list[str]:
    """The spectrum chart's Play button: loads on demand, advances, stops, survives a failure."""
    problems = []
    fig = 'figure[data-chart="spectra"]'
    clips = lambda: [u.rsplit("/", 1)[1] for u in requests if "/site/audio/" in u]
    paused = lambda: page.eval_on_selector(f"{fig} audio", "a => a.paused")
    label = lambda: page.inner_text(f"{fig} .play")
    if clips():
        problems.append(f"audio downloaded before Play: {clips()}")
    page.click(f"{fig} .play")
    page.wait_for_timeout(700)
    if clips()[:1] != ["A1_2025-11-17.mp3"] or paused() or label() != "Pause":
        problems.append(f"Play didn't start: {clips()}, {label()!r}")
        return problems
    page.eval_on_selector(f"{fig} audio", "a => { a.playbackRate = 16; }")
    page.wait_for_timeout(900)
    if page.input_value(f"{fig} input") != "1" or paused():
        problems.append("playback didn't move on to the second session")
    if page.get_attribute(f"{fig} .play", "aria-label"):
        problems.append("a fixed label hides Play and Pause from screen readers")
    page.eval_on_selector(
        f"{fig} audio", "a => a.pause()"
    )  # as a phone's own controls do
    page.wait_for_timeout(200)
    if label() != "Play":
        problems.append("a pause from outside the page leaves the button on Pause")
    # the last session plays when chosen, and only a finished run starts again from the first
    page.eval_on_selector(
        f"{fig} input",
        "i => { i.value = i.max; i.dispatchEvent(new Event('input', { bubbles: true })); }",
    )
    page.click(f"{fig} .play")
    page.wait_for_timeout(500)
    if clips()[-1] != "A1_2026-09-25.mp3":
        problems.append(f"Play on the last session played {clips()[-1]}")
    page.eval_on_selector(f"{fig} audio", "a => { a.playbackRate = 16; }")
    page.wait_for_timeout(900)
    ended = label()
    page.click(f"{fig} .play")
    page.wait_for_timeout(300)
    if ended != "Play" or page.input_value(f"{fig} input") != "0":
        problems.append("a finished run doesn't start again from the first session")
    page.click(f'{fig} [data-note="A5"]')
    if not paused() or label() != "Play":
        problems.append("changing the note didn't stop the sound")
    page.route("**/site/audio/A5_*", lambda r: r.fulfill(status=200, body="not audio"))
    page.click(f"{fig} .play")
    page.wait_for_timeout(500)
    if label() != "Play" or "play" not in page.inner_text(f"{fig} .when"):
        problems.append("a clip that can't be played isn't reported")
    if (
        page.eval_on_selector(f"{fig} .when", "e => getComputedStyle(e).whiteSpace")
        == "nowrap"
    ):
        problems.append("the message under the player can't wrap")
    return problems


def check(page, width, shots) -> list[str]:
    problems = []
    errors = []
    requests = []
    page.on("request", lambda r: requests.append(r.url))
    page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.set_viewport_size({"width": width, "height": 900})
    page.goto(page.base, wait_until="networkidle")
    page.wait_for_selector("html[data-ready=true]", timeout=15000)
    page.evaluate("document.fonts.ready")
    if shots:
        page.wait_for_timeout(2500)  # let the opening glissando finish
        page.screenshot(path=str(Path(shots) / f"top_{width}.png"))
    empty = page.eval_on_selector_all(
        "[data-fill]",
        "els => els.filter(e => !e.textContent.trim()).map(e => e.dataset.fill)",
    )
    if empty:
        problems.append(f"empty numbers: {empty}")
    no_svg = page.eval_on_selector_all(
        "figure[data-chart]",
        "fs => fs.filter(f => !f.querySelector('.chart svg')).map(f => f.dataset.chart)",
    )
    if no_svg:
        problems.append(f"charts without svg: {no_svg}")
    sw, cw = page.evaluate(
        "[document.documentElement.scrollWidth, document.documentElement.clientWidth]"
    )
    if sw > cw:
        problems.append(f"page scrolls sideways: {sw} > {cw}")
    missing = page.eval_on_selector_all(
        ".story",
        "ss => ss.filter(s => !s.querySelector('.chart-area svg')).map(s => s.dataset.story)",
    )
    if missing:
        problems.append(f"stories without a chart: {missing}")
    spill = page.eval_on_selector_all(
        ".story .chart-area",
        "as => as.filter(a => a.scrollHeight > a.clientHeight + 1).map(a => a.closest('.story').dataset.story)",
    )
    if spill:
        problems.append(f"charts taller than their pinned panel: {spill}")
    columns = page.eval_on_selector_all(
        ".setup dd", "ds => new Set(ds.map(d => d.getBoundingClientRect().left)).size"
    )
    if columns != 1:
        problems.append(f"setup descriptions start in {columns} different columns")
    steps = page.eval_on_selector_all(
        ".story .step",
        "els => els.map(e => [e.closest('.story').dataset.story, e.dataset.step])",
    )
    for story, step in steps:
        page.eval_on_selector(
            f'.story[data-story="{story}"] .step[data-step="{step}"]',
            "e => e.scrollIntoView({block: 'center'})",
        )
        page.wait_for_timeout(1400)
        got = page.eval_on_selector(
            f'.story[data-story="{story}"]', "s => s.dataset.step"
        )
        if got != step:
            problems.append(f"story {story}: scrolled to {step}, chart shows {got}")
        if shots:
            page.screenshot(path=str(Path(shots) / f"story_{width}_{story}_{step}.png"))
    # a phone's address bar resizing the window mid-story must not hide the first chart's dots
    page.eval_on_selector(
        '.story[data-story="changed"] .step[data-step="decay-dots"]',
        "e => e.scrollIntoView({block: 'center'})",
    )
    page.wait_for_timeout(1500)
    page.set_viewport_size({"width": width, "height": 760})
    page.wait_for_timeout(1500)
    visible = page.eval_on_selector_all(
        '.story[data-story="changed"] .chart-area svg circle',
        "cs => cs.filter(c => +c.getAttribute('r') > 0 && +(c.getAttribute('opacity') ?? 1) > 0.5).length",
    )
    if visible < 15:
        problems.append(f"after resize only {visible} of 15 session dots are visible")
    problems += check_audio(page, requests)
    if errors:
        problems.append(f"browser errors: {errors}")

    return [f"{width}px: {p}" for p in problems]


def main() -> int:
    shots = sys.argv[1] if len(sys.argv) > 1 else None
    widths = [int(w) for w in sys.argv[2:]] or WIDTHS
    httpd = serve()
    base = f"http://127.0.0.1:{httpd.server_address[1]}/"
    problems = []
    with sync_playwright() as p:
        browser = p.chromium.launch()
        for width in widths:
            page = browser.new_page()
            page.base = base
            problems += check(page, width, shots)
            page.close()
        page = browser.new_page()
        r = page.goto(base + "poster/", wait_until="load")
        if not r or r.status != 200:
            problems.append("poster view missing at poster/")
        browser.close()
    httpd.shutdown()
    for line in problems:
        print("FAIL", line)
    print("ok" if not problems else f"{len(problems)} problem(s)")
    return 1 if problems else 0


if __name__ == "__main__":
    sys.exit(main())
