# cfx-prelim

Website for the preliminary findings of the Yamaha CFX "playing-in" study: does a new
concert grand change as it is played in? Preliminary results, not peer reviewed.

## What's here

- `index.html`, `site/`: the website. The text lives in `index.html`; every number in it is
  filled in from `site/data/*.json`, and the charts are drawn in the browser with D3
  (`site/js/charts/`, one file per chart).
  - The two middle sections are scroll-driven stories: one chart stays pinned while short text
    steps scroll past (`site/js/scrolly.js`), and each step changes the chart
    (`site/js/scenes/changed.js` morphs one chart; `scenes/open.js` crossfades between four).
    To add a step, add a `.step` with a new `data-step` name in `index.html` and handle that
    name in the scene. All motion goes through `site/js/motion.js` and is skipped when the
    reader's system asks for reduced motion.
- `analysis/`: the Python that makes `site/data/`. It reuses the study pipeline from the
  cfx-disklavier repo unchanged.
  - `keys_analysis.py`: change by string section (bass A0–E2, wound; tenor F2–C♯5;
    low treble D5–G6; treble G♯6–C8) and by key, with how often each key was played.
  - `counter_check.py`: shows that the piano's own key counter keeps some playing sessions whole
    and loses others, so the site counts playing from the Jamcorder log.
  - `ring_time_check.py`: which low notes fail the decay fit, and the ring-time estimate with
    every fit kept.
  - `spectra.py` and `clips.py`: the spectrum chart's numbers, and the 56 short recordings it
    plays (`site/audio/`). Both need the raw audio, so they run on dysso-2. The clips are
    public once merged to `main`, so listen to new ones for voices first.
  - `export_site_data.py`: writes the JSON the site reads.
- `poster/`: the November 6 print poster (PDF, its screen view at `poster/`, and the scripts
  that made it). Kept as it was; a new print version can be made from the site later.
- `tools/check_site.py`: loads the site at phone, tablet and laptop widths and fails on empty
  numbers, browser errors, sideways scrolling, missing charts or charts cut off by their panel.

## Updating the numbers

Run from the cfx-disklavier root (branch `research/integration`) with its venv:

```sh
.venv/bin/python /path/to/cfx-prelim/analysis/keys_analysis.py
.venv/bin/python /path/to/cfx-prelim/analysis/counter_check.py    # needs work/001/events.npz
.venv/bin/python /path/to/cfx-prelim/analysis/ring_time_check.py
.venv/bin/python /path/to/cfx-prelim/analysis/export_site_data.py
.venv/bin/python -m pytest /path/to/cfx-prelim/analysis/tests -q
```

The November 17, 2026 point (`sessions.json` → `extra`) is a long-protocol session shown outside
the fits. `export_site_data.py` reads it from `research/2026-11-17-long02/` in cfx-disklavier
(branch `analysis/long02-2026-11-17` until that is merged) and leaves `extra` empty when the
folder is absent, so export from a checkout that has it.

## Preview and check

```sh
python3 -m http.server          # then open http://localhost:8000
python tools/check_site.py      # needs Playwright: pip install playwright; playwright install chromium
```

The page loads its data with `fetch`, so open it through a web server, not as a file.

## Publishing

`.github/workflows/pages.yml` deploys the repository root to GitHub Pages on every push to
`main`. Work on a feature branch and merge to `main` to publish.
