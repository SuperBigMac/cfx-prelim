# cfx-prelim

Preliminary findings poster for the Yamaha CFX "playing-in" study, published as a
GitHub Pages site. Preliminary results, not peer reviewed.

- `index.html`: the site page, the poster scaled to fit the browser window, with a PDF link.
- `poster/CFX_poster_24x36.pdf`: the print file (24 x 36 in, vector).
- `poster/cfx_poster.html`: the poster at print size; the PDF and the site page are made from it.
- `poster/build_poster.py`: makes `cfx_poster.html` from the study's committed result tables.
- `poster/render_poster.py`: makes the PDF with headless Chromium.
- `poster/make_site.py`: makes `index.html` (Python standard library only).

## Editing

Wording and layout live in `poster/build_poster.py`. After a change, run the three steps:

```sh
# 1. Data and poster HTML: needs the cfx-disklavier checkout and its venv.
#    Run from the cfx-disklavier root (it reads that repo's result tables).
.venv/bin/python /path/to/cfx-prelim/poster/build_poster.py

# 2. PDF: needs Playwright and Chromium (pip install playwright; playwright install chromium).
python poster/render_poster.py     # prints spare space; negative means it no longer fits one page

# 3. Site page
python poster/make_site.py
```

Small text fixes can also be made directly in `poster/cfx_poster.html`, followed by steps 2
and 3, but they are lost the next time step 1 runs.

## Preview

```sh
python3 -m http.server
```

then open http://localhost:8000.

## Publishing

`.github/workflows/pages.yml` deploys the repository root to GitHub Pages on every push to
`main`. Work on a feature branch and merge to `main` to publish.
