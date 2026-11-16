#!/usr/bin/env python
"""Render cfx_poster.html to a 24 x 36 in vector PDF with headless Chromium.

Usage: render_poster.py  (needs playwright; PLAYWRIGHT_BROWSERS_PATH set if non-default)
Prints how far the page content overflows the sheet, if at all.
"""

from pathlib import Path

from playwright.sync_api import sync_playwright

HERE = Path(__file__).resolve().parent

with sync_playwright() as p:
    browser = p.chromium.launch()
    page = browser.new_page(viewport={"width": 2304, "height": 3456})
    page.goto((HERE / "cfx_poster.html").as_uri(), wait_until="networkidle")
    page.evaluate("document.fonts.ready")
    main_bottom, footer_top = page.evaluate(
        "[document.querySelector('main').getBoundingClientRect().bottom,"
        " document.querySelector('footer').getBoundingClientRect().top]"
    )
    print(
        f"main ends at {main_bottom:.0f}px; footer starts at {footer_top:.0f}px; spare {footer_top - main_bottom:.0f}px"
    )
    print(
        "fonts:",
        page.evaluate(
            "[...document.fonts].filter(f=>f.status==='loaded').map(f=>f.family+' '+f.weight).slice(0,8)"
        ),
    )
    page.pdf(
        path=str(HERE / "CFX_poster_24x36.pdf"),
        width="24in",
        height="36in",
        print_background=True,
        prefer_css_page_size=True,
    )
    browser.close()
